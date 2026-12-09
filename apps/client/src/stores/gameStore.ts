import { create } from 'zustand';
import {
  ACHIEVEMENTS,
  computeLevelFromXp,
  createDefaultProfile,
  DEFAULT_KEY_BINDINGS,
  DEFAULT_LOADOUT,
  DEFAULT_SETTINGS,
  getLocalDateKey,
  type BotDifficulty,
  type GameSettings,
  type GraphicsPreset,
  type KartLoadout,
  type KartStateSnapshot,
  type KillFeedEntry,
  type MapId,
  type MatchPhase,
  type MatchSnapshot,
  type PlayerProfile,
  type RoomDirectoryEntry,
  type WeaponId,
} from '@tka/shared';
import { readPersistedAutoTier, type QualityTier } from '../rendering/QualityProfile.js';

export type AppScreen =
  | 'menu'
  | 'lobby'
  | 'playing'
  | 'garage'
  | 'maps'
  | 'leaderboard'
  | 'howtoplay';

export type CameraMode = 'chase' | 'far' | 'hood';

export interface RenderDebugStats {
  tier: QualityTier;
  preset: GraphicsPreset;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  dynamicScale: number;
  effectiveDpr: number;
  postProcessing: boolean;
  shadowsEnabled: boolean;
  glRenderer: string;
}

export interface HudState {
  phase: MatchPhase;
  timeRemainingSec: number;
  phaseTimerSec: number;
  localId: string;
  localKart: KartStateSnapshot | null;
  leaderboard: KartStateSnapshot[];
  killFeed: KillFeedEntry[];
  rouletteWeapon: WeaponId | null;
  rouletteSpinning: boolean;
  seekerLockWarning: boolean;
  bannerText: string | null;
  bannerColor: string;
  pingMs: number;
  fps: number;
  renderDebug: RenderDebugStats;
  netDebug: {
    pingMs: number;
    jitterMs: number;
    snapshotIntervalMs: number;
    interpBufferMs: number;
    extrapolationCount: number;
    correctionCount: number;
    lastCorrectionM: number;
    maxCorrectionM: number;
  };
  hitMarkerTimer: number;
  damageFlashTimer: number;
  damageDirAngle: number;
  activePlayers: number;
  maxPlayers: number;
  spectators: number;
  isSpectator: boolean;
  roomCode: string;
  roomName: string;
  isPrivate: boolean;
  hostId: string;
  mapId: MapId;
  botDifficulty: BotDifficulty;
}

const SETTINGS_KEY = 'tka.settings.v2';
const PROFILE_KEY = 'tka.profile.v2';

function clampNum(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

export function migrateSettings(raw: unknown): GameSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_KEY_BINDINGS } };
  }
  const parsed = raw as Partial<Record<keyof GameSettings, unknown>>;
  const rawBindings =
    parsed.keyBindings && typeof parsed.keyBindings === 'object'
      ? (parsed.keyBindings as Partial<Record<keyof typeof DEFAULT_KEY_BINDINGS, unknown>>)
      : {};
  const mergedBindings = { ...DEFAULT_KEY_BINDINGS };
  for (const action of Object.keys(DEFAULT_KEY_BINDINGS) as Array<keyof typeof DEFAULT_KEY_BINDINGS>) {
    const candidate = rawBindings[action];
    if (Array.isArray(candidate) && candidate.every((k) => typeof k === 'string' && k.length > 0)) {
      mergedBindings[action] = candidate.slice(0, 3);
    }
  }
  const rawFps = parsed.fpsLimit;
  const fpsLimit: 0 | 30 | 60 | 120 =
    rawFps === 30 || rawFps === 60 || rawFps === 120 || rawFps === 0 ? rawFps : DEFAULT_SETTINGS.fpsLimit;

  return {
    ...DEFAULT_SETTINGS,
    graphicsPreset: pickEnum(parsed.graphicsPreset, ['low', 'medium', 'high', 'ultra', 'auto', 'custom'], DEFAULT_SETTINGS.graphicsPreset),
    renderScale: clampNum(parsed.renderScale, DEFAULT_SETTINGS.renderScale, 0.5, 1.5),
    adaptiveResolution: typeof parsed.adaptiveResolution === 'boolean' ? parsed.adaptiveResolution : DEFAULT_SETTINGS.adaptiveResolution,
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
    renderStatsOverlay: typeof parsed.renderStatsOverlay === 'boolean' ? parsed.renderStatsOverlay : DEFAULT_SETTINGS.renderStatsOverlay,
    showMinimap: typeof parsed.showMinimap === 'boolean' ? parsed.showMinimap : DEFAULT_SETTINGS.showMinimap,
    networkDebugOverlay: typeof parsed.networkDebugOverlay === 'boolean' ? parsed.networkDebugOverlay : DEFAULT_SETTINGS.networkDebugOverlay,
  };
}

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return migrateSettings(null);
    return migrateSettings(JSON.parse(raw));
  } catch {
    return migrateSettings(null);
  }
}

