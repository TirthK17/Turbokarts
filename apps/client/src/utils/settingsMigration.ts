import { DEFAULT_SETTINGS, DEFAULT_KEY_BINDINGS, type ControlAction, type GameSettings } from '@tka/shared';

function clampNum(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

export function migrateSettings(raw: unknown): GameSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_SETTINGS, keyBindings: Object.fromEntries(Object.entries(DEFAULT_KEY_BINDINGS).map(([key, keys]) => [key, [...keys]])) as Record<ControlAction, string[]> };
  }
  const parsed = raw as Partial<Record<keyof GameSettings, unknown>>;
  const rawBindings =
    parsed.keyBindings && typeof parsed.keyBindings === 'object'
      ? (parsed.keyBindings as Partial<Record<keyof typeof DEFAULT_KEY_BINDINGS, unknown>>)
      : {};
  const mergedBindings = Object.fromEntries(Object.entries(DEFAULT_KEY_BINDINGS).map(([key, keys]) => [key, [...keys]])) as Record<ControlAction, string[]>;
  for (const action of Object.keys(DEFAULT_KEY_BINDINGS) as Array<keyof typeof DEFAULT_KEY_BINDINGS>) {
    const candidate = rawBindings[action];
    if (Array.isArray(candidate) && candidate.length > 0 && candidate.every((k) => typeof k === 'string' && k.length > 0)) {
      mergedBindings[action] = candidate.slice(0, 3);
    }
  }
  const rawFps = parsed.fpsLimit;
  const fpsLimit: 0 | 30 | 60 | 120 =
    rawFps === 30 || rawFps === 60 || rawFps === 120 || rawFps === 0 ? rawFps : DEFAULT_SETTINGS.fpsLimit;

  const graphicsPreset = pickEnum(parsed.graphicsPreset, ['low', 'medium', 'high', 'ultra', 'auto', 'custom'], DEFAULT_SETTINGS.graphicsPreset);
  const adaptiveResolution =
    typeof parsed.adaptiveResolution === 'boolean'
      ? parsed.adaptiveResolution
      : graphicsPreset === 'auto'
        ? DEFAULT_SETTINGS.adaptiveResolution
        : false;

  return {
    ...DEFAULT_SETTINGS,
    graphicsPreset,
    renderScale: clampNum(parsed.renderScale, DEFAULT_SETTINGS.renderScale, 0.5, 1.5),
    adaptiveResolution,
    fpsLimit,
    fov: clampNum(parsed.fov, DEFAULT_SETTINGS.fov, 50, 90),
    shadows: typeof parsed.shadows === 'boolean' ? parsed.shadows : DEFAULT_SETTINGS.shadows,
    bloom: typeof parsed.bloom === 'boolean' ? parsed.bloom : DEFAULT_SETTINGS.bloom,
    particles: pickEnum(parsed.particles, ['low', 'medium', 'high'], DEFAULT_SETTINGS.particles),
    waterQuality: pickEnum(parsed.waterQuality, ['low', 'high'], DEFAULT_SETTINGS.waterQuality),
    environmentDetail: pickEnum(parsed.environmentDetail, ['low', 'medium', 'high'], DEFAULT_SETTINGS.environmentDetail),
    antialiasing: typeof parsed.antialiasing === 'boolean' ? parsed.antialiasing : DEFAULT_SETTINGS.antialiasing,
    cameraShake: typeof parsed.cameraShake === 'boolean' ? parsed.cameraShake : DEFAULT_SETTINGS.cameraShake,
    reducedMotion: typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : DEFAULT_SETTINGS.reducedMotion,
    cameraDistance: clampNum(parsed.cameraDistance, DEFAULT_SETTINGS.cameraDistance, 5, 14),
    cameraHeight: clampNum(parsed.cameraHeight, DEFAULT_SETTINGS.cameraHeight, 2, 8),
    cameraSmoothing: clampNum(parsed.cameraSmoothing, DEFAULT_SETTINGS.cameraSmoothing, 0.2, 2),
    steeringSensitivity: clampNum(parsed.steeringSensitivity, DEFAULT_SETTINGS.steeringSensitivity, 0.5, 2),
    mouseFire: typeof parsed.mouseFire === 'boolean' ? parsed.mouseFire : DEFAULT_SETTINGS.mouseFire,
    controlScheme: pickEnum(parsed.controlScheme, ['auto', 'keyboard', 'touch', 'gamepad'], DEFAULT_SETTINGS.controlScheme),
    touchLayout: pickEnum(parsed.touchLayout, ['dual_stick', 'buttons'], DEFAULT_SETTINGS.touchLayout),
    keyBindings: mergedBindings,
    masterVolume: clampNum(parsed.masterVolume, DEFAULT_SETTINGS.masterVolume, 0, 1),
    musicVolume: clampNum(parsed.musicVolume, DEFAULT_SETTINGS.musicVolume, 0, 1),
    sfxVolume: clampNum(parsed.sfxVolume, DEFAULT_SETTINGS.sfxVolume, 0, 1),
    engineVolume: clampNum(parsed.engineVolume, DEFAULT_SETTINGS.engineVolume, 0, 1),
    weaponVolume: clampNum(parsed.weaponVolume, DEFAULT_SETTINGS.weaponVolume, 0, 1),
    uiVolume: clampNum(parsed.uiVolume, DEFAULT_SETTINGS.uiVolume, 0, 1),
    muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_SETTINGS.muted,
    showFps: typeof parsed.showFps === 'boolean' ? parsed.showFps : DEFAULT_SETTINGS.showFps,
    showRenderStats: typeof parsed.showRenderStats === 'boolean' ? parsed.showRenderStats : DEFAULT_SETTINGS.showRenderStats,
    showMinimap: typeof parsed.showMinimap === 'boolean' ? parsed.showMinimap : DEFAULT_SETTINGS.showMinimap,
    networkDebugOverlay: typeof parsed.networkDebugOverlay === 'boolean' ? parsed.networkDebugOverlay : DEFAULT_SETTINGS.networkDebugOverlay,
  };
}

