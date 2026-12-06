import { Client, type Room } from '@colyseus/sdk';
import {
  GAME_CONFIG,
  MAPS,
  WEAPONS,
  normalizeRoomCode,
  type BotDifficulty,
  type ExplosionEvent,
  type KartStateSnapshot,
  type MapId,
  type MatchPhase,
  type MatchSnapshot,
  type RoomDirectoryEntry,
  type WeaponId,
} from '@tka/shared';
import { ArenaSimulation, createKartEntity, sortLeaderboard, stepKartPhysics, type KartEntity, type SimInput } from '@tka/simulation';
import type { SoundEngine } from '../audio/SoundEngine.js';
import type { ArenaRenderer } from '../rendering/ArenaRenderer.js';
import { useGameStore } from '../stores/gameStore.js';

function resolveServerEndpoints(): { httpUrl: string; wsUrl: string } {
  const custom = (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim();
  if (custom) {
    const clean = custom.replace(/\/+$/, '');
    const ws = clean.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
    return { httpUrl: clean, wsUrl: ws };
  }
  if (typeof window === 'undefined') {
    return { httpUrl: 'http://127.0.0.1:2567', wsUrl: 'ws://127.0.0.1:2567' };
  }
  const { protocol, hostname, port } = window.location;
  const isHttps = protocol === 'https:';
  // During Vite dev (port 5173), proxy handles /api and /matchmake, or WS connects on 2567
  const targetPort = port === '5173' ? '2567' : port;
  const portSuffix = targetPort ? `:${targetPort}` : '';
  return {
    httpUrl: port === '5173' ? '' : `${protocol}//${hostname}${portSuffix}`,
    wsUrl: `${isHttps ? 'wss' : 'ws'}://${hostname}${portSuffix}`,
  };
}

interface BufferedSnapshot {
  receivedAtMs: number;
  snapshot: MatchSnapshot;
}

export class GameSessionController {
  private room: Room | null = null;
  private localSim: ArenaSimulation | null = null;
  private localId = 'local';
  private isSpectator = false;
  private sound: SoundEngine;
  private renderer: ArenaRenderer | null = null;

  private simAcc = 0;
  private inputSendAcc = 0;
  private hudSyncAcc = 0;
  private pingAcc = 0;
  private seq = 0;
  private pendingInputs: { seq: number; input: SimInput }[] = [];
  private predictedKart: KartEntity | null = null;
  private snapshotBuffer: BufferedSnapshot[] = [];

  private lastWeaponId: WeaponId | null = null;
  private lastDamageTaken = 0;
  private lastShotsHit = 0;
  private lastAlive = true;
  private lastPhase: MatchPhase = 'waiting';
  private recordedCurrentMatch = false;
  private rouletteTimer: number | null = null;
  private hitMarkerTimer = 0;
  private damageFlashTimer = 0;
  private pingMs = 0;
  private fpsSamples: number[] = [];
  private fpsValue = 60;

  constructor(sound: SoundEngine) {
    this.sound = sound;
  }

  attachRenderer(renderer: ArenaRenderer | null): void {
    this.renderer = renderer;
  }

  async refreshServerStatus(): Promise<void> {
    const { httpUrl } = resolveServerEndpoints();
    try {
      const [hRes, rRes] = await Promise.all([
        fetch(`${httpUrl}/api/health`),
        fetch(`${httpUrl}/api/rooms`),
      ]);
      if (!hRes.ok || !rRes.ok) throw new Error('Unavailable');
      const health = (await hRes.json()) as { onlinePlayers: number; version: string };
      const roomsBody = (await rRes.json()) as { rooms: RoomDirectoryEntry[] };
      useGameStore.getState().setServerStatus({
        reachable: true,
        onlinePlayers: health.onlinePlayers ?? 0,
        rooms: roomsBody.rooms ?? [],
        version: health.version ?? GAME_CONFIG.version,
      });
    } catch {
      useGameStore.getState().setServerStatus({
        reachable: false,
        onlinePlayers: 0,
        rooms: [],
      });
    }
  }

  startOfflinePractice(opts: {
    mapId: MapId;
    botCount: number;
    botDifficulty: BotDifficulty;
    matchDurationSec: number;
  }): void {
    void this.leaveSession();
    const store = useGameStore.getState();
    store.setLoading(true, 40, 'Building 3D Arena & AI Racers...');

    const sim = new ArenaSimulation({
      roomId: 'offline_practice',
      roomCode: 'PRACTC',
      roomName: 'Offline Practice Arena',
      isPrivate: true,
      mapId: opts.mapId,
      botCount: opts.botCount,
      botDifficulty: opts.botDifficulty,
      matchDurationSec: opts.matchDurationSec,
      countdownSec: 3,
      resultsDurationSec: 15,
    });
    const local = sim.addHumanPlayer('local', store.profile.guestName, store.profile.loadout);
    sim.startCountdown();

    this.localSim = sim;
    this.localId = local.id;
    this.isSpectator = false;
    this.resetTracking();

    const snap = sim.getSnapshot(0);
    store.setSessionMode('practice');
    store.setSnapshot(snap);
    this.syncHudFromSnapshot(snap, true);
    store.setLoading(false, 100, 'Ready');
    store.setScreen('playing');
  }

  async joinQuickMatch(mapId?: MapId): Promise<void> {
    await this.connectOnline('quick', { mapId });
  }

  async createPrivateRoom(opts: { mapId: MapId; botCount: number; botDifficulty: BotDifficulty; roomName?: string }): Promise<void> {
    await this.connectOnline('create_private', opts);
  }

  async joinByCode(rawCode: string, spectator = false): Promise<void> {
    const code = normalizeRoomCode(rawCode);
    if (code.length !== GAME_CONFIG.roomCodeLength) {
      useGameStore.getState().setErrorModal({
        title: 'Invalid Room Code',
        message: 'Room codes must be 6 letters or numbers (for example: A7B9K2).',
      });
      return;
    }
    const { httpUrl } = resolveServerEndpoints();
    useGameStore.getState().setLoading(true, 25, `Looking up room ${code}...`);
    try {
      const res = await fetch(`${httpUrl}/api/rooms/resolve/${code}`);
      const body = (await res.json()) as { room?: RoomDirectoryEntry; error?: string };
      if (!res.ok || !body.room) {
        useGameStore.getState().setLoading(false);
        useGameStore.getState().setErrorModal({
          title: 'Cannot Join Room',
          message: body.error ?? `Room code ${code} was not found or has expired.`,
        });
        return;
      }
      await this.connectOnline('join_id', { roomId: body.room.roomId, spectator });
    } catch {
      useGameStore.getState().setLoading(false);
      useGameStore.getState().setErrorModal({
        title: 'Server Unavailable',
        message: 'Could not reach the multiplayer server. Make sure the server is running or play Offline Practice.',
      });
    }
  }

  async joinPublicRoomById(roomId: string, spectator = false): Promise<void> {
    await this.connectOnline('join_id', { roomId, spectator });
  }

  private async connectOnline(
    action: 'quick' | 'create_private' | 'join_id',
    params: {
      mapId?: MapId;
      botCount?: number;
      botDifficulty?: BotDifficulty;
      roomName?: string;
      roomId?: string;
      spectator?: boolean;
    }
  ): Promise<void> {
    await this.leaveSession();
    const store = useGameStore.getState();
    store.setLoading(true, 35, 'Connecting to Authoritative Arena Server...');
    const { wsUrl } = resolveServerEndpoints();
    const client = new Client(wsUrl);

    const joinOptions = {
      name: store.profile.guestName,
      loadout: store.profile.loadout,
      playerId: store.profile.playerId,
      mapId: params.mapId ?? store.practiceConfig.mapId,
      isPrivate: action === 'create_private',
      roomName: params.roomName,
      botCount: params.botCount ?? 0,
      botDifficulty: params.botDifficulty ?? 'normal',
      spectator: Boolean(params.spectator),
    };

    try {
      let room: Room;
      if (action === 'quick') {
        room = await client.joinOrCreate('arena_public', joinOptions);
      } else if (action === 'create_private') {
        room = await client.create('arena_private', joinOptions);
      } else {
        room = await client.joinById(params.roomId!, joinOptions);
      }

      this.room = room;
      this.localId = room.sessionId;
      this.isSpectator = Boolean(params.spectator);
      this.resetTracking();
      this.bindRoomHandlers(room);
      room.send('request_sync');
      try {
        sessionStorage.setItem('tka.reconnectToken', room.reconnectionToken);
      } catch {}

      store.setSessionMode('online');
      store.setLoading(false, 100, 'Connected');
    } catch (err) {
      store.setLoading(false);
      const msg = err instanceof Error ? err.message : 'Unable to connect to multiplayer server.';
      store.setErrorModal({
        title: msg.includes('20/20') || msg.includes('full') ? 'Room Full' : 'Connection Error',
        message: msg.includes('Failed to fetch') || msg.includes('ECONNREFUSED')
          ? 'Multiplayer server is currently unreachable. Start the server (`npm run dev`) or enjoy Offline Practice Mode.'
          : msg,
      });
    }
  }

  private bindRoomHandlers(room: Room): void {
    room.onMessage('welcome', (msg: { sessionId: string; isSpectator: boolean; snapshot: MatchSnapshot }) => {
      this.localId = msg.sessionId;
      this.isSpectator = msg.isSpectator;
      this.pushSnapshot(msg.snapshot);
      const screen = msg.snapshot.phase === 'waiting' ? 'lobby' : 'playing';
      useGameStore.getState().setScreen(screen);
    });

    room.onMessage('state_snapshot', (snap: MatchSnapshot) => {
      this.pushSnapshot(snap);
      const store = useGameStore.getState();
      if (store.screen === 'lobby' && snap.phase !== 'waiting') {
        store.setScreen('playing');
      } else if (store.screen === 'playing' && snap.phase === 'waiting') {
        store.setScreen('lobby');
      }
    });

    room.onMessage('events', (events: ExplosionEvent[]) => {
      const snap = useGameStore.getState().latestSnapshot;
      if (snap && this.renderer) {
        this.renderer.triggerEvents(events, MAPS[snap.mapId]);
      }
      const local = snap?.karts.find((k) => k.id === this.localId);
      for (const ev of events) {
        if (ev.kind === 'explosion' || ev.kind === 'elimination') {
          this.sound.playExplosion(local, ev, ev.kind === 'elimination');
        }
      }
    });

    room.onMessage('weapon_rolled', (msg: { weaponId: WeaponId }) => {
      this.triggerRoulette(msg.weaponId);
    });

    room.onMessage('error_notice', (msg: { message: string }) => {
      useGameStore.getState().updateHud({ bannerText: msg.message, bannerColor: '#f87171' });
    });

    room.onMessage('pong', (msg: { clientTime: number }) => {
      this.pingMs = Math.max(1, Math.round(performance.now() - msg.clientTime));
    });

    room.onLeave((code) => {
      if (code !== 1000 && useGameStore.getState().sessionMode === 'online') {
        useGameStore.getState().setErrorModal({
          title: 'Disconnected from Match',
          message: 'Connection to the arena server was interrupted. Return to Menu or try Quick Match again.',
        });
        useGameStore.getState().setSessionMode('none');
        useGameStore.getState().setScreen('menu');
      }
    });
  }

  private pushSnapshot(snap: MatchSnapshot): void {
    this.snapshotBuffer.push({ receivedAtMs: performance.now(), snapshot: snap });
    if (this.snapshotBuffer.length > 10) this.snapshotBuffer.shift();

    // Server reconciliation for local predicted kart
    const authLocal = snap.karts.find((k) => k.id === this.localId);
    if (authLocal) {
      if (!this.predictedKart) {
        this.predictedKart = createKartEntity(
          authLocal.id,
          authLocal.name,
          { id: 0, x: authLocal.x, y: authLocal.y, z: authLocal.z, yaw: authLocal.yaw },
          authLocal.loadout,
          false
        );
      }
      // Copy authoritative state & drop acked inputs
      this.pendingInputs = this.pendingInputs.filter((p) => p.seq > authLocal.lastAckSeq);
      this.predictedKart.x = authLocal.x;
      this.predictedKart.y = authLocal.y;
      this.predictedKart.z = authLocal.z;
      this.predictedKart.vx = authLocal.vx;
      this.predictedKart.vy = authLocal.vy;
      this.predictedKart.vz = authLocal.vz;
      this.predictedKart.yaw = authLocal.yaw;
      this.predictedKart.pitch = authLocal.pitch;
      this.predictedKart.roll = authLocal.roll;
      this.predictedKart.steerAngle = authLocal.steerAngle;
      this.predictedKart.alive = authLocal.alive;
      this.predictedKart.drifting = authLocal.drifting;
      this.predictedKart.driftCharge = authLocal.driftCharge;
      this.predictedKart.boosting = authLocal.boosting;
      this.predictedKart.turboRushTimer = authLocal.turboRushTimer;
      this.predictedKart.frostTimer = authLocal.frostTimer;

      // Replay unacknowledged local inputs at fixed 60 Hz step
      const map = MAPS[snap.mapId];
      for (const pending of this.pendingInputs) {
        stepKartPhysics(this.predictedKart, pending.input, map, GAME_CONFIG.simDt, true);
      }
    }

    this.processSnapshotFeedback(snap);
  }

  private processSnapshotFeedback(snap: MatchSnapshot): void {
    const local = snap.karts.find((k) => k.id === this.localId);
    if (local) {
      if (this.lastWeaponId === null && local.weaponId !== null) {
        this.triggerRoulette(local.weaponId);
      }
      this.lastWeaponId = local.weaponId;

      if (local.damageTaken > this.lastDamageTaken) {
        this.damageFlashTimer = 0.45;
        this.sound.playCollision(0.8);
      }
      this.lastDamageTaken = local.damageTaken;

      if (local.shotsHit > this.lastShotsHit) {
        this.hitMarkerTimer = 0.25;
      }
      this.lastShotsHit = local.shotsHit;

      if (!this.lastAlive && local.alive) {
        this.sound.playRespawn();
      }
      this.lastAlive = local.alive;
    }

    if (this.lastPhase !== snap.phase) {
      if (snap.phase === 'active') this.sound.playCountdown(true);
      if (snap.phase === 'celebration') this.sound.playVictory();
      if (snap.phase === 'countdown') this.recordedCurrentMatch = false;
      this.lastPhase = snap.phase;
    }

    if (snap.phase === 'results' && !this.recordedCurrentMatch && local) {
      this.recordedCurrentMatch = true;
      const sorted = sortLeaderboard(snap.karts);
      const rank = sorted.findIndex((k) => k.id === local.id) + 1 || snap.karts.length;
      useGameStore.getState().recordMatchResult({
        mapId: snap.mapId,
        mode: this.localSim ? 'practice' : 'online',
        rank,
        players: snap.karts.length,
        kills: local.kills,
        deaths: local.deaths,
        assists: local.assists,
        boxesCollected: local.boxesCollected,
        driftBoosts: 0,
        bestStreak: local.bestStreak,
        durationSec: GAME_CONFIG.matchDurationSec,
      });
    }

    useGameStore.getState().setSnapshot(snap);
    this.syncHudFromSnapshot(snap, false);
  }

  private triggerRoulette(weaponId: WeaponId): void {
    this.sound.playPickup();
    if (this.rouletteTimer) clearTimeout(this.rouletteTimer);
    useGameStore.getState().updateHud({ rouletteWeapon: weaponId, rouletteSpinning: true });
    let ticks = 0;
    const interval = window.setInterval(() => {
      ticks++;
      this.sound.playRouletteTick();
      if (ticks >= 5) {
        clearInterval(interval);
        useGameStore.getState().updateHud({
          rouletteWeapon: weaponId,
          rouletteSpinning: false,
          bannerText: `${WEAPONS[weaponId].name.toUpperCase()} READY!`,
          bannerColor: WEAPONS[weaponId].color,
        });
      }
    }, 95);
    this.rouletteTimer = window.setTimeout(() => clearInterval(interval), 600);
  }

  private syncHudFromSnapshot(snap: MatchSnapshot, force: boolean): void {
    const sorted = sortLeaderboard(snap.karts);
    const local = snap.karts.find((k) => k.id === this.localId) ?? null;
    const banner = snap.killFeed[0]?.banner ?? null;
    useGameStore.getState().updateHud({
      phase: snap.phase,
      timeRemainingSec: snap.timeRemainingSec,
      phaseTimerSec: snap.phaseTimerSec,
      localId: this.localId,
      localKart: local,
      leaderboard: sorted,
      killFeed: snap.killFeed,
      pingMs: this.pingMs,
      fps: this.fpsValue,
      hitMarkerTimer: this.hitMarkerTimer,
      damageFlashTimer: this.damageFlashTimer,
      activePlayers: snap.activePlayerCount,
      maxPlayers: snap.maxPlayers,
      spectators: snap.spectatorCount,
      isSpectator: this.isSpectator,
      roomCode: snap.roomCode,
      roomName: snap.roomName,
      isPrivate: snap.isPrivate,
      hostId: snap.hostId,
      mapId: snap.mapId,
      botDifficulty: snap.botDifficulty,
      ...(force && banner ? { bannerText: banner } : {}),
    });
  }

  setReady(ready: boolean): void {
    this.room?.send('ready', { ready });
  }

  sendHostAction(
    action:
      | { action: 'start_match' }
      | { action: 'change_map'; mapId: MapId }
      | { action: 'set_bots'; botCount: number; botDifficulty: BotDifficulty }
  ): void {
    this.room?.send('host_action', action);
  }

  async leaveSession(): Promise<void> {
    if (this.room) {
      try {
        await this.room.leave(true);
      } catch {}
      this.room = null;
    }
    this.localSim = null;
    this.predictedKart = null;
    this.snapshotBuffer = [];
    this.pendingInputs = [];
    this.sound.updateKartAudio(false, 0, false, false);
    useGameStore.getState().setSessionMode('none');
  }

  private resetTracking(): void {
    this.simAcc = 0;
    this.inputSendAcc = 0;
    this.hudSyncAcc = 0;
    this.seq = 0;
    this.pendingInputs = [];
    this.predictedKart = null;
    this.snapshotBuffer = [];
    this.lastWeaponId = null;
    this.lastDamageTaken = 0;
    this.lastShotsHit = 0;
    this.lastAlive = true;
    this.lastPhase = 'waiting';
    this.recordedCurrentMatch = false;
  }

  private getInterpolatedOnlineSnapshot(nowMs: number): MatchSnapshot | null {
    if (this.snapshotBuffer.length === 0) return null;
    if (this.snapshotBuffer.length === 1) return this.snapshotBuffer[0]!.snapshot;

    const renderTime = nowMs - GAME_CONFIG.interpolationBufferMs;
    let older = this.snapshotBuffer[0]!;
    let newer = this.snapshotBuffer[this.snapshotBuffer.length - 1]!;
    for (let i = 0; i < this.snapshotBuffer.length - 1; i++) {
      const a = this.snapshotBuffer[i]!;
      const b = this.snapshotBuffer[i + 1]!;
      if (a.receivedAtMs <= renderTime && renderTime <= b.receivedAtMs) {
        older = a;
        newer = b;
        break;
      }
    }

    const span = Math.max(1, newer.receivedAtMs - older.receivedAtMs);
    const t = Math.max(0, Math.min(1.25, (renderTime - older.receivedAtMs) / span));
    const olderById = new Map<string, KartStateSnapshot>(older.snapshot.karts.map((k) => [k.id, k]));

    const karts = newer.snapshot.karts.map((nk) => {
      if (nk.id === this.localId && this.predictedKart && nk.alive) {
        return {
          ...nk,
          x: this.predictedKart.x,
          y: this.predictedKart.y,
          z: this.predictedKart.z,
          yaw: this.predictedKart.yaw,
          pitch: this.predictedKart.pitch,
          roll: this.predictedKart.roll,
          steerAngle: this.predictedKart.steerAngle,
          wheelSpin: this.predictedKart.wheelSpin,
          speed: this.predictedKart.speed,
          drifting: this.predictedKart.drifting,
          driftCharge: this.predictedKart.driftCharge,
          boosting: this.predictedKart.boosting,
        };
      }
      const ok = olderById.get(nk.id);
      if (!ok || !ok.alive || !nk.alive) return nk;
      // Shortest-angle yaw lerp
      const dyaw = Math.atan2(Math.sin(nk.yaw - ok.yaw), Math.cos(nk.yaw - ok.yaw));
      return {
        ...nk,
        x: ok.x + (nk.x - ok.x) * t,
        y: ok.y + (nk.y - ok.y) * t,
        z: ok.z + (nk.z - ok.z) * t,
        yaw: ok.yaw + dyaw * t,
        pitch: ok.pitch + (nk.pitch - ok.pitch) * t,
        roll: ok.roll + (nk.roll - ok.roll) * t,
      };
    });

    return { ...newer.snapshot, karts };
  }

  frame(dt: number, input: SimInput, renderer: ArenaRenderer): MatchSnapshot | null {
    const store = useGameStore.getState();
    if (dt > 0) {
      this.fpsSamples.push(1 / dt);
      if (this.fpsSamples.length > 24) this.fpsSamples.shift();
      this.fpsValue = Math.round(this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length);
    }

    this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);

    const nowSec = performance.now() / 1000;
    if (store.screen !== 'playing') {
      this.sound.updateKartAudio(false, 0, false, false);
      renderer.renderShowcase(
        store.profile.loadout,
        store.profile.guestName,
        nowSec,
        dt,
        store.screen === 'garage'
      );
      return null;
    }

    // Pause simulation only in single-player offline practice when settings modal is open
    const pauseOffline = Boolean(this.localSim && store.settingsOpen);

    if (this.localSim) {
      if (!pauseOffline) {
        this.localSim.setInput(this.localId, input);
        this.simAcc += Math.min(0.1, dt);
        while (this.simAcc >= GAME_CONFIG.simDt) {
          this.simAcc -= GAME_CONFIG.simDt;
          const prevWeapon = this.localSim.ctx.karts.get(this.localId)?.weaponId;
          const { events } = this.localSim.step(GAME_CONFIG.simDt);
          const k = this.localSim.ctx.karts.get(this.localId);
          if (events.length > 0) {
            renderer.triggerEvents(events, this.localSim.map);
            for (const ev of events) {
              if (ev.kind === 'explosion' || ev.kind === 'elimination') {
                this.sound.playExplosion(k, ev, ev.kind === 'elimination');
              }
            }
          }
          if (input.fire && prevWeapon) {
            this.sound.playWeaponFire(prevWeapon, k, k);
          }
        }
      }
      const snap = this.localSim.getSnapshot(0);
      this.processSnapshotFeedback(snap);
      const local = snap.karts.find((k) => k.id === this.localId);
      this.sound.updateKartAudio(
        Boolean(local?.alive && snap.phase === 'active' && !pauseOffline),
        local?.speed ?? 0,
        Boolean(local?.boosting),
        Boolean(local?.drifting)
      );
      renderer.renderMatch(snap, this.localId, store.cameraMode, nowSec, dt, input.throttle < -0.1);
      return snap;
    }

    // Online Mode
    if (this.room) {
      const snapNow = store.latestSnapshot;
      if (!this.isSpectator && snapNow?.phase === 'active') {
        this.simAcc += Math.min(0.1, dt);
        while (this.simAcc >= GAME_CONFIG.simDt) {
          this.simAcc -= GAME_CONFIG.simDt;
          this.seq += 1;
          if (this.predictedKart && this.predictedKart.alive) {
            stepKartPhysics(this.predictedKart, input, MAPS[snapNow.mapId], GAME_CONFIG.simDt, true);
          }
          this.pendingInputs.push({ seq: this.seq, input });
          if (this.pendingInputs.length > 60) this.pendingInputs.shift();
        }

        this.inputSendAcc += dt;
        if (this.inputSendAcc >= 1 / GAME_CONFIG.inputSendHz) {
          this.inputSendAcc = 0;
          this.room.send('input', {
            seq: this.seq,
            tick: this.seq,
            throttle: input.throttle,
            steer: input.steer,
            drift: input.drift,
            fire: input.fire,
            recover: input.recover,
          });
          if (input.fire && snapNow.karts.find((k) => k.id === this.localId)?.weaponId) {
            const lk = snapNow.karts.find((k) => k.id === this.localId)!;
            if (lk.weaponCooldown <= 0.05) {
              this.sound.playWeaponFire(lk.weaponId!, lk, lk);
            }
          }
        }
      }

      this.pingAcc += dt;
      if (this.pingAcc >= 2.0) {
        this.pingAcc = 0;
        this.room.send('ping', { clientTime: performance.now() });
      }

      const renderSnap = this.getInterpolatedOnlineSnapshot(performance.now()) ?? snapNow;
      if (renderSnap) {
        const local = renderSnap.karts.find((k) => k.id === this.localId);
        this.sound.updateKartAudio(
          Boolean(local?.alive && renderSnap.phase === 'active'),
          local?.speed ?? 0,
          Boolean(local?.boosting),
          Boolean(local?.drifting)
        );
        renderer.renderMatch(renderSnap, this.localId, store.cameraMode, nowSec, dt, input.throttle < -0.1);
        this.hudSyncAcc += dt;
        if (this.hudSyncAcc >= 0.06) {
          this.hudSyncAcc = 0;
          this.syncHudFromSnapshot(renderSnap, false);
        }
      }
      return renderSnap;
    }

    return null;
  }
}
