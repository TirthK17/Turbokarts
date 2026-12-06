import { describe, expect, test } from 'vitest';
import { GAME_CONFIG, MAPS, WEAPONS } from '@tka/shared';
import {
  ArenaSimulation,
  applyDamage,
  createKartEntity,
  determineWinners,
  fireWeapon,
  sortLeaderboard,
  stepKartPhysics,
  stepMysteryBoxes,
} from '@tka/simulation';

function makeArena(botCount = 0) {
  return new ArenaSimulation({
    roomId: 'test_room',
    roomCode: 'ABC123',
    roomName: 'Test Arena',
    isPrivate: true,
    mapId: 'tropical_turbo_bay',
    botCount,
    seed: 12345,
  });
}

describe('Kart Physics & Elevation', () => {
  test('acceleration, braking, steering, and drift charge turbo boost', () => {
    const map = MAPS.tropical_turbo_bay;
    const k = createKartEntity('p1', 'Tester', { id: 0, x: -60, y: 0, z: -45, yaw: 0 });
    for (let i = 0; i < 60; i++) {
      stepKartPhysics(k, { throttle: 1, steer: 0, drift: false, fire: false, recover: false }, map, GAME_CONFIG.simDt);
    }
    expect(k.speed).toBeGreaterThan(12);

    const speedBeforeBrake = k.speed;
    for (let i = 0; i < 30; i++) {
      stepKartPhysics(k, { throttle: -1, steer: 0, drift: false, fire: false, recover: false }, map, GAME_CONFIG.simDt);
    }
    expect(k.speed).toBeLessThan(speedBeforeBrake);

    // Build speed and drift
    for (let i = 0; i < 60; i++) {
      stepKartPhysics(k, { throttle: 1, steer: 0, drift: false, fire: false, recover: false }, map, GAME_CONFIG.simDt);
    }
    for (let i = 0; i < 45; i++) {
      stepKartPhysics(k, { throttle: 1, steer: 1, drift: true, fire: false, recover: false }, map, GAME_CONFIG.simDt);
    }
    expect(k.drifting).toBe(true);
    expect(k.driftCharge).toBeGreaterThan(0.55);

    const fb = stepKartPhysics(
      k,
      { throttle: 1, steer: 0, drift: false, fire: false, recover: false },
      map,
      GAME_CONFIG.simDt
    );
    expect(fb.releasedDriftBoost).toBe(true);
    expect(k.driftBoostTimer).toBeGreaterThan(0);
    expect(k.boosting).toBe(true);
  });

  test('driving up ramp smoothly ascends onto elevated bridge', () => {
    const map = MAPS.tropical_turbo_bay;
    // South ramp goes from z=40 (y=0) up to z=26 (y=4.2) when driving north (yaw = Math.PI)
    const k = createKartEntity('p1', 'Climber', { id: 0, x: 0, y: 0, z: 42, yaw: Math.PI });
    for (let i = 0; i < 110; i++) {
      stepKartPhysics(k, { throttle: 1, steer: 0, drift: false, fire: false, recover: false }, map, GAME_CONFIG.simDt);
    }
    expect(k.z).toBeLessThan(27);
    expect(k.y).toBeGreaterThan(3.5);
  });
});

