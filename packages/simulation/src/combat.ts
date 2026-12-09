import {
  GAME_CONFIG,
  PHYSICS_CONFIG,
  WEAPONS,
  rollRandomWeapon,
  type ExplosionEvent,
  type KillFeedEntry,
  type MapDefinition,
  type MysteryBoxSnapshot,
  type ProjectileSnapshot,
  type SpawnPoint,
  type WeaponId,
} from '@tka/shared';
import { collideKartWithMap, type KartEntity } from './kart.js';
import { clamp, normalizeAngle, sampleGroundHeight } from './surface.js';

export interface ProjectileEntity extends ProjectileSnapshot {
  bouncesRemaining: number;
  damage: number;
  splashRadius: number;
  knockback: number;
  turnRate: number;
  slowDurationSec: number;
  armTimerSec?: number;
}

export interface CombatContext {
  map: MapDefinition;
  karts: Map<string, KartEntity>;
  projectiles: ProjectileEntity[];
  boxes: MysteryBoxSnapshot[];
  killFeed: KillFeedEntry[];
  events: ExplosionEvent[];
  simTimeSec: number;
  nextIdCounter: number;
  rng: () => number;
}

export function createMysteryBoxes(map: MapDefinition): MysteryBoxSnapshot[] {
  return map.mysteryBoxes.map((b) => ({
    id: b.id,
    x: b.x,
    y: b.y,
    z: b.z,
    active: true,
    respawnTimer: 0,
  }));
}

function nextId(ctx: CombatContext, prefix: string): string {
  ctx.nextIdCounter += 1;
  return `${prefix}_${ctx.nextIdCounter}`;
}

export function selectSafeRespawn(ctx: CombatContext, excludeId?: string): SpawnPoint {
  const spawns = ctx.map.spawnPoints;
  let best = spawns[0]!;
  let bestScore = -Infinity;

  for (const sp of spawns) {
    let minEnemyDist = 999;
    for (const k of ctx.karts.values()) {
      if (!k.alive || k.id === excludeId) continue;
      const d = Math.hypot(k.x - sp.x, k.z - sp.z);
      if (d < minEnemyDist) minEnemyDist = d;
    }
    let minTrapDist = 999;
    for (const p of ctx.projectiles) {
      if (p.weaponId === 'pop_mine') {
        const d = Math.hypot(p.x - sp.x, p.z - sp.z);
        if (d < minTrapDist) minTrapDist = d;
      }
    }
    const score = Math.min(minEnemyDist, 38) + Math.min(minTrapDist, 14) * 1.4 + ctx.rng() * 3.5;
    if (score > bestScore) {
      bestScore = score;
      best = sp;
    }
  }
  return best;
}

export function stepMysteryBoxes(
  ctx: CombatContext,
  dt: number
): { kartId: string; weaponId: WeaponId; boxId: number }[] {
  const pickups: { kartId: string; weaponId: WeaponId; boxId: number }[] = [];

  for (const box of ctx.boxes) {
    if (!box.active) {
      box.respawnTimer = Math.max(0, box.respawnTimer - dt);
      if (box.respawnTimer <= 0) box.active = true;
      continue;
    }

    for (const kart of ctx.karts.values()) {
      if (!kart.alive || kart.weaponId !== null) continue;
      const dist = Math.hypot(kart.x - box.x, kart.z - box.z);
      const dy = Math.abs(kart.y + 0.8 - box.y);
      if (dist <= 2.35 && dy <= 2.2) {
        const rolled = rollRandomWeapon(ctx.rng);
        box.active = false;
        box.respawnTimer = GAME_CONFIG.boxRespawnDelaySec;
        kart.weaponId = rolled.id;
        kart.weaponAmmo = rolled.ammo;
        kart.weaponCooldown = 0.25;
        kart.boxesCollected += 1;
        ctx.events.push({
          id: nextId(ctx, 'ev'),
          x: box.x,
          y: box.y,
          z: box.z,
          radius: 2.2,
          color: rolled.color,
          kind: 'pickup',
        });
        pickups.push({ kartId: kart.id, weaponId: rolled.id, boxId: box.id });
        break; // Single player collection lock
      }
    }
  }

  return pickups;
}

