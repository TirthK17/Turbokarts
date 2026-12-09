import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server, WebSocketTransport, matchMaker } from 'colyseus';
import { GAME_CONFIG, normalizeRoomCode } from '@tka/shared';
import { KartArenaRoom } from './rooms/KartArenaRoom.js';
import { roomDirectory } from './matchmaking/roomDirectory.js';

const PORT = Number(process.env.PORT ?? 2567);
const HOST = process.env.HOST ?? '0.0.0.0';
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? (process.env.NODE_ENV === 'production' ? '' : '*');

function matchesOriginPattern(origin: string, pattern: string): boolean {
  const clean = pattern.trim().replace(/\/+$/, '');
  if (!clean) return false;
  if (clean === '*' || clean === origin) return true;
  if (clean.includes('*.')) {
    try {
      const oUrl = new URL(origin);
      const [scheme, rest] = clean.split('://');
      if (!scheme || !rest?.startsWith('*.')) return false;
      const suffix = rest.slice(1);
      return oUrl.protocol === `${scheme}:` && oUrl.hostname.endsWith(suffix);
    } catch {
      return false;
    }
  }
  return false;
}

function allowedOrigin(origin: string, host?: string): boolean {
  const cleanOrigin = origin.trim().replace(/\/+$/, '');
  if (!cleanOrigin) return false;
  if (CORS_ORIGIN) {
    return CORS_ORIGIN.split(',').some((entry) => matchesOriginPattern(cleanOrigin, entry));
  }
  try {
    return new URL(cleanOrigin).host === host;
  } catch {
    return false;
  }
}

export async function createGameServer(port = PORT, host = HOST, timing: {
  matchDurationSec?: number; countdownSec?: number; resultsDurationSec?: number; stateSyncHz?: number;
} = {}) {
  class ConfiguredRoom extends KartArenaRoom {
    protected override timing = timing;
  }
  matchMaker.controller.getCorsHeaders = headers => {
    const origin = headers.get('origin') ?? '';
    return { 'Access-Control-Allow-Origin': allowedOrigin(origin, headers.get('host') ?? undefined) ? origin || '*' : 'null' };
  };
  const app = express();
  app.use(cors((req, callback) => callback(null, { origin: allowedOrigin(req.headers.origin ?? '', req.headers.host) })));
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      game: GAME_CONFIG.gameName,
      version: GAME_CONFIG.version,
      onlinePlayers: roomDirectory.getTotalOnlinePlayers(),
      activeRooms: roomDirectory.listAllRooms().length,
      uptimeSec: Math.round(process.uptime()),
    });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({
      onlinePlayers: roomDirectory.getTotalOnlinePlayers(),
      rooms: roomDirectory.listPublicRooms(),
    });
  });

  app.get('/api/rooms/resolve/:code', (req, res) => {
    const code = normalizeRoomCode(req.params.code ?? '');
    if (code.length !== GAME_CONFIG.roomCodeLength) {
      res.status(400).json({ error: 'Invalid room code format. Expected 6 alphanumeric characters.' });
      return;
    }
    const info = roomDirectory.resolveCode(code);
    if (!info) {
      res.status(404).json({ error: `No active room found with code ${code}.` });
      return;
    }
    if (info.players >= info.maxPlayers && req.query.spectator !== '1') {
      res.status(409).json({ error: 'Room is full (20/20 active players).' });
      return;
    }
    res.json({ room: info });
  });

  // Serve built client bundle when available (production / LAN mode)
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('/{*splat}', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/matchmake')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const gameServer = new Server({
    transport: new WebSocketTransport({
      server: httpServer,
      verifyClient: ({ origin, req }: { origin?: string; req: http.IncomingMessage }) => !origin || allowedOrigin(origin, req.headers.host),
      pingInterval: 5000,
      pingMaxRetries: 3,
      maxPayload: 64 * 1024,
    }),
    greet: false,
    gracefullyShutdown: false,
  });

  gameServer.define('arena_public', ConfiguredRoom).filterBy(['mapId']);
  gameServer.define('arena_private', ConfiguredRoom);

  await gameServer.listen(port, host);
  return { app, httpServer, gameServer, port, host };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  createGameServer()
    .then(({ host, port, gameServer }) => {
      console.log(`[Turbo Karts Arena] Authoritative server listening on http://${host}:${port}`);
      const shutdown = async () => {
        console.log('[Turbo Karts Arena] Shutting down server gracefully...');
        await gameServer.gracefullyShutdown(false);
      };
      process.on('SIGINT', () => void shutdown());
      process.on('SIGTERM', () => void shutdown());
    })
    .catch((err) => {
      console.error('[Turbo Karts Arena] Server failed to start:', err);
      process.exit(1);
    });
}