describe('Mystery Boxes, Weapons & Combat', () => {
  test('mystery box validates single pickup, blocks occupied slot, and respawns after 7s', () => {
    const sim = makeArena(0);
    sim.startImmediately();
    const p1 = sim.addHumanPlayer('p1', 'P1');
    const p2 = sim.addHumanPlayer('p2', 'P2');
    const box = sim.ctx.boxes[0]!;

    p1.x = box.x;
    p1.y = box.y - 0.5;
    p1.z = box.z;
    p2.x = box.x;
    p2.y = box.y - 0.5;
    p2.z = box.z;

    const pickups = stepMysteryBoxes(sim.ctx, GAME_CONFIG.simDt);
    expect(pickups.length).toBe(1);
    expect(pickups[0]!.kartId).toBe('p1');
    expect(p1.weaponId).not.toBeNull();
    expect(p2.weaponId).toBeNull();
    expect(box.active).toBe(false);

    // P1 already has a weapon so cannot collect another box
    const box2 = sim.ctx.boxes[1]!;
    p1.x = box2.x;
    p1.y = box2.y - 0.5;
    p1.z = box2.z;
    const secondTry = stepMysteryBoxes(sim.ctx, GAME_CONFIG.simDt);
    expect(secondTry.length).toBe(0);
    expect(box2.active).toBe(true);

    // Move P2 away so we can observe the box respawn cleanly after 7s
    p2.x = -55;
    p2.z = -55;
    for (let i = 0; i < Math.ceil(7.1 * 60); i++) {
      stepMysteryBoxes(sim.ctx, GAME_CONFIG.simDt);
    }
    expect(box.active).toBe(true);
  });

  test('weapon ammo, cooldowns, spawn protection, damage, kill attribution, and respawn', () => {
    const sim = makeArena(0);
    sim.startImmediately();
    const attacker = sim.addHumanPlayer('atk', 'Attacker');
    const victim = sim.addHumanPlayer('vic', 'Victim');
    victim.x = attacker.x;
    victim.y = attacker.y;
    victim.z = attacker.z + 8;

    // Spawn protection prevents damage initially
    expect(victim.spawnProtection).toBeGreaterThan(0);
    applyDamage(sim.ctx, victim, attacker.id, 50, 'pulse_blaster');
    expect(victim.hp).toBe(100);

    // Expire spawn protection
    victim.spawnProtection = 0;
    attacker.weaponId = 'turbo_rocket';
    attacker.weaponAmmo = WEAPONS.turbo_rocket.ammo;
    attacker.weaponCooldown = 0;

    expect(fireWeapon(sim.ctx, attacker)).toBe(true);
    expect(attacker.weaponAmmo).toBe(2);
    // Cooldown prevents instant double shot
    expect(fireWeapon(sim.ctx, attacker)).toBe(false);

    // Lethal damage triggers single elimination, kill attribution, and 3s respawn
    applyDamage(sim.ctx, victim, attacker.id, 55, 'turbo_rocket');
    applyDamage(sim.ctx, victim, attacker.id, 55, 'turbo_rocket');
    expect(victim.alive).toBe(false);
    expect(victim.deaths).toBe(1);
    expect(attacker.kills).toBe(1);
    expect(sim.ctx.killFeed.length).toBe(1);
    expect(sim.ctx.killFeed[0]!.killerId).toBe('atk');

    // Step 3.1s -> victim respawns with 100 HP and spawn protection
    for (let i = 0; i < 190; i++) {
      sim.step(GAME_CONFIG.simDt);
    }
    expect(victim.alive).toBe(true);
    expect(victim.hp).toBe(100);
    expect(victim.spawnProtection).toBeGreaterThan(0);
  });

  test('all 14 weapons execute cleanly without errors', () => {
    const sim = makeArena(1);
    sim.startImmediately();
    const p = sim.addHumanPlayer('tester', 'Tester');
    p.spawnProtection = 0;
    for (const w of Object.values(WEAPONS)) {
      p.weaponId = w.id;
      p.weaponAmmo = w.ammo;
      p.weaponCooldown = 0;
      p.hp = 60;
      const fired = fireWeapon(sim.ctx, p);
      expect(fired).toBe(true);
      if (w.id === 'repair_kit') expect(p.hp).toBe(95);
      if (w.id === 'protective_bubble') expect(p.shieldHp).toBeGreaterThan(0);
    }
  });
});

describe('Match Timer, Capacity & Tie-Breaking Rules', () => {
  test('enforces 20-player active limit and sorts tie-breakers accurately', () => {
    const sim = makeArena(0);
    for (let i = 0; i < 20; i++) {
      sim.addHumanPlayer(`p_${i}`, `Player${i}`);
    }
    expect(sim.getActiveHumanCount()).toBe(20);
    expect(() => sim.addHumanPlayer('p_20', 'Overflow')).toThrow(/Room is full/);

    const snap = sim.getSnapshot();
    const k0 = snap.karts[0]!;
    const k1 = snap.karts[1]!;
    const k2 = snap.karts[2]!;
    k0.kills = 10; k0.deaths = 4; k0.assists = 2;
    k1.kills = 10; k1.deaths = 2; k1.assists = 1;
    k2.kills = 10; k2.deaths = 2; k2.assists = 3;

    const ranked = sortLeaderboard([k0, k1, k2]);
    expect(ranked[0]!.id).toBe(k2.id); // Same kills & deaths, higher assists wins
    const winners = determineWinners(ranked);
    expect(winners.length).toBe(1);
    expect(winners[0]!.id).toBe(k2.id);
  });

  test('600-second timer ends match and transitions through celebration and results', () => {
    const sim = new ArenaSimulation({
      roomId: 'timer_room',
      roomCode: 'TIM123',
      roomName: 'Timer Test',
      isPrivate: true,
      mapId: 'tropical_turbo_bay',
      matchDurationSec: 5,
      countdownSec: 1,
      resultsDurationSec: 2,
    });
    sim.addHumanPlayer('p1', 'One');
    sim.startCountdown();
    expect(sim.phase).toBe('countdown');
    for (let i = 0; i < 65; i++) sim.step(GAME_CONFIG.simDt);
    expect(sim.phase).toBe('active');

    for (let i = 0; i < 310; i++) sim.step(GAME_CONFIG.simDt);
    expect(sim.phase).toBe('finished');
    for (let i = 0; i < 130; i++) sim.step(GAME_CONFIG.simDt);
    expect(sim.phase).toBe('celebration');
    for (let i = 0; i < 250; i++) sim.step(GAME_CONFIG.simDt);
    expect(sim.phase).toBe('results');
  });
});
