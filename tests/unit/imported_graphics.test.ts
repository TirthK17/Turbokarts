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
    const addMesh = scene.children[0] as THREE.Mesh;
    const smokeMesh = scene.children[1] as THREE.Mesh;
    const addGeo = addMesh.geometry as THREE.InstancedBufferGeometry;
    const smokeGeo = smokeMesh.geometry as THREE.InstancedBufferGeometry;
    try {
      expect(scene.children.length).toBeLessThanOrEqual(2);
      expect(addGeo.instanceCount).toBe(0);
      expect(smokeGeo.instanceCount).toBe(0);
      particles.emit(0, 1, 0, 0, 0, 0, '#ff0000', 1, 0.1);
      particles.emit(2, 1, 0, 0, 0, 0, '#00ff00', 1, 1);
      particles.update(0.05);
      expect(addGeo.instanceCount).toBe(2);
      expect(addMesh.visible).toBe(true);
      particles.update(0.1);
      expect(addGeo.instanceCount).toBe(1);
      const colorAttr = addGeo.getAttribute('aColor') as THREE.InstancedBufferAttribute;
      const color = new THREE.Color(colorAttr.getX(0), colorAttr.getY(0), colorAttr.getZ(0));
      expect(color.getHexString()).toBe('00ff00');
      expect(colorAttr.getW(0)).toBeGreaterThan(0);
      particles.clear();
      particles.update(0.01);
      expect(addGeo.instanceCount).toBe(0);
      expect(addMesh.visible).toBe(false);
      particles.emit(0, 1, 0, 0, 0, 0, '#ffffff');
      particles.update(0.01);
      expect(addGeo.instanceCount).toBe(1);
      particles.update(2);
      expect(addGeo.instanceCount).toBe(0);
    } finally {
      particles.dispose();
    }
  });

  test('particles separate additive spark/fire and normal smoke into two draw calls and enforce tier pool limits', () => {
    const scene = new THREE.Scene();
    const particles = new ParticleSystem(scene);
    const addMesh = scene.children[0] as THREE.Mesh;
    const smokeMesh = scene.children[1] as THREE.Mesh;
    const addMat = addMesh.material as THREE.ShaderMaterial;
    const smokeMat = smokeMesh.material as THREE.ShaderMaterial;
    const addGeo = addMesh.geometry as THREE.InstancedBufferGeometry;
    const smokeGeo = smokeMesh.geometry as THREE.InstancedBufferGeometry;
    try {
      expect(addMat.blending).toBe(THREE.AdditiveBlending);
      expect(smokeMat.blending).toBe(THREE.NormalBlending);

      particles.emit(0, 1, 0, 0, 0, 0, '#ffaa00', 0.8, 1, 0, 'fire');
      particles.emit(1, 1, 0, 0, 0, 0, '#ffffff', 0.8, 1, 0, 'spark');
      particles.emit(2, 1, 0, 0, 0, 0, '#cbd5e1', 0.8, 1, 0, 'smoke');
      particles.update(0.1);
      expect(addGeo.instanceCount).toBe(2);
      expect(smokeGeo.instanceCount).toBe(1);

      particles.setQuality('low');
      expect(particles.getActiveBudget()).toBe(200);
      for (let i = 0; i < 250; i++) {
        particles.emit(i, 1, 0, 0, 0, 0, '#22d3ee', 1, 2, 0, 'spark');
      }
      particles.update(0.1);
      expect(addGeo.instanceCount).toBe(200);

      particles.clear();
      particles.setQuality('high', true);
      particles.emitBurst(0, 1, 0, '#ff0000', 24, 12, 0.8, 'fire');
      particles.update(0.05);
      expect(addGeo.instanceCount).toBeLessThanOrEqual(6);
    } finally {
      particles.dispose();
    }
  });
});
