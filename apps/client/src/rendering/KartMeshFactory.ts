import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DRIVER_CATALOG, type KartLoadout, type KartStateSnapshot } from '@tka/shared';
import { createSharedToonGradientMap } from './MaterialPalette.js';
import type { ShaderQualityLevel } from './QualityProfile.js';

let cachedKartGradient: THREE.DataTexture | null = null;
function getKartToonGradient(): THREE.DataTexture {
  if (!cachedKartGradient) {
    cachedKartGradient = createSharedToonGradientMap();
  }
  return cachedKartGradient;
}

function makeKartMaterial(
  color: string,
  shader: ShaderQualityLevel,
  opts: {
    heroPaint?: boolean;
    roughness?: number;
    metalness?: number;
    emissive?: string;
    emissiveIntensity?: number;
  } = {}
): THREE.Material {
  if (shader === 'lambert') {
    return new THREE.MeshLambertMaterial({
      color,
      emissive: opts.emissive ?? '#000000',
      emissiveIntensity: opts.emissiveIntensity ?? 0,
    });
  }
  if (shader === 'toon') {
    return new THREE.MeshToonMaterial({
      color,
      gradientMap: getKartToonGradient(),
      emissive: opts.emissive ?? '#000000',
      emissiveIntensity: opts.emissiveIntensity ?? 0,
    });
  }
  if (shader === 'clearcoat' && opts.heroPaint) {
    return new THREE.MeshPhysicalMaterial({
      color,
      roughness: opts.roughness ?? 0.34,
      metalness: opts.metalness ?? 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.05,
      emissive: opts.emissive ?? '#000000',
      emissiveIntensity: opts.emissiveIntensity ?? 0,
    });
  }
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.45,
    metalness: opts.metalness ?? 0.08,
    envMapIntensity: 0.9,
    emissive: opts.emissive ?? '#000000',
    emissiveIntensity: opts.emissiveIntensity ?? 0,
  });
}

export interface KartVisualRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontWheelPivots: THREE.Group[];
  wheels: THREE.Mesh[];
  exhaustFlames: THREE.Mesh[];
  brakeLights: THREE.Mesh[];
  shieldDome: THREE.Mesh;
  spinShieldGroup: THREE.Group;
  frostAura: THREE.Mesh;
  nameSprite: THREE.Sprite;
  nameCanvas: HTMLCanvasElement | null;
  nameTex: THREE.Texture;
  lastHpText: string;
  lastShieldHp: number;
  lastAlive: boolean;
  shieldPulseTimer: number;
  spinAngle: number;
  bodyMaterials: THREE.Material[];
  shaderQuality: ShaderQualityLevel;
  loadoutKey: string;
}

function drawNameplate(
  canvas: HTMLCanvasElement,
  name: string,
  hp: number,
  maxHp: number,
  shieldHp: number,
  isLocal: boolean,
  spawnProtected: boolean
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Pill background
  ctx.fillStyle = 'rgba(7, 13, 29, 0.82)';
  ctx.beginPath();
  ctx.roundRect(8, 6, w - 16, h - 12, 12);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = spawnProtected ? '#facc15' : isLocal ? '#22d3ee' : 'rgba(148,163,184,0.4)';
  ctx.stroke();

  // Player Name
  ctx.font = 'bold 22px Inter, Segoe UI, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = isLocal ? '#67e8f9' : '#f8fafc';
  ctx.fillText(name.slice(0, 18), w / 2, 34);

  // Health bar track
  const barX = 24;
  const barY = 44;
  const barW = w - 48;
  const barH = 12;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(barX, barY, barW, barH);

  const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
  ctx.fillStyle = ratio > 0.5 ? '#22c55e' : ratio > 0.25 ? '#f59e0b' : '#ef4444';
  ctx.fillRect(barX, barY, barW * ratio, barH);

  if (shieldHp > 0) {
    const sRatio = Math.min(1, shieldHp / 60);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(barX, barY - 4, barW * sRatio, 4);
  }
}

