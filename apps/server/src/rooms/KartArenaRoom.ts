import { Room, ServerError, type Client } from 'colyseus';
import { z } from 'zod';
import {
  BOT_DIFFICULTIES,
  ClientInputSchema,
  DEFAULT_LOADOUT,
  GAME_CONFIG,
  JoinRoomOptionsSchema,
  MAP_IDS,
  sanitizePlayerName,
  type BotDifficulty,
  type MapId,
} from '@tka/shared';
import { ArenaSimulation } from '@tka/simulation';
import { roomDirectory } from '../matchmaking/roomDirectory.js';
import { ClientRateLimiter } from '../security/rateLimiter.js';

const HostActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start_match') }),
  z.object({ action: z.literal('change_map'), mapId: z.enum(MAP_IDS) }),
  z.object({
    action: z.literal('set_bots'),
    botCount: z.number().int().min(0).max(19),
    botDifficulty: z.enum(BOT_DIFFICULTIES),
  }),
]);

const ReadyPayloadSchema = z.object({ ready: z.boolean() });
const PingPayloadSchema = z.object({ clientTime: z.number() });

export class KartArenaRoom extends Room {
  private sim!: ArenaSimulation;
  private spectators = new Set<string>();
  private rateLimiter = new ClientRateLimiter();
  private lastAckByClient = new Map<string, number>();
  private patchTickCounter = 0;
  private avgTickMs = 0;

  onCreate(options: Record<string, unknown>): void {
    const parsed = JoinRoomOptionsSchema.safeParse(options);
    const opts = parsed.success ? parsed.data : {};
    const isPrivate = Boolean(opts.isPrivate);
    const mapId: MapId = opts.mapId ?? 'tropical_turbo_bay';
    const roomCode = roomDirectory.generateRoomCode();
    const roomName =
      opts.roomName && opts.roomName.trim().length > 0
        ? sanitizePlayerName(opts.roomName)
        : isPrivate
        ? `Private Arena ${roomCode}`
        : `Public Arena ${roomCode}`;

    this.maxClients = GAME_CONFIG.maxPlayers + GAME_CONFIG.maxSpectators;
    this.autoDispose = true;

    this.sim = new ArenaSimulation({
      roomId: this.roomId,
      roomCode,
      roomName,
      isPrivate,
      mapId,
      botCount: opts.botCount ?? 0,
      botDifficulty: opts.botDifficulty ?? 'normal',
      matchDurationSec:
        typeof options.testMatchDurationSec === 'number' ? options.testMatchDurationSec : GAME_CONFIG.matchDurationSec,
      countdownSec:
        typeof options.testCountdownSec === 'number' ? options.testCountdownSec : GAME_CONFIG.countdownSec,
      resultsDurationSec:
        typeof options.testResultsDurationSec === 'number'
          ? options.testResultsDurationSec
          : GAME_CONFIG.resultsDurationSec,
    });

    void this.setMatchmaking({
      private: isPrivate,
      maxClients: this.maxClients,
      metadata: {
        roomId: this.roomId,
        roomCode,
        roomName,
        mapId,
        isPrivate,
      },
    });

    roomDirectory.register({
      roomId: this.roomId,
      roomCode,
      roomName,
      isPrivate,
      mapId,
      phase: this.sim.phase,
      players: 0,
      maxPlayers: GAME_CONFIG.maxPlayers,
      bots: this.sim.getBotCount(),
      spectators: 0,
      createdAt: Date.now(),
    });

    this.registerMessageHandlers();

    // Authoritative 60 Hz simulation tick; broadcast state snapshots at 20 Hz
    this.setFixedTimestep((ctx) => {
      const t0 = performance.now();
      const prevPhase = this.sim.phase;
      const { events, pickups } = this.sim.step(ctx.dt);
      const elapsed = performance.now() - t0;
      this.avgTickMs = this.avgTickMs * 0.9 + elapsed * 0.1;

      if (events.length > 0) {
        this.broadcast('events', events);
      }
      for (const p of pickups) {
        const target = this.clients.find((c) => c.sessionId === p.kartId);
        if (target) {
          target.send('weapon_rolled', { weaponId: p.weaponId, boxId: p.boxId });
        }
      }

      this.patchTickCounter += 1;
      const phaseChanged = prevPhase !== this.sim.phase;
      if (this.patchTickCounter >= 3 || phaseChanged) {
        this.patchTickCounter = 0;
        const snapshot = this.sim.getSnapshot(this.spectators.size);
        this.broadcast('state_snapshot', snapshot);
        this.syncDirectory();
      }
    }, GAME_CONFIG.simHz);
  }

