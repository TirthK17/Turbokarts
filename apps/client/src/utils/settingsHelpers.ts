import {
  DEFAULT_KEY_BINDINGS,
  GAME_CONFIG,
  type ControlAction,
  type GameSettings,
  type GraphicsPreset,
} from '@tka/shared';
import {
  collectDeviceAutoSignals,
  persistAutoTier,
  pickAutoTierFromSignals,
  PRESET_DESCRIPTIONS,
  QUALITY_PROFILES,
  type AutoTierSignals,
  type QualityTier,
} from '../rendering/QualityProfile.js';

export interface RebindResult {
  ok: boolean;
  error?: string;
  keyBindings?: Record<ControlAction, string[]>;
}

const ACTION_LABELS: Record<ControlAction, string> = {
  forward: 'Accelerate',
  back: 'Brake / Reverse',
  left: 'Steer Left',
  right: 'Steer Right',
  fire: 'Fire / Activate Weapon',
  drift: 'Drift',
  recover: 'Recover Kart',
  camera: 'Change Camera',
  scoreboard: 'Scoreboard',
  minimap: 'Toggle Minimap',
  settings: 'Settings',
  fullscreen: 'Fullscreen',
};

export function tryRebindKey(
  bindings: Record<ControlAction, string[]>,
  action: ControlAction,
  newCode: string,
  slotIndex = 0
): RebindResult {
  if (newCode === 'Escape') {
    return {
      ok: false,
      error: 'Escape cannot be rebound (reserved for Settings / Pause).',
    };
  }

  for (const [otherAction, keys] of Object.entries(bindings) as Array<[ControlAction, string[]]>) {
    for (let idx = 0; idx < keys.length; idx++) {
      if (otherAction === action && idx === slotIndex) continue;
      if (keys[idx] === newCode) {
        return {
          ok: false,
          error: `${newCode} is already assigned to "${ACTION_LABELS[otherAction] ?? otherAction}". Choose a different key.`,
        };
      }
    }
  }

  const existing = [...(bindings[action] ?? DEFAULT_KEY_BINDINGS[action] ?? [])];
  if (existing.length === 0) {
    existing.push(newCode);
  } else {
    const safeSlot = Math.max(0, Math.min(slotIndex, existing.length - 1));
    existing[safeSlot] = newCode;
  }

  return {
    ok: true,
    keyBindings: {
      ...bindings,
      [action]: existing,
    },
  };
}

export type DeviceGraphicsSignals = AutoTierSignals;
export type ResolvedQualityTier = QualityTier;
export { PRESET_DESCRIPTIONS };

export function pickAutoPresetFromSignals(signals: DeviceGraphicsSignals): ResolvedQualityTier {
  return pickAutoTierFromSignals(signals);
}

export function buildPresetPatch(
  preset: GraphicsPreset,
  resolvedAutoTier: ResolvedQualityTier = 'medium'
): Partial<GameSettings> {
  if (preset === 'custom') return { graphicsPreset: 'custom' };
  const effective = preset === 'auto' ? resolvedAutoTier : preset;
  const profile = QUALITY_PROFILES[effective];
  const particleLevel: 'low' | 'medium' | 'high' =
    effective === 'low' ? 'low' : effective === 'medium' ? 'medium' : 'high';
  return {
    graphicsPreset: preset,
    shadows: profile.shadowsEnabled,
    bloom: profile.postProcessing.bloom,
    particles: particleLevel,
    waterQuality: profile.waterQuality,
    environmentDetail: profile.environmentDetail,
    antialiasing: profile.antialiasing,
    renderScale: profile.recommendedRenderScale,
    adaptiveResolution: preset === 'auto',
  };
}

export async function measureFrameSampleMs(samples = 8): Promise<number> {
  if (typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') {
    return 16.6;
  }
  const deltas: number[] = [];
  let prev = performance.now();
  for (let i = 0; i < samples; i++) {
    await new Promise<void>((res) => requestAnimationFrame(() => res()));
    const now = performance.now();
    if (i > 0) deltas.push(now - prev);
    prev = now;
  }
  if (deltas.length === 0) return 16.6;
  return deltas.reduce((a, b) => a + b, 0) / deltas.length;
}

export async function detectAutoGraphicsTier(): Promise<ResolvedQualityTier> {
  const baseSignals = collectDeviceAutoSignals();
  const avgFrameMs = await measureFrameSampleMs(8);
  const tier = pickAutoTierFromSignals({
    ...baseSignals,
    avgFrameMs,
  });
  persistAutoTier(tier);
  return tier;
}

export function computeFillGridBotCount(activeHumans: number, currentBots: number, targetGrid = 6): number {
  const maxBotsAllowed = Math.max(0, GAME_CONFIG.maxPlayers - activeHumans);
  if (activeHumans >= targetGrid) {
    return Math.min(maxBotsAllowed, currentBots);
  }
  const needed = Math.max(0, targetGrid - activeHumans);
  return Math.min(maxBotsAllowed, Math.max(currentBots, needed));
}

export function formatMatchDurationLabel(totalSec: number): string {
  const clamped = Math.max(0, Math.round(totalSec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
