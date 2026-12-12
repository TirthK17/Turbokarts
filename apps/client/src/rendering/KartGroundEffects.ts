import * as THREE from 'three';
import { GAME_CONFIG, type MapDefinition, type MatchSnapshot } from '@tka/shared';
import { sampleGroundHeight } from '@tka/simulation';

/** Bounded visual pools: no simulation state and no allocations per tire mark. */
export class KartGroundEffects {
  readonly group = new THREE.Group();
  private readonly transform = new THREE.Object3D();
  private readonly shadowTexture: THREE.CanvasTexture;
  private readonly shadows: THREE.InstancedMesh;
  private readonly trails: THREE.InstancedMesh;
  private readonly marks = Array.from({ length: 240 }, () => ({ x: 0, y: 0, z: 0, yaw: 0, age: 5, length: 0 }));
  private cursor = 0;
  private elapsed = 0;
  private mapId = '';

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(14,22,40,0.48)');
    gradient.addColorStop(0.55, 'rgba(14,22,40,0.25)');
    gradient.addColorStop(1, 'rgba(14,22,40,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    this.shadowTexture = new THREE.CanvasTexture(canvas);
    this.shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: this.shadowTexture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    }), GAME_CONFIG.maxPlayers);
    this.trails = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      color: '#26364c', transparent: true, opacity: 0.23, depthWrite: false,
    }), this.marks.length);
    for (const mesh of [this.shadows, this.trails]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
    }
  }

  update(
    snapshot: MatchSnapshot,
    map: MapDefinition,
    dt: number,
    trailsEnabled: boolean,
    directionalShadowFocus: { x: number; z: number; halfExtent: number } | null = null
  ): void {
    if (this.mapId !== map.id || snapshot.phase === 'countdown') {
      this.mapId = map.id;
      for (const mark of this.marks) mark.age = 5;
    }
    this.elapsed += dt;
    const stamp = this.elapsed >= 0.055;
    if (stamp) this.elapsed = 0;
    let count = 0;
    for (const kart of snapshot.karts) {
      if (!kart.alive) continue;
      const insideDirectional =
        directionalShadowFocus !== null &&
        Math.abs(kart.x - directionalShadowFocus.x) <= directionalShadowFocus.halfExtent - 3 &&
        Math.abs(kart.z - directionalShadowFocus.z) <= directionalShadowFocus.halfExtent - 3;
      const wantTrail = stamp && trailsEnabled && kart.grounded && kart.drifting && kart.speed > 7;
      if (insideDirectional && !wantTrail) continue;
      const ground = sampleGroundHeight(map, kart.x, kart.y, kart.z);
      if (!insideDirectional) {
        const altitude = Math.max(0, kart.y - ground.height);
        const t = this.transform;
        t.position.set(kart.x, ground.height + 0.025, kart.z);
        t.rotation.set(-Math.PI / 2, 0, -kart.yaw);
        const scale = Math.max(0.45, 1 - altitude * 0.08);
        t.scale.set(3.5 * scale, 4.1 * scale, 1);
        t.updateMatrix();
        this.shadows.setMatrixAt(count++, t.matrix);
      }
      if (wantTrail && !ground.surface) {
        for (const side of [-1, 1]) {
          const mark = this.marks[this.cursor++ % this.marks.length]!;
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
    this.shadows.visible = count > 0;
    if (count > 0) this.shadows.instanceMatrix.needsUpdate = true;
    let visible = 0;
    for (const mark of this.marks) {
      mark.age += dt;
      if (mark.age >= 4 || !trailsEnabled) continue;
      const t = this.transform;
      t.position.set(mark.x, mark.y, mark.z);
      t.rotation.set(-Math.PI / 2, 0, -mark.yaw);
      t.scale.set(0.26 * Math.min(1, 4 - mark.age), mark.length, 1);
      t.updateMatrix();
      this.trails.setMatrixAt(visible++, t.matrix);
    }
    this.trails.count = visible;
    this.trails.visible = visible > 0;
    if (visible > 0) this.trails.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.shadowTexture.dispose();
    for (const mesh of [this.shadows, this.trails]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }
}
