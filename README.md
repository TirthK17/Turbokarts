# Turbo Karts Arena (v0.2.0)

A full 3D multiplayer arcade kart combat game built with **Three.js**, **React**, **TypeScript**, **Tailwind CSS**, **Node.js**, and **Colyseus** (`0.18.x`). Designed for **desktop, laptop, tablet, and mobile browsers** with keyboard, mouse, multi-touch virtual joystick/buttons, and Gamepad API controls.

## Features
- **20-Player Authoritative Online Multiplayer**: Quick Match public matchmaking, Private Rooms with 6-character invite codes (`?join=CODE`), Host controls, 30-second reconnection window, spectator cap, and Zod + rate-limiter anti-cheat protection.
- **Offline Practice Mode**: Play 100% locally in the browser against 1–19 waypoint-navigating AI bots (`Easy`, `Normal`, `Hard`) with zero server or internet required.
- **7 Playable 3D Arenas**: Tropical Turbo Bay, Neon Metro, Canyon Chaos, Cosmic Circuit, Candy Kingdom, plus **Ember Island** (twin volcanic decks and a connecting skybridge) and **Alpine Rush** (summit bridge, valley route and snow terraces). Each new arena supports offline bots and authoritative online rooms.
- **Bright Cartoon Presentation**: Rounded kart bodies, expressive visors, soft contact shadows, drift sparks and pooled tire trails, themed scenery, and route previews in the map catalog. All artwork is generated locally from original geometry and canvas/SVG drawing.
- **14 Fictional Weapons & Gadgets**: Pulse Blaster, Turbo Rocket, Seeker Orb, Scatter Burst, Bubble Bomb, Pop Mine, Frost Pulse, Shock Ring, Spinning Energy Shield, Meteor Orb, Protective Bubble, Turbo Rush, Repair Kit, and Ghost Drive.
- **3D Garage & Progression**: 8 kart chassis, 6 original cartoon drivers, paint/rims/decals/helmets/exhausts/accessories, local XP/levels/coins, daily challenges, and 7 achievements.
- **Cross-Device Ready**: Responsive viewport (`100dvh`), automatic touch joystick + pedals on mobile/tablets, remappable keyboard bindings, Gamepad API support, and Web Audio procedural 3D positional audio.
- **Legacy v0.1.0 Fallback**: Zero-build standalone driving prototype preserved at `index.html` (`src/physics.js`, now also touch-enabled).

## Quick Start
Use Node.js 24 and run commands from the directory containing this file and the workspace `package.json`.

```bash
npm ci
npm run dev
```
Open `http://localhost:5173` (or `http://<YOUR_LAN_IP>:5173` from a phone/tablet on the same Wi-Fi).

### Production Build & Server
```bash
npm run build
npm run start
```
Serves both the compiled game client and Colyseus multiplayer server on `http://localhost:2567`. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for LAN and internet HTTPS/WSS hosting details.

## Testing
- `npm test` — Runs legacy `node --test tests/physics.test.cjs` + all Vitest unit, integration, multiplayer, and 600-second simulation performance tests.
- `npm run test:e2e` — Playwright browser tests across Desktop WebGL, Mobile Touch viewport, and 2-client multiplayer.
- `npm run test:multiplayer` — 20-client Colyseus live WebSocket match load test (default `600` seconds); use `npm run test:multiplayer -- --duration=20` for a quick run.
- `npm run typecheck` — Strict TypeScript checks across all four workspaces.

For separate hosting, `npm run build:frontend` produces `apps/client/dist`, and `npm run build:backend` produces the server and shared packages. The [deployment guide](docs/DEPLOYMENT.md) includes Cloudflare Pages and Render settings. [PROGRESS.md](PROGRESS.md) records measured checks and outstanding device/hosting validation.
