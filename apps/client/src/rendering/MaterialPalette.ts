import * as THREE from 'three';
import type { MapId } from '@tka/shared';
import type { QualityProfile, ShaderQualityLevel } from './QualityProfile.js';

export interface MapLightingTheme {
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  sunDiscColor: string;
  sunColor: string;
  sunIntensity: number;
  sunDirection: [number, number, number];
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  rimColor: string;
  rimIntensity: number;
  fogColor: string;
  exposure: number;
}

export const MAP_LIGHTING_THEMES: Record<MapId, MapLightingTheme> = {
  tropical_turbo_bay: {
    skyTop: '#1685f5',
    skyMid: '#4fc3ff',
    skyHorizon: '#a8ecff',
    sunDiscColor: '#fff6cc',
    sunColor: '#fff0c2',
    sunIntensity: 2.55,
    sunDirection: [0.46, 0.78, 0.42],
    hemiSkyColor: '#bce8ff',
    hemiGroundColor: '#2d4c7c',
    hemiIntensity: 1.55,
    rimColor: '#ffe082',
    rimIntensity: 0.95,
    fogColor: '#98e2fb',
    exposure: 1.12,
  },
  neon_metro: {
    skyTop: '#080e26',
    skyMid: '#181b4b',
    skyHorizon: '#42296e',
    sunDiscColor: '#67e8f9',
    sunColor: '#c7d2fe',
    sunIntensity: 2.15,
    sunDirection: [-0.4, 0.78, 0.48],
    hemiSkyColor: '#7dd3fc',
    hemiGroundColor: '#1e1b4b',
    hemiIntensity: 1.45,
    rimColor: '#f472b6',
    rimIntensity: 1.2,
    fogColor: '#2c1f57',
    exposure: 1.16,
  },
  canyon_chaos: {
    skyTop: '#2468b8',
    skyMid: '#76b5e5',
    skyHorizon: '#ffd6a1',
    sunDiscColor: '#ffebad',
    sunColor: '#ffe2ad',
    sunIntensity: 2.75,
    sunDirection: [0.55, 0.72, 0.42],
    hemiSkyColor: '#ffe8c2',
    hemiGroundColor: '#364d7c',
    hemiIntensity: 1.48,
    rimColor: '#7dd3fc',
    rimIntensity: 0.9,
    fogColor: '#efc7a1',
    exposure: 1.1,
  },
  cosmic_circuit: {
    skyTop: '#050819',
    skyMid: '#141942',
    skyHorizon: '#312b6b',
    sunDiscColor: '#c084fc',
    sunColor: '#e0e7ff',
    sunIntensity: 2.2,
    sunDirection: [0.35, 0.82, -0.45],
    hemiSkyColor: '#93c5fd',
    hemiGroundColor: '#1a234f',
    hemiIntensity: 1.45,
    rimColor: '#38bdf8',
    rimIntensity: 1.25,
    fogColor: '#252157',
    exposure: 1.14,
  },
  candy_kingdom: {
    skyTop: '#ec4899',
    skyMid: '#f48fb1',
    skyHorizon: '#ffe4ef',
    sunDiscColor: '#fffbeb',
    sunColor: '#fff1f5',
    sunIntensity: 2.45,
    sunDirection: [0.42, 0.8, 0.42],
    hemiSkyColor: '#fff5d6',
    hemiGroundColor: '#4c67a8',
    hemiIntensity: 1.55,
    rimColor: '#67e8f9',
    rimIntensity: 0.95,
    fogColor: '#ffd4e6',
    exposure: 1.1,
  },
  ember_island: {
    skyTop: '#36589c',
    skyMid: '#91749c',
    skyHorizon: '#ffbe8a',
    sunDiscColor: '#ffd285',
    sunColor: '#ffe2b4',
    sunIntensity: 2.65,
    sunDirection: [-0.42, 0.74, -0.52],
    hemiSkyColor: '#ffdfc2',
    hemiGroundColor: '#354870',
    hemiIntensity: 1.48,
    rimColor: '#fb923c',
    rimIntensity: 1.05,
    fogColor: '#f2b899',
    exposure: 1.12,
  },
  alpine_rush: {
    skyTop: '#3b82c9',
    skyMid: '#8bc3ee',
    skyHorizon: '#e5f5ff',
    sunDiscColor: '#fff9df',
    sunColor: '#fff7de',
    sunIntensity: 2.45,
    sunDirection: [0.48, 0.75, 0.45],
    hemiSkyColor: '#e6f5ff',
    hemiGroundColor: '#41689e',
    hemiIntensity: 1.6,
    rimColor: '#ffe082',
    rimIntensity: 0.9,
    fogColor: '#d7ecfa',
    exposure: 1.06,
  },
};

export function createSharedToonGradientMap(): THREE.DataTexture {
  // 4-step stylized cel shading ramp
  const data = new Uint8Array([
    86, 86, 86, 255,
    144, 144, 144, 255,
    208, 208, 208, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralEnvMap(
  renderer: THREE.WebGLRenderer,
  theme: MapLightingTheme
): THREE.Texture | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const grad = ctx.createLinearGradient(0, 0, 0, 32);
    grad.addColorStop(0.0, theme.skyTop);
    grad.addColorStop(0.45, theme.skyHorizon);
    grad.addColorStop(0.55, theme.sunDiscColor);
    grad.addColorStop(0.65, theme.hemiGroundColor);
    grad.addColorStop(1.0, '#101828');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 32);

    const equirect = new THREE.CanvasTexture(canvas);
    equirect.mapping = THREE.EquirectangularReflectionMapping;
    equirect.colorSpace = THREE.SRGBColorSpace;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envTarget = pmrem.fromEquirectangular(equirect);
    equirect.dispose();
    pmrem.dispose();
    return envTarget.texture;
  } catch {
    return null;
  }
}

