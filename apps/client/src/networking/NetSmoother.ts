import {
  GAME_CONFIG,
  MAPS,
  WEAPONS,
  type KartStateSnapshot,
  type MapDefinition,
  type MatchSnapshot,
  type MysteryBoxSnapshot,
  type ProjectileSnapshot,
  type WeaponId,
} from '@tka/shared';
import {
  clamp,
  createKartEntity,
  normalizeAngle,
  sampleGroundHeight,
  stepKartPhysics,
  type KartEntity,
  type SimInput,
} from '@tka/simulation';

export interface BufferedSnapshot {
  receivedAtMs: number;
  snapshot: MatchSnapshot;
}

export interface PendingInputEntry {
  seq: number;
  input: SimInput;
  firedWeaponId?: WeaponId;
}

export interface CosmeticProjectile {
  id: string;
  clientSeq: number;
  ownerId: string;
  weaponId: WeaponId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  armed: boolean;
  ttl: number;
  ageSec: number;
  matchedServerId: string | null;
  blendX: number;
  blendY: number;
  blendZ: number;
}

export interface NetDebugMetrics {
  pingMs: number;
  jitterMs: number;
  snapshotIntervalMs: number;
  interpBufferMs: number;
  extrapolationCount: number;
  correctionCount: number;
  lastCorrectionM: number;
  maxCorrectionM: number;
}

interface RemoteDisplayState {
  x: number;
  y: number;
  z: number;
  rawX: number;
  rawY: number;
  rawZ: number;
  alive: boolean;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
}

export class NetSmoother {
  snapshotBuffer: BufferedSnapshot[] = [];
  predictedKart: KartEntity | null = null;
  pendingInputs: PendingInputEntry[] = [];
  private cosmeticProjectiles: CosmeticProjectile[] = [];
  private claimedServerProjIds = new Set<string>();
  private seenServerProjIds = new Set<string>();
  private cosmeticBlendOffsets = new Map<string, { x: number; y: number; z: number }>();
  private remoteDisplay = new Map<string, RemoteDisplayState>();
  private cosmeticCounter = 0;

  private pingMs = 0;
  private minObservedRtt = 9999;
  private clockOffsetMs = 0;
  private hasPongOffset = false;
  private snapshotIntervalMs = 1000 / GAME_CONFIG.stateSyncHz;
  private jitterMs = 0;
  private interpBufferMs = 125;
  private renderServerTimeMs = 0;
  private renderTimeInitialized = false;
  private extrapolating = false;
  private extrapolationCount = 0;

  private visualErrorOffset = { x: 0, y: 0, z: 0, yaw: 0 };
  private correctionCount = 0;
  private lastCorrectionM = 0;
  private maxCorrectionM = 0;
  readonly correctionSamples: number[] = [];

  private recentInputs: Array<{ seq: number; tick: number } & SimInput> = [];
  private readonly projNewestIds = new Set<string>();
  private readonly projBufferedIds = new Set<string>();
  private readonly projNewerIds = new Set<string>();
  private readonly olderKartById = new Map<string, KartStateSnapshot>();
  private readonly olderProjById = new Map<string, ProjectileSnapshot>();
  private readonly olderBoxById = new Map<number, MysteryBoxSnapshot>();

  reset(): void {
    this.snapshotBuffer = [];
    this.predictedKart = null;
    this.pendingInputs = [];
    this.cosmeticProjectiles = [];
    this.claimedServerProjIds.clear();
    this.seenServerProjIds.clear();
    this.cosmeticBlendOffsets.clear();
    this.remoteDisplay.clear();
    this.projNewestIds.clear();
    this.projBufferedIds.clear();
    this.projNewerIds.clear();
    this.olderKartById.clear();
    this.olderProjById.clear();
    this.olderBoxById.clear();
    this.cosmeticCounter = 0;
    this.pingMs = 0;
    this.minObservedRtt = 9999;
    this.clockOffsetMs = 0;
    this.hasPongOffset = false;
    this.snapshotIntervalMs = 1000 / GAME_CONFIG.stateSyncHz;
    this.jitterMs = 0;
    this.interpBufferMs = 125;
    this.renderServerTimeMs = 0;
    this.renderTimeInitialized = false;
    this.extrapolating = false;
    this.extrapolationCount = 0;
    this.visualErrorOffset = { x: 0, y: 0, z: 0, yaw: 0 };
    this.correctionCount = 0;
    this.lastCorrectionM = 0;
    this.maxCorrectionM = 0;
    this.correctionSamples.length = 0;
    this.recentInputs = [];
  }

