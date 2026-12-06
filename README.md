# Turbo Karts Arena (v0.2.0)

A full 3D multiplayer arcade kart combat game built with **Three.js**, **React**, **TypeScript**, **Tailwind CSS**, **Node.js**, and **Colyseus** (`0.18.x`). Designed for **desktop, laptop, tablet, and mobile browsers** with keyboard, mouse, multi-touch virtual joystick/buttons, and Gamepad API controls.

## Features
- **20-Player Authoritative Online Multiplayer**: Quick Match public matchmaking, Private Rooms with 6-character invite codes (`?join=CODE`), Host controls, 30-second reconnection window, spectator cap, and Zod + rate-limiter anti-cheat protection.
- **Offline Practice Mode**: Play 100% locally in the browser against 1–19 waypoint-navigating AI bots (`Easy`, `Normal`, `Hard`) with zero server or internet required.
- **5 Playable 3D Arenas**: Tropical Turbo Bay (primary 140×140 m arena with elevated bridges, jump ramps, sand islands, palms & ocean), Neon Metro, Canyon Chaos, Cosmic Circuit, and Candy Kingdom.
- **14 Fictional Weapons & Gadgets**: Pulse Blaster, Turbo Rocket, Seeker Orb, Scatter Burst, Bubble Bomb, Pop Mine, Frost Pulse, Shock Ring, Spinning Energy Shield, Meteor Orb, Protective Bubble, Turbo Rush, Repair Kit, and Ghost Drive.
- **3D Garage & Progression**: 8 kart chassis, 6 original cartoon drivers, paint/rims/decals/helmets/exhausts/accessories, local XP/levels/coins, daily challenges, and 7 achievements.
- **Cross-Device Ready**: Responsive viewport (`100dvh`), automatic touch joystick + pedals on mobile/tablets, remappable keyboard bindings, Gamepad API support, and Web Audio procedural 3D positional audio.
- **Legacy v0.1.0 Fallback**: Zero-build standalone driving prototype preserved at `index.html` (`src/physics.js`, now also touch-enabled).

## Quick Start
```bash
npm install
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
- `npm run test:multiplayer` — 20-client Colyseus live WebSocket match load test (`--duration=20` for quick run, default `600` seconds).
