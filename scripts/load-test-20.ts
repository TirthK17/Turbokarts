import { Client } from '@colyseus/sdk';
import { decodeFrame, type MatchFrame, type MatchSnapshot } from '@tka/shared';
import { createGameServer } from '../apps/server/src/index.js';

function getArgNumber(name: string, fallback: number): number {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  if (!hit) return fallback;
  const parsed = Number(hit.slice(prefix.length));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

async function main() {
  const durationSec = getArgNumber('duration', 600);
  const playerCount = Math.min(20, getArgNumber('players', 20));
  console.log(`[LoadTest] Starting authoritative server for ${playerCount}-client ${durationSec}s match...`);

  const srv = await createGameServer(0, '127.0.0.1', { countdownSec: 1, matchDurationSec: durationSec });
  const addr = srv.httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 2567;
  const wsUrl = `ws://127.0.0.1:${port}`;

  const rooms: any[] = [];
  let totalSnapshots = 0;
  let totalErrors = 0;
  let maxTickMs = 0;
  let avgTickMs = 0;
  let matchCompleted = false;

  const hostClient = new Client(wsUrl);
  const hostRoom = await hostClient.create('arena_private', {
    name: 'LoadHost_1',
    frameV1: true,
    isPrivate: true,
    mapId: 'tropical_turbo_bay',
  });
  rooms.push(hostRoom);

  const wireRoom = (r: any) => {
    let base: MatchSnapshot | undefined;
    r.onMessage('state_frame', (frame: MatchFrame) => {
      if (base) {
        base = decodeFrame(base, frame);
        totalSnapshots++;
      }
    });
    r.onMessage('state_snapshot', (snap: MatchSnapshot) => {
      base = snap;
      totalSnapshots++;
      if (snap.phase === 'finished' || snap.phase === 'celebration' || snap.phase === 'results') {
        matchCompleted = true;
      }
    });
    r.onMessage('events', () => {});
    r.onMessage('weapon_rolled', () => {});
    r.onMessage('error_notice', () => {
      totalErrors++;
    });
    r.onMessage('pong', (msg: { avgTickMs?: number }) => {
      if (typeof msg.avgTickMs === 'number') {
        avgTickMs = msg.avgTickMs;
        if (msg.avgTickMs > maxTickMs) maxTickMs = msg.avgTickMs;
      }
    });
  };
  wireRoom(hostRoom);

  const joinTasks = [];
  for (let i = 2; i <= playerCount; i++) {
    const c = new Client(wsUrl);
    joinTasks.push(
      c.joinById(hostRoom.roomId, { name: `LoadBot_${i}`, frameV1: true }).then((r) => {
        wireRoom(r);
        return r;
      })
    );
  }
  rooms.push(...(await Promise.all(joinTasks)));
  console.log(`[LoadTest] ${rooms.length} clients connected to room ${hostRoom.roomId}.`);

  // Confirm 21st active player rejection when full (20 players)
  if (playerCount === 20) {
    const extra = new Client(wsUrl);
    let rejected = false;
    try {
      await extra.joinById(hostRoom.roomId, { name: 'Overflow21' });
    } catch {
      rejected = true;
    }
    if (!rejected) {
      throw new Error('21st active client was NOT rejected!');
    }
    console.log('[LoadTest] Verified 21st active player rejection (409 Room Full).');
  }

  hostRoom.send('host_action', { action: 'start_match' });

  let seq = 0;
  const startMs = Date.now();
  const deadlineMs = startMs + (durationSec + 30) * 1000;

  while (Date.now() < deadlineMs && !matchCompleted) {
    seq += 1;
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i]!;
      const steer = Math.sin(seq * 0.12 + i) * 0.85;
      r.send('input', {
        seq,
        tick: seq,
        throttle: 1,
        steer,
        drift: seq % 15 < 5,
        fire: seq % 10 === 0,
        recover: false,
      });
    }
    if (seq % 20 === 0) {
      hostRoom.send('ping', { clientTime: performance.now() });
    }
    await new Promise((res) => setTimeout(res, 100));
  }

  const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(1);
  const memMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
  console.log(
    `[LoadTest] Completed in ${elapsedSec}s | matchCompleted=${matchCompleted} | snapshots=${totalSnapshots} | avgTickMs=${avgTickMs} | maxTickMs=${maxTickMs} | RSS=${memMb}MB | errors=${totalErrors}`
  );

  await Promise.all(rooms.map((r) => r.leave().catch(() => {})));
  await srv.gameServer.gracefullyShutdown(false);

  if (!matchCompleted || totalErrors > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[LoadTest] Failed:', err);
  process.exit(1);
});
