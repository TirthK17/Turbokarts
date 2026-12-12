import * as THREE from 'three';
import {
  DEFAULT_LOADOUT,
  GAME_CONFIG,
  PHYSICS_CONFIG,
  MAPS,
  type ExplosionEvent,
  type GameSettings,
  type KartLoadout,
  type MapDefinition,
  type MapId,
  type MatchSnapshot,
} from '@tka/shared';
import { determineWinners, sampleGroundHeight, sortLeaderboard } from '@tka/simulation';
import type { CameraMode } from '../stores/gameStore.js';
import { buildKartVisualRig, disposeKartVisualRig, updateKartVisualRig, type KartVisualRig } from './KartMeshFactory.js';
import { buildMapGroup, createMysteryBoxTexture, type BuiltMapScene } from './MapMeshBuilder.js';
import { ParticleSystem } from './ParticleSystem.js';
import { AdaptiveResolution } from './AdaptiveResolution.js';
import { GlowPass, getGlowConfigForMap } from './GlowPass.js';
import { buildShowroom } from './Showroom.js';
import { KartGroundEffects } from './KartGroundEffects.js';
import { WeaponVisualPool } from './WeaponVisuals.js';
import { getRenderPixelRatio, getRenderTier } from '../utils/settingsHelpers.js';

const SHADOW_HALF_EXTENT = 24; // 48m x 48m tight frustum around focus kart
const SUN_OFFSET = new THREE.Vector3(45, 72, 35);
const SHADOW_Z_AXIS = SUN_OFFSET.clone().normalize();
const SHADOW_X_AXIS = new THREE.Vector3(0, 1, 0).cross(SHADOW_Z_AXIS).normalize();
const SHADOW_Y_AXIS = new THREE.Vector3().crossVectors(SHADOW_Z_AXIS, SHADOW_X_AXIS);
const SHADOW_FOCUS_TMP = new THREE.Vector3();

/** Snaps shadow frustum center to texel grid steps in light space to prevent shadow shimmer. */
export function computeTexelSnappedShadowTarget(
  focusX: number,
  focusZ: number,
  frustumHalfExtent: number,
  shadowMapSize: number,
  outTarget: THREE.Vector3
): THREE.Vector3 {
  const safeSize = Math.max(1, shadowMapSize);
  const worldUnitsPerTexel = (frustumHalfExtent * 2) / safeSize;
  SHADOW_FOCUS_TMP.set(focusX, 0, focusZ);
  const px = SHADOW_FOCUS_TMP.dot(SHADOW_X_AXIS);
  const py = SHADOW_FOCUS_TMP.dot(SHADOW_Y_AXIS);
  const snappedX = Math.round(px / worldUnitsPerTexel) * worldUnitsPerTexel;
  const snappedY = Math.round(py / worldUnitsPerTexel) * worldUnitsPerTexel;
  outTarget
    .set(0, 0, 0)
    .addScaledVector(SHADOW_X_AXIS, snappedX)
    .addScaledVector(SHADOW_Y_AXIS, snappedY);
  return outTarget;
}

function sameLoadoutFields(a: KartLoadout | null, b: KartLoadout): boolean {
  if (a === b) return true;
  if (!a) return false;
  return (
    a.driver === b.driver &&
    a.chassis === b.chassis &&
    a.wheels === b.wheels &&
    a.decal === b.decal &&
    a.accessory === b.accessory &&
    a.exhaust === b.exhaust &&
    a.bodyColor === b.bodyColor &&
    a.accentColor === b.accentColor &&
    a.helmet === b.helmet &&
    a.victoryPose === b.victoryPose
  );
}

interface ShockRingVisual {
  group: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  arcMesh: THREE.Mesh;
  arcMat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  maxRadius: number;
}

interface GroundScorch {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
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
  private readonly weaponVisuals: WeaponVisualPool;
  private readonly sharedRingGeo = new THREE.RingGeometry(0.8, 1.25, 32);
  private readonly sharedArcGeo = new THREE.TorusGeometry(1.05, 0.045, 5, 14);
  private readonly sharedScorchGeo = new THREE.CircleGeometry(1.0, 20);
  private readonly adaptiveRes = new AdaptiveResolution();
  private readonly seenKarts = new Set<string>();
  private readonly tmpDesiredLook = new THREE.Vector3();
  private readonly tmpDesiredEye = new THREE.Vector3();
  private shockRings: ShockRingVisual[] = [];
  private scorches: GroundScorch[] = [];
  private mysteryBoxTex: THREE.CanvasTexture;
  private glowPass: GlowPass | null = null;
  private glowDisabledByPerf = false;
  private currentShadowMapSize = 1024;
  private readonly shadowFocus = { x: 0, z: 0, halfExtent: SHADOW_HALF_EXTENT };
  private readonly snappedShadowTarget = new THREE.Vector3();
  private lastFrameDrawCalls = 0;
  private lastFrameTriangles = 0;
  private lastAppliedPixelRatio = -1;
  private lastViewportW = 0;
  private lastViewportH = 0;
  private lastDevicePixelRatio = 1;