export function buildKartVisualRig(
  loadout: KartLoadout,
  name: string,
  isLocal: boolean,
  shaderQuality: ShaderQualityLevel = 'pbr'
): KartVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const bodyMaterials: THREE.Material[] = [];
  const mainMat = makeKartMaterial(loadout.bodyColor, shaderQuality, {
    heroPaint: true,
    roughness: 0.36,
    metalness: 0.06,
  });
  const accentMat = makeKartMaterial(loadout.accentColor, shaderQuality, {
    heroPaint: true,
    roughness: 0.3,
    metalness: 0.08,
  });
  const darkMat = makeKartMaterial('#0f172a', shaderQuality === 'clearcoat' ? 'pbr' : shaderQuality, {
    roughness: 0.65,
    metalness: 0.18,
  });
  bodyMaterials.push(mainMat, accentMat);

  const isMonster = loadout.chassis === 'mini_monster';
  const isBuggy = loadout.chassis === 'desert_buggy';
  const isCyber = loadout.chassis === 'cyber_kart' || loadout.chassis === 'shadow_racer';
  const isRocket = loadout.chassis === 'galaxy_rocket' || loadout.chassis === 'ocean_cruiser';

  // Lower skid chassis plate
  const frameGeo = new THREE.BoxGeometry(isMonster ? 2.0 : 1.75, 0.28, 2.75);
  const frameMesh = new THREE.Mesh(frameGeo, darkMat);
  frameMesh.position.set(0, 0.44, 0);
  frameMesh.castShadow = true;
  bodyGroup.add(frameMesh);

  // Main body hull customized by chassis family (1-seg bevel keeps kart <= 1,500 tris)
  const hullGeo = isCyber
    ? new THREE.BoxGeometry(1.55, 0.42, 2.35)
    : isBuggy
    ? new RoundedBoxGeometry(1.38, 0.34, 2.2, 1, 0.12)
    : new RoundedBoxGeometry(1.58, 0.44, 2.3, 1, 0.14);
  const hullMesh = new THREE.Mesh(hullGeo, mainMat);
  hullMesh.position.set(0, 0.68, -0.05);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  bodyGroup.add(hullMesh);

  // Sloped front nose cone + front aero splitter
  const noseGeo = isRocket
    ? new THREE.ConeGeometry(0.68, 1.1, 10)
    : new THREE.BoxGeometry(1.26, 0.3, 0.92);
  const noseMesh = new THREE.Mesh(noseGeo, mainMat);
  if (isRocket) {
    noseMesh.rotation.x = Math.PI / 2;
    noseMesh.position.set(0, 0.68, 1.35);
  } else {
    noseMesh.rotation.x = 0.24;
    noseMesh.position.set(0, 0.72, 0.92);
  }
  noseMesh.castShadow = true;
  bodyGroup.add(noseMesh);

  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.08, 0.28), accentMat);
  splitter.position.set(0, 0.34, 1.44);
  bodyGroup.add(splitter);

  // Decal / racing stripe
  const livery = new THREE.Group();
  livery.position.set(0, 0.915, 0.12);
  bodyGroup.add(livery);
  if (loadout.decal === 'checker') {
    for (let i = 0; i < 6; i++) {
      const tile = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.24), accentMat);
      tile.position.set(((i % 2) - 0.5) * 0.52 + (Math.floor(i / 2) % 2) * 0.24 - 0.12, 0, Math.floor(i / 2) * 0.28 - 0.15);
      livery.add(tile);
    }
  } else {
    for (const side of [-1, 1]) {
      const mark = new THREE.Mesh(loadout.decal === 'flames'
        ? new THREE.ConeGeometry(0.14, 0.85, 3) : new THREE.BoxGeometry(0.12, 0.035, 0.94), accentMat);
      mark.position.set(side * 0.28, 0, 0.34);
      if (loadout.decal === 'flames') { mark.rotation.x = -Math.PI / 2; mark.scale.z = 0.14; }
      if (loadout.decal === 'bolts') mark.rotation.y = side * 0.32;
      livery.add(mark);
    }
  }
  if (loadout.chassis === 'nitro_beast' || loadout.chassis === 'desert_buggy') {
    for (const side of [-1, 1]) {
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.27, 0.5), darkMat);
      intake.position.set(side * 0.45, 1.02, 0.49);
      bodyGroup.add(intake);
    }
  }

  // Side pods
  for (const sx of [-0.82, 0.82]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 1.35), accentMat);
    pod.position.set(sx, 0.64, 0.05);
    pod.castShadow = true;
    bodyGroup.add(pod);
  }

  // Front & rear bumpers
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 0.24), darkMat);
  frontBumper.position.set(0, 0.48, 1.38);
  bodyGroup.add(frontBumper);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.24, 0.24), darkMat);
  rearBumper.position.set(0, 0.49, -1.38);
  bodyGroup.add(rearBumper);

  // Low-poly baseline rear spoiler lip so every kart keeps a sharp racing silhouette
  if (loadout.accessory !== 'turbo_wing') {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.12, 0.26), accentMat);
    lip.position.set(0, 0.97, -1.2);
    lip.rotation.x = 0.25;
    lip.castShadow = true;
    bodyGroup.add(lip);
  }

  // Headlights & Brake lights
  const headMat = new THREE.MeshStandardMaterial({
    color: '#e0f2fe',
    emissive: '#38bdf8',
    emissiveIntensity: 0.9,
  });
  const brakeLights: THREE.Mesh[] = [];
  for (const lx of [-0.62, 0.62]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.08), headMat);
    hl.position.set(lx, 0.66, 1.44);
    bodyGroup.add(hl);

    const blMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#dc2626',
      emissiveIntensity: 0.7,
    });
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.08), blMat);
    bl.position.set(lx, 0.68, -1.44);
    bodyGroup.add(bl);
    brakeLights.push(bl);
  }

  // Rear Wing / Accessory
  if (loadout.accessory === 'antenna_star') {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 1.2, 6), darkMat);
    mast.position.set(-0.62, 1.45, -1.05);
    bodyGroup.add(mast);
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.2), accentMat);
    star.position.set(-0.62, 2.12, -1.05);
    bodyGroup.add(star);
  } else if (loadout.accessory === 'halo_ring') {
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.045, 5, 14), accentMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, 2.35, -0.15);
    bodyGroup.add(halo);
  } else if (loadout.accessory === 'turbo_wing') {
    for (const px of [-0.58, 0.58]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.45, 0.14), darkMat);
      strut.position.set(px, 1.04, -1.12);
      bodyGroup.add(strut);
    }
    const wing = new THREE.Mesh(
      new THREE.BoxGeometry(1.85, 0.1, 0.42),
      accentMat
    );
    wing.position.set(0, 1.28, -1.12);
    wing.castShadow = true;
    bodyGroup.add(wing);
  }

  // Exhaust pipes & flame cones
  const exhaustColor =
    loadout.exhaust === 'solar_fire'
      ? '#fb923c'
      : loadout.exhaust === 'emerald_spark'
      ? '#4ade80'
      : loadout.exhaust === 'violet_nebula'
      ? '#c084fc'
      : '#22d3ee';
  const rimColor =
    loadout.wheels === 'gold_alloy'
      ? '#facc15'
      : loadout.wheels === 'neon_disc'
      ? '#22d3ee'
      : '#cbd5e1';
  const rimMat = makeKartMaterial(rimColor, shaderQuality === 'clearcoat' ? 'pbr' : shaderQuality, {
    metalness: 0.65,
    roughness: 0.25,
    emissive: loadout.wheels === 'neon_disc' ? '#0891b2' : '#000000',
    emissiveIntensity: loadout.wheels === 'neon_disc' ? 0.6 : 0,
  });

  const exhaustFlames: THREE.Mesh[] = [];
  for (const ex of [-0.46, 0.46]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.45, 8), darkMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.62, -1.42);
    bodyGroup.add(pipe);

    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.115, 0.12, 8), rimMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(ex, 0.62, -1.62);
    bodyGroup.add(tip);

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.72, 8),
      new THREE.MeshBasicMaterial({ color: exhaustColor, transparent: true, opacity: 0.9 })
    );
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(ex, 0.62, -1.86);
    flame.visible = false;
    bodyGroup.add(flame);
    exhaustFlames.push(flame);
  }

  // Seat & Driver character
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.48, 0.72), darkMat);
  seat.position.set(0, 0.95, -0.25);
  bodyGroup.add(seat);

  const driverDef = DRIVER_CATALOG.find((d) => d.id === loadout.driver) ?? DRIVER_CATALOG[0]!;
  const driverMat = makeKartMaterial(driverDef.primaryColor, shaderQuality === 'clearcoat' ? 'pbr' : shaderQuality, {
    roughness: 0.45,
  });
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.52, 8), driverMat);
  torso.position.set(0, 1.28, -0.15);
  torso.castShadow = true;
  bodyGroup.add(torso);

  const head = new THREE.Mesh(
    loadout.driver === 'astro_bot' ? new THREE.BoxGeometry(0.5, 0.46, 0.46) : new THREE.SphereGeometry(0.31, 10, 8),
    driverMat
  );
  head.position.set(0, 1.72, -0.12);
  head.castShadow = true;
  bodyGroup.add(head);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.18, 0.16),
    new THREE.MeshStandardMaterial({ color: '#20354e', roughness: 0.24, metalness: 0.15 })
  );
  visor.position.set(0, 1.73, 0.1);
  bodyGroup.add(visor);

  const visorGlow = new THREE.MeshBasicMaterial({ color: '#f2ffff' });
  for (const side of [-1, 1]) {
    const glove = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), darkMat);
    glove.position.set(side * 0.17, 1.22, 0.36);
    bodyGroup.add(glove);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.085, 0.34, 6), driverMat);
    arm.rotation.x = -1.0;
    arm.position.set(side * 0.21, 1.29, 0.14);
    bodyGroup.add(arm);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.02), visorGlow);
    eye.position.set(side * 0.09, 1.75, 0.19);
    bodyGroup.add(eye);
  }
  // Ears / Horns / Crown per driver or helmet choice
  if (loadout.helmet === 'crown') {
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.16, 0.18, 6),
      new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#ca8a04', emissiveIntensity: 0.4 })
    );
    crown.position.set(0, 2.02, -0.12);
    bodyGroup.add(crown);
  } else if (loadout.driver === 'turbo_fox' || loadout.helmet === 'bunny_ears' || loadout.helmet === 'horns') {
    for (const ex of [-0.14, 0.14]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.26, 6), accentMat);
      ear.position.set(ex, 2.02, -0.12);
      ear.rotation.z = ex < 0 ? 0.2 : -0.2;
      bodyGroup.add(ear);
    }
  }

  // Steering wheel
  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 5, 10), darkMat);
  steeringWheel.position.set(0, 1.2, 0.42);
  steeringWheel.rotation.x = -0.5;
  bodyGroup.add(steeringWheel);

  // 4 Wheels
  const wheelRadius = isMonster ? 0.56 : 0.44;
  const wheelWidth = isMonster || loadout.wheels === 'offroad' ? 0.46 : 0.34;
  const tireMat = makeKartMaterial('#111827', shaderQuality === 'clearcoat' ? 'pbr' : shaderQuality, {
    roughness: 0.8,
  });

  const frontWheelPivots: THREE.Group[] = [];
  const wheels: THREE.Mesh[] = [];
  const wheelPositions: [number, number, boolean][] = [
    [-0.98, 0.94, true],
    [0.98, 0.94, true],
    [-1.02, -0.92, false],
    [1.02, -0.92, false],
  ];

  for (const [wx, wz, isFront] of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wheelRadius, wz);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 10), tireMat);
    tire.geometry.rotateZ(Math.PI / 2);
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * 0.55, wheelRadius * 0.55, wheelWidth + 0.03, 8), rimMat);
    rim.geometry.rotateZ(Math.PI / 2);
    for (let i = 0; i < 2; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(wheelWidth + 0.055, 0.06, wheelRadius * 0.94), accentMat);
      spoke.rotation.x = i * Math.PI / 2;
      rim.add(spoke);
    }
    tire.add(rim);
    pivot.add(tire);
    root.add(pivot);
    wheels.push(tire);
    if (isFront) frontWheelPivots.push(pivot);
  }

  // Protective Bubble Dome (translucent emerald sphere with subtle equator ring)
  const shieldDome = new THREE.Mesh(
    new THREE.SphereGeometry(2.05, 14, 10),
    new THREE.MeshBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.FrontSide,
    })
  );
  const shieldRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.02, 0.045, 5, 16),
    new THREE.MeshBasicMaterial({ color: '#a7f3d0', transparent: true, opacity: 0.45, depthWrite: false })
  );
  shieldRing.rotation.x = Math.PI / 2;
  shieldDome.add(shieldRing);
  shieldDome.position.set(0, 1.0, 0);
  shieldDome.visible = false;
  root.add(shieldDome);

  // Spinning Energy Shield (3 orbiting razor energy saw-blades)
  const spinShieldGroup = new THREE.Group();
  spinShieldGroup.position.set(0, 0.85, 0);
  const bladeDiscMat = new THREE.MeshStandardMaterial({
    color: '#a3e635',
    emissive: '#65a30d',
    emissiveIntensity: 0.85,
    roughness: 0.25,
    metalness: 0.4,
  });
  const bladeCoreMat = new THREE.MeshBasicMaterial({ color: '#f7fee7' });
  const discGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.08, 12);
  const finGeo = new THREE.ConeGeometry(0.16, 0.42, 4);
  const hubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.12, 8);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    const saw = new THREE.Group();
    saw.position.set(Math.cos(a) * 2.35, 0, Math.sin(a) * 2.35);
    saw.add(new THREE.Mesh(discGeo, bladeDiscMat));
    saw.add(new THREE.Mesh(hubGeo, bladeCoreMat));
    for (let t = 0; t < 4; t++) {
      const ta = (t * Math.PI) / 2;
      const tooth = new THREE.Mesh(finGeo, bladeDiscMat);
      tooth.position.set(Math.cos(ta) * 0.52, 0, Math.sin(ta) * 0.52);
      tooth.rotation.z = -Math.PI / 2;
      tooth.rotation.y = -ta;
      saw.add(tooth);
    }
    spinShieldGroup.add(saw);
  }
  spinShieldGroup.visible = false;
  root.add(spinShieldGroup);

  // Faceted Cryo Ice Shell (Frost Pulse impact effect)
  const frostAura = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.78, 0),
    new THREE.MeshStandardMaterial({
      color: '#7dd3fc',
      emissive: '#0284c7',
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.34,
      flatShading: true,
      roughness: 0.15,
      metalness: 0.1,
      depthWrite: false,
    })
  );
  const iceSpikeGeo = new THREE.ConeGeometry(0.28, 0.85, 4);
  const iceSpikeMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.72, depthWrite: false });
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const sp = new THREE.Mesh(iceSpikeGeo, iceSpikeMat);
    sp.position.set(Math.cos(a) * 1.45, 0.25 + (i % 2) * 0.35, Math.sin(a) * 1.45);
    sp.rotation.z = Math.cos(a) * -0.7;
    sp.rotation.x = Math.sin(a) * 0.7;
    frostAura.add(sp);
  }
  frostAura.position.set(0, 0.9, 0);
  frostAura.visible = false;
  root.add(frostAura);

  // Bake rigid, same-material body pieces once. Wheels, lights and emitters
  // retain their independent transforms and materials.
  bodyGroup.updateMatrixWorld(true);
  const batches = new Map<THREE.Material, THREE.Mesh[]>();
  const animated = new Set([...brakeLights, ...exhaustFlames]);
  bodyGroup.traverse(node => {
    if (!(node instanceof THREE.Mesh) || animated.has(node) || Array.isArray(node.material)) return;
    const batch = batches.get(node.material) ?? [];
    batch.push(node);
    batches.set(node.material, batch);
  });
  for (const [material, meshes] of batches) {
    if (meshes.length < 2) continue;
    const pieces = meshes.map(mesh => {
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      return geometry.applyMatrix4(mesh.matrixWorld);
    });
    const merged = mergeGeometries(pieces);
    pieces.forEach(piece => piece.dispose());
    if (!merged) continue;
    const baked = new THREE.Mesh(merged, material);
    baked.castShadow = baked.receiveShadow = true;
    for (const mesh of meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    bodyGroup.add(baked);
  }

  // Overhead Nameplate + Health Bar
  const nameCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  let nameTex: THREE.Texture;
  if (nameCanvas) {
    nameCanvas.width = 256;
    nameCanvas.height = 72;
    drawNameplate(nameCanvas, name, 100, 100, 0, isLocal, false);
    nameTex = new THREE.CanvasTexture(nameCanvas);
  } else {
    nameTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
    nameTex.needsUpdate = true;
  }
  const spriteMat = new THREE.SpriteMaterial({ map: nameTex, transparent: true, depthTest: false });
  const nameSprite = new THREE.Sprite(spriteMat);
  nameSprite.position.set(0, 2.95, 0);
  nameSprite.scale.set(3.4, 0.95, 1);
  root.add(nameSprite);

  return {
    root,
    bodyGroup,
    frontWheelPivots,
    wheels,
    exhaustFlames,
    brakeLights,
    shieldDome,
    spinShieldGroup,
    frostAura,
    nameSprite,
    nameCanvas,
    nameTex,
    lastHpText: '',
    lastShieldHp: 0,
    lastAlive: true,
    shieldPulseTimer: 0,
    spinAngle: 0,
    bodyMaterials,
    shaderQuality,
    loadoutKey: JSON.stringify(loadout),
  };
}

