import type { GameSettings, GraphicsPreset } from '@tka/shared';

export type QualityTier = 'low' | 'medium' | 'high' | 'ultra';
export type ShadowQualityType = 'none' | 'basic' | 'pcf' | 'pcf_soft';
export type ShaderQualityLevel = 'lambert' | 'toon' | 'pbr' | 'clearcoat';

export interface PostProcessingConfig {
  enabled: boolean;
  bloom: boolean;
  bloomDownsample: number;
  bloomIntensity: number;
  bloomThreshold: number;
  vignette: boolean;
  colorGrade: boolean;
}

export interface QualityProfile {
  tier: QualityTier;
  label: string;
  description: string;
  dprCap: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  shadowType: ShadowQualityType;
  shadowFrustumHalf: number;
  shadowDistance: number;
  antialiasing: boolean;
  postProcessing: PostProcessingConfig;
  particleBudget: number;
  trailCount: number;
  propDensity: number;
  environmentDetail: 'low' | 'medium' | 'high';
  drawDistance: number;
  envMapQuality: 'none' | 'procedural_pmrem';
  waterQuality: 'low' | 'high';
  kartShaderQuality: ShaderQualityLevel;
  propShaderQuality: 'lambert' | 'toon';
  maxNameplates: number;
  nameplateDistance: number;
  floorTextureSize: 512 | 1024;
  anisotropy: 1 | 2 | 4;
  recommendedRenderScale: number;
  targetFrameMs: number;
}

export const QUALITY_PROFILES: Record<QualityTier, QualityProfile> = {
  low: {
    tier: 'low',
    label: 'Low',
    description: 'Fast battery-friendly look with blob shadows, flat water, and 150 particles.',
    dprCap: 0.85,
    shadowsEnabled: false,
    shadowMapSize: 0,
    shadowType: 'none',
    shadowFrustumHalf: 0,
    shadowDistance: 0,
    antialiasing: false,
    postProcessing: {
      enabled: false,
      bloom: false,
      bloomDownsample: 2,
      bloomIntensity: 0,
      bloomThreshold: 1,
      vignette: false,
      colorGrade: false,
    },
    particleBudget: 150,
    trailCount: 0,
    propDensity: 0.45,
    environmentDetail: 'low',
    drawDistance: 210,
    envMapQuality: 'none',
    waterQuality: 'low',
    kartShaderQuality: 'lambert',
    propShaderQuality: 'lambert',
    maxNameplates: 6,
    nameplateDistance: 55,
    floorTextureSize: 512,
    anisotropy: 1,
    recommendedRenderScale: 0.85,
    targetFrameMs: 33.3,
  },
  medium: {
    tier: 'medium',
    label: 'Medium',
    description: 'Balanced stylised toon shading, 1024 directional shadows, and 400 particles.',
    dprCap: 1.15,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowType: 'pcf',
    shadowFrustumHalf: 44,
    shadowDistance: 44,
    antialiasing: false,
    postProcessing: {
      enabled: false,
      bloom: false,
      bloomDownsample: 2,
      bloomIntensity: 0.35,
      bloomThreshold: 0.82,
      vignette: true,
      colorGrade: true,
    },
    particleBudget: 400,
    trailCount: 120,
    propDensity: 0.75,
    environmentDetail: 'medium',
    drawDistance: 270,
    envMapQuality: 'none',
    waterQuality: 'low',
    kartShaderQuality: 'toon',
    propShaderQuality: 'toon',
    maxNameplates: 12,
    nameplateDistance: 85,
    floorTextureSize: 512,
    anisotropy: 2,
    recommendedRenderScale: 1.0,
    targetFrameMs: 20.0,
  },
  high: {
    tier: 'high',
    label: 'High',
    description: 'Sharp 2048 shadows, MSAA, half-res bloom glow, reflections, and 800 particles.',
    dprCap: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowType: 'pcf',
    shadowFrustumHalf: 52,
    shadowDistance: 52,
    antialiasing: true,
    postProcessing: {
      enabled: true,
      bloom: true,
      bloomDownsample: 2,
      bloomIntensity: 0.55,
      bloomThreshold: 0.75,
      vignette: true,
      colorGrade: true,
    },
    particleBudget: 800,
    trailCount: 200,
    propDensity: 1.0,
    environmentDetail: 'high',
    drawDistance: 330,
    envMapQuality: 'procedural_pmrem',
    waterQuality: 'high',
    kartShaderQuality: 'clearcoat',
    propShaderQuality: 'toon',
    maxNameplates: 16,
    nameplateDistance: 110,
    floorTextureSize: 1024,
    anisotropy: 4,
    recommendedRenderScale: 1.0,
    targetFrameMs: 16.7,
  },
  ultra: {
    tier: 'ultra',
    label: 'Ultra',
    description: 'Maximum clarity, soft shadows, clearcoat karts, crisp bloom, and 1,200 particles.',
    dprCap: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowType: 'pcf_soft',
    shadowFrustumHalf: 60,
    shadowDistance: 60,
    antialiasing: true,
    postProcessing: {
      enabled: true,
      bloom: true,
      bloomDownsample: 2,
      bloomIntensity: 0.72,
      bloomThreshold: 0.7,
      vignette: true,
      colorGrade: true,
    },
    particleBudget: 1200,
    trailCount: 240,
    propDensity: 1.0,
    environmentDetail: 'high',
    drawDistance: 380,
    envMapQuality: 'procedural_pmrem',
    waterQuality: 'high',
    kartShaderQuality: 'clearcoat',
    propShaderQuality: 'toon',
    maxNameplates: 20,
    nameplateDistance: 140,
    floorTextureSize: 1024,
    anisotropy: 4,
    recommendedRenderScale: 1.2,
    targetFrameMs: 16.7,
  },
};

