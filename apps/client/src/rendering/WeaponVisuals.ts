import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  MAPS,
  WEAPONS,
  type GameSettings,
  type MatchSnapshot,
  type ProjectileSnapshot,
  type WeaponId,
} from '@tka/shared';
import { sampleGroundHeight } from '@tka/simulation';
import type { ParticleSystem } from './ParticleSystem.js';

export interface WeaponVisualUpdateOpts {
  timeSec?: number;
  nearestKartDist?: number;
  groundY?: number;
  bloom?: boolean;
  reducedMotion?: boolean;
}

export type WeaponVisualGroup = THREE.Group & {
  weaponId: WeaponId;
  update(dt: number, state: ProjectileSnapshot, opts?: WeaponVisualUpdateOpts): void;
  dispose(): void;
};

interface SharedAssetBank {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  pulseOuterGeo: THREE.CapsuleGeometry;
  pulseCoreGeo: THREE.CapsuleGeometry;
  pulseTracerGeo: THREE.CylinderGeometry;
  scatterPelletGeo: THREE.SphereGeometry;
  scatterTracerGeo: THREE.CylinderGeometry;

  pulseOuterMat: THREE.MeshBasicMaterial;
  pulseCoreMat: THREE.MeshBasicMaterial;
  pulseTracerMat: THREE.MeshBasicMaterial;
  scatterPelletMat: THREE.MeshBasicMaterial;
  scatterTracerMat: THREE.MeshBasicMaterial;

  rocketNoseGeo: THREE.BufferGeometry;
  rocketBodyGeo: THREE.LatheGeometry;
  rocketDarkMat: THREE.MeshStandardMaterial;
  rocketRedMat: THREE.MeshStandardMaterial;
  rocketWhiteMat: THREE.MeshStandardMaterial;
  rocketFlameGeo: THREE.ConeGeometry;
  rocketFlameMat: THREE.MeshBasicMaterial;
  rocketNozzleGeo: THREE.LatheGeometry;

  seekerHeadGeo: THREE.SphereGeometry;
  seekerBodyGeo: THREE.BufferGeometry;
  seekerCanardsGeo: THREE.BufferGeometry;
  seekerRingGeo: THREE.TorusGeometry;
  seekerPurpleMat: THREE.MeshStandardMaterial;
  seekerSensorMat: THREE.MeshBasicMaterial;
  seekerRingMat: THREE.MeshBasicMaterial;

  bubbleOuterGeo: THREE.SphereGeometry;
  bubbleRimGeo: THREE.TorusGeometry;
  bubbleBombGeo: THREE.BufferGeometry;
  bubbleSparkGeo: THREE.OctahedronGeometry;
  bubbleOuterMat: THREE.MeshStandardMaterial;
  bubbleRimMat: THREE.MeshBasicMaterial;
  bubbleBombMat: THREE.MeshStandardMaterial;
  bubbleSparkMat: THREE.MeshBasicMaterial;

  mineDiscGeo: THREE.LatheGeometry;
  mineSpikesGeo: THREE.BufferGeometry;
  mineDomeGeo: THREE.SphereGeometry;
  mineBaseMat: THREE.MeshStandardMaterial;
  mineSpikeMat: THREE.MeshStandardMaterial;

  frostClusterGeo: THREE.BufferGeometry;
  frostInnerGeo: THREE.OctahedronGeometry;
  frostOuterMat: THREE.MeshStandardMaterial;
  frostInnerMat: THREE.MeshBasicMaterial;

  meteorRockGeo: THREE.BufferGeometry;
  meteorCoreGeo: THREE.IcosahedronGeometry;
  meteorTailGeo: THREE.ConeGeometry;
  meteorTargetRingGeo: THREE.RingGeometry;
  meteorShadowGeo: THREE.CircleGeometry;
  meteorRockMat: THREE.MeshStandardMaterial;
  meteorCoreMat: THREE.MeshBasicMaterial;
  meteorTailMat: THREE.MeshBasicMaterial;
  meteorTargetMat: THREE.MeshBasicMaterial;
  meteorShadowMat: THREE.MeshBasicMaterial;

  shockRingGeo: THREE.TorusGeometry;
  shockMat: THREE.MeshBasicMaterial;
  utilityRingGeo: THREE.TorusGeometry;
  utilityBladeMat: THREE.MeshBasicMaterial;
}

function mergeRegistered(
  geometries: THREE.BufferGeometry[],
  parts: THREE.BufferGeometry[]
): THREE.BufferGeometry {
  const nonIndexed = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p.clone();
    return g;
  });
  const merged = mergeGeometries(nonIndexed, false);
  for (const g of nonIndexed) g.dispose();
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Failed to merge weapon geometry parts');
  geometries.push(merged);
  return merged;
}
function createRoughMeteorGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(0.98, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Deterministic bumpy asteroid silhouette without random allocations later
    const bump = 1 + 0.22 * Math.sin(x * 4.3 + y * 3.1) * Math.cos(z * 4.7);
    pos.setXYZ(i, x * bump, y * bump, z * bump);
  }
  geo.computeVertexNormals();
  return geo;
}

