import { DEFAULT_SETTINGS, DEFAULT_LOADOUT, MAPS, WEAPONS, type MapId, type GameSettings, type MatchSnapshot } from '@tka/shared';
import { ArenaSimulation } from '@tka/simulation';
import { ArenaRenderer } from '../../apps/client/src/rendering/ArenaRenderer';
import { buildPresetPatch } from '../../apps/client/src/utils/settingsHelpers';

const canvas = document.querySelector('canvas')!;
let renderer: ArenaRenderer;
let settings: GameSettings;
let snapshot: MatchSnapshot;
let seed = 77;
Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const weapons = ['pulse_blaster', 'turbo_rocket', 'seeker_orb', 'scatter_burst', 'bubble_bomb', 'pop_mine', 'frost_pulse', 'meteor_orb'] as const;
function load(mapId: MapId) {
  seed = 77;
  const sim = new ArenaSimulation({ roomId: 'graphics', roomCode: 'GRFX00', roomName: 'Graphics fixture', isPrivate: true, mapId, botCount: 19, seed: 77 });
  sim.addHumanPlayer('local', 'Graphics');
  sim.startImmediately();
  snapshot = sim.getSnapshot(0);
  snapshot.phase = 'active';
  for (const kart of snapshot.karts) kart.spawnProtection = 0;
  snapshot.projectiles = Array.from({ length: 120 }, (_, i) => {
    const weaponId = weapons[i % weapons.length]!;
    const def = WEAPONS[weaponId];
    const angle = i / 120 * Math.PI * 2;
    return { id: `p${i}`, ownerId: 'local', weaponId, x: Math.cos(angle) * (14 + i % 34), y: 1,
      z: Math.sin(angle) * (14 + i % 34), vx: Math.sin(angle) * def.projectileSpeed, vy: 0,
      vz: Math.cos(angle) * def.projectileSpeed, radius: def.projectileRadius, armed: true, ttl: Math.max(0.2, def.lifetimeSec * 0.7) };
  });
}
function draw(count = 1) {
  for (let i = 0; i < count; i++) renderer.renderMatch(snapshot, 'local', 'chase', 10, 1 / 60, false);
  return renderer.getDiagnostics();
}
Object.assign(window, { graphicsHarness: {
  maps: Object.keys(MAPS),
  setup(tier: 'low' | 'medium' | 'high', mapId: MapId) {
    renderer?.dispose();
    settings = { ...DEFAULT_SETTINGS, ...buildPresetPatch(tier), adaptiveResolution: false } as GameSettings;
    renderer = new ArenaRenderer(canvas, settings);
    load(mapId);
    return draw(30);
  },
  map(mapId: MapId) { load(mapId); return draw(30); },
  settings(patch: Partial<GameSettings>) { settings = { ...settings, ...patch }; renderer.applySettings(settings); return draw(3); },
  draw,
  menu() { renderer.renderShowcase(DEFAULT_LOADOUT, 'Graphics', 10, 1 / 60, false); return renderer.getDiagnostics(); },
  canvasSize() { return { width: canvas.width, height: canvas.height, clientWidth: canvas.clientWidth, clientHeight: canvas.clientHeight }; },
  async testContextLossAndRestore() {
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    const ext = gl?.getExtension('WEBGL_lose_context');
    if (!ext) return { supported: false };
    const before = draw(5);
    ext.loseContext();
    await new Promise((r) => setTimeout(r, 80));
    ext.restoreContext();
    await new Promise((r) => setTimeout(r, 80));
    const after = draw(5);
    const afterMenu = this.menu();
    return { supported: true, before, after, afterMenu };
  },
  dispose() { renderer.dispose(); },
  info() { return renderer.getDiagnostics(); },
} });
