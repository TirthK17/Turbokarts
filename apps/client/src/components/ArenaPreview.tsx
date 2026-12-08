import type { MapDefinition } from '@tka/shared';

/** A lightweight route preview drawn from the same arena definition as gameplay. */
export function ArenaPreview({ map }: { map: MapDefinition }) {
  const gradient = `arena-sky-${map.id}`;
  return (
    <svg viewBox="0 0 280 150" className="mb-4 w-full rounded-xl border border-white/15" role="img" aria-label={`${map.name} route preview`}>
      <defs>
        <linearGradient id={gradient} x2="0" y2="1">
          <stop stopColor={map.skyTop} />
          <stop offset="1" stopColor={map.skyHorizon} />
        </linearGradient>
      </defs>
      <rect width="280" height="150" fill={`url(#${gradient})`} />
      <circle cx="230" cy="27" r="13" fill="#fff2cc" opacity="0.8" />
      <g transform="translate(140 78) scale(1.35 .67) rotate(-12)">
        <rect x={-map.halfX} y={-map.halfZ + 9} width={map.halfX * 2} height={map.halfZ * 2} rx="6" fill={map.wallColor} />
        <rect x={-map.halfX} y={-map.halfZ} width={map.halfX * 2} height={map.halfZ * 2} rx="6" fill={map.tileColorA} stroke={map.wallAccent} strokeWidth="3" />
        {(map.roadPaths ?? [[[-56,-56],[56,-56],[56,56],[-56,56],[-56,-56]], [[0,-56],[0,56]], [[-56,0],[56,0]]]).map((route, index) => (
          <polyline key={index} points={route.map(point => point.join(',')).join(' ')} fill="none" stroke={map.id === 'alpine_rush' ? '#94b6c9' : '#4b5669'} strokeWidth="8" strokeLinejoin="round" />
        ))}
        {map.surfaces.map(surface => <rect key={surface.id} x={surface.x - surface.hx} y={surface.z - surface.hz - surface.yStart}
          width={surface.hx * 2} height={surface.hz * 2} fill={surface.color} stroke={surface.trimColor} strokeWidth="1.2" />)}
        {map.obstacles.map(obstacle => <rect key={obstacle.id} x={obstacle.x - obstacle.hx} y={obstacle.z - obstacle.hz}
          width={obstacle.hx * 2} height={obstacle.hz * 2} rx="1" fill={obstacle.color} />)}
        {map.mysteryBoxes.map(box => <circle key={box.id} cx={box.x} cy={box.z} r="1.6" fill="#fff0a2" />)}
      </g>
    </svg>
  );
}