/**
 * Bakes a cheap bottom-up ambient occlusion shade into a BufferGeometry's vertex colors
 * so walls, decks, obstacles and props feel grounded with zero SSAO cost.
 */
export function applyBaseAOVertexColors(
  geo: THREE.BufferGeometry,
  minAO = 0.64,
  fadeHeightSpan = 1.6
): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  if (!pos) return geo;
  geo.computeBoundingBox();
  const minY = geo.boundingBox ? geo.boundingBox.min.y : 0;
  const maxY = geo.boundingBox ? geo.boundingBox.max.y : 1;
  const span = Math.max(0.25, Math.min(fadeHeightSpan, maxY - minY));
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - minY) / span));
    const shade = minAO + (1 - minAO) * Math.sqrt(t);
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade;
    colors[i * 3 + 2] = shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

export interface MaterialRequest {
  color: string;
  shader: ShaderQualityLevel | 'basic';
  emissive?: string;
  emissiveIntensity?: number;
  roughness?: number;
  metalness?: number;
  flatShading?: boolean;
  vertexColors?: boolean;
  transparent?: boolean;
  opacity?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  envMapIntensity?: number;
}

/**
 * Deduplicated material cache shared across arena props, walls, surfaces and vehicles.
 * Cuts draw-call state switches and shader permutations significantly.
 */
export class SharedMaterialBank {
  readonly gradientMap: THREE.DataTexture;
  private readonly cache = new Map<string, THREE.Material>();

  constructor() {
    this.gradientMap = createSharedToonGradientMap();
  }

  get(req: MaterialRequest): THREE.Material {
    const key = [
      req.shader,
      req.color.toLowerCase(),
      (req.emissive ?? '').toLowerCase(),
      req.emissiveIntensity ?? 0,
      req.roughness ?? 0.55,
      req.metalness ?? 0.08,
      req.flatShading ? 1 : 0,
      req.vertexColors ? 1 : 0,
      req.transparent ? 1 : 0,
      req.opacity ?? 1,
      req.clearcoat ?? 0,
    ].join('|');

    const existing = this.cache.get(key);
    if (existing) return existing;

    let mat: THREE.Material;
    if (req.shader === 'basic') {
      mat = new THREE.MeshBasicMaterial({
        color: req.color,
        vertexColors: Boolean(req.vertexColors),
        transparent: Boolean(req.transparent),
        opacity: req.opacity ?? 1,
      });
    } else if (req.shader === 'lambert') {
      mat = new THREE.MeshLambertMaterial({
        color: req.color,
        emissive: req.emissive ?? '#000000',
        emissiveIntensity: req.emissiveIntensity ?? 0,
        vertexColors: Boolean(req.vertexColors),
        flatShading: Boolean(req.flatShading),
        transparent: Boolean(req.transparent),
        opacity: req.opacity ?? 1,
      });
    } else if (req.shader === 'toon') {
      mat = new THREE.MeshToonMaterial({
        color: req.color,
        gradientMap: this.gradientMap,
        emissive: req.emissive ?? '#000000',
        emissiveIntensity: req.emissiveIntensity ?? 0,
        vertexColors: Boolean(req.vertexColors),
        transparent: Boolean(req.transparent),
        opacity: req.opacity ?? 1,
      });
    } else if (req.shader === 'clearcoat') {
      mat = new THREE.MeshPhysicalMaterial({
        color: req.color,
        roughness: req.roughness ?? 0.34,
        metalness: req.metalness ?? 0.08,
        clearcoat: req.clearcoat ?? 0.88,
        clearcoatRoughness: req.clearcoatRoughness ?? 0.14,
        envMapIntensity: req.envMapIntensity ?? 1.05,
        emissive: req.emissive ?? '#000000',
        emissiveIntensity: req.emissiveIntensity ?? 0,
        vertexColors: Boolean(req.vertexColors),
        flatShading: Boolean(req.flatShading),
        transparent: Boolean(req.transparent),
        opacity: req.opacity ?? 1,
      });
    } else {
      mat = new THREE.MeshStandardMaterial({
        color: req.color,
        roughness: req.roughness ?? 0.45,
        metalness: req.metalness ?? 0.08,
        envMapIntensity: req.envMapIntensity ?? 0.9,
        emissive: req.emissive ?? '#000000',
        emissiveIntensity: req.emissiveIntensity ?? 0,
        vertexColors: Boolean(req.vertexColors),
        flatShading: Boolean(req.flatShading),
        transparent: Boolean(req.transparent),
        opacity: req.opacity ?? 1,
      });
    }

    this.cache.set(key, mat);
    return mat;
  }

  getOwnedMaterialsCount(): number {
    return this.cache.size;
  }

  dispose(): void {
    for (const mat of this.cache.values()) {
      mat.dispose();
    }
    this.cache.clear();
    this.gradientMap.dispose();
  }
}

export function createEnvironmentMaterial(
  bank: SharedMaterialBank,
  profile: QualityProfile,
  color: string,
  opts: {
    emissive?: string;
    emissiveIntensity?: number;
    flatShading?: boolean;
    vertexColors?: boolean;
  } = {}
): THREE.Material {
  return bank.get({
    color,
    shader: profile.propShaderQuality,
    emissive: opts.emissive,
    emissiveIntensity: opts.emissiveIntensity,
    flatShading: opts.flatShading,
    vertexColors: opts.vertexColors,
  });
}
