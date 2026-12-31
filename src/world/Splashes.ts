import * as THREE from 'three';
import { surfaceNoise } from './geometry';
import { MAX_WAKES, waveShader } from './waterMath';

/**
 * Every splash has its own recipe, so walking in, running in the shallows,
 * each stroke, a dive and a feet-first jump all read differently.
 */
export type SplashKind = 'step' | 'run' | 'wade' | 'stroke' | 'kick' | 'tread' | 'dive' | 'jump' | 'land'
  | 'surface' | 'submerge' | 'bubbles' | 'drip' | 'steam' | 'pour' | 'shards' | 'sand' | 'skid' | 'boat'
  | 'plop' | 'churn' | 'breach' | 'slam' | 'cascade';

/** The moving river surface; `WaveField` provides it. */
export interface SurfaceField {
  readonly time: number;
  readonly uniforms: readonly THREE.Vector4[];
  height(x: number, z: number): number;
}

// SPLASH dies falling back through the water it left; GROUND bounces and rests;
// FLOAT rides the swell; DROP dies on whatever it lands on.
const SPLASH = 1;
const GROUND = 2;
const FLOAT = 4;
const DROP = 8;
const STRIDE = 12;
const PARTICLE_ATTRIBUTES = ['position', 'size', 'alpha', 'tint'] as const;
const RING_CAPACITY = 28;
const DELAY_CAPACITY = 8;

const SPRAY = new THREE.Color('#dfe3dc');
const MIST = new THREE.Color('#eef0ea');
const FOAM = new THREE.Color('#f4f3ec');
const MURK = new THREE.Color('#b7b59f');
const STEAM = new THREE.Color('#f3efe6');
const CHAI = new THREE.Color('#b27b4a');
const CLAY = new THREE.Color('#9b4b2b');
const DUST = new THREE.Color('#c9b28c');

interface Burst {
  count: number;
  speed: readonly [number, number];
  /** Elevation above the horizon, radians. */
  up: readonly [number, number];
  /** Preferred horizontal heading; zero spreads all the way round. */
  dirX?: number;
  dirZ?: number;
  spread?: number;
  /** Particles start on a ring this wide and fly outward from it. */
  radius?: number;
  lift?: number;
  size: readonly [number, number];
  life: readonly [number, number];
  alpha: number;
  color: THREE.Color;
  gravity: number;
  drag: number;
  flags: number;
}

const random = (min: number, max: number) => min + Math.random() * (max - min);

export class Splashes {
  readonly root = new THREE.Group();
  private geometry = new THREE.BufferGeometry();
  private material: THREE.ShaderMaterial;
  private points: THREE.Points;
  private position: Float32Array;
  private size: Float32Array;
  private alpha: Float32Array;
  private tint: Float32Array;
  private state: Float32Array;
  private count = 0;
  private ringGeometry = new THREE.InstancedBufferGeometry();
  private ringMaterial: THREE.ShaderMaterial;
  private ringMesh: THREE.Mesh;
  private ringData: Float32Array;
  private ringLook: Float32Array;
  private ringState = new Float32Array(RING_CAPACITY * 6);
  private rings = 0;
  private delayed: { kind: SplashKind; x: number; y: number; z: number; strength: number; at: number }[] = [];
  private shadow: THREE.Mesh;
  private shadowMaterial: THREE.ShaderMaterial;
  private clock = 0;

