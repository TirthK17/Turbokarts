import {
  DEFAULT_KEY_BINDINGS,
  GAME_CONFIG,
  type ControlAction,
  type GameSettings,
  type GraphicsPreset,
} from '@tka/shared';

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

export interface DeviceGraphicsSignals {
  coarsePointer: boolean;
  deviceMemoryGb?: number;
  hardwareConcurrency?: number;
  avgFrameMs?: number;
}

export type ResolvedQualityTier = 'low' | 'medium' | 'high';

export const PRESET_DESCRIPTIONS: Record<GraphicsPreset, string> = {
  auto: 'Recommended for this device using hardware and frame timing.',
  low: 'Lower resolution, fewer effects and a still menu showcase to save GPU work.',
  medium: 'Balanced resolution, shadows and effects.',
  high: 'Full scenery, particles, animated water and emissive glow.',
  ultra: 'High detail with increased render resolution for sharper edges.',
  custom: 'Your individual graphics choices. Select a preset to reset graphics only.',
};

/** Auto uses the detail level applied by detection; custom keeps its chosen detail budget. */
export function getRenderTier(settings: GameSettings): ResolvedQualityTier | 'ultra' {
  const preset = settings.graphicsPreset;
  return preset === 'auto' || preset === 'custom' ? settings.environmentDetail : preset;
}

export function getRenderPixelRatio(settings: GameSettings, devicePixelRatio: number, adaptiveScale = 1): number {
  const tier = getRenderTier(settings);
  const cap = tier === 'low' ? 0.85 : tier === 'medium' ? 1.15 : 1.5;
  const clampedAdaptive = Math.max(0.6, Math.min(1, adaptiveScale));
  return Math.min(devicePixelRatio || 1, cap) * Math.max(0.5, Math.min(1.5, settings.renderScale)) * clampedAdaptive;
}

export function pickAutoPresetFromSignals(signals: DeviceGraphicsSignals): ResolvedQualityTier {
  const { coarsePointer, deviceMemoryGb, hardwareConcurrency, avgFrameMs } = signals;

  if (
    (coarsePointer && deviceMemoryGb !== undefined && deviceMemoryGb <= 4) ||
    (deviceMemoryGb !== undefined && deviceMemoryGb <= 2) ||
    (hardwareConcurrency !== undefined && hardwareConcurrency <= 2) ||
    (avgFrameMs !== undefined && avgFrameMs > 28)
  ) {
    return 'low';
  }

  if (
    coarsePointer ||
    (deviceMemoryGb !== undefined && deviceMemoryGb <= 6) ||
    (hardwareConcurrency !== undefined && hardwareConcurrency <= 4) ||
    (avgFrameMs !== undefined && avgFrameMs > 19.5)
  ) {
    return 'medium';
  }

  return 'high';
}

export function buildPresetPatch(
  preset: GraphicsPreset,
  resolvedAutoTier: ResolvedQualityTier = 'medium'
): Partial<GameSettings> {
  if (preset === 'custom') return { graphicsPreset: 'custom' };
  const effective = preset === 'auto' ? resolvedAutoTier : preset;
  if (effective === 'low') {
    return {
      graphicsPreset: preset,
      shadows: false,
      bloom: false,
      particles: 'low',
      waterQuality: 'low',
      environmentDetail: 'low',
      antialiasing: false,
      renderScale: 0.85,
      adaptiveResolution: preset === 'auto',
    };
  }
  if (effective === 'medium') {
    return {
      graphicsPreset: preset,
      shadows: true,
      bloom: false,
      particles: 'medium',
      waterQuality: 'low',
      environmentDetail: 'medium',
      antialiasing: true,
      renderScale: 1.0,
      adaptiveResolution: preset === 'auto',
    };
  }
  return {
    graphicsPreset: preset,
    shadows: true,
    bloom: true,
    particles: 'high',
    waterQuality: 'high',
    environmentDetail: 'high',
    antialiasing: true,
    renderScale: preset === 'ultra' ? 1.25 : 1.0,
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
  const coarsePointer =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  const nav = typeof navigator !== 'undefined' ? (navigator as { deviceMemory?: number; hardwareConcurrency?: number }) : {};
  const avgFrameMs = await measureFrameSampleMs(8);
  return pickAutoPresetFromSignals({
    coarsePointer,
    deviceMemoryGb: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
    avgFrameMs,
  });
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