function createSharedAssetBank(): SharedAssetBank {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const regGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Orient cylinders/capsules along Z axis so Object3D.lookAt faces velocity directly
  const pulseOuterGeo = regGeo(new THREE.CapsuleGeometry(0.18, 0.72, 4, 8));
  pulseOuterGeo.rotateX(Math.PI / 2);
  const pulseCoreGeo = regGeo(new THREE.CapsuleGeometry(0.09, 0.78, 4, 6));
  pulseCoreGeo.rotateX(Math.PI / 2);
  const pulseTracerGeo = regGeo(new THREE.CylinderGeometry(0.035, 0.14, 2.2, 6));
  pulseTracerGeo.rotateX(Math.PI / 2);

  const scatterPelletGeo = regGeo(new THREE.SphereGeometry(0.24, 8, 6));
  const scatterTracerGeo = regGeo(new THREE.CylinderGeometry(0.02, 0.16, 1.4, 6));
  scatterTracerGeo.rotateX(Math.PI / 2);

  const pulseOuterMat = regMat(
    new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.78 })
  );
  const pulseCoreMat = regMat(new THREE.MeshBasicMaterial({ color: '#ecfeff' }));
  const pulseTracerMat = regMat(
    new THREE.MeshBasicMaterial({ color: '#67e8f9', transparent: true, opacity: 0.42 })
  );
  const scatterPelletMat = regMat(new THREE.MeshBasicMaterial({ color: '#fde047' }));
  const scatterTracerMat = regMat(
    new THREE.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.5 })
  );

  // Turbo Rocket (batched red subparts into 1 geometry)
  const nosePart = new THREE.ConeGeometry(0.32, 0.56, 10);
  nosePart.rotateX(Math.PI / 2);
  nosePart.translate(0, 0, 0.72);
  const bandPart = new THREE.CylinderGeometry(0.315, 0.315, 0.22, 10);
  bandPart.rotateX(Math.PI / 2);
  bandPart.translate(0, 0, 0.16);
  const rocketRedParts: THREE.BufferGeometry[] = [nosePart, bandPart];
  for (let i = 0; i < 4; i++) {
    const vane = new THREE.Shape();
    vane.moveTo(-0.15, 0.0);
    vane.lineTo(-0.34, 0.36);
    vane.lineTo(-0.15, 0.36);
    vane.lineTo(0.24, 0.0);
    vane.closePath();
    const finPart = new THREE.ExtrudeGeometry(vane, { depth: 0.055, bevelEnabled: false });
    finPart.translate(0, 0, -0.0275);
    finPart.rotateY(-Math.PI / 2);
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    finPart.rotateZ(-angle);
    finPart.translate(Math.sin(angle) * 0.34, Math.cos(angle) * 0.34, -0.34);
    rocketRedParts.push(finPart);
  }
  const rocketNoseGeo = mergeRegistered(geometries, rocketRedParts);
  const rocketBodyGeo = regGeo(new THREE.LatheGeometry([
    new THREE.Vector2(0.19, -0.51), new THREE.Vector2(0.30, -0.39),
    new THREE.Vector2(0.29, -0.29), new THREE.Vector2(0.32, -0.26),
    new THREE.Vector2(0.32, -0.20), new THREE.Vector2(0.29, -0.17),
    new THREE.Vector2(0.31, 0.44),
  ], 14));
  rocketBodyGeo.rotateX(Math.PI / 2);
  const rocketNozzleGeo = regGeo(new THREE.LatheGeometry([
    new THREE.Vector2(0.12, 0.04), new THREE.Vector2(0.19, -0.15),
    new THREE.Vector2(0.26, -0.15), new THREE.Vector2(0.23, -0.07),
    new THREE.Vector2(0.18, 0.01), new THREE.Vector2(0.21, 0.15),
  ], 12));
  rocketNozzleGeo.rotateX(Math.PI / 2);
  const rocketFlameGeo = regGeo(new THREE.ConeGeometry(0.26, 0.95, 8));
  rocketFlameGeo.rotateX(-Math.PI / 2);

  const rocketRedMat = regMat(
    new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#991b1b', emissiveIntensity: 0.35, roughness: 0.32 })
  );
  const rocketWhiteMat = regMat(
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, metalness: 0.1 })
  );
  const rocketDarkMat = regMat(
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5, metalness: 0.45 })
  );
  const rocketFlameMat = regMat(new THREE.MeshBasicMaterial({ color: '#fde047' }));

  // Seeker Orb (batched fuselage+fins & front canards)
  const seekerHeadGeo = regGeo(new THREE.SphereGeometry(0.32, 10, 8));
  const seekerFuselage = new THREE.CylinderGeometry(0.24, 0.3, 1.05, 10);
  seekerFuselage.rotateX(Math.PI / 2);
  const rearFinH = new THREE.BoxGeometry(0.84, 0.05, 0.26);
  rearFinH.translate(0, 0, -0.4);
  const rearFinV = new THREE.BoxGeometry(0.84, 0.05, 0.26);
  rearFinV.rotateZ(Math.PI / 2);
  rearFinV.translate(0, 0, -0.4);
  const seekerBodyGeo = mergeRegistered(geometries, [seekerFuselage, rearFinH, rearFinV]);
  const canH = new THREE.BoxGeometry(0.84, 0.05, 0.26);
  canH.translate(0, 0, 0.25);
  const canV = new THREE.BoxGeometry(0.84, 0.05, 0.26);
  canV.rotateZ(Math.PI / 2);
  canV.translate(0, 0, 0.25);
  const seekerCanardsGeo = mergeRegistered(geometries, [canH, canV]);
  const seekerRingGeo = regGeo(new THREE.TorusGeometry(0.42, 0.04, 6, 14));

  const seekerPurpleMat = regMat(
    new THREE.MeshStandardMaterial({ color: '#9333ea', emissive: '#7e22ce', emissiveIntensity: 0.5, roughness: 0.28 })
  );
  const seekerSensorMat = regMat(new THREE.MeshBasicMaterial({ color: '#f0abfc' }));
  const seekerRingMat = regMat(
    new THREE.MeshBasicMaterial({ color: '#e879f9', transparent: true, opacity: 0.72 })
  );

  // Bubble Bomb
  const bubbleOuterGeo = regGeo(new THREE.SphereGeometry(0.86, 14, 10));
  const bubbleRimGeo = regGeo(new THREE.TorusGeometry(0.82, 0.035, 6, 18));
  const innerBomb = new THREE.SphereGeometry(0.42, 10, 8);
  const fusePart = new THREE.CylinderGeometry(0.06, 0.08, 0.22, 6);
  fusePart.translate(0, 0.44, 0);
  const bubbleBombGeo = mergeRegistered(geometries, [innerBomb, fusePart]);
  const bubbleSparkGeo = regGeo(new THREE.OctahedronGeometry(0.14, 0));

  const bubbleOuterMat = regMat(
    new THREE.MeshStandardMaterial({
      color: '#f472b6',
      emissive: '#ec4899',
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.42,
      roughness: 0.1,
      depthWrite: false,
    })
  );
  const bubbleRimMat = regMat(
    new THREE.MeshBasicMaterial({ color: '#fbcfe8', transparent: true, opacity: 0.6, depthWrite: false })
  );
  const bubbleBombMat = regMat(
    new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.45, metalness: 0.35 })
  );
  const bubbleSparkMat = regMat(new THREE.MeshBasicMaterial({ color: '#fde047' }));

  // Pop Mine (merged rim + 8 spikes into 1 mesh!)
  const mineDiscGeo = regGeo(new THREE.LatheGeometry([
    new THREE.Vector2(0, -0.14), new THREE.Vector2(0.70, -0.14),
    new THREE.Vector2(0.95, -0.07), new THREE.Vector2(0.95, 0.01),
    new THREE.Vector2(0.77, 0.08), new THREE.Vector2(0.58, 0.11),
    new THREE.Vector2(0.49, 0.21), new THREE.Vector2(0, 0.21),
  ], 12));
  const rimPart = new THREE.TorusGeometry(0.8, 0.06, 6, 14);
  rimPart.rotateX(Math.PI / 2);
  rimPart.translate(0, 0.04, 0);
  const mineParts: THREE.BufferGeometry[] = [rimPart];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const sp = new THREE.ConeGeometry(0.13, 0.38, 5);
    sp.rotateX(Math.PI / 2);
    sp.rotateY(a);
    sp.translate(Math.sin(a) * 0.92, 0.02, Math.cos(a) * 0.92);
    mineParts.push(sp);
  }
  const mineSpikesGeo = mergeRegistered(geometries, mineParts);
  const mineDomeGeo = regGeo(new THREE.SphereGeometry(0.32, 10, 8));

  const mineBaseMat = regMat(
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.5 })
  );
  const mineSpikeMat = regMat(
    new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#7f1d1d', emissiveIntensity: 0.3, roughness: 0.35 })
  );

  // Frost Pulse (merged 5 ice spikes into 1 faceted cluster mesh)
  const mainCrystal = new THREE.ConeGeometry(0.34, 1.35, 6);
  mainCrystal.rotateX(Math.PI / 2);
  const frostParts: THREE.BufferGeometry[] = [mainCrystal];
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const shard = new THREE.ConeGeometry(0.18, 0.72, 5);
    shard.rotateX(Math.PI / 2 + 0.25);
    shard.rotateZ(a);
    shard.translate(Math.cos(a) * 0.22, Math.sin(a) * 0.22, -0.25);
    frostParts.push(shard);
  }
  const frostClusterGeo = mergeRegistered(geometries, frostParts);
  const frostInnerGeo = regGeo(new THREE.OctahedronGeometry(0.36, 0));

  const frostOuterMat = regMat(
    new THREE.MeshStandardMaterial({
      color: '#7dd3fc',
      emissive: '#0284c7',
      emissiveIntensity: 0.55,
      flatShading: true,
      roughness: 0.15,
      transparent: true,
      opacity: 0.88,
    })
  );
  const frostInnerMat = regMat(new THREE.MeshBasicMaterial({ color: '#f0f9ff' }));

  // Meteor Orb
  const meteorRockGeo = regGeo(createRoughMeteorGeometry());
  const meteorCoreGeo = regGeo(new THREE.IcosahedronGeometry(0.74, 0));
  const meteorTailGeo = regGeo(new THREE.ConeGeometry(0.82, 2.3, 10));
  meteorTailGeo.rotateX(-Math.PI / 2);
  const meteorTargetRingGeo = regGeo(new THREE.RingGeometry(1.8, 2.45, 24));
  meteorTargetRingGeo.rotateX(-Math.PI / 2);
  const meteorShadowGeo = regGeo(new THREE.CircleGeometry(1.45, 18));
  meteorShadowGeo.rotateX(-Math.PI / 2);

  const meteorRockMat = regMat(
    new THREE.MeshStandardMaterial({
      color: '#451a03',
      emissive: '#ea580c',
      emissiveIntensity: 0.55,
      flatShading: true,
      roughness: 0.85,
    })
  );
  const meteorCoreMat = regMat(new THREE.MeshBasicMaterial({ color: '#fde047' }));
  const meteorTailMat = regMat(
    new THREE.MeshBasicMaterial({ color: '#fb923c', transparent: true, opacity: 0.72 })
  );
  const meteorTargetMat = regMat(
    new THREE.MeshBasicMaterial({
      color: '#f43f5e',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    })
  );
  const meteorShadowMat = regMat(
    new THREE.MeshBasicMaterial({ color: '#020617', transparent: true, opacity: 0.38, depthWrite: false })
  );

  // Utility / AoE factory helpers
  const shockRingGeo = regGeo(new THREE.TorusGeometry(0.95, 0.09, 6, 20));
  shockRingGeo.rotateX(Math.PI / 2);
  const shockMat = regMat(new THREE.MeshBasicMaterial({ color: '#f59e0b' }));
  const utilityRingGeo = regGeo(new THREE.TorusGeometry(0.75, 0.08, 6, 16));
  const utilityBladeMat = regMat(new THREE.MeshBasicMaterial({ color: '#a3e635' }));

  return {
    geometries,
    materials,
    pulseOuterGeo,
    pulseCoreGeo,
    pulseTracerGeo,
    scatterPelletGeo,
    scatterTracerGeo,
    pulseOuterMat,
    pulseCoreMat,
    pulseTracerMat,
    scatterPelletMat,
    scatterTracerMat,
    rocketNoseGeo,
    rocketBodyGeo,
    rocketNozzleGeo,
    rocketFlameGeo,
    rocketRedMat,
    rocketWhiteMat,
    rocketDarkMat,
    rocketFlameMat,
    seekerHeadGeo,
    seekerBodyGeo,
    seekerCanardsGeo,
    seekerRingGeo,
    seekerPurpleMat,
    seekerSensorMat,
    seekerRingMat,
    bubbleOuterGeo,
    bubbleRimGeo,
    bubbleBombGeo,
    bubbleSparkGeo,
    bubbleOuterMat,
    bubbleRimMat,
    bubbleBombMat,
    bubbleSparkMat,
    mineDiscGeo,
    mineSpikesGeo,
    mineDomeGeo,
    mineBaseMat,
    mineSpikeMat,
    frostClusterGeo,
    frostInnerGeo,
    frostOuterMat,
    frostInnerMat,
    meteorRockGeo,
    meteorCoreGeo,
    meteorTailGeo,
    meteorTargetRingGeo,
    meteorShadowGeo,
    meteorRockMat,
    meteorCoreMat,
    meteorTailMat,
    meteorTargetMat,
    meteorShadowMat,
    shockRingGeo,
    shockMat,
    utilityRingGeo,
    utilityBladeMat,
  };
}