  onPong(clientTimeMs: number, serverTimeMs: number, nowMs: number): void {
    const rtt = Math.max(1, nowMs - clientTimeMs);
    this.pingMs = Math.round(rtt);
    const midpointClient = clientTimeMs + rtt * 0.5;
    const sampleOffset = serverTimeMs - midpointClient;
    if (!this.hasPongOffset) {
      this.clockOffsetMs = sampleOffset;
      this.minObservedRtt = rtt;
      this.hasPongOffset = true;
      return;
    }
    this.minObservedRtt = Math.min(this.minObservedRtt * 1.01, rtt);
    // Down-weight asymmetrical jittery spikes so clock offset tracks true base latency
    const weight = rtt <= this.minObservedRtt * 1.35 + 6 ? 0.25 : 0.06;
    this.clockOffsetMs += (sampleOffset - this.clockOffsetMs) * weight;
  }

  pushSnapshot(snap: MatchSnapshot, localId: string, nowMs: number): void {
    const prev = this.snapshotBuffer.at(-1);
    if (prev) {
      if (snap.serverTimeMs < prev.snapshot.serverTimeMs && snap.phase === prev.snapshot.phase) {
        return;
      }
      const deltaServer = snap.serverTimeMs - prev.snapshot.serverTimeMs;
      const deltaArrival = nowMs - prev.receivedAtMs;
      if (snap.tick > prev.snapshot.tick && deltaServer > 0 && deltaServer < 400 && deltaArrival < 600) {
        this.snapshotIntervalMs = this.snapshotIntervalMs * 0.8 + deltaServer * 0.2;
        const transitVar = Math.min(80, Math.abs(deltaArrival - deltaServer));
        this.jitterMs = this.jitterMs * 0.75 + transitVar * 0.25;
      }
      if (snap.serverTimeMs === prev.snapshot.serverTimeMs) {
        this.snapshotBuffer[this.snapshotBuffer.length - 1] = { receivedAtMs: nowMs, snapshot: snap };
      } else {
        this.snapshotBuffer.push({ receivedAtMs: nowMs, snapshot: snap });
      }
    } else {
      if (!this.hasPongOffset) {
        this.clockOffsetMs = snap.serverTimeMs - nowMs;
      }
      this.snapshotBuffer.push({ receivedAtMs: nowMs, snapshot: snap });
    }
    if (this.snapshotBuffer.length > 16) this.snapshotBuffer.shift();

    // Reset phase timing cleanly on round/match transitions
    if (prev && prev.snapshot.phase !== snap.phase && snap.phase === 'countdown') {
      this.cosmeticProjectiles = [];
      this.claimedServerProjIds.clear();
      this.seenServerProjIds.clear();
      this.cosmeticBlendOffsets.clear();
      this.visualErrorOffset = { x: 0, y: 0, z: 0, yaw: 0 };
    }

    const authLocal = snap.karts.find((k) => k.id === localId);
    if (authLocal) {
      this.reconcileLocalKart(authLocal, MAPS[snap.mapId]);
      this.reconcileCosmeticProjectiles(snap, localId, authLocal.lastAckSeq, nowMs);
    }
  }

