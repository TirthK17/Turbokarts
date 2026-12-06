export type WeaponId =
  | 'pulse_blaster'
  | 'turbo_rocket'
  | 'seeker_orb'
  | 'scatter_burst'
  | 'bubble_bomb'
  | 'pop_mine'
  | 'frost_pulse'
  | 'shock_ring'
  | 'spinning_shield'
  | 'meteor_orb'
  | 'protective_bubble'
  | 'turbo_rush'
  | 'repair_kit'
  | 'ghost_drive';

export type WeaponCategory = 'projectile' | 'trap' | 'aoe' | 'utility';

export interface WeaponDefinition {
  id: WeaponId;
  name: string;
  shortName: string;
  category: WeaponCategory;
  ammo: number;
  cooldownSec: number;
  damage: number;
  splashRadius: number;
  projectileSpeed: number;
  projectileRadius: number;
  lifetimeSec: number;
  knockback: number;
  weight: number;
  color: string;
  accentColor: string;
  description: string;
  pelletCount?: number;
  spreadAngle?: number;
  bounces?: number;
  turnRate?: number;
  armDelaySec?: number;
  slowDurationSec?: number;
  durationSec?: number;
  shieldHp?: number;
  healHp?: number;
}

export const WEAPONS: Record<WeaponId, WeaponDefinition> = {
  pulse_blaster: {
    id: 'pulse_blaster',
    name: 'Pulse Blaster',
    shortName: 'PULSE',
    category: 'projectile',
    ammo: 20,
    cooldownSec: 0.13,
    damage: 6,
    splashRadius: 0,
    projectileSpeed: 64,
    projectileRadius: 0.45,
    lifetimeSec: 1.4,
    knockback: 2.5,
    weight: 14,
    color: '#22d3ee',
    accentColor: '#a5f3fc',
    description: 'Rapid-fire neon energy pulses for sustained mid-range pressure.',
  },
  turbo_rocket: {
    id: 'turbo_rocket',
    name: 'Turbo Rocket',
    shortName: 'ROCKET',
    category: 'projectile',
    ammo: 3,
    cooldownSec: 0.55,
    damage: 55,
    splashRadius: 4.8,
    projectileSpeed: 44,
    projectileRadius: 0.72,
    lifetimeSec: 3.0,
    knockback: 14,
    weight: 12,
    color: '#fb923c',
    accentColor: '#fde047',
    description: 'High-velocity cartoon rocket with colorful smoke trail and splash blast.',
  },
  seeker_orb: {
    id: 'seeker_orb',
    name: 'Seeker Orb',
    shortName: 'SEEKER',
    category: 'projectile',
    ammo: 2,
    cooldownSec: 0.65,
    damage: 45,
    splashRadius: 2.5,
    projectileSpeed: 34,
    projectileRadius: 0.78,
    lifetimeSec: 4.2,
    knockback: 11,
    weight: 9,
    turnRate: 2.1,
    color: '#c084fc',
    accentColor: '#f0abfc',
    description: 'Tracking plasma sphere that curves smoothly toward nearby opponents.',
  },
  scatter_burst: {
    id: 'scatter_burst',
    name: 'Scatter Burst',
    shortName: 'SCATTER',
    category: 'projectile',
    ammo: 4,
    cooldownSec: 0.48,
    damage: 11,
    splashRadius: 0,
    projectileSpeed: 52,
    projectileRadius: 0.42,
    lifetimeSec: 0.72,
    knockback: 4.2,
    weight: 11,
    pelletCount: 5,
    spreadAngle: 0.34,
    color: '#facc15',
    accentColor: '#fef08a',
    description: 'Fires a 5-pellet close-range energy spread.',
  },
  bubble_bomb: {
    id: 'bubble_bomb',
    name: 'Bubble Bomb',
    shortName: 'BUBBLE',
    category: 'projectile',
    ammo: 3,
    cooldownSec: 0.52,
    damage: 50,
    splashRadius: 4.5,
    projectileSpeed: 32,
    projectileRadius: 0.85,
    lifetimeSec: 3.6,
    knockback: 13,
    weight: 10,
    bounces: 4,
    color: '#ec4899',
    accentColor: '#fbcfe8',
    description: 'Bouncing explosive plasma bubble that ricochets off arena walls.',
  },
  pop_mine: {
    id: 'pop_mine',
    name: 'Pop Mine',
    shortName: 'MINE',
    category: 'trap',
    ammo: 2,
    cooldownSec: 0.45,
    damage: 40,
    splashRadius: 3.4,
    projectileSpeed: 0,
    projectileRadius: 1.35,
    lifetimeSec: 30,
    knockback: 13,
    weight: 9,
    armDelaySec: 0.85,
    color: '#ef4444',
    accentColor: '#fca5a5',
    description: 'Rear-dropped proximity mine that arms quickly and blasts pursuers.',
  },
  frost_pulse: {
    id: 'frost_pulse',
    name: 'Frost Pulse',
    shortName: 'FROST',
    category: 'projectile',
    ammo: 2,
    cooldownSec: 0.6,
    damage: 28,
    splashRadius: 3.8,
    projectileSpeed: 42,
    projectileRadius: 0.72,
    lifetimeSec: 2.5,
    knockback: 7,
    weight: 8,
    slowDurationSec: 2.6,
    color: '#38bdf8',
    accentColor: '#e0f2fe',
    description: 'Cryo blast that chills opponents, cutting top speed temporarily.',
  },
  shock_ring: {
    id: 'shock_ring',
    name: 'Shock Ring',
    shortName: 'SHOCK',
    category: 'aoe',
    ammo: 1,
    cooldownSec: 0.4,
    damage: 38,
    splashRadius: 10.5,
    projectileSpeed: 0,
    projectileRadius: 10.5,
    lifetimeSec: 0.45,
    knockback: 19,
    weight: 7,
    color: '#f59e0b',
    accentColor: '#fef3c7',
    description: 'Unleashes an expanding radial shockwave around your kart.',
  },
  spinning_shield: {
    id: 'spinning_shield',
    name: 'Spinning Energy Shield',
    shortName: 'SAWS',
    category: 'utility',
    ammo: 1,
    cooldownSec: 0.3,
    damage: 22,
    splashRadius: 2.6,
    projectileSpeed: 0,
    projectileRadius: 2.6,
    lifetimeSec: 6.0,
    knockback: 10,
    weight: 7,
    durationSec: 6.0,
    color: '#a3e635',
    accentColor: '#ecfccb',
    description: 'Orbits bright energy blades around your kart for 6s, damaging close foes.',
  },
  meteor_orb: {
    id: 'meteor_orb',
    name: 'Meteor Orb',
    shortName: 'METEOR',
    category: 'projectile',
    ammo: 1,
    cooldownSec: 0.8,
    damage: 80,
    splashRadius: 7.2,
    projectileSpeed: 29,
    projectileRadius: 1.25,
    lifetimeSec: 3.5,
    knockback: 22,
    weight: 3,
    color: '#f43f5e',
    accentColor: '#fde047',
    description: 'Rare colossal solar sphere dealing massive direct and splash impact.',
  },
  protective_bubble: {
    id: 'protective_bubble',
    name: 'Protective Bubble',
    shortName: 'SHIELD',
    category: 'utility',
    ammo: 1,
    cooldownSec: 0.2,
    damage: 0,
    splashRadius: 0,
    projectileSpeed: 0,
    projectileRadius: 0,
    lifetimeSec: 5.0,
    knockback: 0,
    weight: 7,
    durationSec: 5.0,
    shieldHp: 60,
    color: '#34d399',
    accentColor: '#a7f3d0',
    description: 'Surrounds your kart with an energy dome absorbing up to 60 HP damage.',
  },
  turbo_rush: {
    id: 'turbo_rush',
    name: 'Turbo Rush',
    shortName: 'TURBO',
    category: 'utility',
    ammo: 1,
    cooldownSec: 0.2,
    damage: 0,
    splashRadius: 0,
    projectileSpeed: 0,
    projectileRadius: 0,
    lifetimeSec: 3.5,
    knockback: 0,
    weight: 8,
    durationSec: 3.5,
    color: '#06b6d4',
    accentColor: '#cffafe',
    description: 'Supercharges engine output for explosive speed and escape maneuvers.',
  },
  repair_kit: {
    id: 'repair_kit',
    name: 'Repair Kit',
    shortName: 'REPAIR',
    category: 'utility',
    ammo: 1,
    cooldownSec: 0.2,
    damage: 0,
    splashRadius: 0,
    projectileSpeed: 0,
    projectileRadius: 0,
    lifetimeSec: 0.1,
    knockback: 0,
    weight: 6,
    healHp: 35,
    color: '#4ade80',
    accentColor: '#dcfce7',
    description: 'Instantly restores up to 35 HP (never exceeds 100 HP).',
  },
  ghost_drive: {
    id: 'ghost_drive',
    name: 'Ghost Drive',
    shortName: 'GHOST',
    category: 'utility',
    ammo: 1,
    cooldownSec: 0.2,
    damage: 0,
    splashRadius: 0,
    projectileSpeed: 0,
    projectileRadius: 0,
    lifetimeSec: 4.0,
    knockback: 0,
    weight: 5,
    durationSec: 4.0,
    color: '#818cf8',
    accentColor: '#e0e7ff',
    description: 'Phase-shifts your kart for 4s, passing safely through mines and collisions.',
  },
};

export const WEAPON_LIST: WeaponDefinition[] = Object.values(WEAPONS);

const TOTAL_WEIGHT = WEAPON_LIST.reduce((sum, w) => sum + w.weight, 0);

export function rollRandomWeapon(rand: () => number = Math.random): WeaponDefinition {
  let r = rand() * TOTAL_WEIGHT;
  for (const weapon of WEAPON_LIST) {
    r -= weapon.weight;
    if (r <= 0) return weapon;
  }
  return WEAPONS.pulse_blaster;
}