const DEFAULT_ASSETS = createSharedAssetBank();

const _tmpVec = new THREE.Vector3();
const _tmpLook = new THREE.Vector3();
const _tmpDummy = new THREE.Object3D();

function orientToVelocity(obj: THREE.Object3D, state: ProjectileSnapshot): void {
  const spdSq = state.vx * state.vx + state.vy * state.vy + state.vz * state.vz;
  if (spdSq > 0.001) {
    _tmpLook.set(state.x + state.vx, state.y + state.vy, state.z + state.vz);
    obj.lookAt(_tmpLook);
  }
}

export function buildWeaponGroupFromBank(
  weaponId: WeaponId,
  bank: SharedAssetBank,
  ownMaterials: THREE.Material[]
): WeaponVisualGroup {
  const group = new THREE.Group() as WeaponVisualGroup;
  group.weaponId = weaponId;
  let age = 0;

  // References to animated sub-children inside this pooled group
  let flameMesh: THREE.Mesh | null = null;
  let spinChild: THREE.Object3D | null = null;
  let bubbleBody: THREE.Group | null = null;
  let mineBeaconMat: THREE.MeshBasicMaterial | null = null;
  let frostCluster: THREE.Group | null = null;
  let meteorRock: THREE.Mesh | null = null;

  switch (weaponId) {
    case 'pulse_blaster': {
      const outer = new THREE.Mesh(bank.pulseOuterGeo, bank.pulseOuterMat);
      const core = new THREE.Mesh(bank.pulseCoreGeo, bank.pulseCoreMat);
      const tracer = new THREE.Mesh(bank.pulseTracerGeo, bank.pulseTracerMat);
      tracer.position.z = -1.25;
      group.add(outer, core, tracer);
      break;
    }
    case 'scatter_burst': {
      const pellet = new THREE.Mesh(bank.scatterPelletGeo, bank.scatterPelletMat);
      const tracer = new THREE.Mesh(bank.scatterTracerGeo, bank.scatterTracerMat);
      tracer.position.z = -0.8;
      group.add(pellet, tracer);
      break;
    }
    case 'turbo_rocket': {
      const redParts = new THREE.Mesh(bank.rocketNoseGeo, bank.rocketRedMat);
      const body = new THREE.Mesh(bank.rocketBodyGeo, bank.rocketWhiteMat);
      const nozzle = new THREE.Mesh(bank.rocketNozzleGeo, bank.rocketDarkMat);
      nozzle.position.z = -0.58;
      flameMesh = new THREE.Mesh(bank.rocketFlameGeo, bank.rocketFlameMat);
      flameMesh.position.z = -1.1;
      group.add(redParts, body, nozzle, flameMesh);
      break;
    }
    case 'seeker_orb': {
      const sensor = new THREE.Mesh(bank.seekerHeadGeo, bank.seekerSensorMat);
      sensor.position.z = 0.56;
      const body = new THREE.Mesh(bank.seekerBodyGeo, bank.seekerPurpleMat);
      const canards = new THREE.Mesh(bank.seekerCanardsGeo, bank.seekerSensorMat);
      const ring = new THREE.Mesh(bank.seekerRingGeo, bank.seekerRingMat);
      spinChild = ring;
      group.add(sensor, body, canards, ring);
      break;
    }
    case 'bubble_bomb': {
      bubbleBody = new THREE.Group();
      const outer = new THREE.Mesh(bank.bubbleOuterGeo, bank.bubbleOuterMat);
      const rim = new THREE.Mesh(bank.bubbleRimGeo, bank.bubbleRimMat);
      const bomb = new THREE.Mesh(bank.bubbleBombGeo, bank.bubbleBombMat);
      const spark = new THREE.Mesh(bank.bubbleSparkGeo, bank.bubbleSparkMat);
      spark.position.set(0, 0.58, 0);
      spinChild = spark;
      bubbleBody.add(outer, rim, bomb, spark);
      group.add(bubbleBody);
      break;
    }
    case 'pop_mine': {
      const disc = new THREE.Mesh(bank.mineDiscGeo, bank.mineBaseMat);
      const spikes = new THREE.Mesh(bank.mineSpikesGeo, bank.mineSpikeMat);
      mineBeaconMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
      ownMaterials.push(mineBeaconMat);
      const dome = new THREE.Mesh(bank.mineDomeGeo, mineBeaconMat);
      dome.position.y = 0.16;
      group.add(disc, spikes, dome);
      break;
    }
    case 'frost_pulse': {
      frostCluster = new THREE.Group();
      const crystals = new THREE.Mesh(bank.frostClusterGeo, bank.frostOuterMat);
      const core = new THREE.Mesh(bank.frostInnerGeo, bank.frostInnerMat);
      frostCluster.add(crystals, core);
      spinChild = frostCluster;
      group.add(frostCluster);
      break;
    }
    case 'meteor_orb': {
      meteorRock = new THREE.Mesh(bank.meteorRockGeo, bank.meteorRockMat);
      meteorRock.castShadow = true;
      const core = new THREE.Mesh(bank.meteorCoreGeo, bank.meteorCoreMat);
      flameMesh = new THREE.Mesh(bank.meteorTailGeo, bank.meteorTailMat);
      flameMesh.position.z = -1.35;
      spinChild = meteorRock;
      group.add(meteorRock, core, flameMesh);
      break;
    }
    case 'shock_ring':
      group.add(new THREE.Mesh(bank.shockRingGeo, bank.shockMat));
      break;
    case 'spinning_shield': {
      const ring = new THREE.Mesh(bank.utilityRingGeo, bank.utilityBladeMat);
      ring.rotation.x = Math.PI / 2;
      group.add(ring);
      break;
    }
    case 'protective_bubble':
      group.add(new THREE.Mesh(bank.bubbleOuterGeo, bank.bubbleRimMat));
      break;
    case 'turbo_rush':
      group.add(new THREE.Mesh(bank.rocketFlameGeo, bank.pulseOuterMat));
      break;
    case 'repair_kit':
      group.add(new THREE.Mesh(bank.frostInnerGeo, bank.utilityBladeMat));
      break;
    case 'ghost_drive':
      group.add(new THREE.Mesh(bank.seekerRingGeo, bank.seekerRingMat));
      break;
  }

  group.update = (dt: number, state: ProjectileSnapshot, opts: WeaponVisualUpdateOpts = {}) => {
    age += dt;
    const reducedMotion = Boolean(opts.reducedMotion);
    const timeSec = opts.timeSec ?? age;

    if (weaponId === 'pop_mine') {
      const groundY = opts.groundY ?? state.y - 0.14;
      // Settle smoothly from airborne drop onto ground surface
      const targetY = Math.max(groundY + 0.14, state.y);
      group.position.set(state.x, targetY, state.z);
      if (mineBeaconMat) {
        if (!state.armed) {
          mineBeaconMat.color.set('#78350f');
        } else {
          const dist = opts.nearestKartDist ?? 30;
          const freq = dist < 5 ? 28 : dist < 12 ? 15 : 6;
          const flash = reducedMotion ? 1 : Math.sin(timeSec * freq);
          mineBeaconMat.color.set(flash > 0 ? '#ffffff' : '#ef4444');
        }
      }
      return;
    }

    let renderY = state.y;
    if (weaponId === 'bubble_bomb' && !reducedMotion) {
      // Visual bouncing arc between wall/ground rebounds
      renderY += Math.abs(Math.sin(age * 6.5)) * 0.55;
      if (bubbleBody) {
        const wob = 1 + 0.1 * Math.sin(age * 11);
        bubbleBody.scale.set(wob, 2 - wob, wob);
      }
    } else if (weaponId === 'meteor_orb' && !reducedMotion) {
      renderY += 0.35 + Math.sin(age * 5) * 0.18;
    }

    group.position.set(state.x, renderY, state.z);
    orientToVelocity(group, state);

    if (weaponId === 'turbo_rocket' && flameMesh) {
      const boostScale = Math.min(1.45, 0.75 + age * 1.4) * (reducedMotion ? 1 : 0.85 + Math.sin(timeSec * 48) * 0.25);
      flameMesh.scale.set(1, 1, boostScale);
    } else if (weaponId === 'meteor_orb') {
      if (meteorRock && !reducedMotion) {
        meteorRock.rotation.x += dt * 4.2;
        meteorRock.rotation.y += dt * 3.1;
      }
      if (flameMesh && !reducedMotion) {
        flameMesh.scale.setScalar(0.92 + Math.sin(timeSec * 36) * 0.15);
      }
    } else if (spinChild && !reducedMotion) {
      spinChild.rotation.z += dt * (weaponId === 'frost_pulse' ? 11 : 7);
    }

    const ttlRatio = Math.max(0.15, Math.min(1, state.ttl / Math.max(0.1, WEAPONS[weaponId].lifetimeSec)));
    if (weaponId === 'scatter_burst') {
      group.scale.setScalar(0.45 + 0.55 * ttlRatio);
    } else if (weaponId === 'pulse_blaster') {
      group.scale.setScalar(0.7 + 0.3 * ttlRatio);
    }
  };

  group.dispose = () => {
    for (const m of ownMaterials) m.dispose();
    ownMaterials.length = 0;
  };

  return group;
}

