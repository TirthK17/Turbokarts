import {
  DEFAULT_LOADOUT,
  GAME_CONFIG,
  PHYSICS_CONFIG,
  type KartLoadout,
  type KartStateSnapshot,
  type MapDefinition,
  type SpawnPoint,
  type WeaponId,
} from '@tka/shared';
import { clamp, lerp, normalizeAngle, sampleGroundHeight } from './surface.js';

export interface SimInput {
  throttle: number;
  steer: number;
  drift: boolean;
  fire: boolean;
  recover: boolean;
}

export interface KartEntity {
  id: string;
  name: string;
  isBot: boolean;
  connected: boolean;
  ready: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  steerAngle: number;
  wheelSpin: number;
  speed: number;
  grounded: boolean;
  hp: number;
  maxHp: number;
  shieldHp: number;
  alive: boolean;
  respawnTimer: number;
  spawnProtection: number;
  weaponId: WeaponId | null;
  weaponAmmo: number;
  weaponCooldown: number;
  drifting: boolean;
  driftCharge: number;
  driftBoostTimer: number;
  padTimer: number;
  onPad: boolean;
  boosting: boolean;
  turboRushTimer: number;
  spinShieldTimer: number;
  ghostTimer: number;
  frostTimer: number;
  hitTimer: number;
  recoverCooldown: number;
  lastGroundedPos: { x: number; y: number; z: number; yaw: number };
  kills: number;
  deaths: number;
  assists: number;
  streak: number;
  bestStreak: number;
  damageDealt: number;
  damageTaken: number;
  boxesCollected: number;
  shotsFired: number;
  shotsHit: number;
  driftBoostsCount: number;
  lastAckSeq: number;
  loadout: KartLoadout;
  recentDamagers: Map<string, number>;
  lastAttackerId: string | null;
  lastDamagedAt: number;
  spinHitCooldowns: Map<string, number>;
  spinHitRecordedTargets: Set<string>;
}

export function createKartEntity(
  id: string,
  name: string,
  spawn: SpawnPoint,
  loadout: KartLoadout = DEFAULT_LOADOUT,
  isBot = false
): KartEntity {
  return {
    id,
    name,
    isBot,
    connected: true,
    ready: isBot,
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: spawn.yaw,
    pitch: 0,
    roll: 0,
    steerAngle: 0,
    wheelSpin: 0,
    speed: 0,
    grounded: true,
    hp: GAME_CONFIG.maxHealth,
    maxHp: GAME_CONFIG.maxHealth,
    shieldHp: 0,
    alive: true,
    respawnTimer: 0,
    spawnProtection: GAME_CONFIG.spawnProtectionSec,
    weaponId: null,
    weaponAmmo: 0,
    weaponCooldown: 0,
    drifting: false,
    driftCharge: 0,
    driftBoostTimer: 0,
    padTimer: 0,
    onPad: false,
    boosting: false,
    turboRushTimer: 0,
    spinShieldTimer: 0,
    ghostTimer: 0,
    frostTimer: 0,
    hitTimer: 0,
    recoverCooldown: 0,
    lastGroundedPos: { x: spawn.x, y: spawn.y, z: spawn.z, yaw: spawn.yaw },
    kills: 0,
    deaths: 0,
    assists: 0,
    streak: 0,
    bestStreak: 0,
    damageDealt: 0,
    damageTaken: 0,
    boxesCollected: 0,
    shotsFired: 0,
    shotsHit: 0,
    driftBoostsCount: 0,
    lastAckSeq: 0,
    loadout: { ...loadout },
    recentDamagers: new Map(),
    lastAttackerId: null,
    lastDamagedAt: -999,
    spinHitCooldowns: new Map(),
    spinHitRecordedTargets: new Set(),
  };
}