function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const def = createDefaultProfile();
    const today = getLocalDateKey();
    const daily =
      parsed.dailyChallenge && parsed.dailyChallenge.dateKey === today
        ? parsed.dailyChallenge
        : def.dailyChallenge;
    return {
      ...def,
      ...parsed,
      dailyChallenge: daily,
      loadout: { ...DEFAULT_LOADOUT, ...(parsed.loadout ?? {}) },
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 25) : [],
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements) ? parsed.unlockedAchievements : [],
    };
  } catch {
    return createDefaultProfile();
  }
}

function persistSettings(s: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // Ignore storage quota errors
  }
}

function persistProfile(p: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch {
    // Ignore storage quota errors
  }
}

export interface StoreState {
  screen: AppScreen;
  settingsOpen: boolean;
  scoreboardOpen: boolean;
  cameraMode: CameraMode;
  loadingStatus: { active: boolean; progress: number; message: string; tip: string };
  errorModal: { title: string; message: string } | null;
  serverStatus: { reachable: boolean; onlinePlayers: number; rooms: RoomDirectoryEntry[]; version: string };
  practiceConfig: {
    mapId: MapId;
    botCount: number;
    botDifficulty: BotDifficulty;
    matchDurationSec: number;
  };
  profile: PlayerProfile;
  settings: GameSettings;
  resolvedAutoTier: QualityTier;
  hud: HudState;
  latestSnapshot: MatchSnapshot | null;
  sessionMode: 'none' | 'practice' | 'online';

  setScreen: (screen: AppScreen) => void;
  setSettingsOpen: (open: boolean) => void;
  setScoreboardOpen: (open: boolean) => void;
  cycleCameraMode: () => void;
  setLoading: (active: boolean, progress?: number, message?: string) => void;
  setErrorModal: (err: { title: string; message: string } | null) => void;
  setServerStatus: (status: Partial<StoreState['serverStatus']>) => void;
  setPracticeConfig: (patch: Partial<StoreState['practiceConfig']>) => void;
  setGuestName: (name: string) => void;
  updateLoadout: (patch: Partial<KartLoadout>) => void;
  updateSettings: (patch: Partial<GameSettings>) => void;
  setResolvedAutoTier: (tier: QualityTier) => void;
  restoreDefaultSettings: () => void;
  setSessionMode: (mode: 'none' | 'practice' | 'online') => void;
  updateHud: (patch: Partial<HudState>) => void;
  setSnapshot: (snap: MatchSnapshot | null) => void;
  recordMatchResult: (params: {
    matchId: string;
    mapId: MapId;
    mode: 'online' | 'practice';
    rank: number;
    players: number;
    kills: number;
    deaths: number;
    assists: number;
    boxesCollected: number;
    driftBoosts: number;
    bestStreak: number;
    durationSec: number;
  }) => void;
}

const TIPS = [
  'Hold Drift (Shift) while cornering to charge a 2-stage Turbo Boost!',
  'Collect Mystery Boxes on elevated bridges and ramps for rare Meteor Orbs.',
  'Use Frost Pulse to slow fast leaders or Pop Mine behind tight corners.',
  'Touch and gamepad users can swap control layouts anytime in Settings.',
  'Spawn protection lasts 2 seconds — reposition quickly when re-entering combat!',
];

const INITIAL_HUD: HudState = {
  phase: 'waiting',
  timeRemainingSec: 600,
  phaseTimerSec: 0,
  localId: 'local',
  localKart: null,
  leaderboard: [],
  killFeed: [],
  rouletteWeapon: null,
  rouletteSpinning: false,
  seekerLockWarning: false,
  bannerText: null,
  bannerColor: '#22d3ee',
  pingMs: 0,
  fps: 60,
  renderDebug: {
    tier: readPersistedAutoTier() ?? 'medium',
    preset: 'auto',
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    dynamicScale: 1,
    effectiveDpr: 1,
    postProcessing: false,
    shadowsEnabled: true,
    glRenderer: 'unknown',
  },
  netDebug: {
    pingMs: 0,
    jitterMs: 0,
    snapshotIntervalMs: 50,
    interpBufferMs: 125,
    extrapolationCount: 0,
    correctionCount: 0,
    lastCorrectionM: 0,
    maxCorrectionM: 0,
  },
  hitMarkerTimer: 0,
  damageFlashTimer: 0,
  damageDirAngle: 0,
  activePlayers: 0,
  maxPlayers: 20,
  spectators: 0,
  isSpectator: false,
  roomCode: '',
  roomName: '',
  isPrivate: false,
  hostId: '',
  mapId: 'tropical_turbo_bay',
  botDifficulty: 'normal',
};

