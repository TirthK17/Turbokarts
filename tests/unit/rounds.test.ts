import { describe, expect, test } from 'vitest';
import { decodeFrame, encodeFrame, GAME_CONFIG, MAP_LIST } from '@tka/shared';
import { ArenaSimulation } from '@tka/simulation';

describe('round state and transport', () => {
  test('twenty racers spawn in distinct grid slots and start each round clean', () => {
    const sim = new ArenaSimulation({ roomId: 'test', roomCode: 'TEST20', roomName: 'Grid', isPrivate: true, mapId: 'neon_metro', botCount: 19 });
    const racer = sim.addHumanPlayer('host', 'Host');
    sim.startImmediately();
    racer.driftBoostsCount = 2;
    racer.onPad = true;
    sim.setInput('host', { throttle: 1, steer: 1, drift: true, fire: true, recover: false }, 17);
    sim.startImmediately();
    const snap = sim.getSnapshot();
    expect(new Set(snap.karts.map(k => [k.x, k.z].join('/'))).size).toBe(20);
    expect(racer.driftBoostsCount).toBe(0);
    expect(racer.onPad).toBe(false);
    expect(racer.lastAckSeq).toBe(17);
    expect(snap.round).toBe(2);
  });

  test('compact movement frames reconstruct the complete authoritative state', () => {
    const sim = new ArenaSimulation({ roomId: 'test', roomCode: 'TEST20', roomName: 'Grid',
      isPrivate: true, mapId: 'canyon_chaos', botCount: 19, seed: 87 });
    sim.addHumanPlayer('host', 'Host');
    sim.startImmediately();
    const base = sim.getSnapshot();
    for (let i = 0; i < 500; i++) sim.step(GAME_CONFIG.simDt);
    const full = sim.getSnapshot();
    const frame = encodeFrame(full);
    expect(decodeFrame(base, frame)).toEqual(full);
    expect(JSON.stringify(frame).length).toBeLessThan(JSON.stringify(full).length / 2);
  });

  test('pickup centers clear solid cover on all maps', () => {
    for (const map of MAP_LIST) {
      for (const box of map.mysteryBoxes) {
        expect(map.obstacles.some(o => box.y < o.y + o.hy && Math.abs(box.x - o.x) <= o.hx + 1 &&
          Math.abs(box.z - o.z) <= o.hz + 1), `${map.name} box ${box.id}`).toBe(false);
      }
    }
  });
});
