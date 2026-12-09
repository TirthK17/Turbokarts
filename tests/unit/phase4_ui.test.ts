import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { DEFAULT_KEY_BINDINGS, GAME_CONFIG, getLocalDateKey, createDefaultProfile } from '@tka/shared';
import {
  buildPresetPatch,
  computeFillGridBotCount,
  formatMatchDurationLabel,
  pickAutoPresetFromSignals,
  tryRebindKey,
} from '../../apps/client/src/utils/settingsHelpers.js';

const ROOT = path.resolve(import.meta.dirname, '../..');

describe('Phase 4 Settings & UI Fixes', () => {
  test('1. key rebinding preserves alternate defaults unless exact slot is rebound, and blocks Escape & duplicates', () => {
    // Rebinding primary key of forward keeps alternate 'ArrowUp'
    const res1 = tryRebindKey(DEFAULT_KEY_BINDINGS, 'forward', 'KeyI', 0);
    expect(res1.ok).toBe(true);
    expect(res1.keyBindings!.forward).toEqual(['KeyI', 'ArrowUp']);

    // Rebinding exact alternate slot updates only that slot while keeping primary
    const res2 = tryRebindKey(res1.keyBindings!, 'forward', 'KeyK', 1);
    expect(res2.ok).toBe(true);
    expect(res2.keyBindings!.forward).toEqual(['KeyI', 'KeyK']);

    // Blocks Escape with clear message
    const escRes = tryRebindKey(DEFAULT_KEY_BINDINGS, 'fire', 'Escape', 0);
    expect(escRes.ok).toBe(false);
    expect(escRes.error).toMatch(/Escape/i);

    // Blocks duplicate already bound to another action with clear message
    const dupRes = tryRebindKey(DEFAULT_KEY_BINDINGS, 'fire', 'KeyW', 0);
    expect(dupRes.ok).toBe(false);
    expect(dupRes.error).toMatch(/Accelerate/i);
  });

  test('2. Auto graphics preset picks low, medium, or high from device signals', () => {
    expect(
      pickAutoPresetFromSignals({
        coarsePointer: true,
        deviceMemoryGb: 4,
        hardwareConcurrency: 4,
        avgFrameMs: 22,
      })
    ).toBe('low');

    expect(
      pickAutoPresetFromSignals({
        coarsePointer: false,
        deviceMemoryGb: 4,
        hardwareConcurrency: 8,
        avgFrameMs: 16.6,
      })
    ).toBe('medium');

    expect(
      pickAutoPresetFromSignals({
        coarsePointer: false,
        deviceMemoryGb: 8,
        hardwareConcurrency: 8,
        avgFrameMs: 32,
      })
    ).toBe('low');

    expect(
      pickAutoPresetFromSignals({
        coarsePointer: false,
        deviceMemoryGb: 16,
        hardwareConcurrency: 12,
        avgFrameMs: 12,
      })
    ).toBe('high');

    const autoMedium = buildPresetPatch('auto', 'medium');
    expect(autoMedium.graphicsPreset).toBe('auto');
    expect(autoMedium.bloom).toBe(false);
    expect(autoMedium.particles).toBe('medium');
  });

  test('3. SettingsModal switches graphicsPreset to custom when individual graphics toggles change', () => {
    const src = fs.readFileSync(
      path.join(ROOT, 'apps/client/src/components/SettingsModal.tsx'),
      'utf8'
    );
    expect(src).toContain("updateSettings({ graphicsPreset: 'custom', [key]: e.target.checked })");
    expect(src).toContain("graphicsPreset: 'custom'");
  });

  test('4. Fill grid to 6 does not remove bots when 6 or more humans or excess bots exist', () => {
    expect(computeFillGridBotCount(2, 0, 6)).toBe(4);
    expect(computeFillGridBotCount(2, 7, 6)).toBe(7);
    expect(computeFillGridBotCount(6, 3, 6)).toBe(3);
    expect(computeFillGridBotCount(8, 2, 6)).toBe(2);
    expect(computeFillGridBotCount(20, 3, 6)).toBe(0);
  });

  test('5. LobbyScreen reads matchDurationSec and maxPlayers from GAME_CONFIG rather than hardcoded strings', () => {
    expect(formatMatchDurationLabel(GAME_CONFIG.matchDurationSec)).toBe('10:00');
    expect(formatMatchDurationLabel(450)).toBe('07:30');
    const lobbySrc = fs.readFileSync(
      path.join(ROOT, 'apps/client/src/screens/LobbyScreen.tsx'),
      'utf8'
    );
    expect(lobbySrc).toContain('GAME_CONFIG.matchDurationSec');
    expect(lobbySrc).toContain('GAME_CONFIG.maxPlayers');
    expect(lobbySrc).not.toContain('· 10:00 ·');
    expect(lobbySrc).not.toContain('/20)');
  });

  test('6. Daily challenge dateKey uses local calendar date instead of UTC toISOString', () => {
    // Construct a local timestamp right before midnight where UTC date differs for non-UTC+0 or matches local fields
    const lateLocalNight = new Date(2026, 11, 9, 23, 55, 0);
    const key = getLocalDateKey(lateLocalNight);
    expect(key).toBe('2026-12-09');
    const profile = createDefaultProfile('LocalTester');
    expect(profile.dailyChallenge.dateKey).toBe(getLocalDateKey(new Date()));
  });

  test('7. .env.example uses placeholder CORS_ORIGIN with explanatory comment rather than wildcard *', () => {
    const envSrc = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
    expect(envSrc).toContain('CORS_ORIGIN=');
    expect(envSrc).not.toMatch(/^CORS_ORIGIN=\*\s*$/m);
    expect(envSrc).toMatch(/^#.*CORS_ORIGIN/m);
  });
});
