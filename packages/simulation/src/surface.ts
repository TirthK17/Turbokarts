import type { MapDefinition, TrackSurface } from '@tka/shared';

export interface SurfaceSample {
  height: number;
  surface: TrackSurface | null;
  slopePitch: number;
  slopeRoll: number;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function normalizeAngle(rad: number): number {
  return Math.atan2(Math.sin(rad), Math.cos(rad));
}

export function getSurfaceHeightAt(surface: TrackSurface, x: number, z: number): number {
  if (surface.kind !== 'ramp' || !surface.slopeAxis || !surface.slopeDir) {
    return surface.yStart;
  }
  if (surface.slopeAxis === 'z') {
    const t = clamp((z - (surface.z - surface.hz)) / (surface.hz * 2), 0, 1);
    const u = surface.slopeDir > 0 ? t : 1 - t;
    return lerp(surface.yStart, surface.yEnd, u);
  }
  const t = clamp((x - (surface.x - surface.hx)) / (surface.hx * 2), 0, 1);
  const u = surface.slopeDir > 0 ? t : 1 - t;
  return lerp(surface.yStart, surface.yEnd, u);
}

export function sampleGroundHeight(
  map: MapDefinition,
  x: number,
  currentY: number,
  z: number,
  yaw = 0
): SurfaceSample {
  let bestHeight = 0;
  let bestSurface: TrackSurface | null = null;

  for (const s of map.surfaces) {
    if (Math.abs(x - s.x) > s.hx || Math.abs(z - s.z) > s.hz) continue;
    const h = getSurfaceHeightAt(s, x, z);
    // Allow driving underneath elevated bridges when kart is below deck clearance.
    if (currentY + 1.35 < h) continue;
    if (h >= bestHeight) {
      bestHeight = h;
      bestSurface = s;
    }
  }

  let slopePitch = 0;
  let slopeRoll = 0;
  if (bestSurface && bestSurface.kind === 'ramp' && bestSurface.slopeAxis && bestSurface.slopeDir) {
    const rise = bestSurface.yEnd - bestSurface.yStart;
    const run = bestSurface.slopeAxis === 'z' ? bestSurface.hz * 2 : bestSurface.hx * 2;
    const grad = (rise / Math.max(0.1, run)) * bestSurface.slopeDir;
    // World normal slope projected onto kart forward/right vectors
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    if (bestSurface.slopeAxis === 'z') {
      slopePitch = -grad * cosY;
      slopeRoll = grad * sinY;
    } else {
      slopePitch = -grad * sinY;
      slopeRoll = -grad * cosY;
    }
  }

  return { height: bestHeight, surface: bestSurface, slopePitch, slopeRoll };
}
