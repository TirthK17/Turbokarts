import type { MapDefinition, MapObstacle, NavWaypoint, TrackSurface } from './maps.js';

// Both arenas use a safe outer loop, with their own connected interior routes.
const ring: Array<[number, number]> = [
  [0, -56], [28, -56], [50, -50], [56, -28], [56, 0], [56, 28], [50, 50], [28, 56],
  [0, 56], [-28, 56], [-50, 50], [-56, 28], [-56, 0], [-56, -28], [-50, -50], [-28, -56],
];

function navigation(interior: Array<[number, number, number]>, links: Array<[number, number]>): NavWaypoint[] {
  const nodes = [...ring.map(([x, z]): [number, number, number] => [x, 0, z]), ...interior]
    .map(([x, y, z], id) => ({ id, x, y, z, neighbors: [] as number[] }));
  const allLinks: Array<[number, number]> = [...links, ...ring.map((_, i): [number, number] => [i, (i + 1) % ring.length])];
  for (const [a, b] of allLinks) {
    nodes[a]!.neighbors.push(b);
    nodes[b]!.neighbors.push(a);
  }
  return nodes;
}

function spawns(): MapDefinition['spawnPoints'] {
  return ring.flatMap(([x, z], i) => {
    const [nx, nz] = ring[(i + 1) % ring.length]!;
    return [[x, z], [(x + nx) / 2, (z + nz) / 2]].map(([sx, sz], n) => ({
      id: i * 2 + n, x: sx!, y: 0.2, z: sz!, yaw: Math.atan2(-sx!, -sz!),
    }));
  });
}

function pickups(interior: Array<[number, number, number]>): MapDefinition['mysteryBoxes'] {
  return [...ring.map(([x, z]): [number, number, number] => [x, 1.1, z]), ...interior]
    .map(([x, y, z], id) => ({ id, x, y, z }));
}

function cover(color: string, accent: string): MapObstacle[] {
  return [-1, 1].flatMap(sx => [-1, 1].map(sz => ({
    id: `cover_${sx}_${sz}`, x: sx * 39, y: 0, z: sz * 24,
    hx: 3, hy: 3.2, hz: 4, color, accentColor: accent, style: 'rock' as const,
  })));
}

const emberSurfaces: TrackSurface[] = [-1, 1].flatMap(side => [
  { id: `ember_deck_${side}`, kind: 'platform', x: side * 22, z: 0, hx: 9, hz: 12,
    yStart: 3.6, yEnd: 3.6, color: '#df7850', trimColor: '#ffda73' },
  ...[-1, 1].map((end): TrackSurface => ({ id: `ember_ramp_${side}_${end}`, kind: 'ramp',
    x: side * 22, z: end * 23, hx: 6, hz: 11, yStart: 0, yEnd: 3.6,
    slopeAxis: 'z', slopeDir: end === -1 ? 1 : -1, color: '#bd6450', trimColor: '#ffe4a1' })),
]);
emberSurfaces.push({ id: 'ember_crossing', kind: 'bridge', x: 0, z: 0, hx: 13, hz: 5,
  yStart: 3.6, yEnd: 3.6, color: '#744c51', trimColor: '#ffc65c', hasRails: true, railAxis: 'z' });

