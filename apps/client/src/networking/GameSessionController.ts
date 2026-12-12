import { Client, type Room } from '@colyseus/sdk';
import {
  GAME_CONFIG,
  decodeFrame,
  type MatchFrame,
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
import { ArenaSimulation, determineWinners, sortLeaderboard, type SimInput } from '@tka/simulation';
import type { SoundEngine } from '../audio/SoundEngine.js';
import type { ArenaRenderer } from '../rendering/ArenaRenderer.js';
import { useGameStore } from '../stores/gameStore.js';
import { NetSmoother } from './NetSmoother.js';

function resolveServerEndpoints(): { httpUrl: string; wsUrl: string } {
  const raw = (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim();
  if (raw) {
    const withProto = /^(https?|wss?):\/\//i.test(raw) ? raw : `https://${raw}`;
    const clean = withProto.replace(/\/+$/, '');
    const httpUrl = clean.replace(/^ws:/i, 'http:').replace(/^wss:/i, 'https:');
    const wsUrl = clean.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
    return { httpUrl, wsUrl };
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

export class GameSessionController {
  private room: Room | null = null;
  private localSim: ArenaSimulation | null = null;
  private localId = 'local';
  private isSpectator = false;
  private sessionRevision = 0;
  private sound: SoundEngine;
  private renderer: ArenaRenderer | null = null;

  private simAcc = 0;
  private inputSendAcc = 0;
  private hudSyncAcc = 0;
  private netHudAcc = 0;
  private pingAcc = 0;
  private seq = 0;
  private pendingSubTickFire = false;
  private pendingSubTickRecover = false;
  private netSmoother = new NetSmoother();

  private lastWeaponId: WeaponId | null = null;
  private lastWeaponAmmo = -1;
  private lastHudHp = -1;
  private lastHudShieldHp = -1;
  private lastKillEventId: number | string | null = null;
  private lastHudSyncMs = 0;
  private lastInputSentAtMs = 0;
  private lastSentSeq = -1;
  private lastSentThrottle = 0;
  private lastSentSteer = 0;
  private lastSentDrift = false;
  private lastSentFire = false;
  private lastSentRecover = false;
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
    if (!navigator.onLine) {
      useGameStore.getState().setServerStatus({ reachable: false, onlinePlayers: 0, rooms: [] });
      return;
    }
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
      roomId: `practice_${Date.now()}`,
      roomCode: 'PRACTC',
      seed: Math.floor(Math.random() * 0xffffffff),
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
      const res = await fetch(`${httpUrl}/api/rooms/resolve/${code}${spectator ? '?spectator=1' : ''}`);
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
    const leaving = this.leaveSession();
    const revision = this.sessionRevision;
    await leaving;
    if (revision !== this.sessionRevision) return;
    const store = useGameStore.getState();
    store.setLoading(true, 35, 'Connecting to Authoritative Arena Server...');
    const { wsUrl } = resolveServerEndpoints();
    const client = new Client(wsUrl);

    const joinOptions = {
      name: store.profile.guestName,
      frameV1: true,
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

      if (revision !== this.sessionRevision) { await room.leave(); return; }
      this.enterRoom(room, Boolean(params.spectator));
    } catch (err) {
      if (revision !== this.sessionRevision) return;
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

  async restoreSession(): Promise<boolean> {
    let token: string | null;
    try { token = sessionStorage.getItem('tka.reconnectToken'); } catch { return false; }
    if (!token) return false;
    const revision = ++this.sessionRevision;
    const store = useGameStore.getState();
    store.setLoading(true, 45, 'Rejoining your race…');
    try {
      const room = await new Client(resolveServerEndpoints().wsUrl).reconnect(token);
      if (revision !== this.sessionRevision) { await room.leave(); return false; }
      this.enterRoom(room, false);
      return true;
    } catch {
      if (revision === this.sessionRevision) {
        try { sessionStorage.removeItem('tka.reconnectToken'); } catch {}
        store.setLoading(false);
      }
      return false;
    }
  }

  private enterRoom(room: Room, spectator: boolean): void {
    this.room = room;
    this.localId = room.sessionId;
    this.isSpectator = spectator;
    this.resetTracking();
    room.reconnection.minUptime = 0;
    this.bindRoomHandlers(room);
    useGameStore.getState().setSessionMode('online');
    room.send('request_sync');
    room.send('ping', { clientTime: performance.now() });
  }

  private bindRoomHandlers(room: Room): void {
    room.onMessage('welcome', (msg: { sessionId: string; isSpectator: boolean; snapshot: MatchSnapshot }) => {
      if (room !== this.room) return;
      try { sessionStorage.setItem('tka.reconnectToken', room.reconnectionToken); } catch {}
      useGameStore.getState().setLoading(false);
      this.localId = msg.sessionId;
      this.seq = Math.max(this.seq, msg.snapshot.karts.find(k => k.id === msg.sessionId)?.lastAckSeq ?? 0);
      this.isSpectator = msg.isSpectator;
      this.pushSnapshot(msg.snapshot);
      const screen = msg.snapshot.phase === 'waiting' ? 'lobby' : 'playing';
      useGameStore.getState().setScreen(screen);
    });

    room.onMessage('state_frame', (frame: MatchFrame) => {
      const base = this.netSmoother.snapshotBuffer.at(-1)?.snapshot;
      if (room === this.room && base) this.pushSnapshot(decodeFrame(base, frame), true);
    });

    room.onMessage('state_snapshot', (snap: MatchSnapshot) => {
      if (room !== this.room) return;
      this.pushSnapshot(snap, false);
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
      this.playEventsAudio(events, local);
    });

    room.onMessage('weapon_rolled', (msg: { weaponId: WeaponId }) => {
      this.triggerRoulette(msg.weaponId);
    });

    room.onMessage('error_notice', (msg: { message: string }) => {
      useGameStore.getState().updateHud({ bannerText: msg.message, bannerColor: '#f87171' });
    });

    room.onMessage('pong', (msg: { clientTime: number; serverTime?: number }) => {
      const nowMs = performance.now();
      if (typeof msg.serverTime === 'number') {
        this.netSmoother.onPong(msg.clientTime, msg.serverTime, nowMs);
        this.pingMs = this.netSmoother.getDebugMetrics().pingMs;
      } else {
        this.pingMs = Math.max(1, Math.round(nowMs - msg.clientTime));
      }
    });

    room.onDrop(() => {
      if (room === this.room) useGameStore.getState().setLoading(true, 45, 'Connection interrupted · rejoining…');
    });
    room.onReconnect(() => {
      if (room === this.room) room.send('request_sync');
    });
    room.onLeave(() => {
      if (room !== this.room) return;
      this.room = null;
      void this.leaveSession();
      const store = useGameStore.getState();
      store.setLoading(false);
      store.setScreen('menu');
      store.setErrorModal({ title: 'Session ended', message: 'Your seat has expired. Join a new room or play practice.' });
    });
  }

  private pushSnapshot(snap: MatchSnapshot, throttleHud = false): void {
    this.netSmoother.pushSnapshot(snap, this.localId, performance.now());
    this.processSnapshotFeedback(snap, throttleHud);
  }

  private processSnapshotFeedback(snap: MatchSnapshot, throttleHud = false): void {
    const local = snap.karts.find((k) => k.id === this.localId);
    let importantChange = false;
    if (local) {
      if (this.localSim && this.lastWeaponId === null && local.weaponId !== null) {
        this.triggerRoulette(local.weaponId);
      }
      if (this.lastWeaponId !== local.weaponId || this.lastWeaponAmmo !== local.weaponAmmo) {
        importantChange = true;
      }
      if (this.lastWeaponId && !local.weaponId) useGameStore.getState().updateHud({ bannerText: null });
      this.lastWeaponId = local.weaponId;
      this.lastWeaponAmmo = local.weaponAmmo;

      if (local.hp !== this.lastHudHp || local.shieldHp !== this.lastHudShieldHp) {
        this.lastHudHp = local.hp;
        this.lastHudShieldHp = local.shieldHp;
        importantChange = true;
      }

      if (local.damageTaken > this.lastDamageTaken) {
        this.damageFlashTimer = 0.45;
        this.sound.playCollision(0.8);
        importantChange = true;
      }
      this.lastDamageTaken = local.damageTaken;

      if (local.shotsHit > this.lastShotsHit) {
        this.hitMarkerTimer = 0.25;
        importantChange = true;
      }
      this.lastShotsHit = local.shotsHit;

      if (this.lastAlive !== local.alive) {
        importantChange = true;
      }
      if (!this.lastAlive && local.alive) {
        this.sound.playRespawn();
      }
      this.lastAlive = local.alive;
    }

    const headKillId = snap.killFeed[0]?.eventId ?? null;
    if (headKillId !== this.lastKillEventId) {
      this.lastKillEventId = headKillId;
      importantChange = true;
    }

    if (this.lastPhase !== snap.phase) {
      importantChange = true;
      if (snap.phase === 'active') this.sound.playCountdown(true);
      if (snap.phase === 'celebration') this.sound.playVictory();
      if (snap.phase === 'countdown') this.recordedCurrentMatch = false;
      this.lastPhase = snap.phase;
    }

    if (['finished', 'celebration', 'results'].includes(snap.phase) && !this.recordedCurrentMatch && local) {
      this.recordedCurrentMatch = true;
      const sorted = sortLeaderboard(snap.karts);
      const rank = determineWinners(sorted).some(k => k.id === local.id) ? 1 : sorted.findIndex(k => k.id === local.id) + 1;
      useGameStore.getState().recordMatchResult({
        matchId: `${snap.roomId}/${snap.round}`,
        mapId: snap.mapId,
        mode: this.localSim ? 'practice' : 'online',
        rank,
        players: snap.karts.length,
        kills: local.kills,
        deaths: local.deaths,
        assists: local.assists,
        boxesCollected: local.boxesCollected,
        driftBoosts: local.driftBoostsCount,
        bestStreak: local.bestStreak,
        durationSec: this.localSim?.matchDurationSec ?? GAME_CONFIG.matchDurationSec,
      });
    }

    useGameStore.getState().setSnapshot(snap);
    const nowMs = performance.now();
    if (!throttleHud || importantChange || nowMs - this.lastHudSyncMs >= 80) {
      this.syncHudFromSnapshot(snap, false);
    }
  }

  private triggerRoulette(weaponId: WeaponId): void {
    this.sound.playPickup();
    if (this.rouletteTimer !== null) clearInterval(this.rouletteTimer);
    useGameStore.getState().updateHud({ rouletteWeapon: weaponId, rouletteSpinning: true });
    let ticks = 0;
    this.rouletteTimer = window.setInterval(() => {
      ticks++;
      this.sound.playRouletteTick();
      if (ticks >= 5) {
        if (this.rouletteTimer !== null) clearInterval(this.rouletteTimer);
        this.rouletteTimer = null;
        useGameStore.getState().updateHud({
          rouletteWeapon: weaponId,
          rouletteSpinning: false,
          bannerText: `${WEAPONS[weaponId].name.toUpperCase()} READY!`,
          bannerColor: WEAPONS[weaponId].color,
        });
      }
    }, 95);
  }

  private playEventsAudio(
    events: ExplosionEvent[],
    local?: KartStateSnapshot | null
  ): void {
    for (const ev of events) {
      if (ev.kind === 'explosion' || ev.kind === 'elimination') {
        this.sound.playExplosion(local ?? undefined, ev, ev.kind === 'elimination', ev.weaponId);
      } else if (ev.kind === 'shock_ring') {
        this.sound.playExplosion(local ?? undefined, ev, false, 'shock_ring');
      } else if (ev.kind === 'hit' || ev.kind === 'frost') {
        this.sound.playWeaponHit(ev.weaponId, local ?? undefined, ev);
      }
    }
  }

  private isSeekerTargetingLocal(snap: MatchSnapshot): boolean {
    const local = snap.karts.find((k) => k.id === this.localId);
    if (!local || !local.alive) return false;
    for (const p of snap.projectiles) {
      if (p.weaponId !== 'seeker_orb' || p.ownerId === this.localId) continue;
      const dx = local.x - p.x;
      const dz = local.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 44 || Math.abs(local.y + 0.8 - p.y) > 5) continue;
      const toKart = Math.atan2(dx, dz);
      const pAng = Math.atan2(p.vx, p.vz);
      const diff = Math.abs(Math.atan2(Math.sin(toKart - pAng), Math.cos(toKart - pAng)));
      if (diff < 0.95) return true;
    }
    return false;
  }

  private syncHudFromSnapshot(snap: MatchSnapshot, force: boolean): void {
    this.lastHudSyncMs = performance.now();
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
      seekerLockWarning: this.isSeekerTargetingLocal(snap),
      pingMs: this.pingMs,
      fps: this.fpsValue,
      netDebug: this.netSmoother.getDebugMetrics(),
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
      ...(this.renderer ? { renderStats: this.renderer.getRenderStats() } : {}),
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
    this.sessionRevision++;
    const room = this.room;
    this.room = null;
    try { sessionStorage.removeItem('tka.reconnectToken'); } catch {}
    if (this.rouletteTimer !== null) clearInterval(this.rouletteTimer);
    this.rouletteTimer = null;
    const store = useGameStore.getState();
    store.setSnapshot(null);
    store.setScoreboardOpen(false);
    store.setSettingsOpen(false);
    store.updateHud({ rouletteWeapon: null, rouletteSpinning: false, bannerText: null });
    this.localSim = null;
    this.netSmoother.reset();
    this.sound.updateKartAudio(false, 0, false, false);
    store.setSessionMode('none');
    if (room) await room.leave().catch(() => {});
  }

  private resetTracking(): void {
    this.simAcc = 0;
    this.inputSendAcc = 0;
    this.hudSyncAcc = 0;
    this.netHudAcc = 0;
    this.pingAcc = 0;
    this.seq = 0;
    this.pendingSubTickFire = false;
    this.pendingSubTickRecover = false;
    this.netSmoother.reset();
    this.lastWeaponId = null;
    this.lastWeaponAmmo = -1;
    this.lastHudHp = -1;
    this.lastHudShieldHp = -1;
    this.lastKillEventId = null;
    this.lastHudSyncMs = 0;
    this.lastInputSentAtMs = 0;
    this.lastSentSeq = -1;
    this.lastSentThrottle = 0;
    this.lastSentSteer = 0;
    this.lastSentDrift = false;
    this.lastSentFire = false;
    this.lastSentRecover = false;
    this.lastDamageTaken = 0;
    this.lastShotsHit = 0;
    this.lastAlive = true;
    this.lastPhase = 'waiting';
    this.recordedCurrentMatch = false;
  }

  frame(dt: number, input: SimInput, renderer: ArenaRenderer, elapsedSec = dt): MatchSnapshot | null {
    const store = useGameStore.getState();
    if (elapsedSec > 0) {
      this.fpsSamples.push(elapsedSec);
      if (this.fpsSamples.length > 24) this.fpsSamples.shift();
      this.fpsValue = Math.round(this.fpsSamples.length / this.fpsSamples.reduce((a, b) => a + b, 0));
    }

    this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);

    const nowSec = performance.now() / 1000;
    if (store.screen !== 'playing') {
      this.hudSyncAcc += elapsedSec;
      if (this.hudSyncAcc >= 0.25) {
        this.hudSyncAcc = 0;
        store.updateHud({ fps: this.fpsValue, renderStats: renderer.getRenderStats() });
      }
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
      if (!pauseOffline && this.localSim.phase !== 'results') {
        this.localSim.setInput(this.localId, input);
        this.simAcc += Math.min(0.1, dt);
        while (this.simAcc >= GAME_CONFIG.simDt) {
          this.simAcc -= GAME_CONFIG.simDt;
          const before = this.localSim.ctx.karts.get(this.localId);
          const prevWeapon = before?.weaponId;
          const shotsBefore = before?.shotsFired ?? 0;
          const { events } = this.localSim.step(GAME_CONFIG.simDt);
          const k = this.localSim.ctx.karts.get(this.localId);
          if (events.length > 0) {
            renderer.triggerEvents(events, this.localSim.map);
            this.playEventsAudio(events, k);
          }
          if (input.fire && prevWeapon && k && k.shotsFired > shotsBefore) {
            this.sound.playWeaponFire(prevWeapon, k, k);
          }
        }
      }
      const snap = this.localSim.getSnapshot(0);
      this.hudSyncAcc += dt;
      if (this.hudSyncAcc >= 0.05 || this.lastPhase !== snap.phase) {
        this.hudSyncAcc = 0;
        this.processSnapshotFeedback(snap);
      }
      const local = snap.karts.find((k) => k.id === this.localId) ?? null;
      this.sound.updateKartAudio(
        Boolean(local?.alive && snap.phase === 'active' && !pauseOffline),
        local?.speed ?? 0,
        Boolean(local?.boosting),
        Boolean(local?.drifting)
      );
      if (!pauseOffline && snap.phase === 'active') {
        this.sound.updateWeaponTravelAudio(snap, local, dt);
      }
      renderer.renderMatch(snap, this.localId, store.cameraMode, nowSec, dt, input.throttle < -0.1, elapsedSec * 1000);
      return snap;
    }

    // Online Mode
    if (this.room && !this.room.reconnection.isReconnecting) {
      const snapNow = store.latestSnapshot;
      this.netSmoother.stepFrameSmoothing(dt, snapNow ? MAPS[snapNow.mapId] : null);
      if (!this.isSpectator && snapNow?.phase === 'active') {
        this.simAcc += Math.min(0.1, dt);
        while (this.simAcc >= GAME_CONFIG.simDt) {
          this.simAcc -= GAME_CONFIG.simDt;
          this.seq += 1;
          if (input.fire) this.pendingSubTickFire = true;
          if (input.recover) this.pendingSubTickRecover = true;
          const firedWeapon = this.netSmoother.predictLocalStep(
            this.seq,
            input,
            MAPS[snapNow.mapId],
            this.localId,
            true
          );
          if (firedWeapon && this.netSmoother.predictedKart) {
            this.sound.playWeaponFire(
              firedWeapon,
              this.netSmoother.predictedKart,
              this.netSmoother.predictedKart
            );
          }
        }

        this.inputSendAcc += dt;
        const inputChanged =
          input.throttle !== this.lastSentThrottle ||
          Math.abs(input.steer - this.lastSentSteer) > 0.02 ||
          input.drift !== this.lastSentDrift ||
          input.fire !== this.lastSentFire ||
          input.recover !== this.lastSentRecover;
        const nowInputMs = performance.now();
        if (
          this.inputSendAcc >= 1 / GAME_CONFIG.inputSendHz ||
          (this.seq > this.lastSentSeq && inputChanged && nowInputMs - this.lastInputSentAtMs >= 17)
        ) {
          this.inputSendAcc = 0;
          this.lastInputSentAtMs = nowInputMs;
          this.lastSentSeq = this.seq;
          this.lastSentThrottle = input.throttle;
          this.lastSentSteer = input.steer;
          this.lastSentDrift = input.drift;
          this.lastSentFire = input.fire;
          this.lastSentRecover = input.recover;
          const payloadInput: SimInput = {
            ...input,
            fire: input.fire || this.pendingSubTickFire,
            recover: input.recover || this.pendingSubTickRecover,
          };
          this.pendingSubTickFire = false;
          this.pendingSubTickRecover = false;
          this.room.send('input', this.netSmoother.buildOutgoingInputPacket(this.seq, payloadInput));
        }
      }

      this.pingAcc += dt;
      if (this.pingAcc >= 1.5) {
        this.pingAcc = 0;
        this.room.send('ping', { clientTime: performance.now() });
      }

      const renderSnap = this.netSmoother.getInterpolatedSnapshot(performance.now(), dt, this.localId) ?? snapNow;
      this.netHudAcc += dt;
      if (this.netHudAcc >= 0.15) {
        this.netHudAcc = 0;
        const nowMs = performance.now();
        if (nowMs - this.lastHudSyncMs >= 140) {
          this.lastHudSyncMs = nowMs;
          store.updateHud({
            netDebug: this.netSmoother.getDebugMetrics(),
            fps: this.fpsValue,
            renderStats: renderer.getRenderStats(),
            ...(renderSnap ? { seekerLockWarning: this.isSeekerTargetingLocal(renderSnap) } : {}),
          });
        }
      }
      if (renderSnap) {
        const local = renderSnap.karts.find((k) => k.id === this.localId) ?? null;
        this.sound.updateKartAudio(
          Boolean(local?.alive && renderSnap.phase === 'active'),
          local?.speed ?? 0,
          Boolean(local?.boosting),
          Boolean(local?.drifting)
        );
        if (renderSnap.phase === 'active') {
          this.sound.updateWeaponTravelAudio(renderSnap, local, dt);
        }
        renderer.renderMatch(renderSnap, this.localId, store.cameraMode, nowSec, dt, input.throttle < -0.1, elapsedSec * 1000);
      }
      return renderSnap;
    }

    return null;
  }
}
