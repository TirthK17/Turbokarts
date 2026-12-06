# Turbo Karts Arena — Architecture

## 1. Monorepo Layout
Inside `Turbo-Karts-Arena-v0.1.0/Turbo-Karts-Arena/`:
- `packages/shared/`: Deterministic configuration, match rules, weapon definitions & weighted probability tables, map definitions (Tropical Turbo Bay + 4 additional maps), kart/driver/cosmetic catalogs, Zod-validated network schemas, and progression/achievement definitions.
- `packages/simulation/`: Fixed-timestep (60 Hz) 3D arcade vehicle physics, multi-elevation track surface/ramp/bridge/platform solver, obstacle & wall collisions, kart-to-kart impulse collisions, mystery box spawning & pickup, projectile & AoE simulation, damage/shield/spawn-protection/elimination/assist/respawn system, and AI bot navigation/combat controller. Shared identically between client prediction and server authority.
- `apps/client/`: React 19 + TypeScript + Vite + Tailwind CSS v4 frontend, Zustand UI state store, Three.js WebGL2 stylized 3D renderer (with instanced props, pooled particles, dynamic chase camera, bloom-like glow accents, 3D garage preview), Web Audio API procedural positional 3D sound synthesizer, responsive HUD & minimap, and cross-device input manager (keyboard, mouse, Gamepad API, mobile/tablet touch virtual joystick & action buttons).
- `apps/server/`: Authoritative Node.js + Express + Colyseus (`0.18.x`) WebSocket multiplayer server supporting 20 active human players per room, public quick-match rooms, 6-character private room codes, host controls, 30-second reconnection window, spectator cap, input validation, rate limiting, and static production serving.
- `tests/`: Unit tests (`physics.test.cjs` preserved + Vitest suites), integration tests, multiplayer & 20-client load tests, and Playwright E2E browser tests across desktop & mobile viewports.
- `src/` + `index.html`: Preserved standalone v0.1.0 offline driving prototype (tested via `tests/physics.test.cjs` and `tests/browser_smoke.py`).

## 2. Physics & Simulation Choice
Rather than relying on non-deterministic rigid-body WASM dynamics that diverge across browsers or stall 20-player server ticks, `@tka/simulation` implements a pure TypeScript fixed-step (60 Hz) 3D arcade vehicle and combat engine extending the proven deterministic mechanics of `src/physics.js`. It models:
- 3D surface elevation queries (ground terrain, inclined ramps, elevated bridges, multi-tier platforms, boost pads, water/out-of-bounds boundaries).
- Gravity, jump launches off ramps, suspension bounce on landing, airborne pitch/roll limits, and automatic/manual vehicle recovery.
- Progressive throttle/brake/reverse, speed-sensitive steering, lateral grip & controlled drift angle, 2-stage drift boost charge, and Turbo Rush boosts.
- Identical execution in `apps/server` (60 Hz authoritative loop) and `apps/client` (prediction + server reconciliation + 100 ms remote snapshot interpolation).

## 3. Authoritative Multiplayer Flow
- Clients send sequenced input frames (`seq`, `tick`, `throttle`, `steer`, `drift`, `fire`, `recover`, `dt`) at ~30 Hz, validated via Zod schemas and rate limiters.
- Server simulates all players, bots (when enabled in practice/custom rooms), mystery boxes, projectiles, mines, shock rings, and the 600-second match state machine (`WAITING -> COUNTDOWN -> ACTIVE -> FINISHED -> CELEBRATION -> RESULTS -> NEXT_MATCH`).
- Server broadcasts state snapshots at 20 Hz via Colyseus Room state & delta events (kill feed, hit markers, explosions, box roulette rewards).
- Anti-cheat enforces server-owned positions, HP, shields, ammo, cooldowns, box locks, room capacity (`maxClients = 20` active racers + separate spectator allowance), and HTML/XSS name sanitization.

## 4. Cross-Device Compatibility
- **Desktop / Laptop**: Full keyboard bindings (remappable) + optional Left Mouse fire + Gamepad API support.
- **Tablet & Mobile (Touch)**: Automatic or toggleable multi-touch virtual steering joystick (left thumb) and ergonomic Drive/Brake/Drift/Fire/Recover/Camera controls (right thumb), safe-area viewport (`100dvh`, `viewport-fit=cover`, `touch-action: none` on canvas), responsive HUD breakpoints for portrait and landscape orientations, and adaptive DPR/quality presets.