export const EMBER_ISLAND: MapDefinition = {
  id: 'ember_island', name: 'Ember Island', subtitle: 'VOLCANIC CROSSING',
  description: 'Race up twin volcanic decks, trade shots across the skybridge, or ambush rivals from the underpass. A fast coastal loop links every route.',
  halfX: 70, halfZ: 70, skyTop: '#567fc2', skyHorizon: '#ffd3a0', fogColor: '#e7b6a2',
  sunColor: '#fff1d1', ambientColor: '#d7e5ff', groundColor: '#a16b65', tileColorA: '#b48072',
  tileColorB: '#a16b65', wallColor: '#674f62', wallAccent: '#ffb552', waterColor: '#ff753b',
  surfaces: emberSurfaces,
  obstacles: cover('#6f5d70', '#ffc477'),
  boostPads: [
    { id: 'ember_west', x: -56, y: 0.06, z: 0, hx: 3, hz: 4, yaw: 0 },
    { id: 'ember_east', x: 56, y: 0.06, z: 0, hx: 3, hz: 4, yaw: Math.PI },
    { id: 'ember_bridge', x: 0, y: 3.66, z: 0, hx: 3, hz: 3, yaw: Math.PI / 2 },
  ],
  waterZones: [{ id: 'ember_lava_sea', x: 0, z: 0, hx: 190, hz: 190, y: -1.2, color: '#ff753b', hazard: false }],
  mysteryBoxes: pickups([
    [-22, 4.7, -8], [-22, 4.7, 0], [-22, 4.7, 8], [22, 4.7, -8], [22, 4.7, 0], [22, 4.7, 8],
    [-7, 4.7, 0], [7, 4.7, 0], [-22, 1.1, -39], [22, 1.1, -39], [-22, 1.1, 39], [22, 1.1, 39],
    [0, 1.1, -24], [0, 1.1, 24], [-43, 1.1, 0], [43, 1.1, 0],
  ]),
  spawnPoints: spawns(),
  waypoints: navigation([
    [-22, 0, -36], [-22, 3.6, -12], [-22, 3.6, 0], [-22, 3.6, 12], [-22, 0, 36],
    [22, 0, -36], [22, 3.6, -12], [22, 3.6, 0], [22, 3.6, 12], [22, 0, 36],
    [0, 3.6, 0], [0, 0, -24], [0, 0, 24],
  ], [[15,16],[16,17],[17,18],[18,19],[19,20],[20,9], [1,21],[21,22],[22,23],[23,24],[24,25],[25,7],
    [18,26],[26,23],[0,27],[27,28],[28,8],[27,16],[27,21],[28,20],[28,25]]),
  roadPaths: [[...ring, ring[0]!], [[-22,-56],[-22,56]], [[22,-56],[22,56]], [[0,-56],[0,56]], [[-56,0],[56,0]]],
  props: [
    { kind: 'volcano', x: 0, y: -1, z: -112, scale: 2.6, yaw: 0.3, color: '#6d506c', accent: '#ff8b43' },
    ...[-1, 1].flatMap(side => [-1, 1].map(end => ({ kind: 'palm' as const, x: side * 78, y: -0.4,
      z: end * 44, scale: 1.7, yaw: side + end, color: '#66bda0', accent: '#9b6656' }))),
    { kind: 'mesa', x: -102, y: -1, z: 28, scale: 1.9, yaw: 0, color: '#77536a' },
    { kind: 'mesa', x: 100, y: -1, z: 58, scale: 2.2, yaw: 0, color: '#77536a' },
  ],
};

