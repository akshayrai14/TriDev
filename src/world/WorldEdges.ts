import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { ghats } from '../data/ghats';
import type { EffectKind } from './audio';
import {
  ASHOKA, ASSI_STREAM, BROADLEAF, EDGE_REACH, FOREST_CELL, FOREST_FLOOR_END, RING_ROAD, STREAM_LEVEL, STREAM_MOUTH,
  TRAFFIC_LANES, VARUNA_STREAM, bankShift, bankSurfaceY, cellHash, padaoRoadZ, roadYaw, treeInCell, undergrowthInCell, wrapAlong,
} from './edgeMath';
import type { ForestTree } from './edgeMath';
import { contactTraffic, roadCenter } from './roadMath';
import type { CarMotion, TrafficBody } from './roadMath';
import { RoadWorks } from './RoadWorks';
import { Roadside, banyanClearing, onPromenade, templeClearing } from './Roadside';
import { Boughs } from './ShadeTree';
import { SHOP } from './relics';
import { panel } from './StreetCar';
import { GeometryBatch } from './geometry';
import type { WorldAssets } from './geometry';
import { CITY_LEVEL, GHAT_LENGTH, RIVER_EDGE, ROUTE_LENGTH, shoreX, surfaceBands, surfaceSlices } from './ghatMath';
import type { RiverMirror } from './riverMirror';
import { inkShader, MAX_WAKES, riverShader, waveShader } from './waterMath';
import type { WaveField } from './waterMath';

const R = RING_ROAD;
/** Where the road, the banks and the forest floor run out, far into the haze past either end of the ghats. */
const SOUTH_END = EDGE_REACH;
const NORTH_END = -ROUTE_LENGTH - EDGE_REACH;
const SLAB_BOTTOM = -1.6;
const DECK_BOTTOM = CITY_LEVEL - 0.8;
const POST_GAP = 3.5;
const LAY_BY = 2.55;
/** Traffic runs in a window this many metres either side of the camera and wraps round inside it, out in the haze. */
const TRAFFIC_HALF = 330;
const NEAR_CAPACITY = 720;
const FAR_CAPACITY = 4000;
/** How far the camera moves before the forest around it is laid out again. */
const FOREST_STEP = 4;
const UNIT = 1 / 4294967296;
const FOREST_EAST = Math.max(...ghats.map((_, i) => shoreX(-i * GHAT_LENGTH)), shoreX(-ROUTE_LENGTH) + 22) + 4;

type StretchKind = 'bank' | 'channel' | 'route';
interface Stretch { start: number; end: number; kind: StretchKind }

/** The road's length cut where the shore line bends (each ghat) and where it crosses a stream. */
const STRETCHES: readonly Stretch[] = [
  { start: SOUTH_END, end: ASSI_STREAM.to, kind: 'bank' },
  { start: ASSI_STREAM.to, end: ASSI_STREAM.from, kind: 'channel' },
  ...ghats.map((_, i) => ({ start: -i * GHAT_LENGTH, end: -(i + 1) * GHAT_LENGTH, kind: 'route' as const })),
  { start: VARUNA_STREAM.to, end: VARUNA_STREAM.from, kind: 'channel' },
  { start: VARUNA_STREAM.from, end: NORTH_END, kind: 'bank' },
];

const placement = new THREE.Matrix4();
const turn = new THREE.Quaternion();
const euler = new THREE.Euler();
const spot = new THREE.Vector3();
const scaling = new THREE.Vector3();

function placed(geometry: THREE.BufferGeometry, x: number, y: number, z: number,
  sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  placement.compose(spot.set(x, y, z), turn.setFromEuler(euler.set(rx, ry, rz)), scaling.set(sx, sy, sz));
  return geometry.applyMatrix4(placement);
}

