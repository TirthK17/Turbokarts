# Production pass

## Cartoon graphics and arena expansion — 2026-12-07

User direction: defer deployment, use bright cartoon kart combat as the visual reference, and add volcano-island and snowy-mountain arenas. The reference reviewed was [Tall Team's official Smash Karts screenshot gallery](https://tall.team/smash-karts-download-app). No reference assets are shipped with the game.

- Added Ember Island's twin decks/crossing and Alpine Rush's summit bridge/valley/terraces to the shared map registry and online schemas, with 32 pickups and 32 spawns each.
- Added rounded bodywork, brighter paint/lighting, visor eyes, soft shields, contact shadows, pooled skid trails and drift-stage spark colors. Fixed deck trim obscuring road colors and aligned rendered rock extents with collision bounds.
- Added original volcano, mountain and snow-pine scenery and actual route previews for the seven-map catalog.
- Added graph connectivity, spawn/pickup placement, physical ramp ascent, underpass, and deterministic 20-racer tests. Expanded browser coverage to both maps offline, Alpine Rush touch controls and Ember Island online with reload/rematch.
- Preserve current simulation handling and match rules. Lava is scenery outside the boundary; snow does not add an untested traction mechanic. Hardware performance and human playtesting still determine the next tuning pass.

## Earlier production work

The baseline is commit `51e49bf`. The repository contains a standalone 120 Hz prototype, a React and Three.js client, an Express and Colyseus server, two shared TypeScript packages, and test and load drivers. The baseline build, eight prototype tests, sixteen Vitest cases and browser smoke suite passed.

| Priority | Finding from source review | Implementation and acceptance check |
| --- | --- | --- |
| P0 | Room creation reads test clock values from join options. Map and bot edits can reset live matches. | Move clock configuration into the server factory. Enforce lobby-only edits, validate options, cap message traffic and test live rooms. |
| P0 | Docker installs production dependencies before compiling. Development and test entry points rely on existing shared package output. | Repair build order, exercise clean-install entry points and run the compiled server. |
| P1 | Practice results expire into a waiting room. Early rematch and return-to-lobby controls do not match the authoritative phase. | Keep practice results until the player exits, preserve score through celebration, and verify rematch paths. |
| P1 | The client saves a reconnect token without restoring the session after a reload. Full rooms continue to match quick-play reservations. | Restore the same seat and input sequence, neutralize dropped input and verify admission and room disposal. |
| P1 | Lobby snapshots repeatedly send identical data and rewrite directory metadata. Arena changes allocate disposable box meshes. | Publish idle changes on demand, reduce repeated payloads, batch rendering work and check the 20-client wall-clock match. |
| P2 | Menu hierarchy duplicates play actions. Settings, results and room dialogs compete for space on short screens. | Use the selected kart as the menu focal point, improve match feedback, and test keyboard, touch and narrow layouts. |
| P2 | Current hosting notes lack provider-specific settings and release evidence. | Document split hosting on Cloudflare Pages and Render, update design and architecture, and record measured and unverified items separately. |

Existing gameplay to retain includes five procedural arenas, the 60 Hz driving and combat simulation, fourteen arcade items, kart and driver customization, positional synthesis and 1–19 local bots. All new art can be produced with the existing mesh, material and canvas systems without adding asset downloads.

## Continuation status — 2026-12-07

Implementation is present for the priorities above. The remaining offline browser error was a deferred favicon request; an embedded SVG fixes it, and E2E asserts zero practice requests after disconnecting. Added live-server coverage for lobby configuration, rejected active-round edits and ignored client-owned gameplay values.

Local verification passes: all four workspace typechecks, the production build, 8 legacy tests, 20 Vitest cases, and desktop/mobile/two-client E2E with reload and rematch. Four browser captures were visually checked. The previous session reported the full 601.0-second, 20-client soak with zero recorded errors; this continuation did not rerun it.

Architecture, game design and provider-specific deployment instructions are updated. Both copies of `PROGRESS.md` are synchronized; `AGENTS.md` remains unchanged and synchronized. Fresh-install, Docker, physical-device and live-hosting acceptance checks remain unverified; see `PROGRESS.md` for the release checklist and measurement limits.
