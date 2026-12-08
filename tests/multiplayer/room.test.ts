import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { Client } from '@colyseus/sdk';
import { createGameServer } from '../../apps/server/src/index.js';
import { WEAPONS, type MatchSnapshot } from '@tka/shared';

let srv: Awaited<ReturnType<typeof createGameServer>>;
let wsUrl = '';
let httpUrl = '';

beforeAll(async () => {
  srv = await createGameServer(0, '127.0.0.1', { countdownSec: 0.2 });
  const addr = srv.httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 2567;
  wsUrl = `ws://127.0.0.1:${port}`;
  httpUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await srv.gameServer.gracefullyShutdown(false);
});

function attachListeners(room: any) {
  let latest: MatchSnapshot | null = null;
  const waiters: Array<{ pred: (s: MatchSnapshot) => boolean; resolve: (s: MatchSnapshot) => void }> = [];
  const errors: string[] = [];

  room.onMessage('state_snapshot', (snap: MatchSnapshot) => {
    latest = snap;
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i]!.pred(snap)) {
        const w = waiters.splice(i, 1)[0]!;
        w.resolve(snap);
      }
    }
  });
  room.onMessage('events', () => {});
  room.onMessage('weapon_rolled', () => {});
  room.onMessage('error_notice', (err: { message: string }) => errors.push(err.message));

  const waitWelcome = () =>
    new Promise<MatchSnapshot>((resolve) => {
      room.onMessage('welcome', (msg: { snapshot: MatchSnapshot }) => {
        latest = msg.snapshot;
        resolve(msg.snapshot);
      });
      room.send('request_sync');
    });

  const waitFor = (pred: (s: MatchSnapshot) => boolean, timeoutMs = 6000) => {
    if (latest && pred(latest)) return Promise.resolve(latest);
    return new Promise<MatchSnapshot>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for snapshot')), timeoutMs);
      waiters.push({
        pred,
        resolve: (s) => {
          clearTimeout(timer);
          resolve(s);
        },
      });
    });
  };

  return { waitWelcome, waitFor, errors };
}

