import type { KartStateSnapshot, MatchSnapshot } from './protocol.js';

// A full snapshot establishes roster order and static fields. Reliable ordered
// delivery lets subsequent frames reuse those fields until the next roster change.
const fields = [
  'x', 'y', 'z', 'vx', 'vy', 'vz',
  'yaw', 'pitch', 'roll', 'steerAngle', 'wheelSpin', 'speed',
  'hp', 'shieldHp', 'alive', 'respawnTimer', 'spawnProtection', 'weaponId',
  'weaponAmmo', 'weaponCooldown', 'drifting', 'driftCharge', 'boosting', 'turboRushTimer',
  'spinShieldTimer', 'ghostTimer', 'frostTimer', 'kills', 'deaths', 'assists',
  'streak', 'bestStreak', 'damageDealt', 'damageTaken', 'boxesCollected', 'shotsFired',
  'shotsHit', 'lastAckSeq', 'driftBoostsCount', 'grounded', 'driftBoostTimer', 'padTimer',
  'onPad',
] as const satisfies readonly (keyof KartStateSnapshot)[];

export interface MatchFrame {
  tick: number;
  serverTimeMs: number;
  timeRemainingSec: number;
  phaseTimerSec: number;
  rows: Array<Array<KartStateSnapshot[typeof fields[number]]>>;
  boxTimers: number[];
  projectiles: MatchSnapshot['projectiles'];
  killFeed: MatchSnapshot['killFeed'];
}

export function encodeFrame(snapshot: MatchSnapshot): MatchFrame {
  return {
    tick: snapshot.tick, serverTimeMs: snapshot.serverTimeMs, timeRemainingSec: snapshot.timeRemainingSec, phaseTimerSec: snapshot.phaseTimerSec,
    rows: snapshot.karts.map(kart => fields.map(field => kart[field])),
    boxTimers: snapshot.boxes.map(box => box.active ? -1 : box.respawnTimer),
    projectiles: snapshot.projectiles, killFeed: snapshot.killFeed,
  };
}

export function decodeFrame(base: MatchSnapshot, frame: MatchFrame): MatchSnapshot {
  const fieldCount = fields.length;
  const karts = new Array<KartStateSnapshot>(base.karts.length);
  for (let index = 0; index < base.karts.length; index++) {
    const next = { ...base.karts[index]! };
    const nextRec = next as unknown as Record<string, unknown>;
    const row = frame.rows[index]!;
    for (let i = 0; i < fieldCount; i++) {
      nextRec[fields[i]!] = row[i];
    }
    karts[index] = next;
  }
  const boxes = new Array<MatchSnapshot['boxes'][number]>(base.boxes.length);
  for (let index = 0; index < base.boxes.length; index++) {
    const timer = frame.boxTimers[index]!;
    boxes[index] = { ...base.boxes[index]!, active: timer < 0, respawnTimer: timer > 0 ? timer : 0 };
  }
  return { ...base, tick: frame.tick, serverTimeMs: frame.serverTimeMs ?? base.serverTimeMs, timeRemainingSec: frame.timeRemainingSec,
    phaseTimerSec: frame.phaseTimerSec, projectiles: frame.projectiles, killFeed: frame.killFeed, karts, boxes };
}
