export type KartChassisId =
  | 'street_racer'
  | 'nitro_beast'
  | 'cyber_kart'
  | 'desert_buggy'
  | 'mini_monster'
  | 'shadow_racer'
  | 'ocean_cruiser'
  | 'galaxy_rocket';

export type DriverId =
  | 'astro_bot'
  | 'turbo_fox'
  | 'star_cadet'
  | 'dino_rex'
  | 'pixel_knight'
  | 'reef_penguin';

export type WheelStyleId = 'sport' | 'offroad' | 'neon_disc' | 'gold_alloy';
export type HelmetStyleId = 'visor' | 'horns' | 'crown' | 'bunny_ears';
export type DecalId = 'stripes' | 'flames' | 'bolts' | 'checker';
export type ExhaustStyleId = 'cyan_plasma' | 'solar_fire' | 'emerald_spark' | 'violet_nebula';
export type AccessoryId = 'none' | 'turbo_wing' | 'antenna_star' | 'halo_ring';
export type VictoryPoseId = 'spin_jump' | 'fist_pump' | 'confetti_wave';

export interface KartLoadout {
  chassis: KartChassisId;
  driver: DriverId;
  bodyColor: string;
  accentColor: string;
  wheels: WheelStyleId;
  helmet: HelmetStyleId;
  decal: DecalId;
  exhaust: ExhaustStyleId;
  accessory: AccessoryId;
  victoryPose: VictoryPoseId;
}

export const DEFAULT_LOADOUT: KartLoadout = {
  chassis: 'street_racer',
  driver: 'star_cadet',
  bodyColor: '#06b6d4',
  accentColor: '#fb923c',
  wheels: 'sport',
  helmet: 'visor',
  decal: 'stripes',
  exhaust: 'cyan_plasma',
  accessory: 'turbo_wing',
  victoryPose: 'fist_pump',
};

export const KART_CHASSIS_CATALOG: { id: KartChassisId; name: string; tagline: string; unlockLevel: number }[] = [
  { id: 'street_racer', name: 'Street Racer', tagline: 'Balanced aerodynamic wedge', unlockLevel: 1 },
  { id: 'nitro_beast', name: 'Nitro Beast', tagline: 'Twin-intake muscle kart', unlockLevel: 1 },
  { id: 'cyber_kart', name: 'Cyber Kart', tagline: 'Angular neon hyper-frame', unlockLevel: 1 },
  { id: 'desert_buggy', name: 'Desert Buggy', tagline: 'Open-cage dune striker', unlockLevel: 1 },
  { id: 'mini_monster', name: 'Mini Monster', tagline: 'Oversized heavy stance', unlockLevel: 2 },
  { id: 'shadow_racer', name: 'Shadow Racer', tagline: 'Stealth splitter chassis', unlockLevel: 3 },
  { id: 'ocean_cruiser', name: 'Ocean Cruiser', tagline: 'Hydro-fin coastal hull', unlockLevel: 4 },
  { id: 'galaxy_rocket', name: 'Galaxy Rocket', tagline: 'Orbital twin-thruster frame', unlockLevel: 5 },
];

export const DRIVER_CATALOG: { id: DriverId; name: string; primaryColor: string; species: string }[] = [
  { id: 'star_cadet', name: 'Star Cadet', primaryColor: '#f59e0b', species: 'Human Racer' },
  { id: 'astro_bot', name: 'Astro Bot', primaryColor: '#38bdf8', species: 'Robot' },
  { id: 'turbo_fox', name: 'Turbo Fox', primaryColor: '#fb923c', species: 'Fox' },
  { id: 'dino_rex', name: 'Dino Rex', primaryColor: '#4ade80', species: 'Dino' },
  { id: 'pixel_knight', name: 'Pixel Knight', primaryColor: '#a855f7', species: 'Fantasy Knight' },
  { id: 'reef_penguin', name: 'Reef Penguin', primaryColor: '#22d3ee', species: 'Penguin' },
];

export const BODY_COLOR_PALETTE = [
  '#06b6d4',
  '#3b82f6',
  '#f97316',
  '#ef4444',
  '#eab308',
  '#22c55e',
  '#a855f7',
  '#ec4899',
  '#f8fafc',
  '#1e293b',
];

export const BOT_NAME_POOL = [
  'TurboRider',
  'NeonFox',
  'DriftKing',
  'RocketRush',
  'ApexVortex',
  'PixelBolt',
  'SolarFlare',
  'BlazeKart',
  'CyberWave',
  'FrostByte',
  'CometDash',
  'VeloceRex',
  'HyperLynx',
  'TitanWheel',
  'EchoSpark',
  'NovaShift',
  'PulseAce',
  'LagoonJet',
  'CanyonHawk',
];
