import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS } from '@tka/shared';
import { migrateSettings } from '../../apps/client/src/utils/settingsMigration.js';
import { buildPresetPatch } from '../../apps/client/src/utils/settingsHelpers.js';

const ROOT = path.resolve(import.meta.dirname, '../..');

describe('Phase 5 robustness, settings wiring & migration', () => {
  test('old saved settings lacking newer fields receive valid defaults and clamp bounds', () => {
    // Simulated legacy v0.1 payload missing adaptiveResolution, showRenderStats, reducedMotion, fpsLimit
    const legacy = {
      graphicsPreset: 'high',
      renderScale: 2.8,
      fov: 120,
      shadows: true,
      bloom: true,
      particles: 'high',
      waterQuality: 'high',
      environmentDetail: 'high',
      antialiasing: false,
      cameraShake: false,
    };
    const migrated = migrateSettings(legacy);
    expect(migrated.graphicsPreset).toBe('high');
    expect(migrated.renderScale).toBe(1.5);
    expect(migrated.fov).toBe(90);
    expect(migrated.adaptiveResolution).toBe(false);
    expect(migrated.showRenderStats).toBe(false);
    expect(migrated.reducedMotion).toBe(DEFAULT_SETTINGS.reducedMotion);
    expect(migrated.fpsLimit).toBe(DEFAULT_SETTINGS.fpsLimit);
    expect(migrated.cameraShake).toBe(false);
    expect(migrated.antialiasing).toBe(false);

    // Empty / missing auto settings default adaptiveResolution to true
    const freshAuto = migrateSettings({});
    expect(freshAuto.graphicsPreset).toBe('auto');
    expect(freshAuto.adaptiveResolution).toBe(true);
    expect(freshAuto.showRenderStats).toBe(false);
  });

  test('every graphics option in SettingsModal visibly maps to renderer/engine/HUD and supports Reset to Recommended', () => {
    const modalSrc = fs.readFileSync(path.join(ROOT, 'apps/client/src/components/SettingsModal.tsx'), 'utf8');
    const rendererSrc = fs.readFileSync(path.join(ROOT, 'apps/client/src/rendering/ArenaRenderer.ts'), 'utf8');
    const appSrc = fs.readFileSync(path.join(ROOT, 'apps/client/src/App.tsx'), 'utf8');
    const hudSrc = fs.readFileSync(path.join(ROOT, 'apps/client/src/components/GameHud.tsx'), 'utf8');

    expect(modalSrc).toContain('RESET TO RECOMMENDED');
    expect(modalSrc).toContain("'bloom', 'Glow'");
    expect(modalSrc).toContain("'adaptiveResolution', 'Adaptive Resolution'");
    expect(modalSrc).toContain("'showRenderStats', 'Show Render Stats'");

    expect(rendererSrc).toContain('webglcontextlost');
    expect(rendererSrc).toContain('webglcontextrestored');
    expect(rendererSrc).toContain('orientationchange');
    expect(rendererSrc).toContain('this.settings.waterQuality');
    expect(rendererSrc).toContain('this.settings.cameraShake');
    expect(rendererSrc).toContain('this.settings.reducedMotion');
    expect(rendererSrc).toContain('settings.shadows');
    expect(rendererSrc).toContain('this.settings.bloom');
    expect(appSrc).toContain('Math.min(0.05, elapsedSec)');
    expect(hudSrc).toContain('showRenderStats');
    expect(buildPresetPatch('auto', 'medium').adaptiveResolution).toBe(true);
    expect(buildPresetPatch('low').shadows).toBe(false);
  });
});