export const PRESET_DESCRIPTIONS: Record<GraphicsPreset, string> = {
  auto: 'Automatically detects your hardware and dynamically scales resolution to hold frame rate.',
  low: QUALITY_PROFILES.low.description,
  medium: QUALITY_PROFILES.medium.description,
  high: QUALITY_PROFILES.high.description,
  ultra: QUALITY_PROFILES.ultra.description,
  custom: 'Custom mix of manual graphics toggles tailored for your setup.',
};

export interface EffectiveQualityProfile extends QualityProfile {
  preset: GraphicsPreset;
  effectiveRenderScale: number;
  effectiveDpr: number;
  adaptiveActive: boolean;
}

const PARTICLE_SETTING_BUDGET: Record<'low' | 'medium' | 'high', number> = {
  low: 150,
  medium: 400,
  high: 800,
};

const ENV_SETTING_DENSITY: Record<'low' | 'medium' | 'high', number> = {
  low: 0.45,
  medium: 0.75,
  high: 1.0,
};

export function resolveEffectiveQualityProfile(
  settings: GameSettings,
  resolvedAutoTier: QualityTier = 'medium',
  dynamicScale?: number
): EffectiveQualityProfile {
  const baseTier: QualityTier =
    settings.graphicsPreset === 'auto'
      ? resolvedAutoTier
      : settings.graphicsPreset === 'custom'
      ? 'high'
      : settings.graphicsPreset;

  const base = QUALITY_PROFILES[baseTier];
  const adaptiveActive = settings.graphicsPreset === 'auto' || settings.adaptiveResolution;
  const clampedBaseScale = Math.max(0.5, Math.min(1.5, settings.renderScale));
  const activeScale =
    adaptiveActive && dynamicScale !== undefined
      ? Math.max(0.6, Math.min(clampedBaseScale, dynamicScale))
      : clampedBaseScale;
  const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const effectiveDpr = Math.max(0.5, Math.min(rawDpr, base.dprCap) * activeScale);

  const isPresetDriven = settings.graphicsPreset !== 'custom';
  const shadowsEnabled = isPresetDriven ? base.shadowsEnabled : settings.shadows;
  const bloomEnabled = isPresetDriven ? base.postProcessing.bloom : settings.bloom;
  const waterQuality = isPresetDriven ? base.waterQuality : settings.waterQuality;
  const environmentDetail = isPresetDriven ? base.environmentDetail : settings.environmentDetail;
  const propDensity = isPresetDriven ? base.propDensity : ENV_SETTING_DENSITY[settings.environmentDetail];
  const particleBudget = isPresetDriven
    ? base.particleBudget
    : settings.particles === 'high' && settings.renderScale > 1.1
    ? 1000
    : PARTICLE_SETTING_BUDGET[settings.particles];
  const antialiasing = isPresetDriven ? base.antialiasing : settings.antialiasing;
  const trailCount =
    settings.particles === 'low' ? 0 : isPresetDriven ? base.trailCount : settings.particles === 'medium' ? 120 : 200;

  return {
    ...base,
    preset: settings.graphicsPreset,
    shadowsEnabled,
    shadowMapSize: shadowsEnabled ? base.shadowMapSize || 1024 : 0,
    shadowType: shadowsEnabled ? (base.shadowType === 'none' ? 'pcf' : base.shadowType) : 'none',
    shadowFrustumHalf: shadowsEnabled ? base.shadowFrustumHalf || 44 : 0,
    shadowDistance: shadowsEnabled ? base.shadowDistance || 44 : 0,
    antialiasing,
    waterQuality,
    environmentDetail,
    propDensity,
    particleBudget,
    trailCount,
    postProcessing: {
      ...base.postProcessing,
      enabled: baseTier === 'low' ? false : bloomEnabled || base.postProcessing.enabled,
      bloom: bloomEnabled,
    },
    effectiveRenderScale: activeScale,
    effectiveDpr,
    adaptiveActive,
  };
}

