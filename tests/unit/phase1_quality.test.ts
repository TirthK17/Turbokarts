import { describe, expect, test } from 'vitest';
import { DEFAULT_KEY_BINDINGS, DEFAULT_SETTINGS } from '@tka/shared';
import {
  DynamicResolutionScaler,
  pickAutoTierFromSignals,
  QUALITY_PROFILES,
  resolveEffectiveQualityProfile,
} from '../../apps/client/src/rendering/QualityProfile.js';
import { migrateSettings } from '../../apps/client/src/stores/gameStore.js';
import { buildPresetPatch } from '../../apps/client/src/utils/settingsHelpers.js';

describe('Phase 1 Quality Tier System', () => {
  test('defines distinct low, medium, high and ultra profiles as single source of truth', () => {
    expect(QUALITY_PROFILES.low.shadowsEnabled).toBe(false);
    expect(QUALITY_PROFILES.low.particleBudget).toBe(150);
    expect(QUALITY_PROFILES.low.trailCount).toBe(0);
    expect(QUALITY_PROFILES.low.postProcessing.enabled).toBe(false);

    expect(QUALITY_PROFILES.medium.shadowsEnabled).toBe(true);
    expect(QUALITY_PROFILES.medium.shadowMapSize).toBe(1024);
    expect(QUALITY_PROFILES.medium.particleBudget).toBe(400);
    expect(QUALITY_PROFILES.medium.trailCount).toBe(120);

    expect(QUALITY_PROFILES.high.shadowMapSize).toBe(2048);
    expect(QUALITY_PROFILES.high.postProcessing.enabled).toBe(true);
    expect(QUALITY_PROFILES.high.postProcessing.bloom).toBe(true);
    expect(QUALITY_PROFILES.high.particleBudget).toBe(800);

    expect(QUALITY_PROFILES.ultra.dprCap).toBeGreaterThan(QUALITY_PROFILES.high.dprCap);
    expect(QUALITY_PROFILES.ultra.particleBudget).toBe(1200);
    expect(QUALITY_PROFILES.ultra.trailCount).toBe(240);
    expect(QUALITY_PROFILES.ultra.kartShaderQuality).toBe('clearcoat');
    expect(QUALITY_PROFILES.ultra.drawDistance).toBeGreaterThan(QUALITY_PROFILES.high.drawDistance);

    // Preset patch updates store fields cleanly for ultra vs high vs low
    expect(buildPresetPatch('ultra').renderScale).toBeGreaterThan(buildPresetPatch('high').renderScale!);
    expect(buildPresetPatch('low').waterQuality).toBe('low');
    expect(buildPresetPatch('high').waterQuality).toBe('high');
  });

  test('picks Auto tier from pointer, CPU/RAM, WebGL renderer string, texture limit, and frame time', () => {
    // Software renderer falls back to low
    expect(
      pickAutoTierFromSignals({
        coarsePointer: false,
        hardwareConcurrency: 12,
        deviceMemoryGb: 16,
        glRenderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))',
        maxTextureSize: 8192,
        avgFrameMs: 12,
      })
    ).toBe('low');

    // Small maxTextureSize (<= 2048) falls back to low
    expect(
      pickAutoTierFromSignals({
        coarsePointer: false,
        hardwareConcurrency: 8,
        deviceMemoryGb: 8,
        glRenderer: 'Legacy GL',
        maxTextureSize: 2048,
        avgFrameMs: 16,
      })
    ).toBe('low');

    // Mid-range mobile coarse pointer resolves to medium when RAM > 4GB and frames are steady
    expect(
      pickAutoTierFromSignals({
        coarsePointer: true,
        hardwareConcurrency: 8,
        deviceMemoryGb: 8,
        glRenderer: 'Adreno (TM) 740',
        maxTextureSize: 8192,
        avgFrameMs: 16.5,
      })
    ).toBe('medium');

    // Slow sampled frames force downgrade even on capable desktop
    expect(
      pickAutoTierFromSignals({
        coarsePointer: false,
        hardwareConcurrency: 12,
        deviceMemoryGb: 16,
        glRenderer: 'NVIDIA GeForce RTX 3060',
        maxTextureSize: 16384,
        avgFrameMs: 31,
      })
    ).toBe('low');

    // Strong desktop stays at high
    expect(
      pickAutoTierFromSignals({
        coarsePointer: false,
        hardwareConcurrency: 12,
        deviceMemoryGb: 16,
        glRenderer: 'NVIDIA GeForce RTX 3060',
        maxTextureSize: 16384,
        avgFrameMs: 10.5,
      })
    ).toBe('high');
  });

  test('DynamicResolutionScaler lowers slowly on sustained overload, keeps hysteresis deadband, and recovers slowly without oscillating', () => {
    const scaler = new DynamicResolutionScaler({ minScale: 0.6, windowDurationSec: 1.0, cooldownSec: 2.0 });
    scaler.reset(1.0);

    // Disabled scaler resets back to base scale and reports no oscillation
    scaler.update(1.0, 40, 1.0, 16.7, false);
    expect(scaler.getScale()).toBe(1.0);

    // 1. Over-budget frames (> 16.7 * 1.18 = ~19.7ms) trigger step down to 0.95 after 1s window
    const stepped = scaler.update(1.0, 24, 1.0, 16.7, true);
    expect(stepped).toBe(true);
    expect(scaler.getScale()).toBe(0.95);

    // 2. Immediately during cooldown, another bad window must NOT double-drop
    const duringCooldown = scaler.update(1.0, 24, 1.0, 16.7, true);
    expect(duringCooldown).toBe(false);
    expect(scaler.getScale()).toBe(0.95);

    // 3. Deadband frames (~17.5ms, between 0.78*16.7 and 1.18*16.7) must NEVER oscillate up or down
    for (let i = 0; i < 6; i++) {
      expect(scaler.update(1.0, 17.5, 1.0, 16.7, true)).toBe(false);
    }
    expect(scaler.getScale()).toBe(0.95);

    // 4. Below-budget frames (< 16.7 * 0.78 = ~13.0ms) require 4 consecutive fast windows to step up
    for (let i = 0; i < 3; i++) {
      expect(scaler.update(1.0, 10, 1.0, 16.7, true)).toBe(false);
    }
    expect(scaler.getScale()).toBe(0.95);
    expect(scaler.update(1.0, 10, 1.0, 16.7, true)).toBe(true);
    expect(scaler.getScale()).toBe(1.0);

    // 5. Enforces 0.6 floor
    for (let i = 0; i < 40; i++) {
      scaler.update(1.0, 45, 1.0, 16.7, true);
      scaler.update(2.2, 45, 1.0, 16.7, true);
    }
    expect(scaler.getScale()).toBe(0.6);
  });

  test('resolveEffectiveQualityProfile applies custom overrides cleanly and migrateSettings clamps legacy blobs', () => {
    const customSettings = {
      ...DEFAULT_SETTINGS,
      graphicsPreset: 'custom' as const,
      shadows: false,
      bloom: true,
      particles: 'medium' as const,
      waterQuality: 'low' as const,
      environmentDetail: 'low' as const,
      adaptiveResolution: true,
      renderScale: 1.0,
    };
    const effective = resolveEffectiveQualityProfile(customSettings, 'high', 0.85);
    expect(effective.shadowsEnabled).toBe(false);
    expect(effective.postProcessing.bloom).toBe(true);
    expect(effective.particleBudget).toBe(400);
    expect(effective.waterQuality).toBe('low');
    expect(effective.propDensity).toBe(0.45);
    expect(effective.adaptiveActive).toBe(true);
    expect(effective.effectiveRenderScale).toBe(0.85);

    // Legacy localStorage payload missing new fields + containing out-of-range numbers & bad enum
    const migrated = migrateSettings({
      graphicsPreset: 'bogus_preset',
      renderScale: 99,
      fov: 12,
      fpsLimit: 999,
      particles: 'extreme',
      masterVolume: -2,
      keyBindings: { forward: ['KeyU'] },
    });
    expect(migrated.graphicsPreset).toBe(DEFAULT_SETTINGS.graphicsPreset);
    expect(migrated.renderScale).toBe(1.5);
    expect(migrated.fov).toBe(50);
    expect(migrated.fpsLimit).toBe(0);
    expect(migrated.particles).toBe(DEFAULT_SETTINGS.particles);
    expect(migrated.masterVolume).toBe(0);
    expect(migrated.adaptiveResolution).toBe(false);
    expect(migrated.renderStatsOverlay).toBe(false);
    expect(migrated.keyBindings.forward).toEqual(['KeyU']);
    expect(migrated.keyBindings.back).toEqual(DEFAULT_KEY_BINDINGS.back);
  });
});
