import { BRIDGE, SPAN } from './navik';

/** Downstream velocity through the bridge piers, in world z metres per second. */
export const BRIDGE_CURRENT = -3.2;
export const RIVER_PIER = { first: 3, spacing: 31, nose: 4.61, radiusX: 2.56, radiusZ: 2.22 };

/** Outer edge of the nearest rounded cutwater under a car of this length. */
export function cutwaterEdge(x: number, length: number) {
  const { first, spacing, nose, radiusX, radiusZ } = RIVER_PIER;
  const pier = first + spacing * Math.round((x - first) / spacing);
  const dx = Math.max(0, Math.abs(x - pier) - length / 2) / radiusX;
  return dx >= 1 ? 0 : nose + radiusZ * Math.sqrt(1 - dx * dx);
}

// Share the Ganga's moving surface, reflection and foam noise. The cutwaters
// split the current every 31 m; only the broken crossing has this flood.
export const bridgeRiverShader = `
  uniform vec4 bridgeFlow;
  vec3 bridgeRiver(vec3 water, vec2 p, vec2 ripples, float distanceToEye) {
    if (bridgeFlow.w == 0.0 || distanceToEye > 115.0) return water;
    vec2 q = p - vec2(0.0, ${BRIDGE.z.toFixed(1)});
    float reach = smoothstep(${(SPAN.west - 12).toFixed(1)}, ${SPAN.west.toFixed(1)}, q.x)
      * (1.0 - smoothstep(${(SPAN.east - 20).toFixed(1)}, ${SPAN.east.toFixed(1)}, q.x))
      * (1.0 - smoothstep(22.0, 46.0, abs(q.y))) * (1.0 - smoothstep(60.0, 115.0, distanceToEye));
    if (reach <= 0.0) return water;

    vec2 flow = q - vec2(0.0, time * ${BRIDGE_CURRENT.toFixed(1)});
    float eddy = foamNoise(flow * vec2(0.66, 0.32));
    flow.x += 1.3 * (eddy - 0.5) + 5.5 * ripples.x;
    float streak = foamNoise(flow * vec2(2.6, 0.64));
    float froth = foamNoise(flow * vec2(9.0, 4.4) + 13.0 * ripples);
    float bay = ${RIVER_PIER.spacing.toFixed(1)};
    float pier = abs(mod(q.x - ${RIVER_PIER.first.toFixed(1)} + 0.5 * bay, bay) - 0.5 * bay);
    float bow = length(vec2(pier, max(0.0, abs(q.y) - ${RIVER_PIER.nose})));
    float boil = 1.0 - smoothstep(2.2, 4.7, bow + eddy);
    float trail = abs(pier - 2.1 + 0.22 * q.y + eddy - 0.5);
    boil += (1.0 - smoothstep(0.25, 1.6, trail)) * smoothstep(-19.0, 0.0, q.y)
      * (1.0 - smoothstep(-5.0, -2.0, q.y));
    if (bridgeFlow.z >= 0.0) {
      vec2 delta = (p - bridgeFlow.xy) * vec2(0.61, 0.93);
      float d = length(delta) + 0.53 * (eddy - 0.5) + ripples.y * 4.0;
      float crest = abs(d - 1.0 - bridgeFlow.z * 2.5);
      boil += 1.55 * (1.0 - smoothstep(0.85, 2.3, d))
        + (1.0 - smoothstep(0.0, 0.64, crest)) * exp(-bridgeFlow.z);
    }
    float white = smoothstep(0.68, 0.97, 0.53 * streak + 0.32 * froth + 0.15 * eddy + 0.31 * boil);
    return mix(water, vec3(1.13, 1.24, 1.2), reach * white * (0.48 + 0.48 * froth));
  }
`;