  private registerMessageHandlers(): void {
    this.onMessage('input', (client, payload) => {
      const rate = this.rateLimiter.allow(client.sessionId);
      if (!rate.ok) {
        if (rate.shouldKick) {
          client.send('error_notice', { message: 'Input rate limit exceeded.' });
          client.leave(4008);
        }
        return;
      }
      if (this.spectators.has(client.sessionId)) return;

      const parsed = ClientInputSchema.safeParse(payload);
      if (!parsed.success) return;

      const lastSeq = this.lastAckByClient.get(client.sessionId) ?? -1;
      if (parsed.data.seq <= lastSeq) return;
      this.lastAckByClient.set(client.sessionId, parsed.data.seq);

      this.sim.setInput(
        client.sessionId,
        {
          throttle: parsed.data.throttle,
          steer: parsed.data.steer,
          drift: parsed.data.drift,
          fire: parsed.data.fire,
          recover: parsed.data.recover,
        },
        parsed.data.seq
      );
    });

    this.onMessage('ready', (client, payload) => {
      const parsed = ReadyPayloadSchema.safeParse(payload);
      if (!parsed.success) return;
      const kart = this.sim.ctx.karts.get(client.sessionId);
      if (kart) {
        kart.ready = parsed.data.ready;
        this.broadcast('state_snapshot', this.sim.getSnapshot(this.spectators.size));
      }
    });

    this.onMessage('host_action', (client, payload) => {
      if (client.sessionId !== this.sim.hostId) {
        client.send('error_notice', { message: 'Only the room host can perform this action.' });
        return;
      }
      const parsed = HostActionSchema.safeParse(payload);
      if (!parsed.success) {
        client.send('error_notice', { message: 'Invalid host command.' });
        return;
      }
      const cmd = parsed.data;
      if (cmd.action === 'start_match') {
        this.sim.startCountdown();
      } else if (cmd.action === 'change_map') {
        this.sim.setMap(cmd.mapId);
      } else if (cmd.action === 'set_bots') {
        this.sim.botDifficulty = cmd.botDifficulty as BotDifficulty;
        // Clear existing bots and respawn requested count
        for (const [id, k] of this.sim.ctx.karts.entries()) {
          if (k.isBot) this.sim.removePlayer(id);
        }
        this.sim.spawnBots(cmd.botCount);
      }
      this.syncDirectory();
      this.broadcast('state_snapshot', this.sim.getSnapshot(this.spectators.size));
    });

    this.onMessage('ping', (client, payload) => {
      const parsed = PingPayloadSchema.safeParse(payload);
      if (!parsed.success) return;
      client.send('pong', {
        clientTime: parsed.data.clientTime,
        serverTime: Date.now(),
        avgTickMs: Number(this.avgTickMs.toFixed(3)),
      });
    });

    this.onMessage('request_sync', (client) => {
      client.send('welcome', {
        sessionId: client.sessionId,
        reconnectionToken: client.reconnectionToken,
        isSpectator: this.spectators.has(client.sessionId),
        snapshot: this.sim.getSnapshot(this.spectators.size),
      });
    });
  }

  onAuth(_client: Client, options: Record<string, unknown>): boolean {
    const parsed = JoinRoomOptionsSchema.safeParse(options);
    const opts = parsed.success ? parsed.data : {};
    const isSpectator = Boolean(opts.spectator);

    if (isSpectator) {
      if (this.spectators.size >= GAME_CONFIG.maxSpectators) {
        throw new ServerError(409, 'Spectator limit reached for this room.');
      }
      return true;
    }

    if (this.sim.getActiveHumanCount() >= GAME_CONFIG.maxPlayers) {
      throw new ServerError(409, 'Room is full (20/20 active players).');
    }
    return true;
  }

  onJoin(client: Client, options: Record<string, unknown>): void {
    const parsed = JoinRoomOptionsSchema.safeParse(options);
    const opts = parsed.success ? parsed.data : {};
    const isSpectator = Boolean(opts.spectator);

    if (isSpectator) {
      this.spectators.add(client.sessionId);
    } else {
      const name = sanitizePlayerName(opts.name ?? 'TurboGuest');
      const loadout = opts.loadout ?? DEFAULT_LOADOUT;
      this.sim.addHumanPlayer(client.sessionId, name, loadout);
    }

    this.syncDirectory();
    const snapshot = this.sim.getSnapshot(this.spectators.size);
    this.broadcast('state_snapshot', snapshot);
  }

  onDrop(client: Client): void {
    const kart = this.sim.ctx.karts.get(client.sessionId);
    if (kart) {
      kart.connected = false;
      this.broadcast('state_snapshot', this.sim.getSnapshot(this.spectators.size));
    }
    try {
      this.allowReconnection(client, GAME_CONFIG.reconnectWindowSec);
    } catch {
      // Room disposing or client already disconnecting
    }
  }

  onReconnect(client: Client): void {
    const kart = this.sim.ctx.karts.get(client.sessionId);
    if (kart) kart.connected = true;
    const snapshot = this.sim.getSnapshot(this.spectators.size);
    client.send('welcome', {
      sessionId: client.sessionId,
      reconnectionToken: client.reconnectionToken,
      isSpectator: this.spectators.has(client.sessionId),
      snapshot,
    });
    this.broadcast('state_snapshot', snapshot);
  }

  onLeave(client: Client): void {
    this.spectators.delete(client.sessionId);
    this.rateLimiter.clear(client.sessionId);
    this.lastAckByClient.delete(client.sessionId);
    this.sim.removePlayer(client.sessionId);
    this.syncDirectory();
    this.broadcast('state_snapshot', this.sim.getSnapshot(this.spectators.size));
  }

  onDispose(): void {
    roomDirectory.unregister(this.roomId);
  }

  private syncDirectory(): void {
    const activeHumans = this.sim.getActiveHumanCount();
    roomDirectory.update(this.roomId, {
      mapId: this.sim.map.id,
      phase: this.sim.phase,
      players: activeHumans,
      bots: this.sim.getBotCount(),
      spectators: this.spectators.size,
    });
    void this.setMatchmaking({
      locked: activeHumans >= GAME_CONFIG.maxPlayers && this.spectators.size >= GAME_CONFIG.maxSpectators,
      metadata: {
        roomId: this.roomId,
        roomCode: this.sim.roomCode,
        roomName: this.sim.roomName,
        mapId: this.sim.map.id,
        isPrivate: this.sim.isPrivate,
        players: activeHumans,
        maxPlayers: GAME_CONFIG.maxPlayers,
      },
    });
  }
}
