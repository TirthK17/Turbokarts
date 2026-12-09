import {
  BOT_NAME_POOL,
  DEFAULT_LOADOUT,
  DRIVER_CATALOG,
  BODY_COLOR_PALETTE,
  GAME_CONFIG,
  KART_CHASSIS_CATALOG,
  MAPS,
  type BotDifficulty,
  type ExplosionEvent,
  type KartLoadout,
  type KartStateSnapshot,
  type MapDefinition,
  type MapId,
  type MatchPhase,
  type MatchSnapshot,
} from '@tka/shared';
import { computeBotInput, createBotBrain, type BotBrainState } from './bots.js';
import { createMysteryBoxes, fireWeapon, stepCombat, stepMysteryBoxes, type CombatContext } from './combat.js';
import { createKartEntity, resolveKartCollisions, stepKartPhysics, toKartSnapshot, type KartEntity, type SimInput } from './kart.js';

export interface ArenaConfig {
  roomId: string;
  roomCode: string;
  roomName: string;
  isPrivate: boolean;
  mapId: MapId;
  botCount?: number;
  botDifficulty?: BotDifficulty;
  matchDurationSec?: number;
  countdownSec?: number;
  resultsDurationSec?: number;
  seed?: number;
}

export function createSeededRng(seed = Date.now()): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function sortLeaderboard(karts: KartStateSnapshot[]): KartStateSnapshot[] {
  return [...karts].sort((a, b) => {
    if (b.kills !== a.kills) return b.kills - a.kills;
    if (a.deaths !== b.deaths) return a.deaths - b.deaths;
    if (b.assists !== a.assists) return b.assists - a.assists;
    return b.damageDealt - a.damageDealt;
  });
}

export function determineWinners(sorted: KartStateSnapshot[]): KartStateSnapshot[] {
  if (sorted.length === 0) return [];
  const top = sorted[0]!;
  return sorted.filter(
    (k) => k.kills === top.kills && k.deaths === top.deaths && k.assists === top.assists
  );
}

interface StoredPlayerInput {
  input: SimInput;
  receivedAtSimSec: number;
  latchedFire: boolean;
  latchedRecover: boolean;
  queue: Array<{ seq: number; input: SimInput }>;
  lastQueuedSeq: number;
}

const NEUTRAL_INPUT: SimInput = {
  throttle: 0,
  steer: 0,
  drift: false,
  fire: false,
  recover: false,
};

export class ArenaSimulation {
  readonly roomId: string;
  readonly roomCode: string;
  roomName: string;
  isPrivate: boolean;
  hostId = '';
  map: MapDefinition;
  phase: MatchPhase = 'waiting';
  tick = 0;
  round = 0;
  timeRemainingSec: number;
  phaseTimerSec = 0;
  matchDurationSec: number;
  countdownSec: number;
  resultsDurationSec: number;
  botDifficulty: BotDifficulty;
  readonly ctx: CombatContext;
  private botBrains = new Map<string, BotBrainState>();
  private latestInputs = new Map<string, StoredPlayerInput>();
  private finishOrder: KartStateSnapshot[] | null = null;

  constructor(cfg: ArenaConfig) {
    this.roomId = cfg.roomId;
    this.roomCode = cfg.roomCode;
    this.roomName = cfg.roomName;
    this.isPrivate = cfg.isPrivate;
    this.map = MAPS[cfg.mapId];
    this.matchDurationSec = cfg.matchDurationSec ?? GAME_CONFIG.matchDurationSec;
    this.countdownSec = cfg.countdownSec ?? GAME_CONFIG.countdownSec;
    this.resultsDurationSec = cfg.resultsDurationSec ?? GAME_CONFIG.resultsDurationSec;
    this.timeRemainingSec = this.matchDurationSec;
    this.botDifficulty = cfg.botDifficulty ?? 'normal';

    this.ctx = {
      map: this.map,
      karts: new Map(),
      projectiles: [],
      boxes: createMysteryBoxes(this.map),
      killFeed: [],
      events: [],
      simTimeSec: 0,
      nextIdCounter: 0,
      rng: createSeededRng(cfg.seed ?? Date.now()),
    };

    if (cfg.botCount && cfg.botCount > 0) {
      this.spawnBots(cfg.botCount);
    }
  }

  setMap(mapId: MapId): void {
    this.map = MAPS[mapId];
    this.ctx.map = this.map;
    this.resetMatchEntities();
  }

  getActiveHumanCount(): number {
    let n = 0;
    for (const k of this.ctx.karts.values()) {
      if (!k.isBot) n++;
    }
    return n;
  }

