# Development Progress — Turbo Karts Arena

## Current Phase
**v0.2.0 — Multiplayer Latency & Lightweight Performance Optimization complete, 2026-12-12** inside `Turbo-Karts-Arena-v0.1.0/Turbo-Karts-Arena/`. Preserved gameplay physics, rules, visual design, weapon behavior, offline Practice mode, and all-device compatibility while eliminating hot-path allocations, input queueing delay, redundant HUD re-renders, compositor backdrop blurs, and heavy GPU fill passes. Physical-device phone frame pacing, multi-vendor hardware GPUs, real monitor DPR moves, and live WAN congestion remain unverified locally (Chromium software SwiftShader WebGL and a local WS lag proxy were used in automated checks).

## Multiplayer Responsiveness & Lightweight Runtime Pass (2026-12-12)
- **Netcode, Serialization & Input Responsiveness (`packages/shared`, `packages/simulation`, `apps/server`, `apps/client/src/networking`)**:
  - Tuned adaptive interpolation defaults in `packages/shared/src/config.ts` (`interpolationBufferMs: 85`, `minInterpolationBufferMs: 48`, `maxInterpolationBufferMs: 200`), tighter buffer target (`snapshotIntervalMs * 1.9 + min(jitterMs, 65) * 1.2`), capped transit-variance jitter spikes (`<= 80 ms`), and faster smooth clock convergence (`NetSmoother.ts`).
  - Eliminated per-frame/per-snapshot heap allocations in `NetSmoother.ts` (reusable `olderKartById`, `olderProjById`, `olderBoxById`, `projNewerIds`, `projNewestIds`, `projBufferedIds` collections; in-place compaction of `pendingInputs`).
  - Replaced `Reflect.set`/`.forEach`/`.map` in `decodeFrame` (`packages/shared/src/frames.ts`) with direct indexed `for` loops, replaced `Number(n.toFixed(...))` string conversions in `toKartSnapshot` (`kart.ts`) and `getSnapshot` (`arenaWorld.ts`) with arithmetic rounding helpers, and avoided double `.filter()` allocations in `KartArenaRoom.ts` broadcasts.
  - Added immediate edge-triggered input sending (`seq > lastSentSeq`, changed throttle/steer/drift/fire/recover, throttled at `>= 17 ms` so peak send rate stays `<= ~58.8 Hz` below the `75/s` server rate limit) alongside immediate discrete HUD event sync (`phase`, `weapon`, `ammo`, `hp`, `alive`, `damage`, `hit`, `killFeed`) while throttling continuous `syncHudFromSnapshot` updates to `~12.5 Hz` (`80 ms`) and folding telemetry updates in (`GameSessionController.ts`).
- **HUD Compositor & Rendering Lightening (`apps/client/src/components`, `apps/client/src/rendering`)**:
  - Removed persistent in-match CSS `backdrop-blur` compositing from HUD overlays (`GameHud.tsx`, `MinimapCanvas.tsx`) and mobile touch controls (`TouchControls.tsx`), retaining backdrop blur only on paused full-screen overlays (`scoreboard`, `results`).
  - Cached static map walls, arena borders, surfaces, and obstacles onto an offscreen canvas layer in `MinimapCanvas.tsx`, redrawing only boxes and racers per tick.
  - Reduced `GlowPass.ts` blur/bright render targets (`brightTarget`, `blurTargetH`, `blurTargetV`) to `THREE.UnsignedByteType`, skipped redundant `GlowPass` MSAA when effective pixel ratio `>= 1.2`, dropped `GlowPass` early under sustained load (`scale <= 0.75 && averageMs > budgetMs * 1.15`), tightened directional shadow frustum (`SHADOW_HALF_EXTENT = 24`), kept `2048` shadows on `'ultra'` while using `1024` on `'low'|'medium'|'high'` (`ArenaRenderer.ts`), skipped hidden local nameplate redraws/uploads (`KartMeshFactory.ts`), and deferred `sampleGroundHeight` queries when karts are inside the directional shadow frustum without active drift trail stamping (`KartGroundEffects.ts`).
- **Verified Checks (2026-12-12)**:
  - `npm run typecheck`: PASS across all 4 workspaces (`@tka/shared`, `@tka/simulation`, `@tka/client`, `@tka/server`).
  - `npm test`: PASS — `8/8` legacy physics tests (`node --test tests/physics.test.cjs`) + `76/76` Vitest tests across `17` files (`vitest run`).
  - `npm run build`: PASS (`vite v8.4.1`: `index-B6ARlRAO.js` `521.14 kB`, `index-C9uUqGGL.css` `56.55 kB`, `three-4wLPMp01.js` `589.29 kB`, `react-BHOEo2_1.js` `218.79 kB`).
  - `npm run test:lag`: PASS on re-run after an initial random-pickup run produced `0` projectile samples; passing run with 8 clients @ `80 ms` latency / `30 ms` jitter / `2%` loss measured `maxRemoteStep=0.771m`, `teleports(>1m)=0`, `corrections<0.5m=99.2% (2380/2399)`, `maxProjStep=1.209m jumps=0 (543 samples)`, `proxy dropped=87/4274`, and 20-player `encodeFrame` bandwidth `69,731 B/s (68.10 KB/s) @ 20.0 Hz` / `113,288 B/s (110.63 KB/s) @ 30.0 Hz`.
  - `npm run test:e2e`: PASS (all 5 Playwright scenarios: desktop menu/garage/offline drive, graphics presets/reset/FPS/reduced-motion, all 7 arenas offline drive, mobile portrait/landscape touch + safe areas, invite/2-player multiplayer/reload reconnect/rematch).
  - `npm run test:graphics -- perf-pass`: PASS (`21/21` tier/map combinations, `errors: []`, `0` leaks on 10x map switch and leave-match, context-loss recovery & crisp `844x390` resize; e.g. `high tropical_turbo_bay` dropped from `881 calls / 154,886 tris` to `864 calls / 147,768 tris`).

