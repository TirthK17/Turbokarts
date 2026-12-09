import http from 'node:http';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import { Client } from '@colyseus/sdk';
import {
  decodeFrame,
  GAME_CONFIG,
  MAPS,
  WEAPONS,
  type MatchFrame,
  type MatchSnapshot,
} from '@tka/shared';
import type { SimInput } from '@tka/simulation';
import { createGameServer } from '../apps/server/src/index.js';
import { NetSmoother } from '../apps/client/src/networking/NetSmoother.js';

function createRng(seed = 1337): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface LagProxyConfig {
  upDelayMs: number;
  upJitterMs: number;
  downDelayMs: number;
  downJitterMs: number;
  lossRate: number;
}

async function createLagProxy(upstreamPort: number, cfg: LagProxyConfig) {
  const rng = createRng(2026);
  let droppedPackets = 0;
  let forwardedPackets = 0;
  const statsBySocket = { upBytes: 0, downBytes: 0 };

  const httpServer = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const upstreamReq = http.request(
        {
          hostname: '127.0.0.1',
          port: upstreamPort,
          path: req.url,
          method: req.method,
          headers: req.headers,
        },
        (upRes) => {
          res.writeHead(upRes.statusCode ?? 500, upRes.headers);
          upRes.pipe(res);
        }
      );
      upstreamReq.on('error', (err) => {
        res.statusCode = 502;
        res.end(err.message);
      });
      if (body.length > 0) upstreamReq.write(body);
      upstreamReq.end();
    });
  });

  const wss = new WebSocketServer({ server: httpServer });
  const activeSockets = new Set<WebSocket>();

  wss.on('connection', (clientWs, req) => {
    activeSockets.add(clientWs);
    const upstreamWs = new WebSocket(`ws://127.0.0.1:${upstreamPort}${req.url ?? ''}`, {
      perMessageDeflate: false,
    });
    activeSockets.add(upstreamWs);

    let upReady = false;
    const earlyUpQueue: Array<{ data: RawData; isBinary: boolean }> = [];
    let upMsgCount = 0;
    let downMsgCount = 0;
    let lastUpDeliver = performance.now();
    let lastDownDeliver = performance.now();
    const timers: NodeJS.Timeout[] = [];

    const byteLen = (d: RawData): number =>
      Buffer.isBuffer(d)
        ? d.byteLength
        : Array.isArray(d)
        ? d.reduce((s, b) => s + b.byteLength, 0)
        : d.byteLength;

    const scheduleSend = (
      target: WebSocket,
      data: RawData,
      isBinary: boolean,
      delayMs: number,
      jitterMs: number,
      lastTime: 'up' | 'down'
    ) => {
      const len = byteLen(data);
      const jitter = (rng() * 2 - 1) * jitterMs;
      const now = performance.now();
      const rawAt = now + Math.max(0, delayMs + jitter);
      const prev = lastTime === 'up' ? lastUpDeliver : lastDownDeliver;
      const deliverAt = Math.max(prev + 1, rawAt);
      if (lastTime === 'up') {
        lastUpDeliver = deliverAt;
        statsBySocket.upBytes += len;
      } else {
        lastDownDeliver = deliverAt;
        statsBySocket.downBytes += len;
      }

      const payload = Buffer.isBuffer(data)
        ? Buffer.from(data)
        : Array.isArray(data)
        ? Buffer.concat(data)
        : Buffer.from(data);

      const waitMs = Math.max(0, deliverAt - now);
      const timer = setTimeout(() => {
        if (target.readyState === WebSocket.OPEN) {
          target.send(payload, { binary: isBinary });
          forwardedPackets += 1;
        }
      }, waitMs);
      timers.push(timer);
    };

    upstreamWs.on('open', () => {
      upReady = true;
      for (const q of earlyUpQueue.splice(0)) {
        upstreamWs.send(q.data, { binary: q.isBinary });
      }
    });

    clientWs.on('message', (data, isBinary) => {
      upMsgCount += 1;
      if (!upReady) {
        earlyUpQueue.push({ data, isBinary });
        return;
      }
      if (upMsgCount > 6 && byteLen(data) > 10 && rng() < cfg.lossRate) {
        droppedPackets += 1;
        return;
      }
      scheduleSend(upstreamWs, data, isBinary, cfg.upDelayMs, cfg.upJitterMs, 'up');
    });

    upstreamWs.on('message', (data, isBinary) => {
      downMsgCount += 1;
      // Preserve initial Colyseus handshake & welcome frames before dropping game updates
      if (downMsgCount > 6 && byteLen(data) > 20 && rng() < cfg.lossRate) {
        droppedPackets += 1;
        return;
      }
      scheduleSend(clientWs, data, isBinary, cfg.downDelayMs, cfg.downJitterMs, 'down');
    });

    const cleanup = () => {
      for (const t of timers) clearTimeout(t);
      timers.length = 0;
      if (clientWs.readyState === WebSocket.OPEN) clientWs.close();
      if (upstreamWs.readyState === WebSocket.OPEN) upstreamWs.close();
    };
    clientWs.on('close', cleanup);
    upstreamWs.on('close', cleanup);
    clientWs.on('error', cleanup);
    upstreamWs.on('error', cleanup);
  });

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address();
  const proxyPort = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    proxyPort,
    getStats: () => ({ droppedPackets, forwardedPackets, ...statsBySocket }),
    close: async () => {
      for (const ws of activeSockets) {
        try {
          ws.terminate();
        } catch {}
      }
      wss.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  };
}

