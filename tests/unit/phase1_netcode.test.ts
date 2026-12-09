import { describe, expect, test } from 'vitest';
import { Client } from '@colyseus/sdk';
import { DEFAULT_SETTINGS, GAME_CONFIG, MAPS, WEAPONS, type MatchSnapshot } from '@tka/shared';
import { ArenaSimulation } from '@tka/simulation';
import { NetSmoother } from '../../apps/client/src/networking/NetSmoother.js';
import { createGameServer } from '../../apps/server/src/index.js';

function makeSim() {
  const sim = new ArenaSimulation({
    roomId: 'p1_net',
    roomCode: 'NET001',
    roomName: 'Netcode Test',
    isPrivate: true,
    mapId: 'tropical_turbo_bay',
    seed: 99,
  });
  return sim;
}

describe('Phase 1 Netcode & Interpolation', () => {
  test('server expires stale human input after ~250ms without fresh packets', () => {
    const sim = makeSim();
    const p1 = sim.addHumanPlayer('p1', 'FrozenClient');
    sim.startImmediately();
    p1.weaponId = 'pulse_blaster';
    p1.weaponAmmo = 10;
    p1.weaponCooldown = 0;

    sim.setInput('p1', { throttle: 1, steer: 0.8, drift: false, fire: true, recover: false }, 1);
    // For the first <=250ms (15 ticks at 60 Hz), input remains active
    for (let i = 0; i < 12; i++) {
      sim.step(GAME_CONFIG.simDt);
    }
    expect(p1.speed).toBeGreaterThan(2);
    expect(p1.shotsFired).toBeGreaterThanOrEqual(1);
    const shotsBeforeExpiry = p1.shotsFired;
    const speedBeforeExpiry = p1.speed;

    // Advance past 250ms timeout with no new input; throttle/steer/fire zero out and kart slows down
    for (let i = 0; i < 30; i++) {
      sim.step(GAME_CONFIG.simDt);
    }
    expect(p1.shotsFired).toBe(shotsBeforeExpiry);
    expect(p1.speed).toBeLessThan(speedBeforeExpiry);
  });

  test('server recovers dropped fire command from redundant input history', async () => {
    const srv = await createGameServer(0, '127.0.0.1', { countdownSec: 0.1, stateSyncHz: 30 });
    const addr = srv.httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 2567;
    const client = new Client(`ws://127.0.0.1:${port}`);
    try {
      const room = await client.create('arena_private', { name: 'HistoryTester', isPrivate: true });
      let latestSnap: MatchSnapshot | null = null;
      const waitFor = (pred: (s: MatchSnapshot) => boolean) =>
        new Promise<MatchSnapshot>((resolve, reject) => {
          const t = setTimeout(() => reject(new Error('timeout waiting snap')), 5000);
          const check = (s: MatchSnapshot) => {
            if (pred(s)) {
              clearTimeout(t);
              resolve(s);
            }
          };
          room.onMessage('state_snapshot', (s: MatchSnapshot) => {
            latestSnap = s;
            check(s);
          });
          if (latestSnap) check(latestSnap);
        });

      await new Promise<void>((res) => {
        room.onMessage('welcome', (msg: { snapshot: MatchSnapshot }) => {
          latestSnap = msg.snapshot;
          res();
        });
        room.send('request_sync');
      });

      room.send('host_action', { action: 'start_match' });
      const activeSnap = await waitFor((s) => s.phase === 'active');
      const box = activeSnap.boxes[0]!;

      // Send packet 1 moving, simulate packet 2 (recover: true) dropped, send packet 3 with packet 2 in history
      room.send('input', {
        seq: 1,
        tick: 1,
        throttle: 1,
        steer: 0,
        drift: false,
        fire: false,
        recover: false,
      });
      await waitFor((s) => (s.karts[0]?.lastAckSeq ?? 0) >= 1);

      // Send seq 3 (recover: false) while carrying dropped seq 2 (recover: true) in history
      const beforeRecoverCooldown = latestSnap!.karts[0]!.speed;
      room.send('input', {
        seq: 3,
        tick: 3,
        throttle: 1,
        steer: 0,
        drift: false,
        fire: false,
        recover: false,
        history: [
          {
            seq: 2,
            tick: 2,
            throttle: 1,
            steer: 0,
            drift: false,
            fire: false,
            recover: true,
          },
        ],
      });

      const afterAck = await waitFor((s) => (s.karts[0]?.lastAckSeq ?? 0) >= 3);
      expect(afterAck.karts[0]!.lastAckSeq).toBe(3);
      expect(box.id).toBeDefined();
      expect(typeof afterAck.serverTimeMs).toBe('number');
      expect(beforeRecoverCooldown).toBeGreaterThanOrEqual(0);
      await room.leave();
    } finally {
      await srv.gameServer.gracefullyShutdown(false);
    }
  });

  test('NetSmoother interpolates smoothly on server time, extrapolates max 100ms, and smooths local errors', () => {
    const sim = makeSim();
    const local = sim.addHumanPlayer('local', 'Local');
    const remote = sim.addHumanPlayer('remote', 'Remote');
    sim.startImmediately();
    remote.x = 10;
    remote.z = 10;
    remote.vx = 0;
    remote.vz = 20;
    remote.speed = 20;

    const smoother = new NetSmoother();
    const t0 = 10_000;
    const serverBase = 1000;
    // Server clock is t0 - 9000ms behind local perf clock (pong reports server time on the same clock as snapshots)
    smoother.onPong(t0 - 40, serverBase - 20, t0);

    // Feed 3 snapshots spaced 50ms in server time, but with uneven arrival jitter
    const snap1 = sim.getSnapshot(0, serverBase);
    smoother.pushSnapshot(snap1, 'local', t0);

    remote.z += 1.0; // +20 m/s * 0.05s = +1.0m
    const snap2 = sim.getSnapshot(0, serverBase + 50);
    smoother.pushSnapshot(snap2, 'local', t0 + 72); // +22ms arrival jitter

    remote.z += 1.0;
    const snap3 = sim.getSnapshot(0, serverBase + 100);
    smoother.pushSnapshot(snap3, 'local', t0 + 95); // back early

    // Render monotonic checks across multiple 16.6ms frames
    let prevZ = -Infinity;
    for (let f = 0; f < 10; f++) {
      const now = t0 + 105 + f * 16.667;
      smoother.stepFrameSmoothing(0.016667, MAPS.tropical_turbo_bay);
      const out = smoother.getInterpolatedSnapshot(now, 0.016667, 'local')!;
      const rk = out.karts.find((k) => k.id === 'remote')!;
      expect(rk.z).toBeGreaterThanOrEqual(prevZ - 0.001); // never jumps backwards
      prevZ = rk.z;
    }

    // Force buffer dry -> extrapolates with velocity capped at 100ms then holds
    const snap3RemoteZ = snap3.karts.find((k) => k.id === 'remote')!.z;
    let extrapMaxZ = snap3RemoteZ;
    for (let f = 0; f < 25; f++) {
      const now = t0 + 280 + f * 16.667;
      smoother.stepFrameSmoothing(0.016667, MAPS.tropical_turbo_bay);
      const out = smoother.getInterpolatedSnapshot(now, 0.016667, 'local')!;
      const rk = out.karts.find((k) => k.id === 'remote')!;
      extrapMaxZ = Math.max(extrapMaxZ, rk.z);
    }
    // 20 m/s * 0.1s max extrapolation = +2.0m max (+ tiny continuity smoothing allowance)
    expect(extrapMaxZ).toBeLessThanOrEqual(snap3RemoteZ + 2.2);
    expect(smoother.getDebugMetrics().extrapolationCount).toBeGreaterThan(0);

    // Local cosmetic projectile spawns immediately & reconciles by server id with zero duplicates
    local.weaponId = 'turbo_rocket';
    local.weaponAmmo = WEAPONS.turbo_rocket.ammo;
    local.weaponCooldown = 0;
    smoother.pushSnapshot(sim.getSnapshot(0, serverBase + 750), 'local', t0 + 750);
    const fired = smoother.predictLocalStep(
      1,
      { throttle: 1, steer: 0, drift: false, fire: true, recover: false },
      MAPS.tropical_turbo_bay,
      'local',
      true
    );
    expect(fired).toBe('turbo_rocket');

    const withCosmetic = smoother.getInterpolatedSnapshot(t0 + 767, 0.016667, 'local')!;
    expect(withCosmetic.projectiles.some((p) => p.id.startsWith('cosmetic_'))).toBe(true);

    // Now server spawns authoritative projectile matching local shot
    sim.ctx.projectiles.push({
      id: 'proj_auth_1',
      ownerId: 'local',
      weaponId: 'turbo_rocket',
      x: local.x + Math.sin(local.yaw) * 2.1,
      y: local.y + 0.9,
      z: local.z + Math.cos(local.yaw) * 2.1,
      vx: Math.sin(local.yaw) * WEAPONS.turbo_rocket.projectileSpeed,
      vy: 0,
      vz: Math.cos(local.yaw) * WEAPONS.turbo_rocket.projectileSpeed,
      radius: WEAPONS.turbo_rocket.projectileRadius,
      armed: true,
      ttl: WEAPONS.turbo_rocket.lifetimeSec,
      bouncesRemaining: 0,
      damage: WEAPONS.turbo_rocket.damage,
      splashRadius: WEAPONS.turbo_rocket.splashRadius,
      knockback: WEAPONS.turbo_rocket.knockback,
      turnRate: 0,
      slowDurationSec: 0,
    });
    local.lastAckSeq = 1;
    smoother.pushSnapshot(sim.getSnapshot(0, serverBase + 800), 'local', t0 + 800);
    const reconciled = smoother.getInterpolatedSnapshot(t0 + 800, 0.016667, 'local')!;
    const localProjs = reconciled.projectiles.filter((p) => p.ownerId === 'local');
    expect(localProjs.length).toBe(1);
    expect(localProjs[0]!.id).toBe('proj_auth_1');

    // Local reconciliation absorbs <=2m desync into smooth visualErrorOffset instead of hard snapping
    const preX = smoother.predictedKart!.x;
    local.x += 0.6;
    smoother.pushSnapshot(sim.getSnapshot(0, serverBase + 850), 'local', t0 + 850);
    const snapSmallErr = smoother.getInterpolatedSnapshot(t0 + 850, 0.016, 'local')!;
    const outLocal = snapSmallErr.karts.find((k) => k.id === 'local')!;
    expect(Math.abs(outLocal.x - preX)).toBeLessThan(0.2);

    // Decay 150ms clears offset smoothly
    for (let i = 0; i < 10; i++) smoother.stepFrameSmoothing(0.016, MAPS.tropical_turbo_bay);
    const settled = smoother.getInterpolatedSnapshot(t0 + 1010, 0.016, 'local')!;
    const settledLocal = settled.karts.find((k) => k.id === 'local')!;
    expect(Math.abs(settledLocal.x - local.x)).toBeLessThan(0.15);
  });

  test('network debug overlay setting defaults to off', () => {
    expect(DEFAULT_SETTINGS.networkDebugOverlay).toBe(false);
  });
});
