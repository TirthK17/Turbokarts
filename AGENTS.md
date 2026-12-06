# Turbo Karts Arena — Agent Instructions

## Workspace & Scope
- Work only within `C:\Users\tirth\Desktop\Turbo-Karts-Arena` (active game monorepo lives in `Turbo-Karts-Arena-v0.1.0/Turbo-Karts-Arena`).
- Preserve existing working functionality (`src/physics.js`, `index.html`, `tests/physics.test.cjs`) alongside the full TypeScript/Three.js/Colyseus monorepo (`apps/client`, `apps/server`, `packages/shared`, `packages/simulation`, `tests/`, `scripts/`, `docs/`).

## Reconciled Engineering Rules (Master Prompt + v0.1.0 Baseline)
- **Approved Stack**: TypeScript (strict), React 19, Vite 8, Tailwind CSS v4, Zustand, Three.js (WebGL), Node.js, Express 5, Colyseus `0.18.x` (`colyseus`, `@colyseus/ws-transport`, `@colyseus/schema`, `@colyseus/sdk`), Zod, Vitest, and Playwright. No copyrighted assets, telemetry, or paid third-party services.
- **Simulation & Rendering Separation**: Keep fixed-step 60 Hz deterministic 3D kart, surface, combat, and bot simulation in `packages/simulation` (shared identically by client prediction and authoritative server) and legacy 120 Hz planar simulation in `src/physics.js`. Keep Three.js rendering (`apps/client/src/rendering`) and React HUD (`apps/client/src/components`, `screens`) decoupled from gameplay simulation.
- **All-Device Browser Compatibility**: Maintain full playability across desktop PCs, laptops, tablets, and mobile phones (portrait & landscape), supporting remappable keyboard controls, optional left-click fire, Gamepad API, and automatic multi-touch virtual steering joystick + action pedals (`InputManager.ts`, `TouchControls.tsx`, responsive `100dvh` safe-area HUD, and touch-enabled `index.html` fallback).
- **Offline + Online Parity**: Offline Practice mode (`1–19` AI bots) must remain 100% playable locally without requiring a server or internet connection once loaded.
- **Security & Authority**: Never trust client-sent positions, health, damage, ammo, or match timers in online mode; validate all inputs with Zod and rate-limit sockets.
- **Documentation & Testing**: Keep `AGENTS.md` and `PROGRESS.md` synchronized at both the root (`C:\Users\tirth\Desktop\Turbo-Karts-Arena\`) and `Turbo-Karts-Arena-v0.1.0\Turbo-Karts-Arena\`. Run `npm test` (`node --test tests/physics.test.cjs && vitest run`) and `npm run test:e2e` after changes; never claim unperformed tests.