  getBotCount(): number {
    let n = 0;
    for (const k of this.ctx.karts.values()) {
      if (k.isBot) n++;
    }
    return n;
  }

  spawnBots(count: number): void {
    const capped = Math.min(count, GAME_CONFIG.maxPlayers - this.getActiveHumanCount());
    for (let i = 0; i < capped; i++) {
      const id = `bot_${i + 1}`;
      if (this.ctx.karts.has(id)) continue;
      const sp = this.map.spawnPoints[(i * 3) % this.map.spawnPoints.length]!;
      const loadout: KartLoadout = {
        ...DEFAULT_LOADOUT,
        chassis: KART_CHASSIS_CATALOG[i % KART_CHASSIS_CATALOG.length]!.id,
        driver: DRIVER_CATALOG[i % DRIVER_CATALOG.length]!.id,
        bodyColor: BODY_COLOR_PALETTE[i % BODY_COLOR_PALETTE.length]!,
      };
      const name = `${BOT_NAME_POOL[i % BOT_NAME_POOL.length]!} [BOT]`;
      const bot = createKartEntity(id, name, sp, loadout, true);
      this.ctx.karts.set(id, bot);
      this.botBrains.set(id, createBotBrain(this.map, i));
    }
  }

  addHumanPlayer(id: string, name: string, loadout: KartLoadout = DEFAULT_LOADOUT): KartEntity {
    if (this.getActiveHumanCount() >= GAME_CONFIG.maxPlayers) {
      throw new Error('Room is full (20/20 players)');
    }
    // Evict one bot if total karts would exceed 20
    if (this.ctx.karts.size >= GAME_CONFIG.maxPlayers) {
      for (const [kid, k] of this.ctx.karts.entries()) {
        if (k.isBot) {
          this.ctx.karts.delete(kid);
          this.botBrains.delete(kid);
          break;
        }
      }
    }
    const sp = this.map.spawnPoints[this.ctx.karts.size % this.map.spawnPoints.length]!;
    const kart = createKartEntity(id, name, sp, loadout, false);
    this.ctx.karts.set(id, kart);
    if (!this.hostId) this.hostId = id;
    if (this.finishOrder && !this.finishOrder.some((fk) => fk.id === id)) {
      this.finishOrder.push(toKartSnapshot(kart));
    }
    return kart;
  }

  removePlayer(id: string): void {
    this.ctx.karts.delete(id);
    this.botBrains.delete(id);
    this.latestInputs.delete(id);
    if (this.finishOrder) {
      this.finishOrder = this.finishOrder.filter((fk) => fk.id !== id);
    }
    if (this.hostId === id) {
      this.hostId = '';
      for (const k of this.ctx.karts.values()) {
        if (!k.isBot) {
          this.hostId = k.id;
          break;
        }
      }
    }
  }

  setInput(
    playerId: string,
    input: SimInput,
    seq?: number,
    options?: { latchFire?: boolean; latchRecover?: boolean }
  ): void {
    const prev = this.latestInputs.get(playerId);
    this.latestInputs.set(playerId, {
      input: { ...input },
      receivedAtSimSec: this.ctx.simTimeSec,
      latchedFire: Boolean(prev?.latchedFire) || input.fire || Boolean(options?.latchFire),
      latchedRecover: Boolean(prev?.latchedRecover) || input.recover || Boolean(options?.latchRecover),
      queue: [],
      lastQueuedSeq: seq ?? prev?.lastQueuedSeq ?? -1,
    });
    const k = this.ctx.karts.get(playerId);
    if (k && seq !== undefined) k.lastAckSeq = seq;
  }

  enqueueInputs(playerId: string, items: Array<{ seq: number; input: SimInput }>): void {
    if (items.length === 0) return;
    let entry = this.latestInputs.get(playerId);
    if (!entry) {
      entry = {
        input: { ...items[0]!.input },
        receivedAtSimSec: this.ctx.simTimeSec,
        latchedFire: false,
        latchedRecover: false,
        queue: [],
        lastQueuedSeq: -1,
      };
      this.latestInputs.set(playerId, entry);
    }

    entry.receivedAtSimSec = this.ctx.simTimeSec;

    if (this.phase !== 'active') {
      const last = items[items.length - 1]!;
      entry.input = { ...last.input };
      entry.lastQueuedSeq = Math.max(entry.lastQueuedSeq, last.seq);
      const k = this.ctx.karts.get(playerId);
      if (k) k.lastAckSeq = Math.max(k.lastAckSeq, last.seq);
      return;
    }

    for (const item of items) {
      if (item.seq <= entry.lastQueuedSeq) continue;
      entry.lastQueuedSeq = item.seq;
      entry.queue.push({ seq: item.seq, input: { ...item.input } });
    }
    while (entry.queue.length > 5) {
      const dropped = entry.queue.shift()!;
      entry.input = dropped.input;
    }
  }