export function applyDamage(
  ctx: CombatContext,
  victim: KartEntity,
  attackerId: string | null,
  rawDamage: number,
  weaponId: WeaponId | 'hazard',
  knockX = 0,
  knockZ = 0,
  slowDurationSec = 0,
  countShotHit = true
): boolean {
  if (!victim.alive || victim.spawnProtection > 0 || rawDamage <= 0) return false;
  if (attackerId === victim.id && weaponId !== 'pop_mine') return false;

  if (slowDurationSec > 0) {
    victim.frostTimer = Math.max(victim.frostTimer, slowDurationSec);
  }

  victim.vx += knockX;
  victim.vz += knockZ;
  victim.hitTimer = 0.28;

  let remainingDamage = rawDamage;
  let shieldAbsorbed = 0;
  if (victim.shieldHp > 0) {
    shieldAbsorbed = Math.min(victim.shieldHp, remainingDamage);
    victim.shieldHp -= shieldAbsorbed;
    remainingDamage -= shieldAbsorbed;
  }

  const hpRemoved = Math.min(victim.hp, remainingDamage);
  victim.hp = Math.max(0, victim.hp - remainingDamage);
  const actualDamage = shieldAbsorbed + hpRemoved;
  victim.damageTaken += actualDamage;

  if (attackerId && attackerId !== victim.id) {
    const attacker = ctx.karts.get(attackerId);
    if (attacker) {
      attacker.damageDealt += actualDamage;
      if (countShotHit) attacker.shotsHit += 1;
    }
    victim.recentDamagers.set(attackerId, ctx.simTimeSec);
    victim.lastAttackerId = attackerId;
    victim.lastDamagedAt = ctx.simTimeSec;
  }

  ctx.events.push({
    id: nextId(ctx, 'hit'),
    x: victim.x,
    y: victim.y + 1.1,
    z: victim.z,
    radius: 1.5,
    color: weaponId === 'hazard' ? '#fbbf24' : WEAPONS[weaponId].color,
    kind: slowDurationSec > 0 ? 'frost' : 'hit',
    weaponId,
  });

  if (victim.hp <= 0) {
    processElimination(ctx, victim, attackerId, weaponId);
    return true;
  }
  return false;
}

function processElimination(
  ctx: CombatContext,
  victim: KartEntity,
  directAttackerId: string | null,
  weaponId: WeaponId | 'hazard'
): void {
  if (!victim.alive) return; // Process exactly once
  victim.alive = false;
  victim.hp = 0;
  victim.shieldHp = 0;
  victim.vx = 0;
  victim.vy = 0;
  victim.vz = 0;
  victim.drifting = false;
  victim.driftCharge = 0;
  victim.driftBoostTimer = 0;
  victim.padTimer = 0;
  victim.onPad = false;
  victim.boosting = false;
  victim.weaponId = null;
  victim.weaponAmmo = 0;
  victim.weaponCooldown = 0;
  victim.spinShieldTimer = 0;
  victim.turboRushTimer = 0;
  victim.ghostTimer = 0;
  victim.frostTimer = 0;
  victim.hitTimer = 0;
  victim.spinHitCooldowns.clear();
  victim.spinHitRecordedTargets.clear();
  victim.deaths += 1;
  victim.streak = 0;
  victim.respawnTimer = GAME_CONFIG.respawnDelaySec;

  // Environmental hazards check recent enemy damager; own-mine self-kills credit owner without streak/kill point
  const isSelfElimination = directAttackerId === victim.id;
  let killerId = directAttackerId;
  if (
    !isSelfElimination &&
    !killerId &&
    victim.lastAttackerId &&
    ctx.simTimeSec - victim.lastDamagedAt <= GAME_CONFIG.recentDamageWindowSec
  ) {
    killerId = victim.lastAttackerId;
  }
  if (!isSelfElimination && killerId === victim.id) killerId = null;

  let killerName = isSelfElimination ? victim.name : 'Arena Hazard';
  let banner: string | undefined;

  if (killerId && killerId !== victim.id) {
    const killer = ctx.karts.get(killerId);
    if (killer) {
      killer.kills += 1;
      killer.streak += 1;
      if (killer.streak > killer.bestStreak) killer.bestStreak = killer.streak;
      killerName = killer.name;
      if (killer.streak >= 5) banner = 'DOMINATING!';
      else if (killer.streak === 3) banner = 'KILLING STREAK!';
      else if (killer.lastAttackerId === victim.id && ctx.simTimeSec - killer.lastDamagedAt < 12) {
        banner = 'REVENGE!';
      }
    }
  }

  for (const [damagerId, ts] of victim.recentDamagers.entries()) {
    if (damagerId === killerId || damagerId === victim.id) continue;
    if (ctx.simTimeSec - ts <= GAME_CONFIG.assistWindowSec) {
      const assister = ctx.karts.get(damagerId);
      if (assister) assister.assists += 1;
    }
  }
  victim.recentDamagers.clear();

  const entry: KillFeedEntry = {
    eventId: nextId(ctx, 'elim'),
    timestamp: ctx.simTimeSec,
    killerId,
    killerName,
    victimId: victim.id,
    victimName: victim.name,
    weaponId,
    banner,
  };
  ctx.killFeed.unshift(entry);
  if (ctx.killFeed.length > 10) ctx.killFeed.length = 10;

  ctx.events.push({
    id: nextId(ctx, 'boom'),
    x: victim.x,
    y: victim.y + 0.9,
    z: victim.z,
    radius: 4.5,
    color: '#ff6b35',
    kind: 'elimination',
    weaponId,
  });
}

