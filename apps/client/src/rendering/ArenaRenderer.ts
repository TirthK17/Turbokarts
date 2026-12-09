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
import { ParticleSystem, PooledRibbonTrails } from './ParticleSystem.js';
import { buildShowroom } from './Showroom.js';
import { KartGroundEffects } from './KartGroundEffects.js';
import { createProceduralEnvMap, MAP_LIGHTING_THEMES } from './MaterialPalette.js';
import { LightweightPostProcessor, type PostProcessFrameParams } from './PostProcessor.js';
import {
  collectDeviceAutoSignals,
  DynamicResolutionScaler,
  persistAutoTier,
  pickAutoTierFromSignals,
  probeWebGLSignals,
  readPersistedAutoTier,
  resolveEffectiveQualityProfile,
  type EffectiveQualityProfile,
  type QualityTier,
} from './QualityProfile.js';
import { WeaponVisualPool } from './WeaponVisuals.js';

interface ShockRingVisual {
  active: boolean;
  group: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  arcMesh: THREE.Mesh;
  arcMat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  maxRadius: number;
}

interface GroundScorch {
  active: boolean;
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
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private envMapTex: THREE.Texture | null = null;
  private envMapKey = '';
  private readonly maxSupportedAnisotropy: number;
  private readonly _sunDir = new THREE.Vector3(0.46, 0.78, 0.42).normalize();
  private readonly _sunRight = new THREE.Vector3();
  private readonly _sunUp = new THREE.Vector3();
  private readonly _worldUp = new THREE.Vector3(0, 1, 0);
  private readonly _shadowFocus = new THREE.Vector3();
  private readonly _camDesiredEye = new THREE.Vector3();
  private readonly _camDesiredLook = new THREE.Vector3();
  private readonly particles: ParticleSystem;
  private readonly ribbons: PooledRibbonTrails;
  private readonly groundEffects = new KartGroundEffects();

  private builtMap: BuiltMapScene | null = null;
  private currentMapId: MapId | null = null;
  private kartRigs = new Map<string, KartVisualRig>();
  private readonly seenKartIds = new Set<string>();
  private readonly nameplateSlots: Array<{ rig: KartVisualRig; distSq: number }> = [];
  private boxCubes: THREE.InstancedMesh;
  private boxRings: THREE.InstancedMesh;
  private boxTransform = new THREE.Object3D();
  private readonly weaponVisuals: WeaponVisualPool;
  private readonly sharedRingGeo = new THREE.RingGeometry(0.8, 1.25, 32);
  private readonly sharedArcGeo = new THREE.TorusGeometry(1.05, 0.045, 5, 14);
  private readonly sharedScorchGeo = new THREE.CircleGeometry(1.0, 20);
  private readonly shockRingPool: ShockRingVisual[] = [];
  private shockRingCursor = 0;
  private readonly scorchPool: GroundScorch[] = [];
  private scorchCursor = 0;
  private mysteryBoxTex: THREE.CanvasTexture;