export function toKartSnapshot(k: KartEntity): KartStateSnapshot {
  return {
    id: k.id,
    name: k.name,
    isBot: k.isBot,
    connected: k.connected,
    ready: k.ready,
    x: Number(k.x.toFixed(3)),
    y: Number(k.y.toFixed(3)),
    z: Number(k.z.toFixed(3)),
    vx: Number(k.vx.toFixed(3)),
    vy: Number(k.vy.toFixed(3)),
    vz: Number(k.vz.toFixed(3)),
    yaw: Number(k.yaw.toFixed(4)),
    pitch: Number(k.pitch.toFixed(4)),
    roll: Number(k.roll.toFixed(4)),
    steerAngle: Number(k.steerAngle.toFixed(3)),
    wheelSpin: Number(k.wheelSpin.toFixed(3)),
    speed: Number(k.speed.toFixed(2)),
    hp: Math.max(0, Math.round(k.hp)),
    maxHp: k.maxHp,
    shieldHp: Math.max(0, Math.round(k.shieldHp)),
    alive: k.alive,
    respawnTimer: Number(k.respawnTimer.toFixed(2)),
    spawnProtection: Number(k.spawnProtection.toFixed(2)),
    weaponId: k.weaponId,
    weaponAmmo: k.weaponAmmo,
    weaponCooldown: Number(k.weaponCooldown.toFixed(2)),
    drifting: k.drifting,
    driftCharge: Number(k.driftCharge.toFixed(2)),
    boosting: k.boosting,
    turboRushTimer: Number(k.turboRushTimer.toFixed(2)),
    spinShieldTimer: Number(k.spinShieldTimer.toFixed(2)),
    ghostTimer: Number(k.ghostTimer.toFixed(2)),
    frostTimer: Number(k.frostTimer.toFixed(2)),
    kills: k.kills,
    deaths: k.deaths,
    assists: k.assists,
    streak: k.streak,
    bestStreak: k.bestStreak,
    damageDealt: Math.round(k.damageDealt),
    damageTaken: Math.round(k.damageTaken),
    boxesCollected: k.boxesCollected,
    shotsFired: k.shotsFired,
    shotsHit: k.shotsHit,
    lastAckSeq: k.lastAckSeq,
    driftBoostsCount: k.driftBoostsCount,
    grounded: k.grounded,
    driftBoostTimer: k.driftBoostTimer,
    padTimer: k.padTimer,
    onPad: k.onPad,
    loadout: k.loadout,
  };
}

export interface KartStepFeedback {
  releasedDriftBoost: boolean;
  enteredPad: boolean;
  landedImpact: number;
  wallCollision: boolean;
  recovered: boolean;
}

export function collideKartWithMap(k: KartEntity, map: MapDefinition): boolean {
  let hit = false;
  const r = PHYSICS_CONFIG.kartRadius;
  const maxX = map.halfX - r;
  const maxZ = map.halfZ - r;

  if (Math.abs(k.x) > maxX) {
    const sign = Math.sign(k.x);
    k.x = sign * maxX;
    if (k.vx * sign > 0) k.vx *= -0.35;
    hit = true;
  }
  if (Math.abs(k.z) > maxZ) {
    const sign = Math.sign(k.z);
    k.z = sign * maxZ;
    if (k.vz * sign > 0) k.vz *= -0.35;
    hit = true;
  }

  // Bridge guard rails prevent falling sideways off elevated spans
  for (const s of map.surfaces) {
    if (!s.hasRails || !s.railAxis) continue;
    if (k.y < s.yStart - 0.8 || k.y > s.yStart + 2.5) continue;
    if (s.railAxis === 'x') {
      if (Math.abs(k.z - s.z) < s.hz - 0.4) {
        const inner = s.hx - r;
        const dx = k.x - s.x;
        if (Math.abs(dx) > inner && Math.abs(dx) < s.hx + r) {
          const sign = Math.sign(dx) || 1;
          k.x = s.x + sign * inner;
          if (k.vx * sign > 0) k.vx *= -0.3;
          hit = true;
        }
      }
    } else {
      if (Math.abs(k.x - s.x) < s.hx - 0.4) {
        const inner = s.hz - r;
        const dz = k.z - s.z;
        if (Math.abs(dz) > inner && Math.abs(dz) < s.hz + r) {
          const sign = Math.sign(dz) || 1;
          k.z = s.z + sign * inner;
          if (k.vz * sign > 0) k.vz *= -0.3;
          hit = true;
        }
      }
    }
  }

  for (const o of map.obstacles) {
    if (k.y >= o.y + o.hy - 0.1 || k.y + PHYSICS_CONFIG.kartHeight <= o.y) continue;
    const nx = clamp(k.x, o.x - o.hx, o.x + o.hx);
    const nz = clamp(k.z, o.z - o.hz, o.z + o.hz);
    let dx = k.x - nx;
    let dz = k.z - nz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    const dist = Math.sqrt(d2);
    if (dist < 1e-6) {
      const ox = o.hx - Math.abs(k.x - o.x);
      const oz = o.hz - Math.abs(k.z - o.z);
      if (ox < oz) {
        dx = Math.sign(k.x - o.x) || 1;
        dz = 0;
        k.x = o.x + dx * (o.hx + r);
      } else {
        dx = 0;
        dz = Math.sign(k.z - o.z) || 1;
        k.z = o.z + dz * (o.hz + r);
      }
    } else {
      dx /= dist;
      dz /= dist;
      k.x += dx * (r - dist);
      k.z += dz * (r - dist);
    }
    const dot = k.vx * dx + k.vz * dz;
    if (dot < 0) {
      k.vx -= 1.38 * dot * dx;
      k.vz -= 1.38 * dot * dz;
    }
    hit = true;
  }

  if (hit) k.hitTimer = 0.25;
  return hit;
}