export function fireWeapon(ctx: CombatContext, kart: KartEntity): boolean {
  if (!kart.alive || !kart.weaponId || kart.weaponAmmo <= 0 || kart.weaponCooldown > 0) {
    return false;
  }

  const def = WEAPONS[kart.weaponId];
  const sinY = Math.sin(kart.yaw);
  const cosY = Math.cos(kart.yaw);

  if (def.id === 'pop_mine') {
    let mineCount = 0;
    for (const pr of ctx.projectiles) {
      if (pr.weaponId === 'pop_mine') mineCount += 1;
    }
    while (mineCount >= GAME_CONFIG.maxMinesPerRoom) {
      const oldestIdx = ctx.projectiles.findIndex((pr) => pr.weaponId === 'pop_mine');
      if (oldestIdx < 0) break;
      ctx.projectiles.splice(oldestIdx, 1);
      mineCount -= 1;
    }
    if (ctx.projectiles.length >= GAME_CONFIG.maxProjectilesPerRoom) {
      return false;
    }
    kart.weaponAmmo -= 1;
    kart.weaponCooldown = def.cooldownSec;
    kart.shotsFired += 1;
    ctx.projectiles.push({
      id: nextId(ctx, 'mine'),
      ownerId: kart.id,
      weaponId: def.id,
      x: kart.x - sinY * 2.5,
      y: kart.y + 0.4,
      z: kart.z - cosY * 2.5,
      vx: 0,
      vy: 0,
      vz: 0,
      radius: def.projectileRadius,
      armed: false,
      armTimerSec: def.armDelaySec ?? 0.85,
      ttl: def.lifetimeSec,
      bouncesRemaining: 0,
      damage: def.damage,
      splashRadius: def.splashRadius,
      knockback: def.knockback,
      turnRate: 0,
      slowDurationSec: 0,
    });
  } else if (def.category === 'projectile') {
    if (ctx.projectiles.length >= GAME_CONFIG.maxProjectilesPerRoom) {
      return false;
    }
    kart.weaponAmmo -= 1;
    kart.weaponCooldown = def.cooldownSec;
    kart.shotsFired += 1;
    const count = def.pelletCount ?? 1;
    const spread = def.spreadAngle ?? 0;
    for (let i = 0; i < count; i++) {
      if (ctx.projectiles.length >= GAME_CONFIG.maxProjectilesPerRoom) break;
      const offset = count === 1 ? 0 : (i / (count - 1) - 0.5) * spread;
      const angle = kart.yaw + offset;
      const sx = Math.sin(angle);
      const sz = Math.cos(angle);
      ctx.projectiles.push({
        id: nextId(ctx, 'proj'),
        ownerId: kart.id,
        weaponId: def.id,
        x: kart.x + sx * 2.1,
        y: kart.y + 0.9,
        z: kart.z + sz * 2.1,
        vx: sx * def.projectileSpeed,
        vy: 0,
        vz: sz * def.projectileSpeed,
        radius: def.projectileRadius,
        armed: true,
        ttl: def.lifetimeSec,
        bouncesRemaining: def.bounces ?? 0,
        damage: def.damage,
        splashRadius: def.splashRadius,
        knockback: def.knockback,
        turnRate: def.turnRate ?? 0,
        slowDurationSec: def.slowDurationSec ?? 0,
      });
    }
  } else {
    kart.weaponAmmo -= 1;
    kart.weaponCooldown = def.cooldownSec;
    kart.shotsFired += 1;

    if (def.id === 'repair_kit') {
      kart.hp = Math.min(kart.maxHp, kart.hp + (def.healHp ?? 35));
      ctx.events.push({
        id: nextId(ctx, 'heal'),
        x: kart.x,
        y: kart.y + 1,
        z: kart.z,
        radius: 2.0,
        color: def.color,
        kind: 'pickup',
        weaponId: def.id,
      });
    } else if (def.id === 'protective_bubble') {
      kart.shieldHp = Math.max(kart.shieldHp, def.shieldHp ?? 60);
    } else if (def.id === 'turbo_rush') {
      kart.turboRushTimer = Math.max(kart.turboRushTimer, def.durationSec ?? 3.5);
    } else if (def.id === 'ghost_drive') {
      kart.ghostTimer = Math.max(kart.ghostTimer, def.durationSec ?? 4.0);
    } else if (def.id === 'spinning_shield') {
      kart.spinShieldTimer = Math.max(kart.spinShieldTimer, def.durationSec ?? 6.0);
      kart.spinHitCooldowns.clear();
      kart.spinHitRecordedTargets.clear();
    } else if (def.id === 'shock_ring') {
      ctx.events.push({
        id: nextId(ctx, 'shock'),
        x: kart.x,
        y: kart.y + 0.7,
        z: kart.z,
        radius: def.splashRadius,
        color: def.color,
        kind: 'shock_ring',
        weaponId: def.id,
      });
      for (const target of ctx.karts.values()) {
        if (target.id === kart.id || !target.alive) continue;
        const dx = target.x - kart.x;
        const dz = target.z - kart.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= def.splashRadius && Math.abs(target.y - kart.y) < 3.5) {
          const nx = dist > 0.01 ? dx / dist : 1;
          const nz = dist > 0.01 ? dz / dist : 0;
          const scale = 1 - (dist / def.splashRadius) * 0.45;
          applyDamage(
            ctx,
            target,
            kart.id,
            Math.round(def.damage * scale),
            def.id,
            nx * def.knockback * scale,
            nz * def.knockback * scale
          );
        }
      }
    }
  }

  if (kart.weaponAmmo <= 0) {
    kart.weaponId = null;
    kart.weaponAmmo = 0;
  }
  return true;
}

