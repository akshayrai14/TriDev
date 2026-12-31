import * as THREE from 'three';
import type { ColorRepresentation } from 'three';

const STRIDE = 8;
const SMOKE = 0;
const SPARK = 1;
const PARTICLE_ATTRIBUTES = ['position', 'tint', 'alpha', 'size'] as const;
const clampCount = (count: number) => Math.max(0, Math.floor(count));
const finite = (value: number) => Number.isFinite(value);

class ParticlePool {
  readonly geometry = new THREE.BufferGeometry();
  readonly points: THREE.Points;
  readonly position: Float32Array;
  readonly color: Float32Array;
  readonly alpha: Float32Array;
  readonly size: Float32Array;
  readonly velocity: Float32Array;
  readonly state: Float32Array;
  count = 0;
  cursor = 0;

  constructor(readonly capacity: number, material: THREE.ShaderMaterial, name: string) {
    this.position = new Float32Array(capacity * 3);
    this.color = new Float32Array(capacity * 3);
    this.alpha = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.velocity = new Float32Array(capacity * 3);
    this.state = new Float32Array(capacity * STRIDE);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.position, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('tint', new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setDrawRange(0, 0);
    this.points = new THREE.Points(this.geometry, material);
    this.points.name = name;
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  slot(): number {
    if (this.count < this.capacity) return this.count++;
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    return i;
  }

  kill(i: number): void {
    const last = this.count - 1;
    if (i !== last) {
      this.position.copyWithin(i * 3, last * 3, last * 3 + 3);
      this.color.copyWithin(i * 3, last * 3, last * 3 + 3);
      this.velocity.copyWithin(i * 3, last * 3, last * 3 + 3);
      this.alpha[i] = this.alpha[last];
      this.size[i] = this.size[last];
      this.state.copyWithin(i * STRIDE, last * STRIDE, last * STRIDE + STRIDE);
    }
    this.count--;
    if (this.cursor > this.count) this.cursor = 0;
  }

  mark(): void {
    this.geometry.setDrawRange(0, this.count);
    this.points.visible = this.count > 0;
    if (this.count === 0) return;
    for (const name of PARTICLE_ATTRIBUTES) {
      const attribute = this.geometry.getAttribute(name) as THREE.BufferAttribute;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, this.count * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

function particleMaterial(additive: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { pixelScale: { value: 560 } },
    vertexShader: /* glsl */`
      attribute vec3 tint;
      attribute float alpha;
      attribute float size;
      uniform float pixelScale;
      varying vec3 vTint;
      varying float vAlpha;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(size * pixelScale / max(0.2, -mvPosition.z), 0.0, 120.0);
        vTint = tint;
        vAlpha = alpha;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vTint;
      varying float vAlpha;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r = dot(p, p);
        if (r > 1.0 || vAlpha < 0.003) discard;
        float core = 1.0 - smoothstep(0.0, 1.0, r);
        float star = max(0.0, 1.0 - abs(p.x) * 8.0) + max(0.0, 1.0 - abs(p.y) * 8.0);
        float glow = ${additive ? 'max(core, star * 0.35)' : 'core * core'};
        gl_FragColor = vec4(vTint, vAlpha * glow);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

export class Magic {
  readonly group = new THREE.Group();
  private readonly smokeMaterial = particleMaterial(false);
  private readonly sparkleMaterial = particleMaterial(true);
  private readonly smokePool: ParticlePool;
  private readonly sparklePool: ParticlePool;
  private readonly tintColor = new THREE.Color();
  private seed = 0x6d2b79f5;

  constructor(capacity = 1600) {
    if (!finite(capacity) || capacity < 2) throw new Error('Magic capacity must be finite.');
    const smokeCapacity = Math.max(1, Math.floor(capacity * 0.68));
    const sparkleCapacity = Math.max(1, Math.floor(capacity) - smokeCapacity);
    this.smokePool = new ParticlePool(smokeCapacity, this.smokeMaterial, 'Turquoise magic smoke');
    this.sparklePool = new ParticlePool(sparkleCapacity, this.sparkleMaterial, 'Gold magic sparkles');
    this.sparklePool.points.renderOrder = 4;
    this.smokePool.points.renderOrder = 3;
    this.group.add(this.smokePool.points, this.sparklePool.points);
    this.group.name = 'Pooled transformation magic';
  }

  smoke(from: THREE.Vector3, direction: THREE.Vector3, count: number, tint: ColorRepresentation): void {
    this.validateVector(from, 'Smoke origin');
    this.validateVector(direction, 'Smoke direction');
    this.validateCount(count);
    this.tintColor.set(tint);
    const n = clampCount(count);
    const length = Math.max(0.001, Math.hypot(direction.x, direction.y, direction.z));
    const dx = direction.x / length;
    const dy = direction.y / length;
    const dz = direction.z / length;
    for (let i = 0; i < n; i++) {
      const angle = this.rand() * Math.PI * 2;
      const spread = this.randRange(0.04, 0.22);
      const speed = this.randRange(0.45, 1.15);
      const sideX = Math.sin(angle) * spread;
      const sideZ = Math.cos(angle) * spread;
      this.emit(this.smokePool, SMOKE, from.x, from.y, from.z, dx * speed + sideX, dy * speed + this.randRange(0.12, 0.55), dz * speed + sideZ, 0.16, 0.72, this.randRange(2, 3.5), 0.78, this.randRange(0, 20));
    }
  }

  swirl(center: THREE.Vector3, radius: number, height: number, count: number, tint: ColorRepresentation): void {
    this.validateVector(center, 'Swirl center');
    if (!finite(radius) || !finite(height)) throw new Error('A magic swirl needs finite size.');
    this.validateCount(count);
    this.tintColor.set(tint);
    const n = clampCount(count);
    for (let i = 0; i < n; i++) {
      const angle = this.rand() * Math.PI * 2;
      const r = radius * this.randRange(0.45, 1);
      const y = this.rand() * height;
      const spin = this.randRange(1.2, 2.8);
      const x = center.x + Math.sin(angle) * r;
      const z = center.z + Math.cos(angle) * r;
      this.emit(this.smokePool, SMOKE, x, center.y + y, z, Math.cos(angle) * spin, this.randRange(0.25, 0.75), -Math.sin(angle) * spin, 0.09, 0.42, this.randRange(1.4, 2.4), 0.42, angle);
      if ((i & 1) === 0) this.emit(this.sparklePool, SPARK, x, center.y + y, z, Math.cos(angle) * spin * 0.5, this.randRange(0.35, 1.1), -Math.sin(angle) * spin * 0.5, 0.035, 0.02, this.randRange(0.7, 1.25), 0.92, angle);
    }
  }

  burst(center: THREE.Vector3, count: number, tint: ColorRepresentation): void {
    this.validateVector(center, 'Burst center');
    this.validateCount(count);
    this.tintColor.set(tint);
    const n = clampCount(count);
    for (let i = 0; i < n; i++) {
      const angle = this.rand() * Math.PI * 2;
      const up = this.randRange(-0.25, 0.85);
      const flat = Math.sqrt(Math.max(0, 1 - up * up));
      const speed = this.randRange(1.8, 5.2);
      this.emit(this.sparklePool, SPARK, center.x, center.y + 0.7, center.z, Math.sin(angle) * flat * speed, up * speed, Math.cos(angle) * flat * speed, 0.045, 0.012, this.randRange(0.7, 1.35), 1, angle);
    }
    this.emit(this.smokePool, SMOKE, center.x, center.y + 0.55, center.z, 0, 0.6, 0, 0.7, 2.2, 1.15, 0.58, 0);
  }

  trail(from: THREE.Vector3, count: number, tint: ColorRepresentation): void {
    this.validateVector(from, 'Trail origin');
    this.validateCount(count);
    this.tintColor.set(tint);
    const n = clampCount(count);
    for (let i = 0; i < n; i++) {
      const angle = this.rand() * Math.PI * 2;
      const speed = this.randRange(0.08, 0.55);
      this.emit(this.sparklePool, SPARK, from.x + this.randRange(-0.35, 0.35), from.y + this.randRange(-0.04, 0.08), from.z + this.randRange(-0.05, 0.05), Math.sin(angle) * speed, this.randRange(-0.05, 0.25), Math.cos(angle) * speed, 0.025, 0.004, this.randRange(0.35, 0.8), 0.75, angle);
    }
  }

  update(dt: number, camera: THREE.Camera): void {
    if (!finite(dt) || dt < 0) throw new Error('A magic update needs finite time.');
    void camera;
    if (this.active === 0) {
      this.smokePool.points.visible = false;
      this.sparklePool.points.visible = false;
      return;
    }
    this.advance(this.smokePool, dt);
    this.advance(this.sparklePool, dt);
  }

  clear(): void {
    this.smokePool.count = 0;
    this.sparklePool.count = 0;
    this.smokePool.mark();
    this.sparklePool.mark();
  }

  /** Matches point sizes to the screen: the drawing buffer's height in pixels over twice the tangent of half the field of view. */
  setPixelScale(scale: number): void {
    if (!finite(scale) || scale <= 0) throw new Error('Magic pixel scale must be finite and positive.');
    this.smokeMaterial.uniforms.pixelScale.value = scale;
    this.sparkleMaterial.uniforms.pixelScale.value = scale;
  }

  get active(): number {
    return this.smokePool.count + this.sparklePool.count;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.smokePool.dispose();
    this.sparklePool.dispose();
    this.smokeMaterial.dispose();
    this.sparkleMaterial.dispose();
  }

  private emit(
    pool: ParticlePool,
    kind: number,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    startSize: number,
    endSize: number,
    life: number,
    alpha: number,
    phase: number,
  ): void {
    const i = pool.slot();
    const p = i * 3;
    pool.position[p] = x;
    pool.position[p + 1] = y;
    pool.position[p + 2] = z;
    pool.velocity[p] = vx;
    pool.velocity[p + 1] = vy;
    pool.velocity[p + 2] = vz;
    pool.color[p] = this.tintColor.r;
    pool.color[p + 1] = this.tintColor.g;
    pool.color[p + 2] = this.tintColor.b;
    pool.size[i] = startSize;
    pool.alpha[i] = alpha;
    const s = i * STRIDE;
    pool.state[s] = 0;
    pool.state[s + 1] = life;
    pool.state[s + 2] = startSize;
    pool.state[s + 3] = endSize;
    pool.state[s + 4] = alpha;
    pool.state[s + 5] = phase;
    pool.state[s + 6] = kind;
    pool.state[s + 7] = this.randRange(0.75, 1.35);
  }

  private advance(pool: ParticlePool, dt: number): void {
    let i = 0;
    while (i < pool.count) {
      const s = i * STRIDE;
      pool.state[s] += dt;
      const age = pool.state[s];
      const life = pool.state[s + 1];
      if (age >= life) {
        pool.kill(i);
        continue;
      }
      const t = age / life;
      const p = i * 3;
      const phase = pool.state[s + 5];
      const kind = pool.state[s + 6];
      const curl = kind === SMOKE ? Math.sin(age * 2.1 + phase + pool.position[p] * 0.7 + pool.position[p + 2] * 0.5) * 0.18 : 0;
      pool.velocity[p] += curl * dt;
      pool.velocity[p + 1] += (kind === SMOKE ? 0.18 : -0.35) * dt;
      pool.velocity[p + 2] += Math.cos(age * 1.7 + phase) * 0.12 * dt;
      pool.position[p] += pool.velocity[p] * dt;
      pool.position[p + 1] += pool.velocity[p + 1] * dt;
      pool.position[p + 2] += pool.velocity[p + 2] * dt;
      pool.size[i] = pool.state[s + 2] + (pool.state[s + 3] - pool.state[s + 2]) * t;
      const fade = kind === SMOKE ? (1 - t) * Math.min(1, t * 6) : (1 - t) * (1 - t) * Math.min(1, t * 10);
      pool.alpha[i] = pool.state[s + 4] * fade;
      i++;
    }
    pool.mark();
  }

  private validateVector(value: THREE.Vector3, name: string): void {
    if (!finite(value.x) || !finite(value.y) || !finite(value.z)) throw new Error(`${name} must be finite.`);
  }

  private validateCount(count: number): void {
    if (!finite(count)) throw new Error('A magic emitter count must be finite.');
  }

  private rand(): number {
    this.seed = (1664525 * this.seed + 1013904223) >>> 0;
    return this.seed / 0x100000000;
  }

  private randRange(min: number, max: number): number {
    return min + (max - min) * this.rand();
  }
}
