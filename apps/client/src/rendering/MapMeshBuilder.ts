import * as THREE from 'three';
import type { MapDefinition, MapProp } from '@tka/shared';

function createTileTexture(colorA: string, colorB: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = colorA;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = colorB;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillRect(128, 128, 128, 128);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, 128, 128);
  ctx.strokeRect(128, 128, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  return tex;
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
  return new THREE.CanvasTexture(canvas);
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
        float h = clamp((vWorldPos.y + 15.0) / 140.0, 0.0, 1.0);
        gl_FragColor = vec4(mix(bottomColor, topColor, pow(h, 0.7)), 1.0);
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
  const tileTex = createTileTexture(map.tileColorA, map.tileColorB);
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
        roughness: 0.18,
        metalness: 0.3,
        transparent: true,
        opacity: 0.88,
      })
    );
    wm.rotation.x = -Math.PI / 2;
    wm.position.set(w.x, w.y, w.z);
    group.add(wm);
    waterMesh = wm;
  }

  // Perimeter Barrier Walls & Glowing Trim
  const wallMat = new THREE.MeshStandardMaterial({ color: map.wallColor, roughness: 0.55 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: map.wallAccent,
    emissive: map.wallAccent,
    emissiveIntensity: 0.45,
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

      const trim = new THREE.Mesh(new THREE.BoxGeometry(s.hx * 2 + 0.2, 0.22, s.hz * 2 + 0.2), tMat);
      trim.position.set(s.x, s.yStart - 0.12, s.z);
      group.add(trim);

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
      mesh.scale.set(1, o.hy / Math.max(o.hx, o.hz) * 0.65, 1);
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

  // Decorative Props
  const maxProps = detail === 'low' ? Math.ceil(map.props.length * 0.5) : map.props.length;
  for (let i = 0; i < maxProps; i++) {
    group.add(buildPropMesh(map.props[i]!));
  }

  const dispose = () => {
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
