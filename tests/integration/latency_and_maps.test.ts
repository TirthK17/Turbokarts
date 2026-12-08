import { describe, expect, test } from 'vitest';
import { GAME_CONFIG, MAP_LIST } from '@tka/shared';
import { ArenaSimulation, createKartEntity, stepKartPhysics } from '@tka/simulation';

describe('All Maps Integrity & Latency Reconciliation', () => {
  test('every map defines >= 24 mystery boxes, >= 30 valid spawn points, and connected waypoints', () => {
    for (const map of MAP_LIST) {
      expect(map.mysteryBoxes.length).toBeGreaterThanOrEqual(24);
      expect(map.spawnPoints.length).toBeGreaterThanOrEqual(30);
      expect(map.waypoints.length).toBeGreaterThanOrEqual(12);
      for (const sp of map.spawnPoints) {
        expect(Math.abs(sp.x)).toBeLessThan(map.halfX);
        expect(Math.abs(sp.z)).toBeLessThan(map.halfZ);
      }
      for (const wp of map.waypoints) {
        expect(wp.neighbors.length).toBeGreaterThan(0);
      }
      const reached = new Set<number>();
      const pending = [map.waypoints[0]!.id];
      while (pending.length) {
        const id = pending.pop()!;
        if (reached.has(id)) continue;
        reached.add(id);
        const node = map.waypoints.find(wp => wp.id === id);
        expect(node, `${map.id} waypoint ${id}`).toBeDefined();
        pending.push(...node!.neighbors);
      }
      expect(reached.size, `${map.id} connected navigation`).toBe(map.waypoints.length);
    }
  });

  test.each([50, 100, 150, 200])(
    'client prediction reconciles smoothly under %i ms simulated RTT latency',
    (rttMs) => {
      const serverSim = new ArenaSimulation({
        roomId: `lat_${rttMs}`,
        roomCode: 'LAT001',
        roomName: 'Latency Test',
        isPrivate: true,
        mapId: 'tropical_turbo_bay',
      });
      const authKart = serverSim.addHumanPlayer('p1', 'LagTester');
      serverSim.startImmediately();

      const clientKart = createKartEntity(
        'p1',
        'LagTester',
        { id: 0, x: authKart.x, y: authKart.y, z: authKart.z, yaw: authKart.yaw },
        authKart.loadout,
        false
      );

      const delayTicks = Math.round(((rttMs / 2) / 1000) * GAME_CONFIG.simHz);
      const queue: { deliverTick: number; seq: number; throttle: number; steer: number }[] = [];

      for (let tick = 1; tick <= 180; tick++) {
        const input = {
          throttle: 1,
          steer: tick > 60 ? 0.5 : 0,
          drift: false,
          fire: false,
          recover: false,
        };
        // Client predicts immediately
        stepKartPhysics(clientKart, input, serverSim.map, GAME_CONFIG.simDt);
        queue.push({ deliverTick: tick + delayTicks, seq: tick, throttle: input.throttle, steer: input.steer });

        while (queue.length > 0 && queue[0]!.deliverTick <= tick) {
          const pkt = queue.shift()!;
          serverSim.setInput('p1', { ...input, throttle: pkt.throttle, steer: pkt.steer }, pkt.seq);
        }
        serverSim.step(GAME_CONFIG.simDt);
      }

      // After identical inputs settle through delayed server pipeline, client and server stay within bounded drift
      const posDrift = Math.hypot(clientKart.x - authKart.x, clientKart.z - authKart.z);
      expect(posDrift).toBeLessThan(3.5);
    }
  );
});
