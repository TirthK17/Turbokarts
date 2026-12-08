# Turbo Karts Arena — Architecture

## 1. Monorepo Layout
Inside `Turbo-Karts-Arena-v0.1.0/Turbo-Karts-Arena/`:
- `packages/shared/`: Deterministic configuration, match rules, weapon definitions & weighted probability tables, seven map definitions, kart/driver/cosmetic catalogs, Zod-validated network schemas, and progression/achievement definitions. `expansionMaps.ts` defines Ember Island and Alpine Rush with their own surfaces, pickups, spawns and navigation graphs; both IDs are accepted by the network schemas.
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
- Full snapshots establish the roster and static fields on join, ready changes, host edits, reconnect and phase transitions. Clients opting into `frameV1` then receive compact ordered movement frames at 20 Hz; other clients receive full snapshots. `packages/shared/src/frames.ts` reconstructs the same authoritative state, including pickup timers and projectiles. Waiting rooms publish changes on demand. Directory metadata updates on roster, configuration and phase changes.
- Anti-cheat enforces server-owned positions, HP, shields, ammo, cooldowns, box locks, room capacity (`maxClients = 20` active racers + separate spectator allowance), and HTML/XSS name sanitization.
- All handled messages share a per-client rate budget. Map and bot edits are lobby-only; hosts can start a rematch from results. Join options cannot override match timers: test timing is supplied to the server factory. Full public rooms are excluded from quick-match listings while retaining direct spectator admission.
- Reconnect tokens live in `sessionStorage`. Reloading restores the seat and resumes input numbering above the last server acknowledgement. A dropped connection clears held server input; explicit leave clears the saved token. The room directory and match state are in memory, so a server restart ends those sessions.
- A round number identifies match history entries and prevents duplicate local rewards. Practice pauses while settings are open and holds results until the player selects Play Again or leaves. Private online rooms return to the lobby after results unless the host starts a rematch; public rooms automatically restart when enough players remain.

## 4. Rendering and Build Boundaries
- `KartGroundEffects` uses fixed instanced pools for 20 contact shadows and 240 temporary tire marks. It samples shared surface heights for shadow placement; tire marks stay on the flat ground. Low particle settings disable marks, while contact shadows preserve depth when real-time shadows are disabled. No rendering effect modifies authoritative movement.
- Original rounded geometry, canvas textures, procedural volcano/mountain/pine props and an SVG map preview require no asset downloads. Ground route painting is optional map data and does not affect traction. Deck border strips preserve the visible road color, and rock geometry is scaled to the collision bounds.
- A procedural showroom presents the selected kart on the menu and garage. Arena rendering batches repeated meshes and reuses box geometry/materials. Particle, camera, audio and HUD effects consume snapshots; they do not decide damage or movement.
- Vite reads environment variables from the monorepo root. `VITE_SERVER_URL` is a build-time frontend setting; server runtime settings are `PORT`, `HOST`, `NODE_ENV`, and `CORS_ORIGIN`. Separate frontend/backend build commands compile shared packages first. E2E also builds before launching its server.
- Docker compiles with development dependencies in a builder stage, prunes them, and starts the compiled server as a non-root user. Runtime files and workspace package links are copied together. See `docs/DEPLOYMENT.md` for hosting and validation limits.

## 5. Cross-Device Compatibility
- **Desktop / Laptop**: Full keyboard bindings (remappable) + optional Left Mouse fire + Gamepad API support.
- **Tablet & Mobile (Touch)**: Automatic or toggleable multi-touch virtual steering joystick (left thumb) and ergonomic Drive/Brake/Drift/Fire/Recover/Camera controls (right thumb), safe-area viewport (`100dvh`, `viewport-fit=cover`, `touch-action: none` on canvas), responsive HUD breakpoints for portrait and landscape orientations, and adaptive DPR/quality presets.