## Targeted Lightweight Graphics Upgrade (Phases 1–5)
- **Phase 1 (`9173b2e`) — Adaptive Resolution & Frame-Time Safety**:
  - Added `apps/client/src/rendering/AdaptiveResolution.ts` (1s rolling window, hysteresis step-down `0.05-0.10` to `0.6` floor after `2s` over `1.15x` budget, step-up after `5s` under `0.8x` budget, cooldown `>=2s`, warm-up/resize/map-load/hidden-tab spike suspension).
  - Wired into `ArenaRenderer.ts`, `App.tsx` (visibility suspend), and `GameSessionController.ts` (`frameTimeMs`, throttled `renderStats`). Added `adaptiveResolution` and `showRenderStats` settings (`packages/shared/src/config.ts`, `settingsMigration.ts`, `settingsHelpers.ts`, `gameStore.ts`, `SettingsModal.tsx`, `GameHud.tsx`). Removed per-frame `Vector3`/`Set` allocations in `updateChaseCamera`/`renderMatch`, and cleared `lastShowcaseKey` only on visual setting changes (`applySettings`).
- **Phase 2 (`66f46e0`) — Soft Sprite Particles**:
  - Rewrote `apps/client/src/rendering/ParticleSystem.ts` internals while keeping the public API unchanged (`emit`, `emitBurst`, `update`, `clear`, `dispose` + optional trailing `kind: 'spark' | 'smoke' | 'fire'`).
  - Uses one 64x64 procedural radial-gradient sprite texture across 2 camera-facing `InstancedBufferGeometry` layers (`AdditiveBlending` for `spark`/`fire`, `NormalBlending` for `smoke`; at most 2 draw calls total, 0 when empty), alpha/size curves, tier budgets (`200` Low, `450` Medium, `720` High) with oldest eviction, smaller Low sizes, and `reducedMotion` caps.
- **Phase 3 (`425acae`) — Lightweight Real Bloom (`GlowPass.ts`)**:
  - Added `apps/client/src/rendering/GlowPass.ts`: half-res `HalfFloatType` capture, thresholded bright pass, quarter-res separable 9-tap blur, and single composite pass with deferred final tone mapping + sRGB output (mathematically matching base output when glow strength is `0`). Per-map strength/threshold avoids washout on bright maps; hardware WebGL2 uses `samples: 2`, software renderers use `samples: 0`.
  - Runs only on High/Ultra when `bloom` (renamed UI label: **Glow**) is enabled; falls back to `boxRings` on Low/Medium, unsupported float render-target extensions, render exceptions (single `console.warn`), or sustained `overloadedAtFloor`.
- **Phase 4 (`1d6645c`) — Tight Shadows, Blob Fallback, Procedural Sky & Material Batching**:
  - Replaced `PCFSoftShadowMap` with `THREE.PCFShadowMap` (tiered `off` Low, `1024` Medium, `2048` High/Ultra), `56 m x 56 m` follow frustum with `computeTexelSnappedShadowTarget()` (including locked Z depth step) and `normalBias = 0.04` / `bias = -0.0002`.
  - Pooled instanced blob shadows in `KartGroundEffects.ts` cover all alive karts on Low (+1 draw call) and out-of-frustum karts when shadows are enabled.
  - Added procedural horizon-blended sky dome gradient (`clamp(vWorldPos.y / 220.0, 0.0, 1.0)`) matched to `scene.fog` (`map.skyHorizon`), floor texture mipmaps + anisotropy up to `4`, shared `MeshLambertMaterial` on matte Low/Medium meshes, merged clouds (`36 -> 1`), batched static arena geometry by `(material, castShadow, receiveShadow, hasUv)`, merged kart wheel spokes (`KartMeshFactory.ts`), and `sameLoadoutFields()` comparison instead of `JSON.stringify`.
- **Phase 5 (`1ab7c6b`) — Leak Checks, Context Loss & Robustness Fixes**:
  - Added `releaseMatchResources()` when returning to menu (`renderShowcase`), `clearPools()` + reusable `seenIds` `Set` in `WeaponVisuals.ts`, fixed independent `custom` preset toggles (`Glow`, shadows, environment detail), added `resize`/`orientationchange` DPR handling and `webglcontextlost`/`webglcontextrestored` recovery (`onContextRestored` callback in `App.tsx`), exposed `renderTargets` in `getDiagnostics()`, and added `renderer.state.reset()` before `renderer.dispose()` (eliminated all 42 baseline `texImage3D: FLIP_Y or PREMULTIPLY_ALPHA` warnings).
  - Bugs fixed across Phases 1–5: Three.js r187 `PCFSoftShadowMap` deprecation warning, 42 `texImage3D: FLIP_Y or PREMULTIPLY_ALPHA` teardown warnings, E2E static showcase race from `lastShowcaseKey` reset on `fpsLimit`, `custom` preset toggle overrides (`bloom`/shadows/`environmentDetail`), per-frame camera/kart-set/JSON allocations, and multi-pass `GlowPass` `renderer.info` draw/triangle accounting.
- **Post-Playtest Visual & Accessibility Fixes**:
  - Framed the Garage header in a dark translucent badge (`GarageScreen.tsx`) so `"COSMETIC GARAGE / CUSTOMIZE YOUR KART / Drag the 3D showcase..."` stays crisp over rotating neon showroom beams.
  - Inset ramp spans/widths (`MapMeshBuilder.ts`), offset bridge decks by `-8 mm`, seated border strips flush on deck tops, and inset rails so bridge/ramp/platform seams across all 7 arenas show zero z-fighting.
  - Resized/positioned the `galaxy_rocket`/`ocean_cruiser` nose cone (`KartMeshFactory.ts`) cleanly above the front bumper and clear of headlights.
  - Added `id`, `name`, and `<label>` associations on Garage, Menu, and Settings form controls (`GarageScreen.tsx`, `MainMenuScreen.tsx`, `SettingsModal.tsx`).

