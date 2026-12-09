import * as THREE from 'three';
import type { ResolvedQualityTier } from '../utils/settingsHelpers.js';

export type ParticleKind = 'spark' | 'smoke' | 'fire';

interface ParticleSlot {
  active: boolean;
  seq: number;
  kind: ParticleKind;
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
  color: THREE.Color;
}

const MAX_PARTICLES = 720;

const QUAD_POSITIONS = new Float32Array([
  -0.5, -0.5, 0,
  0.5, -0.5, 0,
  0.5, 0.5, 0,
  -0.5, 0.5, 0,
]);

const QUAD_UVS = new Float32Array([
  0, 0,
  1, 0,
  1, 1,
  0, 1,
]);

const QUAD_INDICES = [0, 1, 2, 0, 2, 3];

const PARTICLE_VERT = `
  attribute vec3 aOffset;
  attribute vec4 aColor;
  attribute float aSize;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vUv = uv;
    vColor = aColor;
    vec4 mvPos = viewMatrix * vec4(aOffset, 1.0);
    mvPos.xy += position.xy * aSize;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PARTICLE_FRAG = `
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vec4 tex = texture2D(uMap, vUv);
    float alpha = tex.a * vColor.a;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(vColor.rgb * tex.rgb, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function createSoftCircleTexture(): THREE.Texture {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
      grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.78)');
      grad.addColorStop(0.72, 'rgba(255, 255, 255, 0.24)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(canvas);
      tex.flipY = false;
      tex.needsUpdate = true;
      return tex;
    }
  }

  // Headless / test fallback matching the 64x64 radial falloff
  const data = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const dx = (x + 0.5) / 32 - 1;
      const dy = (y + 0.5) / 32 - 1;
      const d = Math.min(1, Math.hypot(dx, dy));
      const a = Math.round(Math.pow(1 - d, 2.2) * 255);
      const idx = (y * 64 + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = a;
    }
  }
  const tex = new THREE.DataTexture(data, 64, 64, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

interface LayerBuffers {
  mesh: THREE.Mesh;
  geometry: THREE.InstancedBufferGeometry;
  material: THREE.ShaderMaterial;
  offsets: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
  offsetAttr: THREE.InstancedBufferAttribute;
  colorAttr: THREE.InstancedBufferAttribute;
  sizeAttr: THREE.InstancedBufferAttribute;
}

function createLayer(texture: THREE.Texture, additive: boolean): LayerBuffers {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(QUAD_POSITIONS, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(QUAD_UVS, 2));
  geometry.setIndex(QUAD_INDICES);

  const offsets = new Float32Array(MAX_PARTICLES * 3);
  const colors = new Float32Array(MAX_PARTICLES * 4);
  const sizes = new Float32Array(MAX_PARTICLES);

  const offsetAttr = new THREE.InstancedBufferAttribute(offsets, 3);
  const colorAttr = new THREE.InstancedBufferAttribute(colors, 4);
  const sizeAttr = new THREE.InstancedBufferAttribute(sizes, 1);
  offsetAttr.setUsage(THREE.DynamicDrawUsage);
  colorAttr.setUsage(THREE.DynamicDrawUsage);
  sizeAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute('aOffset', offsetAttr);
  geometry.setAttribute('aColor', colorAttr);
  geometry.setAttribute('aSize', sizeAttr);
  geometry.instanceCount = 0;

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: texture },
    },
    vertexShader: PARTICLE_VERT,
    fragmentShader: PARTICLE_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = additive ? 12 : 11;

  return { mesh, geometry, material, offsets, colors, sizes, offsetAttr, colorAttr, sizeAttr };
}

export class ParticleSystem {
  readonly maxCount = MAX_PARTICLES;
  private readonly scene: THREE.Scene;
  private readonly texture: THREE.Texture;
  private readonly additiveLayer: LayerBuffers;
  private readonly smokeLayer: LayerBuffers;
  private readonly pool: ParticleSlot[] = [];

