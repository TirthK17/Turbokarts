# Turbo Karts Arena — Game Design Document

## 1. Core Identity & Loop
**Turbo Karts Arena** is a fast-paced, colorful 3D multiplayer arcade kart battle game. Up to **20 players** compete in **10-minute (600s) free-for-all deathmatches** across stylized multi-level arenas. Drivers grab floating Mystery Weapon Boxes, unleash cartoon combat gadgets, dodge rockets and mines, and rack up eliminations before the clock hits zero.

## 2. Match Rules & State Machine
- **Max Active Players**: 20 per room (21st active player rejected cleanly).
- **Public Start Threshold**: 2 players (private host may start anytime with >= 1 player or bots).
- **Duration**: 600 seconds active combat, preceded by a 5-second online countdown (3 seconds in practice), then a finish freeze, winner celebration and results. Public rooms start another round after the 15-second results interval if at least two humans remain. Private rooms return to the lobby, or the host may start a rematch from results. Practice results remain until Play Again or Return to Menu is selected; practice also pauses while settings are open.
- **Health**: 100 HP max, 3-second respawn timer, 2-second spawn protection shield, unlimited respawns.
- **Tie-Breakers**: Most Kills -> Fewest Deaths -> Most Assists -> Joint Winners.

## 3. Complete Weapon & Utility Arsenal (14 Items)
1. **Pulse Blaster** (20 ammo, 6 HP/hit, rapid energy bolts)
2. **Turbo Rocket** (3 ammo, up to 55 HP splash, smoke-trail straight rocket)
3. **Seeker Orb** (2 ammo, 45 HP, gentle homing energy orb avoidable via cover/turns)
4. **Scatter Burst** (4 ammo, 5 pellets x 11 HP each, close-range burst)
5. **Bubble Bomb** (3 ammo, up to 50 HP splash, arena-bouncing cartoon bomb)
6. **Pop Mine** (2 ammo, 40 HP, rear-dropped armed trap with 0.8s arming delay & 30s expiry)
7. **Frost Pulse** (2 ammo, 28 HP + 35% temporary chill slow for 2.5s, never immobilizes)
8. **Shock Ring** (1 ammo, 38 HP + radial knockback pulse around kart)
9. **Spinning Energy Shield** (6s orbiting discs, 22 HP contact damage with per-target cooldown)
10. **Meteor Orb** (1 ammo, 80 HP direct / splash, rare large high-impact plasma meteor)
11. **Protective Bubble** (Utility: absorbs up to 60 HP damage for 5s)
12. **Turbo Rush** (Utility: 3.5s high-acceleration speed surge)
13. **Repair Kit** (Utility: instantly restores +35 HP capped at 100)
14. **Ghost Drive** (Utility: 4s translucent phase avoiding kart collisions & traps)

## 4. Arenas (7 Playable Worlds)
1. **Tropical Turbo Bay** (Primary 140x140m arena): Turquoise tiled causeways, central multi-tier combat island, 4 elevated colorful bridges, 6 jump ramps, sandy beach perimeter islands, palm trees, wooden/bright barriers, outer boost loops, decorative animated ocean water, 32 mystery box spawns, 32 safe spawn points.
2. **Neon Metro**: Futuristic glowing urban highway loops, dual overpasses, synth tunnels, and central holo-plaza.
3. **Canyon Chaos**: Red-rock desert mesas, wooden canyon bridges, dusty shortcut gullies, and high-launch ramps.
4. **Cosmic Circuit**: Orbital space deck with translucent energy bridges, gravity pads, asteroid pillars, and planetary backdrop.
5. **Candy Kingdom**: Pastel wafer tracks, chocolate-arch bridges, frosted sugar ramps, and giant lollipop landmarks.
6. **Ember Island**: Two raised combat decks connected by a narrow bridge, four long approaches, an open underpass and a coastal loop. Volcanic rock, palms and a smoking volcano define the skyline. Lava is decorative outside the arena boundary; there is no hidden lava damage zone.
7. **Alpine Rush**: A long east-west summit bridge with ground routes beneath it, two smaller terraces, snow-capped mountains and perimeter pines. Packed snow retains the existing arcade handling; there is no new ice traction rule.

Both new maps have 32 weapon pickups, 32 clear spawn locations, connected bot routes, and three boost pads. Each is available in Practice, Quick Match and Private Rooms.

## 5. Garage, Drivers & Progression
- **8 Original Karts**: Street Racer, Nitro Beast, Cyber Kart, Desert Buggy, Mini Monster, Shadow Racer, Ocean Cruiser, Galaxy Rocket.
- **6 Original Drivers**: Astro Bot, Turbo Fox, Star Cadet, Dino Rex, Pixel Knight, Reef Penguin.
- **Cosmetic Customization**: Body paint, wheel rims, helmet style, racing decals, exhaust trail color, accessory (antenna/wing/crown), victory pose — stored locally in `localStorage`, balanced competitively (zero pay-to-win).
- **Local Career Progression**: XP, Level, Arena Coins, match history, lifetime stats, daily challenges, and 7+ achievements (First Elimination, Drift Master, Arena Champion, Ten Eliminations, Untouchable, Winning Streak, Weapon Collector).
- **Round Rewards**: Each room/round pair is recorded once, including when reconnecting during results. Guest Ready Up marks readiness; the private host controls when the next round starts.

## 6. Presentation and Controls
- The main menu shows the selected kart in a procedural showroom with Quick Match as the primary action and Create Room, Join Room and Practice alongside it.
- Race feedback includes a finish banner, winner celebration, hit/damage feedback, weapon roulette and an accessible results panel. Settings and room dialogs scroll on short screens.
- Keyboard bindings, optional mouse fire, gamepads and touch controls share an input manager. Opening settings or losing focus releases held controls. Touch drive and steering work together, with layouts for portrait and landscape.
- Offline practice uses assets already loaded with the page. It does not require a running game server; a fresh offline navigation is not supported by a service worker cache.
- The cartoon graphics pass uses rounded bodywork, brighter low-metallic paint, readable visor eyes, softer protection bubbles and persistent contact shadows. Instanced tire marks and blue/orange drift sparks make charge stages visible. Steering lean and brake pitch are cosmetic and respect reduced-motion settings.
- Arena cards show route previews derived from map definitions. The visual reference is the readable arcade presentation in [Tall Team's official Smash Karts screenshots](https://tall.team/smash-karts-download-app); Turbo Karts uses its own art, layouts and mechanics.