### Verified Checks (Phase 5 Final Run)
- `npm run build`: PASS (`vite v8.4.1`, `@tka/shared`, `@tka/simulation`, `@tka/client`, `@tka/server`).
- `npm run typecheck`: PASS across all 4 workspaces (`@tka/shared`, `@tka/simulation`, `@tka/client`, `@tka/server`).
- `npm test` (`node --test tests/physics.test.cjs && vitest run`): PASS — `8/8` legacy physics tests + `76/76` Vitest tests across `17` test files (`glow_pass.test.ts` 3, `phase4_ui.test.ts` 7, `imported_graphics.test.ts` 5, `simulation.test.ts` 7, `latency_and_maps.test.ts` 5, `phase3_bugs.test.ts` 9, `rounds.test.ts` 3, `phase2_weapons.test.ts` 3, `phase4_shadows_sky.test.ts` 3, `adaptive_resolution.test.ts` 6, `settings_migration.test.ts` 3, `phase5_robustness.test.ts` 2, `frame_clock.test.ts` 5, `expansion_maps.test.ts` 6, `phase1_netcode.test.ts` 4, `full_match_20.test.ts` 1, `room.test.ts` 4).
- `npm run test:e2e` (`tsx scripts/run-e2e.ts`): PASS (desktop menu/garage/offline drive/pause, preset switching + reset + FPS + reduced motion, all 7 arenas offline drive on High, mobile portrait/landscape touch + safe areas, private invite + 2-player multiplayer + reload reconnect + rematch).
- `npm run test:graphics -- phase5` (`tsx scripts/graphics-e2e.ts phase5`, Chromium SwiftShader software WebGL2, 1280x720 DPR 1, 20 stationary karts, 120 projectiles, 30 frames): PASS — 21/21 tier/map renders (`errors: []`), 10x map switch exact match (`afterWarmup === afterLoad10`: `450` geometries, `31` textures, `5` renderTargets, `28` programs), leave match exact cleanup (`menuBefore === menuAfter === afterMenu`: `70` geometries, `10` textures, `5` renderTargets, `23` programs), `WEBGL_lose_context` recovery (`supported: true`, `0` uncaught errors; synthetic context-loss test logs Three.js/ANGLE `delete`/`deleteVertexArray` warnings for pre-loss handles), and crisp `844x390` resize.

### Before / After Draw Calls & Triangles (SwiftShader Software WebGL2, 20 Karts, 120 Projectiles)
| Tier | Map | Baseline (Calls / Tris) | Phase 5 (Calls / Tris) | Delta |
|---|---|---|---|---|
| low | ember_island | 860 / 109,732 | 700 / 109,376 | -160 calls / -356 tris |
| low | alpine_rush | 873 / 109,174 | 702 / 109,110 | -171 calls / -64 tris |
| low | tropical_turbo_bay | 1,103 / 128,584 | 814 / 128,460 | -289 calls / -124 tris |
| low | neon_metro | 1,019 / 126,756 | 809 / 126,632 | -210 calls / -124 tris |
| low | canyon_chaos | 1,014 / 127,240 | 806 / 127,212 | -208 calls / -28 tris |
| low | cosmic_circuit | 1,007 / 126,344 | 804 / 126,220 | -203 calls / -124 tris |
| low | candy_kingdom | 1,016 / 127,924 | 809 / 127,800 | -207 calls / -124 tris |
| medium | ember_island | 1,123 / 211,052 | 762 / 133,868 | -361 calls / -77,184 tris |
| medium | alpine_rush | 1,144 / 210,298 | 762 / 134,714 | -382 calls / -75,584 tris |
| medium | tropical_turbo_bay | 1,454 / 231,400 | 875 / 153,062 | -579 calls / -78,338 tris |
| medium | neon_metro | 1,278 / 227,684 | 864 / 149,590 | -414 calls / -78,094 tris |
| medium | canyon_chaos | 1,269 / 228,636 | 858 / 150,762 | -411 calls / -77,874 tris |
| medium | cosmic_circuit | 1,257 / 226,848 | 856 / 148,914 | -401 calls / -77,934 tris |
| medium | candy_kingdom | 1,276 / 230,528 | 867 / 154,446 | -409 calls / -76,082 tris |
| high | ember_island | 1,124 / 213,592 | 767 / 135,692 | -357 calls / -77,900 tris |
| high | alpine_rush | 1,145 / 212,694 | 767 / 136,538 | -378 calls / -76,156 tris |
| high | tropical_turbo_bay | 1,455 / 233,832 | 881 / 154,886 | -574 calls / -78,946 tris |
| high | neon_metro | 1,279 / 230,260 | 871 / 151,414 | -408 calls / -78,846 tris |
| high | canyon_chaos | 1,270 / 231,176 | 863 / 152,586 | -407 calls / -78,590 tris |
| high | cosmic_circuit | 1,258 / 229,532 | 861 / 150,738 | -397 calls / -78,794 tris |
| high | candy_kingdom | 1,277 / 233,068 | 871 / 155,006 | -406 calls / -78,062 tris |

### Bundle Size Change (`baseline/report.json` -> `phase5/report.json`)
- `index.css`: `56,496 B` (`10,336 B` gzip) -> `56,659 B` (`10,382 B` gzip) (`+163 B` / `+46 B` gzip)
- `index.js`: `494,188 B` (`142,977 B` gzip) -> `518,942 B` (`150,036 B` gzip) (`+24,754 B` / `+7,059 B` gzip)
- `react.js`: `218,795 B` (`67,692 B` gzip) -> `218,795 B` (`67,692 B` gzip) (`0 B`)
- `rolldown-runtime.js`: `590 B` (`356 B` gzip) -> `590 B` (`356 B` gzip) (`0 B`)
- `three.js`: `587,052 B` (`146,082 B` gzip) -> `589,288 B` (`146,350 B` gzip) (`+2,236 B` / `+268 B` gzip)
- Total client assets delta: `+27,153 B` (`+7,373 B` gzip).

### Previous Milestone Note
Previously (`6d1bc44`): graphics replacement and follow-up menu/HUD/settings improvements completed inside `Turbo-Karts-Arena-v0.1.0/Turbo-Karts-Arena/`.

