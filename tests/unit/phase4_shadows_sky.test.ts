import { afterEach, describe, expect, test, vi } from 'vitest';
import * as THREE from 'three';
import { DEFAULT_LOADOUT, MAPS, type MatchSnapshot } from '@tka/shared';
import { computeTexelSnappedShadowTarget } from '../../apps/client/src/rendering/ArenaRenderer.js';
import { buildMapGroup } from '../../apps/client/src/rendering/MapMeshBuilder.js';
import { buildKartVisualRig, disposeKartVisualRig } from '../../apps/client/src/rendering/KartMeshFactory.js';
import { KartGroundEffects } from '../../apps/client/src/rendering/KartGroundEffects.js';

function stubCanvasDocument() {
  const noop = () => {};
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    font: '',
    textAlign: 'center',
    textBaseline: 'middle',
    globalAlpha: 1,
    scale: noop,
    fillRect: noop,
    clearRect: noop,
    strokeRect: noop,
    fillText: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    setLineDash: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
  };
  vi.stubGlobal('Path2D', class {
    moveTo() {}
    lineTo() {}
    roundRect() {}
  });
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 256,
      height: 256,
      getContext: () => ctx,
    }),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Phase 4 shadow stability, sky/fog blend & cheap materials', () => {
  test('texel-snapped shadow target suppresses sub-texel shimmer and steps cleanly at texel multiples', () => {
    const outA = new THREE.Vector3();
    const outB = new THREE.Vector3();
    const outC = new THREE.Vector3();
    const frustumHalf = 28; // 56m total frustum
    const mapSize = 1024;
    const texel = (frustumHalf * 2) / mapSize;

    computeTexelSnappedShadowTarget(10, 12, frustumHalf, mapSize, outA);
    // Tiny movement well below 0.5 texel keeps snapped shadow target identical
    computeTexelSnappedShadowTarget(10 + texel * 0.08, 12 + texel * 0.08, frustumHalf, mapSize, outB);
    expect(outB.distanceTo(outA)).toBeLessThan(1e-6);

    // Moving by multiple texels shifts target by a whole multiple of texel in light XY
    computeTexelSnappedShadowTarget(10 + texel * 5.2, 12 - texel * 3.1, frustumHalf, mapSize, outC);
    expect(outC.distanceTo(outA)).toBeGreaterThan(texel * 2);
  });

  test('Low/Medium maps use shared MeshLambertMaterial, anisotropy 4 mipmaps on floor, and dispose cleanly', () => {
    stubCanvasDocument();
    const lowScene = buildMapGroup(MAPS.tropical_turbo_bay, 'low', 4);
    const highScene = buildMapGroup(MAPS.tropical_turbo_bay, 'high', 8);

    const lowLambertMats = new Set<THREE.Material>();
    const lowMeshes: THREE.Mesh[] = [];
    let floorTex: THREE.Texture | null = null;
    let wallCastShadow = false;
    lowScene.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        lowMeshes.push(obj);
        if (obj.material instanceof THREE.MeshLambertMaterial) {
          lowLambertMats.add(obj.material);
          if (obj.material.map) floorTex = obj.material.map;
        }
        // No floor or perimeter wall should cast shadows
        if (Math.abs(obj.position.y + 0.4) < 0.05 && obj.castShadow) {
          wallCastShadow = true;
        }
      }
    });

    expect(lowLambertMats.size).toBeGreaterThan(0);
    expect(lowLambertMats.size).toBeLessThan(lowMeshes.length);
    expect(wallCastShadow).toBe(false);
    expect(floorTex).not.toBeNull();
    expect(floorTex!.generateMipmaps).toBe(true);
    expect(floorTex!.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(floorTex!.anisotropy).toBe(4);

    let highStandardCount = 0;
    highScene.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
        highStandardCount++;
      }
    });
    expect(highStandardCount).toBeGreaterThan(0);

    lowScene.dispose();
    highScene.dispose();
  });

  test('Low kart uses MeshLambertMaterial body parts and KartGroundEffects renders blob shadows on Low', () => {
    stubCanvasDocument();
    const cheapRig = buildKartVisualRig(DEFAULT_LOADOUT, 'Bot1', false, true);
    const highRig = buildKartVisualRig(DEFAULT_LOADOUT, 'Bot1', false, false);
    expect(cheapRig.bodyMaterials[0]).toBeInstanceOf(THREE.MeshLambertMaterial);
    expect(highRig.bodyMaterials[0]).toBeInstanceOf(THREE.MeshStandardMaterial);
    disposeKartVisualRig(cheapRig);
    disposeKartVisualRig(highRig);

    const groundFx = new KartGroundEffects();
    const snap = {
      roomId: 'r',
      roomCode: 'CODE01',
      roomName: 'Test',
      mapId: 'tropical_turbo_bay',
      phase: 'active',
      round: 1,
      timeRemainingSec: 100,
      phaseTimerSec: 0,
      serverTick: 1,
      serverTimeMs: 100,
      activePlayerCount: 2,
      maxPlayers: 20,
      spectatorCount: 0,
      isPrivate: false,
      hostId: 'k1',
      botDifficulty: 'normal',
      karts: [
        { id: 'k1', name: 'Near', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 0, steerAngle: 0, wheelSpin: 0, hp: 100, maxHp: 100, shieldHp: 0, alive: true, respawnTimer: 0, spawnProtection: 0, kills: 0, deaths: 0, assists: 0, streak: 0, bestStreak: 0, damageDealt: 0, damageTaken: 0, shotsFired: 0, shotsHit: 0, boxesCollected: 0, driftBoostsCount: 0, drifting: false, driftCharge: 0, boosting: false, boostTimer: 0, spinShieldTimer: 0, ghostTimer: 0, frostTimer: 0, turboRushTimer: 0, grounded: true, weaponId: null, weaponAmmo: 0, ready: true, isBot: false, connected: true, lastAckSeq: 0, loadout: DEFAULT_LOADOUT },
        { id: 'k2', name: 'Far', x: 52, y: 0, z: 52, yaw: 0, pitch: 0, roll: 0, speed: 0, steerAngle: 0, wheelSpin: 0, hp: 100, maxHp: 100, shieldHp: 0, alive: true, respawnTimer: 0, spawnProtection: 0, kills: 0, deaths: 0, assists: 0, streak: 0, bestStreak: 0, damageDealt: 0, damageTaken: 0, shotsFired: 0, shotsHit: 0, boxesCollected: 0, driftBoostsCount: 0, drifting: false, driftCharge: 0, boosting: false, boostTimer: 0, spinShieldTimer: 0, ghostTimer: 0, frostTimer: 0, turboRushTimer: 0, grounded: true, weaponId: null, weaponAmmo: 0, ready: true, isBot: true, connected: true, lastAckSeq: 0, loadout: DEFAULT_LOADOUT },
      ],
      boxes: [],
      projectiles: [],
      killFeed: [],
    } as unknown as MatchSnapshot;

    // Low tier (no directional shadow): both alive karts get pooled blob shadow in 1 InstancedMesh draw
    groundFx.update(snap, MAPS.tropical_turbo_bay, 0.016, false, null);
    const shadowMesh = groundFx.group.children[0] as THREE.InstancedMesh;
    expect(shadowMesh.count).toBe(2);
    expect(shadowMesh.visible).toBe(true);

    // Medium/High (directional shadow at origin): near kart skips blob, far kart keeps blob
    groundFx.update(snap, MAPS.tropical_turbo_bay, 0.016, false, { x: 0, z: 0, halfExtent: 28 });
    expect(shadowMesh.count).toBe(1);

    groundFx.dispose();
  });
});
