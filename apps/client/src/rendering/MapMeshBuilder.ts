import * as THREE from 'three';
import type { MapDefinition, MapProp } from '@tka/shared';

function createCircuitTexture(map: MapDefinition, lowDetail: boolean): THREE.CanvasTexture {
  const size = lowDetail ? 512 : 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(size / 1024, size / 1024);
  ctx.fillStyle = map.tileColorA;
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.fillStyle = map.tileColorB;
  ctx.globalAlpha = 0.12;
  for (let y = 0; y < 32; y++) {
    for (let x = y % 2; x < 32; x += 2) ctx.fillRect(x * 32, y * 32, 32, 32);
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
    texture.anisotropy = lowDetail ? 1 : 4;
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
  texture.anisotropy = lowDetail ? 1 : 4;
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

function buildPropMesh(prop: MapProp): THREE.Group {
  const g = new THREE.Group();
  g.position.set(prop.x, prop.y, prop.z);
  g.rotation.y = prop.yaw;
  g.scale.setScalar(prop.scale);

  if (prop.kind === 'palm') {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.45, 5.2, 8),
      new THREE.MeshStandardMaterial({ color: prop.accent ?? '#92400e', roughness: 0.85 })
    );
    trunk.position.y = 2.6;
    trunk.rotation.z = 0.08;
    trunk.castShadow = true;
    g.add(trunk);

    const leafMat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.65 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.65, 2.8, 5), leafMat);
      frond.position.set(Math.cos(a) * 1.2, 5.0, Math.sin(a) * 1.2);
      frond.rotation.z = -Math.PI / 2.6;
      frond.rotation.y = -a;
      frond.castShadow = true;
      g.add(frond);
    }
  } else if (prop.kind === 'pine') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 2.2, 7),
      new THREE.MeshStandardMaterial({ color: '#786154', roughness: 1 }));
    trunk.position.y = 1.1;
    g.add(trunk);
    const needles = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.9 });
    const snow = new THREE.MeshStandardMaterial({ color: prop.accent ?? '#f5fbff', roughness: 0.85 });
    for (let i = 0; i < 3; i++) {
      const radius = 2.3 - i * 0.55;
      const branch = new THREE.Mesh(new THREE.ConeGeometry(radius, 3.0, 8), needles);
      branch.position.y = 2.8 + i * 1.55;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.85, 2.55, 8), snow);
      cap.position.y = branch.position.y + 0.25;
      g.add(branch, cap);
    }
  } else if (prop.kind === 'mountain' || prop.kind === 'volcano') {
    const volcano = prop.kind === 'volcano';
    const rock = new THREE.Mesh(new THREE.CylinderGeometry(volcano ? 3 : 0, 13, 22, 9),
      new THREE.MeshStandardMaterial({ color: prop.color, roughness: 1, flatShading: true }));
    rock.position.y = 11;
    g.add(rock);
    if (volcano) {
      const lava = new THREE.Mesh(new THREE.CircleGeometry(2.9, 20),
        new THREE.MeshBasicMaterial({ color: prop.accent ?? '#ff8b43' }));
      lava.rotation.x = -Math.PI / 2;
      lava.position.y = 22.05;
      g.add(lava);
      const smoke = new THREE.MeshStandardMaterial({ color: '#b4a0b7', roughness: 1 });
      for (let i = 0; i < 4; i++) {
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(2.6 + i * 0.7, 1), smoke);
        puff.position.set(i * 0.8, 25 + i * 3.7, i * 0.3);
        g.add(puff);
      }
    } else {
      const cap = new THREE.Mesh(new THREE.ConeGeometry(5.7, 9.7, 9),
        new THREE.MeshStandardMaterial({ color: prop.accent ?? '#ffffff', roughness: 1, flatShading: true }));
      cap.position.y = 17.3;
      g.add(cap);
    }
  } else if (prop.kind === 'bush') {
    const mat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.75 });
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
    const mat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.4 });
    const trim = new THREE.MeshStandardMaterial({
      color: prop.accent ?? '#22d3ee',
      emissive: prop.accent ?? '#22d3ee',
      emissiveIntensity: 0.4,
    });
    for (const ax of [-6.5, 6.5]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.1, 6.5, 1.1), mat);
      col.position.set(ax, 3.25, 0);
      col.castShadow = true;
      g.add(col);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(14.5, 1.3, 1.4), trim);
    top.position.set(0, 6.6, 0);
    g.add(top);
  } else if (prop.kind === 'neon_building') {
    const b = new THREE.Mesh(
      new THREE.BoxGeometry(14, 42, 14),
      new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.5 })
    );
    b.position.y = 21;
    g.add(b);
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(14.3, 1.4, 14.3),
      new THREE.MeshStandardMaterial({
        color: prop.accent ?? '#22d3ee',
        emissive: prop.accent ?? '#22d3ee',
        emissiveIntensity: 0.9,
      })
    );
    strip.position.y = 36;
    g.add(strip);
  } else if (prop.kind === 'cactus') {
    const mat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.8 });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 4.2, 8), mat);
    stem.position.y = 2.1;
    g.add(stem);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 1.8, 8), mat);
    arm.position.set(0.7, 2.5, 0);
    arm.rotation.z = -Math.PI / 3;
    g.add(arm);
  } else if (prop.kind === 'lollipop') {
    const stick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 5.5, 8),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 })
    );
    stick.position.y = 2.75;
    g.add(stick);
    const candy = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 1.7, 0.5, 20),
      new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.3 })
    );
    candy.rotation.x = Math.PI / 2;
    candy.position.y = 6.2;
    g.add(candy);
  } else if (prop.kind === 'planet') {
    const p = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 18),
      new THREE.MeshStandardMaterial({ color: prop.color, emissive: prop.color, emissiveIntensity: 0.2 })
    );
    g.add(p);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.65, 0.14, 8, 32),
      new THREE.MeshBasicMaterial({ color: prop.accent ?? '#f472b6' })
    );
    ring.rotation.x = Math.PI / 2.6;
    g.add(ring);
  } else if (prop.kind === 'mesa') {
    for (let i = 0; i < 4; i++) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(9 - i * 1.3, 12 - i * 1.6, 3.5, 8),
        new THREE.MeshStandardMaterial({ color: i % 2 ? '#c5683e' : prop.color, flatShading: true }));
      band.position.y = 1.75 + i * 3.5;
      g.add(band);
    }
  } else if (prop.kind === 'candy_cane') {
    for (let i = 0; i < 8; i++) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.8, 12),
        new THREE.MeshStandardMaterial({ color: i % 2 ? prop.color : '#ffefd7' }));
      band.position.y = i * 0.8 + 0.4;
      g.add(band);
    }
    const hook = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.5, 10, 20, Math.PI),
      new THREE.MeshStandardMaterial({ color: prop.color }));
    hook.position.set(1.25, 6.4, 0);
    g.add(hook);
  } else if (prop.kind === 'holo_sign') {
    const trim = new THREE.MeshBasicMaterial({ color: prop.accent ?? '#ffdf59' });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(8, 2, 0.2), new THREE.MeshStandardMaterial({ color: '#182842' }));
    sign.position.y = 7.8;
    g.add(sign);
    for (let i = -2; i <= 2; i++) {
      const slash = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.4, 0.23), trim);
      slash.rotation.z = -0.45;
      slash.position.set(i * 1.2, 7.8, 0);
      g.add(slash);
    }
  } else {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.4, 0),
      new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.9 })
    );
    rock.position.y = 0.8;
    g.add(rock);
  }

  return g;
}

