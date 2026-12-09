import { z } from 'zod';
import type { BotDifficulty, MapId, MatchPhase } from './config.js';
import type { KartLoadout } from './customization.js';
import type { WeaponId } from './weapons.js';

export const MAP_IDS = [
  'tropical_turbo_bay',
  'neon_metro',
  'canyon_chaos',
  'cosmic_circuit',
  'candy_kingdom',
  'ember_island',
  'alpine_rush',
] as const;

export const BOT_DIFFICULTIES = ['easy', 'normal', 'hard'] as const;

export function sanitizePlayerName(raw: string): string {
  const cleaned = raw
    .replace(/[<>/"'&`\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);
  return cleaned.length >= 2 ? cleaned : `Racer${Math.floor(100 + Math.random() * 900)}`;
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export const ClientInputItemSchema = z.object({
  seq: z.number().int().min(0).max(10_000_000),
  tick: z.number().int().min(0).max(10_000_000),
  throttle: z.number().min(-1).max(1),
  steer: z.number().min(-1).max(1),
  drift: z.boolean(),
  fire: z.boolean(),
  recover: z.boolean(),
});

export const ClientInputSchema = ClientInputItemSchema.extend({
  history: z.array(ClientInputItemSchema).max(4).optional(),
});

export type ClientInputItem = z.infer<typeof ClientInputItemSchema>;
export type ClientInputPayload = z.infer<typeof ClientInputSchema>;

export const LoadoutSchema = z.object({
  chassis: z.enum([
    'street_racer',
    'nitro_beast',
    'cyber_kart',
    'desert_buggy',
    'mini_monster',
    'shadow_racer',
    'ocean_cruiser',
    'galaxy_rocket',
  ]),
  driver: z.enum([
    'astro_bot',
    'turbo_fox',
    'star_cadet',
    'dino_rex',
    'pixel_knight',
    'reef_penguin',
  ]),
  bodyColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  wheels: z.enum(['sport', 'offroad', 'neon_disc', 'gold_alloy']),
  helmet: z.enum(['visor', 'horns', 'crown', 'bunny_ears']),
  decal: z.enum(['stripes', 'flames', 'bolts', 'checker']),
  exhaust: z.enum(['cyan_plasma', 'solar_fire', 'emerald_spark', 'violet_nebula']),
  accessory: z.enum(['none', 'turbo_wing', 'antenna_star', 'halo_ring']),
  victoryPose: z.enum(['spin_jump', 'fist_pump', 'confetti_wave']),
});

export const JoinRoomOptionsSchema = z.object({
  name: z.string().min(1).max(24).optional(),
  mapId: z.enum(MAP_IDS).optional(),
  isPrivate: z.boolean().optional(),
  roomCode: z.string().max(12).optional(),
  roomName: z.string().max(32).optional(),
  botCount: z.number().int().min(0).max(19).optional(),
  botDifficulty: z.enum(BOT_DIFFICULTIES).optional(),
  spectator: z.boolean().optional(),
  frameV1: z.boolean().optional(),
  loadout: LoadoutSchema.optional(),
  playerId: z.string().max(48).optional(),
});

export type JoinRoomOptions = z.infer<typeof JoinRoomOptionsSchema>;

export interface KartStateSnapshot {
  id: string;
  name: string;
  isBot: boolean;
  connected: boolean;
  ready: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  steerAngle: number;
  wheelSpin: number;
  speed: number;
  hp: number;
  maxHp: number;
  shieldHp: number;
  alive: boolean;
  respawnTimer: number;
  spawnProtection: number;
  weaponId: WeaponId | null;
  weaponAmmo: number;
  weaponCooldown: number;
  drifting: boolean;
  driftCharge: number;
  boosting: boolean;
  turboRushTimer: number;
  spinShieldTimer: number;
  ghostTimer: number;
  frostTimer: number;
  kills: number;
  deaths: number;
  assists: number;
  streak: number;
  bestStreak: number;
  damageDealt: number;
  damageTaken: number;
  boxesCollected: number;
  shotsFired: number;
  shotsHit: number;
  lastAckSeq: number;
  driftBoostsCount: number;
  grounded: boolean;
  driftBoostTimer: number;
  padTimer: number;
  onPad: boolean;
  loadout: KartLoadout;
}

export interface ProjectileSnapshot {
  id: string;
  ownerId: string;
  weaponId: WeaponId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  armed: boolean;
  ttl: number;
}

export interface MysteryBoxSnapshot {
  id: number;
  x: number;
  y: number;
  z: number;
  active: boolean;
  respawnTimer: number;
}

export interface KillFeedEntry {
  eventId: string;
  timestamp: number;
  killerId: string | null;
  killerName: string;
  victimId: string;
  victimName: string;
  weaponId: WeaponId | 'hazard';
  banner?: string;
}

export interface ExplosionEvent {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  color: string;
  kind: 'explosion' | 'shock_ring' | 'frost' | 'pickup' | 'elimination' | 'hit';
  weaponId?: WeaponId | 'hazard';
}

export interface MatchSnapshot {
  roomId: string;
  roomCode: string;
  roomName: string;
  isPrivate: boolean;
  hostId: string;
  mapId: MapId;
  phase: MatchPhase;
  round: number;
  tick: number;
  serverTimeMs: number;
  timeRemainingSec: number;
  phaseTimerSec: number;
  maxPlayers: number;
  activePlayerCount: number;
  spectatorCount: number;
  botDifficulty: BotDifficulty;
  karts: KartStateSnapshot[];
  projectiles: ProjectileSnapshot[];
  boxes: MysteryBoxSnapshot[];
  killFeed: KillFeedEntry[];
}

export interface RoomDirectoryEntry {
  roomId: string;
  roomName: string;
  roomCode: string;
  mapId: MapId;
  phase: MatchPhase;
  players: number;
  maxPlayers: number;
  bots: number;
  isPrivate: boolean;
}
