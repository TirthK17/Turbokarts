import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { createFullscreenTriangleGeometry, LightweightPostProcessor } from '../../apps/client/src/rendering/PostProcessor.js';

describe('Phase 3 Lightweight Post-Processing', () => {
  test('createFullscreenTriangleGeometry builds single minimal 3-vertex triangle with valid UVs', () => {
    const geo = createFullscreenTriangleGeometry();
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    expect(pos.count).toBe(3);
    expect(uv.count).toBe(3);
    expect(uv.getX(1)).toBe(2);
    expect(uv.getY(2)).toBe(2);
    geo.dispose();
  });

  test('LightweightPostProcessor falls back cleanly without throwing when WebGL context is unavailable', () => {
    const fakeRenderer = {
      getContext: () => {
        throw new Error('No GL');
      },
      getRenderTarget: () => null,
      setRenderTarget: () => {},
      clear: () => {},
      render: () => {
        throw new Error('WebGL unavailable');
      },
      toneMapping: THREE.NeutralToneMapping,
      capabilities: { maxSamples: 0 },
    } as unknown as THREE.WebGLRenderer;

    const pp = new LightweightPostProcessor(fakeRenderer, 640, 360, true);
    expect(pp.isAvailable()).toBe(true);
    pp.resize(800, 600);
    const ok = pp.render(fakeRenderer, new THREE.Scene(), new THREE.PerspectiveCamera(), {
      bloomEnabled: true,
      bloomThreshold: 0.74,
      bloomIntensity: 0.55,
      vignetteStrength: 0.14,
      colorGradeStrength: 1.0,
      speedEffect: 1.0,
      damagePulse: 0.8,
      reducedMotion: true,
      exposure: 1.12,
    });
    expect(ok).toBe(false);
    expect(pp.isAvailable()).toBe(false);
    pp.dispose();
  });
});