export function createWeaponVisual(weaponId: WeaponId): WeaponVisualGroup {
  const ownMaterials: THREE.Material[] = [];
  return buildWeaponGroupFromBank(weaponId, DEFAULT_ASSETS, ownMaterials);
}

interface PooledEntry {
  group: WeaponVisualGroup;
  age: number;
}

export class WeaponVisualPool {
  private readonly scene: THREE.Scene;
  private readonly bank: SharedAssetBank;
  private readonly ownMaterials: THREE.Material[] = [];
  private readonly pools = new Map<WeaponId, WeaponVisualGroup[]>();
  private readonly active = new Map<string, PooledEntry>();
  private readonly meteorMarkers = new Map<string, { ring: THREE.Mesh; shadow: THREE.Mesh }>();
  private readonly meteorMarkerPool: Array<{ ring: THREE.Mesh; shadow: THREE.Mesh }> = [];
  private readonly prevProjIds = new Set<string>();
  private readonly seenIds = new Set<string>();

  // Instanced batches for repeated small bolts & pellets (capacity 128)
  private readonly instCapacity = 128;
  private readonly pulseOuterMesh: THREE.InstancedMesh;
  private readonly pulseCoreMesh: THREE.InstancedMesh;
  private readonly pulseTracerMesh: THREE.InstancedMesh;
  private readonly scatterPelletMesh: THREE.InstancedMesh;
  private readonly scatterTracerMesh: THREE.InstancedMesh;
  private trailAcc = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.bank = createSharedAssetBank();