  private reconcileLocalKart(authLocal: KartStateSnapshot, map: MapDefinition): void {
    const hadPredicted = this.predictedKart !== null;
    const prevX = this.predictedKart?.x ?? authLocal.x;
    const prevY = this.predictedKart?.y ?? authLocal.y;
    const prevZ = this.predictedKart?.z ?? authLocal.z;
    const prevYaw = this.predictedKart?.yaw ?? authLocal.yaw;
    const wasAlive = this.predictedKart?.alive ?? authLocal.alive;

    if (!this.predictedKart) {
      this.predictedKart = createKartEntity(
        authLocal.id,
        authLocal.name,
        { id: 0, x: authLocal.x, y: authLocal.y, z: authLocal.z, yaw: authLocal.yaw },
        authLocal.loadout,
        false
      );
    }

    let writeIdx = 0;
    for (let i = 0; i < this.pendingInputs.length; i++) {
      const pending = this.pendingInputs[i]!;
      if (pending.seq > authLocal.lastAckSeq) {
        this.pendingInputs[writeIdx++] = pending;
      }
    }
    this.pendingInputs.length = writeIdx;
    Object.assign(this.predictedKart, authLocal);

    for (const pending of this.pendingInputs) {
      if (this.predictedKart.alive) {
        stepKartPhysics(this.predictedKart, pending.input, map, GAME_CONFIG.simDt, true);
      }
      this.predictedKart.weaponCooldown = Math.max(0, this.predictedKart.weaponCooldown - GAME_CONFIG.simDt);
      if (pending.firedWeaponId && this.predictedKart.weaponId === pending.firedWeaponId) {
        const def = WEAPONS[pending.firedWeaponId];
        this.predictedKart.weaponAmmo = Math.max(0, this.predictedKart.weaponAmmo - 1);
        this.predictedKart.weaponCooldown = def.cooldownSec;
        if (this.predictedKart.weaponAmmo <= 0) {
          this.predictedKart.weaponId = null;
        }
      }
    }

    if (!hadPredicted) return;

    const dx = prevX - this.predictedKart.x;
    const dy = prevY - this.predictedKart.y;
    const dz = prevZ - this.predictedKart.z;
    const dyaw = normalizeAngle(prevYaw - this.predictedKart.yaw);
    const errDist = Math.hypot(dx, dy, dz);

    this.lastCorrectionM = errDist;
    if (errDist > this.maxCorrectionM) this.maxCorrectionM = errDist;
    if (errDist > 0.005) this.correctionCount += 1;
    this.correctionSamples.push(errDist);
    if (this.correctionSamples.length > 300) this.correctionSamples.shift();

    if (!wasAlive || !authLocal.alive || errDist > 2.0) {
      this.visualErrorOffset = { x: 0, y: 0, z: 0, yaw: 0 };
      return;
    }

    this.visualErrorOffset.x += dx;
    this.visualErrorOffset.y += dy;
    this.visualErrorOffset.z += dz;
    this.visualErrorOffset.yaw = normalizeAngle(this.visualErrorOffset.yaw + dyaw);
    const offsetMag = Math.hypot(
      this.visualErrorOffset.x,
      this.visualErrorOffset.y,
      this.visualErrorOffset.z
    );
    if (offsetMag > 2.0) {
      this.visualErrorOffset = { x: 0, y: 0, z: 0, yaw: 0 };
    }
  }

  predictLocalStep(
    seq: number,
    input: SimInput,
    map: MapDefinition,
    localId: string,
    simActive: boolean
  ): WeaponId | null {
    if (!simActive || !this.predictedKart || !this.predictedKart.alive) {
      this.pendingInputs.push({ seq, input });
      if (this.pendingInputs.length > 90) this.pendingInputs.shift();
      return null;
    }

    stepKartPhysics(this.predictedKart, input, map, GAME_CONFIG.simDt, true);
    this.predictedKart.weaponCooldown = Math.max(0, this.predictedKart.weaponCooldown - GAME_CONFIG.simDt);

    let firedWeapon: WeaponId | null = null;
    if (
      input.fire &&
      this.predictedKart.weaponId &&
      this.predictedKart.weaponAmmo > 0 &&
      this.predictedKart.weaponCooldown <= 0
    ) {
      const def = WEAPONS[this.predictedKart.weaponId];
      firedWeapon = def.id;
      this.predictedKart.weaponAmmo -= 1;
      this.predictedKart.weaponCooldown = def.cooldownSec;
      if (def.category === 'projectile' || def.category === 'trap') {
        this.spawnCosmeticProjectiles(seq, localId, this.predictedKart, def.id);
      }
      if (this.predictedKart.weaponAmmo <= 0) {
        this.predictedKart.weaponId = null;
      }
    }

    this.pendingInputs.push({ seq, input, firedWeaponId: firedWeapon ?? undefined });
    if (this.pendingInputs.length > 90) this.pendingInputs.shift();
    this.recentInputs.push({
      seq,
      tick: seq,
      throttle: input.throttle,
      steer: input.steer,
      drift: input.drift,
      fire: input.fire,
      recover: input.recover,
    });
    if (this.recentInputs.length > 6) this.recentInputs.shift();
    return firedWeapon;
  }

  buildOutgoingInputPacket(seq: number, input: SimInput) {
    const history = this.recentInputs.filter((it) => it.seq < seq).slice(-4);
    return {
      seq,
      tick: seq,
      throttle: input.throttle,
      steer: input.steer,
      drift: input.drift,
      fire: input.fire,
      recover: input.recover,
      history,
    };
  }