function explodeProjectile(ctx: CombatContext, p: ProjectileEntity, directHitKartId?: string): void {
  const def = WEAPONS[p.weaponId];
  const radius = Math.max(p.splashRadius, 1.8);
  ctx.events.push({
    id: nextId(ctx, 'pboom'),
    x: p.x,
    y: p.y,
    z: p.z,
    radius,
    color: def.color,
    kind: p.slowDurationSec > 0 ? 'frost' : 'explosion',
    weaponId: p.weaponId,
  });

  if (p.splashRadius <= 0) {
    if (directHitKartId) {
      const target = ctx.karts.get(directHitKartId);
      if (target) {
        const mag = Math.hypot(p.vx, p.vz) || 1;
        applyDamage(
          ctx,
          target,
          p.ownerId,
          p.damage,
          p.weaponId,
          (p.vx / mag) * p.knockback,
          (p.vz / mag) * p.knockback,
          p.slowDurationSec
        );
      }
    }
    return;
  }

  for (const target of ctx.karts.values()) {
    if (!target.alive) continue;
    if (target.id === p.ownerId && p.weaponId !== 'pop_mine') continue;
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= p.splashRadius + 1.1 && Math.abs(target.y + 0.7 - p.y) < 3.4) {
      const falloff = directHitKartId === target.id ? 1 : clamp(1 - (dist / (p.splashRadius + 1.1)) * 0.65, 0.3, 1);
      const nx = dist > 0.01 ? dx / dist : 0;
      const nz = dist > 0.01 ? dz / dist : 1;
      applyDamage(
        ctx,
        target,
        p.ownerId,
        Math.round(p.damage * falloff),
        p.weaponId,
        nx * p.knockback * falloff,
        nz * p.knockback * falloff,
        p.slowDurationSec
      );
    }
  }
}

