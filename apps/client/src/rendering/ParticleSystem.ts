import * as THREE from 'three';

export const PARTICLE_PRIORITY = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
} as const;

interface ParticleSlot {
  active: boolean;
  additive: boolean;
  kind: number; // 0 = soft puff, 1 = crisp spark star
  priority: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  gravity: number;
  r: number;
  g: number;
  b: number;
}

const _colorScratch = new THREE.Color();

function createParticleSpriteAtlas(): THREE.Texture {
  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255, 255, 255, 255, 255]), 2, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }
  ctx.clearRect(0, 0, 128, 64);

  // Left tile [0..64): soft camera-facing circle puff
  const softGrad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  softGrad.addColorStop(0.0, 'rgba(255,255,255,1)');
  softGrad.addColorStop(0.45, 'rgba(255,255,255,0.75)');
  softGrad.addColorStop(0.85, 'rgba(255,255,255,0.16)');
  softGrad.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = softGrad;
  ctx.fillRect(0, 0, 64, 64);

  // Right tile [64..128): bright 4-point spark flare
  const sparkGrad = ctx.createRadialGradient(96, 32, 1, 96, 32, 28);
  sparkGrad.addColorStop(0.0, 'rgba(255,255,255,1)');
  sparkGrad.addColorStop(0.28, 'rgba(255,255,255,0.92)');
  sparkGrad.addColorStop(0.7, 'rgba(255,255,255,0.18)');
  sparkGrad.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = sparkGrad;
  ctx.fillRect(64, 0, 64, 64);

  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.moveTo(96, 3);
  ctx.quadraticCurveTo(100, 28, 125, 32);
  ctx.quadraticCurveTo(100, 36, 96, 61);
  ctx.quadraticCurveTo(92, 36, 67, 32);
  ctx.quadraticCurveTo(92, 28, 96, 3);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