export const ALPINE_RUSH: MapDefinition = {
  id: 'alpine_rush', name: 'Alpine Rush', subtitle: 'SUMMIT SKYWAY',
  description: 'Climb the long summit bridge, cut beneath it through the valley, and duel on two snow terraces. Wide bends and clear approaches reward clean drifting.',
  halfX: 70, halfZ: 70, skyTop: '#64a6dd', skyHorizon: '#e4f6ff', fogColor: '#d1e8f5',
  sunColor: '#fff8df', ambientColor: '#e2f3ff', groundColor: '#dae9f1', tileColorA: '#e5eff4',
  tileColorB: '#cbdfeb', wallColor: '#7599b3', wallAccent: '#ef7c69', waterColor: '#9acddd',
  surfaces: [
    { id: 'alpine_skyway', kind: 'bridge', x: 0, z: 0, hx: 24, hz: 6, yStart: 5.2, yEnd: 5.2,
      color: '#93bfd8', trimColor: '#f3fafc', hasRails: true, railAxis: 'z' },
    ...[-1, 1].flatMap((side): TrackSurface[] => [
      { id: `alpine_ascent_${side}`, kind: 'ramp', x: side * 36, z: 0, hx: 12, hz: 6, yStart: 0, yEnd: 5.2,
        slopeAxis: 'x', slopeDir: side === -1 ? 1 : -1, color: '#83b2cd', trimColor: '#fa927c' },
      { id: `alpine_terrace_${side}`, kind: 'platform', x: 0, z: side * 23, hx: 12, hz: 8,
        yStart: 2.4, yEnd: 2.4, color: '#c9dfe9', trimColor: '#fb987b' },
      { id: `alpine_terrace_ramp_${side}`, kind: 'ramp', x: 0, z: side * 39, hx: 8, hz: 8,
        yStart: 0, yEnd: 2.4, slopeAxis: 'z', slopeDir: side === -1 ? 1 : -1,
        color: '#b0d0e2', trimColor: '#fb987b' },
    ]),
  ],
  obstacles: cover('#91b6cd', '#f5fcff'),
  boostPads: [
    { id: 'alpine_north', x: 28, y: 0.06, z: -56, hx: 4, hz: 3, yaw: Math.PI / 2 },
    { id: 'alpine_south', x: -28, y: 0.06, z: 56, hx: 4, hz: 3, yaw: -Math.PI / 2 },
    { id: 'alpine_summit', x: 0, y: 5.26, z: 0, hx: 4, hz: 3, yaw: Math.PI / 2 },
  ],
  waterZones: [],
  mysteryBoxes: pickups([
    [-18,6.3,0],[-8,6.3,0],[8,6.3,0],[18,6.3,0],[-6,3.5,-23],[6,3.5,-23],[-6,3.5,23],[6,3.5,23],
    [-22,1.1,-24],[22,1.1,-24],[-22,1.1,24],[22,1.1,24],[0,1.1,-9],[0,1.1,9],[-50,1.1,0],[50,1.1,0],
  ]),
  spawnPoints: spawns(),
  waypoints: navigation([
    [-50,0,0],[-24,5.2,0],[0,5.2,0],[24,5.2,0],[50,0,0],
    [0,0,-49],[0,2.4,-31],[0,2.4,-23],[0,0,49],[0,2.4,31],[0,2.4,23],
    [-22,0,-24],[-22,0,24],[22,0,-24],[22,0,24],[0,0,0],
  ], [[12,16],[16,17],[17,18],[18,19],[19,20],[20,4],[0,21],[21,22],[22,23],
    [8,24],[24,25],[25,26],[15,27],[27,28],[28,9],[1,29],[29,30],[30,7],
    [27,31],[31,30],[29,31],[31,28],[16,27],[20,29],[16,28],[20,30]]),
  roadPaths: [[...ring, ring[0]!], [[-56,0],[56,0]], [[0,-56],[0,-23]], [[0,56],[0,23]],
    [[-28,-56],[-22,-24],[-22,24],[-28,56]], [[28,-56],[22,-24],[22,24],[28,56]]],
  props: [
    { kind: 'mountain', x: -95, y: 0, z: -100, scale: 3.5, yaw: 0, color: '#9bb8d5', accent: '#f5fbff' },
    { kind: 'mountain', x: 42, y: 0, z: -126, scale: 4.3, yaw: 0.4, color: '#afc9df', accent: '#ffffff' },
    { kind: 'mountain', x: 110, y: 0, z: 65, scale: 3.2, yaw: 0.8, color: '#98b3ce', accent: '#ffffff' },
    ...Array.from({ length: 16 }, (_, i) => ({ kind: 'pine' as const,
      x: Math.cos(i * Math.PI / 8) * 87, y: 0, z: Math.sin(i * Math.PI / 8) * 87,
      scale: 1.2 + (i % 3) * 0.3, yaw: i, color: '#467b79', accent: '#f0faff' })),
  ],
};
