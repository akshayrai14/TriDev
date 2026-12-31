import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import type { Atmosphere } from './GhatWorld';

/**
 * The camera stage: ambient occlusion in contact corners, a restrained bloom on
 * water glints and lamps, then a film-style grade, vignette and antialiasing.
 * Everything is optional; when it is switched off the
 * engine draws the scene straight to the canvas as before.
 */

export interface GradeSettings {
  /** Shadow tint, added in display space. */
  lift: [number, number, number];
  /** Midtone shaping, applied as a power. */
  gamma: [number, number, number];
  /** Highlight tint, applied as a multiplier. */
  gain: [number, number, number];
  saturation: number;
  contrast: number;
  vignette: number;
  bloomStrength: number;
  bloomThreshold: number;
  exposure: number;
}

/**
 * Warm, hazy riverfront grades. Dawn keeps a cool shadow against a gold sun,
 * midday pulls saturation back so the stone reads as bleached, and evening
 * deepens the shadows and pushes highlights to lamplight amber.
 */
export const GRADES: Record<Atmosphere, GradeSettings> = {
  dawn: {
    lift: [0.002, 0.016, 0.034], gamma: [0.97, 1.01, 1.04], gain: [1.04, 1.005, 0.97],
    saturation: 1.09, contrast: 1.11, vignette: 0.24, bloomStrength: 0.16, bloomThreshold: 1.12, exposure: 0.93,
  },
  day: {
    lift: [0.008, 0.010, 0.016], gamma: [1.00, 1.00, 1.00], gain: [1.02, 1.01, 0.99],
    saturation: 1.13, contrast: 1.12, vignette: 0.18, bloomStrength: 0.14, bloomThreshold: 1.06, exposure: 0.94,
  },
  evening: {
    lift: [0.012, 0.018, 0.054], gamma: [0.97, 1.00, 1.08], gain: [1.05, 0.99, 1.02],
    saturation: 1.20, contrast: 1.12, vignette: 0.32, bloomStrength: 0.24, bloomThreshold: 1.0, exposure: 1.03,
  },
};

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    lift: { value: new THREE.Vector3() },
    gamma: { value: new THREE.Vector3(1, 1, 1) },
    gain: { value: new THREE.Vector3(1, 1, 1) },
    saturation: { value: 1 },
    contrast: { value: 1 },
    vignette: { value: 0.3 },
    tunnelRush: { value: 0 },
    grain: { value: 0.0 },
    time: { value: 0 },
  },
  vertexShader: `varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec3 lift; uniform vec3 gamma; uniform vec3 gain;
    uniform float saturation; uniform float contrast; uniform float vignette;
    uniform float tunnelRush; uniform float grain; uniform float time;
    varying vec2 vUv;

    void main() {
      vec2 centered = vUv - 0.5;
      float r = length(centered) * 1.41421356;
      vec3 color = texture2D(tDiffuse, vUv).rgb;
      // Stretch the passing lights radially, leaving the car and vanishing point sharp.
      if (tunnelRush > 0.0 && r > 0.32) {
        vec2 streak = centered * (0.012 * tunnelRush * smoothstep(0.32, 0.94, r));
        for (int i = 1; i <= 5; i++) color += texture2D(tDiffuse, vUv - streak * float(i)).rgb;
        color /= 6.0;
      }
      color = clamp(color + lift * (1.0 - color), 0.0, 1.0);
      color = pow(max(color, 0.0), 1.0 / max(gamma, vec3(0.001)));
      color *= gain;
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(luma), color, saturation);
      color = clamp((color - 0.5) * contrast + 0.5, 0.0, 1.0);
      color *= 1.0 - vignette * smoothstep(0.35, 1.25, r) ;

      if (grain > 0.0) {
        float noise = fract(sin(dot(vUv * 1024.0 + time, vec2(12.9898, 78.233))) * 43758.5453);
        color += (noise - 0.5) * grain * (1.2 - luma);
      }
      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    }`,
};