  constructor(private readonly capacity = 900) {
    this.position = new Float32Array(capacity * 3);
    this.size = new Float32Array(capacity);
    this.alpha = new Float32Array(capacity);
    this.tint = new Float32Array(capacity * 3);
    this.state = new Float32Array(capacity * STRIDE);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.position, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('tint', new THREE.BufferAttribute(this.tint, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { pixelScale: { value: 600 } }]),
      vertexShader: /* glsl */`
        attribute float size;
        attribute float alpha;
        attribute vec3 tint;
        uniform float pixelScale;
        varying float vAlpha;
        varying vec3 vTint;
        varying float vSquash;
        varying float vMist;
        #include <fog_pars_vertex>
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = clamp(abs(size) * pixelScale / max(0.2, -mvPosition.z), 0.0, 96.0);
          // Negative sizes mark foam lying on the water: it foreshortens with the viewing angle.
          vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          float lying = abs(dot(normalize(-mvPosition.xyz), up));
          vSquash = size < 0.0 ? clamp(lying, 0.16, 1.0) : 0.0;
          vMist = smoothstep(0.1, 0.43, size);
          vAlpha = alpha;
          vTint = tint;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */`
        varying float vAlpha;
        varying vec3 vTint;
        varying float vSquash;
        varying float vMist;
        ${surfaceNoise}
        #include <fog_pars_fragment>
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float lying = step(0.001, vSquash);
          p.y /= mix(1.0, vSquash, lying);
          float r = dot(p, p);
          if (r > 1.0 || vAlpha < 0.004) discard;
          // A lit upper edge makes each droplet read as a bead of water, not a flat dot; foam stays matte and soft.
          float bead = mix(0.86 + 0.22 * clamp(-p.y, 0.0, 1.0), 1.0, lying);
          float edge = mix(1.0 - smoothstep(0.3, 1.0, r), (1.0 - smoothstep(0.0, 1.0, r)) * (0.55 + 0.45 * smoothstep(0.0, 0.5, r)), lying);
          // Drifting dust and mist disperse in wisps; keep the smaller droplets sharp.
          if (vMist > 0.0) {
            vec2 uv = p * vec2(2.6, 3.9) + vTint.rg * 143.0;
            float density = 0.74 * weatherNoise(uv) + 0.26 * weatherNoise(uv * 3.7);
            edge = mix(edge, (1.0 - r) * (1.0 - r) * smoothstep(0.1, 0.8, density), vMist);
          }
          gl_FragColor = vec4(vTint * bead, vAlpha * edge);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
      transparent: true, depthWrite: false, fog: true,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.name = 'Splash spray';
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;

    const quad = new THREE.PlaneGeometry(2, 2, 8, 8);
    quad.rotateX(-Math.PI / 2);
    this.ringGeometry.setIndex(quad.index);
    this.ringGeometry.setAttribute('position', quad.getAttribute('position'));
    this.ringData = new Float32Array(RING_CAPACITY * 4);
    this.ringLook = new Float32Array(RING_CAPACITY * 4);
    this.ringGeometry.setAttribute('ring', new THREE.InstancedBufferAttribute(this.ringData, 4).setUsage(THREE.DynamicDrawUsage));
    this.ringGeometry.setAttribute('look', new THREE.InstancedBufferAttribute(this.ringLook, 4).setUsage(THREE.DynamicDrawUsage));
    this.ringGeometry.instanceCount = 0;
    this.ringMaterial = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        foam: { value: FOAM.clone() }, time: { value: 0 },
        wakes: { value: Array.from({ length: MAX_WAKES }, () => new THREE.Vector4(0, 0, -100, 0)) },
      }]),
      vertexShader: /* glsl */`
        ${waveShader}
        attribute vec4 ring;
        attribute vec4 look;
        varying vec2 vUv;
        varying vec4 vLook;
        #include <fog_pars_vertex>
        void main() {
          vUv = position.xz;
          vLook = look;
          // Rings lie on the moving river, so the swell and boat wakes carry them.
          vec3 world = position * ring.w + ring.xyz;
          world.y = waterHeight(world.xz) + 0.03;
          vec4 mvPosition = viewMatrix * vec4(world, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 foam;
        varying vec2 vUv;
        varying vec4 vLook;
        #include <fog_pars_fragment>
        void main() {
          float d = length(vUv);
          if (d > 1.0) discard;
          float w = max(0.02, vLook.y);
          float edge = smoothstep(1.0 - w, 1.0 - w * 0.45, d) * (1.0 - smoothstep(1.0 - w * 0.45, 1.0, d));
          float a = atan(vUv.y, vUv.x);
          float broken = 0.6 + 0.4 * sin(a * 11.0 + vLook.w * 6.3) * sin(a * 4.0 - vLook.w * 3.1 + d * 9.0);
          float lace = 0.5 + 0.5 * sin(d * 27.0 + a * 5.0 + vLook.w * 13.0) * sin(a * 7.0 - d * 11.0);
          float fill = vLook.z * (1.0 - smoothstep(0.1, 1.0, d)) * lace;
          gl_FragColor = vec4(foam, vLook.x * clamp(max(edge * broken, fill * 0.7), 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
      transparent: true, depthWrite: false, fog: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.ringMesh = new THREE.Mesh(this.ringGeometry, this.ringMaterial);
    this.ringMesh.name = 'Splash rings';
    this.ringMesh.frustumCulled = false;
    this.ringMesh.renderOrder = 2;

    // Soft contact under the player's feet.
    const shadowQuad = new THREE.PlaneGeometry(1, 1);
    shadowQuad.rotateX(-Math.PI / 2);
    this.shadowMaterial = new THREE.ShaderMaterial({
      uniforms: { amount: { value: 0 } },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() { vUv = position.xz * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform float amount;
        varying vec2 vUv;
        void main() {
          float d = dot(vUv, vUv);
          gl_FragColor = vec4(0.07, 0.08, 0.06, amount * (1.0 - smoothstep(0.1, 1.0, d)));
        }`,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    this.shadow = new THREE.Mesh(shadowQuad, this.shadowMaterial);
    this.shadow.name = 'Player contact shadow';
    this.shadow.frustumCulled = false;
    this.shadow.visible = false;
    this.shadow.renderOrder = 1;
    this.root.add(this.shadow, this.ringMesh, this.points);
    this.root.matrixAutoUpdate = false;
  }

  get live(): { particles: number; rings: number } {
    return { particles: this.count, rings: this.rings };
  }

  /** Throws water, foam, steam or clay for one event. `strength` scales roughly with impact energy. */
  emit(kind: SplashKind, x: number, y: number, z: number, strength = 1, dirX = 0, dirZ = 0): void {
    if (![x, y, z, strength, dirX, dirZ].every(Number.isFinite)) return;
    const s = THREE.MathUtils.clamp(strength, 0, 2);
    switch (kind) {
      case 'step':
        // A foot breaking the surface kicks a little spray ahead and leaves a ring.
        this.burst(x, y, z, { count: Math.round(3 + 9 * s), speed: [0.4, 0.9 + 1.2 * s], up: [0.8, 1.35], dirX, dirZ, spread: 1.2,
          radius: 0.05, size: [0.03, 0.014], life: [0.3, 0.65], alpha: 0.85, color: SPRAY, gravity: 1, drag: 0.8, flags: SPLASH });
        this.ring(x, y, z, 0.06, 0.3 + 0.45 * s, 1.2, 0.35 + 0.35 * s, 0.3, 0.15);
        break;
      case 'run':
        // Sprinting through the shallows throws sheets of water forward and to the sides.
        this.burst(x, y, z, { count: Math.round(12 + 16 * s), speed: [1.2, 2.2 + 1.6 * s], up: [0.55, 1.2], dirX, dirZ, spread: 1.5,
          radius: 0.08, size: [0.035, 0.014], life: [0.4, 0.8], alpha: 0.9, color: SPRAY, gravity: 1, drag: 0.6, flags: SPLASH });
        this.burst(x, y, z, { count: 4, speed: [0.5, 1.1], up: [0.4, 0.9], dirX, dirZ, spread: 1.4, lift: 0.1,
          size: [0.14, 0.34], life: [0.5, 0.9], alpha: 0.2, color: MIST, gravity: 0.15, drag: 2.4, flags: 0 });
        this.ring(x, y, z, 0.1, 0.55 + 0.5 * s, 1.1, 0.5, 0.3, 0.3);
        break;
      case 'wade':
        // The bow wave a body pushes up when walking waist-deep.
        this.burst(x, y, z, { count: Math.round(2 + 5 * s), speed: [0.25, 0.7], up: [0.5, 1.1], dirX, dirZ, spread: 0.9,
          radius: 0.16, size: [0.026, 0.012], life: [0.25, 0.5], alpha: 0.75, color: SPRAY, gravity: 1, drag: 0.8, flags: SPLASH });
        this.foam(x, y, z, Math.round(2 + 4 * s), 0.22, 1.6);
        break;
      case 'stroke':
        this.burst(x, y, z, { count: Math.round(5 + 12 * s), speed: [0.5, 1 + 1.4 * s], up: [0.9, 1.4], dirX, dirZ, spread: 1.6,
          radius: 0.06, size: [0.03, 0.013], life: [0.3, 0.6], alpha: 0.85, color: SPRAY, gravity: 1, drag: 0.7, flags: SPLASH });
        this.ring(x, y, z, 0.08, 0.45 + 0.3 * s, 1.3, 0.4, 0.28, 0.25);
        break;
      case 'kick':
        // Whitewater boils behind the feet.
        this.burst(x, y, z, { count: Math.round(6 + 12 * s), speed: [0.4, 0.9 + s], up: [0.7, 1.45], dirX, dirZ, spread: 2.4,
          radius: 0.12, size: [0.028, 0.012], life: [0.25, 0.5], alpha: 0.8, color: SPRAY, gravity: 1, drag: 0.9, flags: SPLASH });
        this.foam(x, y, z, Math.round(3 + 5 * s), 0.3, 2.2);
        break;
      case 'tread':
        this.ring(x, y, z, 0.18, 0.6, 1.8, 0.22, 0.22, 0);
        break;
      case 'dive':
        // A clean head-first entry: a tight crown, a rip of bubbles, then a slender jet.
        this.burst(x, y, z, { count: Math.round(14 + 18 * s), speed: [1.2, 1.8 + 1.2 * s], up: [1.05, 1.4], radius: 0.14,
          size: [0.034, 0.014], life: [0.45, 0.8], alpha: 0.9, color: SPRAY, gravity: 1, drag: 0.5, flags: SPLASH });
        this.foam(x, y, z, 14, 0.35, 3.5);
        this.ring(x, y, z, 0.15, 1.1 + 0.4 * s, 1.6, 0.6, 0.24, 0.7);
        this.later('boat', x, y, z, 0.35 * s, 0.26);
        break;
      case 'jump':
      case 'land': {
        // Feet first is a blunt entry: a tall crown sheet, mist, and a thick column rebounding after it.
        const big = kind === 'jump' ? 1 : 0.55;
        this.burst(x, y, z, { count: Math.round((40 + 55 * s) * big), speed: [1.6 + 0.8 * s, 2.6 + 2.2 * s], up: [0.85, 1.3], radius: 0.3,
          size: [0.045, 0.016], life: [0.6, 1.15], alpha: 0.95, color: SPRAY, gravity: 1, drag: 0.35, flags: SPLASH });
        this.burst(x, y, z, { count: Math.round((10 + 12 * s) * big), speed: [0.6, 1.4 + s], up: [0.3, 0.9], radius: 0.35, lift: 0.15,
          size: [0.22, 0.6], life: [0.9, 1.6], alpha: 0.22, color: MIST, gravity: 0.12, drag: 2.2, flags: 0 });
        this.foam(x, y, z, Math.round(22 * big), 0.5, 5.5);
        this.ring(x, y, z, 0.3, 1.5 + 0.8 * s, 1.5, 0.75, 0.2, 1);
        this.ring(x, y, z, 0.2, 2.4 + 1.2 * s, 2.6, 0.45, 0.12, 0);
        if (kind === 'jump') this.later('boat', x, y, z, 0.8 * s, 0.2);
        break;
      }
      case 'boat':
        // The rebound column (Worthington jet) once the entry cavity collapses.
        this.burst(x, y, z, { count: Math.round(8 + 16 * s), speed: [1.4 + 1.2 * s, 2.2 + 2.6 * s], up: [1.38, 1.55], radius: 0.05,
          size: [0.05, 0.02], life: [0.5, 1], alpha: 0.95, color: SPRAY, gravity: 1, drag: 0.3, flags: SPLASH });
        break;
      case 'surface':
        // Water sheets off the head and shoulders on coming up for air.
        this.burst(x, y, z, { count: Math.round(10 + 14 * s), speed: [0.6, 1.2 + s], up: [0.9, 1.45], radius: 0.18,
          size: [0.03, 0.012], life: [0.35, 0.7], alpha: 0.85, color: SPRAY, gravity: 1, drag: 0.7, flags: SPLASH });
        this.ring(x, y, z, 0.2, 1 + 0.4 * s, 1.8, 0.55, 0.25, 0.5);
        break;
      case 'submerge':
        // Legs tip up and kick once as a duck dive goes under.
        this.burst(x, y, z, { count: Math.round(14 + 12 * s), speed: [0.8, 1.6 + s], up: [1, 1.45], dirX, dirZ, spread: 2,
          radius: 0.2, size: [0.034, 0.014], life: [0.4, 0.75], alpha: 0.88, color: SPRAY, gravity: 1, drag: 0.6, flags: SPLASH });
        this.foam(x, y, z, 10, 0.35, 3);
        this.ring(x, y, z, 0.25, 1.2, 1.7, 0.5, 0.25, 0.6);
        break;
      case 'bubbles':
        // Breath rising from a swimmer below, popping at the surface.
        this.foam(x, y, z, Math.round(2 + 4 * s), 0.18, 1.1);
        if (Math.random() < 0.35 * s) this.ring(x + random(-0.2, 0.2), y, z + random(-0.2, 0.2), 0.03, 0.2, 0.7, 0.35, 0.35, 0);
        break;
      case 'drip':
        this.burst(x, y, z, { count: Math.max(1, Math.round(s * 2)), speed: [0, 0.12], up: [-1.5, -1.2], radius: 0.12,
          size: [0.022, 0.018], life: [0.8, 1.2], alpha: 0.7, color: SPRAY, gravity: 1, drag: 0.2, flags: DROP });
        break;
      case 'steam':
        this.burst(x, y, z, { count: Math.max(1, Math.round(2 * s)), speed: [0.03, 0.1], up: [1.2, 1.55], radius: 0.02,
          size: [0.035, 0.16], life: [1.1, 1.9], alpha: 0.2, color: STEAM, gravity: -0.012, drag: 0.8, flags: 0 });
        break;
      case 'pour':
        // A chaiwala pours from a height to froth the tea; `dir` is the drop toward the cup.
        this.burst(x, y, z, { count: 3, speed: [0.25, 0.4], up: [-0.4, -0.2], dirX, dirZ, spread: 0.05,
          size: [0.022, 0.02], life: [0.3, 0.4], alpha: 0.95, color: CHAI, gravity: 1, drag: 0, flags: 0 });
        break;
      case 'sand':
        this.burst(x, y, z, { count: 52, speed: [2.2, 6.5], up: [0.18, 0.97], radius: 1.45, lift: 0.38,
          size: [0.58, 2.2], life: [0.72, 1.45], alpha: 0.35, color: DUST, gravity: 0.06, drag: 2.4, flags: 0 });
        break;
      case 'skid':
        this.burst(x, y, z, { count: Math.round(12 * s), speed: [1.1, 4.2], up: [0.14, 0.68], dirX, dirZ, spread: 0.85,
          radius: 0.15, lift: 0.13, size: [0.29, 1.83], life: [0.7, 1.5], alpha: 0.34, color: DUST, gravity: 0.035, drag: 1.85, flags: 0 });
        this.burst(x, y, z, { count: Math.round(7 * s), speed: [2.4, 6.6], up: [0.1, 0.6], dirX, dirZ, spread: 0.7,
          size: [0.026, 0.012], life: [0.25, 0.6], alpha: 0.88, color: DUST, gravity: 1, drag: 0.8, flags: GROUND });
        break;
      case 'shards':
        // A kulhad is meant to be dashed on the ground after one use; it goes back to the earth.
        this.burst(x, y, z, { count: Math.round(11 * s), speed: [0.8, 1.2 + 0.9 * s], up: [0.35, 1.1], radius: 0.03 * s,
          size: [0.04 * s, 0.035 * s], life: [2.4, 3.4], alpha: 1, color: CLAY, gravity: 1, drag: 0.4, flags: GROUND });
        this.burst(x, y, z, { count: Math.round(6 * s), speed: [0.2, 0.5 * s], up: [0.2, 0.8], radius: 0.05 * s, lift: 0.02,
          size: [0.08 * s, 0.28 * s], life: [0.7, 1.1], alpha: 0.28, color: DUST, gravity: 0.05, drag: 2.5, flags: 0 });
        break;
      case 'plop':
        // A small bottle going in: a neat crown, one ring and a little rebound jet.
        this.burst(x, y, z, { count: Math.round(9 + 9 * s), speed: [0.7, 1.2 + 0.8 * s], up: [1.1, 1.45], radius: 0.05,
          size: [0.028, 0.012], life: [0.35, 0.6], alpha: 0.9, color: SPRAY, gravity: 1, drag: 0.6, flags: SPLASH });
        this.ring(x, y, z, 0.05, 0.55 + 0.3 * s, 1.5, 0.55, 0.25, 0.35);
        this.later('boat', x, y, z, 0.2 * s, 0.17);
        break;
      case 'churn':
        // The river boiling over something huge coming up from below.
        this.foam(x, y, z, Math.round(5 + 6 * s), 1.4 + 1.3 * s, 3.4);
        this.burst(x, y, z, { count: Math.round(5 + 9 * s), speed: [0.5, 1.1 + 1.3 * s], up: [1.15, 1.5], radius: 0.7 + 0.5 * s,
          size: [0.06, 0.03], life: [0.5, 0.9], alpha: 0.85, color: SPRAY, gravity: 1, drag: 0.6, flags: SPLASH });
        this.ring(x, y, z, 0.3, 2.2 + 2.4 * s, 2.3, 0.42, 0.3, 0.55);
        break;
      case 'breach':
        // A mast or a hull tearing up through the surface: a tall column, heavy mist and a spreading foam ring.
        this.burst(x, y, z, { count: Math.round(26 + 36 * s), speed: [2.6 + 2 * s, 5 + 4.5 * s], up: [1.22, 1.52], radius: 0.5 + 0.8 * s,
          size: [0.085, 0.04], life: [0.9, 1.6], alpha: 0.95, color: SPRAY, gravity: 1, drag: 0.25, flags: SPLASH });
        this.burst(x, y, z, { count: Math.round(6 + 7 * s), speed: [0.7, 1.8 + s], up: [0.45, 1.2], radius: 0.9 + s, lift: 0.5,
          size: [0.7, 2.4], life: [1.6, 2.8], alpha: 0.2, color: MIST, gravity: 0.06, drag: 1.6, flags: 0 });
        this.foam(x, y, z, Math.round(10 + 8 * s), 1.8 + 2 * s, 6);
        this.ring(x, y, z, 0.5, 4.5 + 4 * s, 3, 0.65, 0.18, 0.8);
        break;
      case 'slam':
        // A hull crashing back down throws a sheet of water outward along `dir`.
        this.burst(x, y, z, { count: Math.round(40 + 40 * s), speed: [2.6 + 2 * s, 6 + 4.5 * s], up: [0.55, 1.15], dirX, dirZ, spread: 0.85,
          radius: 1.1, size: [0.1, 0.05], life: [1, 1.8], alpha: 0.95, color: SPRAY, gravity: 1, drag: 0.3, flags: SPLASH });
        this.burst(x, y, z, { count: Math.round(7 + 7 * s), speed: [1.4, 3.2 + s], up: [0.3, 0.9], dirX, dirZ, spread: 1.1,
          radius: 1.4, lift: 0.6, size: [0.9, 3], life: [1.8, 3.2], alpha: 0.22, color: MIST, gravity: 0.05, drag: 1.4, flags: 0 });
        this.foam(x, y, z, Math.round(12 + 10 * s), 2.8, 8);
        break;
      case 'cascade':
        // Water sheeting off a deck edge, a yard or a gunport and falling back to the river.
        this.burst(x, y, z, { count: Math.max(1, Math.round(2 + 4 * s)), speed: [0.2, 1.1], up: [-0.4, 0.35], dirX, dirZ, spread: 0.7,
          radius: 0.35, size: [0.07, 0.05], life: [0.7, 1.3], alpha: 0.85, color: SPRAY, gravity: 1, drag: 0.25, flags: DROP });
        break;
    }
  }

  carPlunge(x: number, y: number, z: number, drift: number): void {
    this.emit('breach', x + 0.4, y, z, 1.45);
    this.emit('slam', x - 0.8, y, z, 1.25, -1, drift);
    // The bonnet splits a dense white sheet below the higher, finer spray.
    for (const side of [-1, 1]) {
      this.burst(x - 0.9, y, z + side * 0.72, { count: 112, speed: [2.8, 7.3], up: [0.76, 1.43],
        dirX: -0.85, dirZ: side + drift * 0.5, spread: 0.77, radius: 0.62, size: [0.56, 0.18],
        life: [0.58, 1.24], alpha: 0.9, color: FOAM, gravity: 1, drag: 0.55, flags: SPLASH });
    }
  }

  setShadow(x: number, y: number, z: number, yaw: number, amount: number, width = 0.75, length = 1.9): void {
    this.shadow.visible = amount > 0.01;
    if (!this.shadow.visible) return;
    this.shadow.position.set(x, y + 0.012, z);
    this.shadow.rotation.set(0, yaw, 0);
    this.shadow.scale.set(width, 1, length);
    this.shadowMaterial.uniforms.amount.value = Math.min(0.42, amount * 0.42);
  }

  /**
   * Advances every particle and ring. `floorAt` is the top of whatever is
   * underfoot - ground, a step or the water - where drips and shards stop.
   */
  update(dt: number, camera: THREE.PerspectiveCamera, viewportHeight: number,
    floorAt: (x: number, z: number) => number, waves: SurfaceField | null): void {
    this.material.uniforms.pixelScale.value = viewportHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    if (waves) {
      this.ringMaterial.uniforms.time.value = waves.time;
      this.ringMaterial.uniforms.wakes.value = waves.uniforms;
    }
    this.clock += dt;
    for (let i = this.delayed.length - 1; i >= 0; i--) {
      const pending = this.delayed[i];
      if (pending.at > this.clock) continue;
      this.delayed.splice(i, 1);
      this.emit(pending.kind, pending.x, pending.y, pending.z, pending.strength);
    }
    this.advanceParticles(dt, floorAt, waves);
    this.advanceRings(dt);
  }

  private advanceParticles(dt: number, floorAt: (x: number, z: number) => number, waves: SurfaceField | null): void {
    const p = this.position;
    const st = this.state;
    for (let i = 0; i < this.count;) {
      const s = i * STRIDE;
      st[s + 3] += dt;
      const t = st[s + 3] / st[s + 4];
      if (t >= 1) { this.kill(i); continue; }
      const flags = st[s + 10];
      const fade = Math.exp(-st[s + 9] * dt);
      st[s] *= fade;
      st[s + 2] *= fade;
      st[s + 1] = st[s + 1] * fade - 9.81 * st[s + 8] * dt;
      const k = i * 3;
      p[k] += st[s] * dt;
      p[k + 1] += st[s + 1] * dt;
      p[k + 2] += st[s + 2] * dt;
      if (flags & FLOAT) {
        // Foam rides the swell and drifts off with the current.
        p[k] += 0.03 * dt;
        p[k + 2] -= 0.08 * dt;
        p[k + 1] = (waves ? waves.height(p[k], p[k + 2]) : st[s + 11]) + 0.018;
      } else if (flags & (GROUND | DROP)) {
        const floor = floorAt(p[k], p[k + 2]);
        if (p[k + 1] < floor + 0.01) {
          if (flags & DROP) { this.kill(i); continue; }
          p[k + 1] = floor + 0.01;
          st[s + 1] = Math.abs(st[s + 1]) > 0.6 ? -st[s + 1] * 0.28 : 0;
          st[s] *= 0.45;
          st[s + 2] *= 0.45;
        }
      } else if (flags & SPLASH && st[s + 1] < 0 && p[k + 1] < st[s + 11]) {
        this.kill(i);
        continue;
      }
      this.size[i] = st[s + 5] + (st[s + 6] - st[s + 5]) * t;
      this.alpha[i] = st[s + 7] * Math.min(1, t * 14) * (1 - t * t);
      i++;
    }
    this.geometry.setDrawRange(0, this.count);
    if (this.count > 0) {
      for (const name of PARTICLE_ATTRIBUTES) {
        const attribute = this.geometry.getAttribute(name) as THREE.BufferAttribute;
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, this.count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }
  }

  private advanceRings(dt: number): void {
    const rs = this.ringState;
    for (let i = 0; i < this.rings;) {
      const s = i * 6;
      rs[s] += dt;
      const t = rs[s] / rs[s + 1];
      if (t >= 1) {
        const last = this.rings - 1;
        if (i !== last) {
          rs.copyWithin(s, last * 6, last * 6 + 6);
          this.ringData.copyWithin(i * 4, last * 4, last * 4 + 4);
          this.ringLook.copyWithin(i * 4, last * 4, last * 4 + 4);
        }
        this.rings--;
        continue;
      }
      // Ring waves slow as they spread, so the radius eases out.
      const grow = 1 - (1 - t) * (1 - t);
      this.ringData[i * 4 + 3] = rs[s + 2] + (rs[s + 3] - rs[s + 2]) * grow;
      this.ringLook[i * 4] = rs[s + 4] * (1 - t) * Math.min(1, t * 10);
      this.ringLook[i * 4 + 2] = rs[s + 5] * (1 - t) * (1 - t);
      i++;
    }
    this.ringGeometry.instanceCount = this.rings;
    (this.ringGeometry.getAttribute('ring') as THREE.InstancedBufferAttribute).needsUpdate = true;
    (this.ringGeometry.getAttribute('look') as THREE.InstancedBufferAttribute).needsUpdate = true;
  }

  private burst(x: number, y: number, z: number, b: Burst): void {
    const heading = Math.hypot(b.dirX ?? 0, b.dirZ ?? 0) > 1e-4 ? Math.atan2(b.dirX ?? 0, b.dirZ ?? 0) : null;
    for (let n = 0; n < b.count; n++) {
      if (this.count >= this.capacity) this.kill(0);
      const i = this.count++;
      const angle = heading === null ? Math.random() * Math.PI * 2 : heading + random(-1, 1) * (b.spread ?? 0.5);
      const elevation = random(b.up[0], b.up[1]);
      const speed = random(b.speed[0], b.speed[1]);
      const flat = Math.cos(elevation) * speed;
      const radius = (b.radius ?? 0) * random(0.6, 1);
      const around = heading === null ? angle : Math.random() * Math.PI * 2;
      const k = i * 3;
      this.position[k] = x + Math.sin(around) * radius;
      this.position[k + 1] = y + random(0, b.lift ?? 0.02);
      this.position[k + 2] = z + Math.cos(around) * radius;
      const s = i * STRIDE;
      this.state[s] = Math.sin(angle) * flat;
      this.state[s + 1] = Math.sin(elevation) * speed;
      this.state[s + 2] = Math.cos(angle) * flat;
      this.state[s + 3] = 0;
      this.state[s + 4] = random(b.life[0], b.life[1]);
      const scale = random(0.7, 1.3);
      this.state[s + 5] = b.size[0] * scale;
      this.state[s + 6] = b.size[1] * scale;
      this.state[s + 7] = b.alpha;
      this.state[s + 8] = b.gravity;
      this.state[s + 9] = b.drag;
      this.state[s + 10] = b.flags;
      this.state[s + 11] = y;
      const shade = random(0.93, 1.05);
      this.tint[k] = b.color.r * shade;
      this.tint[k + 1] = b.color.g * shade;
      this.tint[k + 2] = b.color.b * shade;
      this.size[i] = 0;
      this.alpha[i] = 0;
    }
  }

  private foam(x: number, y: number, z: number, count: number, radius: number, life: number): void {
    for (let n = 0; n < count; n++) {
      if (this.count >= this.capacity) this.kill(0);
      const i = this.count++;
      const angle = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius;
      const k = i * 3;
      this.position[k] = x + Math.sin(angle) * r;
      this.position[k + 1] = y + 0.015;
      this.position[k + 2] = z + Math.cos(angle) * r;
      const s = i * STRIDE;
      const drift = random(0.05, 0.25);
      this.state[s] = Math.sin(angle) * drift;
      this.state[s + 1] = 0;
      this.state[s + 2] = Math.cos(angle) * drift;
      this.state[s + 3] = 0;
      this.state[s + 4] = life * random(0.6, 1.2);
      this.state[s + 5] = -random(0.05, 0.1);
      this.state[s + 6] = -random(0.09, 0.17);
      this.state[s + 7] = 0.6;
      this.state[s + 8] = 0;
      this.state[s + 9] = 1.2;
      this.state[s + 10] = FLOAT;
      this.state[s + 11] = y + 0.015;
      const color = Math.random() < 0.3 ? MURK : FOAM;
      this.tint[k] = color.r;
      this.tint[k + 1] = color.g;
      this.tint[k + 2] = color.b;
      this.size[i] = 0;
      this.alpha[i] = 0;
    }
  }

  private ring(x: number, y: number, z: number, from: number, to: number, life: number, alpha: number, thickness: number, fill: number): void {
    if (this.rings >= RING_CAPACITY) return;
    const i = this.rings++;
    const s = i * 6;
    this.ringState[s] = 0;
    this.ringState[s + 1] = life;
    this.ringState[s + 2] = from;
    this.ringState[s + 3] = to;
    this.ringState[s + 4] = alpha;
    this.ringState[s + 5] = fill;
    this.ringData[i * 4] = x;
    this.ringData[i * 4 + 1] = y + 0.02;
    this.ringData[i * 4 + 2] = z;
    this.ringData[i * 4 + 3] = from;
    this.ringLook[i * 4] = 0;
    this.ringLook[i * 4 + 1] = thickness;
    this.ringLook[i * 4 + 2] = fill;
    this.ringLook[i * 4 + 3] = Math.random();
  }

  private later(kind: SplashKind, x: number, y: number, z: number, strength: number, delay: number): void {
    if (this.delayed.length >= DELAY_CAPACITY) return;
    this.delayed.push({ kind, x, y, z, strength, at: this.clock + delay });
  }

  private kill(i: number): void {
    const last = --this.count;
    if (i === last) return;
    this.position.copyWithin(i * 3, last * 3, last * 3 + 3);
    this.tint.copyWithin(i * 3, last * 3, last * 3 + 3);
    this.size[i] = this.size[last];
    this.alpha[i] = this.alpha[last];
    this.state.copyWithin(i * STRIDE, last * STRIDE, last * STRIDE + STRIDE);
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.ringGeometry.dispose();
    this.ringMaterial.dispose();
    this.shadow.geometry.dispose();
    this.shadowMaterial.dispose();
    this.root.removeFromParent();
  }
}
