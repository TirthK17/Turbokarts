import type { MapId } from './config.js';
import type { KartLoadout } from './customization.js';
import { DEFAULT_LOADOUT } from './customization.js';

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_elimination', title: 'First Elimination', description: 'Score your first elimination in any match.', rewardCoins: 50 },
  { id: 'drift_master', title: 'Drift Master', description: 'Unleash 25 drift turbos across matches.', rewardCoins: 100 },
  { id: 'arena_champion', title: 'Arena Champion', description: 'Finish 1st place in a match.', rewardCoins: 150 },
  { id: 'ten_eliminations', title: 'Ten Eliminations', description: 'Reach 10 eliminations in a single match.', rewardCoins: 200 },
  { id: 'untouchable', title: 'Untouchable', description: 'Achieve a 5-elimination streak without being eliminated.', rewardCoins: 250 },
  { id: 'winning_streak', title: 'Winning Streak', description: 'Win 3 matches total.', rewardCoins: 300 },
  { id: 'weapon_collector', title: 'Weapon Collector', description: 'Pick up 50 Mystery Weapon Boxes.', rewardCoins: 120 },
];

export interface MatchHistoryEntry {
  matchId?: string;
  timestamp: number;
  mapId: MapId;
  mode: 'online' | 'practice';
  rank: number;
  players: number;
  kills: number;
  deaths: number;
  assists: number;
  durationSec: number;
}

export interface DailyChallenge {
  id: string;
  dateKey: string;
  title: string;
  target: number;
  progress: number;
  rewardCoins: number;
  completed: boolean;
}

export interface PlayerProfile {
  playerId: string;
  guestName: string;
  xp: number;
  level: number;
  coins: number;
  totalKills: number;
  totalDeaths: number;
  totalAssists: number;
  totalMatches: number;
  totalWins: number;
  totalBoxesCollected: number;
  totalDriftBoosts: number;
  bestStreak: number;
  unlockedAchievements: string[];
  dailyChallenge: DailyChallenge;
  history: MatchHistoryEntry[];
  loadout: KartLoadout;
}

export function xpForLevel(level: number): number {
  return 250 + (level - 1) * 150;
}

export function computeLevelFromXp(xp: number): { level: number; currentXp: number; nextXp: number } {
  let rem = Math.max(0, Math.floor(xp));
  let level = 1;
  while (rem >= xpForLevel(level)) {
    rem -= xpForLevel(level);
    level++;
  }
  return { level, currentXp: rem, nextXp: xpForLevel(level) };
}

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDefaultProfile(name = 'TurboGuest'): PlayerProfile {
  const today = getLocalDateKey();
  return {
    playerId: `guest_${Math.random().toString(36).slice(2, 10)}`,
    guestName: name,
    xp: 0,
    level: 1,
    coins: 100,
    totalKills: 0,
    totalDeaths: 0,
    totalAssists: 0,
    totalMatches: 0,
    totalWins: 0,
    totalBoxesCollected: 0,
    totalDriftBoosts: 0,
    bestStreak: 0,
    unlockedAchievements: [],
    dailyChallenge: {
      id: `daily_${today}`,
      dateKey: today,
      title: 'Score 5 Eliminations Today',
      target: 5,
      progress: 0,
      rewardCoins: 150,
      completed: false,
    },
    history: [],
    loadout: { ...DEFAULT_LOADOUT },
  };
}
