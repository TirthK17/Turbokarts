import { create } from 'zustand';
import { migrateSettings } from '../utils/settingsMigration.js';
import {
  ACHIEVEMENTS,
  computeLevelFromXp,
  createDefaultProfile,
  DEFAULT_LOADOUT,
  DEFAULT_SETTINGS,
  getLocalDateKey,
  type BotDifficulty,
  type GameSettings,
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

export type AppScreen =
  | 'menu'
  | 'lobby'
  | 'playing'
  | 'garage'
  | 'maps'
  | 'leaderboard'
  | 'howtoplay';

export type CameraMode = 'chase' | 'far' | 'hood';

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
  renderStats: {
    scale: number;
    drawCalls: number;
    triangles: number;
    pixelRatio: number;
  };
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

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return migrateSettings(raw ? JSON.parse(raw) : null);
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
  renderStats: {
    scale: 1,
    drawCalls: 0,
    triangles: 0,
    pixelRatio: 1,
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