## Stage 2 — Improvements Applied to the Imported Graphics (2026-12-09)
- Restored selectable 30/60/120/unlimited FPS limits, accessible selected presets, preset descriptions, live menu FPS and active quality feedback, and Reset to Recommended without resetting controls, audio, frame cap or reduced-motion preferences. FrameClock's refresh-rate cadence and tab-resume behavior remain intact.
- Low and reduced-motion menu showcases redraw only when settings, loadout/name, rotation, menu/garage mode or viewport changes. Automatic Low/Medium now use the same pixel budgets as their explicit presets. The imported models, materials, maps, lighting and weapon visuals remain in place.
- Reduced Motion stops showcase wheels, pickup bob/spin, boost-pad texture scrolling, water movement and speed-dependent FOV changes; CSS animation/transitions also honor the in-game option and OS preference. Lowering water quality resets water to its base elevation.
- Particle rendering submits only live instances instead of the entire 720-slot pool; menu transitions clear particles, rings and scorch effects. Added mobile side/top safe-area spacing and tabular HUD numbers.
- **Final verification**: `npm run typecheck` passed; `npm test` passed **8 legacy + 61 Vitest tests across 13 files**; screenshot-enabled `npm run test:e2e` passed with the production build, graphics preset/reset/FPS/reduced-motion/static-showcase/resize checks, zero-request offline driving across all seven arenas, mobile portrait/landscape touch and simulated notch insets, and online invite/reload/results/rematch/history. No captured browser console/page errors. `git diff --check` passed.
- Reviewed final settings, mobile gameplay and Ember Island screenshots in `test-results/visual/polish/`; Stage 1 captures remain in `test-results/visual/import/`. Tests use Chromium software SwiftShader, not physical-device GPU measurements. Browser runs required approved execution outside the Windows sandbox after the test runner's user-information lookup failed inside it. Both instruction files remain identical and unchanged; both progress files are synchronized.

## Continuation Checkpoint — Current Working Tree (2026-12-09)
- **User direction resolved**: finish the graphics replacement first, then apply improvements to the imported version. Stage 1 completed: retained the imported renderer/art across seven arenas and restored validated saved-settings migration, preserving valid controls/preferences and discarding obsolete graphics fields. `npm test`: **8 legacy + 57 Vitest tests (12 files)**. Production build and screenshot-enabled E2E passed, including garage, all seven arenas offline, mobile touch and online reconnect/rematch. Reviewed import menu, desktop gameplay and mobile screenshots in `test-results/visual/import/`. Stage 2 menu/HUD/settings improvements follow this verified baseline.
- Recovered existing uncommitted rendering/settings replacements and deletions of `QualityProfile.ts`, `MaterialPalette.ts`, `PostProcessor.ts`, and their graphics-phase tests. The workspace also contains `before-turbokarts-import-20261209.zip`; the browser driver describes imported art and exercises all seven arenas. The exact prior import request was not available in this continuation.
- Preserved all existing source changes. The user subsequently requested both stages in sequence (see above). Do not treat the earlier Phase 6 features or its 72-test count as descriptions of the imported tree.
- **Verification performed in this continuation**: `npm run typecheck` passed across all four workspaces; `npm test` passed **8 legacy + 54 Vitest tests across 11 files**; `npm run test:e2e` passed including the production build, offline driving on all seven arenas with zero practice network requests, settings pause, mobile portrait/landscape touch, and two-client online invite/reload/results/rematch/history flows. No browser console/page errors were reported. `git diff --check` passed with line-ending warnings only.
- No new screenshot capture or physical-device performance measurement was performed. Browser checks use software SwiftShader. Both `AGENTS.md` copies remain unchanged and identical; both progress files are synchronized.

## Graphics Phase 6 — Interrupted Work Completed (2026-12-09)
- Resumed the uncommitted menu/HUD/settings pass following graphics commits `581d2d4`, `167ee06`, `fd1d68f`, `61a5531`, and `d941059` (quality profiles, materials, postprocessing, geometry, and particle effects).
- Completed quality preset cards with descriptions, selected-state accessibility, live tier/FPS feedback, and Reset to Recommended. Menu FPS now refreshes rather than retaining the last match value; it uses actual elapsed frame time, independent of the 50 ms gameplay/animation delta cap.
- Added `FrameClock` to preserve cadence remainder at 30/60/120 FPS limits on high-refresh displays. Hidden tabs cancel the rendering loop and reset timing on resume. Added regression checks for 144 Hz cadence, elapsed time, and tab-resume timing.
- Retained the static Low-tier menu showcase, refreshed on settings, loadout, rotation, and viewport changes; garage rotation remains available. Added CSS fallback backdrop and panel transitions, limited repeating CSS animation under reduced-motion preferences, and stopped showcase wheel animation with Reduced Motion enabled.
- Added safe-area side padding to touch controls/HUD, preserved top notch padding on larger screens, and stabilized numeric HUD widths with tabular digits.
- **Verification in this continuation**: `npm run typecheck` passed; `npm test` passed **8 legacy + 72 Vitest tests across 16 files**; `npm run test:e2e` passed including the production build, graphics preset/reset/live-menu-FPS/reduced-motion checks, offline practice, both expansion arenas, mobile portrait/landscape touch, and two-client online invite/reload/rematch flows. `git diff --check` passed.
- Reviewed `test-results/visual/e2e_settings.png` and `e2e_mobile_play.png`. Browser tests use Chromium software SwiftShader; these results do not establish physical-device frame rates. Both `AGENTS.md` copies remain unchanged and identical; both progress files are synchronized.

