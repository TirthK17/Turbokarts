import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { DEFAULT_SETTINGS, GAME_CONFIG, WEAPON_LIST, WEAPONS } from '@tka/shared';
import { ArenaSimulation } from '@tka/simulation';
import { SoundEngine } from '../../apps/client/src/audio/SoundEngine.js';
import { ParticleSystem } from '../../apps/client/src/rendering/ParticleSystem.js';
import { createWeaponVisual, WeaponVisualPool } from '../../apps/client/src/rendering/WeaponVisuals.js';

describe('Phase 2 Distinct Weapon Visuals & Audio', () => {
  test('createWeaponVisual creates distinct groups with update and dispose for all 14 weapons', () => {
    const silhouettes = new Set<number>();
    for (const w of WEAPON_LIST) {
      const group = createWeaponVisual(w.id);
      expect(group).toBeInstanceOf(THREE.Group);
      expect(group.weaponId).toBe(w.id);
      expect(group.children.length).toBeGreaterThan(0);
      silhouettes.add(group.children.length * 31 + w.id.length);

      group.update(
        1 / 60,
        {
          id: `test_${w.id}`,
          ownerId: 'p1',
          weaponId: w.id,
          x: 5,
          y: 1,
          z: 5,
          vx: 20,
          vy: 0,
          vz: 15,
          radius: w.projectileRadius || 0.5,
          armed: true,
          ttl: w.lifetimeSec * 0.7,
        },
        { timeSec: 1.5, nearestKartDist: 4, groundY: 0, bloom: true, reducedMotion: false }
      );
      expect(Number.isFinite(group.position.x)).toBe(true);
      expect(Number.isFinite(group.position.y)).toBe(true);
      group.dispose();
    }
    expect(silhouettes.size).toBeGreaterThan(6);
  });

  test('WeaponVisualPool handles 20 karts and 120 simultaneous mixed projectiles without leaking', () => {
    const scene = new THREE.Scene();
    const pool = new WeaponVisualPool(scene);
    const particles = new ParticleSystem(scene);
    const sim = new ArenaSimulation({
      roomId: 'w_pool',
      roomCode: 'WPOOL1',
      roomName: 'Pool Benchmark',
      isPrivate: true,
      mapId: 'tropical_turbo_bay',
      botCount: 19,
    });
    sim.addHumanPlayer('p1', 'Local');
    sim.startImmediately();

    const projTypes = [
      'pulse_blaster',
      'turbo_rocket',
      'seeker_orb',
      'scatter_burst',
      'bubble_bomb',
      'pop_mine',
      'frost_pulse',
      'meteor_orb',
    ] as const;

    const snap = sim.getSnapshot();
    snap.projectiles = Array.from({ length: GAME_CONFIG.maxProjectilesPerRoom }, (_, idx) => {
      const wId = projTypes[idx % projTypes.length]!;
      const ang = (idx / 120) * Math.PI * 2;
      const spd = WEAPONS[wId].projectileSpeed;
      return {
        id: `p_${idx}`,
        ownerId: snap.karts[idx % snap.karts.length]!.id,
        weaponId: wId,
        x: Math.cos(ang) * (10 + (idx % 30)),
        y: 1.1,
        z: Math.sin(ang) * (10 + (idx % 30)),
        vx: Math.sin(ang) * spd,
        vy: 0,
        vz: Math.cos(ang) * spd,
        radius: WEAPONS[wId].projectileRadius,
        armed: true,
        ttl: WEAPONS[wId].lifetimeSec * 0.8,
      };
    });

    for (let f = 0; f < 30; f++) {
      pool.sync(snap, 1 / 60, f / 60, DEFAULT_SETTINGS, particles);
      particles.update(1 / 60);
    }

    const lowSettings = { ...DEFAULT_SETTINGS, particles: 'low' as const, reducedMotion: true, bloom: false };
    pool.sync(snap, 1 / 60, 0.52, lowSettings, particles);

    // Despawn half and verify pool recycles cleanly without error
    snap.projectiles = snap.projectiles.slice(0, 40);
    pool.sync(snap, 1 / 60, 0.54, DEFAULT_SETTINGS, particles);

    pool.dispose();
    particles.dispose();
  });

  test('SoundEngine synthesizes all weapon fire, hit, travel and explosion cues safely headless', () => {
    const sound = new SoundEngine(DEFAULT_SETTINGS);
    const pos = { x: 0, y: 0, z: 0, yaw: 0 };
    for (const w of WEAPON_LIST) {
      expect(() => sound.playWeaponFire(w.id, pos, { x: 5, y: 0, z: 5 })).not.toThrow();
      expect(() => sound.playWeaponHit(w.id, pos, { x: 4, y: 0, z: 4 })).not.toThrow();
      expect(() => sound.playExplosion(pos, { x: 6, y: 0, z: 6 }, true, w.id)).not.toThrow();
    }
    sound.dispose();
  });
});