export const useGameStore = create<StoreState>((set) => ({
  screen: 'menu',
  settingsOpen: false,
  scoreboardOpen: false,
  cameraMode: 'chase',
  loadingStatus: {
    active: false,
    progress: 0,
    message: 'Initializing Arena...',
    tip: TIPS[0]!,
  },
  errorModal: null,
  serverStatus: {
    reachable: false,
    onlinePlayers: 0,
    rooms: [],
    version: '0.2.0',
  },
  practiceConfig: {
    mapId: 'tropical_turbo_bay',
    botCount: 7,
    botDifficulty: 'normal',
    matchDurationSec: 600,
  },
  profile: loadProfile(),
  settings: loadSettings(),
  resolvedAutoTier: readPersistedAutoTier() ?? 'medium',
  hud: INITIAL_HUD,
  latestSnapshot: null,
  sessionMode: 'none',

  setScreen: (screen) => set({ screen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setScoreboardOpen: (scoreboardOpen) => set({ scoreboardOpen }),
  cycleCameraMode: () =>
    set((s) => ({
      cameraMode: s.cameraMode === 'chase' ? 'far' : s.cameraMode === 'far' ? 'hood' : 'chase',
    })),
  setLoading: (active, progress = 0, message = 'Loading Arena...') =>
    set({
      loadingStatus: {
        active,
        progress,
        message,
        tip: TIPS[Math.floor(Math.random() * TIPS.length)]!,
      },
    }),
  setErrorModal: (errorModal) => set({ errorModal }),
  setServerStatus: (patch) =>
    set((s) => ({ serverStatus: { ...s.serverStatus, ...patch } })),
  setPracticeConfig: (patch) =>
    set((s) => ({ practiceConfig: { ...s.practiceConfig, ...patch } })),
  setGuestName: (raw) =>
    set((s) => {
      const cleaned = raw.replace(/[<>/"'&`\\]/g, '').slice(0, 18);
      const profile = { ...s.profile, guestName: cleaned || 'TurboGuest' };
      persistProfile(profile);
      return { profile };
    }),
  updateLoadout: (patch) =>
    set((s) => {
      const profile = { ...s.profile, loadout: { ...s.profile.loadout, ...patch } };
      persistProfile(profile);
      return { profile };
    }),
  updateSettings: (patch) =>
    set((s) => {
      const settings: GameSettings = {
        ...s.settings,
        ...patch,
        keyBindings: patch.keyBindings
          ? { ...s.settings.keyBindings, ...patch.keyBindings }
          : s.settings.keyBindings,
      };
      persistSettings(settings);
      return { settings };
    }),
  setResolvedAutoTier: (resolvedAutoTier) => set({ resolvedAutoTier }),
  restoreDefaultSettings: () => {
    const fresh = { ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_SETTINGS.keyBindings } };
    persistSettings(fresh);
    set({ settings: fresh });
  },
  setSessionMode: (sessionMode) => set({ sessionMode }),
  updateHud: (patch) => set((s) => ({ hud: { ...s.hud, ...patch } })),
  setSnapshot: (latestSnapshot) => set({ latestSnapshot }),

  recordMatchResult: (params) =>
    set((s) => {
      if (s.profile.history.some(entry => entry.matchId === params.matchId)) return s;
      const p = { ...s.profile };
      const xpGain = params.kills * 45 + params.assists * 20 + (params.rank === 1 ? 150 : 40);
      const coinGain = params.kills * 15 + (params.rank === 1 ? 100 : 25);

      p.xp += xpGain;
      p.level = computeLevelFromXp(p.xp).level;
      p.coins += coinGain;
      p.totalKills += params.kills;
      p.totalDeaths += params.deaths;
      p.totalAssists += params.assists;
      p.totalMatches += 1;
      if (params.rank === 1) p.totalWins += 1;
      p.totalBoxesCollected += params.boxesCollected;
      p.totalDriftBoosts += params.driftBoosts;
      if (params.bestStreak > p.bestStreak) p.bestStreak = params.bestStreak;

      const daily = { ...p.dailyChallenge };
      if (!daily.completed) {
        daily.progress = Math.min(daily.target, daily.progress + params.kills);
        if (daily.progress >= daily.target) {
          daily.completed = true;
          p.coins += daily.rewardCoins;
        }
      }
      p.dailyChallenge = daily;

      const unlocked = new Set(p.unlockedAchievements);
      const tryUnlock = (id: string, cond: boolean) => {
        if (cond && !unlocked.has(id)) {
          unlocked.add(id);
          const def = ACHIEVEMENTS.find((a) => a.id === id);
          if (def) p.coins += def.rewardCoins;
        }
      };
      tryUnlock('first_elimination', p.totalKills >= 1);
      tryUnlock('drift_master', p.totalDriftBoosts >= 25);
      tryUnlock('arena_champion', p.totalWins >= 1);
      tryUnlock('ten_eliminations', params.kills >= 10);
      tryUnlock('untouchable', params.bestStreak >= 5);
      tryUnlock('winning_streak', p.totalWins >= 3);
      tryUnlock('weapon_collector', p.totalBoxesCollected >= 50);
      p.unlockedAchievements = Array.from(unlocked);

      p.history = [
        {
          timestamp: Date.now(),
          matchId: params.matchId,
          mapId: params.mapId,
          mode: params.mode,
          rank: params.rank,
          players: params.players,
          kills: params.kills,
          deaths: params.deaths,
          assists: params.assists,
          durationSec: params.durationSec,
        },
        ...p.history,
      ].slice(0, 25);

      persistProfile(p);
      return { profile: p };
    }),
}));