## Phase 4 — Settings & UI Fixes (2026-12-09)
- Preserved alternate key bindings (`ARROW_ALTERNATE_MAP` / `bindAction`) in `apps/client/src/components/SettingsModal.tsx` and `apps/client/src/utils/settingsHelpers.ts` (`tryRebindKey`) when rebinding an action's primary key or `resetControlRow`; blocked `Escape` and duplicate key assignments with inline validation error feedback (`rebind-error`).
- Upgraded `"auto"` graphics detection (`pickAutoPresetFromSignals`, `measureFrameSampleMs`, `detectAutoGraphicsTier`) to inspect `navigator.deviceMemory`, coarse pointer detection, and a live `requestAnimationFrame` frame-time sample before applying low/medium/high settings (wired in `SettingsModal.tsx` and startup `App.tsx`).
- Automatically switches `graphicsPreset` to `'custom'` when any individual graphics option (`shadows`, `bloom`, `antialiasing`, `particles`, `waterQuality`, `environmentDetail`, `renderScale`) is manually changed in `SettingsModal.tsx`.
- Fixed `FILL GRID TO 6` in `apps/client/src/screens/LobbyScreen.tsx` (`computeFillGridBotCount`): when 6 or more human players are already in the room, bots are never reduced/removed and the action stays disabled instead of forcing fewer bots.
- Replaced hard-coded `10:00` and `/20` labels in `LobbyScreen.tsx` with values derived dynamically from `GAME_CONFIG.matchDurationSec` (`formatMatchDurationLabel`) and `GAME_CONFIG.maxPlayers`.
- Fixed daily challenge date rotation in `packages/shared/src/progression.ts` (`getLocalDateKey`) and `apps/client/src/stores/gameStore.ts` to use the local calendar date (`YYYY-MM-DD`) rather than UTC ISO strings.
- Replaced `CORS_ORIGIN=*` with a commented deployment placeholder (`CORS_ORIGIN=https://your-frontend.example.com`) in `.env.example`.
- **Verification (Phase 4)**:
  - `npm run typecheck`: passed across `@tka/shared`, `@tka/simulation`, `@tka/client`, and `@tka/server`.
  - `npm test`: passed (**8/8 legacy tests + 49/49 Vitest tests across 10 files**, including `7/7` in `tests/unit/phase4_ui.test.ts`).
  - `npm run test:e2e`: passed cleanly (`npm run build` + Playwright Chromium E2E flows).

## Phase 3 — Confirmed Gameplay Bug Fixes (2026-12-09)
- Moved bot waypoints 17–20 (`packages/shared/src/maps.ts`) from `(±28, 0, ±28)` out to `(±36, 0, ±36)` across all five original arenas, clearing every corner obstacle cleanly while preserving full pairwise reachability.
- Fixed overkill stats in `combat.ts`: `damageDealt` and `damageTaken` now record actual `shieldAbsorbed + hpRemoved` rather than raw hit damage.
- Fixed self-elimination attribution: own-mine kills (`directAttackerId === victim.id`) now credit the owner cleanly with `weaponId: 'pop_mine'` (displayed as self-eliminated in HUD) without incrementing `kills`, `streak`, or `bestStreak`.
- Reset `driftBoostTimer`, `padTimer`, `onPad`, `boosting`, `turboRushTimer`, `spinShieldTimer`, `ghostTimer`, `frostTimer`, `hitTimer`, `weaponCooldown`, `spinHitCooldowns`, and `spinHitRecordedTargets` on both elimination and respawn (`combat.ts`).
- Fixed floating airborne mines: `pop_mine` now falls under `PHYSICS_CONFIG.gravity` to `groundHeight + 0.2` before counting down `armTimerSec` and arming.
- Fixed projectile cap wasting ammo: `fireWeapon` checks `maxProjectilesPerRoom` (`120`) BEFORE consuming ammo, cooldown, or `shotsFired` and returns `false` cleanly when full.
- Enforced `GAME_CONFIG.maxMinesPerRoom` (`36`) oldest-first in `fireWeapon`.
- Fixed spinning shield accuracy exceeding 100% on repeat collisions: `fireWeapon` counts 1 `shotsFired` per activation and clears `spinHitRecordedTargets`, so `applyDamage` increments `shotsHit` at most once per distinct target per activation.
- Fixed late joiners and leavers during `results`/`celebration`/`finished` (`arenaWorld.ts`): `finishOrder` stays synchronized with `ctx.karts` on `addHumanPlayer` / `removePlayer` so `activePlayerCount` matches the snapshot kart list.
- **Verification (Phase 3)**:
  - Verified all 9 tests in `tests/unit/phase3_bugs.test.ts` failed (`9/9 failed`) before the fixes and passed (`9/9 passed`) afterward.
  - `npm run typecheck`: passed across all 4 workspaces.
  - `npm test`: passed (**8/8 legacy tests + 42/42 Vitest tests across 9 files**).
  - `npm run test:e2e`: passed cleanly.

## Phase 2 — Distinct Weapon Visuals, Effects, Audio & HUD (2026-12-09)
- Added `apps/client/src/rendering/WeaponVisuals.ts` with `createWeaponVisual(weaponId)` returning a `THREE.Group` with `.update(dt, state)` and `.dispose()` for all 14 weapons, cached shared/merged geometries & materials (`mergeGeometries`), zero per-frame allocations, pooled projectile groups, and `InstancedMesh` batches (`128` capacity) for `pulse_blaster` bolts/cores/tracers and `scatter_burst` pellets/tracers.
- Distinct weapon looks & behaviors wired through `ArenaRenderer.ts` and `KartMeshFactory.ts` (respecting `particles`, `bloom`, and `reducedMotion` settings; particle pool raised to `720` slots):
  - `pulse_blaster` (velocity-aligned cyan core bolt + tracer streak + tiny spark hit), `turbo_rocket` (red/white finned missile with animated nozzle flame, grey smoke ribbon, shockwave ring + ground scorch & debris), `seeker_orb` (purple homing missile with sensor dome, canards, spiral smoke trail, and HUD `LOCK-ON WARNING`), `scatter_burst` (5-pellet yellow spread fading with distance + tiny sparks), `bubble_bomb` (translucent bubble enclosing dark fuse bomb with bounce arc wobble & soapy droplet burst), `pop_mine` (spiked disc settling on ground with proximity-accelerated blinking center light & clear pop), `frost_pulse` (faceted crystal ice spike + mist trail + crystalline ice shell on kart + frost HUD vignette), `shock_ring` (expanding electric arc ring + ground scorch), `spinning_shield` (3 saw-blades accelerating as timer expires), `meteor_orb` (rough magma rock + fire tail + projected ground target ring & shadow + heavy shake), `protective_bubble` (green dome pulsing on hit and popping on depletion), `turbo_rush` (flame jets, radial HUD speed lines & camera FOV kick), plus `repair_kit` & `ghost_drive` silhouettes.