export function stepKartPhysics(
  k: KartEntity,
  rawInput: SimInput,
  map: MapDefinition,
  dt: number = GAME_CONFIG.simDt,
  canControl = true
): KartStepFeedback {
  const feedback: KartStepFeedback = {
    releasedDriftBoost: false,
    enteredPad: false,
    landedImpact: 0,
    wallCollision: false,
    recovered: false,
  };

  k.spawnProtection = Math.max(0, k.spawnProtection - dt);
  k.weaponCooldown = Math.max(0, k.weaponCooldown - dt);
  k.turboRushTimer = Math.max(0, k.turboRushTimer - dt);
  k.spinShieldTimer = Math.max(0, k.spinShieldTimer - dt);
  k.ghostTimer = Math.max(0, k.ghostTimer - dt);
  k.frostTimer = Math.max(0, k.frostTimer - dt);
  k.hitTimer = Math.max(0, k.hitTimer - dt);
  k.recoverCooldown = Math.max(0, k.recoverCooldown - dt);

  for (const [tid, cd] of k.spinHitCooldowns.entries()) {
    if (cd - dt <= 0) k.spinHitCooldowns.delete(tid);
    else k.spinHitCooldowns.set(tid, cd - dt);
  }

  if (!k.alive) return feedback;

  const throttle = canControl ? clamp(rawInput.throttle, -1, 1) : 0;
  const targetSteer = canControl ? clamp(rawInput.steer, -1, 1) : 0;

  if (canControl && rawInput.recover && k.recoverCooldown <= 0) {
    k.x = k.lastGroundedPos.x;
    k.y = k.lastGroundedPos.y + 0.35;
    k.z = k.lastGroundedPos.z;
    k.yaw = k.lastGroundedPos.yaw;
    k.vx = 0;
    k.vy = 0;
    k.vz = 0;
    k.pitch = 0;
    k.roll = 0;
    k.drifting = false;
    k.driftCharge = 0;
    k.recoverCooldown = 1.6;
    feedback.recovered = true;
  }

  let sinY = Math.sin(k.yaw);
  let cosY = Math.cos(k.yaw);
  let forward = k.vx * sinY + k.vz * cosY;
  const horizSpeed = Math.hypot(k.vx, k.vz);

  k.steerAngle = lerp(k.steerAngle, targetSteer, 1 - Math.exp(-11 * dt));

  const drifting =
    canControl &&
    rawInput.drift &&
    k.grounded &&
    horizSpeed > PHYSICS_CONFIG.driftMinSpeed &&
    Math.abs(k.steerAngle) > 0.14 &&
    forward > 1.2;

  if (k.drifting && !drifting && k.driftCharge >= PHYSICS_CONFIG.driftChargeTier1) {
    k.driftBoostTimer =
      k.driftCharge >= PHYSICS_CONFIG.driftChargeTier2
        ? PHYSICS_CONFIG.driftBoostDuration2
        : PHYSICS_CONFIG.driftBoostDuration1;
    k.driftBoostsCount += 1;
    feedback.releasedDriftBoost = true;
  }
  k.driftCharge = drifting ? Math.min(2.2, k.driftCharge + dt) : 0;
  k.drifting = drifting;

  const prevPad = k.onPad;
  k.onPad = map.boostPads.some(
    (p) => Math.abs(k.y - p.y) < 1.2 && Math.abs(k.x - p.x) < p.hx && Math.abs(k.z - p.z) < p.hz
  );
  if (k.onPad) {
    k.padTimer = 0.75;
    if (!prevPad) feedback.enteredPad = true;
  }
  k.padTimer = Math.max(0, k.padTimer - dt);
  k.driftBoostTimer = Math.max(0, k.driftBoostTimer - dt);
  k.boosting = k.padTimer > 0 || k.driftBoostTimer > 0 || k.turboRushTimer > 0;

  const turnRate =
    (drifting ? 2.28 : 1.62) *
    clamp(horizSpeed / 4.5, 0, 1) *
    lerp(1, 0.54, clamp(horizSpeed / 28, 0, 1));
  const steerInfluence = k.grounded ? 1 : 0.35;
  k.yaw = normalizeAngle(
    k.yaw + k.steerAngle * turnRate * steerInfluence * dt * (forward < -0.25 ? -1 : 1)
  );

  sinY = Math.sin(k.yaw);
  cosY = Math.cos(k.yaw);
  forward = k.vx * sinY + k.vz * cosY;
  let side = k.vx * cosY - k.vz * sinY;

  const accelScale = k.frostTimer > 0 ? 0.72 : 1;
  const accel =
    throttle > 0
      ? (forward < -0.5 ? 30 : PHYSICS_CONFIG.accelForward) * accelScale
      : throttle < 0
      ? forward > 1
        ? PHYSICS_CONFIG.brakeDecel
        : PHYSICS_CONFIG.accelReverse
      : 0;

  if (k.grounded) {
    forward += throttle * accel * dt;
    if (k.boosting) forward += PHYSICS_CONFIG.boostAccel * dt;
    if (k.turboRushTimer > 0) forward += 8 * dt;
    forward *= Math.exp(-(throttle !== 0 ? 0.28 : 1.25) * dt);
    side *= Math.exp(-(drifting ? 1.55 : 9.8) * dt);
  } else {
    forward *= Math.exp(-0.12 * dt);
    side *= Math.exp(-0.4 * dt);
  }

  let maxAllowed: number = PHYSICS_CONFIG.maxSpeed;
  if (k.boosting) maxAllowed = PHYSICS_CONFIG.boostMaxSpeed;
  if (k.turboRushTimer > 0) maxAllowed = PHYSICS_CONFIG.maxSpeed + PHYSICS_CONFIG.turboRushSpeedBonus;
  if (k.frostTimer > 0) maxAllowed *= PHYSICS_CONFIG.frostSlowFactor;

  forward = clamp(forward, -PHYSICS_CONFIG.reverseMaxSpeed, maxAllowed);
  k.vx = sinY * forward + cosY * side;
  k.vz = cosY * forward - sinY * side;

  const mag = Math.hypot(k.vx, k.vz);
  if (mag > maxAllowed) {
    k.vx *= maxAllowed / mag;
    k.vz *= maxAllowed / mag;
  }

  const prevSample = sampleGroundHeight(map, k.x, k.y, k.z, k.yaw);
  k.x += k.vx * dt;
  k.z += k.vz * dt;
  feedback.wallCollision = collideKartWithMap(k, map);

  const sample = sampleGroundHeight(map, k.x, k.y, k.z, k.yaw);
  const wasGrounded = k.grounded;

  // Ramp launch: if leaving an elevated ramp onto lower ground while fast, keep vertical momentum
  if (
    wasGrounded &&
    prevSample.surface?.kind === 'ramp' &&
    sample.height < prevSample.height - 0.18 &&
    horizSpeed > 10
  ) {
    k.vy = Math.max(k.vy, clamp((prevSample.height - sample.height) / Math.max(dt, 0.016) * 0.25, 2.5, 9));
    k.grounded = false;
  }

  k.vy -= PHYSICS_CONFIG.gravity * dt;
  k.y += k.vy * dt;

  if (k.y <= sample.height + 0.08 && k.vy <= 0.5) {
    if (!wasGrounded && k.vy < -5) {
      feedback.landedImpact = Math.min(1, Math.abs(k.vy) / 18);
    }
    k.y = sample.height;
    k.vy = 0;
    k.grounded = true;
    k.lastGroundedPos = { x: k.x, y: k.y, z: k.z, yaw: k.yaw };
  } else if (k.y > sample.height + 0.18) {
    k.grounded = false;
  }

  // Hazard water or fall-out-of-bounds recovery
  const inHazardWater = map.waterZones.some(
    (w) => w.hazard && k.y <= w.y && Math.abs(k.x - w.x) < w.hx && Math.abs(k.z - w.z) < w.hz
  );
  if (k.y < PHYSICS_CONFIG.outOfBoundsY || inHazardWater) {
    k.x = k.lastGroundedPos.x;
    k.y = k.lastGroundedPos.y + 0.4;
    k.z = k.lastGroundedPos.z;
    k.vx *= 0.25;
    k.vy = 0;
    k.vz *= 0.25;
    k.grounded = true;
    feedback.recovered = true;
  }

  const targetPitch = k.grounded
    ? sample.slopePitch + clamp(-throttle * 0.045, -0.06, 0.06)
    : clamp(k.vy * 0.032, -PHYSICS_CONFIG.maxAirPitch, PHYSICS_CONFIG.maxAirPitch);
  const targetRoll = k.grounded
    ? sample.slopeRoll + clamp(-k.steerAngle * (drifting ? 0.16 : 0.09) * clamp(horizSpeed / 15, 0, 1), -0.22, 0.22)
    : clamp(-k.steerAngle * 0.14, -PHYSICS_CONFIG.maxAirRoll, PHYSICS_CONFIG.maxAirRoll);

  k.pitch = lerp(k.pitch, targetPitch, 1 - Math.exp(-12 * dt));
  k.roll = lerp(k.roll, targetRoll, 1 - Math.exp(-12 * dt));
  k.speed = Math.hypot(k.vx, k.vz);
  k.wheelSpin += (forward * dt) / 0.44;

  return feedback;
}

