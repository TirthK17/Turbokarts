# Deployment & Hosting Guide — Turbo Karts Arena

## 1. Local Development
```bash
npm install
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
