export type MatchPhase =
  | 'waiting'
  | 'countdown'
  | 'active'
  | 'finished'
  | 'celebration'
  | 'results';

export type BotDifficulty = 'easy' | 'normal' | 'hard';

export type MapId =
  | 'tropical_turbo_bay'
  | 'neon_metro'
  | 'canyon_chaos'
  | 'cosmic_circuit'
  | 'candy_kingdom'
  | 'ember_island'
  | 'alpine_rush';

export const GAME_CONFIG = {
  gameName: 'Turbo Karts Arena',
  version: '0.2.0',
  maxPlayers: 20,
  minPlayersPublicStart: 2,
  maxSpectators: 10,
  matchDurationSec: 600,
  countdownSec: 5,
  finishedFreezeSec: 2,
  celebrationSec: 4,
  resultsDurationSec: 15,
  maxHealth: 100,
  respawnDelaySec: 3,
  spawnProtectionSec: 2,
  boxRespawnDelaySec: 7,
  simHz: 60,
  simDt: 1 / 60,
  inputSendHz: 30,
  stateSyncHz: 30,
  interpolationBufferMs: 100,
  minInterpolationBufferMs: 55,
  maxInterpolationBufferMs: 260,
  maxExtrapolationMs: 100,
  staleInputTimeoutSec: 0.25,
  reconnectWindowSec: 30,
  assistWindowSec: 8,
  recentDamageWindowSec: 8,
  maxProjectilesPerRoom: 120,
  maxMinesPerRoom: 36,
  roomCodeLength: 6,
  maxInputRatePerSec: 75,
} as const;

export const PHYSICS_CONFIG = {
  kartRadius: 1.25,
  kartHeight: 1.35,
  maxSpeed: 26,
  boostMaxSpeed: 36,
  turboRushSpeedBonus: 10,
  reverseMaxSpeed: 10.5,
  accelForward: 23,
  accelReverse: 13,
  brakeDecel: 34,
  boostAccel: 18,
  gravity: 32,
  driftMinSpeed: 7,
  driftChargeTier1: 0.55,
  driftChargeTier2: 1.25,
  driftBoostDuration1: 0.9,
  driftBoostDuration2: 1.6,
  frostSlowFactor: 0.62,
  maxAirPitch: 0.42,
  maxAirRoll: 0.32,
  outOfBoundsY: -12,
} as const;

export type ControlAction =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'fire'
  | 'drift'
  | 'recover'
  | 'camera'
  | 'scoreboard'
  | 'minimap'
  | 'settings'
  | 'fullscreen';

export const DEFAULT_KEY_BINDINGS: Record<ControlAction, string[]> = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  fire: ['Space'],
  drift: ['ShiftLeft', 'ShiftRight'],
  recover: ['KeyR'],
  camera: ['KeyC'],
  scoreboard: ['Tab'],
  minimap: ['KeyM'],
  settings: ['Escape'],
  fullscreen: ['KeyF'],
};

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra' | 'auto' | 'custom';
export type ControlScheme = 'auto' | 'keyboard' | 'touch' | 'gamepad';

export interface GameSettings {
  graphicsPreset: GraphicsPreset;
  renderScale: number;
  adaptiveResolution: boolean;
  fpsLimit: 0 | 30 | 60 | 120;
  fov: number;
  shadows: boolean;
  bloom: boolean;
  particles: 'low' | 'medium' | 'high';
  waterQuality: 'low' | 'high';
  environmentDetail: 'low' | 'medium' | 'high';
  antialiasing: boolean;
  cameraShake: boolean;
  reducedMotion: boolean;
  cameraDistance: number;
  cameraHeight: number;
  cameraSmoothing: number;
  steeringSensitivity: number;
  mouseFire: boolean;
  controlScheme: ControlScheme;
  touchLayout: 'dual_stick' | 'buttons';
  keyBindings: Record<ControlAction, string[]>;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  engineVolume: number;
  weaponVolume: number;
  uiVolume: number;
  muted: boolean;
  showFps: boolean;
  renderStatsOverlay: boolean;
  showMinimap: boolean;
  networkDebugOverlay: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  graphicsPreset: 'auto',
  renderScale: 1.0,
  adaptiveResolution: false,
  fpsLimit: 0,
  fov: 64,
  shadows: true,
  bloom: true,
  particles: 'high',
  waterQuality: 'high',
  environmentDetail: 'high',
  antialiasing: true,
  cameraShake: true,
  reducedMotion: false,
  cameraDistance: 8.6,
  cameraHeight: 4.4,
  cameraSmoothing: 1.0,
  steeringSensitivity: 1.0,
  mouseFire: true,
  controlScheme: 'auto',
  touchLayout: 'dual_stick',
  keyBindings: { ...DEFAULT_KEY_BINDINGS },
  masterVolume: 0.75,
  musicVolume: 0.45,
  sfxVolume: 0.85,
  engineVolume: 0.55,
  weaponVolume: 0.85,
  uiVolume: 0.7,
  muted: false,
  showFps: true,
  renderStatsOverlay: false,
  showMinimap: true,
  networkDebugOverlay: false,
};