- Added optional `weaponId` metadata on `ExplosionEvent` (`packages/shared/src/protocol.ts`, `packages/simulation/src/combat.ts`) for weapon-specific impacts and WebAudio synthesis (`SoundEngine.ts`: unique fire, proximity travel, brittle frost/hit, and weapon explosions using `weaponVolume` & `sfxVolume`).
- Added procedural SVG `<WeaponIcon>` (`apps/client/src/components/WeaponIcon.tsx`) to `GameHud.tsx` and touch `FIRE` button (`TouchControls.tsx`).
- **Weapon Balance Suggestions (Unchanged in Phase 2)**:
  - `meteor_orb` (`80` dmg, `7.2m` splash radius, `22` knockback) covers a wide horizontal corridor; reducing splash radius slightly (~`5.8–6.0m`) or adding a brief launch windup could make dodging via its ground warning reticle more rewarding.
  - `scatter_burst` (`5 × 11 = 55` total pellet dmg vs `pulse_blaster` `20 × 6 = 120` max theoretical dmg) may favor long `pulse_blaster` trades unless `pulse_blaster` ammo or `scatter_burst` pellet damage is tuned later.
- **Verification (Phase 2)**:
  - `npm run typecheck`: passed across all 4 workspaces.
  - `npm test`: passed (**8/8 legacy tests + 33/33 Vitest tests across 8 files**, adding 3 suites in `tests/unit/phase2_weapons.test.ts`).
  - `npm run build` & `npm run test:e2e`: passed cleanly.
  - `npm run test:perf` (20 karts + 120 active mixed projectiles in headless Chromium **software SwiftShader WebGL only**, `GL="WebKit WebGL"`):
    - Desktop `1280x720` High preset: `cpuRenderAvg = 26.59 ms` (includes initial shader compile frame; steady `p95 = 11.1 ms` / ~90 CPU-FPS), SwiftShader `wallRafAvg = 194 ms` (`5.2 wall-fps`).
    - Mobile `390x844` Low preset: `cpuRenderAvg = 10.72 ms` (`p95 = 7.6 ms`), SwiftShader `wallRafAvg = 77.91 ms` (`12.8 wall-fps`).
    - Note: physical hardware GPU / mid-range phone frame rates could not be measured in software SwiftShader and remain unverified.

## Phase 1 — Multiplayer Netcode & Lag Harness (2026-12-09)
- Added `serverTimeMs` to `MatchSnapshot`, `MatchFrame` (`encodeFrame`/`decodeFrame`), and `ArenaSimulation.getSnapshot()` (`Date.now()` stamped by `KartArenaRoom`).
- Replaced packet-arrival interpolation with `NetSmoother` (`apps/client/src/networking/NetSmoother.ts`): RTT-smoothed clock offset, inter-arrival jitter estimation, adaptive buffer (`55–260 ms`), monotonic non-backward `renderServerTimeMs`, linear velocity extrapolation capped at `100 ms`, projectile & mystery-box smoothing, immediate local cosmetic projectiles reconciled by server projectile ID without duplicates/rewind pops, and `~100 ms` decaying local prediction error offset (`>2 m` or respawn hard snap).
- Made server broadcast rate configurable (`timing.stateSyncHz` / `STATE_SYNC_HZ`; default set to `30 Hz` every 2nd tick using compact `encodeFrame`).
- Added `250 ms` server stale-input expiry (`GAME_CONFIG.staleInputTimeoutSec`) and per-player FIFO input queue (`enqueueInputs`) paired with redundant last-4 input history in `ClientInputSchema` payloads.
- Added toggleable **Network Debug Overlay** (`networkDebugOverlay: false` by default in Settings) displaying ping, jitter, snapshot interval, interpolation buffer, extrapolation count, and reconciliation correction metrics.
- **Verification (Phase 1)**:
  - `npm run typecheck`: passed across `@tka/shared`, `@tka/simulation`, `@tka/client`, and `@tka/server`.
  - `npm test`: passed (**8/8 legacy tests + 30/30 Vitest tests across 7 files**, adding 4 tests in `tests/unit/phase1_netcode.test.ts`).
  - `npm run test:lag`: passed with 8 clients through a WebSocket proxy (`80 ms` downlink / `40 ms` uplink latency, `30 ms` / `15 ms` jitter, `2%` loss — `86/4261` packets dropped): `maxRemoteStep=0.513m`, `teleports(>1m)=0`, `corrections<0.5m=99.2% (2380/2400)`, `maxProjStep=0.849m` with `0` jumps across `2116` projectile frame samples.
  - 20-player compact `encodeFrame` bandwidth (`npm run test:lag`): **86,788 B/s (`84.75 KB/s`) per client @ 20 Hz** (`19.9 Hz` measured) vs **118,415 B/s (`115.64 KB/s`) per client @ 30 Hz** (`29.7 Hz` measured).
  - `npm run test:e2e`: passed (`npm run build` + Playwright Chromium desktop, mobile portrait/landscape touch, and 2-player online Colyseus flow).

## Cartoon Graphics and Arena Expansion
- User selected bright cartoon kart combat and volcano-island/snowy-mountain themes. Reviewed official Smash Karts pages and Tall Team screenshot references; all shipped geometry, textures, previews and map layouts are original and generated locally.
- Added **Ember Island** (twin raised decks, connecting bridge and underpass) and **Alpine Rush** (long summit bridge, valley routes and two terraces), bringing the catalog to **7 arenas**. Both have 32 pickups, 32 clear spawns, connected bot navigation and three boost pads, and are registered for practice and online matchmaking.
- Rounded body panels/bumpers, brighter lighting and paint, larger heads/readable visors, improved wheel spokes, softer protection bubbles, and cosmetic steering lean/braking pitch. Added 20 pooled contact shadows and 240 pooled temporary ground tire marks, with blue/orange sparks tied to actual drift thresholds. Low particle mode disables tire marks; reduced-motion mode disables the added body lean/pitch.
- Added volcano, mountain and snow-pine scenery and map cards with actual route previews. Fixed full-deck trim hiding road colors, matched rock visuals to collision extents, and preserved configured water elevation during animation.
- Simulation handling and match rules are preserved. Lava is decorative outside the boundary, and packed snow does not introduce an ice traction mechanic.

