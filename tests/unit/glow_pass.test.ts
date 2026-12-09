import { afterEach, describe, expect, test, vi } from 'vitest';
import * as THREE from 'three';
import { GlowPass, getGlowConfigForMap } from '../../apps/client/src/rendering/GlowPass.js';

afterEach(() => {
  vi.restoreAllMocks();
});

function createMockRenderer(opts: {
  isWebGL2?: boolean;
  extensions?: Record<string, object | null>;
  throwOnRender?: boolean;
}) {
  const size = new THREE.Vector2(1280, 720);
  let activeTarget: THREE.WebGLRenderTarget | null = null;
  const gl = {
    getExtension: vi.fn((name: string) => opts.extensions?.[name] ?? null),
  };
  const renderer = {
    capabilities: { isWebGL2: opts.isWebGL2 ?? true, maxSamples: 4 },
    info: { render: { calls: 1, triangles: 1 } },
    toneMapping: THREE.NeutralToneMapping,
    getContext: vi.fn(() => gl),
    getDrawingBufferSize: vi.fn((out: THREE.Vector2) => out.copy(size)),
    getRenderTarget: vi.fn(() => activeTarget),
    setRenderTarget: vi.fn((target: THREE.WebGLRenderTarget | null) => {
      activeTarget = target;
    }),
    render: vi.fn(() => {
      if (opts.throwOnRender) throw new Error('Simulated GPU render target failure');
    }),
  } as unknown as THREE.WebGLRenderer;
  return { renderer, gl, size };
}

describe('Phase 3 GlowPass', () => {
  test('creates targets when float color buffers are supported, renders cleanly without double tone-mapping, and disposes all GPU resources', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { renderer } = createMockRenderer({
      isWebGL2: true,
      extensions: { EXT_color_buffer_float: {} },
    });
    const disposeSpy = vi.spyOn(THREE.WebGLRenderTarget.prototype, 'dispose');

    const pass = new GlowPass(renderer, true);
    expect(pass.isSupported()).toBe(true);
    expect(warnSpy).not.toHaveBeenCalled();

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera();
    const ok = pass.render(scene, cam, true);
    expect(ok).toBe(true);
    expect(renderer.toneMapping).toBe(THREE.NeutralToneMapping);
    expect(renderer.getRenderTarget()).toBeNull();
    // 1 scene pass + 1 bright pass + 2 blur passes + 1 composite pass = 5 draws
    expect((renderer.render as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBe(5);

    const beforeDisposeCount = disposeSpy.mock.calls.length;
    pass.dispose();
    expect(pass.isSupported()).toBe(false);
    // 4 pooled render targets (scene, bright, blurH, blurV) disposed
    expect(disposeSpy.mock.calls.length - beforeDisposeCount).toBe(4);

    warnSpy.mockRestore();
    disposeSpy.mockRestore();
  });

  test('falls back safely with a single console warning when extensions are unsupported', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { renderer } = createMockRenderer({
      isWebGL2: false,
      extensions: {},
    });

    const pass = new GlowPass(renderer, false);
    expect(pass.isSupported()).toBe(false);
    expect(pass.render(new THREE.Scene(), new THREE.PerspectiveCamera(), false)).toBe(false);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(errSpy).not.toHaveBeenCalled();
    pass.dispose();

    warnSpy.mockRestore();
    errSpy.mockRestore();
  });

  test('disables pass safely if rendering throws mid-frame and exposes per-map strength presets', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { renderer } = createMockRenderer({
      isWebGL2: true,
      extensions: { EXT_color_buffer_half_float: {} },
      throwOnRender: true,
    });

    const pass = new GlowPass(renderer, false);
    expect(pass.isSupported()).toBe(true);
    const rendered = pass.render(new THREE.Scene(), new THREE.PerspectiveCamera(), false);
    expect(rendered).toBe(false);
    expect(pass.isSupported()).toBe(false);
    expect(renderer.toneMapping).toBe(THREE.NeutralToneMapping);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    pass.dispose();

    const brightCfg = getGlowConfigForMap('alpine_rush');
    const darkCfg = getGlowConfigForMap('neon_metro');
    expect(brightCfg.strength).toBeLessThan(darkCfg.strength);
    expect(brightCfg.strength).toBeGreaterThanOrEqual(0.35);
    expect(darkCfg.strength).toBeLessThanOrEqual(0.6);

    warnSpy.mockRestore();
  });
});