async function runLagAcceptanceTest() {
  console.log('[LagTest] Starting 8-client test with 80ms latency, 30ms jitter, 2% loss...');
  const srv = await createGameServer(0, '127.0.0.1', {
    countdownSec: 0.2,
    matchDurationSec: 60,
    stateSyncHz: 30,
  });
  const srvAddr = srv.httpServer.address();
  const upstreamPort = typeof srvAddr === 'object' && srvAddr ? srvAddr.port : 2567;

  const proxy = await createLagProxy(upstreamPort, {
    upDelayMs: 40,
    upJitterMs: 15,
    downDelayMs: 80,
    downJitterMs: 30,
    lossRate: 0.02,
  });

  const wsUrl = `ws://127.0.0.1:${proxy.proxyPort}`;
  const clientCount = 8;

  interface HarnessClient {
    room: any;
    id: string;
    smoother: NetSmoother;
    baseSnap: MatchSnapshot | null;
    seq: number;
    phase: string;
    prevRemotePos: Map<string, { x: number; y: number; z: number; alive: boolean }>;
    prevProjPos: Map<string, { x: number; y: number; z: number; speed: number }>;
    maxRemoteStepM: number;
    maxProjStepM: number;
    projJumpCount: number;
    projStepsChecked: number;
    remoteTeleportCount: number;
    respawnSkips: number;
  }

  const clients: HarnessClient[] = [];

  const attach = (room: any): HarnessClient => {
    const hc: HarnessClient = {
      room,
      id: room.sessionId,
      smoother: new NetSmoother(),
      baseSnap: null,
      seq: 0,
      phase: 'waiting',
      prevRemotePos: new Map(),
      prevProjPos: new Map(),
      maxRemoteStepM: 0,
      maxProjStepM: 0,
      projJumpCount: 0,
      projStepsChecked: 0,
      remoteTeleportCount: 0,
      respawnSkips: 0,
    };

    const onSnap = (snap: MatchSnapshot) => {
      hc.baseSnap = snap;
      hc.phase = snap.phase;
      hc.smoother.pushSnapshot(snap, hc.id, performance.now());
    };

    room.onMessage('welcome', (msg: { snapshot: MatchSnapshot }) => {
      onSnap(msg.snapshot);
    });
    room.onMessage('state_snapshot', onSnap);
    room.onMessage('state_frame', (frame: MatchFrame) => {
      if (hc.baseSnap) {
        onSnap(decodeFrame(hc.baseSnap, frame));
      }
    });
    room.onMessage('pong', (msg: { clientTime: number; serverTime?: number }) => {
      if (typeof msg.serverTime === 'number') {
        hc.smoother.onPong(msg.clientTime, msg.serverTime, performance.now());
      }
    });
    room.onMessage('events', () => {});
    room.onMessage('weapon_rolled', () => {});
    room.onMessage('error_notice', () => {});
    room.send('request_sync');
    room.send('ping', { clientTime: performance.now() });
    return hc;
  };

  try {
    const hostClient = new Client(wsUrl);
    const hostRoom = await hostClient.create('arena_private', {
      name: 'LagHost_1',
      isPrivate: true,
      mapId: 'tropical_turbo_bay',
      frameV1: true,
    });
    clients.push(attach(hostRoom));

    const joins = [];
    for (let i = 2; i <= clientCount; i++) {
      const c = new Client(wsUrl);
      joins.push(
        c.joinById(hostRoom.roomId, { name: `LagClient_${i}`, frameV1: true }).then((r) => attach(r))
      );
    }
    clients.push(...(await Promise.all(joins)));

    // Wait for initial welcome on all clients
    const waitStart = Date.now();
    while (clients.some((c) => !c.baseSnap) && Date.now() - waitStart < 6000) {
      await new Promise((r) => setTimeout(r, 30));
    }

    hostRoom.send('host_action', { action: 'start_match' });
    while (clients.some((c) => c.phase !== 'active') && Date.now() - waitStart < 8000) {
      await new Promise((r) => setTimeout(r, 30));
    }
    if (clients.some((c) => c.phase !== 'active')) {
      throw new Error('Clients did not transition to active phase through lag proxy.');
    }

    // Drive & interpolate all 8 clients using true wall-clock 60 FPS frame accumulator (matches App.tsx / GameSessionController)
    const dtSec = 1 / 60;
    const targetDurationSec = 10;
    const simAccs = clients.map(() => 0);
    const inputAccs = clients.map(() => 0);
    const pingAccs = clients.map(() => 0);
    let lastWallMs = performance.now();
    const loopStartMs = lastWallMs;
    let frameIndex = 0;

    while (performance.now() - loopStartMs < targetDurationSec * 1000) {
      const now = performance.now();
      const elapsedSec = (now - lastWallMs) / 1000;
      if (elapsedSec < dtSec - 0.0005) {
        // Use setImmediate for responsive ~16.6ms 60fps pacing (Windows setTimeout rounds <=15ms up to ~31ms)
        await new Promise((r) => setImmediate(r));
        continue;
      }
      const frameDt = Math.min(0.05, elapsedSec);
      lastWallMs = now;
      frameIndex += 1;

      for (let ci = 0; ci < clients.length; ci++) {
        const c = clients[ci]!;
        const lk = c.smoother.predictedKart;
        let steer = Math.sin(frameIndex * dtSec * 1.1 + ci * 0.7) * 0.6;
        if (lk && !lk.weaponId && c.baseSnap) {
          const activeBoxes = c.baseSnap.boxes.filter((b) => b.active);
          if (activeBoxes.length > 0) {
            const target = activeBoxes[ci % activeBoxes.length]!;
            const desiredYaw = Math.atan2(target.x - lk.x, target.z - lk.z);
            const diff = Math.atan2(Math.sin(desiredYaw - lk.yaw), Math.cos(desiredYaw - lk.yaw));
            steer = Math.max(-1, Math.min(1, diff * 1.4));
          }
        }
        const input: SimInput = {
          throttle: 1,
          steer,
          drift: frameIndex % 140 > 105 && frameIndex % 140 < 125,
          fire: Boolean(lk?.weaponId) && frameIndex % 6 === 0,
          recover: false,
        };

        c.smoother.stepFrameSmoothing(frameDt, MAPS.tropical_turbo_bay);
        simAccs[ci] = Math.min(0.1, (simAccs[ci] ?? 0) + frameDt);
        while (simAccs[ci]! >= GAME_CONFIG.simDt) {
          simAccs[ci]! -= GAME_CONFIG.simDt;
          c.seq += 1;
          c.smoother.predictLocalStep(c.seq, input, MAPS.tropical_turbo_bay, c.id, true);
        }

        inputAccs[ci] = (inputAccs[ci] ?? 0) + frameDt;
        if (inputAccs[ci]! >= 1 / GAME_CONFIG.inputSendHz) {
          inputAccs[ci] = 0;
          c.room.send('input', c.smoother.buildOutgoingInputPacket(c.seq, input));
        }

        pingAccs[ci] = (pingAccs[ci] ?? 0) + frameDt;
        if (pingAccs[ci]! >= 1.5) {
          pingAccs[ci] = 0;
          c.room.send('ping', { clientTime: performance.now() });
        }

        const rendered = c.smoother.getInterpolatedSnapshot(now, frameDt, c.id);
        if (rendered && frameIndex > 30) {
          for (const k of rendered.karts) {
            if (k.id === c.id) continue;
            const prev = c.prevRemotePos.get(k.id);
            if (prev) {
              const authRespawn = !prev.alive && k.alive;
              const hugeRespawnJump = Math.hypot(k.x - prev.x, k.z - prev.z) > 12 && k.spawnProtection > 1.5;
              if (authRespawn || hugeRespawnJump || !k.alive) {
                if (hugeRespawnJump || authRespawn) c.respawnSkips += 1;
              } else {
                const step = Math.hypot(k.x - prev.x, k.z - prev.z);
                if (step > c.maxRemoteStepM) c.maxRemoteStepM = step;
                if (step > 1.0) {
                  c.remoteTeleportCount += 1;
                }
              }
            }
            c.prevRemotePos.set(k.id, { x: k.x, y: k.y, z: k.z, alive: k.alive });
          }

          const seenP = new Set<string>();
          for (const p of rendered.projectiles) {
            seenP.add(p.id);
            if (p.weaponId === 'pop_mine') continue;
            const spd = Math.hypot(p.vx, p.vz);
            const prevP = c.prevProjPos.get(p.id);
            if (prevP && spd > 1) {
              const step = Math.hypot(p.x - prevP.x, p.z - prevP.z);
              c.projStepsChecked += 1;
              const allowedProjStep = Math.max(1.8, spd * frameDt * 1.9 + 0.45);
              if (step > allowedProjStep) {
                c.projJumpCount += 1;
              }
              if (step > c.maxProjStepM) c.maxProjStepM = step;
            }
            c.prevProjPos.set(p.id, { x: p.x, y: p.y, z: p.z, speed: spd });
          }
          for (const pid of c.prevProjPos.keys()) {
            if (!seenP.has(pid)) c.prevProjPos.delete(pid);
          }
        }
      }
    }

    const allCorrections = clients.flatMap((c) => c.smoother.correctionSamples);
    const underHalf = allCorrections.filter((v) => v < 0.5).length;
    const underHalfPct = allCorrections.length ? (underHalf / allCorrections.length) * 100 : 100;
    const maxRemoteStep = Math.max(...clients.map((c) => c.maxRemoteStepM));
    const totalTeleports = clients.reduce((s, c) => s + c.remoteTeleportCount, 0);
    const maxProjStep = Math.max(...clients.map((c) => c.maxProjStepM));
    const totalProjJumps = clients.reduce((s, c) => s + c.projJumpCount, 0);
    const totalProjChecks = clients.reduce((s, c) => s + c.projStepsChecked, 0);
    const proxyStats = proxy.getStats();

    console.log(
      `[LagTest] Results (8 clients, 80ms lat, 30ms jit, 2% loss): ` +
        `maxRemoteStep=${maxRemoteStep.toFixed(3)}m | teleports(>1m)=${totalTeleports} | ` +
        `corrections<0.5m=${underHalfPct.toFixed(1)}% (${underHalf}/${allCorrections.length}) | ` +
        `maxProjStep=${maxProjStep.toFixed(3)}m jumps=${totalProjJumps} (${totalProjChecks} samples) | ` +
        `proxy dropped=${proxyStats.droppedPackets}/${proxyStats.forwardedPackets}`
    );

    if (totalTeleports > 0 || maxRemoteStep > 1.0) {
      throw new Error(`Remote kart teleport exceeded 1.0m: maxStep=${maxRemoteStep.toFixed(3)}m, count=${totalTeleports}`);
    }
    if (underHalfPct < 95) {
      throw new Error(`Local kart corrections < 0.5m below 95%: ${underHalfPct.toFixed(1)}%`);
    }
    if (totalProjChecks < 20) {
      throw new Error(`Expected >= 20 projectile step samples during lag test, got ${totalProjChecks}`);
    }
    if (totalProjJumps > 0) {
      throw new Error(`Projectile stepping detected: maxProjStep=${maxProjStep.toFixed(3)}m, jumps=${totalProjJumps}`);
    }
  } finally {
    await Promise.all(clients.map((c) => c.room.leave().catch(() => {})));
    await proxy.close();
    await srv.gameServer.gracefullyShutdown(false);
  }
}