function createPointMaterial(atlas: THREE.Texture, additive: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tAtlas: { value: atlas },
      uScaleFactor: { value: 420.0 },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute float aKind;
      uniform float uScaleFactor;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vKind;
      void main() {
        vColor = color;
        vAlpha = aAlpha;
        vKind = aKind;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mvPosition.z);
        gl_PointSize = clamp((aSize * uScaleFactor) / dist, 1.5, 96.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform sampler2D tAtlas;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vKind;
      void main() {
        vec2 uv = vec2(gl_PointCoord.x * 0.5 + (vKind > 0.5 ? 0.5 : 0.0), 1.0 - gl_PointCoord.y);
        vec4 texel = texture2D(tAtlas, uv);
        float alpha = texel.a * vAlpha;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(vColor * texel.rgb, alpha);
        #include <colorspace_fragment>
      }
    `,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

interface PointLayerBuffers {
  points: THREE.Points;
  geo: THREE.BufferGeometry;
  mat: THREE.ShaderMaterial;
  positions: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
  alphas: Float32Array;
  kinds: Float32Array;
}

function createPointLayer(
  scene: THREE.Scene,
  capacity: number,
  atlas: THREE.Texture,
  additive: boolean
): PointLayerBuffers {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(capacity * 3);
  const colors = new Float32Array(capacity * 3);
  const sizes = new Float32Array(capacity);
  const alphas = new Float32Array(capacity);
  const kinds = new Float32Array(capacity);

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setDrawRange(0, 0);

  const mat = createPointMaterial(atlas, additive);
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  return { points, geo, mat, positions, colors, sizes, alphas, kinds };
}

/**
 * Unified, allocation-free camera-facing GPU sprite particle pool.
 * Splits into exactly ONE additive Points draw call + ONE normal-blend Points draw call.
 */
export class ParticleSystem {
  readonly capacity = 1200;
  private activeBudget = 800;
  private readonly atlas: THREE.Texture;
  private readonly additiveLayer: PointLayerBuffers;
  private readonly normalLayer: PointLayerBuffers;
  private readonly pool: ParticleSlot[] = [];
  private activeCount = 0;
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    this.atlas = createParticleSpriteAtlas();
    this.additiveLayer = createPointLayer(scene, this.capacity, this.atlas, true);
    this.normalLayer = createPointLayer(scene, this.capacity, this.atlas, false);

    for (let i = 0; i < this.capacity; i++) {
      this.pool.push({
        active: false,
        additive: false,
        kind: 0,
        priority: PARTICLE_PRIORITY.MEDIUM,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        size: 0,
        gravity: 0,
        r: 1,
        g: 1,
        b: 1,
      });
    }
  }

  setBudget(budget: number): void {
    const next = Math.max(0, Math.min(this.capacity, Math.round(budget)));
    if (next === this.activeBudget) return;
    this.activeBudget = next;
    if (this.cursor >= next && next > 0) this.cursor = 0;
    // Drop excess slots oldest/lowest-priority first so activeCount strictly honors activeBudget
    while (this.activeCount > this.activeBudget) {
      let victim = -1;
      for (let i = 0; i < this.capacity; i++) {
        const s = this.pool[i]!;
        if (!s.active) continue;
        if (
          victim === -1 ||
          s.priority < this.pool[victim]!.priority ||
          (s.priority === this.pool[victim]!.priority && s.age > this.pool[victim]!.age)
        ) {
          victim = i;
        }
      }
      if (victim === -1) break;
      this.pool[victim]!.active = false;
      this.activeCount--;
    }
  }

  getBudget(): number {
    return this.activeBudget;
  }

  getActiveCount(): number {
    return this.activeCount;
  }

  private allocSlot(priority: number): ParticleSlot | null {
    if (this.activeBudget <= 0) return null;

    if (this.activeCount < this.activeBudget) {
      for (let step = 0; step < this.capacity; step++) {
        const idx = (this.cursor + step) % this.capacity;
        const slot = this.pool[idx]!;
        if (!slot.active) {
          this.cursor = (idx + 1) % this.capacity;
          slot.active = true;
          this.activeCount++;
          return slot;
        }
      }
    }

    // At budget limit: replace lowest-priority or oldest active particle, never allocate more
    let victim = -1;
    for (let i = 0; i < this.capacity; i++) {
      const s = this.pool[i]!;
      if (!s.active) continue;
      if (
        victim === -1 ||
        s.priority < this.pool[victim]!.priority ||
        (s.priority === this.pool[victim]!.priority && s.age > this.pool[victim]!.age)
      ) {
        victim = i;
      }
    }
    if (victim === -1) return null;
    const candidate = this.pool[victim]!;
    if (priority < candidate.priority && candidate.age < candidate.life * 0.65) {
      return null;
    }
    return candidate;
  }

  emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: string,
    size = 0.5,
    life = 0.55,
    gravity = 8,
    opts?: { additive?: boolean; spark?: boolean; priority?: number }
  ): void {
    const priority = opts?.priority ?? PARTICLE_PRIORITY.MEDIUM;
    const slot = this.allocSlot(priority);
    if (!slot) return;
    _colorScratch.set(colorHex);
    slot.additive = opts?.additive ?? false;
    slot.kind = opts?.spark ? 1 : 0;
    slot.priority = priority;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.age = 0;
    slot.life = Math.max(0.04, life);
    slot.size = size;
    slot.gravity = gravity;
    slot.r = _colorScratch.r;
    slot.g = _colorScratch.g;
    slot.b = _colorScratch.b;
  }

  emitBurst(x: number, y: number, z: number, colorHex: string, count: number, speed = 10, size = 0.7): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const elev = Math.random() * 0.9 + 0.2;
      const spd = speed * (0.4 + Math.random() * 0.75);
      const isSpark = i % 3 === 0;
      this.emit(
        x,
        y,
        z,
        Math.cos(a) * spd,
        elev * spd,
        Math.sin(a) * spd,
        isSpark ? '#fde047' : colorHex,
        size * (0.75 + Math.random() * 0.55),
        0.42 + Math.random() * 0.4,
        14,
        { additive: isSpark, spark: isSpark, priority: PARTICLE_PRIORITY.MEDIUM }
      );
    }
  }

  emitMuzzleFlash(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    colorHex: string
  ): void {
    this.emit(x, y, z, dirX * 4, dirY * 4 + 0.4, dirZ * 4, '#ffffff', 1.2, 0.14, 0, {
      additive: true,
      spark: true,
      priority: PARTICLE_PRIORITY.HIGH,
    });
    for (let i = 0; i < 4; i++) {
      const spread = (Math.random() - 0.5) * 6;
      this.emit(
        x,
        y,
        z,
        dirX * 8 + spread,
        dirY * 6 + (Math.random() - 0.3) * 4,
        dirZ * 8 + (Math.random() - 0.5) * 6,
        colorHex,
        0.55,
        0.2,
        4,
        { additive: true, spark: true, priority: PARTICLE_PRIORITY.HIGH }
      );
    }
  }

  emitImpactSpark(x: number, y: number, z: number, colorHex: string, count = 6): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 8;
      this.emit(x, y, z, Math.cos(a) * spd, 2 + Math.random() * 6, Math.sin(a) * spd, colorHex, 0.48, 0.28, 14, {
        additive: true,
        spark: true,
        priority: PARTICLE_PRIORITY.HIGH,
      });
    }
  }

  emitExplosion(x: number, y: number, z: number, colorHex: string, countScale = 1): void {
    const flashCount = Math.max(3, Math.round(8 * countScale));
    const smokeCount = Math.max(3, Math.round(10 * countScale));
    const debrisCount = Math.max(3, Math.round(8 * countScale));

    this.emit(x, y + 0.3, z, 0, 1.0, 0, '#fffbeb', 2.4, 0.22, 0, {
      additive: true,
      spark: false,
      priority: PARTICLE_PRIORITY.HIGH,
    });
    for (let i = 0; i < flashCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 6 + Math.random() * 12;
      this.emit(x, y + 0.2, z, Math.cos(a) * spd, 2 + Math.random() * 9, Math.sin(a) * spd, colorHex, 0.9, 0.35, 6, {
        additive: true,
        spark: true,
        priority: PARTICLE_PRIORITY.HIGH,
      });
    }
    for (let i = 0; i < smokeCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.5 + Math.random() * 4.5;
      this.emit(
        x + Math.cos(a) * 0.5,
        y + 0.4,
        z + Math.sin(a) * 0.5,
        Math.cos(a) * spd,
        2.5 + Math.random() * 4,
        Math.sin(a) * spd,
        i % 2 === 0 ? '#475569' : '#94a3b8',
        1.15,
        0.75,
        -1.2,
        { additive: false, spark: false, priority: PARTICLE_PRIORITY.MEDIUM }
      );
    }
    for (let i = 0; i < debrisCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 5 + Math.random() * 9;
      this.emit(x, y + 0.3, z, Math.cos(a) * spd, 6 + Math.random() * 9, Math.sin(a) * spd, '#334155', 0.42, 0.6, 22, {
        additive: false,
        spark: false,
        priority: PARTICLE_PRIORITY.MEDIUM,
      });
    }
  }

  emitSmokeTrail(x: number, y: number, z: number, vx: number, vy: number, vz: number, colorHex = '#cbd5e1', size = 0.55): void {
    this.emit(x, y, z, vx, vy, vz, colorHex, size, 0.52, -0.6, {
      additive: false,
      spark: false,
      priority: PARTICLE_PRIORITY.LOW,
    });
  }

  emitDriftSmoke(x: number, y: number, z: number, vx: number, vy: number, vz: number, colorHex: string, size = 0.52): void {
    const isSparkCharge = colorHex !== '#e0e9ef';
    this.emit(x, y, z, vx, vy, vz, colorHex, size, 0.38, 1.5, {
      additive: isSparkCharge,
      spark: isSparkCharge,
      priority: PARTICLE_PRIORITY.LOW,
    });
  }

  emitBoostFlame(x: number, y: number, z: number, vx: number, vy: number, vz: number, colorHex = '#22d3ee'): void {
    this.emit(x, y, z, vx, vy, vz, colorHex, 0.55, 0.24, 0, {
      additive: true,
      spark: true,
      priority: PARTICLE_PRIORITY.LOW,
    });
  }

  emitPickupBurst(x: number, y: number, z: number, colorHex: string): void {
    const count = 10;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      this.emit(x, y + 0.3, z, Math.cos(a) * 5.5, 3.2, Math.sin(a) * 5.5, colorHex, 0.62, 0.42, 6, {
        additive: true,
        spark: true,
        priority: PARTICLE_PRIORITY.HIGH,
      });
    }
  }

  emitRespawnShimmer(x: number, y: number, z: number, colorHex = '#38bdf8'): void {
    const count = 12;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      this.emit(
        x + Math.cos(a) * 1.1,
        y + 0.3,
        z + Math.sin(a) * 1.1,
        Math.cos(a) * 1.2,
        4.5 + (i % 3),
        Math.sin(a) * 1.2,
        i % 2 === 0 ? colorHex : '#fde047',
        0.58,
        0.6,
        -1.5,
        { additive: true, spark: true, priority: PARTICLE_PRIORITY.HIGH }
      );
    }
  }

  emitFreezeShards(x: number, y: number, z: number, count = 14): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 8;
      this.emit(x, y + 0.4, z, Math.cos(a) * spd, 2 + Math.random() * 7, Math.sin(a) * spd, i % 2 === 0 ? '#bae6fd' : '#ffffff', 0.56, 0.5, 10, {
        additive: true,
        spark: true,
        priority: PARTICLE_PRIORITY.HIGH,
      });
    }
  }

  emitElectricArc(x: number, y: number, z: number, radius: number): void {
    const count = 14;
    const safeR = Math.max(2, radius * 0.45);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      this.emit(
        x + Math.cos(a) * safeR,
        y + 0.4,
        z + Math.sin(a) * safeR,
        Math.cos(a) * 8,
        1.5,
        Math.sin(a) * 8,
        i % 2 === 0 ? '#fef08a' : '#38bdf8',
        0.65,
        0.32,
        2,
        { additive: true, spark: true, priority: PARTICLE_PRIORITY.HIGH }
      );
    }
  }

  update(dt: number, cameraFovScale = 1): void {
    let addIdx = 0;
    let normIdx = 0;
    const addScale = 420 * cameraFovScale;
    this.additiveLayer.mat.uniforms.uScaleFactor!.value = addScale;
    this.normalLayer.mat.uniforms.uScaleFactor!.value = addScale;

    for (let i = 0; i < this.capacity; i++) {
      const p = this.pool[i]!;
      if (!p.active) continue;

      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.activeCount--;
        continue;
      }

      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const u = p.age / p.life;
      const alpha = p.additive ? (1 - u) * (1 - u * 0.5) : (1 - u) * 0.78;
      const curSize = p.size * (p.additive ? 1.15 - u * 0.75 : 0.7 + u * 0.6);

      if (p.additive) {
        const l = this.additiveLayer;
        const p3 = addIdx * 3;
        l.positions[p3] = p.x;
        l.positions[p3 + 1] = p.y;
        l.positions[p3 + 2] = p.z;
        l.colors[p3] = p.r;
        l.colors[p3 + 1] = p.g;
        l.colors[p3 + 2] = p.b;
        l.sizes[addIdx] = Math.max(0.04, curSize);
        l.alphas[addIdx] = Math.max(0, Math.min(1, alpha));
        l.kinds[addIdx] = p.kind;
        addIdx++;
      } else {
        const l = this.normalLayer;
        const p3 = normIdx * 3;
        l.positions[p3] = p.x;
        l.positions[p3 + 1] = p.y;
        l.positions[p3 + 2] = p.z;
        l.colors[p3] = p.r;
        l.colors[p3 + 1] = p.g;
        l.colors[p3 + 2] = p.b;
        l.sizes[normIdx] = Math.max(0.04, curSize);
        l.alphas[normIdx] = Math.max(0, Math.min(1, alpha));
        l.kinds[normIdx] = p.kind;
        normIdx++;
      }
    }

    for (const [layer, count] of [
      [this.additiveLayer, addIdx],
      [this.normalLayer, normIdx],
    ] as const) {
      layer.geo.setDrawRange(0, count);
      if (count > 0) {
        (layer.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        (layer.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
        (layer.geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
        (layer.geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
        (layer.geo.attributes.aKind as THREE.BufferAttribute).needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.additiveLayer.points.removeFromParent();
    this.normalLayer.points.removeFromParent();
    this.additiveLayer.geo.dispose();
    this.additiveLayer.mat.dispose();
    this.normalLayer.geo.dispose();
    this.normalLayer.mat.dispose();
    this.atlas.dispose();
  }
}

interface RibbonSample {
  x: number;
  y: number;
  z: number;
}

interface RibbonEntry {
  active: boolean;
  id: string;
  r: number;
  g: number;
  b: number;
  width: number;
  ttl: number;
  count: number;
  samples: RibbonSample[];
}

/**
 * Single-draw-call pooled quad-strip ribbon trail system updated completely in place.
 * Disabled cleanly when `enabled === false` (Low tier).
 */
export class PooledRibbonTrails {
  private readonly maxTrails = 28;
  private readonly segsPerTrail = 8;
  private readonly entries: RibbonEntry[] = [];
  private readonly idMap = new Map<string, RibbonEntry>();
  private readonly geo: THREE.BufferGeometry;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly mesh: THREE.Mesh;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private enabled = true;

  constructor(scene: THREE.Scene) {
    const vertsPerTrail = this.segsPerTrail * 2;
    const totalVerts = this.maxTrails * vertsPerTrail;
    const indicesPerTrail = (this.segsPerTrail - 1) * 6;
    const indices = new Uint16Array(this.maxTrails * indicesPerTrail);

    let idxCursor = 0;
    for (let t = 0; t < this.maxTrails; t++) {
      const base = t * vertsPerTrail;
      for (let s = 0; s < this.segsPerTrail - 1; s++) {
        const v0 = base + s * 2;
        const v1 = v0 + 1;
        const v2 = v0 + 2;
        const v3 = v0 + 3;
        indices[idxCursor++] = v0;
        indices[idxCursor++] = v2;
        indices[idxCursor++] = v1;
        indices[idxCursor++] = v2;
        indices[idxCursor++] = v3;
        indices[idxCursor++] = v1;
      }
      this.entries.push({
        active: false,
        id: '',
        r: 1,
        g: 1,
        b: 1,
        width: 0.35,
        ttl: 0,
        count: 0,
        samples: Array.from({ length: this.segsPerTrail }, () => ({ x: 0, y: 0, z: 0 })),
      });
    }

    this.positions = new Float32Array(totalVerts * 3);
    this.colors = new Float32Array(totalVerts * 3);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setIndex(new THREE.BufferAttribute(indices, 1));
    this.geo.setDrawRange(0, 0);

    this.mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.mesh.visible = enabled;
    if (!enabled) {
      this.idMap.clear();
      for (const e of this.entries) {
        e.active = false;
        e.count = 0;
      }
      this.geo.setDrawRange(0, 0);
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  touch(id: string, x: number, y: number, z: number, colorHex: string, width = 0.32): void {
    if (!this.enabled) return;
    let entry = this.idMap.get(id);
    if (!entry) {
      entry = this.entries.find((e) => !e.active);
      if (!entry) return;
      entry.active = true;
      entry.id = id;
      entry.count = 0;
      _colorScratch.set(colorHex);
      entry.r = _colorScratch.r;
      entry.g = _colorScratch.g;
      entry.b = _colorScratch.b;
      entry.width = width;
      this.idMap.set(id, entry);
    }
    entry.ttl = 0.3;

    if (entry.count === 0) {
      for (let i = 0; i < this.segsPerTrail; i++) {
        entry.samples[i]!.x = x;
        entry.samples[i]!.y = y;
        entry.samples[i]!.z = z;
      }
      entry.count = 1;
      return;
    }

    const head = entry.samples[0]!;
    const dx = x - head.x;
    const dy = y - head.y;
    const dz = z - head.z;
    if (dx * dx + dy * dy + dz * dz >= 0.18) {
      for (let i = this.segsPerTrail - 1; i >= 1; i--) {
        const dst = entry.samples[i]!;
        const src = entry.samples[i - 1]!;
        dst.x = src.x;
        dst.y = src.y;
        dst.z = src.z;
      }
      head.x = x;
      head.y = y;
      head.z = z;
      entry.count = Math.min(this.segsPerTrail, entry.count + 1);
    }
  }

  update(dt: number): void {
    if (!this.enabled) return;
    let activeQuadIndices = 0;
    const indicesPerTrail = (this.segsPerTrail - 1) * 6;
    const vertsPerTrail = this.segsPerTrail * 2;

    for (let t = 0; t < this.maxTrails; t++) {
      const entry = this.entries[t]!;
      if (!entry.active) continue;
      entry.ttl -= dt;
      if (entry.ttl <= 0) {
        entry.active = false;
        this.idMap.delete(entry.id);
        entry.count = 0;
      }
    }

    // Pack visible active trails into front vertex slots cleanly for single drawRange draw
    let packedTrailIdx = 0;
    for (let t = 0; t < this.maxTrails; t++) {
      const entry = this.entries[t]!;
      if (!entry.active || entry.count < 2) continue;

      const vertBase = packedTrailIdx * vertsPerTrail;
      for (let s = 0; s < this.segsPerTrail; s++) {
        const cur = entry.samples[s]!;
        const next = entry.samples[Math.min(this.segsPerTrail - 1, s + 1)]!;
        const prev = entry.samples[Math.max(0, s - 1)]!;
        let tx = prev.x - next.x;
        let tz = prev.z - next.z;
        const len = Math.hypot(tx, tz) || 1;
        tx /= len;
        tz /= len;
        // Side perpendicular vector in XZ ground plane
        const sx = -tz;
        const sz = tx;
        const fade = 1 - s / (this.segsPerTrail - 1);
        const halfW = entry.width * fade;

        const vLeft = (vertBase + s * 2) * 3;
        const vRight = vLeft + 3;
        this.positions[vLeft] = cur.x + sx * halfW;
        this.positions[vLeft + 1] = cur.y;
        this.positions[vLeft + 2] = cur.z + sz * halfW;

        this.positions[vRight] = cur.x - sx * halfW;
        this.positions[vRight + 1] = cur.y;
        this.positions[vRight + 2] = cur.z - sz * halfW;

        const cr = entry.r * fade;
        const cg = entry.g * fade;
        const cb = entry.b * fade;
        this.colors[vLeft] = cr;
        this.colors[vLeft + 1] = cg;
        this.colors[vLeft + 2] = cb;
        this.colors[vRight] = cr;
        this.colors[vRight + 1] = cg;
        this.colors[vRight + 2] = cb;
      }
      packedTrailIdx++;
      activeQuadIndices += indicesPerTrail;
    }

    this.geo.setDrawRange(0, activeQuadIndices);
    if (activeQuadIndices > 0) {
      (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}