    this.pulseOuterMesh = new THREE.InstancedMesh(this.bank.pulseOuterGeo, this.bank.pulseOuterMat, this.instCapacity);
    this.pulseCoreMesh = new THREE.InstancedMesh(this.bank.pulseCoreGeo, this.bank.pulseCoreMat, this.instCapacity);
    this.pulseTracerMesh = new THREE.InstancedMesh(this.bank.pulseTracerGeo, this.bank.pulseTracerMat, this.instCapacity);
    this.scatterPelletMesh = new THREE.InstancedMesh(this.bank.scatterPelletGeo, this.bank.scatterPelletMat, this.instCapacity);
    this.scatterTracerMesh = new THREE.InstancedMesh(this.bank.scatterTracerGeo, this.bank.scatterTracerMat, this.instCapacity);

    for (const mesh of [
      this.pulseOuterMesh,
      this.pulseCoreMesh,
      this.pulseTracerMesh,
      this.scatterPelletMesh,
      this.scatterTracerMesh,
    ]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.scene.add(mesh);
    }
  }

  hideAll(): void {
    this.pulseOuterMesh.count = 0;
    this.pulseCoreMesh.count = 0;
    this.pulseTracerMesh.count = 0;
    this.scatterPelletMesh.count = 0;
    this.scatterTracerMesh.count = 0;
    for (const [id, entry] of this.active.entries()) {
      entry.group.visible = false;
      this.releaseGroup(id, entry.group);
    }
    this.active.clear();
    for (const m of this.meteorMarkers.values()) {
      m.ring.visible = false;
      m.shadow.visible = false;
      this.meteorMarkerPool.push(m);
    }
    this.meteorMarkers.clear();
  }

  /** Releases pooled projectile groups & markers when returning to menu cleanly. */
  clearPools(): void {
    this.hideAll();
    this.prevProjIds.clear();
    for (const list of this.pools.values()) {
      for (const g of list) {
        this.scene.remove(g);
      }
      list.length = 0;
    }
    for (const marker of this.meteorMarkerPool) {
      this.scene.remove(marker.ring, marker.shadow);
    }
    this.meteorMarkerPool.length = 0;
  }

  private acquireGroup(weaponId: WeaponId): WeaponVisualGroup {
    const freeList = this.pools.get(weaponId);
    const reused = freeList?.pop();
    if (reused) {
      reused.visible = true;
      return reused;
    }
    const created = buildWeaponGroupFromBank(weaponId, this.bank, this.ownMaterials);
    this.scene.add(created);
    return created;
  }

  private releaseGroup(_id: string, group: WeaponVisualGroup): void {
    group.visible = false;
    let list = this.pools.get(group.weaponId);
    if (!list) {
      list = [];
      this.pools.set(group.weaponId, list);
    }
    list.push(group);
  }

  private acquireMeteorMarker(): { ring: THREE.Mesh; shadow: THREE.Mesh } {
    const free = this.meteorMarkerPool.pop();
    if (free) {
      free.ring.visible = true;
      free.shadow.visible = true;
      return free;
    }
    const ring = new THREE.Mesh(this.bank.meteorTargetRingGeo, this.bank.meteorTargetMat);
    const shadow = new THREE.Mesh(this.bank.meteorShadowGeo, this.bank.meteorShadowMat);
    this.scene.add(ring, shadow);
    return { ring, shadow };
  }

  sync(
    snapshot: MatchSnapshot,
    dt: number,
    timeSec: number,
    settings: GameSettings,
    particles: ParticleSystem
  ): void {
    const map = MAPS[snapshot.mapId];
    this.seenIds.clear();
    const seenIds = this.seenIds;
    const emitTrails = settings.particles !== 'low';
    this.trailAcc += dt;
    const emitTrailNow = emitTrails && this.trailAcc >= (settings.particles === 'medium' ? 0.05 : 0.025);
    if (emitTrailNow) this.trailAcc = 0;

    let pulseCount = 0;
    let scatterCount = 0;

    for (const p of snapshot.projectiles) {
      seenIds.add(p.id);
      const isNew = !this.prevProjIds.has(p.id);

      // Muzzle flash once when a new projectile spawns
      if (isNew && emitTrails) {
        const def = WEAPONS[p.weaponId];
        const count = p.weaponId === 'turbo_rocket' || p.weaponId === 'meteor_orb' ? 6 : 3;
        particles.emitBurst(p.x, p.y, p.z, def.accentColor, count, 7, 0.35);
      }

      if (p.weaponId === 'pulse_blaster') {
        if (pulseCount < this.instCapacity) {
          const ttlRatio = Math.max(0.25, Math.min(1, p.ttl / WEAPONS.pulse_blaster.lifetimeSec));
          _tmpDummy.position.set(p.x, p.y, p.z);
          orientToVelocity(_tmpDummy, p);
          _tmpDummy.scale.set(1, 1, 0.75 + 0.45 * ttlRatio);
          _tmpDummy.updateMatrix();
          this.pulseOuterMesh.setMatrixAt(pulseCount, _tmpDummy.matrix);
          this.pulseCoreMesh.setMatrixAt(pulseCount, _tmpDummy.matrix);

          _tmpVec.set(p.vx, p.vy, p.vz);
          const spd = _tmpVec.length();
          if (spd > 0.01) _tmpVec.divideScalar(spd);
          _tmpDummy.position.set(p.x - _tmpVec.x * 1.1, p.y - _tmpVec.y * 1.1, p.z - _tmpVec.z * 1.1);
          _tmpDummy.scale.set(1, 1, settings.bloom ? 1.1 : 0.6);
          _tmpDummy.updateMatrix();
          this.pulseTracerMesh.setMatrixAt(pulseCount, _tmpDummy.matrix);
          pulseCount += 1;
        }
        continue;
      }

      if (p.weaponId === 'scatter_burst') {
        if (scatterCount < this.instCapacity) {
          const ttlRatio = Math.max(0.15, Math.min(1, p.ttl / WEAPONS.scatter_burst.lifetimeSec));
          _tmpDummy.position.set(p.x, p.y, p.z);
          orientToVelocity(_tmpDummy, p);
          _tmpDummy.scale.setScalar(0.35 + 0.65 * ttlRatio);
          _tmpDummy.updateMatrix();
          this.scatterPelletMesh.setMatrixAt(scatterCount, _tmpDummy.matrix);

          if (emitTrails) {
            _tmpVec.set(p.vx, p.vy, p.vz);
            const spd = _tmpVec.length();
            if (spd > 0.01) _tmpVec.divideScalar(spd);
            _tmpDummy.position.set(p.x - _tmpVec.x * 0.6, p.y, p.z - _tmpVec.z * 0.6);
            _tmpDummy.scale.set(0.7 * ttlRatio, 0.7 * ttlRatio, ttlRatio);
            _tmpDummy.updateMatrix();
            this.scatterTracerMesh.setMatrixAt(scatterCount, _tmpDummy.matrix);
          } else {
            _tmpDummy.scale.setScalar(0);
            _tmpDummy.updateMatrix();
            this.scatterTracerMesh.setMatrixAt(scatterCount, _tmpDummy.matrix);
          }
          scatterCount += 1;
        }
        continue;
      }

      let entry = this.active.get(p.id);
      if (!entry) {
        entry = { group: this.acquireGroup(p.weaponId), age: 0 };
        this.active.set(p.id, entry);
      } else if (entry.group.weaponId !== p.weaponId) {
        this.releaseGroup(p.id, entry.group);
        entry.group = this.acquireGroup(p.weaponId);
        entry.age = 0;
      }
      entry.age += dt;

      let nearestKartDist = 30;
      let groundY = p.y - 0.14;
      if (p.weaponId === 'pop_mine') {
        for (const k of snapshot.karts) {
          if (!k.alive) continue;
          const d = Math.hypot(k.x - p.x, k.z - p.z);
          if (d < nearestKartDist) nearestKartDist = d;
        }
        groundY = sampleGroundHeight(map, p.x, p.y, p.z).height;
      }

      entry.group.update(dt, p, {
        timeSec,
        nearestKartDist,
        groundY,
        bloom: settings.bloom,
        reducedMotion: settings.reducedMotion,
      });

      // Meteor target reticle & ground shadow ahead/beneath orb
      if (p.weaponId === 'meteor_orb') {
        let marker = this.meteorMarkers.get(p.id);
        if (!marker) {
          marker = this.acquireMeteorMarker();
          this.meteorMarkers.set(p.id, marker);
        }
        const underY = sampleGroundHeight(map, p.x, p.y, p.z).height;
        const aheadX = p.x + p.vx * 0.32;
        const aheadZ = p.z + p.vz * 0.32;
        const aheadY = sampleGroundHeight(map, aheadX, p.y, aheadZ).height;
        marker.shadow.position.set(p.x, underY + 0.05, p.z);
        marker.ring.position.set(aheadX, aheadY + 0.08, aheadZ);
        const pulse = settings.reducedMotion ? 1 : 0.88 + 0.18 * Math.sin(timeSec * 14);
        marker.ring.scale.setScalar(pulse);
      }

      // Per-weapon particle trails
      if (emitTrailNow) {
        const yaw = Math.atan2(p.vx, p.vz);
        const sx = Math.sin(yaw);
        const sz = Math.cos(yaw);
        if (p.weaponId === 'turbo_rocket') {
          particles.emit(
            p.x - sx * 1.15,
            p.y,
            p.z - sz * 1.15,
            -sx * 2 + (Math.random() - 0.5) * 1.4,
            0.9,
            -sz * 2 + (Math.random() - 0.5) * 1.4,
            '#e2e8f0',
            0.46,
            0.55,
            -0.8,
            'smoke'
          );
        } else if (p.weaponId === 'seeker_orb') {
          const spiral = entry.age * 16;
          const cx = Math.cos(yaw);
          const cz = -Math.sin(yaw);
          const ox = Math.cos(spiral) * 0.36;
          const oy = Math.sin(spiral) * 0.36;
          particles.emit(
            p.x - sx * 0.7 + cx * ox,
            p.y + oy,
            p.z - sz * 0.7 + cz * ox,
            0,
            0.5,
            0,
            '#e879f9',
            0.34,
            0.45,
            0,
            'smoke'
          );
        } else if (p.weaponId === 'frost_pulse') {
          particles.emit(
            p.x - sx * 0.6 + (Math.random() - 0.5) * 0.4,
            p.y + (Math.random() - 0.5) * 0.3,
            p.z - sz * 0.6 + (Math.random() - 0.5) * 0.4,
            -sx * 1.2,
            0.3,
            -sz * 1.2,
            '#bae6fd',
            0.42,
            0.55,
            0.5,
            'smoke'
          );
        } else if (p.weaponId === 'meteor_orb') {
          particles.emit(
            p.x - sx * 1.2,
            p.y + 0.25,
            p.z - sz * 1.2,
            (Math.random() - 0.5) * 2.5,
            1.4,
            (Math.random() - 0.5) * 2.5,
            '#fb923c',
            0.65,
            0.5,
            -1.5,
            'fire'
          );
        } else if (p.weaponId === 'bubble_bomb' && Math.random() < 0.45) {
          particles.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 1.2, 1.2, (Math.random() - 0.5) * 1.2, '#fbcfe8', 0.24, 0.4, -1.2, 'spark');
        }
      }
    }

    this.pulseOuterMesh.count = pulseCount;
    this.pulseCoreMesh.count = pulseCount;
    this.pulseTracerMesh.count = emitTrails ? pulseCount : 0;
    if (pulseCount > 0) {
      this.pulseOuterMesh.instanceMatrix.needsUpdate = true;
      this.pulseCoreMesh.instanceMatrix.needsUpdate = true;
      if (emitTrails) this.pulseTracerMesh.instanceMatrix.needsUpdate = true;
    }

    this.scatterPelletMesh.count = scatterCount;
    this.scatterTracerMesh.count = emitTrails ? scatterCount : 0;
    if (scatterCount > 0) {
      this.scatterPelletMesh.instanceMatrix.needsUpdate = true;
      if (emitTrails) this.scatterTracerMesh.instanceMatrix.needsUpdate = true;
    }

    // Recycle despawned projectile visuals & meteor ground markers
    for (const [id, entry] of this.active.entries()) {
      if (!seenIds.has(id)) {
        this.releaseGroup(id, entry.group);
        this.active.delete(id);
      }
    }
    for (const [id, marker] of this.meteorMarkers.entries()) {
      if (!seenIds.has(id)) {
        marker.ring.visible = false;
        marker.shadow.visible = false;
        this.meteorMarkerPool.push(marker);
        this.meteorMarkers.delete(id);
      }
    }

    this.prevProjIds.clear();
    for (const id of seenIds) this.prevProjIds.add(id);
  }

  dispose(): void {
    this.hideAll();
    for (const list of this.pools.values()) {
      for (const g of list) this.scene.remove(g);
    }
    this.pools.clear();
    for (const marker of this.meteorMarkerPool) {
      this.scene.remove(marker.ring, marker.shadow);
    }
    this.meteorMarkerPool.length = 0;

    for (const mesh of [
      this.pulseOuterMesh,
      this.pulseCoreMesh,
      this.pulseTracerMesh,
      this.scatterPelletMesh,
      this.scatterTracerMesh,
    ]) {
      this.scene.remove(mesh);
      mesh.dispose();
    }

    for (const mat of this.ownMaterials) mat.dispose();
    this.ownMaterials.length = 0;
    for (const g of this.bank.geometries) g.dispose();
    for (const m of this.bank.materials) m.dispose();
  }
}
