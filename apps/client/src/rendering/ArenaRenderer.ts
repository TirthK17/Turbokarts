import * as THREE from 'three';
import {
  DEFAULT_LOADOUT,
  GAME_CONFIG,
  PHYSICS_CONFIG,
  MAPS,
  WEAPONS,
  type ExplosionEvent,
  type GameSettings,
  type KartLoadout,
  type MapDefinition,
  type MapId,
  type MatchSnapshot,
} from '@tka/shared';
import { determineWinners, sortLeaderboard } from '@tka/simulation';
import type { CameraMode } from '../stores/gameStore.js';
import { buildKartVisualRig, disposeKartVisualRig, updateKartVisualRig, type KartVisualRig } from './KartMeshFactory.js';
import { buildMapGroup, createMysteryBoxTexture, type BuiltMapScene } from './MapMeshBuilder.js';
import { ParticleSystem } from './ParticleSystem.js';
import { buildShowroom } from './Showroom.js';
import { KartGroundEffects } from './KartGroundEffects.js';

interface ShockRingVisual {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  maxRadius: number;
}

export class ArenaRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly particles: ParticleSystem;
  private readonly groundEffects = new KartGroundEffects();

  private builtMap: BuiltMapScene | null = null;
  private currentMapId: MapId | null = null;
  private kartRigs = new Map<string, KartVisualRig>();
  private boxCubes: THREE.InstancedMesh;
  private boxRings: THREE.InstancedMesh;
  private boxTransform = new THREE.Object3D();
  private projectileMeshes = new Map<string, THREE.Mesh>();
  private shockRings: ShockRingVisual[] = [];
  private mysteryBoxTex: THREE.CanvasTexture;

  private showroom = buildShowroom();
  private showcaseKart: KartVisualRig | null = null;
  private showcaseAngle = 0.5;
  private cameraEye = new THREE.Vector3(0, 8, -14);
  private cameraTarget = new THREE.Vector3(0, 1.5, 0);
  private shakeIntensity = 0;
  private settings: GameSettings;
  private handleContextLost = (event: Event) => {
    event.preventDefault();
    this.onContextLost?.();
  };
  private onContextLost?: () => void;

  constructor(canvas: HTMLCanvasElement, settings: GameSettings, onContextLost?: () => void) {
    this.settings = settings;
    this.onContextLost = onContextLost;

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: settings.antialiasing,
        powerPreference: 'high-performance',
      });
    } catch {
      throw new Error('WebGL initialization failed. Please enable hardware acceleration or try a modern browser.');
    }

    this.renderer.shadowMap.enabled = settings.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    canvas.addEventListener('webglcontextlost', this.handleContextLost);

    this.camera = new THREE.PerspectiveCamera(settings.fov, 16 / 9, 0.2, 420);

    this.hemiLight = new THREE.HemisphereLight('#def2ff', '#bdc8dc', 2.4);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff7ed', 2.5);
    this.sunLight.position.set(45, 72, 35);
    this.sunLight.castShadow = settings.shadows;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.normalBias = 0.035;
    this.sunLight.shadow.bias = -0.00015;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 210;
    const d = 78;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);
    this.scene.add(this.groundEffects.group);

    this.particles = new ParticleSystem(this.scene);
    this.mysteryBoxTex = createMysteryBoxTexture();
    const capacity = Math.max(...Object.values(MAPS).map(map => map.mysteryBoxes.length));
    this.boxCubes = new THREE.InstancedMesh(new THREE.BoxGeometry(1.55, 1.55, 1.55),
      new THREE.MeshStandardMaterial({ map: this.mysteryBoxTex, roughness: 0.3 }), capacity);
    this.boxRings = new THREE.InstancedMesh(new THREE.RingGeometry(0.95, 1.28, 20),
      new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.65 }), capacity);
    this.boxCubes.castShadow = true;
    for (const mesh of [this.boxCubes, this.boxRings]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    }

    this.scene.add(this.showroom);
    this.scene.background = new THREE.Color('#162940');
    this.applySettings(settings);
  }

  applySettings(settings: GameSettings): void {
    const rebuildMap = this.settings.environmentDetail !== settings.environmentDetail;
    this.settings = settings;
    const dprCap =
      settings.graphicsPreset === 'low'
        ? 0.85
        : settings.graphicsPreset === 'medium'
        ? 1.15
        : 1.5;
    const scale = Math.max(0.5, Math.min(1.5, settings.renderScale));
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap) * scale);
    this.renderer.shadowMap.enabled = settings.shadows && settings.graphicsPreset !== 'low';
    this.sunLight.castShadow = this.renderer.shadowMap.enabled;
    if (rebuildMap && this.currentMapId) {
      const mapId = this.currentMapId;
      this.currentMapId = null;
      this.loadMap(mapId);
    }
    this.camera.fov = settings.fov;
    this.camera.updateProjectionMatrix();
  }

  loadMap(mapId: MapId): void {
    if (this.currentMapId === mapId && this.builtMap) return;
    if (this.builtMap) {
      this.scene.remove(this.builtMap.group);
      this.builtMap.dispose();
    }


    const map = MAPS[mapId];
    this.currentMapId = mapId;
    this.scene.fog = new THREE.Fog(map.fogColor, 95, 270);
    this.sunLight.color.set(map.sunColor);
    this.hemiLight.color.set(map.ambientColor);

    this.builtMap = buildMapGroup(map, this.settings.environmentDetail);
    this.scene.add(this.builtMap.group);


  }

  triggerEvents(events: ExplosionEvent[], map: MapDefinition): void {
    void map;
    for (const ev of events) {
      if (ev.kind === 'elimination' || ev.kind === 'explosion') {
        const count = this.settings.particles === 'low' ? 10 : this.settings.particles === 'medium' ? 20 : 32;
        this.particles.emitBurst(ev.x, ev.y, ev.z, ev.color, count, 14, 0.85);
        this.shakeIntensity = Math.min(1.0, this.shakeIntensity + (ev.kind === 'elimination' ? 0.65 : 0.38));
      } else if (ev.kind === 'frost') {
        this.particles.emitBurst(ev.x, ev.y, ev.z, '#38bdf8', 16, 9, 0.55);
      } else if (ev.kind === 'pickup') {
        this.particles.emitBurst(ev.x, ev.y, ev.z, ev.color, 12, 8, 0.45);
      } else if (ev.kind === 'hit') {
        this.particles.emitBurst(ev.x, ev.y, ev.z, ev.color, 8, 7, 0.4);
      } else if (ev.kind === 'shock_ring') {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.8, 1.35, 32),
          new THREE.MeshBasicMaterial({
            color: ev.color,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.9,
          })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(ev.x, ev.y, ev.z);
        this.scene.add(ring);
        this.shockRings.push({ mesh: ring, age: 0, life: 0.42, maxRadius: ev.radius });
        this.shakeIntensity = Math.min(1.0, this.shakeIntensity + 0.35);
      }
    }
  }

  rotateShowcase(deltaRad: number): void {
    this.showcaseAngle += deltaRad;
  }

  renderShowcase(loadout: KartLoadout, playerName: string, timeSec: number, dt: number, isGarage: boolean): void {
    this.resizeIfNeeded();
    if (this.builtMap) this.builtMap.group.visible = false;
    this.showroom.visible = true;
    this.groundEffects.group.visible = false;
    this.scene.fog = null;
    this.sunLight.color.set('#ffead0');
    this.hemiLight.color.set('#def2ff');

    // Hide arena karts, mystery boxes & projectiles during menu showcase
    for (const rig of this.kartRigs.values()) rig.root.visible = false;
    this.boxCubes.visible = this.boxRings.visible = false;
    for (const p of this.projectileMeshes.values()) p.visible = false;

    const key = JSON.stringify(loadout) + '|' + playerName;
    if (!this.showcaseKart || this.showcaseKart.loadoutKey !== key) {
      if (this.showcaseKart) {
        this.scene.remove(this.showcaseKart.root);
        disposeKartVisualRig(this.showcaseKart);
      }
      this.showcaseKart = buildKartVisualRig(loadout, playerName, true);
      this.showcaseKart.loadoutKey = key;
      this.scene.add(this.showcaseKart.root);
    }

    this.showcaseKart.root.visible = true;
    this.showcaseKart.nameSprite.visible = false;
    const focalX = this.camera.aspect > 1.1 ? 2.1 : 0.2;
    this.showcaseKart.root.position.set(focalX, 4.25, 4.5);
    this.showroom.position.copy(this.showcaseKart.root.position);
    this.showcaseKart.root.rotation.set(0, this.showcaseAngle + (isGarage || this.settings.reducedMotion ? 0.3 : Math.sin(timeSec * 0.27) * 0.45), 0);
    for (const w of this.showcaseKart.wheels) w.rotation.x += dt * 3.5;

    const camDist = this.camera.aspect < 1 ? 6.2 : 4.9;
    const camX = isGarage ? -0.3 : -0.6;
    this.camera.position.set(camX, 6.35, 4.5 + camDist);
    this.camera.lookAt(camX + 0.5, 5.05, 4.5);
    this.animateEnvironment(timeSec, dt);
    this.renderer.render(this.scene, this.camera);
  }

  renderMatch(
    snapshot: MatchSnapshot,
    localId: string,
    cameraMode: CameraMode,
    timeSec: number,
    dt: number,
    braking: boolean
  ): void {
    this.resizeIfNeeded();
    if (this.showroom.visible) {
      this.showroom.visible = false;
      if (this.builtMap) {
        this.builtMap.group.visible = true;
        const map = MAPS[snapshot.mapId];
        this.scene.fog = new THREE.Fog(map.fogColor, 95, 270);
        this.sunLight.color.set(map.sunColor);
        this.hemiLight.color.set(map.ambientColor);
      }
    }
    this.loadMap(snapshot.mapId);
    this.groundEffects.group.visible = true;
    this.groundEffects.update(snapshot, MAPS[snapshot.mapId], dt, this.settings.particles !== 'low');
    if (this.showcaseKart) this.showcaseKart.root.visible = false;

    let visible = 0;
    for (const box of snapshot.boxes) {
      if (!box.active) continue;
      const transform = this.boxTransform;
      const y = box.y + Math.sin(timeSec * 3.2 + box.id) * 0.24;
      transform.position.set(box.x, y, box.z);
      transform.rotation.set(Math.sin(timeSec * 1.4 + box.id) * 0.15, timeSec * 1.8 + box.id * 0.3, 0);
      transform.updateMatrix();
      this.boxCubes.setMatrixAt(visible, transform.matrix);
      transform.position.y -= 0.9;
      transform.rotation.set(-Math.PI / 2, 0, 0);
      transform.updateMatrix();
      this.boxRings.setMatrixAt(visible++, transform.matrix);
    }
    this.boxCubes.visible = true;
    this.boxRings.visible = this.settings.bloom;
    this.boxCubes.count = this.boxRings.count = visible;
    this.boxCubes.instanceMatrix.needsUpdate = this.boxRings.instanceMatrix.needsUpdate = true;

    // 2. Sync Kart Rigs
    const seenKarts = new Set<string>();
    let localKartSnap = null;
    for (const ks of snapshot.karts) {
      seenKarts.add(ks.id);
      if (ks.id === localId) localKartSnap = ks;
      let rig = this.kartRigs.get(ks.id);
      const lKey = JSON.stringify(ks.loadout) + '|' + ks.name;
      if (!rig || rig.loadoutKey !== lKey) {
        if (rig) {
          this.scene.remove(rig.root);
          disposeKartVisualRig(rig);
        }
        rig = buildKartVisualRig(ks.loadout ?? DEFAULT_LOADOUT, ks.name, ks.id === localId);
        rig.loadoutKey = lKey;
        this.scene.add(rig.root);
        this.kartRigs.set(ks.id, rig);
      }
      // Hide local player's overhead nameplate so center screen stays clear; show for all opponents
      rig.nameSprite.visible = ks.id !== localId;
      updateKartVisualRig(rig, ks, ks.id === localId, timeSec, ks.id === localId && braking, this.settings.reducedMotion);

      // Drift smoke & boost trails
      if (ks.alive && this.settings.particles !== 'low') {
        const s = Math.sin(ks.yaw);
        const c = Math.cos(ks.yaw);
        if (ks.drifting && Math.random() < 0.65) {
          this.particles.emit(
            ks.x - s * 1.1 + c * (Math.random() > 0.5 ? 0.85 : -0.85),
            ks.y + 0.25,
            ks.z - c * 1.1 - s * (Math.random() > 0.5 ? 0.85 : -0.85),
            (Math.random() - 0.5) * 2,
            1.4,
            (Math.random() - 0.5) * 2,
            ks.driftCharge >= PHYSICS_CONFIG.driftChargeTier2 ? '#ffac45' :
              ks.driftCharge >= PHYSICS_CONFIG.driftChargeTier1 ? '#67e8ff' : '#e0e9ef',
            0.42,
            0.38,
            2
          );
        }
        if (ks.boosting && Math.random() < 0.7) {
          this.particles.emit(
            ks.x - s * 1.6,
            ks.y + 0.6,
            ks.z - c * 1.6,
            -s * 4,
            0.8,
            -c * 4,
            '#22d3ee',
            0.35,
            0.25,
            0
          );
        }
      }
    }
    for (const [kid, rig] of this.kartRigs.entries()) {
      if (!seenKarts.has(kid)) {
        this.scene.remove(rig.root);
        disposeKartVisualRig(rig);
        this.kartRigs.delete(kid);
      }
    }

    // 3. Sync Projectiles & Mines
    const seenProj = new Set<string>();
    for (const p of snapshot.projectiles) {
      seenProj.add(p.id);
      let mesh = this.projectileMeshes.get(p.id);
      if (!mesh) {
        const def = WEAPONS[p.weaponId];
        const geo =
          p.weaponId === 'turbo_rocket'
            ? new THREE.CylinderGeometry(0.24, 0.32, 1.3, 10)
            : p.weaponId === 'pop_mine'
            ? new THREE.CylinderGeometry(0.85, 0.95, 0.35, 12)
            : new THREE.SphereGeometry(p.radius * 0.75, 12, 10);
        const mat = new THREE.MeshStandardMaterial({
          color: def.color,
          emissive: def.color,
          emissiveIntensity: 0.7,
          roughness: 0.25,
        });
        mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        this.scene.add(mesh);
        this.projectileMeshes.set(p.id, mesh);
      }
      mesh.visible = true;
      mesh.position.set(p.x, p.y, p.z);
      if (p.weaponId === 'turbo_rocket') {
        mesh.rotation.set(Math.PI / 2, Math.atan2(p.vx, p.vz), 0);
      } else if (p.weaponId === 'pop_mine') {
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = p.armed ? 0.5 + 0.5 * Math.sin(timeSec * 14) : 0.15;
      } else {
        mesh.rotation.y += dt * 6;
      }
    }
    for (const [pid, mesh] of this.projectileMeshes.entries()) {
      if (!seenProj.has(pid)) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        this.projectileMeshes.delete(pid);
      }
    }

    // 4. Third-Person Chase Camera
    const targetKart = localKartSnap ?? snapshot.karts[0] ?? null;
    if (snapshot.phase === 'celebration' || snapshot.phase === 'results') {
      const winners = determineWinners(sortLeaderboard(snapshot.karts));
      const winner = winners.find(k => k.id === localId) ?? winners[0];
      const rig = winner && this.kartRigs.get(winner.id);
      if (winner && rig) {
        const t = GAME_CONFIG.celebrationSec - snapshot.phaseTimerSec;
        const motion = snapshot.phase === 'celebration' && !this.settings.reducedMotion;
        rig.root.visible = true;
        rig.root.rotation.y = winner.yaw + (motion && winner.loadout.victoryPose === 'spin_jump' ? t * 3 : 0);
        if (motion) {
          const wave = Math.sin(t * 6);
          rig.root.position.y += Math.abs(wave) * 0.38;
          rig.bodyGroup.rotation.z = winner.loadout.victoryPose === 'confetti_wave' ? wave * 0.32 : 0;
          rig.bodyGroup.rotation.x = winner.loadout.victoryPose === 'fist_pump' ? -Math.abs(wave) * 0.42 : 0;
        }
        const angle = winner.yaw + 0.65;
        this.camera.position.set(winner.x + Math.sin(angle) * 5, winner.y + 2.4, winner.z + Math.cos(angle) * 5);
        this.camera.lookAt(winner.x, winner.y + 1, winner.z);
      }
    } else if (targetKart) {
      this.updateChaseCamera(targetKart, MAPS[snapshot.mapId], cameraMode, dt);
    }

    this.animateEnvironment(timeSec, dt);
    this.renderer.render(this.scene, this.camera);
  }

  private updateChaseCamera(
    k: NonNullable<MatchSnapshot['karts'][number]>,
    map: MapDefinition,
    mode: CameraMode,
    dt: number
  ): void {
    const s = Math.sin(k.yaw);
    const c = Math.cos(k.yaw);
    const distBase = mode === 'hood' ? -0.4 : mode === 'far' ? this.settings.cameraDistance * 1.32 : this.settings.cameraDistance;
    const heightBase = mode === 'hood' ? 1.65 : mode === 'far' ? this.settings.cameraHeight * 1.25 : this.settings.cameraHeight;

    const desiredX = k.x - s * (distBase + k.speed * 0.08);
    let desiredY = k.y + heightBase + k.speed * 0.03;
    const desiredZ = k.z - c * (distBase + k.speed * 0.08);

    // Clamp inside outer walls and lift above tall obstacles so camera avoids clipping
    const clampedX = Math.max(-map.halfX + 1.4, Math.min(map.halfX - 1.4, desiredX));
    const clampedZ = Math.max(-map.halfZ + 1.4, Math.min(map.halfZ - 1.4, desiredZ));
    if (mode !== 'hood') {
      for (const o of map.obstacles) {
        if (Math.abs(clampedX - o.x) < o.hx + 1.2 && Math.abs(clampedZ - o.z) < o.hz + 1.2) {
          desiredY = Math.max(desiredY, o.y + o.hy + 2.2);
        }
      }
    }

    const lookAhead = mode === 'hood' ? 14 : 4.5 + k.speed * 0.14;
    const desiredLook = new THREE.Vector3(k.x + s * lookAhead, k.y + 1.35, k.z + c * lookAhead);
    const desiredEye = new THREE.Vector3(clampedX, desiredY, clampedZ);

    const smooth = this.settings.cameraSmoothing;
    const posRate = 1 - Math.exp(-8.5 * smooth * dt);
    const lookRate = 1 - Math.exp(-12 * smooth * dt);

    this.cameraEye.lerp(desiredEye, posRate);
    this.cameraTarget.lerp(desiredLook, lookRate);

    let shakeX = 0;
    let shakeY = 0;
    if (this.settings.cameraShake && !this.settings.reducedMotion && this.shakeIntensity > 0.01) {
      shakeX = (Math.random() - 0.5) * this.shakeIntensity * 0.55;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity * 0.45;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.4);
    } else {
      this.shakeIntensity = 0;
    }

    const targetFov = this.settings.fov + (k.boosting || k.turboRushTimer > 0 ? 9 : Math.min(5, k.speed * 0.15));
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-6 * dt));
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.set(this.cameraEye.x + shakeX, this.cameraEye.y + shakeY, this.cameraEye.z);
    this.camera.lookAt(this.cameraTarget);
  }

  private animateEnvironment(timeSec: number, dt: number): void {
    this.particles.update(dt);
    if (this.builtMap) {
      for (const bt of this.builtMap.boostTextures) {
        bt.offset.y = -(timeSec * 1.8) % 1;
      }
      if (this.builtMap.waterMesh && this.settings.waterQuality === 'high') {
        this.builtMap.waterMesh.position.y = (this.builtMap.waterMesh.userData.baseY as number) +
          (this.settings.reducedMotion ? 0 : Math.sin(timeSec * 1.4) * 0.08);
      }
    }
    for (let i = this.shockRings.length - 1; i >= 0; i--) {
      const sr = this.shockRings[i]!;
      sr.age += dt;
      if (sr.age >= sr.life) {
        this.scene.remove(sr.mesh);
        sr.mesh.geometry.dispose();
        (sr.mesh.material as THREE.Material).dispose();
        this.shockRings.splice(i, 1);
        continue;
      }
      const u = sr.age / sr.life;
      sr.mesh.scale.setScalar(1 + u * sr.maxRadius);
      (sr.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - u;
    }
  }

  private resizeIfNeeded(): void {
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    const pr = this.renderer.getPixelRatio();
    if (Math.abs(canvas.width - Math.round(w * pr)) > 1 || Math.abs(canvas.height - Math.round(h * pr)) > 1) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / Math.max(1, h);
      this.camera.updateProjectionMatrix();
    }
  }

  dispose(): void {
    if (this.builtMap) this.builtMap.dispose();
    if (this.showcaseKart) disposeKartVisualRig(this.showcaseKart);
    for (const r of this.kartRigs.values()) disposeKartVisualRig(r);
    for (const p of this.projectileMeshes.values()) {
      p.geometry.dispose();
      (p.material as THREE.Material).dispose();
    }
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    for (const mesh of [this.boxCubes, this.boxRings]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
    for (const { mesh } of this.shockRings) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.showroom.traverse(node => {
      if (node instanceof THREE.InstancedMesh) node.dispose();
      if (node instanceof THREE.Mesh) { node.geometry.dispose(); node.material.dispose(); }
    });
    this.sunLight.shadow.dispose();
    this.particles.dispose();
    this.groundEffects.dispose();
    this.mysteryBoxTex.dispose();
    this.renderer.dispose();
  }
}
