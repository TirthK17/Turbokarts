import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { DEFAULT_LOADOUT, MAP_LIST } from '@tka/shared';
import {
  applyBaseAOVertexColors,
  createSharedToonGradientMap,
  MAP_LIGHTING_THEMES,
  SharedMaterialBank,
} from '../../apps/client/src/rendering/MaterialPalette.js';
import { buildKartVisualRig, disposeKartVisualRig } from '../../apps/client/src/rendering/KartMeshFactory.js';

describe('Phase 2 Materials, Lighting & AO Helpers', () => {
  test('MAP_LIGHTING_THEMES covers every map with distinct sky, sun, cold shadow bounce and rim colors', () => {
    const sunHexes = new Set<string>();
    const rimHexes = new Set<string>();
    for (const map of MAP_LIST) {
      const theme = MAP_LIGHTING_THEMES[map.id];
      expect(theme).toBeDefined();
      expect(theme.sunIntensity).toBeGreaterThan(1.5);
      expect(theme.hemiIntensity).toBeGreaterThan(1.0);
      expect(theme.rimIntensity).toBeGreaterThan(0.5);
      sunHexes.add(theme.sunColor + '|' + theme.skyTop);
      rimHexes.add(theme.rimColor + '|' + theme.fogColor);
    }
    expect(sunHexes.size).toBe(MAP_LIST.length);
    expect(rimHexes.size).toBe(MAP_LIST.length);
  });

  test('SharedMaterialBank shares materials by color and shader tier instead of duplicating per mesh', () => {
    const bank = new SharedMaterialBank();
    const m1 = bank.get({ color: '#16a34a', shader: 'lambert', vertexColors: true });
    const m2 = bank.get({ color: '#16A34A', shader: 'lambert', vertexColors: true });
    const m3 = bank.get({ color: '#16a34a', shader: 'toon', vertexColors: true });
    const m4 = bank.get({ color: '#16a34a', shader: 'clearcoat', clearcoat: 0.9 });

    expect(m1).toBe(m2);
    expect(m1).toBeInstanceOf(THREE.MeshLambertMaterial);
    expect(m3).toBeInstanceOf(THREE.MeshToonMaterial);
    expect(m4).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(bank.getOwnedMaterialsCount()).toBe(3);

    const grad = createSharedToonGradientMap();
    expect(grad.image.width).toBe(4);
    grad.dispose();
    bank.dispose();
  });

  test('applyBaseAOVertexColors bakes darker contact shading near geometry base and lighter shading higher up', () => {
    const box = new THREE.BoxGeometry(2, 4, 2);
    applyBaseAOVertexColors(box, 0.58, 1.5);
    const pos = box.attributes.position as THREE.BufferAttribute;
    const col = box.attributes.color as THREE.BufferAttribute;
    expect(col).toBeDefined();
    let bottomSum = 0;
    let bottomCount = 0;
    let topSum = 0;
    let topCount = 0;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) < -1.9) {
        bottomSum += col.getX(i);
        bottomCount++;
      } else if (pos.getY(i) > 1.9) {
        topSum += col.getX(i);
        topCount++;
      }
    }
    expect(bottomCount).toBeGreaterThan(0);
    expect(topCount).toBeGreaterThan(0);
    expect(bottomSum / bottomCount).toBeLessThan(0.65);
    expect(topSum / topCount).toBeCloseTo(1.0, 2);
    box.dispose();
  });

  test('buildKartVisualRig selects Lambert, Toon, Standard PBR and Clearcoat shaders per tier', () => {
    const tiers = [
      ['lambert', THREE.MeshLambertMaterial],
      ['toon', THREE.MeshToonMaterial],
      ['pbr', THREE.MeshStandardMaterial],
      ['clearcoat', THREE.MeshPhysicalMaterial],
    ] as const;

    for (const [shader, expectedClass] of tiers) {
      const rig = buildKartVisualRig(DEFAULT_LOADOUT, 'ShaderTest', true, shader);
      expect(rig.shaderQuality).toBe(shader);
      expect(rig.bodyMaterials[0]).toBeInstanceOf(expectedClass);
      disposeKartVisualRig(rig);
    }
  });
});
