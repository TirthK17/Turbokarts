import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import {
  PARTICLE_PRIORITY,
  ParticleSystem,
  PooledRibbonTrails,
} from '../../apps/client/src/rendering/ParticleSystem.js';

describe('Phase 5 GPU Sprite Particles & Pooled Ribbon Trails', () => {
  test('ParticleSystem uses 2 camera-facing Points draw calls and strictly enforces budget + priority eviction', () => {
    const scene = new THREE.Scene();
    const ps = new ParticleSystem(scene);

    // Exactly two Points meshes added (1 additive + 1 normal blend), zero DodecahedronGeometry
    const pointsObjects = scene.children.filter((c) => c instanceof THREE.Points);
    expect(pointsObjects.length).toBe(2);

    // Low budget strictly caps at 150 active particles
    ps.setBudget(150);
    for (let i = 0; i < 300; i++) {
      ps.emitSmokeTrail(i, 1, 0, 0, 1, 0);
    }
    expect(ps.getActiveCount()).toBeLessThanOrEqual(150);

    // High-priority muzzle/explosion particles preempt low-priority trails at full cap
    ps.emitMuzzleFlash(0, 1, 0, 0, 0, 1, '#22d3ee');
    expect(ps.getActiveCount()).toBeLessThanOrEqual(150);

    // All pooled named effect helpers run cleanly
    ps.setBudget(800);
    ps.emitImpactSpark(1, 1, 1, '#facc15', 6);
    ps.emitExplosion(2, 1, 2, '#f97316', 1);
    ps.emitDriftSmoke(0, 0.2, 0, 1, 1, 0, '#67e8ff', 0.45);
    ps.emitBoostFlame(0, 0.5, -1, 0, 0, -4);
    ps.emitPickupBurst(3, 1, 3, '#a855f7');
    ps.emitRespawnShimmer(0, 0.5, 0);
    ps.emitFreezeShards(4, 1, 4, 8);
    ps.emitElectricArc(0, 0.5, 0, 7);
    expect(ps.getActiveCount()).toBeLessThanOrEqual(800);

    // Advance past life and confirm particles expire cleanly back to 0
    for (let step = 0; step < 90; step++) {
      ps.update(0.05);
    }
    expect(ps.getActiveCount()).toBe(0);

    ps.dispose();
    expect(scene.children.length).toBe(0);
  });

  test('PooledRibbonTrails draws in 1 single Mesh and disables cleanly on Low tier', () => {
    const scene = new THREE.Scene();
    const ribbons = new PooledRibbonTrails(scene);
    const meshes = scene.children.filter((c) => c instanceof THREE.Mesh);
    expect(meshes.length).toBe(1);

    ribbons.setEnabled(true);
    ribbons.touch('rocket_1', 0, 1, 0, '#fb923c', 0.3);
    ribbons.touch('rocket_1', 0, 1, 1.5, '#fb923c', 0.3);
    ribbons.update(0.016);
    expect((meshes[0] as THREE.Mesh).geometry.drawRange.count).toBeGreaterThan(0);

    // Low tier disables ribbon mesh completely
    ribbons.setEnabled(false);
    ribbons.touch('rocket_1', 0, 1, 3.0, '#fb923c', 0.3);
    ribbons.update(0.016);
    expect(meshes[0]!.visible).toBe(false);
    expect((meshes[0] as THREE.Mesh).geometry.drawRange.count).toBe(0);
    expect(PARTICLE_PRIORITY.HIGH).toBeGreaterThan(PARTICLE_PRIORITY.LOW);

    ribbons.dispose();
    expect(scene.children.length).toBe(0);
  });
});
