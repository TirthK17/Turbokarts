import * as THREE from 'three';

export interface PostProcessFrameParams {
  bloomEnabled: boolean;
  bloomThreshold: number;
  bloomIntensity: number;
  vignetteStrength: number;
  colorGradeStrength: number;
  speedEffect: number;
  damagePulse: number;
  reducedMotion: boolean;
  exposure: number;
}

const FULLSCREEN_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Half-resolution bright-pass extraction with soft knee threshold
const BRIGHT_PASS_FRAGMENT = `
  uniform sampler2D tDiffuse;
  uniform float uThreshold;
  varying vec2 vUv;

  void main() {
    vec3 col = texture2D(tDiffuse, vUv).rgb;
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float soft = clamp((lum - uThreshold + 0.14) / 0.28, 0.0, 1.0);
    float contrib = max(lum - uThreshold, 0.0) + soft * soft * 0.08;
    float scale = lum > 0.0001 ? contrib / lum : 0.0;
    gl_FragColor = vec4(col * clamp(scale, 0.0, 4.0), 1.0);
  }
`;

// Cheap 5-tap separable Gaussian blur (9-texel effective footprint via bilinear taps)
const BLUR_FRAGMENT = `
  uniform sampler2D tDiffuse;
  uniform vec2 uDirection;
  uniform vec2 uTexelSize;
  varying vec2 vUv;

  void main() {
    vec2 step1 = uDirection * uTexelSize * 1.38461538;
    vec2 step2 = uDirection * uTexelSize * 3.23076923;
    vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.22702703;
    sum += texture2D(tDiffuse, vUv + step1).rgb * 0.31621622;
    sum += texture2D(tDiffuse, vUv - step1).rgb * 0.31621622;
    sum += texture2D(tDiffuse, vUv + step2).rgb * 0.07027027;
    sum += texture2D(tDiffuse, vUv - step2).rgb * 0.07027027;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

// Final single composite pass: bloom additive, radial speed blur, subtle arcade colour grade,
// damage vignette pulse, edge vignette, exposure + ACES/Neutral-like tone mapping, and sRGB output.
const COMPOSITE_FRAGMENT = `
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform float uBloomIntensity;
  uniform float uVignette;
  uniform float uColorGrade;
  uniform float uSpeedEffect;
  uniform float uDamagePulse;
  uniform float uExposure;
  varying vec2 vUv;

  vec3 neutralToneMap(vec3 color) {
    const float startCompression = 0.8 - 0.04;
    const float desaturation = 0.15;
    float x = min(color.r, min(color.g, color.b));
    float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
    color -= offset;
    float peak = max(color.r, max(color.g, color.b));
    if (peak < startCompression) return color;
    const float d = 1.0 - startCompression;
    float newPeak = 1.0 - d * d / (peak + d - startCompression);
    color *= newPeak / peak;
    float g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
    return mix(color, vec3(newPeak), g);
  }

  void main() {
    vec2 centered = vUv - 0.5;
    float dist = length(centered);

    vec3 col;
    if (uSpeedEffect > 0.01) {
      float edgeFactor = smoothstep(0.24, 0.72, dist) * uSpeedEffect * 0.016;
      vec2 radial = normalize(centered + vec2(0.0001)) * edgeFactor;
      col = (
        texture2D(tScene, vUv).rgb * 0.5 +
        texture2D(tScene, vUv - radial).rgb * 0.3 +
        texture2D(tScene, vUv - radial * 2.0).rgb * 0.2
      );
    } else {
      col = texture2D(tScene, vUv).rgb;
    }

    if (uBloomIntensity > 0.001) {
      col += texture2D(tBloom, vUv).rgb * uBloomIntensity;
    }

    col *= uExposure;

    // Gentle arcade colour grading: subtle punch + crisp sky-blue shadow / warm mid balance
    if (uColorGrade > 0.01) {
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 saturated = mix(vec3(lum), col, 1.0 + 0.08 * uColorGrade);
      vec3 graded = mix(saturated, saturated * vec3(1.03, 1.01, 0.99), smoothstep(0.35, 0.95, lum) * 0.35);
      col = mix(col, graded, uColorGrade);
    }

    // Apply tone mapping ONCE at the end of post-processing
    col = neutralToneMap(max(col, vec3(0.0)));

    // Subtle edge vignette + damage pulse tint
    float vig = smoothstep(0.45, 0.95, dist);
    col *= 1.0 - vig * uVignette;

    if (uDamagePulse > 0.01) {
      float pulseMask = smoothstep(0.32, 0.85, dist) * uDamagePulse;
      col = mix(col, vec3(0.95, 0.14, 0.22), clamp(pulseMask * 0.52, 0.0, 0.55));
    }

    // Speed cyan edge sheen when turbo-boosting
    if (uSpeedEffect > 0.01) {
      float rimMask = smoothstep(0.44, 0.88, dist) * uSpeedEffect;
      col += vec3(0.06, 0.28, 0.36) * rimMask * 0.45;
    }

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export function createFullscreenTriangleGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]);
  const uvs = new Float32Array([0, 0, 2, 0, 0, 2]);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Minimal, low-overhead single-pass bloom + radial speed/damage composite pipeline.
 * Falls back cleanly with zero allocations or crashes if float targets are unavailable.
 */