  private showroom = buildShowroom();
  private showcaseKart: KartVisualRig | null = null;
  private showcaseAngle = 0.5;
  private lastShowcaseKey = '';
  private renderedFrames = 0;
  private cameraEye = new THREE.Vector3(0, 8, -14);
  private cameraTarget = new THREE.Vector3(0, 1.5, 0);
  private shakeIntensity = 0;
  private settings: GameSettings;
  private contextLost = false;
  private handleContextLost = (event: Event) => {
    event.preventDefault();
    this.contextLost = true;
    this.adaptiveRes.suspend();
    this.onContextLost?.();
  };
  private handleContextRestored = () => {
    this.contextLost = false;
    this.adaptiveRes.suspend();
    this.lastShowcaseKey = '';
    this.lastAppliedPixelRatio = -1;
    this.glowDisabledByPerf = false;
    this.sunLight.shadow.needsUpdate = true;
    this.applySettings(this.settings);
    this.onContextRestored?.();
  };
  private handleWindowResize = () => {
    this.lastShowcaseKey = '';
    this.adaptiveRes.suspend();
    this.resizeIfNeeded();
  };
  private onContextLost?: () => void;
  private onContextRestored?: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    settings: GameSettings,
    onContextLost?: () => void,
    onContextRestored?: () => void
  ) {
    this.settings = settings;
    this.onContextLost = onContextLost;
    this.onContextRestored = onContextRestored;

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
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.handleWindowResize);
      window.addEventListener('orientationchange', this.handleWindowResize);
    }

    this.camera = new THREE.PerspectiveCamera(settings.fov, 16 / 9, 0.2, 420);

    this.hemiLight = new THREE.HemisphereLight('#e3f3ff', '#9293a8', 1.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff7ed', 2.5);
    this.sunLight.position.copy(SUN_OFFSET);
    this.sunLight.castShadow = settings.shadows;
    this.sunLight.shadow.mapSize.set(this.currentShadowMapSize, this.currentShadowMapSize);
    this.sunLight.shadow.normalBias = 0.04;
    this.sunLight.shadow.bias = -0.0002;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 190;
    this.sunLight.shadow.camera.left = -SHADOW_HALF_EXTENT;
    this.sunLight.shadow.camera.right = SHADOW_HALF_EXTENT;
    this.sunLight.shadow.camera.top = SHADOW_HALF_EXTENT;
    this.sunLight.shadow.camera.bottom = -SHADOW_HALF_EXTENT;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
    this.scene.add(this.groundEffects.group);

    this.particles = new ParticleSystem(this.scene);
    this.weaponVisuals = new WeaponVisualPool(this.scene);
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

  private isAdaptiveActive(): boolean {
    return this.settings.graphicsPreset === 'auto' || this.settings.adaptiveResolution;
  }

  onVisibilityChange(hidden: boolean): void {
    if (hidden) this.adaptiveRes.suspend();
    else this.adaptiveRes.suspend();
  }

  private applyEffectivePixelRatio(): void {
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const scale = this.isAdaptiveActive() ? this.adaptiveRes.scale : 1;
    const nextPr = getRenderPixelRatio(this.settings, dpr, scale);
    if (Math.abs(nextPr - this.lastAppliedPixelRatio) > 0.005) {
      this.lastAppliedPixelRatio = nextPr;
      this.renderer.setPixelRatio(nextPr);
    }
  }

  private shouldUseGlowPass(): boolean {
    const tier = getRenderTier(this.settings);
    const tierAllowsGlow = tier === 'high' || tier === 'ultra' || this.settings.graphicsPreset === 'custom';
    return tierAllowsGlow && this.settings.bloom && !this.glowDisabledByPerf;
  }

  private syncGlowPass(): void {
    if (!this.shouldUseGlowPass()) {
      if (this.glowPass) {
        this.glowPass.dispose();
        this.glowPass = null;
      }
      return;
    }
    if (!this.glowPass) {
      this.glowPass = new GlowPass(this.renderer, this.settings.antialiasing);
    }
    if (!this.glowPass.isSupported()) {
      this.glowDisabledByPerf = true;
      this.glowPass.dispose();
      this.glowPass = null;
    }
  }

  private renderSceneWithOptionalGlow(isShowcase: boolean): void {
    const budgetMs = this.settings.fpsLimit > 0 ? 1000 / this.settings.fpsLimit : 1000 / 60;
    const glowOverloaded =
      this.adaptiveRes.overloadedAtFloor ||
      (this.adaptiveRes.scale <= 0.75 && this.adaptiveRes.averageMs > budgetMs * 1.15);
    if (this.isAdaptiveActive() && glowOverloaded && !this.glowDisabledByPerf) {
      this.glowDisabledByPerf = true;
      if (this.glowPass) {
        this.glowPass.dispose();
        this.glowPass = null;
      }
      console.warn('[ArenaRenderer] Adaptive resolution detected sustained GPU load; disabling GlowPass fallback.');
    }
    this.syncGlowPass();
    if (this.glowPass && this.shouldUseGlowPass()) {
      if (isShowcase) {
        this.glowPass.setStrengthAndThreshold(0.42, 1.04);
      } else {
        const cfg = getGlowConfigForMap(this.currentMapId);
        this.glowPass.setStrengthAndThreshold(cfg.strength, cfg.threshold);
      }
      if (this.glowPass.render(this.scene, this.camera, this.settings.antialiasing)) {
        this.lastFrameDrawCalls = this.glowPass.lastDrawCalls;
        this.lastFrameTriangles = this.glowPass.lastTriangles;
        return;
      }
    }
    this.renderer.render(this.scene, this.camera);
    this.lastFrameDrawCalls = this.renderer.info.render.calls;
    this.lastFrameTriangles = this.renderer.info.render.triangles;
  }

  applySettings(settings: GameSettings): void {
    const prev = this.settings;
    const rebuildMap =
      prev.environmentDetail !== settings.environmentDetail ||
      (prev.graphicsPreset !== settings.graphicsPreset &&
        (getRenderTier(prev) === 'high' || getRenderTier(settings) === 'high'));
    const prevAdaptive = this.isAdaptiveActive();
    const presetChanged = prev.graphicsPreset !== settings.graphicsPreset;
    const visualChanged =
      presetChanged ||
      prev.renderScale !== settings.renderScale ||
      prev.adaptiveResolution !== settings.adaptiveResolution ||
      prev.fov !== settings.fov ||
      prev.shadows !== settings.shadows ||
      prev.bloom !== settings.bloom ||
      prev.particles !== settings.particles ||
      prev.waterQuality !== settings.waterQuality ||
      prev.environmentDetail !== settings.environmentDetail ||
      prev.reducedMotion !== settings.reducedMotion;
    this.settings = settings;
    const tier = getRenderTier(settings);
    const nextAdaptive = this.isAdaptiveActive();
    if (!nextAdaptive) {
      this.adaptiveRes.reset();
    } else if (!prevAdaptive || presetChanged) {
      this.adaptiveRes.suspend();
    }
    if (presetChanged || prev.bloom !== settings.bloom || !settings.adaptiveResolution) {
      this.glowDisabledByPerf = false;
    }
    if (visualChanged) {
      this.lastShowcaseKey = '';
    }
    this.particles.setQuality(
      settings.graphicsPreset === 'custom' ? settings.particles : tier,
      settings.reducedMotion
    );
    this.applyEffectivePixelRatio();
    this.resizeIfNeeded();
    this.syncGlowPass();
    this.renderer.shadowMap.enabled =
      settings.shadows && (settings.graphicsPreset === 'custom' || tier !== 'low');
    this.sunLight.castShadow = this.renderer.shadowMap.enabled;
    const desiredShadowSize = tier === 'ultra' ? 2048 : 1024;
    if (desiredShadowSize !== this.currentShadowMapSize) {
      this.currentShadowMapSize = desiredShadowSize;
      this.sunLight.shadow.mapSize.set(desiredShadowSize, desiredShadowSize);
      this.sunLight.shadow.dispose();
      this.sunLight.shadow.map = null;
      this.sunLight.shadow.camera.updateProjectionMatrix();
    }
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
    this.adaptiveRes.suspend();
    if (this.builtMap) {
      this.scene.remove(this.builtMap.group);
      this.builtMap.dispose();
    }


    const map = MAPS[mapId];
    this.currentMapId = mapId;
    this.scene.fog = new THREE.Fog(map.skyHorizon, 95, 270);
    this.scene.background = new THREE.Color(map.skyHorizon);
    this.sunLight.color.set(map.sunColor);
    this.hemiLight.color.set(map.ambientColor);

    const maxAniso = Math.min(4, this.renderer.capabilities.getMaxAnisotropy?.() ?? 4);
    const tier = getRenderTier(this.settings);
    const detail =
      this.settings.graphicsPreset === 'custom'
        ? this.settings.environmentDetail
        : tier === 'ultra'
          ? 'high'
          : tier === 'low'
            ? 'low'
            : this.settings.environmentDetail;
    this.builtMap = buildMapGroup(map, detail, maxAniso);
    this.scene.add(this.builtMap.group);


  }

  private spawnExpandingRing(x: number, y: number, z: number, color: string, maxRadius: number, life = 0.42, withArcs = false): void {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    const ringMat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(this.sharedRingGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    group.add(ringMesh);

    const arcMat = new THREE.MeshBasicMaterial({
      color: '#fef08a',
      wireframe: true,
      transparent: true,
      opacity: withArcs ? 0.85 : 0,
      depthWrite: false,
    });
    const arcMesh = new THREE.Mesh(this.sharedArcGeo, arcMat);
    arcMesh.rotation.x = -Math.PI / 2;
    arcMesh.visible = withArcs;
    group.add(arcMesh);

    this.scene.add(group);
    this.shockRings.push({ group, ringMat, arcMesh, arcMat, age: 0, life, maxRadius });
  }

  private spawnScorch(x: number, y: number, z: number, radius: number, map: MapDefinition): void {
    const groundY = sampleGroundHeight(map, x, y + 1.5, z).height;
    const mat = new THREE.MeshBasicMaterial({
      color: '#0f172a',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.sharedScorchGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, groundY + 0.04, z);
    mesh.scale.setScalar(Math.max(1.2, radius * 0.55));
    this.scene.add(mesh);
    this.scorches.push({ mesh, mat, age: 0, life: 2.6 });
    if (this.scorches.length > 24) {
      const oldest = this.scorches.shift()!;
      this.scene.remove(oldest.mesh);
      oldest.mat.dispose();
    }
  }

  triggerEvents(events: ExplosionEvent[], map: MapDefinition): void {
    const allowSecondary = this.settings.particles !== 'low';
    for (const ev of events) {
      if (ev.kind === 'elimination' || ev.kind === 'explosion') {
        if (ev.weaponId === 'bubble_bomb') {
          if (allowSecondary) {
            this.particles.emitBurst(ev.x, ev.y, ev.z, '#fbcfe8', 18, 11, 0.55, 'spark');
            this.particles.emitBurst(ev.x, ev.y, ev.z, '#67e8f9', 10, 9, 0.42, 'spark');
          } else {
            this.particles.emitBurst(ev.x, ev.y, ev.z, '#fbcfe8', 8, 9, 0.45, 'spark');
          }
          this.spawnExpandingRing(ev.x, ev.y - 0.3, ev.z, '#ec4899', Math.max(3, ev.radius), 0.36, false);
          this.shakeIntensity = Math.min(1.0, this.shakeIntensity + 0.34);
        } else if (ev.weaponId === 'meteor_orb') {
          this.particles.emitBurst(ev.x, ev.y, ev.z, '#f43f5e', 30, 18, 1.05, 'fire');
          if (allowSecondary) {
            this.particles.emitBurst(ev.x, ev.y + 0.4, ev.z, '#fb923c', 16, 12, 0.75, 'fire');
            this.particles.emitBurst(ev.x, ev.y + 0.5, ev.z, '#94a3b8', 10, 8, 0.85, 'smoke');
            this.spawnScorch(ev.x, ev.y, ev.z, ev.radius, map);
          }
          this.spawnExpandingRing(ev.x, ev.y - 0.3, ev.z, '#f43f5e', Math.max(5, ev.radius), 0.52, false);
          this.shakeIntensity = Math.min(1.0, this.shakeIntensity + 0.85);
        } else if (ev.weaponId === 'turbo_rocket' || ev.weaponId === 'pop_mine') {
          this.particles.emitBurst(ev.x, ev.y, ev.z, ev.color, 24, 15, 0.88, 'fire');
          if (allowSecondary) {
            this.particles.emitBurst(ev.x, ev.y + 0.4, ev.z, '#cbd5e1', 8, 7, 0.8, 'smoke');
            this.spawnScorch(ev.x, ev.y, ev.z, ev.radius, map);
          }
          this.spawnExpandingRing(ev.x, ev.y - 0.3, ev.z, ev.color, Math.max(3.2, ev.radius), 0.4, false);
          this.shakeIntensity = Math.min(1.0, this.shakeIntensity + (ev.weaponId === 'turbo_rocket' ? 0.52 : 0.42));
        } else {
          this.particles.emitBurst(ev.x, ev.y, ev.z, ev.color, 20, 14, 0.85, 'fire');
          if (allowSecondary) {
            this.particles.emitBurst(ev.x, ev.y + 0.3, ev.z, '#cbd5e1', 6, 6, 0.72, 'smoke');
          }
          this.shakeIntensity = Math.min(1.0, this.shakeIntensity + (ev.kind === 'elimination' ? 0.65 : 0.38));
        }
      } else if (ev.kind === 'frost') {
        this.particles.emitBurst(ev.x, ev.y, ev.z, '#e0f2fe', 16, 10, 0.52, 'spark');
        this.spawnExpandingRing(ev.x, ev.y - 0.25, ev.z, '#38bdf8', 3.4, 0.34, false);
      } else if (ev.kind === 'pickup') {
        this.particles.emitBurst(ev.x, ev.y, ev.z, ev.color, 10, 8, 0.45, 'spark');
      } else if (ev.kind === 'hit') {
        const sparkCount = ev.weaponId === 'pulse_blaster' || ev.weaponId === 'scatter_burst' ? 4 : 8;
        this.particles.emitBurst(ev.x, ev.y, ev.z, ev.color, sparkCount, 7, 0.36, 'spark');
      } else if (ev.kind === 'shock_ring') {
        this.spawnExpandingRing(ev.x, ev.y, ev.z, ev.color, ev.radius, 0.45, true);
        if (allowSecondary) {
          this.spawnScorch(ev.x, ev.y, ev.z, ev.radius * 0.7, map);
        }
        this.shakeIntensity = Math.min(1.0, this.shakeIntensity + 0.38);
      }
    }
  }

  rotateShowcase(deltaRad: number): void {
    this.showcaseAngle += deltaRad;
  }

  getRenderStats() {
    return {
      scale: this.isAdaptiveActive() ? this.adaptiveRes.scale : 1,
      drawCalls: this.lastFrameDrawCalls || this.renderer.info.render.calls,
      triangles: this.lastFrameTriangles || this.renderer.info.render.triangles,
      pixelRatio: this.renderer.getPixelRatio(),
    };
  }

  getDiagnostics() {
    return {
      tier: getRenderTier(this.settings),
      reducedMotion: this.settings.reducedMotion,
      pixelRatio: this.renderer.getPixelRatio(),
      adaptiveScale: this.isAdaptiveActive() ? this.adaptiveRes.scale : 1,
      adaptiveOverloaded: this.isAdaptiveActive() ? this.adaptiveRes.overloadedAtFloor : false,
      glowActive: Boolean(this.shouldUseGlowPass() && this.glowPass?.isSupported()),
      showcaseSettled: this.lastShowcaseKey !== '',
      renderedFrames: this.renderedFrames,
      cameraFov: this.camera.fov,
      showcaseWheelRotation: this.showcaseKart?.wheels[0]?.rotation.x ?? 0,
      drawCalls: this.lastFrameDrawCalls || this.renderer.info.render.calls,
      triangles: this.lastFrameTriangles || this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      renderTargets:
        (this.glowPass?.isSupported() ? 4 : 0) +
        (this.sunLight.castShadow && this.sunLight.shadow.map ? 1 : 0),
      programs: this.renderer.info.programs?.length ?? 0,
    };
  }

  private releaseMatchResources(): void {
    this.particles.clear();
    for (const ring of this.shockRings) {
      this.scene.remove(ring.group);
      ring.ringMat.dispose();
      ring.arcMat.dispose();
    }
    for (const scorch of this.scorches) {
      this.scene.remove(scorch.mesh);
      scorch.mat.dispose();
    }
    this.shockRings.length = this.scorches.length = 0;
    for (const rig of this.kartRigs.values()) {
      this.scene.remove(rig.root);
      disposeKartVisualRig(rig);
    }
    this.kartRigs.clear();
    this.weaponVisuals.clearPools();
    if (this.builtMap) {
      this.scene.remove(this.builtMap.group);
      this.builtMap.dispose();
      this.builtMap = null;
      this.currentMapId = null;
    }
  }

  renderShowcase(loadout: KartLoadout, playerName: string, timeSec: number, dt: number, isGarage: boolean): void {
    if (this.contextLost) return;
    this.resizeIfNeeded();
    const key = JSON.stringify(loadout) + '|' + playerName;
    const canvas = this.renderer.domElement;
    const showcaseKey = `${key}|${this.showcaseAngle}|${isGarage}|${canvas.width}|${canvas.height}`;
    const still = getRenderTier(this.settings) === 'low' || this.settings.reducedMotion;
    if (still && this.lastShowcaseKey === showcaseKey) return;
    this.lastShowcaseKey = showcaseKey;
    if (!this.showroom.visible) {
      this.releaseMatchResources();
    }
    this.showroom.visible = true;
    this.groundEffects.group.visible = false;
    this.scene.fog = null;
    (this.scene.background as THREE.Color).set('#162940');
    this.sunLight.color.set('#ffead0');
    this.hemiLight.color.set('#def2ff');

    // Hide arena karts, mystery boxes & projectiles during menu showcase
    for (const rig of this.kartRigs.values()) rig.root.visible = false;
    this.boxCubes.visible = this.boxRings.visible = false;
    this.weaponVisuals.hideAll();

    const cheapKartMats = getRenderTier(this.settings) !== 'high';
    if (
      !this.showcaseKart ||
      !sameLoadoutFields(this.showcaseKart.loadoutRef, loadout) ||
      this.showcaseKart.nameRef !== playerName ||
      this.showcaseKart.cheapRef !== cheapKartMats
    ) {
      if (this.showcaseKart) {
        this.scene.remove(this.showcaseKart.root);
        disposeKartVisualRig(this.showcaseKart);
      }
      this.showcaseKart = buildKartVisualRig(loadout, playerName, true, cheapKartMats);
      this.scene.add(this.showcaseKart.root);
    }

    this.showcaseKart.root.visible = true;
    this.showcaseKart.nameSprite.visible = false;
    const focalX = this.camera.aspect > 1.1 ? 2.1 : 0.2;
    this.showcaseKart.root.position.set(focalX, 4.25, 4.5);
    this.showroom.position.copy(this.showcaseKart.root.position);
    this.sunLight.target.position.set(focalX, 4.25, 4.5);
    this.sunLight.position.set(focalX + SUN_OFFSET.x, SUN_OFFSET.y, 4.5 + SUN_OFFSET.z);
    this.sunLight.target.updateMatrixWorld();
    this.showcaseKart.root.rotation.set(0, this.showcaseAngle + (isGarage || still ? 0.3 : Math.sin(timeSec * 0.27) * 0.45), 0);
    if (!still) for (const w of this.showcaseKart.wheels) w.rotation.x += dt * 3.5;
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();

    const camDist = this.camera.aspect < 1 ? 6.2 : 4.9;
    const camX = isGarage ? -0.3 : -0.6;
    this.camera.position.set(camX, 6.35, 4.5 + camDist);
    this.camera.lookAt(camX + 0.5, 5.05, 4.5);
    this.renderSceneWithOptionalGlow(true);
    this.renderedFrames++;
  }

  renderMatch(
    snapshot: MatchSnapshot,
    localId: string,
    cameraMode: CameraMode,
    timeSec: number,
    dt: number,
    braking: boolean,
    frameTimeMs?: number
  ): void {
    if (this.contextLost) return;
    this.lastShowcaseKey = '';
    if (typeof frameTimeMs === 'number' && this.isAdaptiveActive()) {
      const budgetMs = this.settings.fpsLimit > 0 ? 1000 / this.settings.fpsLimit : 1000 / 60;
      const hidden = typeof document !== 'undefined' ? document.hidden : false;
      this.adaptiveRes.update(frameTimeMs, budgetMs, hidden);
      this.applyEffectivePixelRatio();
    }
    this.resizeIfNeeded();
    if (this.showroom.visible) {
      this.showroom.visible = false;
      if (this.builtMap) {
        this.builtMap.group.visible = true;
        const map = MAPS[snapshot.mapId];
        this.scene.fog = new THREE.Fog(map.skyHorizon, 95, 270);
        (this.scene.background as THREE.Color).set(map.skyHorizon);
        this.sunLight.color.set(map.sunColor);
        this.hemiLight.color.set(map.ambientColor);
      }
    }
    this.loadMap(snapshot.mapId);
    let focusKart = snapshot.karts[0] ?? null;
    for (const ks of snapshot.karts) {
      if (ks.id === localId) {
        focusKart = ks;
        break;
      }
    }
    if (focusKart && this.sunLight.castShadow) {
      computeTexelSnappedShadowTarget(
        focusKart.x,
        focusKart.z,
        SHADOW_HALF_EXTENT,
        this.currentShadowMapSize,
        this.snappedShadowTarget
      );
      this.sunLight.target.position.copy(this.snappedShadowTarget);
      this.sunLight.position.copy(this.snappedShadowTarget).add(SUN_OFFSET);
      this.sunLight.target.updateMatrixWorld();
      this.shadowFocus.x = this.snappedShadowTarget.x;
      this.shadowFocus.z = this.snappedShadowTarget.z;
    }
    this.groundEffects.group.visible = true;
    this.groundEffects.update(
      snapshot,
      MAPS[snapshot.mapId],
      dt,
      this.settings.particles !== 'low',
      this.sunLight.castShadow ? this.shadowFocus : null
    );
    if (this.showcaseKart) this.showcaseKart.root.visible = false;

    let visible = 0;
    for (const box of snapshot.boxes) {
      if (!box.active) continue;
      const transform = this.boxTransform;
      const visualTime = this.settings.reducedMotion ? 0 : timeSec;
      const y = box.y + Math.sin(visualTime * 3.2 + box.id) * 0.24;
      transform.position.set(box.x, y, box.z);
      transform.rotation.set(Math.sin(visualTime * 1.4 + box.id) * 0.15, visualTime * 1.8 + box.id * 0.3, 0);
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
    this.seenKarts.clear();
    const cheapKartMats = getRenderTier(this.settings) !== 'high';
    let localKartSnap = null;
    for (const ks of snapshot.karts) {
      this.seenKarts.add(ks.id);
      if (ks.id === localId) localKartSnap = ks;
      let rig = this.kartRigs.get(ks.id);
      const loadout = ks.loadout ?? DEFAULT_LOADOUT;
      if (
        !rig ||
        !sameLoadoutFields(rig.loadoutRef, loadout) ||
        rig.nameRef !== ks.name ||
        rig.cheapRef !== cheapKartMats
      ) {
        if (rig) {
          this.scene.remove(rig.root);
          disposeKartVisualRig(rig);
        }
        rig = buildKartVisualRig(loadout, ks.name, ks.id === localId, cheapKartMats);
        this.scene.add(rig.root);
        this.kartRigs.set(ks.id, rig);
      }
      // Hide local player's overhead nameplate so center screen stays clear; show for all opponents
      rig.nameSprite.visible = ks.id !== localId;
      const hadShield = rig.lastShieldHp > 0;
      updateKartVisualRig(rig, ks, ks.id === localId, timeSec, ks.id === localId && braking, this.settings.reducedMotion, dt);
      if (hadShield && ks.shieldHp === 0 && ks.alive) {
        this.particles.emitBurst(ks.x, ks.y + 1.0, ks.z, '#34d399', 10, 9, 0.38);
      }

      // Drift smoke & boost trails
      if (ks.alive && this.settings.particles !== 'low') {
        const s = Math.sin(ks.yaw);
        const c = Math.cos(ks.yaw);
        if (ks.drifting && Math.random() < 0.65) {
          const driftColor =
            ks.driftCharge >= PHYSICS_CONFIG.driftChargeTier2
              ? '#ffac45'
              : ks.driftCharge >= PHYSICS_CONFIG.driftChargeTier1
              ? '#67e8ff'
              : '#e0e9ef';
          const driftKind = ks.driftCharge >= PHYSICS_CONFIG.driftChargeTier1 ? 'spark' : 'smoke';
          this.particles.emit(
            ks.x - s * 1.1 + c * (Math.random() > 0.5 ? 0.85 : -0.85),
            ks.y + 0.25,
            ks.z - c * 1.1 - s * (Math.random() > 0.5 ? 0.85 : -0.85),
            (Math.random() - 0.5) * 2,
            1.4,
            (Math.random() - 0.5) * 2,
            driftColor,
            0.42,
            0.38,
            2,
            driftKind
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
            0,
            'fire'
          );
        }
      }
    }
    for (const [kid, rig] of this.kartRigs.entries()) {
      if (!this.seenKarts.has(kid)) {
        this.scene.remove(rig.root);
        disposeKartVisualRig(rig);
        this.kartRigs.delete(kid);
      }
    }

    // 3. Sync Pooled Weapon Visuals, Trails & Muzzle Flashes
    this.weaponVisuals.sync(snapshot, dt, timeSec, this.settings, this.particles);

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
    this.renderSceneWithOptionalGlow(false);
    this.renderedFrames++;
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
    this.tmpDesiredLook.set(k.x + s * lookAhead, k.y + 1.35, k.z + c * lookAhead);
    this.tmpDesiredEye.set(clampedX, desiredY, clampedZ);

    const smooth = this.settings.cameraSmoothing;
    const posRate = 1 - Math.exp(-8.5 * smooth * dt);
    const lookRate = 1 - Math.exp(-12 * smooth * dt);

    this.cameraEye.lerp(this.tmpDesiredEye, posRate);
    this.cameraTarget.lerp(this.tmpDesiredLook, lookRate);

    let shakeX = 0;
    let shakeY = 0;
    if (this.settings.cameraShake && !this.settings.reducedMotion && this.shakeIntensity > 0.01) {
      shakeX = (Math.random() - 0.5) * this.shakeIntensity * 0.55;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity * 0.45;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.4);
    } else {
      this.shakeIntensity = 0;
    }

    const targetFov =
      this.settings.fov +
      (this.settings.reducedMotion ? 0 : k.turboRushTimer > 0 ? 12 : k.boosting ? 8 : Math.min(5, k.speed * 0.15));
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
        bt.offset.y = this.settings.reducedMotion ? 0 : -(timeSec * 1.8) % 1;
      }
      if (this.builtMap.waterMesh) {
        this.builtMap.waterMesh.position.y = (this.builtMap.waterMesh.userData.baseY as number) +
          (this.settings.reducedMotion || this.settings.waterQuality === 'low' ? 0 : Math.sin(timeSec * 1.4) * 0.08);
      }
    }
    for (let i = this.shockRings.length - 1; i >= 0; i--) {
      const sr = this.shockRings[i]!;
      sr.age += dt;
      if (sr.age >= sr.life) {
        this.scene.remove(sr.group);
        sr.ringMat.dispose();
        sr.arcMat.dispose();
        this.shockRings.splice(i, 1);
        continue;
      }
      const u = sr.age / sr.life;
      sr.group.scale.setScalar(0.8 + u * sr.maxRadius);
      sr.ringMat.opacity = 1 - u;
      if (sr.arcMesh.visible) {
        sr.arcMesh.rotation.z += dt * 14;
        sr.arcMat.opacity = (1 - u) * (0.55 + 0.45 * Math.sin(timeSec * 45));
      }
    }
    for (let i = this.scorches.length - 1; i >= 0; i--) {
      const sc = this.scorches[i]!;
      sc.age += dt;
      if (sc.age >= sc.life) {
        this.scene.remove(sc.mesh);
        sc.mat.dispose();
        this.scorches.splice(i, 1);
        continue;
      }
      sc.mat.opacity = 0.48 * (1 - sc.age / sc.life);
    }
  }

  private resizeIfNeeded(): void {
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    if (dpr !== this.lastDevicePixelRatio || w !== this.lastViewportW || h !== this.lastViewportH) {
      if (this.lastViewportW > 0) this.adaptiveRes.suspend();
      this.lastViewportW = w;
      this.lastViewportH = h;
      this.lastDevicePixelRatio = dpr;
      this.applyEffectivePixelRatio();
    }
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
    this.weaponVisuals.dispose();
    this.sharedRingGeo.dispose();
    this.sharedArcGeo.dispose();
    this.sharedScorchGeo.dispose();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.handleWindowResize);
      window.removeEventListener('orientationchange', this.handleWindowResize);
    }
    for (const mesh of [this.boxCubes, this.boxRings]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
    for (const sr of this.shockRings) {
      sr.ringMat.dispose();
      sr.arcMat.dispose();
    }
    for (const sc of this.scorches) sc.mat.dispose();
    this.showroom.traverse(node => {
      if (node instanceof THREE.InstancedMesh) node.dispose();
      if (node instanceof THREE.Mesh) { node.geometry.dispose(); node.material.dispose(); }
    });
    this.sunLight.shadow.dispose();
    this.glowPass?.dispose();
    this.glowPass = null;
    this.particles.dispose();
    this.groundEffects.dispose();
    this.mysteryBoxTex.dispose();
    this.renderer.state.reset();
    this.renderer.dispose();
  }
}