async function measure20PlayerBandwidth(syncHz: number) {
  const srv = await createGameServer(0, '127.0.0.1', {
    countdownSec: 0.1,
    matchDurationSec: 30,
    stateSyncHz: syncHz,
  });
  const srvAddr = srv.httpServer.address();
  const upstreamPort = typeof srvAddr === 'object' && srvAddr ? srvAddr.port : 2567;
  const proxy = await createLagProxy(upstreamPort, {
    upDelayMs: 0,
    upJitterMs: 0,
    downDelayMs: 0,
    downJitterMs: 0,
    lossRate: 0,
  });

  const wsUrl = `ws://127.0.0.1:${proxy.proxyPort}`;
  const rooms: any[] = [];
  let frameCountClient0 = 0;

  try {
    const c0 = new Client(wsUrl);
    const r0 = await c0.create('arena_private', {
      name: 'BwHost_1',
      isPrivate: true,
      frameV1: true,
    });
    rooms.push(r0);
    r0.onMessage('state_frame', () => {
      frameCountClient0 += 1;
    });
    r0.onMessage('state_snapshot', () => {});
    r0.onMessage('events', () => {});
    r0.onMessage('weapon_rolled', () => {});

    const joins = [];
    for (let i = 2; i <= 20; i++) {
      const c = new Client(wsUrl);
      joins.push(
        c.joinById(r0.roomId, { name: `BwPlayer_${i}`, frameV1: true }).then((r) => {
          r.onMessage('state_frame', () => {});
          r.onMessage('state_snapshot', () => {});
          r.onMessage('events', () => {});
          r.onMessage('weapon_rolled', () => {});
          return r;
        })
      );
    }
    rooms.push(...(await Promise.all(joins)));

    r0.send('host_action', { action: 'start_match' });
    await new Promise((res) => setTimeout(res, 250));

    const beforeBytes = proxy.getStats().downBytes;
    const beforeFrames = frameCountClient0;
    const measureStart = performance.now();

    let seq = 0;
    for (let tick = 0; tick < 90; tick++) {
      seq += 1;
      for (let i = 0; i < rooms.length; i++) {
        rooms[i]!.send('input', {
          seq,
          tick,
          throttle: 1,
          steer: Math.sin(seq * 0.2 + i) * 0.7,
          drift: seq % 15 < 5,
          fire: seq % 10 === 0,
          recover: false,
        });
      }
      await new Promise((res) => setTimeout(res, 33));
    }

    const elapsedSec = (performance.now() - measureStart) / 1000;
    const totalDownBytes = proxy.getStats().downBytes - beforeBytes;
    const framesPerClient = (frameCountClient0 - beforeFrames) / elapsedSec;
    const bytesPerSecPerClient = totalDownBytes / 20 / elapsedSec;

    console.log(
      `[Bandwidth] 20 players @ ${syncHz}Hz (encodeFrame): ` +
        `${Math.round(bytesPerSecPerClient)} B/s (${(bytesPerSecPerClient / 1024).toFixed(2)} KB/s) per client | ` +
        `measuredFramesHz=${framesPerClient.toFixed(1)}Hz`
    );
    return { syncHz, bytesPerSecPerClient, framesPerClient };
  } finally {
    await Promise.all(rooms.map((r) => r.leave().catch(() => {})));
    await proxy.close();
    await srv.gameServer.gracefullyShutdown(false);
  }
}

async function main() {
  await runLagAcceptanceTest();
  await measure20PlayerBandwidth(20);
  await measure20PlayerBandwidth(30);
}

main().catch((err) => {
  console.error('[LagTest] FAILED:', err);
  process.exit(1);
});
