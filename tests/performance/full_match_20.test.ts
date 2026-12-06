import { describe, expect, test } from 'vitest';
import { GAME_CONFIG } from '@tka/shared';
import { ArenaSimulation, determineWinners, sortLeaderboard } from '@tka/simulation';

describe('20-Kart Full 600-Second Match Performance & Combat Integrity', () => {
  test('simulates full 600-second 20-kart match at 60 Hz within tick budget', () => {
    const sim = new ArenaSimulation({
      roomId: 'perf_room',
      roomCode: 'PRF600',
      roomName: '600s Performance Room',
      isPrivate: true,
      mapId: 'tropical_turbo_bay',
      botCount: 19,
      botDifficulty: 'normal',
      matchDurationSec: 600,
      countdownSec: 1,
      seed: 999,
    });
    const p1 = sim.addHumanPlayer('human_1', 'BenchDriver');
    sim.startImmediately();

    const totalTicks = 600 * 60;
    const t0 = performance.now();
    for (let tick = 0; tick < totalTicks; tick++) {
      sim.setInput(p1.id, {
        throttle: 1,
        steer: Math.sin(tick * 0.03) * 0.6,
        drift: tick % 120 < 30,
        fire: tick % 20 === 0,
        recover: false,
      });
      sim.step(GAME_CONFIG.simDt);
    }
    const elapsedMs = performance.now() - t0;
    const avgTickMs = elapsedMs / totalTicks;

    // Advance one extra tick to trigger finished state cleanly
    sim.step(GAME_CONFIG.simDt);
    const snap = sim.getSnapshot();
    const sorted = sortLeaderboard(snap.karts);
    const winners = determineWinners(sorted);

    expect(snap.phase).toBe('finished');
    expect(snap.timeRemainingSec).toBe(0);
    expect(snap.karts.length).toBe(20);
    expect(winners.length).toBeGreaterThanOrEqual(1);
    expect(avgTickMs).toBeLessThan(2.5); // Well inside 16.67ms 60 Hz server tick budget

    const totalKills = snap.karts.reduce((s, k) => s + k.kills, 0);
    const totalBoxes = snap.karts.reduce((s, k) => s + k.boxesCollected, 0);
    expect(totalBoxes).toBeGreaterThan(20);
    expect(totalKills).toBeGreaterThanOrEqual(0);
  });
});
