import type { MapId } from './config.js';
import { EMBER_ISLAND, ALPINE_RUSH } from './expansionMaps.js';

export interface TrackSurface {
  id: string;
  kind: 'platform' | 'bridge' | 'ramp';
  x: number;
  z: number;
  hx: number;
  hz: number;
  yStart: number;
  yEnd: number;
  slopeAxis?: 'x' | 'z';
  slopeDir?: 1 | -1;
  color: string;
  trimColor: string;
  hasRails?: boolean;
  railAxis?: 'x' | 'z';
}

export interface MapObstacle {
  id: string;
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  color: string;
  accentColor: string;
  style: 'block' | 'rock' | 'pillar' | 'tower' | 'crate' | 'crystal' | 'wafer';
}

export interface BoostPad {
  id: string;
  x: number;
  y: number;
  z: number;
  hx: number;
  hz: number;
  yaw: number;
}

export interface WaterZone {
  id: string;
  x: number;
  z: number;
  hx: number;
  hz: number;
  y: number;
  color: string;
  hazard: boolean;
}

export interface MysteryBoxSpawn {
  id: number;
  x: number;
  y: number;
  z: number;
}

export interface SpawnPoint {
  id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface NavWaypoint {
  id: number;
  x: number;
  y: number;
  z: number;
  neighbors: number[];
}

export interface MapProp {
  kind:
    | 'palm'
    | 'bush'
    | 'rock'
    | 'arch'
    | 'neon_building'
    | 'holo_sign'
    | 'mesa'
    | 'cactus'
    | 'planet'
    | 'asteroid'
    | 'lollipop'
    | 'candy_cane'
    | 'pine'
    | 'mountain'
    | 'volcano';
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  color: string;
  accent?: string;
}

export interface MapDefinition {
  id: MapId;
  name: string;
  subtitle: string;
  description: string;
  halfX: number;
  halfZ: number;
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  sunColor: string;
  ambientColor: string;
  groundColor: string;
  tileColorA: string;
  tileColorB: string;
  wallColor: string;
  wallAccent: string;
  waterColor: string;
  surfaces: TrackSurface[];
  obstacles: MapObstacle[];
  boostPads: BoostPad[];
  waterZones: WaterZone[];
  mysteryBoxes: MysteryBoxSpawn[];
  spawnPoints: SpawnPoint[];
  waypoints: NavWaypoint[];
  props: MapProp[];
  /** Ground-level painted routes, in world coordinates. They do not alter traction. */
  roadPaths?: Array<Array<[number, number]>>;
}

function buildRingWaypoints(radiusX: number, radiusZ: number): NavWaypoint[] {
  const pts: [number, number, number][] = [
    [0, 0, -radiusZ],
    [radiusX * 0.65, 0, -radiusZ],
    [radiusX, 0, -radiusZ * 0.65],
    [radiusX, 0, 0],
    [radiusX, 0, radiusZ * 0.65],
    [radiusX * 0.65, 0, radiusZ],
    [0, 0, radiusZ],
    [-radiusX * 0.65, 0, radiusZ],
    [-radiusX, 0, radiusZ * 0.65],
    [-radiusX, 0, 0],
    [-radiusX, 0, -radiusZ * 0.65],
    [-radiusX * 0.65, 0, -radiusZ],
    // Inner cross & bridge approaches (12..19)
    [0, 4.2, 0], // 12 center high deck
    [0, 0, -34], // 13 north ramp base
    [34, 0, 0], // 14 east ramp base
    [0, 0, 34], // 15 south ramp base
    [-34, 0, 0], // 16 west ramp base
    [36, 0, -36], // 17 NE quadrant (clear of corner obstacle)
    [36, 0, 36], // 18 SE quadrant (clear of corner obstacle)
    [-36, 0, 36], // 19 SW quadrant (clear of corner obstacle)
    [-36, 0, -36], // 20 NW quadrant (clear of corner obstacle)
  ];
  const nodes: NavWaypoint[] = pts.map(([x, y, z], id) => ({ id, x, y, z, neighbors: [] }));
  for (let i = 0; i < 12; i++) {
    nodes[i]!.neighbors.push((i + 1) % 12, (i + 11) % 12);
  }
  const links: [number, number][] = [
    [0, 13], [13, 12], [12, 15], [15, 6],
    [3, 14], [14, 12], [12, 16], [16, 9],
    [1, 17], [2, 17], [17, 13], [17, 14],
    [4, 18], [5, 18], [18, 14], [18, 15],
    [7, 19], [8, 19], [19, 15], [19, 16],
    [10, 20], [11, 20], [20, 16], [20, 13],
  ];
  for (const [a, b] of links) {
    if (!nodes[a]!.neighbors.includes(b)) nodes[a]!.neighbors.push(b);
    if (!nodes[b]!.neighbors.includes(a)) nodes[b]!.neighbors.push(a);
  }
  return nodes;
}

function buildSpawnPoints(halfX: number, halfZ: number): SpawnPoint[] {
  const candidates: [number, number, number][] = [
    [-54, -54, Math.PI * 0.25], [-36, -56, Math.PI * 0.1], [-18, -56, 0], [18, -56, 0],
    [36, -56, -Math.PI * 0.1], [54, -54, -Math.PI * 0.25], [56, -36, -Math.PI * 0.45],
    [56, -18, -Math.PI * 0.5], [56, 18, -Math.PI * 0.5], [56, 36, -Math.PI * 0.55],
    [54, 54, -Math.PI * 0.75], [36, 56, Math.PI * 0.9], [18, 56, Math.PI],
    [-18, 56, Math.PI], [-36, 56, -Math.PI * 0.9], [-54, 54, Math.PI * 0.75],
    [-56, 36, Math.PI * 0.55], [-56, 18, Math.PI * 0.5], [-56, -18, Math.PI * 0.5],
    [-56, -36, Math.PI * 0.45], [-34, -34, Math.PI * 0.25], [34, -34, -Math.PI * 0.25],
    [34, 34, -Math.PI * 0.75], [-34, 34, Math.PI * 0.75], [-42, -16, Math.PI * 0.5],
    [42, -16, -Math.PI * 0.5], [42, 16, -Math.PI * 0.5], [-42, 16, Math.PI * 0.5],
    [-16, -42, 0], [16, -42, 0], [16, 42, Math.PI], [-16, 42, Math.PI],
  ];
  const sx = halfX / 70;
  const sz = halfZ / 70;
  return candidates.map(([x, z, yaw], id) => ({
    id,
    x: Number((x * sx).toFixed(1)),
    y: 0.2,
    z: Number((z * sz).toFixed(1)),
    yaw,
  }));
}

function buildMysteryBoxSpawns(centerDeckY = 4.2): MysteryBoxSpawn[] {
  const coords: [number, number, number][] = [
    // Center elevated arena & bridge approaches (6)
    [0, centerDeckY + 1.1, 0],
    [-6, centerDeckY + 1.1, -6],
    [6, centerDeckY + 1.1, 6],
    [6, centerDeckY + 1.1, -6],
    [-6, centerDeckY + 1.1, 6],
    [0, centerDeckY + 1.1, -20],
    // Four bridge/underpass quadrants (12)
    [-21, 1.1, -21],
    [21, 1.1, -21],
    [21, 1.1, 21],
    [-21, 1.1, 21],
    [-19, 1.1, -40],
    [19, 1.1, -40],
    [40, 1.1, -19],
    [40, 1.1, 19],
    [19, 1.1, 40],
    [-19, 1.1, 40],
    [-40, 1.1, 19],
    [-40, 1.1, -19],
    // Outer loop & island edges (14)
    [-55, 1.1, -55],
    [0, 1.1, -58],
    [55, 1.1, -55],
    [58, 1.1, 0],
    [55, 1.1, 55],
    [0, 1.1, 58],
    [-55, 1.1, 55],
    [-58, 1.1, 0],
    [-46, 1.1, -34],
    [46, 1.1, -34],
    [46, 1.1, 34],
    [-46, 1.1, 34],
    [-14, 1.1, -16],
    [14, 1.1, 16],
  ];
  return coords.map(([x, y, z], id) => ({ id, x, y, z }));
}

export const MAPS: Record<MapId, MapDefinition> = {
  ember_island: EMBER_ISLAND,
  alpine_rush: ALPINE_RUSH,
  tropical_turbo_bay: {
    id: 'tropical_turbo_bay',
    name: 'Tropical Turbo Bay',
    subtitle: 'SUNLIT LAGOON CIRCUIT',
    description:
      'Turquoise tiled causeways, sandy islands, elevated colorful bridges, jump ramps and palm-lined loops built for 20-kart chaos.',
    halfX: 70,
    halfZ: 70,
    skyTop: '#2694f7',
    skyHorizon: '#9ae6ff',
    fogColor: '#8ad8f8',
    sunColor: '#fff5d6',
    ambientColor: '#a8d8ff',
    groundColor: '#1fb7c9',
    tileColorA: '#23c7d9',
    tileColorB: '#169eb5',
    wallColor: '#e8a85a',
    wallAccent: '#ff6b4a',
    waterColor: '#0f86c2',
    surfaces: [
      // Central elevated combat deck
      {
        id: 'center_deck',
        kind: 'platform',
        x: 0,
        z: 0,
        hx: 12,
        hz: 12,
        yStart: 4.2,
        yEnd: 4.2,
        color: '#2dd4bf',
        trimColor: '#f59e0b',
      },
      // North bridge + ramp
      {
        id: 'north_bridge',
        kind: 'bridge',
        x: 0,
        z: -19,
        hx: 5.5,
        hz: 7.5,
        yStart: 4.2,
        yEnd: 4.2,
        color: '#f59e0b',
        trimColor: '#fef08a',
        hasRails: true,
        railAxis: 'x',
      },
      {
        id: 'north_ramp',
        kind: 'ramp',
        x: 0,
        z: -33,
        hx: 5.5,
        hz: 7,
        yStart: 0,
        yEnd: 4.2,
        slopeAxis: 'z',
        slopeDir: 1,
        color: '#fb923c',
        trimColor: '#fde047',
      },
      // South bridge + ramp
      {
        id: 'south_bridge',
        kind: 'bridge',
        x: 0,
        z: 19,
        hx: 5.5,
        hz: 7.5,
        yStart: 4.2,
        yEnd: 4.2,
        color: '#f59e0b',
        trimColor: '#fef08a',
        hasRails: true,
        railAxis: 'x',
      },
      {
        id: 'south_ramp',
        kind: 'ramp',
        x: 0,
        z: 33,
        hx: 5.5,
        hz: 7,
        yStart: 0,
        yEnd: 4.2,
        slopeAxis: 'z',
        slopeDir: -1,
        color: '#fb923c',
        trimColor: '#fde047',
      },
      // East bridge + ramp
      {
        id: 'east_bridge',
        kind: 'bridge',
        x: 19,
        z: 0,
        hx: 7.5,
        hz: 5.5,
        yStart: 4.2,
        yEnd: 4.2,
        color: '#38bdf8',
        trimColor: '#bae6fd',
        hasRails: true,
        railAxis: 'z',
      },
      {
        id: 'east_ramp',
        kind: 'ramp',
        x: 33,
        z: 0,
        hx: 7,
        hz: 5.5,
        yStart: 0,
        yEnd: 4.2,
        slopeAxis: 'x',
        slopeDir: -1,
        color: '#fb923c',
        trimColor: '#fde047',
      },
      // West bridge + ramp
      {
        id: 'west_bridge',
        kind: 'bridge',
        x: -19,
        z: 0,
        hx: 7.5,
        hz: 5.5,
        yStart: 4.2,
        yEnd: 4.2,
        color: '#38bdf8',
        trimColor: '#bae6fd',
        hasRails: true,
        railAxis: 'z',
      },
      {
        id: 'west_ramp',
        kind: 'ramp',
        x: -33,
        z: 0,
        hx: 7,
        hz: 5.5,
        yStart: 0,
        yEnd: 4.2,
        slopeAxis: 'x',
        slopeDir: 1,
        color: '#fb923c',
        trimColor: '#fde047',
      },
      // 4 Sandy beach corner islands (low decorative platforms)
      {
        id: 'sand_nw',
        kind: 'platform',
        x: -48,
        z: -48,
        hx: 11,
        hz: 11,
        yStart: 0.25,
        yEnd: 0.25,
        color: '#f3d38c',
        trimColor: '#e5b864',
      },
      {
        id: 'sand_ne',
        kind: 'platform',
        x: 48,
        z: -48,
        hx: 11,
        hz: 11,
        yStart: 0.25,
        yEnd: 0.25,
        color: '#f3d38c',
        trimColor: '#e5b864',
      },
      {
        id: 'sand_se',
        kind: 'platform',
        x: 48,
        z: 48,
        hx: 11,
        hz: 11,
        yStart: 0.25,
        yEnd: 0.25,
        color: '#f3d38c',
        trimColor: '#e5b864',
      },
      {
        id: 'sand_sw',
        kind: 'platform',
        x: -48,
        z: 48,
        hx: 11,
        hz: 11,
        yStart: 0.25,
        yEnd: 0.25,
        color: '#f3d38c',
        trimColor: '#e5b864',
      },
      // 4 Outer loop launch ramps for airtime
      {
        id: 'jump_nw',
        kind: 'ramp',
        x: -48,
        z: -24,
        hx: 4.5,
        hz: 4.2,
        yStart: 0,
        yEnd: 2.2,
        slopeAxis: 'z',
        slopeDir: -1,
        color: '#fbbf24',
        trimColor: '#fff',
      },
      {
        id: 'jump_se',
        kind: 'ramp',
        x: 48,
        z: 24,
        hx: 4.5,
        hz: 4.2,
        yStart: 0,
        yEnd: 2.2,
        slopeAxis: 'z',
        slopeDir: 1,
        color: '#fbbf24',
        trimColor: '#fff',
      },
    ],
    obstacles: [
      // Bridge support pillars under center deck corners
      { id: 'p_nw', x: -10, y: 0, z: -10, hx: 1.6, hy: 4.2, hz: 1.6, color: '#d97706', accentColor: '#fef08a', style: 'pillar' },
      { id: 'p_ne', x: 10, y: 0, z: -10, hx: 1.6, hy: 4.2, hz: 1.6, color: '#d97706', accentColor: '#fef08a', style: 'pillar' },
      { id: 'p_se', x: 10, y: 0, z: 10, hx: 1.6, hy: 4.2, hz: 1.6, color: '#d97706', accentColor: '#fef08a', style: 'pillar' },
      { id: 'p_sw', x: -10, y: 0, z: 10, hx: 1.6, hy: 4.2, hz: 1.6, color: '#d97706', accentColor: '#fef08a', style: 'pillar' },
      // Quadrant tropical rock & crate cover blocks
      { id: 'rock_nw', x: -27, y: 0, z: -27, hx: 3.4, hy: 2.8, hz: 3.0, color: '#64748b', accentColor: '#94a3b8', style: 'rock' },
      { id: 'rock_ne', x: 27, y: 0, z: -27, hx: 3.4, hy: 2.8, hz: 3.0, color: '#64748b', accentColor: '#94a3b8', style: 'rock' },
      { id: 'rock_se', x: 27, y: 0, z: 27, hx: 3.4, hy: 2.8, hz: 3.0, color: '#64748b', accentColor: '#94a3b8', style: 'rock' },
      { id: 'rock_sw', x: -27, y: 0, z: 27, hx: 3.4, hy: 2.8, hz: 3.0, color: '#64748b', accentColor: '#94a3b8', style: 'rock' },
      // Outer barrier huts / tiki towers
      { id: 'hut_n', x: 0, y: 0, z: -50, hx: 4.2, hy: 2.4, hz: 2.0, color: '#b45309', accentColor: '#fde68a', style: 'crate' },
      { id: 'hut_s', x: 0, y: 0, z: 50, hx: 4.2, hy: 2.4, hz: 2.0, color: '#b45309', accentColor: '#fde68a', style: 'crate' },
      { id: 'hut_e', x: 50, y: 0, z: 0, hx: 2.0, hy: 2.4, hz: 4.2, color: '#b45309', accentColor: '#fde68a', style: 'crate' },
      { id: 'hut_w', x: -50, y: 0, z: 0, hx: 2.0, hy: 2.4, hz: 4.2, color: '#b45309', accentColor: '#fde68a', style: 'crate' },
    ],
    boostPads: [
      { id: 'pad_n', x: 0, y: 0.06, z: -61, hx: 4.5, hz: 2.8, yaw: Math.PI / 2 },
      { id: 'pad_s', x: 0, y: 0.06, z: 61, hx: 4.5, hz: 2.8, yaw: Math.PI / 2 },
      { id: 'pad_e', x: 61, y: 0.06, z: 0, hx: 2.8, hz: 4.5, yaw: 0 },
      { id: 'pad_w', x: -61, y: 0.06, z: 0, hx: 2.8, hz: 4.5, yaw: 0 },
      { id: 'pad_c1', x: -16, y: 0.06, z: -16, hx: 3.2, hz: 3.2, yaw: Math.PI / 4 },
      { id: 'pad_c2', x: 16, y: 0.06, z: 16, hx: 3.2, hz: 3.2, yaw: Math.PI / 4 },
    ],
    waterZones: [
      { id: 'lagoon_ring', x: 0, z: 0, hx: 160, hz: 160, y: -0.65, color: '#0284c7', hazard: false },
    ],
    mysteryBoxes: buildMysteryBoxSpawns(4.2),
    spawnPoints: buildSpawnPoints(70, 70),
    waypoints: buildRingWaypoints(56, 56),
    props: [
      { kind: 'palm', x: -54, y: 0.25, z: -54, scale: 1.3, yaw: 0.4, color: '#22c55e', accent: '#92400e' },
      { kind: 'palm', x: -42, y: 0.25, z: -54, scale: 1.1, yaw: 1.9, color: '#16a34a', accent: '#92400e' },
      { kind: 'palm', x: 54, y: 0.25, z: -54, scale: 1.35, yaw: 2.4, color: '#22c55e', accent: '#92400e' },
      { kind: 'palm', x: 42, y: 0.25, z: -54, scale: 1.05, yaw: 0.8, color: '#16a34a', accent: '#92400e' },
      { kind: 'palm', x: 54, y: 0.25, z: 54, scale: 1.3, yaw: 3.1, color: '#22c55e', accent: '#92400e' },
      { kind: 'palm', x: 54, y: 0.25, z: 42, scale: 1.1, yaw: 1.2, color: '#16a34a', accent: '#92400e' },
      { kind: 'palm', x: -54, y: 0.25, z: 54, scale: 1.25, yaw: 4.5, color: '#22c55e', accent: '#92400e' },
      { kind: 'palm', x: -54, y: 0.25, z: 42, scale: 1.15, yaw: 2.1, color: '#16a34a', accent: '#92400e' },
      { kind: 'palm', x: -78, y: -0.3, z: -30, scale: 1.6, yaw: 0.5, color: '#16a34a', accent: '#78350f' },
      { kind: 'palm', x: 78, y: -0.3, z: 32, scale: 1.7, yaw: 2.3, color: '#16a34a', accent: '#78350f' },
      { kind: 'bush', x: -27, y: 2.8, z: -27, scale: 0.9, yaw: 0, color: '#4ade80' },
      { kind: 'bush', x: 27, y: 2.8, z: 27, scale: 0.9, yaw: 1, color: '#4ade80' },
      { kind: 'rock', x: -82, y: -0.6, z: 45, scale: 4.0, yaw: 0.8, color: '#64748b' },
      { kind: 'rock', x: 84, y: -0.6, z: -48, scale: 4.5, yaw: 1.7, color: '#64748b' },
      { kind: 'arch', x: 0, y: 4.2, z: 0, scale: 1.0, yaw: 0, color: '#f59e0b', accent: '#22d3ee' },
    ],
  },

  neon_metro: {
    id: 'neon_metro',
    name: 'Neon Metro',
    subtitle: 'CYBER SKYWAY ARENA',
    description:
      'Futuristic electric city grid featuring glowing cyan expressways, dual overpasses, holo-billboards and tight urban alleys.',
    halfX: 70,
    halfZ: 70,
    skyTop: '#070b1e',
    skyHorizon: '#1d2d5c',
    fogColor: '#162146',
    sunColor: '#a5f3fc',
    ambientColor: '#6366f1',
    groundColor: '#111827',
    tileColorA: '#1e293b',
    tileColorB: '#0f172a',
    wallColor: '#1e293b',
    wallAccent: '#22d3ee',
    waterColor: '#0ea5e9',
    surfaces: [
      { id: 'nm_alley_jump', kind: 'ramp', x: 41, z: -26, hx: 4.5, hz: 8, yStart: 0, yEnd: 2.6, slopeAxis: 'z', slopeDir: 1, color: '#334155', trimColor: '#22d3ee' },
      { id: 'nm_center', kind: 'platform', x: 0, z: 0, hx: 13, hz: 13, yStart: 4.0, yEnd: 4.0, color: '#1e293b', trimColor: '#22d3ee' },
      { id: 'nm_nb', kind: 'bridge', x: 0, z: -20, hx: 5.5, hz: 7.5, yStart: 4.0, yEnd: 4.0, color: '#0f172a', trimColor: '#f43f5e', hasRails: true, railAxis: 'x' },
      { id: 'nm_nr', kind: 'ramp', x: 0, z: -34, hx: 5.5, hz: 7, yStart: 0, yEnd: 4.0, slopeAxis: 'z', slopeDir: 1, color: '#334155', trimColor: '#22d3ee' },
      { id: 'nm_sb', kind: 'bridge', x: 0, z: 20, hx: 5.5, hz: 7.5, yStart: 4.0, yEnd: 4.0, color: '#0f172a', trimColor: '#f43f5e', hasRails: true, railAxis: 'x' },
      { id: 'nm_sr', kind: 'ramp', x: 0, z: 34, hx: 5.5, hz: 7, yStart: 0, yEnd: 4.0, slopeAxis: 'z', slopeDir: -1, color: '#334155', trimColor: '#22d3ee' },
      { id: 'nm_eb', kind: 'bridge', x: 20, z: 0, hx: 7.5, hz: 5.5, yStart: 4.0, yEnd: 4.0, color: '#0f172a', trimColor: '#a855f7', hasRails: true, railAxis: 'z' },
      { id: 'nm_er', kind: 'ramp', x: 34, z: 0, hx: 7, hz: 5.5, yStart: 0, yEnd: 4.0, slopeAxis: 'x', slopeDir: -1, color: '#334155', trimColor: '#a855f7' },
      { id: 'nm_wb', kind: 'bridge', x: -20, z: 0, hx: 7.5, hz: 5.5, yStart: 4.0, yEnd: 4.0, color: '#0f172a', trimColor: '#a855f7', hasRails: true, railAxis: 'z' },
      { id: 'nm_wr', kind: 'ramp', x: -34, z: 0, hx: 7, hz: 5.5, yStart: 0, yEnd: 4.0, slopeAxis: 'x', slopeDir: 1, color: '#334155', trimColor: '#a855f7' },
    ],
    obstacles: [
      { id: 'nm_t1', x: -28, y: 0, z: -28, hx: 4.0, hy: 5.5, hz: 4.0, color: '#1e293b', accentColor: '#22d3ee', style: 'tower' },
      { id: 'nm_t2', x: 28, y: 0, z: -28, hx: 4.0, hy: 5.5, hz: 4.0, color: '#1e293b', accentColor: '#f43f5e', style: 'tower' },
      { id: 'nm_t3', x: 28, y: 0, z: 28, hx: 4.0, hy: 5.5, hz: 4.0, color: '#1e293b', accentColor: '#a855f7', style: 'tower' },
      { id: 'nm_t4', x: -28, y: 0, z: 28, hx: 4.0, hy: 5.5, hz: 4.0, color: '#1e293b', accentColor: '#facc15', style: 'tower' },
      { id: 'nm_b1', x: 0, y: 0, z: -50, hx: 5.0, hy: 2.2, hz: 1.8, color: '#0f172a', accentColor: '#22d3ee', style: 'block' },
      { id: 'nm_b2', x: 0, y: 0, z: 50, hx: 5.0, hy: 2.2, hz: 1.8, color: '#0f172a', accentColor: '#22d3ee', style: 'block' },
    ],
    boostPads: [
      { id: 'nmp1', x: 0, y: 0.06, z: -61, hx: 4.5, hz: 2.8, yaw: Math.PI / 2 },
      { id: 'nmp2', x: 0, y: 0.06, z: 61, hx: 4.5, hz: 2.8, yaw: Math.PI / 2 },
      { id: 'nmp3', x: 61, y: 0.06, z: 0, hx: 2.8, hz: 4.5, yaw: 0 },
      { id: 'nmp4', x: -61, y: 0.06, z: 0, hx: 2.8, hz: 4.5, yaw: 0 },
    ],
    waterZones: [],
    mysteryBoxes: buildMysteryBoxSpawns(4.0),
    spawnPoints: buildSpawnPoints(70, 70),
    waypoints: buildRingWaypoints(56, 56),
    props: [
      { kind: 'neon_building', x: -88, y: 0, z: -60, scale: 1.4, yaw: 0, color: '#1e293b', accent: '#22d3ee' },
      { kind: 'neon_building', x: 88, y: 0, z: -50, scale: 1.6, yaw: 0, color: '#1e293b', accent: '#f43f5e' },
      { kind: 'neon_building', x: 88, y: 0, z: 58, scale: 1.5, yaw: 0, color: '#1e293b', accent: '#a855f7' },
      { kind: 'neon_building', x: -88, y: 0, z: 58, scale: 1.4, yaw: 0, color: '#1e293b', accent: '#facc15' },
      { kind: 'holo_sign', x: 0, y: 4.0, z: 0, scale: 1.1, yaw: 0, color: '#22d3ee', accent: '#f43f5e' },
    ],
  },

  canyon_chaos: {
    id: 'canyon_chaos',
    name: 'Canyon Chaos',
    subtitle: 'RED ROCK BADLANDS',
    description:
      'Sun-baked desert mesa with dusty hairpin trails, timber canyon bridges, jagged boulder cover and high launch ramps.',
    halfX: 70,
    halfZ: 70,
    skyTop: '#ea580c',
    skyHorizon: '#fed7aa',
    fogColor: '#fdba74',
    sunColor: '#fff7ed',
    ambientColor: '#fed7aa',
    groundColor: '#c26a3b',
    tileColorA: '#d97742',
    tileColorB: '#b45a2d',
    wallColor: '#7c2d12',
    wallAccent: '#f59e0b',
    waterColor: '#0e7490',
    surfaces: [
      { id: 'cc_mesa_launch', kind: 'ramp', x: -42, z: 16, hx: 8, hz: 4, yStart: 0, yEnd: 3.2, slopeAxis: 'x', slopeDir: 1, color: '#b45309', trimColor: '#fde047' },
      { id: 'cc_center', kind: 'platform', x: 0, z: 0, hx: 13, hz: 13, yStart: 3.8, yEnd: 3.8, color: '#9a3412', trimColor: '#fbbf24' },
      { id: 'cc_nb', kind: 'bridge', x: 0, z: -20, hx: 5.5, hz: 7.5, yStart: 3.8, yEnd: 3.8, color: '#78350f', trimColor: '#f59e0b', hasRails: true, railAxis: 'x' },
      { id: 'cc_nr', kind: 'ramp', x: 0, z: -34, hx: 5.5, hz: 7, yStart: 0, yEnd: 3.8, slopeAxis: 'z', slopeDir: 1, color: '#b45309', trimColor: '#fde047' },
      { id: 'cc_sb', kind: 'bridge', x: 0, z: 20, hx: 5.5, hz: 7.5, yStart: 3.8, yEnd: 3.8, color: '#78350f', trimColor: '#f59e0b', hasRails: true, railAxis: 'x' },
      { id: 'cc_sr', kind: 'ramp', x: 0, z: 34, hx: 5.5, hz: 7, yStart: 0, yEnd: 3.8, slopeAxis: 'z', slopeDir: -1, color: '#b45309', trimColor: '#fde047' },
      { id: 'cc_eb', kind: 'bridge', x: 20, z: 0, hx: 7.5, hz: 5.5, yStart: 3.8, yEnd: 3.8, color: '#78350f', trimColor: '#f59e0b', hasRails: true, railAxis: 'z' },
      { id: 'cc_er', kind: 'ramp', x: 34, z: 0, hx: 7, hz: 5.5, yStart: 0, yEnd: 3.8, slopeAxis: 'x', slopeDir: -1, color: '#b45309', trimColor: '#fde047' },
      { id: 'cc_wb', kind: 'bridge', x: -20, z: 0, hx: 7.5, hz: 5.5, yStart: 3.8, yEnd: 3.8, color: '#78350f', trimColor: '#f59e0b', hasRails: true, railAxis: 'z' },
      { id: 'cc_wr', kind: 'ramp', x: -34, z: 0, hx: 7, hz: 5.5, yStart: 0, yEnd: 3.8, slopeAxis: 'x', slopeDir: 1, color: '#b45309', trimColor: '#fde047' },
    ],
    obstacles: [
      { id: 'cc_r1', x: -28, y: 0, z: -28, hx: 4.0, hy: 3.5, hz: 3.6, color: '#9a3412', accentColor: '#c2410c', style: 'rock' },
      { id: 'cc_r2', x: 28, y: 0, z: -28, hx: 4.0, hy: 3.5, hz: 3.6, color: '#9a3412', accentColor: '#c2410c', style: 'rock' },
      { id: 'cc_r3', x: 28, y: 0, z: 28, hx: 4.0, hy: 3.5, hz: 3.6, color: '#9a3412', accentColor: '#c2410c', style: 'rock' },
      { id: 'cc_r4', x: -28, y: 0, z: 28, hx: 4.0, hy: 3.5, hz: 3.6, color: '#9a3412', accentColor: '#c2410c', style: 'rock' },
    ],
    boostPads: [
      { id: 'ccp1', x: 0, y: 0.06, z: -60, hx: 4.5, hz: 2.8, yaw: Math.PI / 2 },
      { id: 'ccp2', x: 0, y: 0.06, z: 60, hx: 4.5, hz: 2.8, yaw: Math.PI / 2 },
      { id: 'ccp3', x: 60, y: 0.06, z: 0, hx: 2.8, hz: 4.5, yaw: 0 },
      { id: 'ccp4', x: -60, y: 0.06, z: 0, hx: 2.8, hz: 4.5, yaw: 0 },
    ],
    waterZones: [],
    mysteryBoxes: buildMysteryBoxSpawns(3.8),
    spawnPoints: buildSpawnPoints(70, 70),
    waypoints: buildRingWaypoints(56, 56),
    props: [
      { kind: 'mesa', x: -92, y: 0, z: -60, scale: 2.0, yaw: 0.3, color: '#9a3412' },
      { kind: 'mesa', x: 92, y: 0, z: 62, scale: 2.2, yaw: 1.1, color: '#7c2d12' },
      { kind: 'cactus', x: -56, y: 0, z: -48, scale: 1.4, yaw: 0.2, color: '#15803d' },
      { kind: 'cactus', x: 56, y: 0, z: 48, scale: 1.3, yaw: 1.6, color: '#15803d' },
      { kind: 'cactus', x: -56, y: 0, z: 48, scale: 1.2, yaw: 2.4, color: '#15803d' },
      { kind: 'cactus', x: 56, y: 0, z: -48, scale: 1.5, yaw: 0.7, color: '#15803d' },
    ],
  },

  cosmic_circuit: {
    id: 'cosmic_circuit',
    name: 'Cosmic Circuit',
    subtitle: 'ORBITAL STAR DECK',
    description:
      'High-altitude orbital battle station with glowing plasma bridges, energy barrier walls, asteroid crystals and planetary vistas.',
    halfX: 70,
    halfZ: 70,
    skyTop: '#040314',
    skyHorizon: '#311b6b',
    fogColor: '#1f154d',
    sunColor: '#e0e7ff',
    ambientColor: '#818cf8',
    groundColor: '#1e1b4b',
    tileColorA: '#312e81',
    tileColorB: '#1e1b4b',
    wallColor: '#3730a3',
    wallAccent: '#38bdf8',
    waterColor: '#0f172a',
    surfaces: [
      { id: 'cos_orbit_jump', kind: 'ramp', x: 35, z: -16, hx: 8, hz: 4, yStart: 0, yEnd: 3.6, slopeAxis: 'x', slopeDir: -1, color: '#4f46e5', trimColor: '#22d3ee' },
      { id: 'cos_center', kind: 'platform', x: 0, z: 0, hx: 13, hz: 13, yStart: 4.5, yEnd: 4.5, color: '#4338ca', trimColor: '#38bdf8' },
      { id: 'cos_nb', kind: 'bridge', x: 0, z: -20, hx: 5.5, hz: 7.5, yStart: 4.5, yEnd: 4.5, color: '#0284c7', trimColor: '#7dd3fc', hasRails: true, railAxis: 'x' },
      { id: 'cos_nr', kind: 'ramp', x: 0, z: -34, hx: 5.5, hz: 7, yStart: 0, yEnd: 4.5, slopeAxis: 'z', slopeDir: 1, color: '#6366f1', trimColor: '#a5f3fc' },
      { id: 'cos_sb', kind: 'bridge', x: 0, z: 20, hx: 5.5, hz: 7.5, yStart: 4.5, yEnd: 4.5, color: '#0284c7', trimColor: '#7dd3fc', hasRails: true, railAxis: 'x' },
      { id: 'cos_sr', kind: 'ramp', x: 0, z: 34, hx: 5.5, hz: 7, yStart: 0, yEnd: 4.5, slopeAxis: 'z', slopeDir: -1, color: '#6366f1', trimColor: '#a5f3fc' },
      { id: 'cos_eb', kind: 'bridge', x: 20, z: 0, hx: 7.5, hz: 5.5, yStart: 4.5, yEnd: 4.5, color: '#0284c7', trimColor: '#7dd3fc', hasRails: true, railAxis: 'z' },
      { id: 'cos_er', kind: 'ramp', x: 34, z: 0, hx: 7, hz: 5.5, yStart: 0, yEnd: 4.5, slopeAxis: 'x', slopeDir: -1, color: '#6366f1', trimColor: '#a5f3fc' },
      { id: 'cos_wb', kind: 'bridge', x: -20, z: 0, hx: 7.5, hz: 5.5, yStart: 4.5, yEnd: 4.5, color: '#0284c7', trimColor: '#7dd3fc', hasRails: true, railAxis: 'z' },
      { id: 'cos_wr', kind: 'ramp', x: -34, z: 0, hx: 7, hz: 5.5, yStart: 0, yEnd: 4.5, slopeAxis: 'x', slopeDir: 1, color: '#6366f1', trimColor: '#a5f3fc' },
    ],
    obstacles: [
      { id: 'cos_c1', x: -28, y: 0, z: -28, hx: 3.2, hy: 4.2, hz: 3.2, color: '#4f46e5', accentColor: '#22d3ee', style: 'crystal' },
      { id: 'cos_c2', x: 28, y: 0, z: -28, hx: 3.2, hy: 4.2, hz: 3.2, color: '#7c3aed', accentColor: '#f0abfc', style: 'crystal' },
      { id: 'cos_c3', x: 28, y: 0, z: 28, hx: 3.2, hy: 4.2, hz: 3.2, color: '#4f46e5', accentColor: '#22d3ee', style: 'crystal' },
      { id: 'cos_c4', x: -28, y: 0, z: 28, hx: 3.2, hy: 4.2, hz: 3.2, color: '#7c3aed', accentColor: '#f0abfc', style: 'crystal' },
    ],
    boostPads: [
      { id: 'cosp1', x: 0, y: 0.06, z: -60, hx: 4.5, hz: 2.8, yaw: Math.PI / 2 },
      { id: 'cosp2', x: 0, y: 0.06, z: 60, hx: 4.5, hz: 2.8, yaw: Math.PI / 2 },
      { id: 'cosp3', x: 60, y: 0.06, z: 0, hx: 2.8, hz: 4.5, yaw: 0 },
      { id: 'cosp4', x: -60, y: 0.06, z: 0, hx: 2.8, hz: 4.5, yaw: 0 },
    ],
    waterZones: [],
    mysteryBoxes: buildMysteryBoxSpawns(4.5),
    spawnPoints: buildSpawnPoints(70, 70),
    waypoints: buildRingWaypoints(56, 56),
    props: [
      { kind: 'planet', x: -120, y: 38, z: -130, scale: 18, yaw: 0.5, color: '#818cf8', accent: '#f472b6' },
      { kind: 'asteroid', x: 98, y: 12, z: -72, scale: 4.5, yaw: 1.2, color: '#475569' },
      { kind: 'asteroid', x: -98, y: 8, z: 75, scale: 5.2, yaw: 2.4, color: '#475569' },
    ],
  },

  candy_kingdom: {
    id: 'candy_kingdom',
    name: 'Candy Kingdom',
    subtitle: 'SUGAR RUSH PLAZA',
    description:
      'Whimsical pastel kart arena with chocolate bridges, frosted sugar ramps, wafer obstacles and giant decorative lollipops.',
    halfX: 70,
    halfZ: 70,
    skyTop: '#ec4899',
    skyHorizon: '#fbcfe8',
    fogColor: '#f9a8d4',
    sunColor: '#fff1f2',
    ambientColor: '#fde68a',
    groundColor: '#f472b6',
    tileColorA: '#fbcfe8',
    tileColorB: '#f9a8d4',
    wallColor: '#db2777',
    wallAccent: '#fef08a',
    waterColor: '#f43f5e',
    surfaces: [
      { id: 'ck_sugar_launch', kind: 'ramp', x: -42, z: -22, hx: 4.5, hz: 7, yStart: 0, yEnd: 2.3, slopeAxis: 'z', slopeDir: -1, color: '#ec4899', trimColor: '#fef3c7' },
      { id: 'ck_center', kind: 'platform', x: 0, z: 0, hx: 12.5, hz: 12.5, yStart: 4.0, yEnd: 4.0, color: '#fef08a', trimColor: '#ec4899' },
      { id: 'ck_nb', kind: 'bridge', x: 0, z: -19, hx: 5.5, hz: 7.5, yStart: 4.0, yEnd: 4.0, color: '#78350f', trimColor: '#f472b6', hasRails: true, railAxis: 'x' },
      { id: 'ck_nr', kind: 'ramp', x: 0, z: -33, hx: 5.5, hz: 7, yStart: 0, yEnd: 4.0, slopeAxis: 'z', slopeDir: 1, color: '#f472b6', trimColor: '#fff' },
      { id: 'ck_sb', kind: 'bridge', x: 0, z: 19, hx: 5.5, hz: 7.5, yStart: 4.0, yEnd: 4.0, color: '#78350f', trimColor: '#f472b6', hasRails: true, railAxis: 'x' },
      { id: 'ck_sr', kind: 'ramp', x: 0, z: 33, hx: 5.5, hz: 7, yStart: 0, yEnd: 4.0, slopeAxis: 'z', slopeDir: -1, color: '#f472b6', trimColor: '#fff' },
      { id: 'ck_eb', kind: 'bridge', x: 19, z: 0, hx: 7.5, hz: 5.5, yStart: 4.0, yEnd: 4.0, color: '#78350f', trimColor: '#38bdf8', hasRails: true, railAxis: 'z' },
      { id: 'ck_er', kind: 'ramp', x: 33, z: 0, hx: 7, hz: 5.5, yStart: 0, yEnd: 4.0, slopeAxis: 'x', slopeDir: -1, color: '#38bdf8', trimColor: '#fff' },
      { id: 'ck_wb', kind: 'bridge', x: -19, z: 0, hx: 7.5, hz: 5.5, yStart: 4.0, yEnd: 4.0, color: '#78350f', trimColor: '#38bdf8', hasRails: true, railAxis: 'z' },
      { id: 'ck_wr', kind: 'ramp', x: -33, z: 0, hx: 7, hz: 5.5, yStart: 0, yEnd: 4.0, slopeAxis: 'x', slopeDir: 1, color: '#38bdf8', trimColor: '#fff' },
    ],
    obstacles: [
      { id: 'ck_w1', x: -28, y: 0, z: -28, hx: 3.5, hy: 3.0, hz: 3.5, color: '#92400e', accentColor: '#fef3c7', style: 'wafer' },
      { id: 'ck_w2', x: 28, y: 0, z: -28, hx: 3.5, hy: 3.0, hz: 3.5, color: '#92400e', accentColor: '#fef3c7', style: 'wafer' },
      { id: 'ck_w3', x: 28, y: 0, z: 28, hx: 3.5, hy: 3.0, hz: 3.5, color: '#92400e', accentColor: '#fef3c7', style: 'wafer' },
      { id: 'ck_w4', x: -28, y: 0, z: 28, hx: 3.5, hy: 3.0, hz: 3.5, color: '#92400e', accentColor: '#fef3c7', style: 'wafer' },
    ],
    boostPads: [
      { id: 'ckp1', x: 0, y: 0.06, z: -60, hx: 4.5, hz: 2.8, yaw: Math.PI / 2 },
      { id: 'ckp2', x: 0, y: 0.06, z: 60, hx: 4.5, hz: 2.8, yaw: Math.PI / 2 },
      { id: 'ckp3', x: 60, y: 0.06, z: 0, hx: 2.8, hz: 4.5, yaw: 0 },
      { id: 'ckp4', x: -60, y: 0.06, z: 0, hx: 2.8, hz: 4.5, yaw: 0 },
    ],
    waterZones: [],
    mysteryBoxes: buildMysteryBoxSpawns(4.0),
    spawnPoints: buildSpawnPoints(70, 70),
    waypoints: buildRingWaypoints(56, 56),
    props: [
      { kind: 'lollipop', x: -56, y: 0, z: -56, scale: 1.6, yaw: 0, color: '#ec4899', accent: '#ffffff' },
      { kind: 'lollipop', x: 56, y: 0, z: -56, scale: 1.6, yaw: 1, color: '#38bdf8', accent: '#ffffff' },
      { kind: 'lollipop', x: 56, y: 0, z: 56, scale: 1.6, yaw: 2, color: '#a3e635', accent: '#ffffff' },
      { kind: 'lollipop', x: -56, y: 0, z: 56, scale: 1.6, yaw: 3, color: '#facc15', accent: '#ffffff' },
      { kind: 'candy_cane', x: -82, y: 0, z: 0, scale: 2.4, yaw: 0.4, color: '#ef4444', accent: '#ffffff' },
      { kind: 'candy_cane', x: 82, y: 0, z: 0, scale: 2.4, yaw: -0.4, color: '#ec4899', accent: '#ffffff' },
    ],
  },
};

export const MAP_LIST: MapDefinition[] = Object.values(MAPS);