export function resolveKartCollisions(karts: KartEntity[]): [string, string][] {
  const pairs: [string, string][] = [];
  const minDist = PHYSICS_CONFIG.kartRadius * 2;
  const minDistSq = minDist * minDist;

  for (let i = 0; i < karts.length; i++) {
    const a = karts[i]!;
    if (!a.alive || a.ghostTimer > 0) continue;
    for (let j = i + 1; j < karts.length; j++) {
      const b = karts[j]!;
      if (!b.alive || b.ghostTimer > 0) continue;
      if (Math.abs(a.y - b.y) > 1.8) continue;

      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minDistSq) continue;

      const dist = Math.sqrt(d2) || 0.001;
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = (minDist - dist) * 0.5;
      a.x -= nx * overlap;
      a.z -= nz * overlap;
      b.x += nx * overlap;
      b.z += nz * overlap;

      const relVx = b.vx - a.vx;
      const relVz = b.vz - a.vz;
      const sepVel = relVx * nx + relVz * nz;
      if (sepVel < 0) {
        const impulse = -0.78 * sepVel;
        a.vx -= impulse * nx;
        a.vz -= impulse * nz;
        b.vx += impulse * nx;
        b.vz += impulse * nz;
        a.hitTimer = 0.18;
        b.hitTimer = 0.18;
        pairs.push([a.id, b.id]);
      }
    }
  }
  return pairs;
}
