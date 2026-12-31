import * as THREE from 'three';
import { sandEdge } from './ghatMath';
export { sandEdge };

export const WATER_LEVEL = -0.035;
export const MAX_WAKES = 24;
export const WAVE_TERMS = [
  { x: 0.23, z: 0.09, amplitude: 0.055, phase: 0.3 },
  { x: -0.11, z: 0.39, amplitude: 0.035, phase: 1.7 },
  { x: 0.67, z: 0.18, amplitude: 0.018, phase: 4.1 },
  { x: -1.08, z: 0.76, amplitude: 0.009, phase: 2.4 },
  { x: 0.038, z: -0.047, amplitude: 0.034, phase: 5.3 },
].map(wave => ({ ...wave, frequency: Math.sqrt(9.81 * Math.hypot(wave.x, wave.z)) }));

export function sandHeight(x: number, z: number): number {
  const inland = x - sandEdge(z);
  return Math.max(-3, Math.min(1.6, inland * 0.064))
    + Math.max(0, Math.min(1, inland / 20)) * Math.sin(z * 0.27 + x * 0.41) * 0.035;
}

export function createSandGeometry(routeLength: number): THREE.PlaneGeometry {
  // Keep the original dense shoreline, then widen the dry bed under the
  // eastern railway approach with progressively longer inland intervals.
  const geometry = new THREE.PlaneGeometry(1, 1, 48, 420);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const along = (0.5 - positions.getY(i)) * (routeLength + 500) - routeLength - 250;
    const z = along + 0.065 * (Math.max(0, along - 180) ** 2 - Math.max(0, -routeLength - 180 - along) ** 2);
    const column = i % 49;
    const x = sandEdge(z) + column * 140 / 36 - 20 + Math.max(0, column - 36) ** 2 * 4.7;
    positions.setXYZ(i, x, sandHeight(x, z), z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function windAt(x: number, z: number, time: number, out: { x: number; z: number } = { x: 0, z: 0 }): { x: number; z: number } {
  out.x = 0.48 + Math.sin(time * 0.19 + z * 0.018) * 0.21 + Math.sin(time * 0.047 + x * 0.023) * 0.12;
  out.z = -0.35 + Math.sin(time * 0.13 + x * 0.07) * 0.15;
  return out;
}

export interface Wake { x: number; z: number; born: number; strength: number }

// Match vortexProfile for hull buoyancy and floating foam. The lip stays
// at full radius while the height fades after the stern clears the eye.
function vortexHeight(x: number, z: number, clock: number): number {
  const r = Math.hypot(x, z);
  if (r >= 2.56) return 0;
  const { smoothstep } = THREE.MathUtils;
  const a = Math.atan2(x, z + 0.00001) - 0.26 * clock;
  const turn = a + 2.78 * Math.log(r + 0.24);
  const swell = Math.sin(2 * a + 2.7 * r - 0.19 * clock);
  const roll = Math.sin(3 * turn + 0.85 * swell);
  const crest = Math.sin(7 * turn + 2.9 * r + 1.18 * swell + 0.32 * clock);
  const lip = 1 - smoothstep(Math.abs(r - 1.16 + 0.1 * roll + 0.07 * swell), 0, 0.49);
  const shoal = smoothstep(r, 0.32, 0.95) * (1 - smoothstep(r, 1.35, 2.56));
  const throat = r * (1 + 0.065 * roll + 0.04 * swell);
  const drop = 1.57 * (1 - smoothstep(r, 0.47, 1.25)) / (1 + 10.6 * throat * throat);
  return -drop + lip * (0.043 + 0.02 * swell)
    + shoal * (0.017 + 0.024 * roll + 0.017 * crest + (0.024 + 0.035 * lip) * Math.max(0, crest) ** 2);
}

export class WaveField {
  time = 0;
  readonly ink = new THREE.Vector4(0, 0, 0, 0);
  /** Across the current, half-width, advancing front and impact distance, relative to the ink source. */
  readonly waveLane = new THREE.Vector4();
  /** Centre x/z, capture radius and animation time of the Black Pearl's current. */
  readonly vortex = new THREE.Vector4();
  /** The lip stays in place as the current subsides: full radius and visual weight. */
  readonly vortexLook = new THREE.Vector2();
  readonly wakes: Wake[] = [];
  readonly uniforms = Array.from({ length: MAX_WAKES }, () => new THREE.Vector4(0, 0, -100, 0));

  update(time: number): void {
    this.time = time;
    while (this.wakes.length && time - this.wakes[0].born > 7.5) this.wakes.shift();
    for (let i = 0; i < MAX_WAKES; i++) {
      const wake = this.wakes[i];
      if (wake) this.uniforms[i].set(wake.x, wake.z, wake.born, wake.strength);
      else this.uniforms[i].set(0, 0, -100, 0);
    }
  }

  addWake(x: number, z: number, strength: number): void {
    this.wakes.push({ x, z, born: this.time, strength: Math.min(0.11, Math.max(0, strength)) });
    if (this.wakes.length > MAX_WAKES) this.wakes.shift();
  }

  /** Inward draw and clockwise circulation; finite even at the core. */
  vortexFlow(x: number, z: number, out: { x: number; z: number }) {
    const v = this.vortex;
    const dx = x - v.x, dz = z - v.y;
    const d = Math.hypot(dx, dz);
    if (v.z <= 0 || d >= 3.4 * v.z) {
      out.x = out.z = 0;
      return out;
    }
    const r = d / v.z;
    const strength = (1 - THREE.MathUtils.smoothstep(r, 1, 3.4)) / Math.max(v.z * 0.5, d);
    const spin = 5.6 / Math.max(1, r);
    out.x = (dz * spin - dx * 1.8) * strength;
    out.z = (-dx * spin - dz * 1.8) * strength;
    return out;
  }

  height(x: number, z: number): number {
    let height = WATER_LEVEL;
    const v = this.vortex;
    if (v.z > 0) {
      const radius = this.vortexLook.x || v.z;
      height += v.z * vortexHeight((x - v.x) / radius, (z - v.y) / radius, v.w);
    }
    for (const wave of WAVE_TERMS) {
      height += wave.amplitude * Math.sin(x * wave.x + z * wave.z - this.time * wave.frequency + wave.phase);
    }
    for (const wake of this.wakes) {
      const age = this.time - wake.born;
      const ring = Math.hypot(x - wake.x, z - wake.z) - age * 2.4;
      if (Math.abs(ring) > 4.5) continue;
      height += Math.sin(ring * 3.2) * Math.exp(-ring * ring * 0.6 - age * 0.48) * wake.strength;
    }
    return height;
  }

  floatPose(
    x: number, z: number, yaw: number, length: number, beam: number,
    out: { y: number; pitch: number; roll: number } = { y: 0, pitch: 0, roll: 0 },
  ): { y: number; pitch: number; roll: number } {
    const fx = Math.sin(yaw) * length * 0.34;
    const fz = Math.cos(yaw) * length * 0.34;
    const rx = Math.cos(yaw) * beam * 0.42;
    const rz = -Math.sin(yaw) * beam * 0.42;
    const front = this.height(x + fx, z + fz);
    const back = this.height(x - fx, z - fz);
    const right = this.height(x + rx, z + rz);
    const left = this.height(x - rx, z - rz);
    out.y = Math.max((front + back + right + left) / 4 + 0.10, sandHeight(x, z) + 0.26);
    out.pitch = -Math.atan2(front - back, length * 0.68);
    out.roll = Math.atan2(right - left, beam * 0.84);
    return out;
  }
}

const glslNumber = (value: number) => value.toFixed(9);
/** In units of the eye radius. The surface, spray launch points and submerged
 * side of the throat all sample the same moving cross section. */
export const vortexProfile = `
  float vortexHeight(vec2 q, float clock) {
    float r = length(q);
    float a = atan(q.x, q.y + 0.00001) - 0.26 * clock;
    float turn = a + 2.78 * log(r + 0.24);
    float swell = sin(2.0 * a + 2.7 * r - 0.19 * clock);
    float roll = sin(3.0 * turn + 0.85 * swell);
    float crest = sin(7.0 * turn + 2.9 * r + 1.18 * swell + 0.32 * clock);
    float lip = 1.0 - smoothstep(0.0, 0.49, abs(r - 1.16 + 0.10 * roll + 0.07 * swell));
    float shoal = smoothstep(0.32, 0.95, r) * (1.0 - smoothstep(1.35, 2.56, r));
    float whitecap = max(0.0, crest) * max(0.0, crest);
    float throat = r * (1.0 + 0.065 * roll + 0.04 * swell);
    float drop = 1.57 * (1.0 - smoothstep(0.47, 1.25, r)) / (1.0 + 10.6 * throat * throat);
    return -drop + lip * (0.043 + 0.020 * swell)
      + shoal * (0.017 + 0.024 * roll + 0.017 * crest + (0.024 + 0.035 * lip) * whitecap);
  }`;

export const vortexNoise = `
  float foamSeed(vec2 p) {
    vec3 h = fract(p.xyx * vec3(0.1257, 0.1739, 0.0925));
    h += dot(h, h.yzx + 21.71);
    return fract(h.x * (h.y + h.z));
  }
  float foamNoise(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(foamSeed(cell), foamSeed(cell + vec2(1.0, 0.0)), f.x),
               mix(foamSeed(cell + vec2(0.0, 1.0)), foamSeed(cell + 1.0), f.x), f.y);
  }`;
export const vortexStreaks = `
  ${vortexNoise}
  // Travel down a logarithmic spiral. Use its unit bearing rather than
  // sampling noise on the unwrapped angle (a seam through the foam).
  vec3 wash(float bearing, float run, float detail) {
    vec2 track = vec2(sin(bearing), cos(bearing));
    float bend = foamNoise(track * 2.35 + run * vec2(1.17, -0.73));
    vec2 channel = track * 8.6 + run * vec2(1.7, 2.91) + bend * vec2(-1.6, 2.1);
    float tow = foamNoise(channel);
    float twist = bend * 8.0 + tow * 4.3;
    float lace = sin(21.0 * bearing + twist + 1.25 * sin(6.0 * bearing + tow * 5.0));
    float fleck = 0.5;
    if (detail > 0.0) {
      fleck = mix(fleck, foamNoise(channel * 5.3 + vec2(lace, tow) + run * 8.0), detail);
      lace += detail * 0.52 * sin(62.0 * bearing + 2.93 * twist + 4.5 * fleck);
    }
    return vec3(0.68 * tow + 0.32 * bend, 0.5 + 0.32 * lace, fleck);
  }
  vec3 vortexLines(vec2 q, float clock, float detail) {
    float r = length(q);
    float a = atan(q.x, q.y + 0.00001);
    float run = log(r + 0.24);
    // Blend two current speeds, not their clocks: shear never winds up on a long voyage.
    vec3 inner = vec3(0.0);
    if (r < 1.08) inner = wash(a + 3.18 * run - 0.68 * clock, run + 0.14 * clock, detail);
    if (r <= 0.51) return inner;
    vec3 outer = wash(a + 2.78 * run - 0.26 * clock, run + 0.077 * clock, detail);
    return mix(inner, outer, smoothstep(0.51, 1.08, r));
  }`;

export const whirlpoolShader = `
  uniform vec4 vortex;
  uniform vec2 vortexLook;
  ${vortexProfile}
  ${vortexStreaks}
  vec3 undertow(vec3 water, vec3 world, vec3 normal, vec3 view, float distanceToEye) {
    if (vortexLook.y <= 0.0 || distanceToEye >= 280.0) return water;
    vec2 q = (world.xz - vortex.xy) / vortexLook.x;
    float r = length(q);
    if (r >= 4.6) return water;
    // Cool the reflected river gradually, well outside the breaking waves.
    vec3 current = mix(water, water * vec3(0.43, 0.94, 1.08) + vec3(0.0, 0.004, 0.045),
      1.0 - smoothstep(0.7, 4.6, r));
    if (r >= 2.85) return mix(water, current, vortexLook.y);
    float detail = 1.0 - smoothstep(42.0, 125.0, distanceToEye);
    vec3 lines = vortexLines(q, vortex.w, detail);
    vec2 radial = q / max(r, 0.01);
    vec2 furrows = radial * dot(lines.yz - 0.5, vec2(0.31, 0.21))
      + vec2(radial.y, -radial.x) * (lines.x - 0.5) * 0.23;
    vec3 wet = normalize(normal + vec3(furrows.x, 0.0, furrows.y));
    float sky = pow(1.0 - clamp(dot(wet, view), 0.0, 1.0), 3.0);
    float light = max(0.0, dot(wet, lightDirection));
    float sun = pow(max(0.0, dot(reflect(-lightDirection, wet), view)), 22.0);
    // The coarse, distant river carries the same breakers before the eye
    // comes fully onto the fine sheet and can displace its vertices.
    float elevation = nearField ? world.y : ${glslNumber(WATER_LEVEL)};
    if (vortexRelief < 1.0) elevation += (1.0 - vortexRelief) * vortexHeight(q, vortex.w) * vortexLook.x;
    float crest = smoothstep(0.10, 1.65, elevation);
    float wall = smoothstep(0.13, 0.81, r + 0.09 * (lines.x - 0.5));
    float lace = dot(lines, vec3(0.43, 0.33, 0.24));
    float draw = 1.0 - smoothstep(0.62, 1.03, r);
    float foam = smoothstep(0.59, 0.85, lace + 0.26 * crest + 0.06 * length(wet.xz) + 0.078 * draw);
    vec3 sea = vec3(0.002, 0.016, 0.036) + vec3(0.014, 0.085, 0.107) * lines.x * light;
    sea += current * vec3(0.20, 0.39, 0.54) * (0.24 + 0.76 * sky);
    sea += skyColor * vec3(0.23, 0.41, 0.56) * sky + lightColor * sun * 0.32;
    sea += vec3(0.023, 0.16, 0.20) * smoothstep(0.46, 0.83, lace) * (0.38 + light);
    vec3 froth = mix(vec3(0.09, 0.37, 0.42), vec3(1.28, 1.53, 1.58),
      smoothstep(0.23, 0.93, lines.z + 0.23 * crest)) * (0.58 + 0.47 * light);
    // The darker water follows the spiral, but foam can run past it into the river.
    float edge = r + (lines.x - 0.5) * 0.41;
    sea = mix(sea, current, smoothstep(0.52, 2.58, edge));
    float breakers = 1.0 - smoothstep(1.13, 2.64, edge);
    sea = mix(sea, froth, foam * (0.52 + 0.48 * crest) * breakers);
    sea = mix(vec3(0.0005, 0.0018, 0.006), sea, wall * wall);
    return mix(water, sea, vortexLook.y);
  }`;

/** The Ganga and both tributary mouths share one reflection and the silt along the steps. */
export const riverShader = `
  uniform sampler2D mirror;
  uniform mat4 mirrorMatrix;
  uniform float mirrorStrength;
  vec3 riverColor(vec3 base, vec2 p, float fromBank, vec2 ripples, float fresnel, float distanceToEye) {
    float algaePatch = smoothstep(-0.2, 0.7, sin(p.y * 0.053) + sin(p.y * 0.127 + 0.9) * 0.7);
    float algae = algaePatch * (1.0 - smoothstep(0.4, 8.0 + sin(p.y * 0.32) * 2.0, fromBank));
    float silt = (1.0 - smoothstep(0.0, 15.0 + sin(p.y * 0.21) * 5.0, fromBank)) * (0.62 + 0.38 * sin(p.y * 0.09 + 1.3));
    vec3 waterColor = mix(base, vec3(0.15, 0.125, 0.07), silt * 0.55);
    waterColor = mix(waterColor, vec3(0.2, 0.27, 0.13), algae * 0.5);
    vec3 reflection = skyColor;
    float reflectance = 0.16 + fresnel * 0.48;
    if (mirrorStrength > 0.0) {
      // Stretch the riverfront into streaks, bending only the short ripples towards the eye.
      vec4 projected = mirrorMatrix * vec4(p.x, ${WATER_LEVEL.toFixed(3)}, p.y, 1.0);
      vec2 toEye = normalize(cameraPosition.xz - p + vec2(0.001, 0.0));
      vec2 bend = vec2(dot(ripples, vec2(-toEye.y, toEye.x)) * 0.03, dot(ripples, toEye) * 0.1)
        * (1.0 - 0.55 * smoothstep(40.0, 170.0, distanceToEye));
      vec2 uv = projected.xy / projected.w + bend;
      float smear = 0.004 + fresnel * 0.006;
      vec3 mirrored = texture2D(mirror, uv).rgb * 0.36
        + (texture2D(mirror, uv + vec2(0.0, smear)).rgb + texture2D(mirror, uv - vec2(0.0, smear)).rgb) * 0.22
        + (texture2D(mirror, uv + vec2(0.0, smear * 2.4)).rgb + texture2D(mirror, uv - vec2(0.0, smear * 2.4)).rgb) * 0.1;
      reflection = mix(skyColor, mirrored * 0.86, mirrorStrength);
      reflectance = mix(reflectance, 0.1 + fresnel * 0.72, mirrorStrength);
    }
    return mix(waterColor, reflection, reflectance);
  }`;

/** Both sides of the confluence must share the same moving ink front. */
export const inkShader = `
  uniform vec4 ink;
  uniform vec4 waveLane;
  vec3 tide(vec3 water, vec2 p, vec3 normal) {
    if (ink.w <= 0.0) return water;
    vec2 delta = p - ink.xy;
    float d = length(delta) + 0.62 * sin(p.y * 2.1 + time) + 0.52 * sin(p.x * 1.3 - time * 2.1);
    float edge = 1.0 - smoothstep(ink.z - 2.3, ink.z + 0.4, d);
    float rings = smoothstep(0.85, 1.0, sin(d * 3.4 - time * 5.2)) * max(0.0, normal.x + normal.z + 0.04);
    vec3 dark = vec3(0.001, 0.003, 0.009) + water * 0.045
      + vec3(0.035, 0.18, 0.21) * (rings + 0.32 * (1.0 - edge));
    if (waveLane.y > 0.0) {
      float along = smoothstep(waveLane.z - 0.9, waveLane.z + 0.4, delta.x)
        * (1.0 - smoothstep(waveLane.w + 0.3, waveLane.w + 2.8, delta.x));
      float side = abs(delta.y - waveLane.x) - waveLane.y;
      float band = 1.0 - smoothstep(-0.28, 0.08, side);
      float rim = 1.0 - smoothstep(0.0, 0.14, abs(side + normal.z * 0.54));
      float streak = sin(delta.x * 3.8 - time * 7.5 + normal.x * 14.0 + sin(p.y * 4.7));
      dark += along * (0.76 + 0.24 * streak) * (vec3(0.36, 0.013, 0.004) * band
        + vec3(1.9, 0.14, 0.024) * rim);
    }
    return mix(water, dark, edge * ink.w);
  }`;

/** Interpolate the swell slope rather than lighting each water triangle with one flat normal. */
export const swellSlope = WAVE_TERMS.map(({ x, z, amplitude, frequency, phase }) =>
  `slope += vec2(${glslNumber(x * amplitude)}, ${glslNumber(z * amplitude)}) * cos(dot(p, vec2(${glslNumber(x)}, ${glslNumber(z)})) - time * ${glslNumber(frequency)} + ${glslNumber(phase)});`
).join('\n');
export const waveShader = `
  uniform float time;
  uniform vec4 wakes[${MAX_WAKES}];
  float waterHeight(vec2 p) {
    float h = ${glslNumber(WATER_LEVEL)};
    ${WAVE_TERMS.map(wave => `h += ${glslNumber(wave.amplitude)} * sin(dot(p, vec2(${glslNumber(wave.x)}, ${glslNumber(wave.z)})) - time * ${glslNumber(wave.frequency)} + ${glslNumber(wave.phase)});`).join('\n')}
    for (int i = 0; i < ${MAX_WAKES}; i++) {
      if (wakes[i].w > 0.0) {
        float age = time - wakes[i].z;
        float ring = length(p - wakes[i].xy) - age * 2.4;
        if (abs(ring) < 4.5) h += sin(ring * 3.2) * exp(-ring * ring * 0.6 - age * 0.48) * wakes[i].w;
      }
    }
    return h;
  }
`;
