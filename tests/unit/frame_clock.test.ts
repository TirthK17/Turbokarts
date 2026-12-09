import { describe, expect, test } from 'vitest';
import { FrameClock } from '../../apps/client/src/engine/FrameClock.js';

describe('Frame pacing', () => {
  test.each([30, 60, 120])('maintains %i FPS on a 144 Hz display without losing elapsed time', (limit) => {
    const clock = new FrameClock(0);
    const frames: number[] = [];
    for (let tick = 1; tick <= 1440; tick++) {
      const dt = clock.next(tick * 1000 / 144, limit);
      if (dt !== null) frames.push(dt);
    }
    expect(frames.length).toBe(limit * 10);
    expect(frames.reduce((a, b) => a + b, 0)).toBeCloseTo(10, 5);
  });

  test('resuming a hidden tab discards elapsed time and avoids catch-up frames', () => {
    const clock = new FrameClock(0);
    clock.next(100, 60);
    clock.reset(60000);
    expect(clock.next(60001, 60)).toBeNull();
    expect(clock.next(60017, 60)).toBeCloseTo(0.017);
    expect(clock.next(60018, 60)).toBeNull();
  });

  test('unlimited mode reports actual elapsed time even below 20 FPS', () => {
    const clock = new FrameClock(0);
    expect(clock.next(250, 0)).toBe(0.25);
    expect(clock.next(260, 0)).toBeCloseTo(0.01);
  });
});