  private spawnCosmeticProjectiles(
    seq: number,
    ownerId: string,
    kart: KartEntity,
    weaponId: WeaponId
  ): void {
    const def = WEAPONS[weaponId];
    const sinY = Math.sin(kart.yaw);
    const cosY = Math.cos(kart.yaw);
    if (weaponId === 'pop_mine') {
      this.cosmeticCounter += 1;
      this.cosmeticProjectiles.push({
        id: `cosmetic_${seq}_${this.cosmeticCounter}`,
        clientSeq: seq,
        ownerId,
        weaponId,
        x: kart.x - sinY * 2.5,
        y: kart.y + 0.4,
        z: kart.z - cosY * 2.5,
        vx: 0,
        vy: 0,
        vz: 0,
        radius: def.projectileRadius,
        armed: false,
        ttl: def.lifetimeSec,
        ageSec: 0,
        matchedServerId: null,
        blendX: 0,
        blendY: 0,
        blendZ: 0,
      });
      return;
    }

    const count = def.pelletCount ?? 1;
    const spread = def.spreadAngle ?? 0;
    for (let i = 0; i < count; i++) {
      this.cosmeticCounter += 1;
      const offset = count === 1 ? 0 : (i / (count - 1) - 0.5) * spread;
      const angle = kart.yaw + offset;
      const sx = Math.sin(angle);
      const sz = Math.cos(angle);
      this.cosmeticProjectiles.push({
        id: `cosmetic_${seq}_${this.cosmeticCounter}`,
        clientSeq: seq,
        ownerId,
        weaponId,
        x: kart.x + sx * 2.1,
        y: kart.y + 0.9,
        z: kart.z + sz * 2.1,
        vx: sx * def.projectileSpeed,
        vy: 0,
        vz: sz * def.projectileSpeed,
        radius: def.projectileRadius,
        armed: true,
        ttl: def.lifetimeSec,
        ageSec: 0,
        matchedServerId: null,
        blendX: 0,
        blendY: 0,
        blendZ: 0,
      });
    }
  }