export interface BuiltMapScene {
  group: THREE.Group;
  waterMesh: THREE.Mesh | null;
  boostTextures: THREE.CanvasTexture[];
  dispose: () => void;
}

export function buildMapGroup(map: MapDefinition, detail: 'low' | 'medium' | 'high'): BuiltMapScene {
  const group = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const boostTextures: THREE.CanvasTexture[] = [];

  // Sky Dome
  const skyGeo = new THREE.SphereGeometry(320, 20, 14);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(map.skyTop) },
      bottomColor: { value: new THREE.Color(map.skyHorizon) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp((vWorldPos.y + 8.0) / 230.0, 0.0, 1.0);
        vec3 direction = normalize(vWorldPos);
        float sun = max(0.0, dot(direction, normalize(vec3(-0.64, 0.34, -0.72))));
        vec3 sky = mix(bottomColor, topColor, pow(h, 0.7));
        sky += vec3(1.0, 0.78, 0.45) * (0.16 * pow(sun, 18.0) + smoothstep(0.997, 0.999, sun));
        gl_FragColor = vec4(sky, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  group.add(new THREE.Mesh(skyGeo, skyMat));

  // Decorative stylized clouds
  if (detail !== 'low') {
    const cloudMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const dist = 120 + (i % 3) * 35;
      const cg = new THREE.Group();
      cg.position.set(Math.cos(a) * dist, 38 + (i % 4) * 7, Math.sin(a) * dist);
      for (const [cx, cy, r] of [
        [0, 0, 5.5],
        [4.5, -0.8, 4.2],
        [-4.5, -0.8, 4.2],
      ] as const) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), cloudMat);
        puff.position.set(cx, cy, 0);
        cg.add(puff);
      }
      group.add(cg);
    }
  }

  // Main tiled arena floor
  const tileTex = createCircuitTexture(map, detail === 'low');
  textures.push(tileTex);
  const floorMat = new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.78, metalness: 0.05 });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(map.halfX * 2, 0.8, map.halfZ * 2), floorMat);
  floor.position.set(0, -0.4, 0);
  floor.receiveShadow = true;
  group.add(floor);

  // Decorative outer water lagoon
  let waterMesh: THREE.Mesh | null = null;
  for (const w of map.waterZones) {
    const wm = new THREE.Mesh(
      new THREE.PlaneGeometry(w.hx * 2, w.hz * 2, 12, 12),
      new THREE.MeshStandardMaterial({
        color: w.color,
        roughness: 0.4,
        metalness: 0.05,
        emissive: map.id === 'ember_island' ? w.color : '#000000',
        emissiveIntensity: map.id === 'ember_island' ? 0.5 : 0,
        transparent: true,
        opacity: 0.88,
      })
    );
    wm.rotation.x = -Math.PI / 2;
    wm.position.set(w.x, w.y, w.z);
    wm.userData.baseY = w.y;
    group.add(wm);
    waterMesh = wm;
  }

  // Perimeter Barrier Walls & Glowing Trim
  const wallMat = new THREE.MeshStandardMaterial({ color: map.wallColor, roughness: 0.55 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: map.wallAccent,
    emissive: map.wallAccent,
    emissiveIntensity: 0.12,
  });
  const wallDefs: [number, number, number, number][] = [
    [0, -map.halfZ - 0.8, map.halfX * 2 + 3.2, 1.6],
    [0, map.halfZ + 0.8, map.halfX * 2 + 3.2, 1.6],
    [-map.halfX - 0.8, 0, 1.6, map.halfZ * 2 + 3.2],
    [map.halfX + 0.8, 0, 1.6, map.halfZ * 2 + 3.2],
  ];
  for (const [wx, wz, ww, wd] of wallDefs) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(ww, 2.6, wd), wallMat);
    wall.position.set(wx, 1.3, wz);
    wall.receiveShadow = true;
    wall.castShadow = true;
    group.add(wall);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.15, 0.35, wd + 0.15), accentMat);
    trim.position.set(wx, 2.7, wz);
    group.add(trim);
  }

  // Platforms, Bridges & Inclined Ramps
  for (const s of map.surfaces) {
    const sMat = new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.65 });
    const tMat = new THREE.MeshStandardMaterial({ color: s.trimColor, roughness: 0.4 });
    if (s.kind === 'ramp' && s.slopeAxis && s.slopeDir) {
      const rise = s.yEnd - s.yStart;
      const run = s.slopeAxis === 'z' ? s.hz * 2 : s.hx * 2;
      const hyp = Math.hypot(rise, run);
      const angle = Math.atan2(rise, run);
      const w = s.slopeAxis === 'z' ? s.hx * 2 : hyp;
      const d = s.slopeAxis === 'z' ? hyp : s.hz * 2;
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(w, 0.45, d), sMat);
      ramp.position.set(s.x, (s.yStart + s.yEnd) * 0.5 - 0.22, s.z);
      if (s.slopeAxis === 'z') {
        ramp.rotation.x = s.slopeDir > 0 ? -angle : angle;
      } else {
        ramp.rotation.z = s.slopeDir > 0 ? angle : -angle;
      }
      ramp.receiveShadow = true;
      ramp.castShadow = true;
      group.add(ramp);
    } else {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(s.hx * 2, 0.55, s.hz * 2), sMat);
      deck.position.set(s.x, s.yStart - 0.275, s.z);
      deck.receiveShadow = true;
      deck.castShadow = true;
      group.add(deck);

      // Border strips leave the deck's driving surface visible.
      for (const side of [-1, 1]) {
        const edgeX = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, s.hz * 2), tMat);
        edgeX.position.set(s.x + side * (s.hx - 0.11), s.yStart + 0.015, s.z);
        const edgeZ = new THREE.Mesh(new THREE.BoxGeometry(s.hx * 2, 0.12, 0.22), tMat);
        edgeZ.position.set(s.x, s.yStart + 0.015, s.z + side * (s.hz - 0.11));
        group.add(edgeX, edgeZ);
      }

      if (s.hasRails && s.railAxis) {
        if (s.railAxis === 'x') {
          for (const side of [-1, 1]) {
            const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.9, s.hz * 2), tMat);
            rail.position.set(s.x + side * (s.hx - 0.2), s.yStart + 0.45, s.z);
            group.add(rail);
          }
        } else {
          for (const side of [-1, 1]) {
            const rail = new THREE.Mesh(new THREE.BoxGeometry(s.hx * 2, 0.9, 0.4), tMat);
            rail.position.set(s.x, s.yStart + 0.45, s.z + side * (s.hz - 0.2));
            group.add(rail);
          }
        }
      }
    }
  }

  // Obstacles
  for (const o of map.obstacles) {
    const oMat = new THREE.MeshStandardMaterial({ color: o.color, roughness: 0.6 });
    const capMat = new THREE.MeshStandardMaterial({
      color: o.accentColor,
      emissive: o.style === 'crystal' || o.style === 'tower' ? o.accentColor : '#000000',
      emissiveIntensity: o.style === 'crystal' ? 0.45 : 0.25,
    });
    const geom =
      o.style === 'rock'
        ? new THREE.DodecahedronGeometry(Math.max(o.hx, o.hz), 0)
        : o.style === 'crystal'
        ? new THREE.OctahedronGeometry(Math.max(o.hx, o.hz), 0)
        : new THREE.BoxGeometry(o.hx * 2, o.hy, o.hz * 2);

    const mesh = new THREE.Mesh(geom, oMat);
    mesh.position.set(o.x, o.y + o.hy * 0.5, o.z);
    if (o.style === 'rock' || o.style === 'crystal') {
      geom.computeBoundingBox();
      const size = geom.boundingBox!.getSize(new THREE.Vector3());
      mesh.scale.set(o.hx * 2 / size.x, o.hy / size.y, o.hz * 2 / size.z);
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    if (o.style !== 'rock' && o.style !== 'crystal') {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(o.hx * 2 + 0.25, 0.28, o.hz * 2 + 0.25), capMat);
      cap.position.set(o.x, o.y + o.hy + 0.14, o.z);
      group.add(cap);
    }
  }

  // Boost Pads
  const boostTex = createBoostChevronTexture();
  boostTextures.push(boostTex);
  textures.push(boostTex);
  const padMat = new THREE.MeshStandardMaterial({
    map: boostTex,
    emissive: '#22d3ee',
    emissiveMap: boostTex,
    emissiveIntensity: 0.75,
  });
  for (const p of map.boostPads) {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(p.hx * 2, 0.12, p.hz * 2), padMat);
    pad.position.set(p.x, p.y, p.z);
    pad.rotation.y = p.yaw;
    group.add(pad);
  }

  // Painted approach markers make a ramp's upper lip legible at driving speed.
  const markers = map.surfaces.filter(s => s.kind === 'ramp');
  const paint = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.025, 1),
    new THREE.MeshBasicMaterial({ color: map.wallAccent }), markers.length * 4);
  const marker = new THREE.Object3D();
  markers.forEach((ramp, i) => {
    const alongZ = ramp.slopeAxis === 'z';
    const run = (alongZ ? ramp.hz : ramp.hx) * 2;
    const angle = Math.atan2(ramp.yEnd - ramp.yStart, run) * (ramp.slopeDir ?? 1);
    for (let n = 0; n < 4; n++) {
      const fraction = 0.22 + n * 0.19;
      const offset = (fraction - 0.5) * run * (ramp.slopeDir ?? 1);
      marker.position.set(ramp.x + (alongZ ? 0 : offset),
        ramp.yStart + (ramp.yEnd - ramp.yStart) * fraction + 0.055, ramp.z + (alongZ ? offset : 0));
      marker.rotation.set(alongZ ? -angle : 0, 0, alongZ ? 0 : angle);
      marker.scale.set(alongZ ? ramp.hx * 1.5 : 0.24, 1, alongZ ? 0.24 : ramp.hz * 1.5);
      marker.updateMatrix();
      paint.setMatrixAt(i * 4 + n, marker.matrix);
    }
  });
  group.add(paint);

  // Decorative Props
  const maxProps = detail === 'low' ? Math.ceil(map.props.length * 0.5) : map.props.length;
  for (let i = 0; i < maxProps; i++) {
    group.add(buildPropMesh(map.props[i]!));
  }

  const dispose = () => {
    paint.dispose();
    textures.forEach((t) => t.dispose());
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  };

  return { group, waterMesh, boostTextures, dispose };
}