export interface AutoTierSignals {
  coarsePointer: boolean;
  hardwareConcurrency?: number;
  deviceMemoryGb?: number;
  glRenderer?: string;
  maxTextureSize?: number;
  avgFrameMs?: number;
}

const WEAK_GPU_REGEX = /swiftshader|llvmpipe|software|mali-4|mali-t7|adreno \(tm\) 3|adreno 3|adreno \(tm\) 4|powervr|intel\(r\) hd graphics [234]\d{3}/i;
const MID_GPU_REGEX = /mali-g5|adreno \(tm\) 5|adreno \(tm\) 61|intel\(r\) uhd|iris\(r\) xe|apple gpu/i;

export function pickAutoTierFromSignals(signals: AutoTierSignals): QualityTier {
  const {
    coarsePointer,
    hardwareConcurrency,
    deviceMemoryGb,
    glRenderer,
    maxTextureSize,
    avgFrameMs,
  } = signals;

  const isSoftwareOrTinyGpu =
    (glRenderer !== undefined && WEAK_GPU_REGEX.test(glRenderer)) ||
    (maxTextureSize !== undefined && maxTextureSize > 0 && maxTextureSize <= 2048);

  if (
    isSoftwareOrTinyGpu ||
    (coarsePointer && deviceMemoryGb !== undefined && deviceMemoryGb <= 4) ||
    (deviceMemoryGb !== undefined && deviceMemoryGb <= 2) ||
    (hardwareConcurrency !== undefined && hardwareConcurrency <= 2) ||
    (avgFrameMs !== undefined && avgFrameMs > 28)
  ) {
    return 'low';
  }

  const isMidGpu =
    (glRenderer !== undefined && MID_GPU_REGEX.test(glRenderer)) ||
    (maxTextureSize !== undefined && maxTextureSize > 0 && maxTextureSize <= 4096);

  if (
    coarsePointer ||
    isMidGpu ||
    (deviceMemoryGb !== undefined && deviceMemoryGb <= 6) ||
    (hardwareConcurrency !== undefined && hardwareConcurrency <= 4) ||
    (avgFrameMs !== undefined && avgFrameMs > 19.5)
  ) {
    return 'medium';
  }

  return 'high';
}

export function probeWebGLSignals(gl: WebGLRenderingContext | WebGL2RenderingContext | null): {
  glRenderer: string;
  maxTextureSize: number;
  floatTargetsSupported: boolean;
} {
  if (!gl) {
    return { glRenderer: 'unknown', maxTextureSize: 0, floatTargetsSupported: false };
  }
  let glRenderer = 'unknown';
  let maxTextureSize = 4096;
  let floatTargetsSupported = false;
  try {
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugExt) {
      glRenderer = String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) ?? 'unknown');
    } else {
      glRenderer = String(gl.getParameter(gl.RENDERER) ?? 'unknown');
    }
    maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) ?? 4096) || 4096;
    const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    floatTargetsSupported = isWebGL2
      ? Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
      : Boolean(gl.getExtension('OES_texture_half_float') || gl.getExtension('OES_texture_float'));
  } catch {
    // Ignore capability query errors on restricted browsers
  }
  return { glRenderer, maxTextureSize, floatTargetsSupported };
}

export function collectDeviceAutoSignals(gl?: WebGLRenderingContext | WebGL2RenderingContext | null): AutoTierSignals {
  const coarsePointer =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as { deviceMemory?: number; hardwareConcurrency?: number })
      : {};
  const glInfo = gl ? probeWebGLSignals(gl) : undefined;
  return {
    coarsePointer,
    hardwareConcurrency: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : undefined,
    deviceMemoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : undefined,
    glRenderer: glInfo?.glRenderer,
    maxTextureSize: glInfo?.maxTextureSize,
  };
}

const AUTO_TIER_STORAGE_KEY = 'tka.autoTier.v1';

