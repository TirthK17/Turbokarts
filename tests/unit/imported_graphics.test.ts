import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { DEFAULT_SETTINGS } from '@tka/shared';
import { buildPresetPatch, getRenderPixelRatio, getRenderTier } from '../../apps/client/src/utils/settingsHelpers.js';
import { ParticleSystem } from '../../apps/client/src/rendering/ParticleSystem.js';

describe('imported graphics improvements', () => {
  test.each(['low', 'medium', 'high'] as const)('Auto %s has the same pixel budget as the explicit preset', tier => {
    const automatic = { ...DEFAULT_SETTINGS, ...buildPresetPatch('auto', tier) };
    const explicit = { ...DEFAULT_SETTINGS, ...buildPresetPatch(tier) };
    expect(getRenderTier(automatic)).toBe(tier);
    expect(getRenderPixelRatio(automatic, 3)).toBe(getRenderPixelRatio(explicit, 3));
  });

  test('particle draw count follows live particles through expiry, reuse and menu clearing', () => {
    const scene = new THREE.Scene();
    const particles = new ParticleSystem(scene);
    const mesh = scene.children[0] as THREE.InstancedMesh;
    try {
      expect(mesh.count).toBe(0);
      particles.emit(0, 1, 0, 0, 0, 0, '#ff0000', 1, 0.1);
      particles.emit(2, 1, 0, 0, 0, 0, '#00ff00', 1, 1);
      particles.update(0.05);
      expect(mesh.count).toBe(2);
      particles.update(0.1);
      expect(mesh.count).toBe(1);
      const color = new THREE.Color();
      mesh.getColorAt(0, color);
      expect(color.getHexString()).toBe('00ff00');
      particles.clear();
      particles.update(0.01);
      expect(mesh.count).toBe(0);
      particles.emit(0, 1, 0, 0, 0, 0, '#ffffff');
      particles.update(0.01);
      expect(mesh.count).toBe(1);
      particles.update(2);
      expect(mesh.count).toBe(0);
    } finally {
      particles.dispose();
    }
  });
});
