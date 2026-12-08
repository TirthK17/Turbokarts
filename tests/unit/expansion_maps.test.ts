import { describe, expect, test } from 'vitest';
import { GAME_CONFIG, JoinRoomOptionsSchema, MAPS } from '@tka/shared';
import { ArenaSimulation, createKartEntity, getSurfaceHeightAt, sampleGroundHeight, stepKartPhysics } from '@tka/simulation';

describe.each(['ember_island', 'alpine_rush'] as const)('%s', mapId => {
  const map = MAPS[mapId];
  test('is accepted online and has clear spawn locations and grounded pickups', () => {
    expect(JoinRoomOptionsSchema.safeParse({ mapId }).success).toBe(true);
    expect(new Set(map.spawnPoints.map(p => `${p.x}/${p.z}`)).size).toBe(32);
    for (const point of map.spawnPoints) {
      expect(map.obstacles.some(o => Math.abs(point.x - o.x) < o.hx + 1.25 && Math.abs(point.z - o.z) < o.hz + 1.25)).toBe(false);
      expect(sampleGroundHeight(map, point.x, point.y, point.z).height).toBeCloseTo(0);
    }
    for (const box of map.mysteryBoxes) {
      expect(sampleGroundHeight(map, box.x, box.y - 1.1, box.z).height, `box ${box.id}`).toBeCloseTo(box.y - 1.1);
    }
  });

  test('every ascent connects the ground to a deck without a gap', () => {
    for (const ramp of map.surfaces.filter(s => s.kind === 'ramp')) {
      const sign = ramp.slopeDir!;
      const x = ramp.x + (ramp.slopeAxis === 'x' ? ramp.hx * sign : 0);
      const z = ramp.z + (ramp.slopeAxis === 'z' ? ramp.hz * sign : 0);
      expect(getSurfaceHeightAt(ramp, x, z)).toBeCloseTo(ramp.yEnd);
      const deck = map.surfaces.find(s => s.kind !== 'ramp' && Math.abs(s.x - x) <= s.hx + 0.01 && Math.abs(s.z - z) <= s.hz + 0.01);
      expect(deck, ramp.id).toBeDefined();
      expect(deck!.yStart).toBeCloseTo(ramp.yEnd);
      const alongX = ramp.slopeAxis === 'x';
      const kart = createKartEntity('climber', 'Climber', { id: 0, y: 0,
        x: ramp.x - (alongX ? (ramp.hx + 3) * sign : 0),
        z: ramp.z - (alongX ? 0 : (ramp.hz + 3) * sign),
        yaw: alongX ? Math.PI / 2 * sign : sign === 1 ? 0 : Math.PI,
      });
      let highest = 0;
      for (let tick = 0; tick < 180; tick++) {
        stepKartPhysics(kart, { throttle: 1, steer: 0, drift: false, fire: false, recover: false }, map, GAME_CONFIG.simDt);
        highest = Math.max(highest, kart.y);
      }
      expect(highest, `${ramp.id} actual driving ascent`).toBeGreaterThan(ramp.yEnd - 0.2);
    }
    const bridge = map.surfaces.find(s => s.kind === 'bridge')!;
    expect(sampleGroundHeight(map, bridge.x, 0, bridge.z).height).toBe(0);
    expect(sampleGroundHeight(map, bridge.x, bridge.yStart, bridge.z).height).toBe(bridge.yStart);
  });

  test('twenty racers stay finite and bots collect pickups in a deterministic 30-second run', () => {
    const create = () => {
      const sim = new ArenaSimulation({ roomId: 'expansion', roomCode: 'MAPS20', roomName: 'Maps', isPrivate: true,
        mapId, botCount: 19, seed: 2468 });
      sim.addHumanPlayer('host', 'Racer');
      sim.startImmediately();
      return sim;
    };
    const a = create();
    const b = create();
    for (let tick = 0; tick < 1800; tick++) { a.step(GAME_CONFIG.simDt); b.step(GAME_CONFIG.simDt); }
    expect(a.getSnapshot()).toEqual(b.getSnapshot());
    const snapshot = a.getSnapshot();
    expect(snapshot.karts.length).toBe(20);
    expect(snapshot.karts.reduce((sum, kart) => sum + kart.boxesCollected, 0)).toBeGreaterThan(5);
    for (const kart of snapshot.karts) {
      expect([kart.x, kart.y, kart.z, kart.speed].every(Number.isFinite)).toBe(true);
      expect(Math.abs(kart.x)).toBeLessThanOrEqual(map.halfX);
      expect(Math.abs(kart.z)).toBeLessThanOrEqual(map.halfZ);
    }
  });
});
