import { WEAPONS, type BotDifficulty, type MapDefinition, type MysteryBoxSnapshot } from '@tka/shared';
import type { ProjectileEntity } from './combat.js';
import type { KartEntity, SimInput } from './kart.js';
import { clamp, normalizeAngle } from './surface.js';

export interface BotBrainState {
  waypointId: number;
  stuckTimer: number;
  lastX: number;
  lastZ: number;
  reverseTimer: number;
  decisionTimer: number;
}

export function createBotBrain(map: MapDefinition, seedIdx: number): BotBrainState {
  const wp = map.waypoints[seedIdx % map.waypoints.length]!;
  return {
    waypointId: wp.id,
    stuckTimer: 0,
    lastX: 0,
    lastZ: 0,
    reverseTimer: 0,
    decisionTimer: 0,
  };
}

export function computeBotInput(
  bot: KartEntity,
  brain: BotBrainState,
  map: MapDefinition,
  karts: Iterable<KartEntity>,
  boxes: MysteryBoxSnapshot[],
  projectiles: ProjectileEntity[],
  difficulty: BotDifficulty,
  dt: number,
  rng: () => number = Math.random
): SimInput {
  if (!bot.alive) {
    return { throttle: 0, steer: 0, drift: false, fire: false, recover: false };
  }

  // Stuck detection & reverse/recover
  const moved = Math.hypot(bot.x - brain.lastX, bot.z - brain.lastZ);
  brain.lastX = bot.x;
  brain.lastZ = bot.z;

  if (moved < 0.045 && bot.speed < 2.2) brain.stuckTimer += dt;
  else brain.stuckTimer = Math.max(0, brain.stuckTimer - dt * 2);

  if (brain.stuckTimer > 1.8) {
    brain.reverseTimer = 0.75;
    brain.stuckTimer = 0;
  }
  if (brain.reverseTimer > 0) {
    brain.reverseTimer -= dt;
    return {
      throttle: -1,
      steer: bot.id.charCodeAt(bot.id.length - 1) % 2 === 0 ? 1 : -1,
      drift: false,
      fire: false,
      recover: brain.reverseTimer < 0.15 && bot.recoverCooldown <= 0,
    };
  }

  // Pick nearest waypoint if reached
  const currentWp = map.waypoints[brain.waypointId] ?? map.waypoints[0]!;
  if (Math.hypot(currentWp.x - bot.x, currentWp.z - bot.z) < 9.5) {
    const neighbors = currentWp.neighbors;
    if (neighbors.length > 0) {
      brain.waypointId = neighbors[Math.floor(rng() * neighbors.length)]!;
    }
  }

  let targetX = currentWp.x;
  let targetZ = currentWp.z;

  // Seek nearest active Mystery Box when unarmed
  if (!bot.weaponId) {
    let bestBoxDist = 36;
    for (const box of boxes) {
      if (!box.active) continue;
      if (Math.abs(box.y - bot.y) > 3.2) continue;
      const d = Math.hypot(box.x - bot.x, box.z - bot.z);
      if (d < bestBoxDist) {
        bestBoxDist = d;
        targetX = box.x;
        targetZ = box.z;
      }
    }
  }

  // Combat target selection & firing
  let fire = false;
  let nearestEnemy: KartEntity | null = null;
  let nearestEnemyDist = 52;
  for (const other of karts) {
    if (other.id === bot.id || !other.alive || other.spawnProtection > 0) continue;
    const d = Math.hypot(other.x - bot.x, other.z - bot.z);
    if (d < nearestEnemyDist) {
      nearestEnemyDist = d;
      nearestEnemy = other;
    }
  }

  if (bot.weaponId) {
    const def = WEAPONS[bot.weaponId];
    if (def.category === 'utility') {
      if (def.id === 'repair_kit' && bot.hp < 75) fire = true;
      else if (def.id === 'protective_bubble' && (bot.hp < 85 || nearestEnemyDist < 22)) fire = true;
      else if (def.id === 'turbo_rush' || def.id === 'ghost_drive') fire = true;
      else if (def.id === 'spinning_shield' && nearestEnemyDist < 16) fire = true;
    } else if (def.id === 'shock_ring') {
      if (nearestEnemy && nearestEnemyDist <= 9.5) fire = true;
    } else if (def.id === 'pop_mine') {
      if (nearestEnemy && nearestEnemyDist < 14) fire = true;
    } else if (nearestEnemy) {
      // Aim toward enemy if armed with projectile weapon
      if (difficulty !== 'easy' && nearestEnemyDist < 34) {
        targetX = nearestEnemy.x;
        targetZ = nearestEnemy.z;
      }
      const aimAngle = Math.atan2(nearestEnemy.x - bot.x, nearestEnemy.z - bot.z);
      const aimDiff = Math.abs(normalizeAngle(aimAngle - bot.yaw));
      const maxAimCone = difficulty === 'hard' ? 0.24 : difficulty === 'normal' ? 0.34 : 0.45;
      const fireChance = difficulty === 'hard' ? 0.92 : difficulty === 'normal' ? 0.55 : 0.28;
      if (aimDiff <= maxAimCone && nearestEnemyDist <= 42 && rng() < fireChance) {
        fire = true;
      }
    }
  }

  // Dodge incoming enemy projectiles/mines on Normal & Hard
  let dodgeBias = 0;
  if (difficulty !== 'easy') {
    for (const p of projectiles) {
      if (p.ownerId === bot.id) continue;
      const d = Math.hypot(p.x - bot.x, p.z - bot.z);
      if (d < 12) {
        const rel = normalizeAngle(Math.atan2(p.x - bot.x, p.z - bot.z) - bot.yaw);
        if (Math.abs(rel) < 1.2) {
          dodgeBias = rel >= 0 ? -0.85 : 0.85;
          break;
        }
      }
    }
  }

  // Simple wall/obstacle avoidance probe ahead
  const probeDist = 6.5;
  const px = bot.x + Math.sin(bot.yaw) * probeDist;
  const pz = bot.z + Math.cos(bot.yaw) * probeDist;
  let avoidSteer = 0;
  if (Math.abs(px) > map.halfX - 4 || Math.abs(pz) > map.halfZ - 4) {
    const centerAngle = Math.atan2(-bot.x, -bot.z);
    avoidSteer = clamp(normalizeAngle(centerAngle - bot.yaw) * 1.6, -1, 1);
  } else {
    for (const o of map.obstacles) {
      if (Math.abs(bot.y - o.y) > o.hy) continue;
      if (Math.abs(px - o.x) < o.hx + 2.2 && Math.abs(pz - o.z) < o.hz + 2.2) {
        const cross = (o.x - bot.x) * Math.cos(bot.yaw) - (o.z - bot.z) * Math.sin(bot.yaw);
        avoidSteer = cross >= 0 ? -1 : 1;
        break;
      }
    }
  }

  const desiredAngle = Math.atan2(targetX - bot.x, targetZ - bot.z);
  const angleErr = normalizeAngle(desiredAngle - bot.yaw);
  const steerGain = difficulty === 'hard' ? 2.4 : difficulty === 'normal' ? 1.9 : 1.5;
  let steer = clamp(angleErr * steerGain + dodgeBias + avoidSteer, -1, 1);
  const drift = difficulty !== 'easy' && Math.abs(angleErr) > 0.75 && bot.speed > 12;
  const throttle = difficulty === 'easy' ? 0.84 : Math.abs(angleErr) > 1.45 ? 0.65 : 1.0;

  return { throttle, steer, drift, fire, recover: false };
}
