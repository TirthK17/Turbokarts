import * as THREE from 'three';
import type { MapId } from '@tka/shared';

const FULLSCREEN_POSITIONS = new Float32Array([
  -1, -1, 0,
  3, -1, 0,
  -1, 3, 0,
]);

const FULLSCREEN_UVS = new Float32Array([
  0, 0,
  2, 0,
  0, 2,
]);

const PASS_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BRIGHT_FRAG = `
  uniform sampler2D tDiffuse;
  uniform float uThreshold;
  uniform float uKnee;
  varying vec2 vUv;
  void main() {
    vec3 col = texture2D(tDiffuse, vUv).rgb;
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float peak = max(luma, max(col.r, max(col.g, col.b)) * 0.88);
    float rq = clamp(peak - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    float soft = (rq * rq) / (4.0 * max(0.0001, uKnee));
    float contrib = max(soft, peak - uThreshold) / max(peak, 0.0001);
    gl_FragColor = vec4(col * max(0.0, contrib), 1.0);
  }
`;

const BLUR_FRAG = `
  uniform sampler2D tDiffuse;
  uniform vec2 uDirection;
  varying vec2 vUv;
  void main() {
    vec2 off1 = uDirection * 1.3846153846;
    vec2 off2 = uDirection * 3.2307692308;
    vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.2270270270;
    sum += texture2D(tDiffuse, vUv + off1).rgb * 0.3162162162;
    sum += texture2D(tDiffuse, vUv - off1).rgb * 0.3162162162;
    sum += texture2D(tDiffuse, vUv + off2).rgb * 0.0702702703;
    sum += texture2D(tDiffuse, vUv - off2).rgb * 0.0702702703;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

const COMPOSITE_FRAG = `
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform float uStrength;
  varying vec2 vUv;
  void main() {
    vec4 base = texture2D(tScene, vUv);
    vec3 bloom = texture2D(tBloom, vUv).rgb;
    gl_FragColor = vec4(base.rgb + bloom * uStrength, base.a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface GlowMapConfig {
  strength: number;
  threshold: number;
}

export function getGlowConfigForMap(mapId: MapId | null): GlowMapConfig {
  if (mapId === 'neon_metro' || mapId === 'cosmic_circuit') {
    return { strength: 0.58, threshold: 0.86 };
  }
  if (mapId === 'ember_island') {
    return { strength: 0.48, threshold: 0.92 };
  }
  // Bright sunlit / pastel arenas use lower bloom strength and a higher threshold to avoid washout.
  return { strength: 0.36, threshold: 1.08 };
}

export function hasRequiredGlowExtensions(renderer: THREE.WebGLRenderer): boolean {
  const gl = renderer.getContext?.() as WebGLRenderingContext | WebGL2RenderingContext | null | undefined;
  const caps = renderer.capabilities as { isWebGL2?: boolean } | undefined;
  if (!gl || !caps) return false;
  if (caps.isWebGL2) {
    return Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  }
  return Boolean(gl.getExtension('OES_texture_half_float') && gl.getExtension('EXT_color_buffer_half_float'));
}

export class GlowPass {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quadGeo: THREE.BufferGeometry;
  private readonly quadMesh: THREE.Mesh;

  private readonly brightMat: THREE.ShaderMaterial;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;
  private readonly sizeVec = new THREE.Vector2();
  private readonly blurDir = new THREE.Vector2();

  private sceneTarget: THREE.WebGLRenderTarget | null = null;
  private brightTarget: THREE.WebGLRenderTarget | null = null;
  private blurTargetH: THREE.WebGLRenderTarget | null = null;
  private blurTargetV: THREE.WebGLRenderTarget | null = null;

  private targetW = 0;
  private targetH = 0;
  private targetSamples = 0;
  private supported = true;
  private warnedFallback = false;
  private disposed = false;
  lastDrawCalls = 0;
  lastTriangles = 0;
  private isSoftwareRenderer = false;

  strength = 0.45;
  threshold = 1.05;

  constructor(renderer: THREE.WebGLRenderer, antialiasing: boolean) {
    this.renderer = renderer;
    try {
      const gl = renderer.getContext?.() as WebGLRenderingContext | null | undefined;
      const infoExt = gl?.getExtension?.('WEBGL_debug_renderer_info');
      const rawName = infoExt && gl ? String(gl.getParameter(infoExt.UNMASKED_RENDERER_WEBGL)) : '';
      this.isSoftwareRenderer = /swiftshader|llvmpipe|software|basic render/i.test(rawName);
    } catch {
      this.isSoftwareRenderer = false;
    }

    this.quadGeo = new THREE.BufferGeometry();
    this.quadGeo.setAttribute('position', new THREE.BufferAttribute(FULLSCREEN_POSITIONS, 3));
    this.quadGeo.setAttribute('uv', new THREE.BufferAttribute(FULLSCREEN_UVS, 2));

    this.brightMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uThreshold: { value: this.threshold },
        uKnee: { value: 0.25 },
      },
      vertexShader: PASS_VERT,
      fragmentShader: BRIGHT_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uDirection: { value: this.blurDir },
      },
      vertexShader: PASS_VERT,
      fragmentShader: BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        uStrength: { value: this.strength },
      },
      vertexShader: PASS_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
    });

    this.quadMesh = new THREE.Mesh(this.quadGeo, this.brightMat);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);

    if (!hasRequiredGlowExtensions(renderer)) {
      this.disableWithWarning('WebGL float/half-float color buffer extension unsupported; using Low glow fallback.');
      return;
    }

    try {
      this.ensureTargets(antialiasing);
    } catch (err) {
      this.disableWithWarning(`GlowPass initialization failed (${String(err)}); using Low glow fallback.`);
    }
  }

  private disableWithWarning(message: string): void {
    this.supported = false;
    this.disposeTargets();
    if (!this.warnedFallback) {
      this.warnedFallback = true;
      console.warn(`[GlowPass] ${message}`);
    }
  }

  isSupported(): boolean {
    return this.supported && !this.disposed;
  }

  setStrengthAndThreshold(strength: number, threshold: number): void {
    this.strength = strength;
    this.threshold = threshold;
  }

  private ensureTargets(antialiasing: boolean): void {
    this.renderer.getDrawingBufferSize(this.sizeVec);
    const w = Math.max(2, Math.floor(this.sizeVec.x));
    const h = Math.max(2, Math.floor(this.sizeVec.y));
    const pr = this.renderer.getPixelRatio?.() ?? 1;
    const maxSamples = Math.min(2, (this.renderer.capabilities as { maxSamples?: number }).maxSamples ?? 0);
    const desiredSamples =
      antialiasing && this.renderer.capabilities.isWebGL2 && !this.isSoftwareRenderer && pr < 1.2
        ? maxSamples
        : 0;

    if (
      this.sceneTarget &&
      this.targetW === w &&
      this.targetH === h &&
      this.targetSamples === desiredSamples
    ) {
      return;
    }

    this.disposeTargets();
    this.targetW = w;
    this.targetH = h;
    this.targetSamples = desiredSamples;

    const halfW = Math.max(1, Math.floor(w * 0.5));
    const halfH = Math.max(1, Math.floor(h * 0.5));
    const quarterW = Math.max(1, Math.floor(w * 0.25));
    const quarterH = Math.max(1, Math.floor(h * 0.25));

    this.sceneTarget = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      samples: desiredSamples,
    });

    this.brightTarget = new THREE.WebGLRenderTarget(halfW, halfH, {
      type: THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });

    this.blurTargetH = new THREE.WebGLRenderTarget(quarterW, quarterH, {
      type: THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });

    this.blurTargetV = new THREE.WebGLRenderTarget(quarterW, quarterH, {
      type: THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
  }

  render(scene: THREE.Scene, camera: THREE.Camera, antialiasing: boolean): boolean {
    if (!this.supported || this.disposed) return false;
    const prevTarget = this.renderer.getRenderTarget();
    const prevToneMapping = this.renderer.toneMapping;

    try {
      this.ensureTargets(antialiasing);
      if (!this.sceneTarget || !this.brightTarget || !this.blurTargetH || !this.blurTargetV) {
        return false;
      }

      // 1. Render scene into linear target with tone mapping deferred to composite
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.renderer.setRenderTarget(this.sceneTarget);
      this.renderer.render(scene, camera);
      let totalCalls = this.renderer.info?.render?.calls ?? 0;
      let totalTriangles = this.renderer.info?.render?.triangles ?? 0;

      if (this.strength > 0.001) {
        // 2. Half-res bright pass threshold
        this.brightMat.uniforms.tDiffuse!.value = this.sceneTarget.texture;
        this.brightMat.uniforms.uThreshold!.value = this.threshold;
        this.quadMesh.material = this.brightMat;
        this.renderer.setRenderTarget(this.brightTarget);
        this.renderer.render(this.quadScene, this.quadCamera);
        totalCalls += this.renderer.info?.render?.calls ?? 0;
        totalTriangles += this.renderer.info?.render?.triangles ?? 0;

        // 3. Quarter-res separable horizontal blur
        this.blurMat.uniforms.tDiffuse!.value = this.brightTarget.texture;
        this.blurDir.set(1 / Math.max(1, this.blurTargetH.width), 0);
        this.quadMesh.material = this.blurMat;
        this.renderer.setRenderTarget(this.blurTargetH);
        this.renderer.render(this.quadScene, this.quadCamera);
        totalCalls += this.renderer.info?.render?.calls ?? 0;
        totalTriangles += this.renderer.info?.render?.triangles ?? 0;

        // 4. Quarter-res separable vertical blur
        this.blurMat.uniforms.tDiffuse!.value = this.blurTargetH.texture;
        this.blurDir.set(0, 1 / Math.max(1, this.blurTargetV.height));
        this.renderer.setRenderTarget(this.blurTargetV);
        this.renderer.render(this.quadScene, this.quadCamera);
        totalCalls += this.renderer.info?.render?.calls ?? 0;
        totalTriangles += this.renderer.info?.render?.triangles ?? 0;
      }

      // 5. Composite to screen with tone mapping applied once
      this.renderer.toneMapping = prevToneMapping;
      this.compositeMat.uniforms.tScene!.value = this.sceneTarget.texture;
      this.compositeMat.uniforms.tBloom!.value = this.blurTargetV.texture;
      this.compositeMat.uniforms.uStrength!.value = this.strength;
      this.quadMesh.material = this.compositeMat;
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.quadScene, this.quadCamera);
      totalCalls += this.renderer.info?.render?.calls ?? 0;
      totalTriangles += this.renderer.info?.render?.triangles ?? 0;
      this.lastDrawCalls = totalCalls;
      this.lastTriangles = totalTriangles;
      return true;
    } catch (err) {
      this.disableWithWarning(`GlowPass render failed (${String(err)}); disabling post-processing.`);
      return false;
    } finally {
      this.renderer.toneMapping = prevToneMapping;
      this.renderer.setRenderTarget(prevTarget);
    }
  }

  private disposeTargets(): void {
    this.sceneTarget?.dispose();
    this.brightTarget?.dispose();
    this.blurTargetH?.dispose();
    this.blurTargetV?.dispose();
    this.sceneTarget = this.brightTarget = this.blurTargetH = this.blurTargetV = null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.disposeTargets();
    this.quadGeo.dispose();
    this.brightMat.dispose();
    this.blurMat.dispose();
    this.compositeMat.dispose();
  }
}