  startCountdown(): void {
    if (this.phase === 'waiting' || this.phase === 'results') {
      this.resetMatchEntities();
      this.round++;
      this.phase = 'countdown';
      this.phaseTimerSec = this.countdownSec;
    }
  }

  startImmediately(): void {
    this.resetMatchEntities();
    this.round++;
    this.phase = 'active';
    this.timeRemainingSec = this.matchDurationSec;
    this.phaseTimerSec = 0;
  }

  resetMatchEntities(): void {
    this.finishOrder = null;
    this.timeRemainingSec = this.matchDurationSec;
    this.ctx.projectiles = [];
    this.ctx.killFeed = [];
    this.ctx.boxes = createMysteryBoxes(this.map);
    this.latestInputs.clear();
    let idx = 0;
    for (const k of this.ctx.karts.values()) {
      const sp = this.map.spawnPoints[(idx * 7) % this.map.spawnPoints.length]!;
      idx++;
      k.x = sp.x;
      k.y = sp.y;
      k.z = sp.z;
      k.yaw = sp.yaw;
      k.vx = 0;
      k.vy = 0;
      k.vz = 0;
      k.pitch = 0;
      k.roll = 0;
      k.hp = k.maxHp;
      k.shieldHp = 0;
      k.alive = true;
      k.respawnTimer = 0;
      k.spawnProtection = GAME_CONFIG.spawnProtectionSec;
      k.weaponId = null;
      k.weaponAmmo = 0;
      k.weaponCooldown = 0;
      k.drifting = false;
      k.driftCharge = 0;
      k.driftBoostTimer = 0;
      k.padTimer = 0;
      k.turboRushTimer = 0;
      k.spinShieldTimer = 0;
      k.ghostTimer = 0;
      k.frostTimer = 0;
      k.kills = 0;
      k.deaths = 0;
      k.assists = 0;
      k.streak = 0;
      k.bestStreak = 0;
      k.damageDealt = 0;
      k.damageTaken = 0;
      k.boxesCollected = 0;
      k.shotsFired = 0;
      k.shotsHit = 0;
      k.driftBoostsCount = 0;
      k.boosting = false;
      k.onPad = false;
      k.speed = k.steerAngle = k.wheelSpin = k.recoverCooldown = 0;
      k.grounded = true;
      k.ready = k.isBot;
      k.lastAttackerId = null;
      k.lastDamagedAt = -999;
      if (k.isBot) this.botBrains.set(k.id, createBotBrain(this.map, idx - 1));
      k.recentDamagers.clear();
      k.spinHitCooldowns.clear();
      k.spinHitRecordedTargets.clear();
      k.lastGroundedPos = { x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw };
    }
  }