  private budget = MAX_PARTICLES;
  private sizeMultiplier = 1;
  private burstMultiplier = 1;
  private reducedMotion = false;
  private cursor = 0;
  private spawnSeq = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.texture = createSoftCircleTexture();
    this.additiveLayer = createLayer(this.texture, true);
    this.smokeLayer = createLayer(this.texture, false);
    this.scene.add(this.additiveLayer.mesh);
    this.scene.add(this.smokeLayer.mesh);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.pool.push({
        active: false,
        seq: 0,
        kind: 'spark',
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
        color: new THREE.Color('#ffffff'),
      });
    }
  }

  setQuality(tier: ResolvedQualityTier | 'ultra', reducedMotion = false): void {
    this.reducedMotion = reducedMotion;
    if (tier === 'low') {
      this.budget = 200;
      this.sizeMultiplier = 0.72;
      this.burstMultiplier = 0.5;
    } else if (tier === 'medium') {
      this.budget = 450;
      this.sizeMultiplier = 0.9;
      this.burstMultiplier = 0.8;
    } else {
      this.budget = MAX_PARTICLES;
      this.sizeMultiplier = 1.0;
      this.burstMultiplier = 1.0;
    }

    for (let i = this.budget; i < MAX_PARTICLES; i++) {
      this.pool[i]!.active = false;
    }
    this.cursor %= this.budget;
  }

  getActiveBudget(): number {
    return this.budget;
  }

  private allocateSlot(): ParticleSlot {
    for (let step = 0; step < this.budget; step++) {
      const idx = (this.cursor + step) % this.budget;
      const candidate = this.pool[idx]!;
      if (!candidate.active) {
        this.cursor = (idx + 1) % this.budget;
        return candidate;
      }
    }

    // Pool full within budget: evict oldest active slot cleanly
    let oldestIdx = 0;
    let oldestSeq = this.pool[0]!.seq;
    for (let i = 1; i < this.budget; i++) {
      const candidate = this.pool[i]!;
      if (candidate.seq < oldestSeq) {
        oldestSeq = candidate.seq;
        oldestIdx = i;
      }
    }
    this.cursor = (oldestIdx + 1) % this.budget;
    return this.pool[oldestIdx]!;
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
    kind: ParticleKind = 'spark'
  ): void {
    const slot = this.allocateSlot();
    slot.active = true;
    slot.seq = ++this.spawnSeq;
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.age = 0;
    slot.life = Math.max(0.05, life);
    slot.size = Math.max(0.05, size * this.sizeMultiplier);
    slot.gravity = gravity;
    slot.color.set(colorHex);
  }

  emitBurst(
    x: number,
    y: number,
    z: number,
    colorHex: string,
    count: number,
    speed = 10,
    size = 0.7,
    kind: ParticleKind = 'spark'
  ): void {
    const rawCount = Math.round(count * this.burstMultiplier);
    const actualCount = this.reducedMotion ? Math.min(6, Math.max(1, Math.round(rawCount * 0.45))) : Math.max(1, rawCount);
    const speedMult = this.reducedMotion ? 0.65 : 1;

    for (let i = 0; i < actualCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const elev = Math.random() * 0.9 + 0.2;
      const spd = speed * speedMult * (0.4 + Math.random() * 0.75);
      this.emit(
        x,
        y,
        z,
        Math.cos(a) * spd,
        elev * spd,
        Math.sin(a) * spd,
        kind === 'smoke' ? colorHex : i % 3 === 0 ? '#fde047' : colorHex,
        size * (0.7 + Math.random() * 0.6),
        0.45 + Math.random() * 0.45,
        kind === 'smoke' ? -1.5 : 14,
        kind
      );
    }
  }

  clear(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.pool[i]!.active = false;
    }
    this.additiveLayer.geometry.instanceCount = 0;
    this.smokeLayer.geometry.instanceCount = 0;
    this.additiveLayer.mesh.visible = false;
    this.smokeLayer.mesh.visible = false;
  }

  private writeLayerInstance(
    layer: LayerBuffers,
    index: number,
    p: ParticleSlot,
    renderSize: number,
    alpha: number
  ): void {
    const i3 = index * 3;
    const i4 = index * 4;
    layer.offsets[i3] = p.x;
    layer.offsets[i3 + 1] = p.y;
    layer.offsets[i3 + 2] = p.z;
    layer.colors[i4] = p.color.r;
    layer.colors[i4 + 1] = p.color.g;
    layer.colors[i4 + 2] = p.color.b;
    layer.colors[i4 + 3] = alpha;
    layer.sizes[index] = renderSize;
  }

  update(dt: number): void {
    let addCount = 0;
    let smokeCount = 0;

    for (let i = 0; i < this.budget; i++) {
      const p = this.pool[i]!;
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }

      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const u = Math.max(0, Math.min(1, p.age / p.life));
      const fadeIn = u < 0.1 ? u / 0.1 : 1;

      if (p.kind === 'smoke') {
        const alpha = 0.56 * fadeIn * (1 - u);
        const renderSize = Math.max(0.05, p.size * (0.65 + u * 1.1) * 1.45);
        this.writeLayerInstance(this.smokeLayer, smokeCount++, p, renderSize, alpha);
      } else if (p.kind === 'fire') {
        const fadeOut = Math.pow(1 - u, 1.15);
        const alpha = 0.92 * fadeIn * fadeOut;
        const renderSize = Math.max(0.05, p.size * (0.8 + (1 - u) * 0.55) * 1.5);
        this.writeLayerInstance(this.additiveLayer, addCount++, p, renderSize, alpha);
      } else {
        const fadeOut = Math.pow(1 - u, 1.35);
        const alpha = 0.95 * fadeIn * fadeOut;
        const renderSize = Math.max(0.04, p.size * (1 - u * 0.7) * 1.35);
        this.writeLayerInstance(this.additiveLayer, addCount++, p, renderSize, alpha);
      }
    }

    this.additiveLayer.geometry.instanceCount = addCount;
    this.additiveLayer.mesh.visible = addCount > 0;
    if (addCount > 0) {
      this.additiveLayer.offsetAttr.needsUpdate = true;
      this.additiveLayer.colorAttr.needsUpdate = true;
      this.additiveLayer.sizeAttr.needsUpdate = true;
    }

    this.smokeLayer.geometry.instanceCount = smokeCount;
    this.smokeLayer.mesh.visible = smokeCount > 0;
    if (smokeCount > 0) {
      this.smokeLayer.offsetAttr.needsUpdate = true;
      this.smokeLayer.colorAttr.needsUpdate = true;
      this.smokeLayer.sizeAttr.needsUpdate = true;
    }
  }

  dispose(): void {
    this.scene.remove(this.additiveLayer.mesh);
    this.scene.remove(this.smokeLayer.mesh);
    this.additiveLayer.geometry.dispose();
    this.additiveLayer.material.dispose();
    this.smokeLayer.geometry.dispose();
    this.smokeLayer.material.dispose();
    this.texture.dispose();
  }
}