export function stepCombat(ctx: CombatContext, dt: number): void {
  // 1. Respawn countdowns & spinning shield contact damage
  for (const kart of ctx.karts.values()) {
    if (!kart.alive) {
      kart.respawnTimer = Math.max(0, kart.respawnTimer - dt);
      if (kart.respawnTimer <= 0) {
        const sp = selectSafeRespawn(ctx, kart.id);
        kart.x = sp.x;
        kart.y = sp.y;
        kart.z = sp.z;
        kart.yaw = sp.yaw;
        kart.vx = 0;
        kart.vy = 0;
        kart.vz = 0;
        kart.pitch = 0;
        kart.roll = 0;
        kart.hp = kart.maxHp;
        kart.shieldHp = 0;
        kart.weaponId = null;
        kart.weaponAmmo = 0;
        kart.weaponCooldown = 0;
        kart.drifting = false;
        kart.driftCharge = 0;
        kart.driftBoostTimer = 0;
        kart.padTimer = 0;
        kart.onPad = false;
        kart.boosting = false;
        kart.turboRushTimer = 0;
        kart.spinShieldTimer = 0;
        kart.ghostTimer = 0;
        kart.frostTimer = 0;
        kart.hitTimer = 0;
        kart.spinHitCooldowns.clear();
        kart.spinHitRecordedTargets.clear();
        kart.alive = true;
        kart.spawnProtection = GAME_CONFIG.spawnProtectionSec;
        kart.lastGroundedPos = { x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw };
      }
      continue;
    }

    if (kart.spinShieldTimer > 0) {
      const def = WEAPONS.spinning_shield;
      for (const other of ctx.karts.values()) {
        if (other.id === kart.id || !other.alive || other.ghostTimer > 0) continue;
        if (kart.spinHitCooldowns.has(other.id)) continue;
        const dist = Math.hypot(other.x - kart.x, other.z - kart.z);
        if (dist <= 2.9 && Math.abs(other.y - kart.y) < 2.0) {
          const nx = dist > 0.01 ? (other.x - kart.x) / dist : 1;
          const nz = dist > 0.01 ? (other.z - kart.z) / dist : 0;
          const countHit = other.spawnProtection <= 0 && !kart.spinHitRecordedTargets.has(other.id);
          applyDamage(
            ctx,
            other,
            kart.id,
            def.damage,
            'spinning_shield',
            nx * def.knockback,
            nz * def.knockback,
            0,
            countHit
          );
          if (countHit) kart.spinHitRecordedTargets.add(other.id);
          kart.spinHitCooldowns.set(other.id, 0.7);
        }
      }
    }
  }

  // 2. Projectiles & Mines
  const kept: ProjectileEntity[] = [];
  for (const p of ctx.projectiles) {
    p.ttl -= dt;
    if (p.ttl <= 0) continue;

    if (p.weaponId === 'pop_mine') {
      const def = WEAPONS.pop_mine;
      const g = sampleGroundHeight(ctx.map, p.x, p.y + 0.5, p.z);
      const restY = g.height + 0.2;
      if (p.y > restY + 0.01) {
        p.vy -= PHYSICS_CONFIG.gravity * dt;
        p.y = Math.max(restY, p.y + p.vy * dt);
        if (p.y <= restY) p.vy = 0;
      } else {
        p.y = restY;
        p.vy = 0;
        if (!p.armed) {
          p.armTimerSec = Math.max(0, (p.armTimerSec ?? (def.armDelaySec ?? 0.85)) - dt);
          if (p.armTimerSec <= 0) {
            p.armed = true;
          }
        }
      }
      let triggered = false;
      if (p.armed) {
        for (const k of ctx.karts.values()) {
          if (!k.alive || k.ghostTimer > 0) continue;
          if (k.id === p.ownerId && p.ttl > def.lifetimeSec - 2.0) continue;
          const d = Math.hypot(k.x - p.x, k.z - p.z);
          if (d <= p.radius + 1.0 && Math.abs(k.y + 0.5 - p.y) < 2.2) {
            explodeProjectile(ctx, p, k.id);
            triggered = true;
            break;
          }
        }
      }
      if (!triggered) kept.push(p);
      continue;
    }

    // Seeker Orb tracking
    if (p.turnRate > 0) {
      const curAngle = Math.atan2(p.vx, p.vz);
      const speed = Math.hypot(p.vx, p.vz);
      let bestTarget: KartEntity | null = null;
      let bestDist = 42;
      for (const k of ctx.karts.values()) {
        if (!k.alive || k.id === p.ownerId || k.spawnProtection > 0) continue;
        const d = Math.hypot(k.x - p.x, k.z - p.z);
        if (d < bestDist && Math.abs(k.y + 0.8 - p.y) < 5) {
          const desired = Math.atan2(k.x - p.x, k.z - p.z);
          if (Math.abs(normalizeAngle(desired - curAngle)) < 1.35) {
            bestDist = d;
            bestTarget = k;
          }
        }
      }
      if (bestTarget) {
        const desired = Math.atan2(bestTarget.x - p.x, bestTarget.z - p.z);
        const diff = normalizeAngle(desired - curAngle);
        const nextAngle = curAngle + clamp(diff, -p.turnRate * dt, p.turnRate * dt);
        p.vx = Math.sin(nextAngle) * speed;
        p.vz = Math.cos(nextAngle) * speed;
      }
    }

    p.x += p.vx * dt;
    p.z += p.vz * dt;
    const g = sampleGroundHeight(ctx.map, p.x, p.y, p.z);
    if (p.y < g.height + 0.85) {
      p.y = g.height + 0.85;
    }

    // Arena boundary wall / obstacle check
    let hitWall = false;
    if (Math.abs(p.x) >= ctx.map.halfX - p.radius) {
      p.x = Math.sign(p.x) * (ctx.map.halfX - p.radius);
      if (p.bouncesRemaining > 0) {
        p.vx *= -1;
        p.bouncesRemaining -= 1;
      } else hitWall = true;
    }
    if (!hitWall && Math.abs(p.z) >= ctx.map.halfZ - p.radius) {
      p.z = Math.sign(p.z) * (ctx.map.halfZ - p.radius);
      if (p.bouncesRemaining > 0) {
        p.vz *= -1;
        p.bouncesRemaining -= 1;
      } else hitWall = true;
    }
    if (!hitWall) {
      for (const o of ctx.map.obstacles) {
        if (p.y > o.y + o.hy + p.radius || p.y + p.radius < o.y) continue;
        const nx = clamp(p.x, o.x - o.hx, o.x + o.hx);
        const nz = clamp(p.z, o.z - o.hz, o.z + o.hz);
        const dx = p.x - nx;
        const dz = p.z - nz;
        if (dx * dx + dz * dz < p.radius * p.radius) {
          if (p.bouncesRemaining > 0) {
            if (Math.abs(dx) > Math.abs(dz)) p.vx *= -1;
            else p.vz *= -1;
            p.x += Math.sign(dx || p.vx) * 0.4;
            p.z += Math.sign(dz || p.vz) * 0.4;
            p.bouncesRemaining -= 1;
          } else {
            hitWall = true;
          }
          break;
        }
      }
    }
    if (hitWall) {
      if (p.splashRadius > 0) explodeProjectile(ctx, p);
      else {
        ctx.events.push({
          id: nextId(ctx, 'wallhit'),
          x: p.x,
          y: p.y,
          z: p.z,
          radius: 1.0,
          color: WEAPONS[p.weaponId].color,
          kind: 'hit',
          weaponId: p.weaponId,
        });
      }
      continue;
    }

    // Direct kart collision
    let hitKart: KartEntity | null = null;
    for (const k of ctx.karts.values()) {
      if (!k.alive || k.id === p.ownerId) continue;
      const dist = Math.hypot(k.x - p.x, k.z - p.z);
      if (dist <= p.radius + 1.2 && Math.abs(k.y + 0.85 - p.y) < 2.2) {
        hitKart = k;
        break;
      }
    }
    if (hitKart) {
      explodeProjectile(ctx, p, hitKart.id);
      continue;
    }

    kept.push(p);
  }
  ctx.projectiles = kept;
}

// Re-export helper so linter sees collideKartWithMap usage cleanly if needed
export { collideKartWithMap };
