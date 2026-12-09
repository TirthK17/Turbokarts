import * as THREE from 'three';
import { GAME_CONFIG, type MapDefinition, type MatchSnapshot } from '@tka/shared';
import { sampleGroundHeight } from '@tka/simulation';

export interface ShadowFallbackContext {
  shadowsEnabled: boolean;
  centerX: number;
  centerZ: number;
  frustumHalf: number;
}

/** Bounded visual pools: no simulation state and no allocations per tire mark. */
export class KartGroundEffects {
  readonly group = new THREE.Group();
  private readonly transform = new THREE.Object3D();
  private readonly shadowTexture: THREE.CanvasTexture;
  private readonly shadows: THREE.InstancedMesh;
  private readonly propShadows: THREE.InstancedMesh;
  private readonly trails: THREE.InstancedMesh;
  private readonly marks = Array.from({ length: 240 }, () => ({ x: 0, y: 0, z: 0, yaw: 0, age: 5, length: 0 }));
  private cursor = 0;
  private elapsed = 0;
  private mapId = '';
  private propShadowCount = 0;

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(14,22,40,0.52)');
    gradient.addColorStop(0.55, 'rgba(14,22,40,0.26)');
    gradient.addColorStop(1, 'rgba(14,22,40,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    this.shadowTexture = new THREE.CanvasTexture(canvas);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTexture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const planeGeo = new THREE.PlaneGeometry(1, 1);
    this.shadows = new THREE.InstancedMesh(planeGeo, shadowMat, GAME_CONFIG.maxPlayers);
    this.propShadows = new THREE.InstancedMesh(planeGeo, shadowMat, 96);
    this.trails = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: '#26364c',
        transparent: true,
        opacity: 0.23,
        depthWrite: false,
      }),
      this.marks.length
    );
    for (const mesh of [this.shadows, this.propShadows, this.trails]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
    }
  }

  setMapStaticShadows(map: MapDefinition): void {
    const t = this.transform;
    let idx = 0;
    for (const o of map.obstacles) {
      if (idx >= 96) break;
      const gY = Math.max(0, o.y);
      t.position.set(o.x, gY + 0.025, o.z);
      t.rotation.set(-Math.PI / 2, 0, 0);
      t.scale.set(o.hx * 2.55, o.hz * 2.55, 1);
      t.updateMatrix();
      this.propShadows.setMatrixAt(idx++, t.matrix);
    }
    for (const p of map.props) {
      if (idx >= 96) break;
      if (p.kind !== 'palm' && p.kind !== 'pine' && p.kind !== 'cactus' && p.kind !== 'lollipop' && p.kind !== 'candy_cane') {
        continue;
      }
      if (Math.abs(p.x) > map.halfX + 25 || Math.abs(p.z) > map.halfZ + 25) continue;
      t.position.set(p.x, Math.max(0, p.y) + 0.025, p.z);
      t.rotation.set(-Math.PI / 2, 0, p.yaw);
      t.scale.setScalar(3.4 * p.scale);
      t.updateMatrix();
      this.propShadows.setMatrixAt(idx++, t.matrix);
    }
    this.propShadowCount = idx;
    this.propShadows.count = idx;
    this.propShadows.instanceMatrix.needsUpdate = true;
  }

  update(
    snapshot: MatchSnapshot,
    map: MapDefinition,
    dt: number,
    trailBudget: number | boolean,
    shadowContext?: ShadowFallbackContext
  ): void {
    const maxTrails =
      typeof trailBudget === 'boolean'
        ? trailBudget
          ? this.marks.length
          : 0
        : Math.max(0, Math.min(this.marks.length, Math.round(trailBudget)));
    const trailsEnabled = maxTrails > 0;
    if (this.mapId !== map.id || snapshot.phase === 'countdown') {
      if (this.mapId !== map.id) {
        this.setMapStaticShadows(map);
      }
      this.mapId = map.id;
      for (const mark of this.marks) mark.age = 5;
    }

    const shadowsEnabled = shadowContext?.shadowsEnabled ?? false;
    this.propShadows.visible = !shadowsEnabled && this.propShadowCount > 0;

    this.elapsed += dt;
    const stamp = this.elapsed >= 0.055;
    if (stamp) this.elapsed = 0;
    let count = 0;
    const frustumHalf = shadowContext?.frustumHalf ?? 0;
    const cx = shadowContext?.centerX ?? 0;
    const cz = shadowContext?.centerZ ?? 0;

    for (const kart of snapshot.karts) {
      if (!kart.alive) continue;
      const ground = sampleGroundHeight(map, kart.x, kart.y, kart.z);
      const altitude = Math.max(0, kart.y - ground.height);
      const outsideFrustum =
        !shadowsEnabled ||
        frustumHalf <= 0 ||
        Math.abs(kart.x - cx) > frustumHalf * 0.9 ||
        Math.abs(kart.z - cz) > frustumHalf * 0.9;
      const blobScale = outsideFrustum ? 1.15 : 0.92;
      const t = this.transform;
      t.position.set(kart.x, ground.height + 0.025, kart.z);
      t.rotation.set(-Math.PI / 2, 0, -kart.yaw);
      const scale = Math.max(0.45, 1 - altitude * 0.08) * blobScale;
      t.scale.set(3.5 * scale, 4.1 * scale, 1);
      t.updateMatrix();
      this.shadows.setMatrixAt(count++, t.matrix);
      if (stamp && trailsEnabled && kart.grounded && kart.drifting && kart.speed > 7 && !ground.surface) {
        for (const side of [-1, 1]) {
          const mark = this.marks[this.cursor++ % maxTrails]!;
          mark.x = kart.x - Math.sin(kart.yaw) * 0.85 + Math.cos(kart.yaw) * side;
          mark.z = kart.z - Math.cos(kart.yaw) * 0.85 - Math.sin(kart.yaw) * side;
          mark.y = ground.height + 0.018;
          mark.yaw = kart.yaw;
          mark.age = 0;
          mark.length = Math.min(1.7, kart.speed * 0.065);
        }
      }
    }
    this.shadows.count = count;
    this.shadows.instanceMatrix.needsUpdate = true;
    let visible = 0;
    for (let i = 0; i < this.marks.length; i++) {
      const mark = this.marks[i]!;
      mark.age += dt;
      if (i >= maxTrails || mark.age >= 4 || !trailsEnabled) continue;
      const t = this.transform;
      t.position.set(mark.x, mark.y, mark.z);
      t.rotation.set(-Math.PI / 2, 0, -mark.yaw);
      t.scale.set(0.26 * Math.min(1, 4 - mark.age), mark.length, 1);
      t.updateMatrix();
      this.trails.setMatrixAt(visible++, t.matrix);
    }
    this.trails.count = visible;
    this.trails.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.shadowTexture.dispose();
    const seenGeos = new Set<THREE.BufferGeometry>();
    const seenMats = new Set<THREE.Material>();
    for (const mesh of [this.shadows, this.propShadows, this.trails]) {
      if (!seenGeos.has(mesh.geometry)) {
        seenGeos.add(mesh.geometry);
        mesh.geometry.dispose();
      }
      const mat = mesh.material as THREE.Material;
      if (!seenMats.has(mat)) {
        seenMats.add(mat);
        mat.dispose();
      }
      mesh.dispose();
    }
  }
}