  step(dt: number = GAME_CONFIG.simDt): {
    events: ExplosionEvent[];
    pickups: { kartId: string; weaponId: string; boxId: number }[];
  } {
    this.tick += 1;
    this.ctx.simTimeSec += dt;
    this.ctx.events = [];

    // State machine transitions
    if (this.phase === 'waiting') {
      if (!this.isPrivate && this.getActiveHumanCount() >= GAME_CONFIG.minPlayersPublicStart) {
        this.startCountdown();
      }
      return { events: [], pickups: [] };
    }

    if (this.phase === 'countdown') {
      this.phaseTimerSec = Math.max(0, this.phaseTimerSec - dt);
      if (this.phaseTimerSec <= 0) {
        this.phase = 'active';
        this.timeRemainingSec = this.matchDurationSec;
      }
      return { events: [], pickups: [] };
    }

    if (this.phase === 'finished') {
      this.phaseTimerSec = Math.max(0, this.phaseTimerSec - dt);
      if (this.phaseTimerSec <= 0) {
        this.phase = 'celebration';
        this.phaseTimerSec = GAME_CONFIG.celebrationSec;
      }
      return { events: [], pickups: [] };
    }

    if (this.phase === 'celebration') {
      this.phaseTimerSec = Math.max(0, this.phaseTimerSec - dt);
      if (this.phaseTimerSec <= 0) {
        this.phase = 'results';
        this.phaseTimerSec = this.resultsDurationSec;
      }
      return { events: [], pickups: [] };
    }

    if (this.phase === 'results') {
      this.phaseTimerSec = Math.max(0, this.phaseTimerSec - dt);
      if (this.phaseTimerSec <= 0) {
        if (!this.isPrivate && this.getActiveHumanCount() >= GAME_CONFIG.minPlayersPublicStart) {
          this.startCountdown();
        } else {
          this.resetMatchEntities();
          this.phase = 'waiting';
        }
      }
      return { events: [], pickups: [] };
    }

    // Active combat simulation
    this.timeRemainingSec = Math.max(0, this.timeRemainingSec - dt);
    if (this.timeRemainingSec <= 0) {
      this.finishOrder = Array.from(this.ctx.karts.values(), toKartSnapshot);
      this.phase = 'finished';
      this.phaseTimerSec = GAME_CONFIG.finishedFreezeSec;
      return { events: [], pickups: [] };
    }

    const kartList = Array.from(this.ctx.karts.values());
    for (const k of kartList) {
      let input: SimInput;
      if (k.isBot) {
        const brain = this.botBrains.get(k.id) ?? createBotBrain(this.map, 0);
        this.botBrains.set(k.id, brain);
        input = computeBotInput(
          k,
          brain,
          this.map,
          kartList,
          this.ctx.boxes,
          this.ctx.projectiles,
          this.botDifficulty,
          dt,
          this.ctx.rng
        );
      } else {
        const entry = this.latestInputs.get(k.id);
        if (!entry || this.ctx.simTimeSec - entry.receivedAtSimSec > GAME_CONFIG.staleInputTimeoutSec) {
          if (entry) {
            entry.latchedFire = false;
            entry.latchedRecover = false;
            entry.queue.length = 0;
          }
          input = NEUTRAL_INPUT;
        } else if (entry.queue.length > 0) {
          const next = entry.queue.shift()!;
          entry.input = next.input;
          k.lastAckSeq = Math.max(k.lastAckSeq, next.seq);
          input = {
            ...next.input,
            fire: next.input.fire || entry.latchedFire,
            recover: next.input.recover || entry.latchedRecover,
          };
          entry.latchedFire = false;
          entry.latchedRecover = false;
        } else {
          input = {
            ...entry.input,
            fire: entry.input.fire || entry.latchedFire,
            recover: entry.input.recover || entry.latchedRecover,
          };
          entry.latchedFire = false;
          entry.latchedRecover = false;
        }
      }

      stepKartPhysics(k, input, this.map, dt, true);
      if (input.fire) {
        fireWeapon(this.ctx, k);
      }
    }

    resolveKartCollisions(kartList);
    const pickups = stepMysteryBoxes(this.ctx, dt);
    stepCombat(this.ctx, dt);

    return { events: this.ctx.events, pickups };
  }

  getSnapshot(spectatorCount = 0, serverTimeMs?: number): MatchSnapshot {
    const karts = this.finishOrder
      ? this.finishOrder
          .filter((kart) => this.ctx.karts.has(kart.id))
          .map((kart) => ({
            ...kart,
            connected: this.ctx.karts.get(kart.id)!.connected,
            ready: this.ctx.karts.get(kart.id)!.ready,
          }))
      : Array.from(this.ctx.karts.values(), toKartSnapshot);
    return {
      roomId: this.roomId,
      roomCode: this.roomCode,
      roomName: this.roomName,
      isPrivate: this.isPrivate,
      hostId: this.hostId,
      mapId: this.map.id,
      phase: this.phase,
      round: this.round,
      tick: this.tick,
      serverTimeMs: serverTimeMs ?? Math.round(this.ctx.simTimeSec * 1000),
      timeRemainingSec: Number(this.timeRemainingSec.toFixed(2)),
      phaseTimerSec: Number(this.phaseTimerSec.toFixed(2)),
      maxPlayers: GAME_CONFIG.maxPlayers,
      activePlayerCount: this.getActiveHumanCount(),
      spectatorCount,
      botDifficulty: this.botDifficulty,
      karts,
      projectiles: this.ctx.projectiles.map((p) => ({
        id: p.id,
        ownerId: p.ownerId,
        weaponId: p.weaponId,
        x: Number(p.x.toFixed(2)),
        y: Number(p.y.toFixed(2)),
        z: Number(p.z.toFixed(2)),
        vx: Number(p.vx.toFixed(2)),
        vy: Number(p.vy.toFixed(2)),
        vz: Number(p.vz.toFixed(2)),
        radius: p.radius,
        armed: p.armed,
        ttl: Number(p.ttl.toFixed(2)),
      })),
      boxes: this.ctx.boxes.map((b) => ({ ...b })),
      killFeed: [...this.ctx.killFeed],
    };
  }
}