## Production Pass — Current Working Tree
- Server-owned timing replaces client join-option overrides. Validated host edits are limited to the lobby, with host rematches permitted from results. Handled messages share rate limiting; disconnected racers release held input, and full public rooms leave quick-match listings.
- Session reload restores the same seat and acknowledged input sequence. Room/round IDs deduplicate local match rewards. Practice pauses in settings and keeps results visible until the player chooses another action.
- Compact movement frames reuse roster/static fields at 20 Hz; full snapshots cover roster and phase changes. Idle lobbies and directory metadata update on changes. Rendering adds a procedural kart showroom and reuses/batches arena geometry, with revised menu, HUD and touch layouts.
- Build commands compile shared packages before their consumers, Vite reads root environment settings, and Docker builds before pruning development dependencies. Deployment, architecture and design documentation now describe the actual behavior and split Cloudflare Pages/Render configuration.
- Continuation fix: embedded the favicon in the client page after reproducing a delayed `/favicon.ico` request during disconnected practice. E2E now rejects any network request during that practice flow and captures console/page errors from every test context. Added a live-server regression covering lobby edits, rejected mid-match map/bot/reset commands, and ignored client-sent position/health/ammo fields.

## Latest Verification — 2026-12-07
- `npm test`: passed, **8/8 legacy tests + 26/26 Vitest tests across 6 files**. New checks cover graph connectivity, clear spawns, pickup surface heights, actual driving up every new ramp, underpasses, and deterministic 20-racer/30-second bot runs with pickups. Existing physics, combat, latency, authority, frame parity and full simulated 600-second benchmark checks still pass.
- Expanded `npm run test:e2e`: passed the final run, including the full production build. Verified the seven-map catalog, both new maps offline, zero offline requests, settings pause, Alpine Rush mobile portrait/landscape controls, and Ember Island online with guest reload, results, rematch and career history. No captured console/page errors.
- `npm run typecheck`: passed across all four workspaces during implementation; the final E2E build also compiles all workspaces and checks frontend types. `git diff --check`: passed (Git prints line-ending normalization warnings).
- Captures are in `test-results/visual/`: `e2e_menu.png`, `e2e_garage.png`, `e2e_desktop_play.png`, `e2e_map_catalog.png`, `e2e_ember_island.png`, `e2e_alpine_rush.png`, and `e2e_mobile_play.png`. Visually reviewed menu, catalog, both new arenas and Alpine Rush mobile. Software SwiftShader captures establish functional/visual behavior, not physical-device performance.
- **Earlier-session soak evidence**: the interrupted production session reported a full 20-client match completing in **601.0 wall-clock seconds**, rejecting the 21st racer, receiving **240,670 updates**, with **0 recorded errors**. This was recovered from that session's progress message; the full soak was not rerun on 2026-12-07 and does not establish a full-duration soak on the new arenas.

## Completed Features
- **Phase 1 — Foundation & Monorepo**: Created npm workspace layout (`packages/shared`, `packages/simulation`, `apps/client`, `apps/server`, `tests/`, `scripts/`, `docs/`) with strict TypeScript, Vite 8, React 19, Tailwind CSS v4, Colyseus 0.18.x, Zod, Vitest, and Playwright. Preserved v0.1.0 standalone prototype (`index.html`, `src/*`, `tests/physics.test.cjs`).
- **Phase 2 — 3D Driving, Camera & Tropical Turbo Bay**: Implemented deterministic fixed-step 60 Hz 3D vehicle physics (`packages/simulation/src/kart.ts`, `surface.ts`) with progressive throttle/brake/reverse, speed-sensitive steering, 2-stage drift boost, boost pads, ramps, bridges with underpasses & guard rails, airborne pitch/roll limits, kart-to-kart collisions, manual/auto recovery, and smooth third-person chase/far/hood cameras with obstacle lift and impact shake.
- **Phase 3 — Combat, Mystery Boxes & AI Opponents**: Built 32 Mystery Weapon Boxes (7s respawn, single-pickup lock, occupied-slot prevention, HUD roulette), all 10 combat weapons + 4 utility gadgets (Pulse Blaster, Turbo Rocket, Seeker Orb, Scatter Burst, Bubble Bomb, Pop Mine, Frost Pulse, Shock Ring, Spinning Energy Shield, Meteor Orb, Protective Bubble, Turbo Rush, Repair Kit, Ghost Drive), 100 HP + shield + 2s spawn protection + 3s safe respawn, assists, kill feed, 600s match state machine, and Easy/Normal/Hard waypoint AI bots (`1–19` opponents).
- **Phase 4 & 5 — Authoritative 20-Player Multiplayer**: Implemented Colyseus `KartArenaRoom` (60 Hz fixed tick, 20 Hz snapshots, client prediction/reconciliation, 100 ms remote interpolation, Quick Match public rooms, 6-char private room codes + `?join=CODE` invite links, host controls, 20-racer cap + 21st rejection, separate 10-spectator cap, 30s reconnection window, Zod schema validation, XSS name sanitization, rate limiting).
- **Phase 6 & 7 — Visuals, Audio, All-Device Controls, Maps, Garage & Progression**: Added Three.js stylized karts (8 chassis × 6 original cartoon drivers), 5 complete arenas (`Tropical Turbo Bay`, `Neon Metro`, `Canyon Chaos`, `Cosmic Circuit`, `Candy Kingdom`), Web Audio 3D positional synthesizer, pooled particle system, minimap, settings (graphics/display/effects/remappable controls/audio + Restore Defaults), multi-touch virtual joystick & pedals for mobile/tablet, Gamepad API, and local XP/Level/Coins/Daily Challenge/7 Achievements.
- **Phase 8 — Deployment & Tests**: Added `docs/DEPLOYMENT.md`, `apps/server/Dockerfile`, `.env.example`, `scripts/load-test-20.ts`, and `scripts/run-e2e.ts`.