export function updateKartVisualRig(
  rig: KartVisualRig,
  snap: KartStateSnapshot,
  isLocal: boolean,
  timeSec: number,
  braking: boolean,
  reducedMotion = false,
  dt = 1 / 60
): void {
  rig.root.visible = snap.alive;
  if (!snap.alive) return;

  rig.root.position.set(snap.x, snap.y, snap.z);
  rig.root.rotation.set(0, snap.yaw, 0);
  const lean = reducedMotion ? 0 : snap.steerAngle * Math.min(1, snap.speed / 18) * 0.12;
  const suspBob =
    snap.grounded && !reducedMotion
      ? Math.sin(timeSec * 14 + snap.x * 0.4 + snap.z * 0.3) * Math.min(0.032, snap.speed * 0.0014)
      : 0;
  rig.bodyGroup.position.y = suspBob;
  rig.bodyGroup.rotation.set(snap.pitch + (braking && !reducedMotion ? 0.045 : 0), 0, snap.roll - lean);

  for (const pivot of rig.frontWheelPivots) {
    pivot.rotation.y = snap.steerAngle * 0.45;
  }
  for (const wheel of rig.wheels) {
    wheel.rotation.x = snap.wheelSpin;
  }

  for (const flame of rig.exhaustFlames) {
    flame.visible = snap.boosting || snap.turboRushTimer > 0;
    if (flame.visible) {
      const s = 0.85 + 0.35 * Math.sin(timeSec * 45);
      flame.scale.set(1, s, 1);
    }
  }

  for (const bl of rig.brakeLights) {
    const m = bl.material as THREE.MeshStandardMaterial;
    if ('emissiveIntensity' in m) m.emissiveIntensity = braking ? 2.0 : 0.45;
  }

  if (snap.shieldHp < rig.lastShieldHp && snap.shieldHp > 0) {
    rig.shieldPulseTimer = 0.24;
  }
  rig.lastShieldHp = snap.shieldHp;
  rig.lastAlive = snap.alive;
  rig.shieldPulseTimer = Math.max(0, rig.shieldPulseTimer - dt);

  rig.shieldDome.visible = snap.shieldHp > 0 || snap.spawnProtection > 0;
  if (rig.shieldDome.visible) {
    rig.shieldDome.rotation.y = timeSec * 2.2;
    const pulse = rig.shieldPulseTimer > 0 && !reducedMotion ? 1 + (rig.shieldPulseTimer / 0.24) * 0.14 : 1;
    rig.shieldDome.scale.setScalar(pulse);
    const mat = rig.shieldDome.material as THREE.MeshBasicMaterial;
    mat.color.set(snap.spawnProtection > 0 ? '#facc15' : '#34d399');
    mat.opacity = rig.shieldPulseTimer > 0 ? 0.36 : 0.16;
  }

  rig.spinShieldGroup.visible = snap.spinShieldTimer > 0;
  if (rig.spinShieldGroup.visible) {
    // Orbit speeds up faster as spinShieldTimer counts down toward 0
    const urgency = 1 + Math.max(0, (6 - Math.min(6, snap.spinShieldTimer)) / 6) * 1.4;
    rig.spinAngle += dt * 7.5 * urgency;
    rig.spinShieldGroup.rotation.y = rig.spinAngle;
    for (let i = 0; i < rig.spinShieldGroup.children.length; i++) {
      rig.spinShieldGroup.children[i]!.rotation.y = -rig.spinAngle * 2.4;
    }
  }

  rig.frostAura.visible = snap.frostTimer > 0;
  if (rig.frostAura.visible && !reducedMotion) {
    rig.frostAura.rotation.y = timeSec * 0.9;
  }

  const isGhost = snap.ghostTimer > 0;
  for (const mat of rig.bodyMaterials) {
    mat.transparent = isGhost;
    mat.opacity = isGhost ? 0.38 : 1;
  }

  // Hide overhead nameplate for local player in hood camera; show for opponents
  const hpKey = `${snap.name}|${snap.hp}|${snap.shieldHp}|${snap.spawnProtection > 0 ? 1 : 0}`;
  if (hpKey !== rig.lastHpText && rig.nameCanvas) {
    rig.lastHpText = hpKey;
    drawNameplate(
      rig.nameCanvas,
      snap.name,
      snap.hp,
      snap.maxHp,
      snap.shieldHp,
      isLocal,
      snap.spawnProtection > 0
    );
    rig.nameTex.needsUpdate = true;
  }
}

export function countRigTriangles(rig: KartVisualRig, includeAuras = false): number {
  let total = 0;
  rig.root.traverse((obj) => {
    if (!includeAuras) {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (cur === rig.shieldDome || cur === rig.spinShieldGroup || cur === rig.frostAura) return;
        cur = cur.parent;
      }
    }
    if (obj instanceof THREE.Mesh && obj.geometry) {
      const geo = obj.geometry;
      total += geo.index ? geo.index.count / 3 : (geo.attributes.position?.count ?? 0) / 3;
    }
  });
  return Math.round(total);
}

export function disposeKartVisualRig(rig: KartVisualRig): void {
  rig.nameTex.dispose();
  rig.root.traverse((obj) => {
    if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
    const mat = (obj as THREE.Mesh).material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else if (mat) mat.dispose();
  });
}
