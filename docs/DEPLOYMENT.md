# Deployment & Hosting Guide — Turbo Karts Arena

## 1. Local Development
Run commands from the monorepo root (the directory containing `apps/`, `packages/` and `package-lock.json`). Use Node.js 24, matching the Docker build image.

```bash
npm ci
npm run dev
```
- Frontend dev server (Vite): `http://localhost:5173`
- Authoritative Colyseus server + API: `http://localhost:2567`

## 2. Production Build & Single-Port Server
```bash
npm run build
npm run start
```
The server serves `apps/client/dist` and handles `/api/*` and WebSocket matchmaking on port `2567` (`http://localhost:2567`).

## 3. LAN Multiplayer (Friends on Same Wi-Fi / Router)
1. Find your host PC's LAN IPv4 address (e.g. `ipconfig` on Windows -> `192.168.1.42`).
2. Start the server (`npm run build && npm run start` or `npm run dev` — both bind `0.0.0.0`).
3. Ensure your OS firewall allows inbound TCP traffic on port `2567` (production single-port) or `5173` + `2567` (dev mode). Do not disable your firewall globally; add a narrow rule for Node.js/port `2567` if prompted.
4. Players on laptops, phones, or tablets on the same local network open `http://192.168.1.42:2567`.

## 4. Internet Production Deployment (HTTPS / WSS)
- Configure environment variables (see `.env.example`):
  - `PORT=2567`
  - `HOST=0.0.0.0`
  - `NODE_ENV=production`
  - `CORS_ORIGIN=https://your-domain.example`
  - `VITE_SERVER_URL=https://api.your-domain.example` (if hosting static frontend separately; leave unset when served from the same Node server)
- Terminate TLS (HTTPS + WSS WebSocket upgrade headers `Upgrade` / `Connection`) at your reverse proxy (Nginx, Caddy, Cloudflare, Fly.io, Railway, or Render).
- Health check endpoint: `GET /api/health` returns `{ ok: true, onlinePlayers, activeRooms, uptimeSec }`.
- Docker container build:
  ```bash
  docker build -f apps/server/Dockerfile -t turbo-karts-arena .
  docker run -p 2567:2567 --env PORT=2567 turbo-karts-arena
  ```

The Docker builder installs development dependencies before compiling and prunes them for the runtime image. `.dockerignore` excludes local dependencies, build output and environment files. The runtime runs as the `node` user. Docker is not installed on the current validation machine, so this image has not been built or run here.

## 5. Split Hosting: Cloudflare Pages + Render

These are deployment settings for this repository, not evidence of a live deployment. Keep the game backend on one instance: the room directory, reconnect seats and active matches are held in memory. A restart or deployment ends active rooms. Multi-instance hosting requires a shared presence/driver and room routing design first.

### Render backend

Create a Node web service connected to the repository, with its root directory set to the game monorepo. If the Git repository itself starts here, leave Root Directory blank. If the outer workspace is committed instead, set it to `Turbo-Karts-Arena-v0.1.0/Turbo-Karts-Arena`.

| Setting | Value |
| --- | --- |
| Build command | `npm ci --include=dev && npm run build:backend` |
| Start command | `npm run start` |
| Health check path | `/api/health` |
| `NODE_VERSION` | `24` |
| `NODE_ENV` | `production` |
| `HOST` | `0.0.0.0` |
| `CORS_ORIGIN` | Exact frontend origin, e.g. `https://turbo-karts.pages.dev` (no trailing slash) |
| `PORT` | Use Render's supplied value; the app reads it automatically |

Render requires binding to `0.0.0.0` and the service port. Its web services support WebSockets on the same public endpoint; internet clients should use WSS. The app derives WSS from an HTTPS `VITE_SERVER_URL`. See [Render web services](https://render.com/docs/web-services), [health checks](https://render.com/docs/health-checks), and [WebSockets](https://render.com/docs/websocket).

### Cloudflare Pages frontend

Create a Pages project connected to the same repository and monorepo root.

| Setting | Value |
| --- | --- |
| Framework preset | None |
| Build command | `npm ci --include=dev && npm run build:frontend` |
| Build output directory | `apps/client/dist` |
| `NODE_VERSION` | `24` |
| `VITE_SERVER_URL` | Backend HTTPS origin, e.g. `https://turbo-karts-api.onrender.com` |

Pages allows a custom build command/output directory and a Node version override. See [Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/) and [build image](https://developers.cloudflare.com/pages/configuration/build-image/).

`VITE_SERVER_URL` is compiled into the frontend. Set it before building and rebuild if the backend address changes. Set Render's `CORS_ORIGIN` to the final Pages/custom-domain origin before testing multiplayer. The current server accepts one configured origin, not a comma-separated list or wildcard subdomain pattern. Preview deployments need a matching backend origin configuration. Use the HTTPS origin here, not a `wss://` URL.

For a single Render service hosting both frontend and backend, use `npm ci --include=dev && npm run build`, leave `VITE_SERVER_URL` unset, and leave `CORS_ORIGIN` unset to use the same-host production check.

### Verify the deployed pair

1. Open the backend `/api/health` URL and confirm JSON with `ok: true`.
2. Load the frontend, create a private room, and open its invite in another browser. Start a match and verify both racers move.
3. Reload the guest during play and verify the seat is restored within 30 seconds. Check results and rematch.
4. After loading the frontend, disconnect networking and launch Practice. A fresh offline page load is not supported; there is no service worker cache.

## 6. Release Verification

```bash
npm run typecheck
npm test
npm run test:e2e
npm run test:multiplayer
```

E2E builds all workspaces before launching a local server. Set `SHOT_DIR=test-results/visual` in the shell to capture menu, garage and gameplay screenshots. If Chromium is unavailable, set `CHROMIUM_PATH` to an installed Chrome/Edge executable or install Playwright Chromium.

The load test defaults to a real 600-second, 20-client match and checks overflow rejection. Use `npm run test:multiplayer -- --duration=20` for a shorter check. Its `maxTickMs` is the maximum sampled smoothed tick average reported by pings, not a worst-case individual tick; RSS covers the combined local server/client harness. Local SwiftShader browser results establish functional behavior, not physical-device frame rates. See [PROGRESS.md](../PROGRESS.md) for dated evidence and remaining checks.