describe('Colyseus Authoritative 20-Player Multiplayer Server', () => {
  test('private room creation, 6-char code lookup, host enforcement, and movement sync', async () => {
    const hostClient = new Client(wsUrl);
    const guestClient = new Client(wsUrl);

    const hostRoom = await hostClient.create('arena_private', {
      name: 'Host<script>Racer',
      isPrivate: true,
      mapId: 'tropical_turbo_bay',
      testCountdownSec: 0.2,
      testMatchDurationSec: 30,
    });
    const hostSub = attachListeners(hostRoom);
    const welcomeSnap = await hostSub.waitWelcome();

    expect(welcomeSnap.timeRemainingSec).toBe(600);
    expect(welcomeSnap.roomCode.length).toBe(6);
    expect(welcomeSnap.karts[0]!.name).not.toContain('<script>');

    const res = await fetch(`${httpUrl}/api/rooms/resolve/${welcomeSnap.roomCode}`);
    expect(res.ok).toBe(true);
    const body = (await res.json()) as { room: { roomId: string } };
    expect(body.room.roomId).toBe(hostRoom.roomId);

    const guestRoom = await guestClient.joinById(body.room.roomId, { name: 'FriendOne' });
    const guestSub = attachListeners(guestRoom);
    await guestSub.waitWelcome();

    // Non-host trying to start match should be rejected with error_notice
    guestRoom.send('host_action', { action: 'start_match' });
    await new Promise((r) => setTimeout(r, 120));
    expect(guestSub.errors.some((e) => /Only the room host/i.test(e))).toBe(true);

    // Host starts match
    hostRoom.send('host_action', { action: 'start_match' });
    await hostSub.waitFor((s) => s.phase === 'active');

    const initialSnap = await guestSub.waitFor((s) => s.karts.length === 2);
    const beforeGuest = initialSnap.karts.find((k) => k.id === guestRoom.sessionId)!;

    for (let seq = 1; seq <= 25; seq++) {
      guestRoom.send('input', {
        seq,
        tick: seq,
        throttle: 1,
        steer: 0,
        drift: false,
        fire: false,
        recover: false,
      });
      await new Promise((r) => setTimeout(r, 20));
    }

    const movedSnap = await hostSub.waitFor((s) => {
      const gk = s.karts.find((k) => k.id === guestRoom.sessionId);
      return Boolean(gk && Math.hypot(gk.x - beforeGuest.x, gk.z - beforeGuest.z) > 1.5);
    });
    expect(movedSnap.activePlayerCount).toBe(2);

    await hostRoom.leave();
    await guestRoom.leave();
  });

  test('room supports 20 simultaneous real clients and rejects the 21st active client', async () => {
    const firstClient = new Client(wsUrl);
    const firstRoom = await firstClient.create('arena_private', {
      name: 'Player1',
      isPrivate: true,
      mapId: 'tropical_turbo_bay',
      testCountdownSec: 1,
    });
    const firstSub = attachListeners(firstRoom);
    const rooms: any[] = [firstRoom];

    const joinPromises = [];
    for (let i = 2; i <= 20; i++) {
      const c = new Client(wsUrl);
      joinPromises.push(
        c.joinById(firstRoom.roomId, { name: `Player${i}` }).then((r) => {
          attachListeners(r);
          return r;
        })
      );
    }
    rooms.push(...(await Promise.all(joinPromises)));

    const fullSnap = await firstSub.waitFor((s) => s.activePlayerCount === 20);
    expect(fullSnap.activePlayerCount).toBe(20);
    expect(fullSnap.karts.length).toBe(20);

    // 21st active player MUST be rejected
    const extraClient = new Client(wsUrl);
    await expect(extraClient.joinById(firstRoom.roomId, { name: 'Player21' })).rejects.toThrow();

    // Room isolation check
    const isolatedClient = new Client(wsUrl);
    const room2 = await isolatedClient.create('arena_public', { name: 'Room2Solo' });
    const room2Sub = attachListeners(room2);
    const isoSnap = await room2Sub.waitWelcome();
    expect(isoSnap.activePlayerCount).toBe(1);

    await room2.leave();
    await Promise.all(rooms.map((r) => r.leave()));
  });

  test('live matches reject map and bot edits, and ignore client-owned health and positions', async () => {
    const room = await new Client(wsUrl).create('arena_private', { name: 'Host', frameV1: false });
    const sub = attachListeners(room);
    try {
      await sub.waitWelcome();
      room.send('host_action', { action: 'change_map', mapId: 'neon_metro' });
      await sub.waitFor(s => s.mapId === 'neon_metro');
      room.send('host_action', { action: 'set_bots', botCount: 1, botDifficulty: 'easy' });
      await sub.waitFor(s => s.karts.length === 2);
      room.send('host_action', { action: 'start_match' });
      const active = await sub.waitFor(s => s.phase === 'active');

      room.send('host_action', { action: 'change_map', mapId: 'candy_kingdom' });
      room.send('host_action', { action: 'set_bots', botCount: 19, botDifficulty: 'hard' });
      room.send('host_action', { action: 'start_match' });
      room.send('input', { seq: 1, tick: 1, throttle: 0, steer: 0, drift: false, fire: false,
        recover: false, x: 99999, hp: 99999, weaponAmmo: 99999 });
      const next = await sub.waitFor(s => s.karts.some(k => k.id === room.sessionId && k.lastAckSeq === 1));
      expect(next.phase).toBe('active');
      expect(next.round).toBe(active.round);
      expect(next.mapId).toBe('neon_metro');
      expect(next.karts.length).toBe(2);
      const racer = next.karts.find(k => k.id === room.sessionId)!;
      expect(racer.hp).toBeLessThanOrEqual(100);
      expect(Math.abs(racer.x)).toBeLessThan(1000);
      expect(racer.weaponAmmo).toBeLessThanOrEqual(racer.weaponId ? WEAPONS[racer.weaponId].ammo : 0);
    } finally {
      await room.leave();
    }
  });

  test('reconnection within 30s window preserves player slot', async () => {
    const c1 = new Client(wsUrl);
    const r1 = await c1.create('arena_private', { name: 'ReconnectHero', isPrivate: true });
    attachListeners(r1);
    const token = r1.reconnectionToken;
    expect(token).toBeTruthy();

    // Simulate unconsented socket drop (close() without 4000 triggers 1005 -> onDrop)
    (r1.connection as any).transport.ws.close();
    await new Promise((r) => setTimeout(r, 200));

    const r1Rejoined = await c1.reconnect(token);
    attachListeners(r1Rejoined);
    expect(r1Rejoined.sessionId).toBe(r1.sessionId);
    await r1Rejoined.leave();
  });
});
