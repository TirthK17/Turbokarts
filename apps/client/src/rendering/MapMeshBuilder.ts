import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MapDefinition, MapProp } from '@tka/shared';
import {
  applyBaseAOVertexColors,
  createEnvironmentMaterial,
  MAP_LIGHTING_THEMES,
  SharedMaterialBank,
} from './MaterialPalette.js';
import { QUALITY_PROFILES, type QualityProfile } from './QualityProfile.js';

function createCircuitTexture(
  map: MapDefinition,
  size: 512 | 1024,
  anisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(size / 1024, size / 1024);
  ctx.fillStyle = map.tileColorA;
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.fillStyle = map.tileColorB;
  ctx.globalAlpha = 0.13;
  for (let y = 0; y < 32; y++) {
    for (let x = y % 2; x < 32; x += 2) ctx.fillRect(x * 32, y * 32, 32, 32);
  }
  // Subtle deterministic micro-grain speckles for surface texture variation (never heavy)
  ctx.globalAlpha = 0.055;
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#0f172a';
    const sx = (i * 197 + (i % 7) * 53) % 1024;
    const sy = (i * 313 + (i % 11) * 37) % 1024;
    const w = 6 + (i % 5) * 4;
    ctx.fillRect(sx, sy, w, w);
  }
  ctx.globalAlpha = 1;

  if (map.roadPaths) {
    const paths = new Path2D();
    for (const points of map.roadPaths) {
      points.forEach(([x, z], i) => {
        const px = (x / (map.halfX * 2) + 0.5) * 1024;
        const pz = (z / (map.halfZ * 2) + 0.5) * 1024;
        if (i === 0) paths.moveTo(px, pz); else paths.lineTo(px, pz);
      });
    }
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = map.wallAccent;
    ctx.lineWidth = 86;
    ctx.stroke(paths);
    ctx.strokeStyle = '#f5f6ef';
    ctx.setLineDash([15, 15]);
    ctx.stroke(paths);
    ctx.setLineDash([]);
    ctx.strokeStyle = map.id === 'alpine_rush' ? '#8fb7cc' : '#675969';
    ctx.lineWidth = 70;
    ctx.stroke(paths);
    ctx.strokeStyle = '#ffffff80';
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 22]);
    ctx.stroke(paths);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = Math.max(1, anisotropy);
    return texture;
  }

  // The perimeter lane links the outside pads. Four feeder lanes line up with
  // the central bridges. These markings do not change surface traction.
  const loop = new Path2D();
  loop.roundRect(93, 93, 838, 838, 125);
  ctx.strokeStyle = map.wallAccent;
  ctx.lineWidth = 79;
  ctx.stroke(loop);
  ctx.strokeStyle = '#e9f1ec';
  ctx.setLineDash([18, 18]);
  ctx.stroke(loop);
  ctx.setLineDash([]);
  ctx.strokeStyle = map.id === 'canyon_chaos' ? '#955636' : '#344659';
  ctx.lineWidth = 67;
  ctx.stroke(loop);
  ctx.lineWidth = 44;
  ctx.beginPath();
  ctx.moveTo(93, 512); ctx.lineTo(931, 512);
  ctx.moveTo(512, 93); ctx.lineTo(512, 931);
  ctx.stroke();
  ctx.strokeStyle = '#d7e8e9';
  ctx.lineWidth = 2;
  ctx.setLineDash([18, 24]);
  ctx.stroke(loop);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = Math.max(1, anisotropy);
  return texture;
}

function createBoostChevronTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0f2d42';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#5df8e4';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  for (let y = 26; y <= 106; y += 40) {
    ctx.beginPath();
    ctx.moveTo(20, y + 18);
    ctx.lineTo(64, y - 14);
    ctx.lineTo(108, y + 18);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createWaterRippleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#d4f4ff';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 4;
  for (let y = 16; y < 128; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(32, y - 10, 64, y + 10, 128, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.32)';
  for (let i = 0; i < 16; i++) {
    const cx = (i * 47 + 13) % 128;
    const cy = (i * 73 + 29) % 128;
    ctx.beginPath();
    ctx.arc(cx, cy, 4 + (i % 3) * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 7);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

function batchStaticGroup(
  container: THREE.Group,
  maxDrawDistance: number
): THREE.Group {
  container.updateMatrixWorld(true);
  const batched = new THREE.Group();
  const buckets = new Map<
    string,
    {
      material: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      geometries: THREE.BufferGeometry[];
    }
  >();

  const toRemove: THREE.Mesh[] = [];
  container.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || obj instanceof THREE.InstancedMesh || Array.isArray(obj.material)) {
      return;
    }
    const geo = obj.geometry;
    if (!geo) return;
    toRemove.push(obj);
    const cloned = geo.index ? geo.toNonIndexed() : geo.clone();
    cloned.applyMatrix4(obj.matrixWorld);
    const attrSig = Object.keys(cloned.attributes).sort().join(',');
    const key = `${obj.material.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}|${attrSig}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: obj.material,
        castShadow: obj.castShadow,
        receiveShadow: obj.receiveShadow,
        geometries: [],
      };
      buckets.set(key, bucket);
    }
    bucket.geometries.push(cloned);
  });

  for (const m of toRemove) {
    m.geometry.dispose();
  }

  for (const b of buckets.values()) {
    const merged = b.geometries.length === 1 ? b.geometries[0]! : mergeGeometries(b.geometries, false);
    if (b.geometries.length > 1) {
      for (const g of b.geometries) g.dispose();
    }
    if (!merged) continue;
    merged.computeBoundingSphere();
    // Skip tiny distant scraps beyond horizon cull sphere cleanly
    const mesh = new THREE.Mesh(merged, b.material);
    mesh.castShadow = b.castShadow;
    mesh.receiveShadow = b.receiveShadow;
    mesh.frustumCulled = maxDrawDistance > 0;
    batched.add(mesh);
  }
  return batched;
}

export function createMysteryBoxTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, '#f59e0b');
  grad.addColorStop(0.5, '#ec4899');
  grad.addColorStop(1, '#8b5cf6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 10;
  ctx.strokeRect(6, 6, 116, 116);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 82px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 64, 68);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function buildPropMesh(prop: MapProp, bank: SharedMaterialBank, profile: QualityProfile): THREE.Group {
  const g = new THREE.Group();
  g.position.set(prop.x, prop.y, prop.z);
  g.rotation.y = prop.yaw;
  g.scale.setScalar(prop.scale);

  if (prop.kind === 'palm') {
    const trunkGeo = applyBaseAOVertexColors(new THREE.CylinderGeometry(0.28, 0.45, 5.2, 8), 0.62, 1.5);
    const trunk = new THREE.Mesh(
      trunkGeo,
      createEnvironmentMaterial(bank, profile, prop.accent ?? '#92400e', { vertexColors: true })
    );
    trunk.position.y = 2.6;
    trunk.rotation.z = 0.08;
    trunk.castShadow = profile.shadowsEnabled;
    g.add(trunk);

    const leafMat = createEnvironmentMaterial(bank, profile, prop.color);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.65, 2.8, 5), leafMat);
      frond.position.set(Math.cos(a) * 1.2, 5.0, Math.sin(a) * 1.2);
      frond.rotation.z = -Math.PI / 2.6;
      frond.rotation.y = -a;
      frond.castShadow = profile.shadowsEnabled;
      g.add(frond);
    }
  } else if (prop.kind === 'pine') {
    const trunkGeo = applyBaseAOVertexColors(new THREE.CylinderGeometry(0.3, 0.45, 2.2, 7), 0.62, 1.1);
    const trunk = new THREE.Mesh(trunkGeo, createEnvironmentMaterial(bank, profile, '#786154', { vertexColors: true }));
    trunk.position.y = 1.1;
    trunk.castShadow = profile.shadowsEnabled;
    g.add(trunk);
    const needles = createEnvironmentMaterial(bank, profile, prop.color);
    const snow = createEnvironmentMaterial(bank, profile, prop.accent ?? '#f5fbff');
    for (let i = 0; i < 3; i++) {
      const radius = 2.3 - i * 0.55;
      const branch = new THREE.Mesh(new THREE.ConeGeometry(radius, 3.0, 8), needles);
      branch.position.y = 2.8 + i * 1.55;
      branch.castShadow = profile.shadowsEnabled && i < 2;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.85, 2.55, 8), snow);
      cap.position.y = branch.position.y + 0.25;
      g.add(branch, cap);
    }
  } else if (prop.kind === 'mountain' || prop.kind === 'volcano') {
    const volcano = prop.kind === 'volcano';
    const rockGeo = applyBaseAOVertexColors(new THREE.CylinderGeometry(volcano ? 3 : 0, 13, 22, 9), 0.58, 5.0);
    const rock = new THREE.Mesh(
      rockGeo,
      createEnvironmentMaterial(bank, profile, prop.color, { flatShading: true, vertexColors: true })
    );
    rock.position.y = 11;
    g.add(rock);
    if (volcano) {
      const lava = new THREE.Mesh(
        new THREE.CircleGeometry(2.9, 16),
        bank.get({ color: prop.accent ?? '#ff8b43', shader: 'basic' })
      );
      lava.rotation.x = -Math.PI / 2;
      lava.position.y = 22.05;
      g.add(lava);
      const smoke = createEnvironmentMaterial(bank, profile, '#b4a0b7');
      for (let i = 0; i < 4; i++) {
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(2.6 + i * 0.7, 1), smoke);
        puff.position.set(i * 0.8, 25 + i * 3.7, i * 0.3);
        g.add(puff);
      }
    } else {
      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(5.7, 9.7, 9),
        createEnvironmentMaterial(bank, profile, prop.accent ?? '#ffffff', { flatShading: true })
      );
      cap.position.y = 17.3;
      g.add(cap);
    }
  } else if (prop.kind === 'bush') {
    const mat = createEnvironmentMaterial(bank, profile, prop.color);
    for (const [bx, by, bz, r] of [
      [0, 0.6, 0, 0.85],
      [-0.5, 0.4, 0.3, 0.6],
      [0.5, 0.45, -0.2, 0.65],
    ] as const) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mat);
      puff.position.set(bx, by, bz);
      g.add(puff);
    }
  } else if (prop.kind === 'arch') {
    const mat = createEnvironmentMaterial(bank, profile, prop.color, { vertexColors: true });
    const trim = createEnvironmentMaterial(bank, profile, prop.accent ?? '#22d3ee', {
      emissive: prop.accent ?? '#22d3ee',
      emissiveIntensity: 0.4,
    });
    const colGeo = applyBaseAOVertexColors(new THREE.BoxGeometry(1.1, 6.5, 1.1), 0.6, 1.6);
    for (const ax of [-6.5, 6.5]) {
      const col = new THREE.Mesh(colGeo, mat);
      col.position.set(ax, 3.25, 0);
      col.castShadow = profile.shadowsEnabled;
      g.add(col);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(14.5, 1.3, 1.4), trim);
    top.position.set(0, 6.6, 0);
    g.add(top);
  } else if (prop.kind === 'neon_building') {
    const bGeo = applyBaseAOVertexColors(new THREE.BoxGeometry(14, 42, 14), 0.56, 6.0);
    const b = new THREE.Mesh(
      bGeo,
      createEnvironmentMaterial(bank, profile, prop.color, { vertexColors: true })
    );
    b.position.y = 21;
    g.add(b);
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(14.3, 1.4, 14.3),
      createEnvironmentMaterial(bank, profile, prop.accent ?? '#22d3ee', {
        emissive: prop.accent ?? '#22d3ee',
        emissiveIntensity: 0.9,
      })
    );
    strip.position.y = 36;
    g.add(strip);
  } else if (prop.kind === 'cactus') {
    const mat = createEnvironmentMaterial(bank, profile, prop.color, { vertexColors: true });
    const stemGeo = applyBaseAOVertexColors(new THREE.CylinderGeometry(0.45, 0.52, 4.2, 8), 0.65, 1.2);
    const stem = new THREE.Mesh(stemGeo, mat);
    stem.position.y = 2.1;
    stem.castShadow = profile.shadowsEnabled;
    g.add(stem);
    const armGeo = applyBaseAOVertexColors(new THREE.CylinderGeometry(0.28, 0.3, 1.8, 8), 0.85, 0.8);
    const arm = new THREE.Mesh(armGeo, mat);
    arm.position.set(0.7, 2.5, 0);
    arm.rotation.z = -Math.PI / 3;
    g.add(arm);
  } else if (prop.kind === 'lollipop') {
    const stick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 5.5, 8),
      createEnvironmentMaterial(bank, profile, '#ffffff')
    );
    stick.position.y = 2.75;
    stick.castShadow = profile.shadowsEnabled;
    g.add(stick);
    const candy = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 1.7, 0.5, 18),
      createEnvironmentMaterial(bank, profile, prop.color)
    );
    candy.rotation.x = Math.PI / 2;
    candy.position.y = 6.2;
    candy.castShadow = profile.shadowsEnabled;
    g.add(candy);
  } else if (prop.kind === 'planet') {
    const p = new THREE.Mesh(
      new THREE.SphereGeometry(1, 20, 14),
      createEnvironmentMaterial(bank, profile, prop.color, { emissive: prop.color, emissiveIntensity: 0.25 })
    );
    g.add(p);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.65, 0.14, 8, 28),
      bank.get({ color: prop.accent ?? '#f472b6', shader: 'basic' })
    );
    ring.rotation.x = Math.PI / 2.6;
    g.add(ring);
  } else if (prop.kind === 'mesa') {
    for (let i = 0; i < 4; i++) {
      const bandGeo = new THREE.CylinderGeometry(9 - i * 1.3, 12 - i * 1.6, 3.5, 8);
      if (i === 0) applyBaseAOVertexColors(bandGeo, 0.6, 1.8);
      const band = new THREE.Mesh(
        bandGeo,
        createEnvironmentMaterial(bank, profile, i % 2 ? '#c5683e' : prop.color, {
          flatShading: true,
          vertexColors: i === 0,
        })
      );
      band.position.y = 1.75 + i * 3.5;
      g.add(band);
    }
  } else if (prop.kind === 'candy_cane') {
    const redMat = createEnvironmentMaterial(bank, profile, prop.color);
    const creamMat = createEnvironmentMaterial(bank, profile, '#ffefd7');
    for (let i = 0; i < 8; i++) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.8, 10), i % 2 ? redMat : creamMat);
      band.position.y = i * 0.8 + 0.4;
      band.castShadow = profile.shadowsEnabled && i >= 2;
      g.add(band);
    }
    const hook = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.5, 8, 18, Math.PI), redMat);
    hook.position.set(1.25, 6.4, 0);
    g.add(hook);
  } else if (prop.kind === 'holo_sign') {
    const trim = bank.get({ color: prop.accent ?? '#ffdf59', shader: 'basic' });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(8, 2, 0.2), createEnvironmentMaterial(bank, profile, '#182842'));
    sign.position.y = 7.8;
    g.add(sign);
    for (let i = -2; i <= 2; i++) {
      const slash = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.4, 0.23), trim);
      slash.rotation.z = -0.45;
      slash.position.set(i * 1.2, 7.8, 0);
      g.add(slash);
    }
  } else {
    const rockGeo = applyBaseAOVertexColors(new THREE.DodecahedronGeometry(1.4, 0), 0.66, 0.9);
    const rock = new THREE.Mesh(
      rockGeo,
      createEnvironmentMaterial(bank, profile, prop.color, { vertexColors: true })
    );
    rock.position.y = 0.8;
    g.add(rock);
  }

  return g;
}

export interface BuiltMapScene {
  group: THREE.Group;
  waterMesh: THREE.Mesh | null;
  waterTextures: THREE.CanvasTexture[];
  cloudsMesh: THREE.Mesh | null;
  animatedUniforms: { uTime: { value: number } };
  boostTextures: THREE.CanvasTexture[];
  dispose: () => void;
}

export function buildMapGroup(
  map: MapDefinition,
  detailOrProfile: 'low' | 'medium' | 'high' | QualityProfile,
  maxSupportedAnisotropy = 4
): BuiltMapScene {
  const profile =
    typeof detailOrProfile === 'string'
      ? QUALITY_PROFILES[detailOrProfile]
      : detailOrProfile;
  const theme = MAP_LIGHTING_THEMES[map.id];
  const group = new THREE.Group();
  const staticContainer = new THREE.Group();
  const bank = new SharedMaterialBank();
  const textures: THREE.Texture[] = [];
  const boostTextures: THREE.CanvasTexture[] = [];
  const waterTextures: THREE.CanvasTexture[] = [];
  const ownedMaterials: THREE.Material[] = [];
  const animatedUniforms = { uTime: { value: 0 } };

  // Sky Dome (procedural 3-stop gradient + horizon fog blend + directional sun disc)
  const skyGeo = new THREE.SphereGeometry(Math.max(320, profile.drawDistance + 40), 22, 14);
  const sunVec = new THREE.Vector3(...theme.sunDirection).normalize();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(theme.skyTop) },
      midColor: { value: new THREE.Color(theme.skyMid) },
      horizonColor: { value: new THREE.Color(theme.skyHorizon) },
      fogBlendColor: { value: new THREE.Color(theme.fogColor) },
      sunColor: { value: new THREE.Color(theme.sunDiscColor) },
      sunDir: { value: sunVec },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 fogBlendColor;
      uniform vec3 sunColor;
      uniform vec3 sunDir;
      varying vec3 vWorldDir;
      void main() {
        float y = clamp(vWorldDir.y, -0.15, 1.0);
        float upperT = clamp((y - 0.16) / 0.72, 0.0, 1.0);
        float horizonT = clamp((y + 0.05) / 0.25, 0.0, 1.0);
        vec3 baseSky = mix(horizonColor, midColor, horizonT);
        baseSky = mix(baseSky, topColor, pow(upperT, 0.78));
        float fogBand = smoothstep(0.18, -0.02, vWorldDir.y);
        vec3 sky = mix(baseSky, fogBlendColor, fogBand * 0.78);
        float sunDot = max(0.0, dot(vWorldDir, sunDir));
        sky += sunColor * (0.18 * pow(sunDot, 14.0) + 0.85 * smoothstep(0.9965, 0.9988, sunDot));
        gl_FragColor = vec4(sky, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  ownedMaterials.push(skyMat);
  group.add(new THREE.Mesh(skyGeo, skyMat));

  // Decorative drifting clouds merged into a single draw call
  let cloudsMesh: THREE.Mesh | null = null;
  if (profile.environmentDetail !== 'low') {
    const cloudMat = bank.get({ color: '#ffffff', shader: 'basic', transparent: true, opacity: 0.84 });
    const puffParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const dist = 120 + (i % 3) * 35;
      const cx = Math.cos(a) * dist;
      const cy = 38 + (i % 4) * 7;
      const cz = Math.sin(a) * dist;
      const big = new THREE.SphereGeometry(5.5, 7, 5).toNonIndexed();
      big.translate(cx, cy, cz);
      puffParts.push(big);
      for (const ox of [-4.5, 4.5]) {
        const small = new THREE.SphereGeometry(4.2, 7, 5).toNonIndexed();
        small.translate(cx + ox * Math.cos(a + Math.PI / 2), cy - 0.8, cz + ox * Math.sin(a + Math.PI / 2));
        puffParts.push(small);
      }
    }
    const mergedClouds = mergeGeometries(puffParts, false);
    for (const p of puffParts) p.dispose();
    if (mergedClouds) {
      cloudsMesh = new THREE.Mesh(mergedClouds, cloudMat);
      group.add(cloudsMesh);
    }
  }

  // Main tiled arena floor (receive only — never casts shadow)
  const tileTex = createCircuitTexture(
    map,
    profile.floorTextureSize,
    Math.min(maxSupportedAnisotropy, profile.anisotropy)
  );
  textures.push(tileTex);
  const floorMat =
    profile.propShaderQuality === 'lambert'
      ? new THREE.MeshLambertMaterial({ map: tileTex })
      : new THREE.MeshToonMaterial({ map: tileTex, gradientMap: bank.gradientMap });
  ownedMaterials.push(floorMat);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(map.halfX * 2, 0.8, map.halfZ * 2), floorMat);
  floor.position.set(0, -0.4, 0);
  floor.receiveShadow = true;
  floor.castShadow = false;
  group.add(floor);

  // Decorative outer water lagoon (flat on Low, scrolling wave pattern + glossy sheen on High)
  let waterMesh: THREE.Mesh | null = null;
  const isWaterHigh = profile.waterQuality === 'high';
  for (const w of map.waterZones) {
    let waterTex: THREE.CanvasTexture | undefined;
    if (isWaterHigh) {
      waterTex = createWaterRippleTexture();
      waterTex.anisotropy = Math.min(maxSupportedAnisotropy, profile.anisotropy);
      waterTextures.push(waterTex);
      textures.push(waterTex);
    }
    const waterMat = isWaterHigh
      ? new THREE.MeshStandardMaterial({
          color: w.color,
          map: waterTex,
          roughness: 0.24,
          metalness: 0.1,
          emissive: map.id === 'ember_island' ? w.color : '#000000',
          emissiveIntensity: map.id === 'ember_island' ? 0.5 : 0,
          transparent: true,
          opacity: 0.88,
        })
      : new THREE.MeshLambertMaterial({
          color: w.color,
          emissive: map.id === 'ember_island' ? w.color : '#000000',
          emissiveIntensity: map.id === 'ember_island' ? 0.45 : 0,
          transparent: true,
          opacity: 0.88,
        });
    ownedMaterials.push(waterMat);
    const wm = new THREE.Mesh(
      new THREE.PlaneGeometry(w.hx * 2, w.hz * 2, isWaterHigh ? 14 : 2, isWaterHigh ? 14 : 2),
      waterMat
    );
    wm.rotation.x = -Math.PI / 2;
    wm.position.set(w.x, w.y, w.z);
    wm.userData.baseY = w.y;
    group.add(wm);
    waterMesh = wm;
  }

  // Perimeter Barrier Walls & Accent Trim (batched into staticContainer)
  const wallMat = createEnvironmentMaterial(bank, profile, map.wallColor, { vertexColors: true });
  const accentMat = createEnvironmentMaterial(bank, profile, map.wallAccent, {
    emissive: map.wallAccent,
    emissiveIntensity: 0.14,
  });
  const wallDefs: [number, number, number, number][] = [
    [0, -map.halfZ - 0.8, map.halfX * 2 + 3.2, 1.6],
    [0, map.halfZ + 0.8, map.halfX * 2 + 3.2, 1.6],
    [-map.halfX - 0.8, 0, 1.6, map.halfZ * 2 + 3.2],
    [map.halfX + 0.8, 0, 1.6, map.halfZ * 2 + 3.2],
  ];
  for (const [wx, wz, ww, wd] of wallDefs) {
    const wallGeo = applyBaseAOVertexColors(new THREE.BoxGeometry(ww, 2.6, wd), 0.58, 1.4);
    const wall = new THREE.Mesh(wallGeo, wallMat);
    wall.position.set(wx, 1.3, wz);
    wall.receiveShadow = true;
    wall.castShadow = false;
    staticContainer.add(wall);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.15, 0.35, wd + 0.15), accentMat);
    trim.position.set(wx, 2.7, wz);
    staticContainer.add(trim);
  }

  // Platforms, Bridges & Inclined Ramps
  for (const s of map.surfaces) {
    const sMat = createEnvironmentMaterial(bank, profile, s.color, { vertexColors: true });
    const tMat = createEnvironmentMaterial(bank, profile, s.trimColor);
    if (s.kind === 'ramp' && s.slopeAxis && s.slopeDir) {
      const rise = s.yEnd - s.yStart;
      const run = s.slopeAxis === 'z' ? s.hz * 2 : s.hx * 2;
      const hyp = Math.hypot(rise, run);
      const angle = Math.atan2(rise, run);
      const w = s.slopeAxis === 'z' ? s.hx * 2 : hyp;
      const d = s.slopeAxis === 'z' ? hyp : s.hz * 2;
      const rampGeo = applyBaseAOVertexColors(new THREE.BoxGeometry(w, 0.45, d), 0.72, 0.4);
      const ramp = new THREE.Mesh(rampGeo, sMat);
      ramp.position.set(s.x, (s.yStart + s.yEnd) * 0.5 - 0.22, s.z);
      if (s.slopeAxis === 'z') {
        ramp.rotation.x = s.slopeDir > 0 ? -angle : angle;
      } else {
        ramp.rotation.z = s.slopeDir > 0 ? angle : -angle;
      }
      ramp.receiveShadow = true;
      ramp.castShadow = false;
      staticContainer.add(ramp);
    } else {
      const deckGeo = applyBaseAOVertexColors(new THREE.BoxGeometry(s.hx * 2, 0.55, s.hz * 2), 0.68, 0.5);
      const deck = new THREE.Mesh(deckGeo, sMat);
      deck.position.set(s.x, s.yStart - 0.275, s.z);
      deck.receiveShadow = true;
      deck.castShadow = s.kind === 'bridge' && profile.shadowsEnabled;
      staticContainer.add(deck);

      // Border strips leave the deck's driving surface visible.
      for (const side of [-1, 1]) {
        const edgeX = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, s.hz * 2), tMat);
        edgeX.position.set(s.x + side * (s.hx - 0.11), s.yStart + 0.015, s.z);
        const edgeZ = new THREE.Mesh(new THREE.BoxGeometry(s.hx * 2, 0.12, 0.22), tMat);
        edgeZ.position.set(s.x, s.yStart + 0.015, s.z + side * (s.hz - 0.11));
        staticContainer.add(edgeX, edgeZ);
      }

      if (s.hasRails && s.railAxis) {
        if (s.railAxis === 'x') {
          for (const side of [-1, 1]) {
            const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.9, s.hz * 2), tMat);
            rail.position.set(s.x + side * (s.hx - 0.2), s.yStart + 0.45, s.z);
            staticContainer.add(rail);
          }
        } else {
          for (const side of [-1, 1]) {
            const rail = new THREE.Mesh(new THREE.BoxGeometry(s.hx * 2, 0.9, 0.4), tMat);
            rail.position.set(s.x, s.yStart + 0.45, s.z + side * (s.hz - 0.2));
            staticContainer.add(rail);
          }
        }
      }
    }
  }

  // Obstacles (batched cleanly by color + base AO)
  for (const o of map.obstacles) {
    const oMat = createEnvironmentMaterial(bank, profile, o.color, { vertexColors: true });
    const capMat = createEnvironmentMaterial(bank, profile, o.accentColor, {
      emissive: o.style === 'crystal' || o.style === 'tower' ? o.accentColor : undefined,
      emissiveIntensity: o.style === 'crystal' ? 0.45 : 0.25,
    });
    const rawGeom =
      o.style === 'rock'
        ? new THREE.DodecahedronGeometry(Math.max(o.hx, o.hz), 0)
        : o.style === 'crystal'
        ? new THREE.OctahedronGeometry(Math.max(o.hx, o.hz), 0)
        : new THREE.BoxGeometry(o.hx * 2, o.hy, o.hz * 2);
    const geom = applyBaseAOVertexColors(rawGeom, 0.62, Math.max(0.8, o.hy * 0.55));

    const mesh = new THREE.Mesh(geom, oMat);
    mesh.position.set(o.x, o.y + o.hy * 0.5, o.z);
    if (o.style === 'rock' || o.style === 'crystal') {
      geom.computeBoundingBox();
      const size = geom.boundingBox!.getSize(new THREE.Vector3());
      mesh.scale.set((o.hx * 2) / size.x, o.hy / size.y, (o.hz * 2) / size.z);
    }
    mesh.castShadow = profile.shadowsEnabled && o.hy >= 2.2;
    mesh.receiveShadow = true;
    staticContainer.add(mesh);

    if (o.style !== 'rock' && o.style !== 'crystal') {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(o.hx * 2 + 0.25, 0.28, o.hz * 2 + 0.25), capMat);
      cap.position.set(o.x, o.y + o.hy + 0.14, o.z);
      staticContainer.add(cap);
    }
  }

  // Boost Pads (bright emissive for real HDR bloom on High/Ultra)
  const boostTex = createBoostChevronTexture();
  boostTextures.push(boostTex);
  textures.push(boostTex);
  const padMat = new THREE.MeshStandardMaterial({
    map: boostTex,
    emissive: '#22d3ee',
    emissiveMap: boostTex,
    emissiveIntensity: profile.postProcessing.bloom ? 1.15 : 0.75,
  });
  ownedMaterials.push(padMat);
  for (const p of map.boostPads) {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(p.hx * 2, 0.12, p.hz * 2), padMat);
    pad.position.set(p.x, p.y, p.z);
    pad.rotation.y = p.yaw;
    staticContainer.add(pad);
  }

  // Vertex-shader waving corner flags / banners (zero CPU animation cost!)
  const poleMat = createEnvironmentMaterial(bank, profile, '#334155');
  const flagGeos: THREE.BufferGeometry[] = [];
  const bannerAnchors: Array<[number, number]> = [
    [-map.halfX + 2, -map.halfZ + 2],
    [map.halfX - 2, -map.halfZ + 2],
    [map.halfX - 2, map.halfZ - 2],
    [-map.halfX + 2, map.halfZ - 2],
  ];
  for (const [bx, bz] of bannerAnchors) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 5.2, 6), poleMat);
    pole.position.set(bx, 4.8, bz);
    staticContainer.add(pole);

    const cloth = new THREE.PlaneGeometry(2.6, 1.35, 6, 2).toNonIndexed();
    cloth.translate(1.3, 6.6, 0);
    cloth.rotateY(Math.atan2(-bx, -bz));
    cloth.translate(bx, 0, bz);
    flagGeos.push(cloth);
  }
  const mergedFlags = mergeGeometries(flagGeos, false);
  for (const fg of flagGeos) fg.dispose();
  if (mergedFlags) {
    const flagMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uTime: animatedUniforms.uTime,
        uColorA: { value: new THREE.Color(map.wallAccent) },
        uColorB: { value: new THREE.Color(theme.rimColor) },
      },
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float wave = sin(uTime * 4.5 + p.x * 1.4 + p.z * 1.4) * uv.x * 0.24;
          p.y += sin(uTime * 3.2 + uv.x * 3.1) * uv.x * 0.08;
          p.x += wave * 0.5;
          p.z += wave;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying vec2 vUv;
        void main() {
          float stripe = step(0.5, fract(vUv.x * 3.0));
          vec3 col = mix(uColorA, uColorB, stripe * 0.55);
          col *= 0.85 + 0.15 * vUv.y;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    ownedMaterials.push(flagMat);
    group.add(new THREE.Mesh(mergedFlags, flagMat));
  }

  // Decorative Props respecting propDensity multiplier & batched cleanly with foliage sway
  const maxProps = Math.min(map.props.length, Math.max(0, Math.ceil(map.props.length * profile.propDensity)));
  for (let i = 0; i < maxProps; i++) {
    const prop = map.props[i]!;
    const propGroup = buildPropMesh(prop, bank, profile);
    // Keep mountain/volcano distant landmarks unshadowed for performance while batching static props
    staticContainer.add(propGroup);
  }

  // Merge all static map chunks per material to keep draw calls well within mobile/desktop budgets
  const batchedStatic = batchStaticGroup(staticContainer, profile.drawDistance);
  group.add(batchedStatic);

  // Add subtle vertex wind sway on foliage meshes in High/Ultra without extra draw calls
  if (profile.tier === 'high' || profile.tier === 'ultra') {
    batchedStatic.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mat = obj.material;
      if (!(mat instanceof THREE.MeshToonMaterial)) return;
      if (mat.color.getHexString() !== map.props.find((p) => p.kind === 'palm' || p.kind === 'pine')?.color.replace('#', '').toLowerCase()) {
        return;
      }
      if (mat.userData.windAttached) return;
      mat.userData.windAttached = true;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uWindTime = animatedUniforms.uTime;
        shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float sway = smoothstep(2.0, 6.5, position.y) * 0.16;
          transformed.x += sin(uWindTime * 1.9 + position.x * 0.18 + position.z * 0.14) * sway;
          transformed.z += cos(uWindTime * 1.6 + position.z * 0.16) * sway * 0.7;`
        );
      };
      mat.needsUpdate = true;
    });
  }

  // Painted approach markers make a ramp's upper lip legible at driving speed.
  const markers = map.surfaces.filter((s) => s.kind === 'ramp');
  const paint = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.025, 1),
    bank.get({ color: map.wallAccent, shader: 'basic' }),
    Math.max(1, markers.length * 4)
  );
  const marker = new THREE.Object3D();
  markers.forEach((ramp, i) => {
    const alongZ = ramp.slopeAxis === 'z';
    const run = (alongZ ? ramp.hz : ramp.hx) * 2;
    const angle = Math.atan2(ramp.yEnd - ramp.yStart, run) * (ramp.slopeDir ?? 1);
    for (let n = 0; n < 4; n++) {
      const fraction = 0.22 + n * 0.19;
      const offset = (fraction - 0.5) * run * (ramp.slopeDir ?? 1);
      marker.position.set(
        ramp.x + (alongZ ? 0 : offset),
        ramp.yStart + (ramp.yEnd - ramp.yStart) * fraction + 0.055,
        ramp.z + (alongZ ? offset : 0)
      );
      marker.rotation.set(alongZ ? -angle : 0, 0, alongZ ? 0 : angle);
      marker.scale.set(alongZ ? ramp.hx * 1.5 : 0.24, 1, alongZ ? 0.24 : ramp.hz * 1.5);
      marker.updateMatrix();
      paint.setMatrixAt(i * 4 + n, marker.matrix);
    }
  });
  paint.count = markers.length * 4;
  paint.geometry.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(0, 2, 0),
    Math.hypot(map.halfX, map.halfZ) + 2
  );
  paint.frustumCulled = true;
  group.add(paint);

  const dispose = () => {
    paint.dispose();
    textures.forEach((t) => t.dispose());
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
    });
    ownedMaterials.forEach((m) => m.dispose());
    bank.dispose();
  };

  return { group, waterMesh, waterTextures, cloudsMesh, animatedUniforms, boostTextures, dispose };
}
