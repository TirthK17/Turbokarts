import { describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS } from '@tka/shared';
import { migrateSettings } from '../../apps/client/src/utils/settingsMigration.js';

describe('saved settings migration', () => {
  test('keeps valid preferences and alternate bindings while removing obsolete options and defaulting new ones', () => {
    const settings = migrateSettings({ graphicsPreset: 'low', fpsLimit: 30, masterVolume: 0.25,
      keyBindings: { forward: ['KeyI', 'ArrowUp'] }, renderStatsOverlay: true, legacyQualityFlag: 'very_high' });
    expect(settings.graphicsPreset).toBe('low');
    expect(settings.fpsLimit).toBe(30);
    expect(settings.masterVolume).toBe(0.25);
    expect(settings.keyBindings.forward).toEqual(['KeyI', 'ArrowUp']);
    expect(settings.adaptiveResolution).toBe(false);
    expect(settings.showRenderStats).toBe(false);
    expect(settings).not.toHaveProperty('renderStatsOverlay');
    expect(settings).not.toHaveProperty('legacyQualityFlag');

    const autoOld = migrateSettings({ graphicsPreset: 'auto', fov: 72 });
    expect(autoOld.adaptiveResolution).toBe(true);
    expect(autoOld.showRenderStats).toBe(false);
  });

  test('repairs malformed values before controls and rendering consume them', () => {
    const settings = migrateSettings({ graphicsPreset: 'invalid', fpsLimit: -10, renderScale: 900,
      adaptiveResolution: 'yes', showRenderStats: 1,
      fov: NaN, cameraSmoothing: -5, masterVolume: 'loud', shadows: 'yes',
      keyBindings: { forward: null, fire: [42], drift: [] } });
    expect(settings.graphicsPreset).toBe(DEFAULT_SETTINGS.graphicsPreset);
    expect(settings.fpsLimit).toBe(DEFAULT_SETTINGS.fpsLimit);
    expect(settings.renderScale).toBe(1.5);
    expect(settings.adaptiveResolution).toBe(true);
    expect(settings.showRenderStats).toBe(false);
    expect(settings.fov).toBe(DEFAULT_SETTINGS.fov);
    expect(settings.cameraSmoothing).toBe(0.2);
    expect(settings.masterVolume).toBe(DEFAULT_SETTINGS.masterVolume);
    expect(settings.shadows).toBe(DEFAULT_SETTINGS.shadows);
    expect(settings.keyBindings).toEqual(DEFAULT_SETTINGS.keyBindings);
  });

  test('fallback bindings do not share mutable arrays with defaults or other loads', () => {
    const first = migrateSettings(null);
    first.keyBindings.forward.push('KeyI');
    expect(migrateSettings([])).toEqual(DEFAULT_SETTINGS);
    expect(migrateSettings({}).keyBindings.forward).not.toContain('KeyI');
  });
});