## Baseline Verification & Measurements (Historical)
- **Typecheck & Build (`npm run typecheck && npm run build`)**: Passed cleanly across all 4 workspaces (`dist/` outputs `three`, `react`, and app chunks cleanly).
- **Legacy Physics Regression (`node --test tests/physics.test.cjs`)**: 8/8 tests passed.
- **Vitest Suites (`npm test`)**: 4 test files, 16/16 tests passed:
  - `tests/unit/simulation.test.ts`: 7/7 passed (physics, ramp elevation, box pickup/respawn, damage/kills/respawn, all 14 weapons, 20-player cap & tiebreakers, state machine).
  - `tests/integration/latency_and_maps.test.ts`: 5/5 passed (all 5 maps verified + 50/100/150/200ms latency prediction reconciliation).
  - `tests/multiplayer/room.test.ts`: 3/3 passed (private 6-char code flow, non-host rejection, movement sync, 20 real clients + 21st client 409 rejection, room isolation, reconnection).
  - `tests/performance/full_match_20.test.ts`: 1/1 passed (full 600-second / 36,000-tick 20-kart match simulated in 4.14s = ~0.115ms per tick).
- **Playwright Browser E2E (`npm run test:e2e`)**: Passed on Desktop 1280×720 WebGL, Mobile 390×844 Touch Portrait, 3D Garage, Settings, and 2-browser live Colyseus multiplayer with zero console/page errors. Visually inspected screenshots for all screens.
- **20-Client WebSocket Load Test (`npx tsx scripts/load-test-20.ts --duration=20`)**: Passed in 21.1s (`matchCompleted=true`, 21st client rejected, `8672` snapshots, `avgTickMs=0.136`, `maxTickMs=0.933`, `RSS=183.6MB`, `errors=0`).

## Pending / Partially Verified Items
- **Real-device GPUs, physical phone frame rate, DPR moves & long sessions**: Desktop hardware GPUs (NVIDIA/AMD/Intel/Apple), physical mid-range phone `>= 30 fps` / desktop `60 fps` frame pacing, OS window drag across monitors with different `devicePixelRatio` values, and long multi-hour soak sessions could not be verified on physical hardware; automated graphics and Playwright tests ran under headless Chromium SwiftShader software WebGL.
- **Real-device touch & physical frame rates**: Physical Android/iOS touch controls, portrait/landscape phone ergonomics, mid-range phone `>= 30 fps`, and desktop hardware GPU `60 fps` could not be measured on real devices; Chromium Playwright tests (`npm run test:e2e`, `npm run test:perf`) ran under headless software SwiftShader (`GL="WebKit WebGL"`).
- **Real-world WAN network conditions**: Multiplayer smoothness was verified locally through the WebSocket lag/jitter/loss test proxy (`80 ms` downlink, `30 ms` jitter, `2%` packet loss) and local 2-browser E2E, not across live public internet paths, mobile cellular networks, or geographically distributed players.
- **Live deployment & post-update full soak**: Docker build/run, clean-install validation in an empty checkout, live multi-instance deployment after `v0.2.0` changes, and a fresh full `600s` 20-client WebSocket soak on the `30 Hz` build were not run locally (Docker is unavailable here). The `tests/performance/full_match_20.test.ts` Vitest deterministic 600s simulation and `tests/multiplayer/room.test.ts` 20-client server test still pass.
- The full local soak was reported by the earlier production session as recorded above. Repeat it on the intended deployment hardware before launch. Load-driver `maxTickMs` is the maximum sampled smoothed average from pings, not the maximum individual simulation tick, and its RSS includes server and test clients together.
- No reference gameplay video was attached. The original baseline followed `Turbo-Karts-Arena-Master-Prompt.md`; this graphics pass also used official Smash Karts web pages and screenshot references, without a hands-on live-game comparison.
- Optional PostgreSQL persistent accounts and Redis multi-node scaling remain future Phase 7+ backend extensions when deploying multi-instance cloud servers.
- `tests/browser_smoke.py` requires Python `playwright` (not installed in global Python); E2E coverage uses Node Playwright (`npm run test:e2e`).

## Architecture Decisions & Dependencies
- **Shared Deterministic 3D Physics (`@tka/simulation`)**: Chose a pure TypeScript fixed-step 60 Hz 3D arcade simulation over WASM Rapier so client prediction and authoritative server step identically with ~0.13 ms tick cost across 20 players and zero WASM startup issues on mobile Safari.
- **Dependencies Added**: `three`, `@types/three`, `react`, `react-dom`, `@types/react`, `@types/react-dom`, `zustand`, `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `tailwindcss`, `colyseus`, `@colyseus/ws-transport`, `@colyseus/schema`, `@colyseus/sdk`, `express`, `cors`, `zod`, `vitest`, `playwright`, `@playwright/test`, `tsx`, `concurrently`, `typescript`.

## Startup Commands & Local URLs
```bash
cd Turbo-Karts-Arena-v0.1.0/Turbo-Karts-Arena
npm install
npm run dev        # Client: http://localhost:5173 | Server: http://localhost:2567
npm run build && npm run start   # Single-port production server: http://localhost:2567
```

## Next Development Tasks
1. Human playtesting of the new routes, visual clarity and combat balance; measure physical Android/iOS/laptop frame pacing and touch ergonomics over LAN (`http://<LAN_IP>:2567`).
2. After the user is satisfied with game quality: validate a fresh install, Docker build and full-duration soak on intended hardware, then verify hosting. No deployment is requested yet.
3. Add optional PostgreSQL account persistence and Redis presence/room routing only if scaling horizontally across multiple game server nodes.