export class LightweightPostProcessor {
  private readonly supported: boolean;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quadGeo: THREE.BufferGeometry;
  private readonly quadMesh: THREE.Mesh;

  private readonly brightMat: THREE.ShaderMaterial;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;

  private readonly sceneTarget: THREE.WebGLRenderTarget;
  private readonly bloomTargetA: THREE.WebGLRenderTarget;
  private readonly bloomTargetB: THREE.WebGLRenderTarget;

  private readonly texelSizeVec = new THREE.Vector2(1 / 640, 1 / 360);
  private width = 0;
  private height = 0;
  private failedRuntime = false;

  constructor(renderer: THREE.WebGLRenderer, width: number, height: number, enableMsaa: boolean) {
    this.quadGeo = createFullscreenTriangleGeometry();

    this.brightMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: BRIGHT_PASS_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: null },
        uThreshold: { value: 0.74 },
      },
    });

    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: BLUR_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: null },
        uDirection: { value: new THREE.Vector2(1, 0) },
        uTexelSize: { value: this.texelSizeVec },
      },
    });

    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: COMPOSITE_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        uBloomIntensity: { value: 0.55 },
        uVignette: { value: 0.16 },
        uColorGrade: { value: 1.0 },
        uSpeedEffect: { value: 0.0 },
        uDamagePulse: { value: 0.0 },
        uExposure: { value: 1.12 },
      },
    });

    this.quadMesh = new THREE.Mesh(this.quadGeo, this.compositeMat);
    this.quadMesh.frustumCulled = false;
    this.scene.add(this.quadMesh);

    const safeW = Math.max(2, Math.round(width));
    const safeH = Math.max(2, Math.round(height));
    const halfW = Math.max(2, Math.floor(safeW / 2));
    const halfH = Math.max(2, Math.floor(safeH / 2));

    let floatSupported = false;
    let isWebGL2 = false;
    try {
      const gl = renderer.getContext();
      isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
      floatSupported = isWebGL2
        ? Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
        : Boolean(gl.getExtension('OES_texture_half_float'));
    } catch {
      floatSupported = false;
    }

    const texType = floatSupported ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const msaaSamples = isWebGL2 && enableMsaa ? Math.min(4, renderer.capabilities.maxSamples || 0) : 0;

    this.sceneTarget = new THREE.WebGLRenderTarget(safeW, safeH, {
      type: texType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      samples: msaaSamples,
    });

    this.bloomTargetA = new THREE.WebGLRenderTarget(halfW, halfH, {
      type: texType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });

    this.bloomTargetB = new THREE.WebGLRenderTarget(halfW, halfH, {
      type: texType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });

    this.width = safeW;
    this.height = safeH;
    this.texelSizeVec.set(1 / halfW, 1 / halfH);
    this.supported = Boolean(this.sceneTarget && this.bloomTargetA && this.bloomTargetB);
  }

  isAvailable(): boolean {
    return this.supported && !this.failedRuntime;
  }

  resize(width: number, height: number): void {
    const safeW = Math.max(2, Math.round(width));
    const safeH = Math.max(2, Math.round(height));
    if (safeW === this.width && safeH === this.height) return;
    this.width = safeW;
    this.height = safeH;
    const halfW = Math.max(2, Math.floor(safeW / 2));
    const halfH = Math.max(2, Math.floor(safeH / 2));
    this.sceneTarget.setSize(safeW, safeH);
    this.bloomTargetA.setSize(halfW, halfH);
    this.bloomTargetB.setSize(halfW, halfH);
    this.texelSizeVec.set(1 / halfW, 1 / halfH);
  }

  render(
    renderer: THREE.WebGLRenderer,
    worldScene: THREE.Scene,
    worldCamera: THREE.Camera,
    params: PostProcessFrameParams
  ): boolean {
    if (!this.isAvailable()) return false;

    const prevTarget = renderer.getRenderTarget();
    const prevToneMapping = renderer.toneMapping;
    try {
      // Tone mapping happens once in the final composite pass
      renderer.toneMapping = THREE.NoToneMapping;

      renderer.setRenderTarget(this.sceneTarget);
      renderer.clear();
      renderer.render(worldScene, worldCamera);

      if (params.bloomEnabled && params.bloomIntensity > 0.001) {
        // Half-resolution bright-pass extract -> bloomTargetA
        this.brightMat.uniforms.tDiffuse!.value = this.sceneTarget.texture;
        this.brightMat.uniforms.uThreshold!.value = params.bloomThreshold;
        this.quadMesh.material = this.brightMat;
        renderer.setRenderTarget(this.bloomTargetA);
        renderer.clear();
        renderer.render(this.scene, this.camera);

        // Separable blur H -> bloomTargetB
        this.blurMat.uniforms.tDiffuse!.value = this.bloomTargetA.texture;
        (this.blurMat.uniforms.uDirection!.value as THREE.Vector2).set(1, 0);
        this.quadMesh.material = this.blurMat;
        renderer.setRenderTarget(this.bloomTargetB);
        renderer.clear();
        renderer.render(this.scene, this.camera);

        // Separable blur V -> bloomTargetA
        this.blurMat.uniforms.tDiffuse!.value = this.bloomTargetB.texture;
        (this.blurMat.uniforms.uDirection!.value as THREE.Vector2).set(0, 1);
        renderer.setRenderTarget(this.bloomTargetA);
        renderer.clear();
        renderer.render(this.scene, this.camera);
      }

      // Final screen composite
      this.compositeMat.uniforms.tScene!.value = this.sceneTarget.texture;
      this.compositeMat.uniforms.tBloom!.value = this.bloomTargetA.texture;
      this.compositeMat.uniforms.uBloomIntensity!.value = params.bloomEnabled ? params.bloomIntensity : 0;
      this.compositeMat.uniforms.uVignette!.value = params.vignetteStrength;
      this.compositeMat.uniforms.uColorGrade!.value = params.colorGradeStrength;
      this.compositeMat.uniforms.uSpeedEffect!.value = params.reducedMotion ? 0 : params.speedEffect;
      this.compositeMat.uniforms.uDamagePulse!.value = params.reducedMotion
        ? params.damagePulse * 0.25
        : params.damagePulse;
      this.compositeMat.uniforms.uExposure!.value = params.exposure;

      this.quadMesh.material = this.compositeMat;
      renderer.setRenderTarget(null);
      renderer.render(this.scene, this.camera);
      renderer.toneMapping = prevToneMapping;
      return true;
    } catch {
      renderer.setRenderTarget(prevTarget);
      renderer.toneMapping = prevToneMapping;
      this.failedRuntime = true;
      return false;
    }
  }

  dispose(): void {
    this.quadGeo.dispose();
    this.brightMat.dispose();
    this.blurMat.dispose();
    this.compositeMat.dispose();
    this.sceneTarget.dispose();
    this.bloomTargetA.dispose();
    this.bloomTargetB.dispose();
  }
}
