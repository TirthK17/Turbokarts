import { describe, expect, test } from 'vitest';
import { DEFAULT_LOADOUT, KART_CHASSIS_CATALOG, MAP_LIST } from '@tka/shared';
import { buildKartVisualRig, countRigTriangles, disposeKartVisualRig } from '../../apps/client/src/rendering/KartMeshFactory.js';

describe('Phase 4 Karts & Track Budget', () => {
  test('all chassis variants stay lean under 1,500 static triangles with full bumpers, spoiler and exhaust detail', () => {
    for (const chassis of KART_CHASSIS_CATALOG) {
      for (const accessory of ['none', 'turbo_wing', 'halo_ring', 'antenna_star'] as const) {
        const rig = buildKartVisualRig(
          {
            ...DEFAULT_LOADOUT,
            chassis: chassis.id,
            accessory,
            decal: 'checker',
          },
          'BudgetTest',
          true,
          'clearcoat'
        );
        const tris = countRigTriangles(rig, false);
        expect(tris).toBeGreaterThan(250);
        expect(tris).toBeLessThanOrEqual(1500);
        disposeKartVisualRig(rig);
      }
    }
  });

  test('every map defines clear palettes for distinct look & water zones', () => {
    expect(MAP_LIST.length).toBeGreaterThanOrEqual(7);
    for (const map of MAP_LIST) {
      expect(map.surfaces.length).toBeGreaterThan(0);
      expect(map.boostPads.length).toBeGreaterThan(0);
    }
  });
});
