import { describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS } from '@tka/shared';
import { AdaptiveResolution } from '../../apps/client/src/rendering/AdaptiveResolution';
import { buildPresetPatch, getRenderPixelRatio } from '../../apps/client/src/utils/settingsHelpers';

function feed(a: AdaptiveResolution, seconds: number, ms: number, budget = 1000 / 60) {
  for (let t = 0; t < seconds * 1000; t += ms) a.update(ms, budget);
}
describe('adaptive resolution safety', () => {
  test('requires warmup and sustained load, reduces to the floor, signals exhaustion', () => {
    const a = new AdaptiveResolution();
    feed(a, 2, 40);
    expect(a.scale).toBe(1);
    feed(a, 1, 40);
    expect(a.scale).toBe(1);
    feed(a, 1.1, 40);
    expect(a.scale).toBe(0.9);
    feed(a, 30, 40);
    expect(a.scale).toBe(0.6);
    expect(a.overloadedAtFloor).toBe(true);
  });
  test('recovers slowly after sustained headroom and never exceeds the tier cap', () => {
    const a = new AdaptiveResolution();
    feed(a, 20, 40);
    feed(a, 4, 10);
    expect(a.scale).toBe(0.6);
    feed(a, 2, 10);
    expect(a.scale).toBe(0.65);
    feed(a, 100, 10);
    expect(a.scale).toBe(1);
  });
  test('noise and alternating overload/headroom windows do not oscillate', () => {
    const a = new AdaptiveResolution();
    feed(a, 3, 16);
    for (let second = 0; second < 100; second++) {
      for (let i = 0; i < 60; i++) a.update(i % 2 ? 22 : 12, 1000 / 60);
    }
    expect(a.scale).toBe(1);
    feed(a, 15, 40);
    const low = a.scale;
    for (let second = 0; second < 50; second++) feed(a, 1, second % 2 ? 10 : 40);
    expect(a.scale).toBe(low);
  });
  test('ignores hidden tabs, map/resize settling and long hitches', () => {
    const a = new AdaptiveResolution();
    feed(a, 3, 16);
    a.update(20000, 16, true);
    feed(a, 2, 100);
    expect(a.scale).toBe(1);
    a.suspend();
    feed(a, 2, 100);
    a.update(1000, 16);
    feed(a, 2, 100);
    expect(a.scale).toBe(1);
  });
  test('honors a 30 FPS budget and a two-second minimum cooldown', () => {
    const a = new AdaptiveResolution();
    feed(a, 20, 34, 1000 / 30);
    expect(a.scale).toBe(1);
    let lastChange = -Infinity;
    let previous = a.scale;
    for (let t = 0; t < 30000; t += 40) {
      a.update(40, 1000 / 60);
      if (a.scale !== previous) { expect(t - lastChange).toBeGreaterThanOrEqual(2000); lastChange = t; previous = a.scale; }
    }
  });
  test('scales tier pixel-ratio cap without exceeding 1.0x cap or dropping below 0.6x floor', () => {
    const highSettings = { ...DEFAULT_SETTINGS, ...buildPresetPatch('high') };
    const full = getRenderPixelRatio(highSettings, 2, 1.4);
    const reduced = getRenderPixelRatio(highSettings, 2, 0.4);
    expect(full).toBe(1.5);
    expect(reduced).toBeCloseTo(1.5 * 0.6, 5);
    expect(buildPresetPatch('auto', 'medium').adaptiveResolution).toBe(true);
    expect(buildPresetPatch('high').adaptiveResolution).toBe(false);
  });
});
