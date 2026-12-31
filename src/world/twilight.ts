import { MathUtils } from 'three';
import type { Leg } from './navik';
import type { Shot } from './screenplay';

const { smoothstep, lerp } = MathUtils;
const GOLDEN_HOUR = 0.36, MOONRISE = 0.7, BLUE_HOUR = 0.84;

// Keep the flight rings gold. Story lighting follows the film cursor, then distance to Assi,
// not the dawn/evening rule used to collect a diamond.
export function twilightAt(leg: Leg | undefined, shot: Shot | undefined, progress: number, z: number) {
  if (leg === 'flight') {
    if (shot === 'surface') return 0;
    if (shot === 'weave') return GOLDEN_HOUR * smoothstep(progress, 0, 1);
    if (shot === 'takeoff') return lerp(GOLDEN_HOUR, MOONRISE, smoothstep(progress, 0, 0.76));
    return lerp(MOONRISE, BLUE_HOUR, smoothstep(z, -290, -82));
  }
  if (leg === 'shadow') return shot === 'stillness' ? lerp(BLUE_HOUR, 1, smoothstep(progress, 0, 0.88)) : 1;
  return 0;
}

export const twilightShader = `
  uniform float twilight;
  uniform vec3 moonDirection;

  float hash(vec2 p) {
    vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float hazeNoise(vec2 p) {
    vec2 l = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(l), hash(l + vec2(1,0)), f.x),
               mix(hash(l + vec2(0,1)), hash(l + 1.0), f.x), f.y);
  }
  float veil(vec2 p) {
    mat2 r = mat2(1.78, -1.12, 1.12, 1.78);
    float n = 0.54 * hazeNoise(p);
    p = r * p;
    n += 0.27 * hazeNoise(p);
    p = r * p;
    return n + 0.13 * hazeNoise(p) + 0.06 * hazeNoise(r * p);
  }
  vec3 afterglow(vec3 dir, vec3 color) {
    float blue = smoothstep(0.37, 0.69, twilight);
    float night = smoothstep(0.70, 1.0, twilight);
    float high = smoothstep(0.06, 0.66, dir.y);
    vec2 sky = dir.xz / max(0.09, dir.y + 0.11);
    vec2 cell = sky * 52.0;
    float star = hash(floor(cell));
    float radius = max(0.025, length(fwidth(cell)) * 0.6);
    float sparkle = (1.0 - smoothstep(0.0, radius, length(fract(cell) - 0.5)))
      * smoothstep(0.965, 1.0, star) * min(1.0, 0.16 / radius);
    color += vec3(1.0, 0.94, 0.83) * sparkle * high * blue * (0.58 + night);
    float d = distance(dir, moonDirection);
    float size = mix(0.118, 0.071, night);
    float rho = d / size;
    float moon = smoothstep(0.43, 0.68, twilight);
    color += vec3(0.67, 0.58, 0.86) * moon * (0.28 * exp(-rho * 1.13) + 0.29 * exp(-abs(rho - 1.0) * 6.0));
    if (rho < 1.04) {
      vec3 east = normalize(cross(moonDirection, vec3(0,1,0)));
      vec2 disc = vec2(dot(dir, east), dot(dir, cross(east, moonDirection))) / size;
      float ground = veil(disc * 3.4 + 4.6) + 0.23 * veil(disc * 14.0);
      float basins = smoothstep(0.48, 0.76, ground);
      vec3 pearl = mix(vec3(1.0, 0.87, 0.61), vec3(0.70, 0.86, 1.0), night);
      color = mix(color, pearl * (1.95 - 1.05 * basins + 0.55 * rho * rho),
                  moon * (1.0 - smoothstep(0.984, 1.008, rho)));
    }
    float cloud = veil(sky * vec2(1.5, 2.7) + 2.3);
    float vapor = smoothstep(0.48, 0.76, cloud) * smoothstep(0.04, 0.20, dir.y);
    vec3 fire = mix(vec3(1.45, 0.59, 0.19), vec3(0.64, 0.18, 0.29), blue);
    vec3 edge = mix(fire, vec3(0.04, 0.06, 0.15), night);
    vec3 mist = mix(edge, color * 0.32, smoothstep(0.51, 0.81, cloud) + high * 0.24);
    return mix(color, mist, vapor * (0.72 - 0.32 * moon * (1.0 - smoothstep(0.9, 1.5, rho))));
  }`;