export function readPersistedAutoTier(): QualityTier | null {
  try {
    const val = localStorage.getItem(AUTO_TIER_STORAGE_KEY);
    if (val === 'low' || val === 'medium' || val === 'high' || val === 'ultra') {
      return val;
    }
  } catch {
    // Ignore storage read issues
  }
  return null;
}

export function persistAutoTier(tier: QualityTier): void {
  try {
    localStorage.setItem(AUTO_TIER_STORAGE_KEY, tier);
  } catch {
    // Ignore storage write issues
  }
}

export interface DynamicResolutionOptions {
  minScale?: number;
  stepDown?: number;
  stepUp?: number;
  windowDurationSec?: number;
  cooldownSec?: number;
  downRatio?: number;
  upRatio?: number;
  requiredUpWindows?: number;
}

/**
 * Hysteresis-guarded 1-second dynamic resolution scaler.
 * Lowers resolution smoothly when frame times exceed budget and recovers slowly only after sustained headroom.
 */
export class DynamicResolutionScaler {
  private readonly minScale: number;
  private readonly stepDown: number;
  private readonly stepUp: number;
  private readonly windowDurationSec: number;
  private readonly cooldownSec: number;
  private readonly downRatio: number;
  private readonly upRatio: number;
  private readonly requiredUpWindows: number;

  private scale = 1.0;
  private windowElapsedSec = 0;
  private windowFrameSumMs = 0;
  private windowFrames = 0;
  private cooldownRemainingSec = 0;
  private consecutiveFastWindows = 0;

  constructor(opts: DynamicResolutionOptions = {}) {
    this.minScale = opts.minScale ?? 0.6;
    this.stepDown = opts.stepDown ?? 0.05;
    this.stepUp = opts.stepUp ?? 0.05;
    this.windowDurationSec = opts.windowDurationSec ?? 1.0;
    this.cooldownSec = opts.cooldownSec ?? 2.0;
    this.downRatio = opts.downRatio ?? 1.18;
    this.upRatio = opts.upRatio ?? 0.78;
    this.requiredUpWindows = opts.requiredUpWindows ?? 4;
  }

  getScale(): number {
    return this.scale;
  }

  reset(baseScale = 1.0): void {
    this.scale = Math.max(this.minScale, Math.min(1.5, baseScale));
    this.windowElapsedSec = 0;
    this.windowFrameSumMs = 0;
    this.windowFrames = 0;
    this.cooldownRemainingSec = 0;
    this.consecutiveFastWindows = 0;
  }

  update(dtSec: number, frameMs: number, baseScale: number, targetFrameMs: number, enabled: boolean): boolean {
    const safeBase = Math.max(this.minScale, Math.min(1.5, baseScale));
    if (!enabled) {
      const changed = Math.abs(this.scale - safeBase) > 0.001;
      this.reset(safeBase);
      return changed;
    }

    if (this.scale > safeBase) {
      this.scale = safeBase;
    }

    this.cooldownRemainingSec = Math.max(0, this.cooldownRemainingSec - dtSec);
    this.windowElapsedSec += dtSec;
    this.windowFrameSumMs += frameMs;
    this.windowFrames += 1;

    if (this.windowElapsedSec < this.windowDurationSec || this.windowFrames === 0) {
      return false;
    }

    const avgMs = this.windowFrameSumMs / this.windowFrames;
    this.windowElapsedSec = 0;
    this.windowFrameSumMs = 0;
    this.windowFrames = 0;

    if (avgMs > targetFrameMs * this.downRatio) {
      this.consecutiveFastWindows = 0;
      if (this.cooldownRemainingSec <= 0 && this.scale > this.minScale + 0.001) {
        this.scale = Number(Math.max(this.minScale, this.scale - this.stepDown).toFixed(2));
        this.cooldownRemainingSec = this.cooldownSec;
        return true;
      }
      return false;
    }

    if (avgMs < targetFrameMs * this.upRatio) {
      this.consecutiveFastWindows += 1;
      if (
        this.consecutiveFastWindows >= this.requiredUpWindows &&
        this.cooldownRemainingSec <= 0 &&
        this.scale < safeBase - 0.001
      ) {
        this.scale = Number(Math.min(safeBase, this.scale + this.stepUp).toFixed(2));
        this.consecutiveFastWindows = 0;
        this.cooldownRemainingSec = this.cooldownSec * 1.5;
        return true;
      }
    } else {
      // Deadband between 0.78x and 1.18x prevents oscillation
      this.consecutiveFastWindows = 0;
    }

    return false;
  }
}