/** Strips a part down to position, normal and one colour per vertex, so parts of one model merge. */
function colored(geometry: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  if (geometry.getAttribute('uv')) geometry.deleteAttribute('uv');
  const count = geometry.getAttribute('position').count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    data[i * 3] = color.r;
    data[i * 3 + 1] = color.g;
    data[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return geometry;
}

const block = (color: THREE.Color, w: number, h: number, d: number, x: number, y: number, z: number, roll = 0) =>
  colored(placed(new THREE.BoxGeometry(w, h, d), x, y, z, 1, 1, 1, 0, 0, roll), color);

const wheel = (color: THREE.Color, radius: number, width: number, x: number, y: number, z: number) =>
  colored(placed(new THREE.CylinderGeometry(radius, radius, width, 10), x, y, z, 1, 1, 1, 0, 0, Math.PI / 2), color);

/** A clump of foliage: a jittered ball, darker underneath where its own leaves shade it. */
function lump(color: THREE.Color, radius: number, squash: number, x: number, y: number, z: number, seed: number, detail = 1): THREE.BufferGeometry {
  const source = new THREE.IcosahedronGeometry(1, detail);
  source.deleteAttribute('normal');
  source.deleteAttribute('uv');
  const geometry = mergeVertices(source);
  source.dispose();
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const px = position.getX(i);
    const py = position.getY(i);
    const pz = position.getZ(i);
    const swell = 0.82 + 0.34 * cellHash(i, seed, 11) * UNIT;
    position.setXYZ(i, x + px * radius * swell, y + py * radius * squash * swell, z + pz * radius * swell);
    const shade = (0.56 + 0.44 * (py * 0.5 + 0.5)) * (0.86 + 0.28 * cellHash(i, seed, 12) * UNIT);
    colors[i * 3] = color.r * shade;
    colors[i * 3 + 1] = color.g * shade;
    colors[i * 3 + 2] = color.b * shade;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** The ashoka of Indian avenues: a tall, narrow spire of drooping leaves on a hidden trunk. */
function spire(color: THREE.Color, seed: number): THREE.BufferGeometry {
  const profile = [[0.15, 0.9], [0.68, 1.45], [0.88, 2.2], [0.73, 2.78], [0.98, 3.72], [0.89, 4.3],
    [0.79, 5.25], [0.94, 5.9], [0.72, 6.92], [0.79, 7.52], [0.48, 8.31], [0.6, 8.89], [0.32, 9.86], [0.04, 10.6]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const source = new THREE.LatheGeometry(profile, 9);
  source.deleteAttribute('normal');
  source.deleteAttribute('uv');
  const geometry = mergeVertices(source);
  source.dispose();
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const out = 0.63 + 0.66 * cellHash(i, seed, 13) * UNIT;
    position.setXYZ(i, x * out + 0.15 * Math.sin(y), y - 0.62 * cellHash(i, seed, 14) * UNIT, z * out);
    const shade = (0.57 + 0.56 * y / 11) * (0.68 + 0.64 * cellHash(i, seed, 15) * UNIT);
    colors[i * 3] = color.r * shade;
    colors[i * 3 + 1] = color.g * shade;
    colors[i * 3 + 2] = color.b * shade;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const geometry = mergeGeometries(parts, false);
  parts.forEach(part => part.dispose());
  if (!geometry) throw new Error('Unable to assemble the Ring Road models.');
  return geometry;
}

const tone = (hex: string) => new THREE.Color(hex);

/** Fork tips and spread. The opaque mass in the distance and the sprays close up grow on the same branches. */
const NEEM_FORKS = [
  [0.32, 6.45, -0.18, 1.87], [1.98, 5.08, 0.72, 1.68], [-0.86, 5.78, 1.65, 1.52],
  [-2.17, 4.82, -0.51, 1.57], [1.26, 4.65, -1.58, 1.4], [-0.72, 5.72, -1.84, 1.59],
  [0.28, 4.45, 2.13, 1.37],
] as const;

/** The many woodland trees keep their small single-mesh models, separate from the avenue specimens. */
function treeModels(): THREE.BufferGeometry[] {
  const bark = tone('#4f4034');
  const wood = new Boughs('#685540');
  const fork = new THREE.Vector3(-0.07, 2.65, 0.05);
  wood.grow([new THREE.Vector3(), fork, new THREE.Vector3(0.26, 3.95, -0.12), new THREE.Vector3(0.32, 6, -0.18)],
    [0.35, 0.22, 0.161, 0.035], 7);
  const clumps = NEEM_FORKS.map(([x, y, z, r], i) => {
    if (i) wood.grow([fork, new THREE.Vector3(x * 0.6 - z * 0.1, y - 1.05, z * 0.56 + x * 0.18),
      new THREE.Vector3(x, y, z)], [0.14, 0.082, 0.026], 4);
    return lump(tone(y < 5 ? '#304926' : y < 6 ? '#415f2d' : '#577339'), r, 0.84, x, y, z, i + 3, 0);
  });
  const broadleaf = merged([wood.geometry(), ...clumps, lump(tone('#29412a'), 2.08, 0.73, 0, 5.2, 0, 19, 0)]);
  const ashoka = merged([
    colored(placed(new THREE.CylinderGeometry(0.11, 0.16, 1.6, 5, 1, true), 0, 0.8, 0), bark),
    spire(tone('#233f2b'), 4),
  ]);
  const shrub = merged([
    lump(tone('#3e552c'), 0.85, 0.72, 0, 0.66, 0, 5),
    lump(tone('#495f34'), 0.65, 0.75, 0.55, 0.53, 0.31, 6, 0),
  ]);
  return [broadleaf, ashoka, shrub];
}

/** Centre height, half-width and half-height of each kind's blob, for a tree of scale one. */
const BLOB = [
  { y: 5.5, w: 3.7, h: 2.3 },
  { y: 6.0, w: 1.3, h: 5.1 },
  { y: 0.75, w: 1.2, h: 0.8 },
] as const;
/** The far blob's colour for an ashoka and for a shrub, as multipliers of the plain blob's. */
const FAR_SHADE = [[1, 1, 1], [0.66, 0.8, 0.7], [1.12, 1.06, 0.92]] as const;

/** Paired crowns keep the far treeline irregular without adding any draw calls. */
function farModels(): THREE.BufferGeometry[] {
  const crown = BLOB[0];
  const ground = crown.y / crown.h;
  const trunk = colored(placed(new THREE.CylinderGeometry(0.06, 0.09, ground - 0.6, 4, 1, true), 0, -(ground + 0.6) / 2, 0), tone('#4f4034'));
  return [
    merged([trunk, lump(tone('#354c2b'), 0.78, 1.04, -0.23, -0.16, 0.06, 7, 0),
      lump(tone('#4b6338'), 0.76, 1.1, 0.25, 0.22, -0.14, 3, 0)]),
    merged([lump(tone('#334b29'), 0.96, 0.73, 0, -0.31, 0.04, 6, 0),
      lump(tone('#486037'), 0.72, 1, 0.08, 0.31, -0.04, 5, 0)]),
  ];
}

/** Leaf tints, as multipliers of each tree's own colours: plain, yellowing, blue-green, dusty, fresh and deep. */
const TINTS = [[1, 1, 1], [1.14, 1.08, 0.78], [0.84, 0.95, 1.04], [0.95, 0.86, 0.7], [1.06, 1.12, 0.9], [0.9, 1, 0.92]] as const;

const CAR = 0;
const AUTO = 1;
const BUS = 2;
const TRUCK = 3;
const PADAO_TRAFFIC = [AUTO, TRUCK, CAR, BUS, CAR, AUTO, CAR, TRUCK, BUS, CAR, AUTO, TRUCK, CAR, BUS, AUTO, CAR];
/** Length, width and the height of the lamps of a car, an auto-rickshaw, a bus and a lorry. */
const VEHICLE = [
  { length: 4.2, width: 1.75, lamps: 0.66 },
  { length: 2.7, width: 1.3, lamps: 0.85 },
  { length: 11, width: 2.5, lamps: 0.8 },
  { length: 8.4, width: 2.45, lamps: 0.95 },
] as const;
const CAR_PAINTS = ['#e8e6e1', '#c9ccce', '#2b2d31', '#8d1f1f', '#2f4f7a', '#b9b3a6', '#f1f0ec', '#5a5d61', '#7a2430'];
const BUS_PAINTS = ['#b9472f', '#2f6596', '#3f7d4a', '#d8c7a0'];
const TRUCK_PAINTS = ['#d9822b', '#e0b337', '#2f6fb0', '#b83a2f', '#3f8f6a'];

/** Every model faces +z with its wheels on y = 0. Parts in white take the instance's paint. */
function vehicleModels(): THREE.BufferGeometry[] {
  const paint = new THREE.Color(1, 1, 1);
  const glass = tone('#2d4653');
  const tyre = tone('#141414');
  const dark = tone('#2a2a2a');
  const metal = tone('#c6c8bf');
  const car = merged([
    colored(panel([[0.29, 0.77, -1.96, 1.93, 0.23], [0.44, 0.87, -2.07, 2.07, 0.18],
      [0.77, 0.875, -2.075, 2.072, 0.21], [0.94, 0.816, -1.96, 1.47, 0.24]]), paint),
    colored(panel([[0.93, 0.813, -1.68, 1.21, 0.2], [1.39, 0.712, -1.19, 0.57, 0.25]]), glass),
    colored(panel([[1.38, 0.728, -1.22, 0.6, 0.27], [1.46, 0.63, -1.1, 0.46, 0.32]]), paint),
    block(dark, 1.54, 0.11, 0.12, 0, 0.42, 2.04),
    block(dark, 1.54, 0.11, 0.12, 0, 0.42, -2.04),
    block(dark, 0.92, 0.23, 0.04, 0, 0.65, 2.08),
    block(metal, 0.96, 0.035, 0.05, 0, 0.74, 2.09),
    block(metal, 0.44, 0.13, 0.04, 0, 0.67, -2.08),
    ...[-1, 1].flatMap(side => [
      block(paint, 0.05, 0.48, 0.095, side * 0.768, 1.16, -0.34, side * 0.2),
      block(dark, 0.21, 0.12, 0.12, side * 0.89, 1.02, 0.84),
      block(metal, 0.035, 0.028, 3.4, side * 0.855, 0.81, 0),
      ...[1.32, -1.32].flatMap(z => [
        wheel(tyre, 0.32, 0.22, side * 0.8, 0.32, z),
        wheel(metal, 0.19, 0.025, side * 0.91, 0.32, z),
      ]),
    ]),
  ]);
  const green = tone('#2f7a3c');
  const yellow = tone('#e2b52a');
  const auto = merged([
    colored(panel([[0.26, 0.61, -1.31, 0.8, 0.16], [0.53, 0.64, -1.33, 0.8, 0.17]]), green),
    block(green, 1.25, 0.43, 0.92, 0, 0.71, -0.86),
    colored(panel([[0.45, 0.45, 0.69, 1.28, 0.18], [0.95, 0.56, 0.67, 1.29, 0.18]]), green),
    colored(panel([[0.94, 0.56, 0.79, 1.23, 0.17], [1.59, 0.59, 0.7, 0.88, 0.08]]), glass),
    colored(panel([[1.48, 0.65, -1.32, 0.94, 0.15], [1.65, 0.62, -1.29, 0.87, 0.17],
      [1.74, 0.49, -1.16, 0.75, 0.19]]), yellow),
    block(dark, 1.22, 0.65, 0.14, 0, 1.205, -1.24),
    block(glass, 0.85, 0.35, 0.04, 0, 1.22, -1.315),
    ...[-1, 1].map(side => block(dark, 0.05, 1.04, 0.05, side * 0.6, 1.01, 0.78)),
    block(dark, 1.1, 0.25, 0.6, 0, 0.88, -0.65),
    wheel(tyre, 0.24, 0.14, 0, 0.24, 1.0),
    wheel(tyre, 0.24, 0.14, -0.58, 0.24, -0.8),
    wheel(tyre, 0.24, 0.14, 0.58, 0.24, -0.8),
  ]);
  const bus = merged([
    block(paint, 2.5, 1.5, 11, 0, 1.25, 0),
    block(glass, 2.52, 0.95, 11.02, 0, 2.47, 0),
    block(paint, 2.5, 0.3, 11, 0, 3.1, 0),
    block(tone('#b8b6b0'), 2.3, 0.08, 10.6, 0, 3.29, 0),
    block(dark, 2.4, 0.19, 0.14, 0, 0.58, 5.51),
    block(dark, 1.29, 0.42, 0.06, 0, 1.03, 5.51),
    block(glass, 2.39, 0.55, 0.05, 0, 1.75, 5.52),
    block(dark, 0.07, 1.5, 0.08, 0, 2.21, 5.52),
    block(dark, 2.04, 0.22, 0.08, 0, 3.08, 5.52),
    block(metal, 2.54, 0.12, 10.98, 0, 1.83, 0),
    block(dark, 2.54, 0.065, 10.98, 0, 1.69, 0),
    ...Array.from({ length: 9 }, (_, i) => block(paint, 2.55, 0.98, 0.095, 0, 2.47, (i - 4) * 1.35)),
    ...[-1, 1].flatMap(side => [3.6, -2.8, -3.9].flatMap(z => [
      wheel(tyre, 0.51, 0.34, side * 1.11, 0.51, z),
      wheel(metal, 0.27, 0.035, side * 1.28, 0.51, z),
    ])),
  ]);
  const truck = merged([
    block(dark, 2.0, 0.35, 8.0, 0, 0.75, 0),
    block(paint, 2.4, 1.6, 2.0, 0, 1.45, 3.1),
    block(glass, 2.2, 0.75, 0.05, 0, 2.0, 4.11),
    block(paint, 2.42, 0.35, 2.1, 0, 2.43, 3.15),
    block(tone('#f2e6cf'), 2.45, 2.2, 5.9, 0, 2.1, -1.0),
    block(tone('#bf9d5a'), 2.3, 0.4, 5.6, 0, 3.4, -1.0),
    ...[-1, 1].flatMap(side => [3.0, -2.2, -3.25].map(z => wheel(tyre, 0.48, 0.3, side * 1.08, 0.48, z))),
  ]);
  return [car, auto, bus, truck];
}

/** Two headlamps and two tail lamps on a one-metre box, stretched by each instance to its vehicle's size. */
function lampModel(): THREE.BufferGeometry {
  const head = tone('#fff1cf');
  const tail = tone('#e0241a');
  return merged([
    block(head, 0.12, 0.09, 0.02, -0.36, 0, 0.5),
    block(head, 0.12, 0.09, 0.02, 0.36, 0, 0.5),
    block(tail, 0.1, 0.08, 0.02, -0.38, 0, -0.5),
    block(tail, 0.1, 0.08, 0.02, 0.38, 0, -0.5),
  ]);
}

interface Vehicle extends TrafficBody {
  kind: number;
  /** Its slot in its kind's instances. */
  slot: number;
  /** Its slot among the lamps. */
  id: number;
  ahead: number;
  /** z relative to the walker last frame, to hear it go by. */
  rel: number;
}

const glsl = (value: number) => value.toFixed(3);

/**
 * A stream's water: silt-brown and running towards the Ganga at a walking pace, foaming against its walls. Over
 * its last metres it takes on the river's own waves and colour, so the two meet without a seam.
 */
function streamMaterial(sun: THREE.Vector3, mirror: RiverMirror): THREE.ShaderMaterial {
  const mouthFrom = glsl(STREAM_MOUTH - 26);
  const mouthTo = glsl(STREAM_MOUTH);
  return new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      wakes: { value: Array.from({ length: MAX_WAKES }, () => new THREE.Vector4(0, 0, -100, 0)) },
      deep: { value: new THREE.Color('#4f5a3e') },
      ink: { value: new THREE.Vector4(0, 0, 0, 0) },
      waveLane: { value: new THREE.Vector4() },
      ganga: { value: new THREE.Color('#3f5f66') },
      mirror: { value: mirror.target.texture }, mirrorMatrix: { value: mirror.matrix },
      mirrorStrength: mirror.strength,
      skyColor: { value: new THREE.Color('#ddcdb2') },
      lightDirection: { value: sun },
      lightColor: { value: new THREE.Color('#ffe3ae') },
    },
    vertexShader: `${waveShader}
      attribute float streamLocal;
      attribute float streamEdge;
      varying vec3 vWorld;
      varying float vLocal;
      varying float vEdge;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        float mouth = smoothstep(${mouthFrom}, ${mouthTo}, streamLocal);
        float ripple = sin(world.x * 0.9 - time * 2.3 + world.z * 1.7) * 0.012 + sin(world.x * 0.37 - time * 1.4) * 0.01;
        world.y = mix(${glsl(STREAM_LEVEL)} + ripple, waterHeight(world.xz), mouth);
        vWorld = world.xyz;
        vLocal = streamLocal;
        vEdge = streamEdge;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `uniform float time; uniform vec3 deep; uniform vec3 ganga; uniform vec3 skyColor;
      uniform vec3 lightDirection; uniform vec3 lightColor;
      varying vec3 vWorld; varying float vLocal; varying float vEdge;
      ${riverShader}
      ${inkShader}
      void main() {
        vec2 p = vWorld.xz;
        float mouth = smoothstep(${mouthFrom}, ${mouthTo}, vLocal);
        float run = time * 1.6;
        float a = (p.x - run) * 1.25 + sin(p.y * 1.9 + p.x * 0.17) * 1.1;
        float b = (p.x - run * 1.3) * 0.5 - p.y * 2.3 + sin(p.x * 0.31 - time * 0.7) * 1.3;
        vec3 normal = normalize(vec3(cos(a) * 0.06 + cos(b) * 0.035, 1.0, sin(b) * 0.05 + sin(a) * 0.02));
        vec3 view = normalize(cameraPosition - vWorld);
        float fresnel = pow(1.0 - max(dot(view, normal), 0.0), 3.0);
        float distanceToEye = distance(cameraPosition, vWorld);
        vec3 color = mix(deep, skyColor, 0.14 + fresnel * 0.46);
        if (mouth > 0.0) {
          color = mix(color, riverColor(ganga, p, vLocal - ${glsl(RIVER_EDGE)}, normal.xz, fresnel, distanceToEye), mouth);
        }
        float glint = pow(max(dot(reflect(-lightDirection, normal), view), 0.0), 160.0);
        color += lightColor * glint * 0.7;
        float streak = smoothstep(0.55, 1.0, sin(a * 0.5 + b * 0.25)) * (1.0 - mouth);
        float foam = (1.0 - smoothstep(0.0, 0.8, vEdge)) * (0.55 + 0.45 * sin((p.x - run) * 2.6 + p.y * 5.0)) * (1.0 - mouth);
        color = mix(color, vec3(0.86, 0.84, 0.78), clamp(foam * 0.35 + streak * 0.07, 0.0, 0.6));
        float mist = smoothstep(65.0, 280.0, distanceToEye);
        color = mix(color, skyColor, mist);
        gl_FragColor = vec4(tide(color, p, normal), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * Where the world runs on past the ghats and their lanes. Behind the last houses a footpath follows the Ring Road,
 * four lanes of traffic split by a hedge; across it an ashoka avenue fronts a forest that never ends; at either end
 * of the riverfront a stream runs down to the Ganga under the road's bridge, with wooded banks beyond. The road,
 * banks and streams are a handful of static meshes. The detailed verge is culled in stretches; the forest and
 * traffic are instanced around the camera.
 */
export class WorldEdges {
  private driver: CarMotion | null = null;
  private closed = false;
  private trafficTime = 0;
  private works: RoadWorks | null = null;
  readonly group = new THREE.Group();
  /** Hears a vehicle go by or sound its horn. */
  onSound: ((kind: EffectKind, strength: number) => void) | null = null;
  private readonly water: THREE.ShaderMaterial;
  private readonly leaves: THREE.MeshStandardMaterial;
  private readonly lamps: THREE.MeshBasicMaterial;
  private readonly roadside: Roadside;
  /** Whole broadleafs, ashokas and shrubs near the camera, then the far broadleaf crowns and the far blobs. */
  private readonly forest: THREE.InstancedMesh[] = [];
  private readonly traffic: THREE.InstancedMesh[] = [];
  private readonly roadCounts: number[] = [];
  private readonly lights: THREE.InstancedMesh;
  private readonly roadShadows: THREE.InstancedMesh;
  private readonly vehicles: Vehicle[] = [];
  private readonly tree: ForestTree = { x: 0, y: 0, z: 0, kind: 0, scale: 1, yaw: 0, tint: 0 };
  private readonly counts = [0, 0, 0, 0, 0, 0];
  private readonly laidAt = new THREE.Vector2(Infinity, Infinity);
  private nearRadius = 80;
  private farRadius = 290;
  private forestDirty = true;
  private hornAt = 8;

  constructor(private readonly assets: WorldAssets, sun: THREE.Vector3, mirror: RiverMirror,
    registerLamp: (material: THREE.MeshStandardMaterial) => void) {
    this.group.name = 'Ring Road, forest and streams';
    this.water = streamMaterial(sun, mirror);
    this.leaves = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0, envMapIntensity: 0.65 });
    this.lamps = new THREE.MeshBasicMaterial({ vertexColors: true });
    const paintwork = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.15, envMapIntensity: 0.9 });
    // Only the white body panels take the instance colour, not glass, chrome or rubber.
    paintwork.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', `
        #include <color_vertex>
        if (color.r < 1.0) vColor.rgb = color.rgb;
      `);
    };
    for (const material of [this.water, this.leaves, this.lamps, paintwork]) assets.materials.add(material);
    this.buildRoad();
    this.buildMarkings();
    this.buildStreams();
    const trees = treeModels();
    this.roadside = new Roadside(this.group, assets, registerLamp);
    trees.forEach((model, kind) => {
      const mesh = this.instanced(assets.own(model), this.leaves, NEAR_CAPACITY, `forest ${['broadleaf', 'ashoka', 'shrub'][kind]}`);
      mesh.castShadow = true;
      this.forest.push(mesh);
    });
    farModels().forEach((model, kind) => {
      this.forest.push(this.instanced(assets.own(model), this.leaves, FAR_CAPACITY, `forest beyond ${kind ? 'blobs' : 'crowns'}`));
    });
    this.forest.push(this.instanced(assets.leafCluster, assets.foliage('#859f50'), NEAR_CAPACITY, 'avenue leaf sprays'));
    this.planTraffic();
    vehicleModels().forEach((model, kind) => {
      const capacity = this.vehicles.filter(vehicle => vehicle.kind === kind).length;
      this.roadCounts.push(capacity);
      const extra = PADAO_TRAFFIC.filter(k => k === kind).length;
      const mesh = this.instanced(assets.own(model), paintwork, capacity + extra, `traffic ${['cars', 'autos', 'buses', 'lorries'][kind]}`);
      mesh.count = capacity;
      mesh.castShadow = true;
      this.traffic.push(mesh);
    });
    this.lights = this.instanced(assets.own(lampModel()), this.lamps, this.vehicles.length, 'traffic lamps');
    this.lights.count = this.vehicles.length;
    // Ground the whole fleet in one draw, including on devices without a shadow map.
    const shadow = new THREE.ShaderMaterial({
      vertexShader: /* glsl */`
        varying vec2 footprint;
        varying float strength;
        void main() {
          vec4 eye = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          footprint = position.xz * 2.0;
          strength = 0.84 * (1.0 - smoothstep(45.0, 115.0, -eye.z));
          gl_Position = projectionMatrix * eye;
        }`,
      fragmentShader: /* glsl */`
        varying vec2 footprint;
        varying float strength;
        void main() {
          vec2 edge = max(abs(footprint) - vec2(0.46, 0.58), 0.0) / vec2(0.54, 0.42);
          gl_FragColor = vec4(0.004, 0.006, 0.009, strength * (1.0 - smoothstep(0.0, 1.0, length(edge))));
        }`,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    assets.materials.add(shadow);
    const patch = assets.own(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
    this.roadShadows = this.instanced(patch, shadow, this.vehicles.length + PADAO_TRAFFIC.length + 1, 'tyre contact');
    this.paintTraffic();
    this.group.updateMatrixWorld(true);
    this.group.traverse(item => { item.matrixAutoUpdate = false; });
  }

  private instanced(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number, name: string): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.name = name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    // Instances are spread around the camera; a bounding sphere computed once would soon be wrong.
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }

  /** The road end to end, its bridges, the banks beyond the streams and the streams' walls, as two merged batches. */
  private buildRoad(): void {
    const assets = this.assets;
    const ground = new GeometryBatch(assets);
    const furniture = new GeometryBatch(assets);
    const paving = assets.material('#9c8f7f', 'stone');
    const kerb = assets.material('#aaa395', 'stone');
    const concrete = assets.material('#a8a196', 'stone');
    const wall = assets.material('#8d8070', 'stone');
    const asphalt = assets.material('#57534e', 'asphalt');
    const soil = assets.material('#6b5a45', 'sand');
    const mud = assets.material('#7d7058', 'sand');
    const hedge = assets.material('#4b6b34', 'moss');
    const verge = assets.material('#8a9157', 'litter');
    const promenade = assets.material('#c79d79', 'stone');
    const floor = assets.material('#6f6c48', 'litter');
    const grass = assets.material('#7f8a52', 'litter');
    const steel = assets.material('#5d6b62');
    const top = R.surface;
    for (const { start, end, kind } of STRETCHES) {
      const from = shoreX(start);
      const shift = shoreX(end) - from;
      const bridge = kind === 'channel';
      const strip = (batch: GeometryBatch, material: THREE.Material, x1: number, x2: number, height: number,
        bottom = bridge ? DECK_BOTTOM : SLAB_BOTTOM) => batch.slab(material, from + x1, from + x2, shift, start, end, height, bottom);
      strip(ground, paving, R.kerb, R.footpath, CITY_LEVEL);
      strip(ground, kerb, R.carriageFrom, R.kerb, CITY_LEVEL + 0.03);
      strip(ground, asphalt, R.medianFrom, R.carriageFrom, top);
      strip(ground, asphalt, R.carriageTo, R.medianTo, top);
      strip(ground, kerb, R.kerbTo, R.carriageTo, CITY_LEVEL);
      if (bridge) {
        // Over a stream the median is a concrete barrier and both edges carry a parapet.
        strip(ground, concrete, R.medianTo, R.medianFrom, top + 0.45);
        strip(ground, paving, R.verge, R.kerbTo, CITY_LEVEL);
        strip(furniture, concrete, R.verge - 0.4, R.verge, CITY_LEVEL + 0.9);
        strip(furniture, concrete, R.footpath, R.footpath + 0.4, CITY_LEVEL + 0.9);
      } else {
        strip(ground, kerb, R.medianTo, R.medianTo + 0.2, top + 0.2);
        strip(ground, kerb, R.medianFrom - 0.2, R.medianFrom, top + 0.2);
        strip(ground, soil, R.medianTo + 0.2, R.medianFrom - 0.2, top + 0.16);
        strip(ground, hedge, -107.4, -106.9, top + 0.95, top + 0.1);
        strip(ground, onPromenade((start + end) / 2) ? promenade : verge, R.verge, R.kerbTo, CITY_LEVEL);
        strip(ground, floor, FOREST_FLOOR_END, R.verge, CITY_LEVEL);
      }
      if (kind === 'bank') buildBank(ground, grass, mud, wall, start, end);
      // Leave an opening at the shop, between the parked Kite and the pavement.
      const opening = start > SHOP.z && end < SHOP.z;
      const yaw = Math.atan2(-shift, start - end);
      const rail = (a: number, b: number) => {
        const z = (a + b) / 2;
        const length = (a - b) / Math.cos(yaw);
        for (const height of [1.0, 0.55])
          furniture.box(steel, shoreX(z) + R.railing, CITY_LEVEL + 0.03 + height, z, 0.05, 0.05, length, yaw);
      };
      if (opening) {
        rail(start, SHOP.z + LAY_BY);
        rail(SHOP.z - LAY_BY, end);
        const ochre = assets.material('#ebb753');
        for (const z of [SHOP.z - LAY_BY, SHOP.z + LAY_BY]) {
          const x = shoreX(z) + R.railing;
          furniture.cylinder(steel, x, CITY_LEVEL + 0.54, z, 0.063, 1.08);
          furniture.cylinder(ochre, x, CITY_LEVEL + 0.93, z, 0.064, 0.16);
          furniture.box(ochre, x - 1.72, top + 0.009, z, 2.89, 0.015, 0.093, yaw);
        }
      } else {
        rail(start, end);
      }
    }
    for (let z = SOUTH_END - POST_GAP / 2; z > NORTH_END; z -= POST_GAP) {
      if (Math.abs(z - SHOP.z) < LAY_BY) continue;
      furniture.box(steel, shoreX(z) + R.railing, CITY_LEVEL + 0.53, z, 0.06, 1.0, 0.06);
    }
    // Each stream runs between stone walls: up to a lip above the forest floor, and under the bridge up to its deck.
    for (const channel of [ASSI_STREAM, VARUNA_STREAM]) {
      const shore = shoreX((channel.from + channel.to) / 2);
      const west = R.verge - 0.4;
      const east = R.footpath + 0.4;
      for (const z of [channel.from + 0.225, channel.to - 0.225]) {
        ground.box(wall, shore + (FOREST_FLOOR_END + west) / 2, (CITY_LEVEL + 0.3 + SLAB_BOTTOM) / 2, z,
          west - FOREST_FLOOR_END, CITY_LEVEL + 0.3 - SLAB_BOTTOM, 0.45);
        ground.box(wall, shore + (west + east) / 2, (DECK_BOTTOM + SLAB_BOTTOM) / 2, z, east - west, DECK_BOTTOM - SLAB_BOTTOM, 0.45);
      }
    }
    // Where the ghats end at either stream, an embankment wall rises from the water to a stone coping, with a railing
    // along it over the lanes, the terraces and the steps, so the stream below can be seen; across the footpath it
    // stands up as a parapet. It stands a hair proud of the ghat's own end so the two never flicker.
    const lastSlices = surfaceSlices(ghats.length - 1);
    const ends = [
      { z: -0.14, height: surfaceSlices(0)[0].height, index: 0 },
      { z: -ROUTE_LENGTH + 0.14, height: lastSlices[lastSlices.length - 1].height, index: ghats.length - 1 },
    ];
    for (const end of ends) {
      const shore = shoreX(end.z);
      const bands = surfaceBands(end.height, end.index).filter(band => band.to - band.from >= 0.01);
      for (const band of bands) {
        const width = band.to - band.from;
        const middle = shore + (band.from + band.to) / 2;
        const coping = band.height + 0.14;
        furniture.box(wall, middle, (coping + SLAB_BOTTOM) / 2, end.z, width, coping - SLAB_BOTTOM, 0.32);
        for (const rise of [0.52, 0.95]) furniture.box(steel, middle, coping + rise, end.z, width + 0.02, 0.05, 0.05);
      }
      // Posts at an even spacing from the water's edge inland, each on the step or terrace under it.
      const inland = Math.min(...bands.map(band => band.from));
      for (let x = Math.max(...bands.map(band => band.to)) - 0.1; x > inland; x -= 1.6) {
        const band = bands.find(candidate => x >= candidate.from && x < candidate.to);
        if (band) furniture.box(steel, shore + x, band.height + 0.63, end.z, 0.06, 0.98, 0.06);
      }
      const crest = CITY_LEVEL + 0.85;
      furniture.box(wall, shore + (R.kerb + R.footpath) / 2, (crest + SLAB_BOTTOM) / 2, end.z,
        R.footpath - R.kerb, crest - SLAB_BOTTOM, 0.32);
    }
    ground.finish(this.group, false);
    furniture.finish(this.group, true);
  }

  /** Lane lines on the asphalt: edge lines, the yellow lines along the median and the dashes between the lanes. */
  private buildMarkings(): void {
    const positions: number[] = [];
    const colors: number[] = [];
    const white = tone('#e9e6dc');
    const yellow = tone('#e0b23a');
    const y = R.surface + 0.004;
    const quad = (color: THREE.Color, offset: number, width: number, z1: number, z2: number) => {
      const a = shoreX(z1) + offset - width / 2;
      const b = shoreX(z2) + offset - width / 2;
      positions.push(a, y, z1, a + width, y, z1, b, y, z2, a + width, y, z1, b + width, y, z2, b, y, z2);
      for (let i = 0; i < 6; i++) colors.push(color.r, color.g, color.b);
    };
    for (const { start, end } of STRETCHES) {
      quad(white, R.carriageFrom - 0.2, 0.12, start, end);
      quad(white, R.carriageTo + 0.2, 0.12, start, end);
      quad(yellow, R.medianFrom + 0.2, 0.1, start, end);
      quad(yellow, R.medianTo - 0.2, 0.1, start, end);
      // Three-metre dashes every nine metres, cut where the road bends so each follows the shore line.
      for (let k = Math.floor(end / 9); k <= Math.ceil(start / 9) + 1; k++) {
        const z1 = Math.min(k * 9, start);
        const z2 = Math.max(k * 9 - 3, end);
        if (z1 - z2 < 0.05) continue;
        quad(white, (R.carriageFrom + R.medianFrom) / 2, 0.12, z1, z2);
        quad(white, (R.medianTo + R.carriageTo) / 2, 0.12, z1, z2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(positions.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.62, metalness: 0, envMapIntensity: 0.7,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    });
    this.assets.materials.add(material);
    const mesh = new THREE.Mesh(this.assets.own(geometry), material);
    mesh.name = 'Ring Road lane lines';
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  /** Both streams as one mesh: rows across each channel, and columns closing up near the Ganga where its waves begin. */
  private buildStreams(): void {
    const columns: number[] = [];
    for (let x = FOREST_FLOOR_END; x < STREAM_MOUTH - 26; x += 8) columns.push(x);
    for (let x = STREAM_MOUTH - 26; x <= STREAM_MOUTH; x += 1) columns.push(x);
    const positions: number[] = [];
    const locals: number[] = [];
    const edges: number[] = [];
    const indices: number[] = [];
    const n = columns.length;
    for (const channel of [ASSI_STREAM, VARUNA_STREAM]) {
      const shore = shoreX((channel.from + channel.to) / 2);
      const width = channel.to - channel.from;
      const rows = Math.ceil(width / 1.5);
      const base = positions.length / 3;
      for (let r = 0; r <= rows; r++) {
        const z = channel.to - width * r / rows;
        for (const local of columns) {
          // Walls stand inside the channel inland and under the bridge; past it, the ghat's embankment and the bank.
          const inset = local < R.footpath + 0.4 ? 0.45 : 0.02;
          positions.push(shore + local, STREAM_LEVEL, z);
          locals.push(local);
          edges.push(Math.min(z - channel.from, channel.to - z) - inset);
        }
      }
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < n - 1; c++) {
          const a = base + r * n + c;
          indices.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('streamLocal', new THREE.Float32BufferAttribute(locals, 1));
    geometry.setAttribute('streamEdge', new THREE.Float32BufferAttribute(edges, 1));
    geometry.setIndex(indices);
    const mesh = new THREE.Mesh(this.assets.own(geometry), this.water);
    mesh.name = 'Assi and Varuna streams';
    this.group.add(mesh);
  }

  /** Lays the forest out around the camera again: whole trees and undergrowth near it, a blob each further out, nothing past the haze. */
  private layForest(cx: number, cz: number): void {
    this.laidAt.set(cx, cz);
    this.forestDirty = false;
    this.counts.fill(0);
    const tree = this.tree;
    const nearSq = this.nearRadius * this.nearRadius;
    const far = this.farRadius;
    this.roadside.cull(cx, cz, far);
    const farSq = far * far;
    const east = Math.floor(FOREST_EAST / FOREST_CELL);
    const jTo = Math.floor((cz + far) / FOREST_CELL);
    for (let j = Math.floor((cz - far) / FOREST_CELL); j <= jTo; j++) {
      const dz = Math.max(0, Math.abs((j + 0.5) * FOREST_CELL - cz) - FOREST_CELL / 2);
      if (dz >= far) continue;
      const half = Math.sqrt(farSq - dz * dz) + FOREST_CELL;
      const iTo = Math.min(east, Math.floor((cx + half) / FOREST_CELL));
      for (let i = Math.floor((cx - half) / FOREST_CELL); i <= iTo; i++) {
        if (treeInCell(i, j, tree)) this.plant(tree, cx, cz, nearSq, farSq);
        // Undergrowth is only worth drawing where it can be seen between the trunks.
        if (undergrowthInCell(i, j, tree)) this.plant(tree, cx, cz, nearSq, nearSq);
      }
    }
    this.forest.forEach((mesh, k) => publish(mesh, this.counts[k]));
  }

  /** Sets one tree into the forest: whole within `nearSq` of the camera, as a blob out to `farSq`. */
  private plant(tree: ForestTree, cx: number, cz: number, nearSq: number, farSq: number): void {
    // Keep clear of the far edges of the forest floor and the banks.
    const local = tree.x - shoreX(tree.z);
    if (tree.z > SOUTH_END - 6 || tree.z < NORTH_END + 6 || local < FOREST_FLOOR_END + 6
      || templeClearing(local, tree.z) || banyanClearing(local, tree.z)) return;
    const dx = tree.x - cx;
    const dy = tree.z - cz;
    const distance = dx * dx + dy * dy;
    if (distance >= farSq) return;
    const kind = tree.kind;
    const confluence = tree.z < VARUNA_STREAM.from && tree.z > VARUNA_STREAM.from - 156 && tree.x > -94;
    const near = distance < nearSq || confluence && distance < 146 * 146;
    const target = near ? kind : kind === BROADLEAF ? 3 : 4;
    const counts = this.counts;
    const slot = counts[target];
    if (slot >= (near ? NEAR_CAPACITY : FAR_CAPACITY)) return;
    counts[target] = slot + 1;
    const mesh = this.forest[target];
    const s = tree.scale;
    const c = Math.cos(tree.yaw);
    const n = Math.sin(tree.yaw);
    const matrices = mesh.instanceMatrix.array as Float32Array;
    if (near) pose(matrices, slot * 16, c, n, s, s, s, tree.x, tree.y, tree.z);
    else {
      const blob = BLOB[kind];
      pose(matrices, slot * 16, c, n, blob.w * s, blob.h * s, blob.w * s, tree.x, tree.y + blob.y * s, tree.z);
    }
    const tint = TINTS[Math.min(TINTS.length - 1, Math.floor(tree.tint * TINTS.length))];
    const shade = FAR_SHADE[near ? 0 : kind];
    const light = 0.9 + 0.2 * ((tree.tint * 7) % 1);
    if (near && (confluence || distance < 56 * 56) && local > R.verge - 21) {
      const leaf = this.forest[5];
      const tall = kind === ASHOKA;
      const layers = tall ? 6 : kind === BROADLEAF ? (distance < 40 * 40 ? NEEM_FORKS.length : 5) : 1;
      const colors = leaf.instanceColor!.array;
      for (let i = 0; i < layers && counts[5] < NEAR_CAPACITY; i++) {
        const angle = tree.yaw + i * 2.4;
        const fork = kind === BROADLEAF ? NEEM_FORKS[i] : null;
        const height = fork ? fork[1] : tall ? 2.2 + 1.48 * i : 0.78;
        const width = (fork ? 1.51 * fork[3] : tall ? 1.82 - i * 0.17 : 1.48) * s;
        const x = fork ? c * fork[0] + n * fork[2] : tall ? 0.39 * Math.sin(angle) : 0;
        const z = fork ? c * fork[2] - n * fork[0] : tall ? 0.39 * Math.cos(angle) : 0;
        const k = counts[5]++;
        pose(leaf.instanceMatrix.array as Float32Array, k * 16, Math.cos(angle), Math.sin(angle),
          width, tall ? s * 2.35 : width * 0.82, width, tree.x + x * s, tree.y + height * s, tree.z + z * s);
        const sun = light * (fork ? 0.57 + (height - 4) * 0.19 : tall ? 0.36 + 0.06 * i : 0.56);
        colors[k * 3] = tint[0] * sun;
        colors[k * 3 + 1] = tint[1] * sun;
        colors[k * 3 + 2] = tint[2] * sun;
      }
    }
    const colors = mesh.instanceColor?.array;
    if (!colors) return;
    colors[slot * 3] = tint[0] * shade[0] * light;
    colors[slot * 3 + 1] = tint[1] * shade[1] * light;
    colors[slot * 3 + 2] = tint[2] * shade[2] * light;
  }

  private planTraffic(): void {
    const slots = [0, 0, 0, 0];
    TRAFFIC_LANES.forEach((lane, l) => {
      // Autos, buses and lorries keep to the slow lanes; the fast lanes are mostly cars.
      const count = lane.slow ? 9 : 4;
      const first = this.vehicles.length;
      const spacing = TRAFFIC_HALF * 2 / count;
      for (let k = 0; k < count; k++) {
        const pick = cellHash(l, k, 21) * UNIT;
        const kind = lane.slow
          ? pick < 0.34 ? AUTO : pick < 0.66 ? CAR : pick < 0.83 ? TRUCK : BUS
          : pick < 0.78 ? CAR : pick < 0.9 ? TRUCK : BUS;
        const jitter = (cellHash(l, k, 22) * UNIT - 0.5) * 0.6;
        this.vehicles.push({ lane, kind, slot: slots[kind]++, id: this.vehicles.length,
          z: (k + jitter) * spacing + l * 37, speed: lane.speed, rel: Infinity,
          length: VEHICLE[kind].length, width: VEHICLE[kind].width, mass: [1190, 430, 9000, 6400][kind],
          ahead: first + (k + lane.heading + count) % count });
      }
    });
  }

  private paintTraffic(): void {
    const paint = new THREE.Color();
    const color = (kind: number, slot: number, id: number) => {
      const palette = kind === CAR ? CAR_PAINTS : kind === BUS ? BUS_PAINTS : kind === TRUCK ? TRUCK_PAINTS : null;
      if (palette) this.traffic[kind].setColorAt(slot, paint.set(palette[cellHash(id, 5, 23) % palette.length]));
    };
    for (const vehicle of this.vehicles) color(vehicle.kind, vehicle.slot, vehicle.id);
    const slots = [...this.roadCounts];
    PADAO_TRAFFIC.forEach((kind, i) => color(kind, slots[kind]++, this.vehicles.length + i));
    for (const mesh of this.traffic) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  enterRoad(car: CarMotion | null, closed = false, slalom?: readonly { z: number }[]): void {
    this.driver = car;
    this.closed = closed;
    this.works?.clear();
    if (!car) return;
    if (!closed) {
      car.offset = -car.direction * 1.75;
      // Place the car in a gap, never in the middle of a bus. Keep the order of each lane intact.
      for (const lane of TRAFFIC_LANES) {
        if (lane.heading !== car.direction) continue;
        const line = this.vehicles.filter(other => other.lane === lane);
        for (const other of line) other.z = car.z + wrapAlong(other.z - car.z, TRAFFIC_HALF);
        line.sort((a, b) => car.direction * (b.z - a.z));
        let behind = -16;
        for (const other of line) {
          const d = car.direction * (other.z - car.z);
          if (d > 22) continue;
          other.z = car.z + car.direction * Math.min(d, behind);
          behind = car.direction * (other.z - car.z) - 15;
        }
      }
    }
    if (!closed || slalom) {
      this.works ??= new RoadWorks(this.assets, this.group);
      this.works.place(car, slalom);
    }
  }

  get brokenBoards(): number { return this.works?.broken ?? 0; }

  get nearbyTraffic() {
    const car = this.driver;
    if (!car) return [];
    return this.vehicles.filter(v => Math.abs(v.z - car.z) < 165 && !(this.closed && v.lane.heading === car.direction))
      .map(({ id, kind, lane, z, speed, length, width }) => ({
        id, kind: ['car', 'rickshaw', 'bus', 'truck'][kind], x: shoreX(z) + lane.offset, z, speed, length, width,
        direction: lane.heading, offset: lane.offset - roadCenter(car.direction),
      }));
  }

  step(car: CarMotion, dt: number): void {
    this.moveTraffic(dt, car.z, car);
    if (this.works?.step(car, dt)) this.onSound?.('thump', 1);
  }

  private moveTraffic(dt: number, center: number, car: CarMotion | null): void {
    const span = TRAFFIC_HALF * 2;
    for (const other of this.vehicles) {
      const { lane } = other;
      const next = this.vehicles[other.ahead];
      let distance = ((next.z - other.z) * lane.heading + span) % span - (other.length + next.length) * 0.5;
      let lead = next.speed;
      if (car && !this.closed && car.direction === lane.heading &&
        Math.abs(roadCenter(car.direction) + car.offset - lane.offset) < car.halfWidth + other.width / 2 + 0.1) {
        const gap = (car.z - other.z) * lane.heading - (car.spec.length + other.length) * 0.5;
        if (gap >= 0 && gap < distance) { distance = gap; lead = Math.max(0, car.speed); }
      }
      const target = Math.max(0, Math.min(lane.speed, lead + (distance - 4) * 0.9));
      other.speed += THREE.MathUtils.clamp(target - other.speed, -10 * dt, 3 * dt);
      other.z += lane.heading * Math.min(Math.max(0, distance - 0.2), other.speed * dt);
      if (Math.abs(other.z - center) > TRAFFIC_HALF) other.z = center + wrapAlong(other.z - center, TRAFFIC_HALF);
      if (car && !this.closed && Math.abs(car.z - other.z) < 9) contactTraffic(car, other);
    }
  }

  private driveTraffic(time: number, camera: THREE.Vector3, player: THREE.Vector3, bridge: CarMotion | null): void {
    if (!this.driver) this.moveTraffic(THREE.MathUtils.clamp(time - this.trafficTime, 0, 0.05), camera.z, null);
    this.trafficTime = time;
    this.works?.draw(player.z);
    const lamps = this.lights.instanceMatrix.array as Float32Array;
    const shadows = this.roadShadows.instanceMatrix.array as Float32Array;
    let count = 0;
    const car = bridge ?? this.driver;
    if (car?.grounded) {
      const width = car.spec.width + (car.kind === 'rickshaw' ? 0.42 * Math.abs(Math.sin(car.roll)) : 0);
      pose(shadows, count++ * 16, Math.cos(car.heading), Math.sin(car.heading), width * 1.58, 1,
        car.spec.length * 1.36, car.x, car.surface + (bridge ? 0.029 : 0.012), car.z);
    }
    let passing = 0;
    for (const vehicle of this.vehicles) {
      const { lane, kind } = vehicle;
      const z = vehicle.z;
      const x = shoreX(z) + lane.offset;
      const yaw = roadYaw(z, lane.heading);
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const size = VEHICLE[kind];
      const hidden = this.closed && lane.heading === this.driver?.direction;
      const y = hidden ? -30 : R.surface;
      pose(this.traffic[kind].instanceMatrix.array as Float32Array, vehicle.slot * 16, c, s, 1, 1, 1, x, y, z);
      pose(lamps, vehicle.id * 16, c, s, size.width, 1, size.length, x, y + size.lamps, z);
      if (hidden) continue;
      if (Math.abs(z - camera.z) < 116 && Math.abs(x - camera.x) < 116) {
        pose(shadows, count++ * 16, c, s, size.width * 1.58, 1, size.length * 1.36, x, y + 0.012, z);
      }
      const rel = z - player.z;
      if (Math.abs(rel) < 30 && Math.abs(vehicle.rel) < 30 && (rel < 0) !== (vehicle.rel < 0)) {
        const close = 1 - Math.hypot(x - player.x, R.surface - player.y) / 45;
        const weight = kind === BUS || kind === TRUCK ? 1 : kind === CAR ? 0.7 : 0.55;
        if (close > 0) passing = Math.max(passing, close * weight);
      }
      vehicle.rel = rel;
    }
    if (passing > 0) this.onSound?.('pass', passing);
    // The inland highway is beyond the walkable sand. Reuse the Ring Road
    // draws, but don't mix its background vehicles into playable traffic.
    for (let k = 0; k < this.traffic.length; k++) this.traffic[k].count = this.roadCounts[k];
    if (bridge) for (let i = 0; i < PADAO_TRAFFIC.length; i++) {
      const kind = PADAO_TRAFFIC[i], mesh = this.traffic[kind], size = VEHICLE[kind];
      const dir = i % 2 ? 1 : -1;
      const offset = (Math.floor(i / 2) - 3.5) * 55 + dir * time * 9.6 + 6 * Math.sin(i * 8);
      const x = 520 + wrapAlong(offset, 225);
      const z = padaoRoadZ(x) - dir * 1.98;
      const yaw = Math.atan2(dir * 6, dir * (padaoRoadZ(x + 3) - padaoRoadZ(x - 3)));
      const c = Math.cos(yaw), s = Math.sin(yaw);
      pose(mesh.instanceMatrix.array as Float32Array, mesh.count++ * 16, c, s, 1, 1, 1, x, 1.67, z);
      if (Math.abs(x - camera.x) < 115)
        pose(shadows, count++ * 16, c, s, size.width * 1.58, 1, size.length * 1.36, x, 1.69, z);
    }
    for (const mesh of this.traffic) mesh.instanceMatrix.needsUpdate = true;
    this.lights.instanceMatrix.needsUpdate = true;
    this.roadShadows.count = count;
    this.roadShadows.instanceMatrix.needsUpdate = count > 0;
    if (time < this.hornAt - 30) this.hornAt = time + 5;
    if (time >= this.hornAt) {
      this.hornAt = time + 5 + Math.random() * 9;
      const fromRoad = Math.abs(player.x - shoreX(player.z) - (R.medianFrom + R.medianTo) / 2);
      if (fromRoad < 70) this.onSound?.('horn', 1 - fromRoad / 70);
    }
  }

  /** Called every frame with the wave clock, so the streams run with the river and the traffic with both. */
  update(time: number, camera: THREE.Vector3, player: THREE.Vector3, bridge: CarMotion | null = null): void {
    this.water.uniforms.time.value = time;
    if (this.forestDirty || Math.hypot(camera.x - this.laidAt.x, camera.z - this.laidAt.y) > FOREST_STEP) {
      this.layForest(camera.x, camera.z);
    }
    this.driveTraffic(time, camera, player, bridge);
  }

  /** Grows or shrinks the forest with the world's draw distance and the detail the machine can carry. */
  setFar(distance: number, scale: number): void {
    this.farRadius = distance + 10;
    this.nearRadius = 45 + 35 * THREE.MathUtils.clamp(scale, 0.5, 1);
    this.forestDirty = true;
  }

  tintStreams(water: THREE.ColorRepresentation, horizon: THREE.ColorRepresentation, sun: THREE.ColorRepresentation) {
    const uniforms = this.water.uniforms;
    uniforms.ganga.value.set(water);
    uniforms.deep.value.set(water).lerp(SILT, 0.5);
    uniforms.skyColor.value.set(horizon);
    uniforms.lightColor.value.set(sun);
  }

  setAtmosphere(water: string, horizon: string, sun: string, evening: boolean): void {
    this.tintStreams(water, horizon, sun);
    // Headlamps and tail lamps glow at dusk; by day they are only glass.
    this.lamps.color.setScalar(evening ? 2.2 : 1);
    this.roadside.setAtmosphere(evening);
  }

  /** Lets boats' wakes ripple into the streams' mouths as they do across the river. */
  shareWaves(waves: WaveField): void {
    this.water.uniforms.wakes.value = waves.uniforms;
    this.water.uniforms.ink.value = waves.ink;
    this.water.uniforms.waveLane.value = waves.waveLane;
  }

  /** Geometry and materials belong to the world's assets; only the instance buffers are this class's own. */
  dispose(): void {
    for (const mesh of this.forest) mesh.dispose();
    for (const mesh of this.traffic) mesh.dispose();
    this.works?.dispose();
    this.lights.dispose();
    this.roadShadows.dispose();
    this.group.removeFromParent();
  }
}

const SILT = new THREE.Color('#5b5a3a');

/** Writes a turn about y, a scale and a position straight into an instance's matrix. */
function pose(target: Float32Array, at: number, c: number, s: number, sx: number, sy: number, sz: number, x: number, y: number, z: number): void {
  target[at] = sx * c;
  target[at + 1] = 0;
  target[at + 2] = -sx * s;
  target[at + 3] = 0;
  target[at + 4] = 0;
  target[at + 5] = sy;
  target[at + 6] = 0;
  target[at + 7] = 0;
  target[at + 8] = sz * s;
  target[at + 9] = 0;
  target[at + 10] = sz * c;
  target[at + 11] = 0;
  target[at + 12] = x;
  target[at + 13] = y;
  target[at + 14] = z;
  target[at + 15] = 1;
}

/** Uploads only the instances in use. */
function publish(mesh: THREE.InstancedMesh, count: number): void {
  mesh.count = count;
  if (!count) return;
  for (const [attribute, size] of [[mesh.instanceMatrix, 16], [mesh.instanceColor, 3]] as const) {
    if (!attribute) continue;
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, count * size);
    attribute.needsUpdate = true;
  }
}

const BANK_COLUMNS = [-96, -45, -40, -35, -30, -25, -20, -15, -10, -5, 0, 4, 7, 10, 13, 16];

function sheet(positions: number[], indices: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** The top of a bank across the columns `xs`, running the stretch from `start` down to `end`. */
function bankSurface(shore: number, xs: readonly number[], start: number, end: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const n = xs.length;
  const steps = start === VARUNA_STREAM.from ? 90 : 1;
  for (let j = 0; j <= steps; j++) {
    const z = start + (end - start) * (steps === 1 ? j : (j / steps) ** 1.42);
    const shift = bankShift(z);
    for (const local of xs) {
      const dx = local + (local === R.footpath ? 0 : shift);
      positions.push(shore + dx, bankSurfaceY(dx, z), z);
    }
    if (j === steps) break;
    for (let c = j * n; c < (j + 1) * n - 1; c++) indices.push(c, c + 1, c + n, c + 1, c + n + 1, c + n);
  }
  return sheet(positions, indices);
}

/** A bank's stone face along its stream, from the bank's own profile down below the water. */
function bankSkirt(shore: number, xs: readonly number[], z: number, facing: 1 | -1): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const local of xs) positions.push(shore + local, bankSurfaceY(local, z), z);
  for (const local of xs) positions.push(shore + local, SLAB_BOTTOM, z);
  const indices: number[] = [];
  const n = xs.length;
  for (let c = 0; c < n - 1; c++) {
    if (facing < 0) indices.push(c, c + 1, c + n, c + 1, c + n + 1, c + n);
    else indices.push(c, c + n, c + 1, c + 1, c + n, c + n + 1);
  }
  return sheet(positions, indices);
}

/** The ground beyond a stream: grass falling from the road through the trees to a muddy beach, faced in stone. */
function buildBank(batch: GeometryBatch, grass: THREE.Material, mud: THREE.Material, wall: THREE.Material, start: number, end: number): void {
  const shore = shoreX(start);
  const split = BANK_COLUMNS.indexOf(4);
  const parts: [THREE.BufferGeometry, THREE.Material][] = [
    [bankSurface(shore, BANK_COLUMNS.slice(0, split + 1), start, end), grass],
    [bankSurface(shore, BANK_COLUMNS.slice(split), start, end), mud],
    // The south bank's face looks north across the Assi; the north bank's looks south across the Varuna.
    [start > 0 ? bankSkirt(shore, BANK_COLUMNS, end, -1) : bankSkirt(shore, BANK_COLUMNS, start, 1), wall],
  ];
  for (const [geometry, material] of parts) {
    batch.add(geometry, material, 0, 0, 0);
    geometry.dispose();
  }
}
