import * as THREE from 'three';

interface ParticleSlot {
  active: boolean;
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

export class ParticleSystem {
  readonly capacity = 1200;
  private activeBudget = 800;
  private readonly mesh: THREE.InstancedMesh;
  private readonly pool: ParticleSlot[] = [];
  private readonly dummy = new THREE.Object3D();
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.DodecahedronGeometry(0.45, 0);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    const zeroColor = new THREE.Color('#ffffff');
    for (let i = 0; i < this.capacity; i++) {
      this.pool.push({
        active: false,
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
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, zeroColor);
    }
    scene.add(this.mesh);
  }

  setBudget(budget: number): void {
    const next = Math.max(0, Math.min(this.capacity, Math.round(budget)));
    if (next === this.activeBudget) return;
    this.activeBudget = next;
    if (this.cursor >= next && next > 0) this.cursor = 0;
    let cleared = false;
    for (let i = next; i < this.capacity; i++) {
      const p = this.pool[i]!;
      if (p.active) {
        p.active = false;
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        cleared = true;
      }
    }
    if (cleared) this.mesh.instanceMatrix.needsUpdate = true;
  }

  getBudget(): number {
    return this.activeBudget;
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
    gravity = 8
  ): void {
    if (this.activeBudget <= 0) return;
    const slot = this.pool[this.cursor]!;
    this.cursor = (this.cursor + 1) % this.activeBudget;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.age = 0;
    slot.life = life;
    slot.size = size;
    slot.gravity = gravity;
    slot.color.set(colorHex);
  }

  emitBurst(x: number, y: number, z: number, colorHex: string, count: number, speed = 10, size = 0.7): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const elev = Math.random() * 0.9 + 0.2;
      const spd = speed * (0.4 + Math.random() * 0.75);
      this.emit(
        x,
        y,
        z,
        Math.cos(a) * spd,
        elev * spd,
        Math.sin(a) * spd,
        i % 3 === 0 ? '#fde047' : colorHex,
        size * (0.7 + Math.random() * 0.6),
        0.45 + Math.random() * 0.45,
        14
      );
    }
  }

  update(dt: number): void {
    let anyDirty = false;
    for (let i = 0; i < this.activeBudget; i++) {
      const p = this.pool[i]!;
      if (!p.active) continue;
      anyDirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const scale = p.size * (1 - p.age / p.life);
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.age * 4, p.age * 3, 0);
      this.dummy.scale.setScalar(Math.max(0.01, scale));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, p.color);
    }
    if (anyDirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