  private showroom = buildShowroom();
  private showcaseKart: KartVisualRig | null = null;
  private showcaseAngle = 0.5;
  private cameraEye = new THREE.Vector3(0, 8, -14);
  private cameraTarget = new THREE.Vector3(0, 1.5, 0);
  private shakeIntensity = 0;
  private damagePulse = 0;
  private prevLocalTotalHp = -1;
  private settings: GameSettings;
  private resolvedAutoTier: QualityTier;
  private effectiveProfile: EffectiveQualityProfile;
  private readonly resolutionScaler = new DynamicResolutionScaler();
  private readonly glRendererName: string;
  private postProcessor: LightweightPostProcessor | null = null;
  private postSupported = true;
  private postThrottledOff = false;
  private postOverloadSec = 0;
  private lastFrameUsedPost = false;
  private readonly postParams: PostProcessFrameParams = {
    bloomEnabled: false,
    bloomThreshold: 0.75,
    bloomIntensity: 0.55,
    vignetteStrength: 0.14,
    colorGradeStrength: 1.0,
    speedEffect: 0,
    damagePulse: 0,
    reducedMotion: false,
    exposure: 1.12,
  };
  private autoSampleElapsedSec = 0;
  private autoSampleSumMs = 0;
  private autoSampleFrames = 0;
  private autoSampleSettled = false;
  private onAutoTierSettled?: (tier: QualityTier) => void;
  private handleContextLost = (event: Event) => {
    event.preventDefault();
    this.onContextLost?.();
  };
  private onContextLost?: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    settings: GameSettings,
    onContextLost?: () => void,
    onAutoTierSettled?: (tier: QualityTier) => void
  ) {
    this.settings = settings;
    this.onContextLost = onContextLost;
    this.onAutoTierSettled = onAutoTierSettled;

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: settings.antialiasing,
        powerPreference: 'high-performance',
      });
    } catch {
      throw new Error('WebGL initialization failed. Please enable hardware acceleration or try a modern browser.');
    }

    const glInfo = probeWebGLSignals(this.renderer.getContext());
    this.glRendererName = glInfo.glRenderer;
    this.maxSupportedAnisotropy = Math.min(8, Math.max(1, this.renderer.capabilities.getMaxAnisotropy()));
    const initialSignals = {
      ...collectDeviceAutoSignals(this.renderer.getContext()),
      glRenderer: glInfo.glRenderer,
      maxTextureSize: glInfo.maxTextureSize,
    };
    this.resolvedAutoTier = readPersistedAutoTier() ?? pickAutoTierFromSignals(initialSignals);
    this.effectiveProfile = resolveEffectiveQualityProfile(settings, this.resolvedAutoTier);
    this.resolutionScaler.reset(settings.renderScale);

    this.renderer.shadowMap.enabled = this.effectiveProfile.shadowsEnabled;
    this.renderer.shadowMap.type =
      this.effectiveProfile.shadowType === 'pcf_soft' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    canvas.addEventListener('webglcontextlost', this.handleContextLost);

    this.camera = new THREE.PerspectiveCamera(settings.fov, 16 / 9, 0.2, Math.max(280, this.effectiveProfile.drawDistance + 80));

    this.hemiLight = new THREE.HemisphereLight('#def2ff', '#324b7a', 1.55);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff7ed', 2.5);
    this.sunLight.position.set(45, 72, 35);
    this.sunLight.castShadow = this.effectiveProfile.shadowsEnabled;
    const initShadowSize = Math.max(512, this.effectiveProfile.shadowMapSize || 1024);
    this.sunLight.shadow.mapSize.set(initShadowSize, initShadowSize);
    this.sunLight.shadow.normalBias = 0.032;
    this.sunLight.shadow.bias = -0.00018;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 200;
    const d = this.effectiveProfile.shadowFrustumHalf || 52;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Subtle rim light separates karts & silhouettes cleanly against arena backgrounds
    this.rimLight = new THREE.DirectionalLight('#ffe082', 0.95);
    this.rimLight.position.set(-40, 26, -38);
    this.rimLight.castShadow = false;
    this.scene.add(this.rimLight);

    this.scene.add(this.groundEffects.group);

    this.particles = new ParticleSystem(this.scene);
    this.ribbons = new PooledRibbonTrails(this.scene);
    this.weaponVisuals = new WeaponVisualPool(this.scene);

    // Preallocate fixed pools for expanding shockwave rings & ground scorches (zero allocations on explosion)
    for (let i = 0; i < 16; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const ringMat = new THREE.MeshBasicMaterial({
        color: '#fde047',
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
        opacity: 0.85,
        depthWrite: false,
      });
      const arcMesh = new THREE.Mesh(this.sharedArcGeo, arcMat);
      arcMesh.rotation.x = -Math.PI / 2;
      arcMesh.visible = false;
      group.add(arcMesh);
      this.scene.add(group);
      this.shockRingPool.push({ active: false, group, ringMat, arcMesh, arcMat, age: 0, life: 0.4, maxRadius: 4 });
    }
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#0f172a',
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sharedScorchGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.scene.add(mesh);
      this.scorchPool.push({ active: false, mesh, mat, age: 0, life: 2.6 });
    }
    this.mysteryBoxTex = createMysteryBoxTexture();
    const capacity = Math.max(...Object.values(MAPS).map(map => map.mysteryBoxes.length));
    this.boxCubes = new THREE.InstancedMesh(new THREE.BoxGeometry(1.55, 1.55, 1.55),
      new THREE.MeshStandardMaterial({
        map: this.mysteryBoxTex,
        emissive: '#fbbf24',
        emissiveMap: this.mysteryBoxTex,
        emissiveIntensity: 0.42,
        roughness: 0.28,
      }), capacity);
    this.boxRings = new THREE.InstancedMesh(new THREE.RingGeometry(0.95, 1.28, 20),
      new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.65 }), capacity);
    this.boxCubes.castShadow = true;
    for (const mesh of [this.boxCubes, this.boxRings]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = true;
      this.scene.add(mesh);
    }

    this.scene.add(this.showroom);
    this.scene.background = new THREE.Color('#162940');
    this.applySettings(settings);
  }

  setResolvedAutoTier(tier: QualityTier): void {
    if (this.resolvedAutoTier === tier) return;
    this.resolvedAutoTier = tier;
    persistAutoTier(tier);
    if (this.settings.graphicsPreset === 'auto') {
      this.applySettings(this.settings);
    }
  }

  getEffectiveProfile(): EffectiveQualityProfile {
    return this.effectiveProfile;
  }

  getRenderDebugStats() {
    return {
      tier: this.effectiveProfile.tier,
      preset: this.settings.graphicsPreset,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      dynamicScale: Number(this.effectiveProfile.effectiveRenderScale.toFixed(2)),
      effectiveDpr: Number(this.effectiveProfile.effectiveDpr.toFixed(2)),
      postProcessing: this.lastFrameUsedPost,
      shadowsEnabled: this.effectiveProfile.shadowsEnabled,
      glRenderer: this.glRendererName,
    };
  }

  applySettings(settings: GameSettings): void {
    const prevProfile = this.effectiveProfile;
    const prevBaseScale = this.settings.renderScale;
    this.settings = settings;
    this.postThrottledOff = false;
    this.postOverloadSec = 0;
    if (Math.abs(prevBaseScale - settings.renderScale) > 0.001) {
      this.resolutionScaler.reset(settings.renderScale);
    }
    const nextProfile = resolveEffectiveQualityProfile(settings, this.resolvedAutoTier, this.resolutionScaler.getScale());
    this.effectiveProfile = nextProfile;

    const rebuildMap =
      prevProfile.environmentDetail !== nextProfile.environmentDetail ||
      prevProfile.floorTextureSize !== nextProfile.floorTextureSize ||
      prevProfile.propShaderQuality !== nextProfile.propShaderQuality ||
      prevProfile.waterQuality !== nextProfile.waterQuality ||
      prevProfile.anisotropy !== nextProfile.anisotropy ||
      prevProfile.shadowsEnabled !== nextProfile.shadowsEnabled;

    this.renderer.setPixelRatio(nextProfile.effectiveDpr);
    this.particles.setBudget(nextProfile.particleBudget);
    this.ribbons.setEnabled(nextProfile.trailCount > 0);

    const wantedShadowType =
      nextProfile.shadowType === 'pcf_soft' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (this.renderer.shadowMap.type !== wantedShadowType) {
      this.renderer.shadowMap.type = wantedShadowType;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.renderer.shadowMap.enabled = nextProfile.shadowsEnabled;
    this.sunLight.castShadow = nextProfile.shadowsEnabled;

    if (nextProfile.shadowsEnabled && nextProfile.shadowMapSize > 0) {
      const targetSize = nextProfile.shadowMapSize;
      if (this.sunLight.shadow.mapSize.width !== targetSize) {
        this.sunLight.shadow.mapSize.set(targetSize, targetSize);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
      const d = nextProfile.shadowFrustumHalf;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.updateProjectionMatrix();
    }

    if (this.builtMap?.waterMesh) {
      const wm = this.builtMap.waterMesh;
      const wMat = wm.material as THREE.MeshStandardMaterial;
      wMat.roughness = nextProfile.waterQuality === 'high' ? 0.28 : 0.92;
      wMat.flatShading = nextProfile.waterQuality === 'low';
      wMat.needsUpdate = true;
      if (nextProfile.waterQuality === 'low') {
        wm.position.y = wm.userData.baseY as number;
      }
    }

    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = Math.round(nextProfile.drawDistance * 0.36);
      this.scene.fog.far = nextProfile.drawDistance;
    }

    if (rebuildMap && this.currentMapId) {
      const mapId = this.currentMapId;
      this.currentMapId = null;
      this.loadMap(mapId);
    } else if (this.currentMapId) {
      this.applyMapLightingAndEnv(this.currentMapId);
    }
    this.camera.fov = settings.fov;
    this.camera.far = Math.max(260, nextProfile.drawDistance + 80);
    this.camera.updateProjectionMatrix();
  }

  private applyMapLightingAndEnv(mapId: MapId): void {
    const theme = MAP_LIGHTING_THEMES[mapId];
    const farDist = this.effectiveProfile.drawDistance;
    this.scene.fog = new THREE.Fog(theme.fogColor, Math.round(farDist * 0.34), farDist);
    this.scene.background = null;

    this._sunDir.set(...theme.sunDirection).normalize();
    this.sunLight.color.set(theme.sunColor);
    this.sunLight.intensity = theme.sunIntensity;
    this.hemiLight.color.set(theme.hemiSkyColor);
    this.hemiLight.groundColor.set(theme.hemiGroundColor);
    this.hemiLight.intensity = theme.hemiIntensity;

    const rimMul =
      this.effectiveProfile.tier === 'low' ? 0.6 : this.effectiveProfile.tier === 'medium' ? 0.9 : 1.15;
    this.rimLight.color.set(theme.rimColor);
    this.rimLight.intensity = theme.rimIntensity * rimMul;
    this.rimLight.position.set(-this._sunDir.x * 60, 28, -this._sunDir.z * 60);
    this.renderer.toneMappingExposure = theme.exposure;

    if (this.effectiveProfile.envMapQuality === 'procedural_pmrem') {
      if (this.envMapKey !== mapId || !this.envMapTex) {
        this.envMapTex?.dispose();
        this.envMapTex = createProceduralEnvMap(this.renderer, theme);
        this.envMapKey = mapId;
      }
      this.scene.environment = this.envMapTex;
    } else {
      if (this.envMapTex) {
        this.envMapTex.dispose();
        this.envMapTex = null;
        this.envMapKey = '';
      }
      this.scene.environment = null;
    }
  }

  private updateTexelSnappedShadowCamera(targetX: number, targetY: number, targetZ: number): void {
    if (!this.effectiveProfile.shadowsEnabled || this.effectiveProfile.shadowMapSize <= 0) return;
    const frustumHalf = this.effectiveProfile.shadowFrustumHalf;
    const texelSize = (frustumHalf * 2) / Math.max(1, this.effectiveProfile.shadowMapSize);
    this._sunRight.crossVectors(this._worldUp, this._sunDir);
    if (this._sunRight.lengthSq() < 1e-4) this._sunRight.set(1, 0, 0);
    else this._sunRight.normalize();
    this._sunUp.crossVectors(this._sunDir, this._sunRight).normalize();

    const u = Math.round((this._sunRight.x * targetX + this._sunRight.y * targetY + this._sunRight.z * targetZ) / texelSize) * texelSize;
    const v = Math.round((this._sunUp.x * targetX + this._sunUp.y * targetY + this._sunUp.z * targetZ) / texelSize) * texelSize;
    const w = this._sunDir.x * targetX + this._sunDir.y * targetY + this._sunDir.z * targetZ;

    this._shadowFocus
      .set(0, 0, 0)
      .addScaledVector(this._sunRight, u)
      .addScaledVector(this._sunUp, v)
      .addScaledVector(this._sunDir, w);

    this.sunLight.target.position.copy(this._shadowFocus);
    this.sunLight.position.copy(this._shadowFocus).addScaledVector(this._sunDir, 95);
    this.sunLight.target.updateMatrixWorld();
  }

  loadMap(mapId: MapId): void {
    if (this.currentMapId === mapId && this.builtMap) return;
    if (this.builtMap) {
      this.scene.remove(this.builtMap.group);
      this.builtMap.dispose();
    }

    const map = MAPS[mapId];
    this.currentMapId = mapId;
    this.applyMapLightingAndEnv(mapId);

    this.builtMap = buildMapGroup(map, this.effectiveProfile, this.maxSupportedAnisotropy);
    this.scene.add(this.builtMap.group);

    // Give instanced mystery box pools an accurate arena-wide bounding sphere so frustum culling stays enabled cleanly
    const boxSphereRadius = Math.hypot(map.halfX, map.halfZ) + 6;
    for (const inst of [this.boxCubes, this.boxRings]) {
      if (!inst.geometry.boundingSphere) inst.geometry.boundingSphere = new THREE.Sphere();
      inst.geometry.boundingSphere.center.set(0, 2, 0);
      inst.geometry.boundingSphere.radius = boxSphereRadius;
      inst.boundingSphere = inst.geometry.boundingSphere;
    }
  }

  private spawnExpandingRing(x: number, y: number, z: number, color: string, maxRadius: number, life = 0.42, withArcs = false): void {
    const slot = this.shockRingPool[this.shockRingCursor]!;
    this.shockRingCursor = (this.shockRingCursor + 1) % this.shockRingPool.length;
    slot.active = true;
    slot.age = 0;
    slot.life = life;
    slot.maxRadius = maxRadius;
    slot.group.position.set(x, y, z);
    slot.group.scale.setScalar(0.8);
    slot.group.visible = true;
    slot.ringMat.color.set(color);
    slot.ringMat.opacity = 0.9;
    slot.arcMesh.visible = withArcs;
    slot.arcMat.opacity = withArcs ? 0.85 : 0;
  }

  private spawnScorch(x: number, y: number, z: number, radius: number, map: MapDefinition): void {
    const groundY = sampleGroundHeight(map, x, y + 1.5, z).height;
    const slot = this.scorchPool[this.scorchCursor]!;
    this.scorchCursor = (this.scorchCursor + 1) % this.scorchPool.length;
    slot.active = true;
    slot.age = 0;
    slot.life = 2.6;
    slot.mesh.position.set(x, groundY + 0.04, z);
    slot.mesh.scale.setScalar(Math.max(1.2, radius * 0.55));
    slot.mat.opacity = 0.48;
    slot.mesh.visible = true;
  }

  triggerEvents(events: ExplosionEvent[], map: MapDefinition): void {
    const budgetScale =
      this.effectiveProfile.particleBudget <= 150 ? 0.4 : this.effectiveProfile.particleBudget <= 400 ? 0.72 : 1.0;
    const allowTrails = this.effectiveProfile.trailCount > 0;
    const allowShake = this.settings.cameraShake && !this.settings.reducedMotion;
    for (const ev of events) {
      if (ev.kind === 'elimination' || ev.kind === 'explosion') {
        if (ev.weaponId === 'bubble_bomb') {
          if (allowTrails) {
            this.particles.emitBurst(ev.x, ev.y, ev.z, '#fbcfe8', Math.round(14 * budgetScale), 11, 0.55);
            this.particles.emitImpactSpark(ev.x, ev.y, ev.z, '#67e8f9', Math.round(8 * budgetScale));
          }
          this.spawnExpandingRing(ev.x, ev.y - 0.3, ev.z, '#ec4899', Math.max(3, ev.radius), 0.36, false);
          if (allowShake) this.shakeIntensity = Math.min(1.0, this.shakeIntensity + 0.34);
        } else if (ev.weaponId === 'meteor_orb') {
          this.particles.emitExplosion(ev.x, ev.y, ev.z, '#f43f5e', 1.3 * budgetScale);
          if (allowTrails) this.spawnScorch(ev.x, ev.y, ev.z, ev.radius, map);
          this.spawnExpandingRing(ev.x, ev.y - 0.3, ev.z, '#f43f5e', Math.max(5, ev.radius), 0.52, false);
          if (allowShake) this.shakeIntensity = Math.min(1.0, this.shakeIntensity + 0.85);
        } else if (ev.weaponId === 'turbo_rocket' || ev.weaponId === 'pop_mine') {
          this.particles.emitExplosion(ev.x, ev.y, ev.z, ev.color, budgetScale);
          if (allowTrails) this.spawnScorch(ev.x, ev.y, ev.z, ev.radius, map);
          this.spawnExpandingRing(ev.x, ev.y - 0.3, ev.z, ev.color, Math.max(3.2, ev.radius), 0.4, false);
          if (allowShake) {
            this.shakeIntensity = Math.min(1.0, this.shakeIntensity + (ev.weaponId === 'turbo_rocket' ? 0.52 : 0.42));
          }
        } else {
          this.particles.emitExplosion(ev.x, ev.y, ev.z, ev.color, 0.9 * budgetScale);
          if (allowShake) {
            this.shakeIntensity = Math.min(1.0, this.shakeIntensity + (ev.kind === 'elimination' ? 0.65 : 0.38));
          }
        }
      } else if (ev.kind === 'frost') {
        this.particles.emitFreezeShards(ev.x, ev.y, ev.z, Math.max(6, Math.round(14 * budgetScale)));
        this.spawnExpandingRing(ev.x, ev.y - 0.25, ev.z, '#38bdf8', 3.4, 0.34, false);
      } else if (ev.kind === 'pickup') {
        this.particles.emitPickupBurst(ev.x, ev.y, ev.z, ev.color);
      } else if (ev.kind === 'hit') {
        const sparkCount = ev.weaponId === 'pulse_blaster' || ev.weaponId === 'scatter_burst' ? 4 : 8;
        this.particles.emitImpactSpark(ev.x, ev.y, ev.z, ev.color, Math.max(3, Math.round(sparkCount * budgetScale)));
      } else if (ev.kind === 'shock_ring') {
        this.particles.emitElectricArc(ev.x, ev.y, ev.z, ev.radius);
        this.spawnExpandingRing(ev.x, ev.y, ev.z, ev.color, ev.radius, 0.45, true);
        if (allowTrails) this.spawnScorch(ev.x, ev.y, ev.z, ev.radius * 0.7, map);
        if (allowShake) this.shakeIntensity = Math.min(1.0, this.shakeIntensity + 0.38);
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
    this.scene.background = new THREE.Color('#101b2e');
    this.sunLight.color.set('#ffead0');
    this.sunLight.intensity = 2.4;
    this.sunLight.position.set(22, 34, 18);
    this.sunLight.target.position.set(0, 4, 4);
    this.sunLight.target.updateMatrixWorld();
    this.hemiLight.color.set('#def2ff');
    this.hemiLight.groundColor.set('#2c3e66');
    this.hemiLight.intensity = 1.6;
    this.rimLight.color.set('#67e8f9');
    this.rimLight.intensity = 0.95;
    this.rimLight.position.set(-14, 12, -10);

    // Hide arena karts, mystery boxes, trails & projectiles during menu showcase
    for (const rig of this.kartRigs.values()) rig.root.visible = false;
    this.boxCubes.visible = this.boxRings.visible = false;
    this.ribbons.setEnabled(false);
    this.weaponVisuals.hideAll();

    const key = JSON.stringify(loadout) + '|' + playerName + '|' + this.effectiveProfile.kartShaderQuality;
    if (!this.showcaseKart || this.showcaseKart.loadoutKey !== key) {
      if (this.showcaseKart) {
        this.scene.remove(this.showcaseKart.root);
        disposeKartVisualRig(this.showcaseKart);
      }
      this.showcaseKart = buildKartVisualRig(loadout, playerName, true, this.effectiveProfile.kartShaderQuality);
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

    // No post-processing on Low; garage showroom gets gentle bloom+grade on Medium+
    const allowShowcasePost =
      this.effectiveProfile.tier !== 'low' &&
      !this.postThrottledOff &&
      (isGarage || this.effectiveProfile.postProcessing.enabled);
    this.renderFinalPass(allowShowcasePost, 0, 0, 1.12);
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
      this.ribbons.setEnabled(this.effectiveProfile.trailCount > 0);
      if (this.builtMap) {
        this.builtMap.group.visible = true;
        this.applyMapLightingAndEnv(snapshot.mapId);
      }
    }
    this.loadMap(snapshot.mapId);
    if (dt > 0 && dt < 0.25) {
      const frameMs = dt * 1000;
      if (this.settings.graphicsPreset === 'auto' && !this.autoSampleSettled && snapshot.phase === 'active') {
        this.autoSampleElapsedSec += dt;
        this.autoSampleSumMs += frameMs;
        this.autoSampleFrames += 1;
        if (this.autoSampleElapsedSec >= 2.0 && this.autoSampleFrames >= 12) {
          this.autoSampleSettled = true;
          const avgFrameMs = this.autoSampleSumMs / this.autoSampleFrames;
          const glInfo = probeWebGLSignals(this.renderer.getContext());
          const settledTier = pickAutoTierFromSignals({
            ...collectDeviceAutoSignals(this.renderer.getContext()),
            glRenderer: glInfo.glRenderer,
            maxTextureSize: glInfo.maxTextureSize,
            avgFrameMs,
          });
          this.setResolvedAutoTier(settledTier);
          this.onAutoTierSettled?.(settledTier);
        }
      }
      if (
        this.resolutionScaler.update(
          dt,
          frameMs,
          this.settings.renderScale,
          this.effectiveProfile.targetFrameMs,
          this.effectiveProfile.adaptiveActive
        )
      ) {
        this.effectiveProfile = resolveEffectiveQualityProfile(
          this.settings,
          this.resolvedAutoTier,
          this.resolutionScaler.getScale()
        );
        this.renderer.setPixelRatio(this.effectiveProfile.effectiveDpr);
      }
      // Disable post-processing automatically if frame budget is consistently exceeded
      if (this.lastFrameUsedPost && frameMs > this.effectiveProfile.targetFrameMs * 1.45) {
        this.postOverloadSec += dt;
        if (this.postOverloadSec >= 3.0) {
          this.postThrottledOff = true;
        }
      } else {
        this.postOverloadSec = Math.max(0, this.postOverloadSec - dt * 0.5);
      }
    }
    const localFollow = snapshot.karts.find((k) => k.id === localId) ?? snapshot.karts[0] ?? null;
    if (localFollow) {
      this.updateTexelSnappedShadowCamera(localFollow.x, localFollow.y, localFollow.z);
    }
    this.groundEffects.group.visible = true;
    this.groundEffects.update(snapshot, MAPS[snapshot.mapId], dt, this.effectiveProfile.trailCount, {
      shadowsEnabled: this.effectiveProfile.shadowsEnabled,
      centerX: this.sunLight.target.position.x,
      centerZ: this.sunLight.target.position.z,
      frustumHalf: this.effectiveProfile.shadowFrustumHalf,
    });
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
    const useRealBloom =
      this.effectiveProfile.tier !== 'low' &&
      this.effectiveProfile.postProcessing.bloom &&
      !this.postThrottledOff &&
      this.postSupported;
    this.boxCubes.visible = true;
    // Keep ring meshes as Low-tier fallback (or when real bloom is disabled/throttled)
    this.boxRings.visible = !useRealBloom || this.effectiveProfile.tier === 'low';
    this.boxCubes.count = this.boxRings.count = visible;
    this.boxCubes.instanceMatrix.needsUpdate = this.boxRings.instanceMatrix.needsUpdate = true;

    // 2. Sync Kart Rigs + Nameplate Distance Culling & Cap (zero allocations)
    this.seenKartIds.clear();
    let localKartSnap = null;
    let npCount = 0;
    const maxNp = this.effectiveProfile.maxNameplates;
    const maxNpDistSq = this.effectiveProfile.nameplateDistance * this.effectiveProfile.nameplateDistance;
    const camX = this.camera.position.x;
    const camZ = this.camera.position.z;

    for (const ks of snapshot.karts) {
      this.seenKartIds.add(ks.id);
      if (ks.id === localId) localKartSnap = ks;
      let rig = this.kartRigs.get(ks.id);
      const lKey = JSON.stringify(ks.loadout) + '|' + ks.name + '|' + this.effectiveProfile.kartShaderQuality;
      if (!rig || rig.loadoutKey !== lKey) {
        if (rig) {
          this.scene.remove(rig.root);
          disposeKartVisualRig(rig);
        }
        rig = buildKartVisualRig(
          ks.loadout ?? DEFAULT_LOADOUT,
          ks.name,
          ks.id === localId,
          this.effectiveProfile.kartShaderQuality
        );
        rig.loadoutKey = lKey;
        this.scene.add(rig.root);
        this.kartRigs.set(ks.id, rig);
      }

      // Start hidden; re-enabled below only for nearest maxNameplates opponents within culling radius
      rig.nameSprite.visible = false;
      if (ks.id !== localId && ks.alive && maxNp > 0) {
        const dx = ks.x - camX;
        const dz = ks.z - camZ;
        const distSq = dx * dx + dz * dz;
        if (distSq <= maxNpDistSq) {
          let slot = this.nameplateSlots[npCount];
          if (!slot) {
            slot = { rig, distSq };
            this.nameplateSlots.push(slot);
          } else {
            slot.rig = rig;
            slot.distSq = distSq;
          }
          npCount++;
        }
      }

      const hadShield = rig.lastShieldHp > 0;
      const wasDead = !rig.lastAlive;
      updateKartVisualRig(rig, ks, ks.id === localId, timeSec, ks.id === localId && braking, this.settings.reducedMotion, dt);
      if (hadShield && ks.shieldHp === 0 && ks.alive) {
        this.particles.emitPickupBurst(ks.x, ks.y + 1.0, ks.z, '#34d399');
      }
      if (wasDead && ks.alive) {
        this.particles.emitRespawnShimmer(ks.x, ks.y, ks.z);
      }

      // Drift smoke, boost flame & ribbon trail scaled cleanly by active quality tier
      if (ks.alive && this.effectiveProfile.particleBudget > 150) {
        const s = Math.sin(ks.yaw);
        const c = Math.cos(ks.yaw);
        const emitProb = this.effectiveProfile.particleBudget >= 800 ? 0.65 : 0.35;
        if (ks.drifting && Math.random() < emitProb) {
          this.particles.emitDriftSmoke(
            ks.x - s * 1.1 + c * (Math.random() > 0.5 ? 0.85 : -0.85),
            ks.y + 0.25,
            ks.z - c * 1.1 - s * (Math.random() > 0.5 ? 0.85 : -0.85),
            (Math.random() - 0.5) * 2,
            1.4,
            (Math.random() - 0.5) * 2,
            ks.driftCharge >= PHYSICS_CONFIG.driftChargeTier2 ? '#ffac45' :
              ks.driftCharge >= PHYSICS_CONFIG.driftChargeTier1 ? '#67e8ff' : '#e0e9ef',
            0.46
          );
        }
        if (ks.boosting || ks.turboRushTimer > 0) {
          if (Math.random() < emitProb) {
            this.particles.emitBoostFlame(
              ks.x - s * 1.6,
              ks.y + 0.6,
              ks.z - c * 1.6,
              -s * 4,
              0.8,
              -c * 4,
              ks.turboRushTimer > 0 ? '#f97316' : '#22d3ee'
            );
          }
          if (this.ribbons.isEnabled()) {
            this.ribbons.touch(
              `boost_${ks.id}`,
              ks.x - s * 1.5,
              ks.y + 0.5,
              ks.z - c * 1.5,
              ks.turboRushTimer > 0 ? '#fb923c' : '#22d3ee',
              ks.turboRushTimer > 0 ? 0.55 : 0.36
            );
          }
        }
      }
    }
    // Simple in-place selection of nearest maxNp opponent nameplates (no temporary arrays)
    for (let i = 0; i < Math.min(maxNp, npCount); i++) {
      let minIdx = i;
      for (let j = i + 1; j < npCount; j++) {
        if (this.nameplateSlots[j]!.distSq < this.nameplateSlots[minIdx]!.distSq) minIdx = j;
      }
      if (minIdx !== i) {
        const tmp = this.nameplateSlots[i]!;
        this.nameplateSlots[i] = this.nameplateSlots[minIdx]!;
        this.nameplateSlots[minIdx] = tmp;
      }
      this.nameplateSlots[i]!.rig.nameSprite.visible = true;
    }

    for (const [kid, rig] of this.kartRigs.entries()) {
      if (!this.seenKartIds.has(kid)) {
        this.scene.remove(rig.root);
        disposeKartVisualRig(rig);
        this.kartRigs.delete(kid);
      }
    }

    // 3. Sync Pooled Weapon Visuals, Trails & Muzzle Flashes
    this.weaponVisuals.sync(snapshot, dt, timeSec, this.settings, this.particles, this.ribbons);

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

    // Track local damage vignette pulse and speed radial blur cleanly
    if (localKartSnap) {
      const totalHp = localKartSnap.hp + localKartSnap.shieldHp;
      if (this.prevLocalTotalHp >= 0 && totalHp < this.prevLocalTotalHp && localKartSnap.alive) {
        this.damagePulse = Math.min(1, this.damagePulse + Math.max(0.35, (this.prevLocalTotalHp - totalHp) / 35));
      }
      this.prevLocalTotalHp = totalHp;
    } else {
      this.prevLocalTotalHp = -1;
    }
    this.damagePulse = Math.max(0, this.damagePulse - dt * 2.6);

    const speedEffect =
      localKartSnap && localKartSnap.alive && !this.settings.reducedMotion
        ? localKartSnap.turboRushTimer > 0
          ? 1.0
          : localKartSnap.boosting
          ? 0.65
          : Math.max(0, Math.min(0.45, (localKartSnap.speed - 25) / 14))
        : 0;

    const strongDesktop = !this.glRendererName.toLowerCase().includes('swiftshader') &&
      this.effectiveProfile.tier === 'medium' &&
      this.effectiveProfile.postProcessing.bloom;
    const allowMatchPost =
      this.effectiveProfile.tier !== 'low' &&
      !this.postThrottledOff &&
      (this.effectiveProfile.postProcessing.enabled || strongDesktop);
    const themeExposure = MAP_LIGHTING_THEMES[snapshot.mapId].exposure;
    this.renderFinalPass(allowMatchPost, speedEffect, this.damagePulse, themeExposure);
  }

  private renderFinalPass(
    allowPost: boolean,
    speedEffect: number,
    damagePulse: number,
    exposure: number
  ): void {
    if (allowPost && this.postSupported) {
      if (!this.postProcessor) {
        const w = Math.max(2, this.renderer.domElement.width);
        const h = Math.max(2, this.renderer.domElement.height);
        this.postProcessor = new LightweightPostProcessor(
          this.renderer,
          w,
          h,
          this.effectiveProfile.antialiasing
        );
        if (!this.postProcessor.isAvailable()) {
          this.postSupported = false;
          this.postProcessor.dispose();
          this.postProcessor = null;
        }
      }
      if (this.postProcessor && this.postProcessor.isAvailable()) {
        this.postProcessor.resize(
          this.renderer.domElement.width,
          this.renderer.domElement.height
        );
        this.postParams.bloomEnabled = this.effectiveProfile.postProcessing.bloom;
        this.postParams.bloomThreshold = this.effectiveProfile.postProcessing.bloomThreshold;
        this.postParams.bloomIntensity = this.effectiveProfile.postProcessing.bloomIntensity || 0.5;
        this.postParams.vignetteStrength = this.effectiveProfile.postProcessing.vignette ? 0.14 : 0;
        this.postParams.colorGradeStrength = this.effectiveProfile.postProcessing.colorGrade ? 1.0 : 0;
        this.postParams.speedEffect = speedEffect;
        this.postParams.damagePulse = damagePulse;
        this.postParams.reducedMotion = this.settings.reducedMotion;
        this.postParams.exposure = exposure;
        if (this.postProcessor.render(this.renderer, this.scene, this.camera, this.postParams)) {
          this.lastFrameUsedPost = true;
          return;
        }
        this.postSupported = false;
      }
    }
    this.lastFrameUsedPost = false;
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
    this._camDesiredLook.set(k.x + s * lookAhead, k.y + 1.35, k.z + c * lookAhead);
    this._camDesiredEye.set(clampedX, desiredY, clampedZ);

    const smooth = this.settings.cameraSmoothing;
    const posRate = 1 - Math.exp(-8.5 * smooth * dt);
    const lookRate = 1 - Math.exp(-12 * smooth * dt);

    this.cameraEye.lerp(this._camDesiredEye, posRate);
    this.cameraTarget.lerp(this._camDesiredLook, lookRate);

    let shakeX = 0;
    let shakeY = 0;
    if (this.settings.cameraShake && !this.settings.reducedMotion && this.shakeIntensity > 0.01) {
      shakeX = (Math.random() - 0.5) * this.shakeIntensity * 0.55;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity * 0.45;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.4);
    } else {
      this.shakeIntensity = 0;
    }

    const fovBoost = this.settings.reducedMotion
      ? 0
      : k.turboRushTimer > 0
      ? 12
      : k.boosting
      ? 8
      : Math.min(5, k.speed * 0.15);
    const targetFov = this.settings.fov + fovBoost;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-6 * dt));
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.set(this.cameraEye.x + shakeX, this.cameraEye.y + shakeY, this.cameraEye.z);
    this.camera.lookAt(this.cameraTarget);
  }

  private animateEnvironment(timeSec: number, dt: number): void {
    this.particles.update(dt, this.settings.fov / 64);
    this.ribbons.update(dt);
    if (this.builtMap) {
      this.builtMap.animatedUniforms.uTime.value = this.settings.reducedMotion ? 0 : timeSec;
      if (this.builtMap.cloudsMesh && !this.settings.reducedMotion) {
        this.builtMap.cloudsMesh.rotation.y = timeSec * 0.012;
      }
      for (const bt of this.builtMap.boostTextures) {
        bt.offset.y = -(timeSec * 1.8) % 1;
      }
      if (this.builtMap.waterMesh && this.effectiveProfile.waterQuality === 'high') {
        if (!this.settings.reducedMotion) {
          for (const wt of this.builtMap.waterTextures) {
            wt.offset.x = (timeSec * 0.032) % 1;
            wt.offset.y = (timeSec * 0.022) % 1;
          }
        }
        this.builtMap.waterMesh.position.y = (this.builtMap.waterMesh.userData.baseY as number) +
          (this.settings.reducedMotion ? 0 : Math.sin(timeSec * 1.4) * 0.08);
      }
    }
    for (let i = 0; i < this.shockRingPool.length; i++) {
      const sr = this.shockRingPool[i]!;
      if (!sr.active) continue;
      sr.age += dt;
      if (sr.age >= sr.life) {
        sr.active = false;
        sr.group.visible = false;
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
    for (let i = 0; i < this.scorchPool.length; i++) {
      const sc = this.scorchPool[i]!;
      if (!sc.active) continue;
      sc.age += dt;
      if (sc.age >= sc.life) {
        sc.active = false;
        sc.mesh.visible = false;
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
    for (const mesh of [this.boxCubes, this.boxRings]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
    for (const sr of this.shockRingPool) {
      sr.ringMat.dispose();
      sr.arcMat.dispose();
    }
    for (const sc of this.scorchPool) sc.mat.dispose();
    this.showroom.traverse(node => {
      if (node instanceof THREE.InstancedMesh) node.dispose();
      if (node instanceof THREE.Mesh) { node.geometry.dispose(); node.material.dispose(); }
    });
    this.sunLight.shadow.dispose();
    this.envMapTex?.dispose();
    this.postProcessor?.dispose();
    this.particles.dispose();
    this.ribbons.dispose();
    this.groundEffects.dispose();
    this.mysteryBoxTex.dispose();
    this.renderer.dispose();
  }
}
