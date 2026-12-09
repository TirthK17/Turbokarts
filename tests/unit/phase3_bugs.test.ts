import { describe, expect, test } from 'vitest';
import { GAME_CONFIG, MAP_LIST, MAPS, WEAPONS } from '@tka/shared';
import {
  ArenaSimulation,
  applyDamage,
  fireWeapon,
  sampleGroundHeight,
  stepCombat,
  stepKartPhysics,
} from '@tka/simulation';

function makeSim(botCount = 0) {
  const sim = new ArenaSimulation({
    roomId: 'bug_test',
    roomCode: 'BUGFIX',
    roomName: 'Bug Fixes',
    isPrivate: true,
    mapId: 'tropical_turbo_bay',
    botCount,
    seed: 101,
  });
  return sim;
}

describe('Phase 3 Confirmed Gameplay Bugs', () => {
  test('1. no waypoint sits inside any obstacle and every waypoint reaches every other waypoint on all maps', () => {
    for (const map of MAP_LIST) {
      for (const wp of map.waypoints) {
        for (const o of map.obstacles) {
          const overlapsY = wp.y >= o.y && wp.y <= o.y + o.hy;
          const overlapsXZ =
            Math.abs(wp.x - o.x) <= o.hx + 1.0 && Math.abs(wp.z - o.z) <= o.hz + 1.0;
          expect(
            overlapsY && overlapsXZ,
            `${map.id} waypoint ${wp.id} (${wp.x}, ${wp.y}, ${wp.z}) inside obstacle ${o.id}`
          ).toBe(false);
        }
      }

      // Every waypoint can reach every other waypoint
      for (const start of map.waypoints) {
        const visited = new Set<number>();
        const stack = [start.id];
        while (stack.length > 0) {
          const id = stack.pop()!;
          if (visited.has(id)) continue;
          visited.add(id);
          const node = map.waypoints.find((w) => w.id === id);
          expect(node).toBeDefined();
          stack.push(...node!.neighbors);
        }
        expect(visited.size, `${map.id} reachability from wp ${start.id}`).toBe(map.waypoints.length);
      }
    }
  });

  test('2. overkill damage does not inflate damageDealt or damageTaken beyond actual HP + shield removed', () => {
    const sim = makeSim();
    sim.startImmediately();
    const attacker = sim.addHumanPlayer('atk', 'Attacker');
    const victim = sim.addHumanPlayer('vic', 'Victim');
    victim.spawnProtection = 0;
    victim.hp = 15;
    victim.shieldHp = 10; // Total effective health = 25

    applyDamage(sim.ctx, victim, attacker.id, 80, 'meteor_orb');
    expect(victim.alive).toBe(false);
    expect(victim.damageTaken).toBe(25);
    expect(attacker.damageDealt).toBe(25);
  });

  test('3. own-mine self-elimination credits owner with pop_mine and does not increment kills or streak', () => {
    const sim = makeSim();
    sim.startImmediately();
    const owner = sim.addHumanPlayer('owner', 'MineDropper');
    owner.spawnProtection = 0;
    owner.hp = 30;
    owner.streak = 2;
    owner.bestStreak = 2;

    applyDamage(sim.ctx, owner, owner.id, 40, 'pop_mine');
    expect(owner.alive).toBe(false);
    expect(owner.kills).toBe(0);
    expect(owner.streak).toBe(0);
    expect(sim.ctx.killFeed.length).toBe(1);
    const entry = sim.ctx.killFeed[0]!;
    expect(entry.killerId).toBe(owner.id);
    expect(entry.killerName).toBe(owner.name);
    expect(entry.victimId).toBe(owner.id);
    expect(entry.weaponId).toBe('pop_mine');
  });

  test('4. driftBoostTimer and every boost timer reset on death and respawn', () => {
    const sim = makeSim();
    sim.startImmediately();
    const victim = sim.addHumanPlayer('vic', 'Speedster');
    const attacker = sim.addHumanPlayer('atk', 'Attacker');
    victim.spawnProtection = 0;
    victim.hp = 20;
    victim.driftBoostTimer = 1.5;
    victim.padTimer = 0.7;
    victim.onPad = true;
    victim.boosting = true;
    victim.turboRushTimer = 2.0;

    applyDamage(sim.ctx, victim, attacker.id, 50, 'turbo_rocket');
    expect(victim.alive).toBe(false);
    expect(victim.driftBoostTimer).toBe(0);
    expect(victim.padTimer).toBe(0);
    expect(victim.onPad).toBe(false);
    expect(victim.boosting).toBe(false);
    expect(victim.turboRushTimer).toBe(0);

    // Verify timers remain zeroed after respawn
    for (let i = 0; i < Math.ceil(GAME_CONFIG.respawnDelaySec * 60) + 10; i++) {
      sim.step(GAME_CONFIG.simDt);
    }
    expect(victim.alive).toBe(true);
    expect(victim.driftBoostTimer).toBe(0);
    expect(victim.padTimer).toBe(0);
    expect(victim.boosting).toBe(false);
  });

  test('5. pop mine dropped in mid-air falls to ground surface before arming', () => {
    const sim = makeSim();
    sim.startImmediately();
    const dropper = sim.addHumanPlayer('dropper', 'AirDropper');
    dropper.x = 0;
    dropper.z = -50; // flat floor groundY = 0
    dropper.y = 8.0; // airborne!
    dropper.weaponId = 'pop_mine';
    dropper.weaponAmmo = 1;
    dropper.weaponCooldown = 0;

    expect(fireWeapon(sim.ctx, dropper)).toBe(true);
    const mine = sim.ctx.projectiles[0]!;
    expect(mine.weaponId).toBe('pop_mine');
    expect(mine.y).toBeGreaterThan(5);

    // Step past initial ~0.35s: mine must be falling toward ground and NOT armed in mid-air
    for (let i = 0; i < 20; i++) {
      stepCombat(sim.ctx, GAME_CONFIG.simDt);
    }
    if (mine.y > 1.0) {
      expect(mine.armed).toBe(false);
    }

    // Step 2 full seconds: mine reaches surface and then arms
    for (let i = 0; i < 120; i++) {
      stepCombat(sim.ctx, GAME_CONFIG.simDt);
    }
    const groundY = sampleGroundHeight(sim.map, mine.x, mine.y + 0.5, mine.z).height;
    expect(mine.y).toBeCloseTo(groundY + 0.2, 1);
    expect(mine.armed).toBe(true);
  });

  test('6. reaching projectile cap returns failed fire without consuming ammo or shotsFired', () => {
    const sim = makeSim();
    sim.startImmediately();
    const shooter = sim.addHumanPlayer('shooter', 'Shooter');
    shooter.weaponId = 'pulse_blaster';
    shooter.weaponAmmo = 12;
    shooter.weaponCooldown = 0;
    shooter.shotsFired = 4;

    // Fill room to maxProjectilesPerRoom (120)
    for (let i = 0; i < GAME_CONFIG.maxProjectilesPerRoom; i++) {
      sim.ctx.projectiles.push({
        id: `filler_${i}`,
        ownerId: 'other',
        weaponId: 'pulse_blaster',
        x: 0,
        y: 1,
        z: 0,
        vx: 1,
        vy: 0,
        vz: 0,
        radius: 0.4,
        armed: true,
        ttl: 2,
        bouncesRemaining: 0,
        damage: 6,
        splashRadius: 0,
        knockback: 1,
        turnRate: 0,
        slowDurationSec: 0,
      });
    }

    const ok = fireWeapon(sim.ctx, shooter);
    expect(ok).toBe(false);
    expect(shooter.weaponAmmo).toBe(12);
    expect(shooter.shotsFired).toBe(4);
    expect(shooter.weaponCooldown).toBe(0);
  });

  test('7. maxMinesPerRoom (36) is enforced oldest-first', () => {
    const sim = makeSim();
    sim.startImmediately();
    const p = sim.addHumanPlayer('miner', 'Miner');

    for (let i = 0; i < 40; i++) {
      p.x = (i % 10) * 3 - 15;
      p.y = 0;
      p.z = Math.floor(i / 10) * 3 - 45;
      p.weaponId = 'pop_mine';
      p.weaponAmmo = 1;
      p.weaponCooldown = 0;
      expect(fireWeapon(sim.ctx, p)).toBe(true);
    }

    const mines = sim.ctx.projectiles.filter((pr) => pr.weaponId === 'pop_mine');
    expect(mines.length).toBe(GAME_CONFIG.maxMinesPerRoom);
    // Oldest mines (mine_1..mine_4) were evicted; mine_5 is now oldest and mine_40 is newest
    expect(mines[0]!.id).toBe('mine_5');
    expect(mines[mines.length - 1]!.id).toBe('mine_40');
  });

  test('8. spinning shield counts each activation as 1 shot and each distinct target hit once per activation', () => {
    const sim = makeSim();
    sim.startImmediately();
    const attacker = sim.addHumanPlayer('atk', 'SawKart');
    const targetA = sim.addHumanPlayer('ta', 'TargetA');
    const targetB = sim.addHumanPlayer('tb', 'TargetB');
    targetA.spawnProtection = 0;
    targetB.spawnProtection = 0;
    targetA.hp = 100;
    targetB.hp = 100;

    attacker.weaponId = 'spinning_shield';
    attacker.weaponAmmo = WEAPONS.spinning_shield.ammo;
    attacker.weaponCooldown = 0;
    expect(fireWeapon(sim.ctx, attacker)).toBe(true);
    expect(attacker.shotsFired).toBe(1);

    // Collide attacker with targetA repeatedly across multiple 0.7s cooldown windows (2.5s = 150 ticks)
    for (let i = 0; i < 150; i++) {
      targetA.x = attacker.x + 1.5;
      targetA.y = attacker.y;
      targetA.z = attacker.z;
      targetA.hp = 100; // keep alive for repeat hits
      stepKartPhysics(attacker, { throttle: 0, steer: 0, drift: false, fire: false, recover: false }, sim.map, GAME_CONFIG.simDt);
      stepCombat(sim.ctx, GAME_CONFIG.simDt);
    }
    expect(attacker.shotsFired).toBe(1);
    expect(attacker.shotsHit).toBe(1); // TargetA counted ONLY ONCE for this activation!
    expect(attacker.shotsHit / attacker.shotsFired).toBeLessThanOrEqual(1);

    // New activation counts distinct targets targetA and targetB once each
    targetB.spawnProtection = 0;
    attacker.weaponId = 'spinning_shield';
    attacker.weaponAmmo = 1;
    attacker.weaponCooldown = 0;
    expect(fireWeapon(sim.ctx, attacker)).toBe(true);
    expect(attacker.shotsFired).toBe(2);
    targetA.x = attacker.x + 1.5;
    targetA.y = attacker.y;
    targetA.z = attacker.z;
    targetB.x = attacker.x - 1.5;
    targetB.y = attacker.y;
    targetB.z = attacker.z;
    stepCombat(sim.ctx, GAME_CONFIG.simDt);
    expect(attacker.shotsHit).toBe(3);
  });

  test('9. late joiner during results appears in snapshots cleanly and activePlayerCount matches human karts', () => {
    const sim = new ArenaSimulation({
      roomId: 'res_test',
      roomCode: 'RES001',
      roomName: 'Results Join',
      isPrivate: true,
      mapId: MAPS.tropical_turbo_bay.id,
      matchDurationSec: 1,
      countdownSec: 0,
      resultsDurationSec: 15,
    });
    sim.addHumanPlayer('p1', 'Alice');
    sim.startImmediately();

    // Advance through finished -> celebration -> results
    for (let i = 0; i < 65; i++) sim.step(GAME_CONFIG.simDt);
    expect(sim.phase).toBe('finished');
    for (let i = 0; i < 130; i++) sim.step(GAME_CONFIG.simDt);
    expect(sim.phase).toBe('celebration');
    for (let i = 0; i < 250; i++) sim.step(GAME_CONFIG.simDt);
    expect(sim.phase).toBe('results');

    // Add a late joiner during results phase
    sim.addHumanPlayer('p2', 'LateBob');
    const snap = sim.getSnapshot(0);
    expect(snap.karts.some((k) => k.id === 'p2')).toBe(true);
    expect(snap.activePlayerCount).toBe(snap.karts.filter((k) => !k.isBot).length);
    expect(snap.activePlayerCount).toBe(snap.karts.length);
  });
});