  private reconcileCosmeticProjectiles(
    snap: MatchSnapshot,
    localId: string,
    lastAckSeq: number,
    nowMs: number
  ): void {
    const newestIds = this.projNewestIds;
    newestIds.clear();
    for (const p of snap.projectiles) newestIds.add(p.id);
    const bufferedIds = this.projBufferedIds;
    bufferedIds.clear();
    for (const entry of this.snapshotBuffer) {
      for (const p of entry.snapshot.projectiles) bufferedIds.add(p.id);
    }
    for (const sid of this.claimedServerProjIds) {
      if (!newestIds.has(sid)) {
        this.cosmeticBlendOffsets.delete(sid);
      }
      // Keep server id suppressed from delayed [older, newer] replay until drained from snapshotBuffer
      if (!bufferedIds.has(sid)) {
        this.claimedServerProjIds.delete(sid);
      }
    }
    for (const sid of this.seenServerProjIds) {
      if (!bufferedIds.has(sid)) {
        this.seenServerProjIds.delete(sid);
      }
    }

    const estServerNow = nowMs + this.clockOffsetMs;
    const estLeadSec = clamp((estServerNow - snap.serverTimeMs) / 1000, 0, 0.25);

    // Match ONLY brand-new server projectiles owned by local player against unmatched cosmetic ones
    for (const sp of snap.projectiles) {
      const isNewServerProj = !this.seenServerProjIds.has(sp.id);
      this.seenServerProjIds.add(sp.id);
      if (!isNewServerProj || sp.ownerId !== localId || this.claimedServerProjIds.has(sp.id)) continue;
      const def = WEAPONS[sp.weaponId];
      const spAge = Math.max(0, def.lifetimeSec - sp.ttl);
      const predX = sp.x + sp.vx * estLeadSec;
      const predY = sp.y + sp.vy * estLeadSec;
      const predZ = sp.z + sp.vz * estLeadSec;
      let best: CosmeticProjectile | null = null;
      let bestDist = 7.5;
      for (const c of this.cosmeticProjectiles) {
        if (c.matchedServerId !== null || c.weaponId !== sp.weaponId) continue;
        if (Math.abs(c.ageSec - (spAge + estLeadSec)) > 0.22) continue;
        const d = Math.hypot(c.x - predX, c.z - predZ);
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      if (best) {
        best.matchedServerId = sp.id;
        this.claimedServerProjIds.add(sp.id);
        this.cosmeticBlendOffsets.set(sp.id, {
          x: best.x - predX,
          y: best.y - predY,
          z: best.z - predZ,
        });
      }
    }

    // Remove matched cosmetics or timed-out / dropped shots
    this.cosmeticProjectiles = this.cosmeticProjectiles.filter((c) => {
      if (c.matchedServerId !== null) return false;
      if (c.ttl <= 0 || c.ageSec > 1.2) return false;
      if (lastAckSeq >= c.clientSeq && c.ageSec > 0.12) return false;
      return true;
    });
  }

  stepFrameSmoothing(dt: number, map: MapDefinition | null): void {
    const clampedDt = Math.max(0, Math.min(0.1, dt));
    const decay = Math.exp(-clampedDt / 0.045);
    this.visualErrorOffset.x *= decay;
    this.visualErrorOffset.y *= decay;
    this.visualErrorOffset.z *= decay;
    this.visualErrorOffset.yaw *= decay;
    if (Math.abs(this.visualErrorOffset.x) < 0.001) this.visualErrorOffset.x = 0;
    if (Math.abs(this.visualErrorOffset.y) < 0.001) this.visualErrorOffset.y = 0;
    if (Math.abs(this.visualErrorOffset.z) < 0.001) this.visualErrorOffset.z = 0;
    if (Math.abs(this.visualErrorOffset.yaw) < 0.0005) this.visualErrorOffset.yaw = 0;

    const blendDecay = Math.exp(-clampedDt / 0.035);
    for (const [sid, off] of this.cosmeticBlendOffsets.entries()) {
      off.x *= blendDecay;
      off.y *= blendDecay;
      off.z *= blendDecay;
      if (Math.hypot(off.x, off.y, off.z) < 0.005) {
        this.cosmeticBlendOffsets.delete(sid);
      }
    }

    for (let i = this.cosmeticProjectiles.length - 1; i >= 0; i--) {
      const c = this.cosmeticProjectiles[i]!;
      c.ageSec += clampedDt;
      c.ttl -= clampedDt;
      if (c.weaponId !== 'pop_mine') {
        c.x += c.vx * clampedDt;
        c.z += c.vz * clampedDt;
        if (map) {
          const g = sampleGroundHeight(map, c.x, c.y, c.z);
          if (c.y < g.height + 0.85) c.y = g.height + 0.85;
        }
      }
      if (c.ttl <= 0) this.cosmeticProjectiles.splice(i, 1);
    }

    const remoteDecay = Math.exp(-clampedDt / 0.04);
    for (const st of this.remoteDisplay.values()) {
      st.offsetX *= remoteDecay;
      st.offsetY *= remoteDecay;
      st.offsetZ *= remoteDecay;
      if (Math.abs(st.offsetX) < 0.002) st.offsetX = 0;
      if (Math.abs(st.offsetY) < 0.002) st.offsetY = 0;
      if (Math.abs(st.offsetZ) < 0.002) st.offsetZ = 0;
    }
  }

  getInterpolatedSnapshot(nowMs: number, dtSec: number, localId: string): MatchSnapshot | null {
    if (this.snapshotBuffer.length === 0) return null;

    const desiredBufferMs = clamp(
      this.snapshotIntervalMs * 1.9 + Math.min(this.jitterMs, 65) * 1.2,
      GAME_CONFIG.minInterpolationBufferMs,
      GAME_CONFIG.maxInterpolationBufferMs
    );
    const dtMs = clamp(dtSec * 1000, 0, 100);
    const bufLerp = 1 - Math.exp(-3.0 * Math.max(0.001, dtSec));
    this.interpBufferMs += (desiredBufferMs - this.interpBufferMs) * bufLerp;

    const estServerNow = nowMs + this.clockOffsetMs;
    const targetRenderTime = estServerNow - this.interpBufferMs;

    if (!this.renderTimeInitialized) {
      const latestServer = this.snapshotBuffer[this.snapshotBuffer.length - 1]!.snapshot.serverTimeMs;
      this.renderServerTimeMs = Math.min(targetRenderTime, latestServer);
      this.renderTimeInitialized = true;
    } else {
      const advanced = this.renderServerTimeMs + dtMs;
      const drift = targetRenderTime - advanced;
      let nextTime = advanced;
      if (Math.abs(drift) > 450) {
        nextTime = targetRenderTime;
      } else {
        nextTime = advanced + clamp(drift * 0.14, -dtMs * 0.25, dtMs * 0.45);
      }
      // Never snap render time backwards
      this.renderServerTimeMs = Math.max(this.renderServerTimeMs, nextTime);
    }

    const first = this.snapshotBuffer[0]!;
    const newest = this.snapshotBuffer[this.snapshotBuffer.length - 1]!;
    const renderTime = this.renderServerTimeMs;

    if (this.snapshotBuffer.length === 1 || renderTime <= first.snapshot.serverTimeMs) {
      this.extrapolating = false;
      const snap = first.snapshot;
      return this.finalizeSnapshot(snap, snap, newest.snapshot, 0, 0, localId, false, dtMs, estServerNow);
    }

    if (renderTime > newest.snapshot.serverTimeMs) {
      if (!this.extrapolating) {
        this.extrapolating = true;
      }
      this.extrapolationCount += 1;
      const extraMs = Math.min(GAME_CONFIG.maxExtrapolationMs, renderTime - newest.snapshot.serverTimeMs);
      return this.finalizeSnapshot(newest.snapshot, newest.snapshot, newest.snapshot, 1, extraMs / 1000, localId, true, dtMs, estServerNow);
    }

    this.extrapolating = false;
    let older = first;
    let newer = newest;
    for (let i = 0; i < this.snapshotBuffer.length - 1; i++) {
      const a = this.snapshotBuffer[i]!;
      const b = this.snapshotBuffer[i + 1]!;
      if (a.snapshot.serverTimeMs <= renderTime && renderTime <= b.snapshot.serverTimeMs) {
        older = a;
        newer = b;
        break;
      }
    }

    const span = Math.max(1, newer.snapshot.serverTimeMs - older.snapshot.serverTimeMs);
    const t = clamp((renderTime - older.snapshot.serverTimeMs) / span, 0, 1);
    return this.finalizeSnapshot(older.snapshot, newer.snapshot, newest.snapshot, t, 0, localId, false, dtMs, estServerNow);
  }

  private finalizeSnapshot(
    older: MatchSnapshot,
    newer: MatchSnapshot,
    newest: MatchSnapshot,
    t: number,
    extraSec: number,
    localId: string,
    isExtrapolating: boolean,
    dtMs: number,
    estServerNowMs: number
  ): MatchSnapshot {
    const olderById = this.olderKartById;
    olderById.clear();
    for (const k of older.karts) olderById.set(k.id, k);

    const karts = newer.karts.map((nk) => {
      if (nk.id === localId && this.predictedKart && nk.alive) {
        return {
          ...nk,
          x: this.predictedKart.x + this.visualErrorOffset.x,
          y: this.predictedKart.y + this.visualErrorOffset.y,
          z: this.predictedKart.z + this.visualErrorOffset.z,
          yaw: normalizeAngle(this.predictedKart.yaw + this.visualErrorOffset.yaw),
          pitch: this.predictedKart.pitch,
          roll: this.predictedKart.roll,
          steerAngle: this.predictedKart.steerAngle,
          wheelSpin: this.predictedKart.wheelSpin,
          speed: this.predictedKart.speed,
          drifting: this.predictedKart.drifting,
          driftCharge: this.predictedKart.driftCharge,
          boosting: this.predictedKart.boosting,
          spinShieldTimer: Math.max(0, this.predictedKart.spinShieldTimer),
        };
      }

      let rawKart: KartStateSnapshot;
      if (isExtrapolating) {
        rawKart = nk.alive
          ? {
              ...nk,
              x: nk.x + nk.vx * extraSec,
              y: nk.y + nk.vy * extraSec,
              z: nk.z + nk.vz * extraSec,
              wheelSpin: nk.wheelSpin + (nk.speed * extraSec) / 0.35,
              spinShieldTimer: Math.max(0, nk.spinShieldTimer - extraSec),
              turboRushTimer: Math.max(0, nk.turboRushTimer - extraSec),
              ghostTimer: Math.max(0, nk.ghostTimer - extraSec),
              frostTimer: Math.max(0, nk.frostTimer - extraSec),
            }
          : nk;
      } else {
        const ok = olderById.get(nk.id);
        const respawnJump = !ok || !ok.alive || !nk.alive || Math.hypot(nk.x - ok.x, nk.z - ok.z) > 15;
        if (respawnJump) {
          rawKart = nk;
        } else {
          const dyaw = Math.atan2(Math.sin(nk.yaw - ok.yaw), Math.cos(nk.yaw - ok.yaw));
          rawKart = {
            ...nk,
            x: ok.x + (nk.x - ok.x) * t,
            y: ok.y + (nk.y - ok.y) * t,
            z: ok.z + (nk.z - ok.z) * t,
            vx: ok.vx + (nk.vx - ok.vx) * t,
            vy: ok.vy + (nk.vy - ok.vy) * t,
            vz: ok.vz + (nk.vz - ok.vz) * t,
            yaw: ok.yaw + dyaw * t,
            pitch: ok.pitch + (nk.pitch - ok.pitch) * t,
            roll: ok.roll + (nk.roll - ok.roll) * t,
            steerAngle: ok.steerAngle + (nk.steerAngle - ok.steerAngle) * t,
            wheelSpin: ok.wheelSpin + (nk.wheelSpin - ok.wheelSpin) * t,
            speed: ok.speed + (nk.speed - ok.speed) * t,
            spinShieldTimer: ok.spinShieldTimer + (nk.spinShieldTimer - ok.spinShieldTimer) * t,
            turboRushTimer: ok.turboRushTimer + (nk.turboRushTimer - ok.turboRushTimer) * t,
            ghostTimer: ok.ghostTimer + (nk.ghostTimer - ok.ghostTimer) * t,
            frostTimer: ok.frostTimer + (nk.frostTimer - ok.frostTimer) * t,
            spawnProtection: ok.spawnProtection + (nk.spawnProtection - ok.spawnProtection) * t,
          };
        }
      }

      // Apply continuity damper on non-respawn raw jumps (e.g. leaving extrapolation or dropped packet gap)
      const prevDisp = this.remoteDisplay.get(nk.id);
      if (!prevDisp || !prevDisp.alive || !rawKart.alive || Math.hypot(rawKart.x - prevDisp.rawX, rawKart.z - prevDisp.rawZ) > 8) {
        this.remoteDisplay.set(nk.id, {
          x: rawKart.x,
          y: rawKart.y,
          z: rawKart.z,
          rawX: rawKart.x,
          rawY: rawKart.y,
          rawZ: rawKart.z,
          alive: rawKart.alive,
          offsetX: 0,
          offsetY: 0,
          offsetZ: 0,
        });
        return rawKart;
      }

      const maxExpectedStep = Math.max(0.85, Math.hypot(rawKart.vx, rawKart.vz) * (dtMs / 1000) * 1.5 + 0.35);
      const stepDist = Math.hypot(rawKart.x - prevDisp.rawX, rawKart.z - prevDisp.rawZ);
      if (stepDist > maxExpectedStep) {
        const dx = (prevDisp.x + (rawKart.vx * dtMs) / 1000) - rawKart.x;
        const dy = prevDisp.y - rawKart.y;
        const dz = (prevDisp.z + (rawKart.vz * dtMs) / 1000) - rawKart.z;
        if (Math.hypot(dx, dy, dz) < 5.0) {
          prevDisp.offsetX = dx;
          prevDisp.offsetY = dy;
          prevDisp.offsetZ = dz;
        }
      }

      const outX = rawKart.x + prevDisp.offsetX;
      const outY = rawKart.y + prevDisp.offsetY;
      const outZ = rawKart.z + prevDisp.offsetZ;
      prevDisp.rawX = rawKart.x;
      prevDisp.rawY = rawKart.y;
      prevDisp.rawZ = rawKart.z;
      prevDisp.x = outX;
      prevDisp.y = outY;
      prevDisp.z = outZ;
      prevDisp.alive = rawKart.alive;

      return { ...rawKart, x: outX, y: outY, z: outZ };
    });

    const projectiles = this.buildInterpolatedProjectiles(
      older,
      newer,
      newest,
      t,
      extraSec,
      isExtrapolating,
      estServerNowMs
    );
    const boxes = this.buildInterpolatedBoxes(older, newer, t, extraSec, isExtrapolating);

    return { ...newer, karts, projectiles, boxes };
  }

  private buildInterpolatedProjectiles(
    older: MatchSnapshot,
    newer: MatchSnapshot,
    newest: MatchSnapshot,
    t: number,
    extraSec: number,
    isExtrapolating: boolean,
    estServerNowMs: number
  ): ProjectileSnapshot[] {
    const out: ProjectileSnapshot[] = [];
    const olderProjById = this.olderProjById;
    olderProjById.clear();
    for (const p of older.projectiles) olderProjById.set(p.id, p);
    const newerIds = this.projNewerIds;
    newerIds.clear();
    const intervalSec = Math.max(0.001, (newer.serverTimeMs - older.serverTimeMs) / 1000);
    const estLeadSec = clamp((estServerNowMs - newest.serverTimeMs) / 1000, 0, 0.25);

    // Local cosmetic-matched server projectiles render in predicted client timeline to avoid backward pop
    for (const lp of newest.projectiles) {
      if (!this.claimedServerProjIds.has(lp.id)) continue;
      newerIds.add(lp.id);
      const blend = this.cosmeticBlendOffsets.get(lp.id);
      out.push({
        ...lp,
        x: lp.x + lp.vx * estLeadSec + (blend?.x ?? 0),
        y: lp.y + lp.vy * estLeadSec + (blend?.y ?? 0),
        z: lp.z + lp.vz * estLeadSec + (blend?.z ?? 0),
        ttl: Math.max(0.01, lp.ttl - estLeadSec),
      });
    }

    for (const np of newer.projectiles) {
      newerIds.add(np.id);
      if (this.claimedServerProjIds.has(np.id)) continue;

      if (isExtrapolating) {
        out.push({
          ...np,
          x: np.x + np.vx * extraSec,
          y: np.y + np.vy * extraSec,
          z: np.z + np.vz * extraSec,
          ttl: Math.max(0.01, np.ttl - extraSec),
        });
        continue;
      }

      const op = olderProjById.get(np.id);
      if (op) {
        out.push({
          ...np,
          x: op.x + (np.x - op.x) * t,
          y: op.y + (np.y - op.y) * t,
          z: op.z + (np.z - op.z) * t,
          vx: op.vx + (np.vx - op.vx) * t,
          vy: op.vy + (np.vy - op.vy) * t,
          vz: op.vz + (np.vz - op.vz) * t,
          ttl: op.ttl + (np.ttl - op.ttl) * t,
        });
      } else {
        // Newly spawned during interval [older, newer]
        const def = WEAPONS[np.weaponId];
        const ageAtNewer = Math.max(0, def.lifetimeSec - np.ttl + 0.015);
        const dtFromNewer = (t - 1) * intervalSec;
        const clampedDt = clamp(dtFromNewer, -ageAtNewer, 0);
        out.push({
          ...np,
          x: np.x + np.vx * clampedDt,
          y: np.y + np.vy * clampedDt,
          z: np.z + np.vz * clampedDt,
        });
      }
    }

    if (!isExtrapolating) {
      const elapsedFromOlder = t * intervalSec;
      for (const op of older.projectiles) {
        if (newerIds.has(op.id) || this.claimedServerProjIds.has(op.id)) continue;
        // Extrapolate recently-expired/impacted projectile slightly so it smoothly reaches target
        if (elapsedFromOlder < Math.min(op.ttl, intervalSec * 0.85)) {
          out.push({
            ...op,
            x: op.x + op.vx * elapsedFromOlder,
            y: op.y + op.vy * elapsedFromOlder,
            z: op.z + op.vz * elapsedFromOlder,
            ttl: Math.max(0.01, op.ttl - elapsedFromOlder),
          });
        }
      }
    }

    // Add unmatched cosmetic projectiles for instant local fire feel
    for (const c of this.cosmeticProjectiles) {
      if (c.matchedServerId === null && c.ttl > 0) {
        out.push({
          id: c.id,
          ownerId: c.ownerId,
          weaponId: c.weaponId,
          x: c.x,
          y: c.y,
          z: c.z,
          vx: c.vx,
          vy: c.vy,
          vz: c.vz,
          radius: c.radius,
          armed: c.armed,
          ttl: c.ttl,
        });
      }
    }

    return out;
  }

  private buildInterpolatedBoxes(
    older: MatchSnapshot,
    newer: MatchSnapshot,
    t: number,
    extraSec: number,
    isExtrapolating: boolean
  ): MysteryBoxSnapshot[] {
    if (isExtrapolating) {
      return newer.boxes.map((b) => {
        if (b.active) return b;
        const rem = Math.max(0, b.respawnTimer - extraSec);
        return { ...b, active: rem <= 0, respawnTimer: rem };
      });
    }
    const olderMap = this.olderBoxById;
    olderMap.clear();
    for (const b of older.boxes) olderMap.set(b.id, b);
    return newer.boxes.map((nb) => {
      const ob = olderMap.get(nb.id);
      if (!ob) return nb;
      if (ob.active && !nb.active) {
        // Wait until renderTime nears newer before hiding the box so karts visibly touch it first
        return t < 0.85 ? ob : nb;
      }
      if (!ob.active && nb.active) {
        return t >= 0.5 ? nb : ob;
      }
      return {
        ...nb,
        respawnTimer: ob.respawnTimer + (nb.respawnTimer - ob.respawnTimer) * t,
      };
    });
  }

  getDebugMetrics(): NetDebugMetrics {
    return {
      pingMs: this.pingMs,
      jitterMs: Number(this.jitterMs.toFixed(1)),
      snapshotIntervalMs: Number(this.snapshotIntervalMs.toFixed(1)),
      interpBufferMs: Math.round(this.interpBufferMs),
      extrapolationCount: this.extrapolationCount,
      correctionCount: this.correctionCount,
      lastCorrectionM: Number(this.lastCorrectionM.toFixed(3)),
      maxCorrectionM: Number(this.maxCorrectionM.toFixed(3)),
    };
  }
}