// Use the scene depth before the compositor reuses that buffer. The near
// subject stays crisp, including against highlights on the river.
const PortraitShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    lens: { value: new THREE.Vector2() },
    aspect: { value: 1 },
  },
  vertexShader: GradeShader.vertexShader,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 lens;
    uniform float aspect;
    varying vec2 vUv;

    float defocus(vec2 uv) {
      float depth = texture2D(tDepth, uv).r;
      return smoothstep(0.14, 0.78, 1.0 - mix(lens.x, lens.y, depth));
    }
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      float radius = defocus(vUv);
      if (radius > 0.015) {
        float weight = 1.0;
        for (int i = 0; i < 16; i++) {
          float a = float(i) * 2.39996323;
          vec2 offset = vec2(cos(a) / aspect, sin(a)) * sqrt(float(i) + 1.0) * radius * 0.00185;
          float w = smoothstep(0.0, 0.35, defocus(vUv + offset));
          color += texture2D(tDiffuse, vUv + offset) * w;
          weight += w;
        }
        color /= weight;
      }
      gl_FragColor = color;
    }`,
};

export type PostDetail = 'off' | 'basic' | 'full';

export class PostPipeline {
  private composer: EffectComposer;
  private render0: RenderPass;
  private portrait = new ShaderPass(PortraitShader);
  private ao: GTAOPass;
  private readonly aoBounds = new THREE.Box3();
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;
  private output: OutputPass;
  private smaa: SMAAPass;
  private detail: PostDetail = 'full';
  private elapsed = 0;

  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, private camera: THREE.PerspectiveCamera) {
    this.composer = new EffectComposer(renderer);
    // The scene is drawn with its depth kept as a texture, so the occlusion
    // pass reads it (and works out surface normals from it) rather than drawing
    // the whole scene a second time for a buffer of its own.
    for (const target of [this.composer.renderTarget1, this.composer.renderTarget2]) target.depthTexture = new THREE.DepthTexture(1, 1);
    this.render0 = new RenderPass(scene, camera);
    this.ao = new GTAOPass(scene, camera, 1, 1);
    this.ao.setGBuffer(this.composer.readBuffer.depthTexture ?? undefined);
    this.ao.blendIntensity = 0.62;
    this.ao.updateGtaoMaterial({ radius: 0.32, distanceExponent: 1.0, thickness: 0.6, scale: 1.0, samples: 12, screenSpaceRadius: false });
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.62, 0.74);
    this.output = new OutputPass();
    this.grade = new ShaderPass(GradeShader);
    this.smaa = new SMAAPass();
    this.composer.addPass(this.render0);
    this.composer.addPass(this.portrait);
    this.composer.addPass(this.ao);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.output);
    this.composer.addPass(this.grade);
    this.composer.addPass(this.smaa);
    this.setAtmosphere('dawn');
  }

  get enabled(): boolean {
    return this.detail !== 'off';
  }

  get level(): PostDetail {
    return this.detail;
  }

  /**
   * The buffer the next frame draws the scene into. Shaders are built for the
   * target they draw to (tone mapping and output colour are applied later,
   * by the output pass), so anything compiled ahead must be compiled against it.
   */
  get sceneTarget(): THREE.WebGLRenderTarget {
    return this.composer.readBuffer;
  }

  /** Grain is distracting when a visitor has asked for reduced motion. */
  setReducedMotion(reduced: boolean): void {
    this.grade.uniforms.grain.value = reduced ? 0 : 0.005;
  }

  setAtmosphere(atmosphere: Atmosphere): void {
    const grade = GRADES[atmosphere];
    this.grade.uniforms.lift.value.set(...grade.lift);
    this.grade.uniforms.gamma.value.set(...grade.gamma);
    this.grade.uniforms.gain.value.set(...grade.gain);
    this.grade.uniforms.saturation.value = grade.saturation;
    this.grade.uniforms.contrast.value = grade.contrast;
    this.grade.uniforms.vignette.value = grade.vignette;
    this.bloom.strength = grade.bloomStrength;
    this.bloom.threshold = grade.bloomThreshold;
  }

  setDetail(detail: PostDetail): void {
    this.detail = detail;
    this.ao.enabled = detail === 'full';
    // Canvas MSAA doesn't antialias the composer's offscreen scene.
    this.smaa.enabled = detail !== 'off';
    this.bloom.enabled = detail !== 'off';
  }

  setSize(width: number, height: number, pixelRatio = this.renderer.getPixelRatio()): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  render(dt: number, focus = 0, tunnelRush = 0): void {
    this.grade.uniforms.tunnelRush.value = tunnelRush;
    this.elapsed += dt;
    this.grade.uniforms.time.value = this.elapsed;
    const depth = this.composer.readBuffer.depthTexture;
    this.portrait.enabled = focus > 0 && this.detail === 'full';
    if (this.portrait.enabled) {
      this.portrait.uniforms.tDepth.value = depth;
      this.portrait.uniforms.lens.value.set(focus / this.camera.near, focus / this.camera.far);
      this.portrait.uniforms.aspect.value = this.camera.aspect;
    }
    if (this.ao.enabled) {
      if (depth && this.ao.depthTexture !== depth) this.ao.setGBuffer(depth);
      // Beyond the first bank the contact radius is subpixel. Sampling it
      // there darkens the silhouettes of already fogged buildings and trees.
      this.ao.setSceneClipBox(this.aoBounds.set(this.camera.position, this.camera.position).expandByScalar(108));
    }
    this.composer.render(dt);
  }

  dispose(): void {
    this.composer.dispose();
    this.portrait.dispose();
    this.ao.dispose();
    this.bloom.dispose();
    this.grade.dispose();
    this.output.dispose();
    this.smaa.dispose();
    this.renderer.setRenderTarget(null);
  }
}
