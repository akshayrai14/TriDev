import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BIKE } from './bikeMath';
import { CarMotion } from './roadMath';
import type { RoadVehicle } from './roadMath';
import { GeometryBatch, surfaceNoise } from './geometry';
import type { WorldAssets } from './geometry';
import type { Traveler } from './Traveler';

export { CarMotion, CAR_TOP_SPEED } from './roadMath';

export const GRILLE_BADGE = { y: 0.679, z: 1.891 };
export const REAR_MIRROR = { y: 1.319, z: 0.26, tilt: -0.05 };

/** The key and the grille use the same die, so their outlines line up across the cut. */
export function kiteBadge(batch: GeometryBatch, brass: THREE.Material, enamel: THREE.Material, y = 0, z = 0) {
  const bow = new THREE.Shape();
  bow.moveTo(0, 0.067).lineTo(0.067, 0).lineTo(0, -0.067).lineTo(-0.067, 0).closePath();
  const rim = new THREE.ExtrudeGeometry(bow, { depth: 0.012, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 3 });
  batch.add(rim, brass, 0, y, z - 0.006);
  rim.dispose();
  batch.box(enamel, 0, y, z, 0.061, 0.061, 0.021, 0, Math.PI / 4);
  const patina = batch.assets.material('#653d1f');
  for (const s of [-1, 1]) for (const a of [-1, 1]) {
    const from = new THREE.Vector3(s * 0.056, y, z + 0.01);
    const to = new THREE.Vector3(0, y + a * 0.056, z + 0.01);
    batch.line(patina, from, to, 0.0015);
    for (let k = 1; k < 8; k++) {
      const p = from.clone().lerp(to, k / 8);
      batch.ball(brass, p.x, p.y, p.z, 0.0023);
    }
  }
}

/** Build rounded horizontal sections, from the sills up to the crown of a panel. */
export function panel(rows: [y: number, halfWidth: number, rear: number, front: number, corner: number][], doorway = false) {
  const vertices: number[] = [];
  const triangles: number[] = [];
  const around = doorway ? 22 : 20;
  for (const [y, half, rear, front, r] of rows) {
    const offset = vertices.length / 3;
    for (let i = 0; i < 20; i++) {
      const corner = Math.floor(i / 5);
      const angle = (corner + (i % 5) / 4) * Math.PI / 2;
      vertices.push((corner === 0 || corner === 3 ? 1 : -1) * (half - r) + r * Math.cos(angle),
        y, (corner < 2 ? front - r : rear + r) + r * Math.sin(angle));
      if (doorway && i === 9) vertices.push(-half, y, Math.min(0.445, front - r), -half, y, -0.51);
    }
    for (let i = 0; i < around; i++) {
      if (doorway && i === 10) continue;
      const a = offset + i;
      const b = offset + (i + 1) % around;
      if (offset) triangles.push(a - around, a, b - around, b - around, a, b);
    }
  }
  const top = vertices.length / 3 - around;
  for (let i = 1; i < around - 1; i++) {
    if (!doorway || rows[0][0] < 0.3) triangles.push(0, i, i + 1);
    if (!doorway || rows[rows.length - 1][0] > 1.4) triangles.push(top, top + i + 1, top + i);
  }
  const part = new THREE.BufferGeometry();
  part.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  part.setIndex(triangles);
  part.computeVertexNormals();
  return part;
}

// The bottom edge of each pressed wing follows the tyre, leaving the wheel
// opening clear through full suspension travel.
function wing(side: number) {
  const points: number[] = [], indices: number[] = [];
  const stations = [-1.767, -1.663];
  for (const axle of [-1.187, 1.187]) {
    if (axle > 0) stations.push(-0.63, -0.51, 0.445, 0.63);
    for (let i = 0; i <= 36; i++) stations.push(axle - 0.401 * Math.cos(i * Math.PI / 36));
  }
  stations.push(1.663, 1.767);
  for (const z of stations) {
    const d = Math.abs(Math.abs(z) - 1.187);
    const crown = Math.sqrt(Math.max(0, 1 - (d / 0.401) ** 2));
    const bottom = 0.247 + 0.509 * crown;
    const top = 0.813 + 0.047 * crown;
    const flare = Math.max(0, 1 - d / 0.72);
    const width = 0.858 + 0.073 * flare - 0.12 * THREE.MathUtils.smoothstep(Math.abs(z), 1.62, 1.78);
    const row = [[width - 0.09, bottom + 0.02], [width - 0.02, bottom], [width, bottom + 0.026],
      [width + 0.004, (top + bottom) / 2], [width - 0.007, top - 0.035], [width - 0.038, top], [0.69, top - 0.03]];
    const n = row.length;
    for (const [j, [x, y]] of row.entries()) {
      const a = points.length / 3;
      points.push(x * side, y, z);
      if (!j || a < n || side < 0 && z === 0.445) continue;
      if (side > 0) indices.push(a - n - 1, a - n, a, a, a - 1, a - n - 1);
      else indices.push(a - n, a - n - 1, a, a - 1, a, a - n - 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function padded(batch: GeometryBatch, mat: THREE.Material, x: number, y: number, z: number,
  width: number, height: number, depth: number, radius: number, tilt = 0) {
  const cushion = new RoundedBoxGeometry(width, height, depth, 2, radius);
  batch.add(cushion, mat, x, y, z, 1, 1, 1, 0, tilt);
  cushion.dispose();
}

function frontSeats(body: GeometryBatch, leather: THREE.Material, chrome: THREE.Material) {
  const { assets } = body;
  const shadow = assets.material('#342627'), inset = assets.material('#906047');
  const piping = assets.material('#cd965e'), latch = assets.material('#ac3d27');
  const back = panel([[0.455, 0.221, -0.41, -0.252, 0.065], [0.58, 0.252, -0.429, -0.26, 0.076],
    [0.72, 0.255, -0.449, -0.279, 0.08], [0.91, 0.244, -0.478, -0.316, 0.08],
    [1.031, 0.25, -0.49, -0.344, 0.072], [1.083, 0.217, -0.49, -0.362, 0.062],
    [1.101, 0.17, -0.478, -0.378, 0.042]]);
  const bolster = new THREE.SphereGeometry(1, 20, 12);
  for (const x of [-0.35, 0.35]) {
    for (const side of [-1, 1]) {
      body.box(shadow, x + side * 0.164, 0.326, -0.143, 0.044, 0.069, 0.569);
      body.box(chrome, x + side * 0.164, 0.363, -0.153, 0.032, 0.018, 0.509);
    }
    padded(body, shadow, x, 0.399, -0.132, 0.484, 0.088, 0.493, 0.039);
    padded(body, leather, x, 0.461, -0.119, 0.509, 0.102, 0.501, 0.047, -0.049);
    body.add(back, leather, x, 0, 0);
    for (let i = -3; i <= 3; i++) {
      const u = x + i * 0.048;
      body.add(bolster, inset, u, 0.506, -0.076, 0.027, 0.016, 0.207, 0, -0.049);
      body.add(bolster, inset, u, 0.798, -0.296, 0.027, 0.247, 0.026, 0, -0.175);
    }
    for (const side of [-1, 1]) {
      const edge = x + 0.203 * side;
      body.add(bolster, leather, edge, 0.516, -0.118, 0.054, 0.067, 0.241, 0, -0.04);
      body.add(bolster, leather, edge, 0.792, -0.298, 0.053, 0.267, 0.061, 0, -0.18);
      body.line(piping, new THREE.Vector3(edge, 0.578, -0.231), new THREE.Vector3(edge, 1.018, -0.312), 0.003);
      body.line(piping, new THREE.Vector3(edge, 0.575, -0.169), new THREE.Vector3(edge, 0.55, 0.092), 0.003);
      body.cylinder(chrome, x + side * 0.067, 1.135, -0.43, 0.009, 0.12);
      body.cylinder(shadow, x + side * 0.067, 1.102, -0.43, 0.016, 0.014);
    }
    padded(body, leather, x, 1.221, -0.423, 0.273, 0.177, 0.145, 0.064, 0.075);
    padded(body, inset, x, 1.213, -0.37, 0.223, 0.141, 0.058, 0.028, 0.075);
    padded(body, shadow, x, 0.783, -0.462, 0.38, 0.27, 0.051, 0.025, -0.15);
    body.box(inset, x, 0.897, -0.507, 0.354, 0.016, 0.011);
    const buckle = x - Math.sign(x) * 0.236;
    padded(body, shadow, buckle, 0.582, -0.181, 0.042, 0.125, 0.062, 0.011, 0.26);
    body.box(latch, buckle, 0.645, -0.164, 0.028, 0.009, 0.045);
  }
  back.dispose();
  bolster.dispose();
}

function coachwork(assets: WorldAssets) {
  const body = new GeometryBatch(assets);
  const door = new GeometryBatch(assets);
  const finish = (color: string, metalness: number, roughness: number) => {
    const mat = new THREE.MeshStandardMaterial({ color, metalness, roughness });
    assets.materials.add(mat);
    return mat;
  };
  const paint = finish('#12484b', 0.56, 0.217);
  paint.onBeforeCompile = shader => {
    const panel = 'varying vec3 vCoach;\n';
    shader.vertexShader = panel + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vCoach = position;`);
    shader.fragmentShader = panel + surfaceNoise + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 side = vec2(vCoach.z + vCoach.x, vCoach.y);
        float dust = weatherNoise(side * vec2(8.0, 17.0));
        float spray = 1.0 - smoothstep(0.24, 0.53, vCoach.y + 0.11 * (dust - 0.5));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.146, 0.111, 0.075), spray * (0.1 + 0.34 * dust));`)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor += spray * 0.36 + 0.038 * dust;`);
  };
  const glass = finish('#3c5b60', 0.22, 0.122);
  glass.transparent = true;
  glass.opacity = 0.37;
  glass.depthWrite = false;
  glass.envMapIntensity = 1.65;
  const gold = finish('#d4a45f', 0.62, 0.31);
  const chrome = finish('#b5b7b6', 0.86, 0.216);
  const black = assets.material('#17191a');
  const hide = finish('#794931', 0.018, 0.51);
  const piping = assets.material('#a47b51');
  const brake = assets.material('#ff3922', 'plain', true);
  const ruby = finish('#821b17', 0.32, 0.25);
  const lamp = finish('#f1e1c0', 0.4, 0.18);
  lamp.emissive.set('#ffc678');
  lamp.emissiveIntensity = 0.72;
  const shape = (material: THREE.Material, rows: Parameters<typeof panel>[0], doorway = false) => {
    const part = panel(rows, doorway);
    body.add(part, material, 0, 0, 0);
    part.dispose();
  };
  shape(black, [[0.138, 0.604, -1.64, 1.61, 0.19], [0.275, 0.705, -1.791, 1.789, 0.24],
    [0.76, 0.718, -1.788, 1.796, 0.12]], true);
  shape(paint, [
    [0.242, 0.645, -1.756, 1.721, 0.12], [0.336, 0.73, -1.823, 1.79, 0.13],
    [0.63, 0.739, -1.853, 1.809, 0.109], [0.735, 0.748, -1.839, 1.805, 0.11],
    [0.776, 0.83, -1.833, 1.799, 0.18], [0.814, 0.845, -1.803, 1.76, 0.19],
    [0.839, 0.829, -1.766, 1.717, 0.208], [0.87, 0.757, -1.672, 1.523, 0.206],
    [0.894, 0.676, -1.44, 0.91, 0.168],
  ], true);
  shape(glass, [
    [0.856, 0.784, -1.351, 0.804, 0.128], [0.916, 0.787, -1.318, 0.769, 0.151],
    [1.145, 0.75, -1.168, 0.595, 0.175], [1.399, 0.681, -0.951, 0.329, 0.189],
    [1.438, 0.66, -0.896, 0.268, 0.19],
  ], true);
  shape(chrome, [[1.397, 0.687, -0.957, 0.341, 0.19], [1.415, 0.699, -0.946, 0.342, 0.21]]);
  shape(paint, [
    [1.413, 0.699, -0.955, 0.343, 0.21], [1.446, 0.676, -0.929, 0.32, 0.225],
    [1.481, 0.592, -0.821, 0.216, 0.245], [1.504, 0.407, -0.696, 0.091, 0.265],
  ]);
  const bar = (mat: THREE.Material, a: number[], b: number[], r: number) =>
    body.line(mat, new THREE.Vector3().fromArray(a), new THREE.Vector3().fromArray(b), r);
  const steel = finish('#545456', 0.61, 0.55);
  for (const z of [-1.187, 1.187]) bar(steel, [-0.86, 0.329, z], [0.86, 0.329, z], 0.071);
  for (const z of [-1.13, -0.54, 0.46, 1.17]) body.box(steel, 0, 0.139, z, 1.12, 0.058, 0.086);
  for (const side of [-1, 1]) {
    body.box(steel, 0.49 * side, 0.134, 0, 0.093, 0.069, 2.84);
    bar(steel, [0.24 * side, 0.112, 1.29], [0.24 * side, 0.112, -1.04], 0.032);
    bar(steel, [0.24 * side, 0.112, -1.04], [0.56 * side, 0.218, -1.82], 0.032);
    body.box(steel, 0.24 * side, 0.13, -0.69, 0.178, 0.13, 0.49);
  }
  const disc = new THREE.CylinderGeometry(1, 1, 1, 48);
  const round = (m: THREE.Material, x: number, y: number, z: number, r: number, depth: number) =>
    body.add(disc, m, x, y, z, r, depth, r, 0, Math.PI / 2);
  const hoop = new THREE.TorusGeometry(1, 0.058, 10, 48);
  const reflector = new THREE.LatheGeometry([[0.125, 0.04], [0.11, 0.025], [0.087, 0.013],
    [0.052, 0.005], [0, 0]].map(([r, h]) => new THREE.Vector2(r, h)), 32);
  const lens = new THREE.SphereGeometry(1, 32, 16);
  shape(chrome, [[0.396, 0.504, 1.79, 1.847, 0.022], [0.727, 0.532, 1.79, 1.85, 0.026]]);
  body.box(black, 0, 0.561, 1.852, 0.979, 0.287, 0.018);
  for (let i = -14; i <= 14; i++) body.cylinder(chrome, i * 0.033, 0.561, 1.864, 0.0065, 0.28);
  body.box(chrome, 0, 0.56, 1.868, 0.984, 0.012, 0.012);
  body.box(black, 0, GRILLE_BADGE.y, 1.871, 0.091, 0.091, 0.027, 0, Math.PI / 4);
  kiteBadge(body, gold, paint, GRILLE_BADGE.y, GRILLE_BADGE.z);
  body.box(chrome, 0, 0.755, -1.835, 1.31, 0.022, 0.047);
  body.box(gold, 0, GRILLE_BADGE.y, -1.85, 0.092, 0.092, 0.014, 0, Math.PI / 4);
  body.box(paint, 0, GRILLE_BADGE.y, -1.861, 0.051, 0.051, 0.01, 0, Math.PI / 4);
  body.box(black, 0, 0.251, -0.207, 1.68, 0.081, 1.73);
  body.box(black, 0, 0.553, 0.627, 1.49, 0.538, 0.047);
  for (const side of [-1, 1]) body.box(black, side * 0.737, 0.566, 0.539, 0.167, 0.591, 0.186);
  body.box(black, -0.54, 0.566, -0.53, 0.62, 0.591, 0.038);
  const mat = assets.material('#373432');
  for (const x of [-0.35, 0.35]) {
    body.box(mat, x, 0.295, 0.288, 0.475, 0.008, 0.608);
    for (let i = -6; i <= 6; i++) body.box(black, x + 0.033 * i, 0.3, 0.308, 0.013, 0.003, 0.49);
  }
  frontSeats(body, hide, chrome);
  padded(body, hide, 0, 0.494, -0.747, 1.31, 0.148, 0.423, 0.061);
  padded(body, hide, 0, 0.724, -0.931, 1.316, 0.47, 0.16, 0.073, -0.22);
  padded(body, black, 0, 0.463, -0.002, 0.181, 0.338, 0.962, 0.043);
  padded(body, hide, 0, 0.621, -0.014, 0.178, 0.061, 0.856, 0.027);
  padded(body, chrome, 0, 0.652, -0.046, 0.136, 0.008, 0.397, 0.004);
  padded(body, black, 0, 0.658, -0.046, 0.124, 0.009, 0.385, 0.004);
  padded(body, mat, 0, 0.673, -0.167, 0.111, 0.042, 0.135, 0.02);
  padded(body, hide, 0, 0.683, -0.348, 0.167, 0.095, 0.183, 0.035);
  body.cylinder(black, 0, BRAKE_PIVOT.y, BRAKE_PIVOT.z, 0.047, 0.085, Math.PI / 2);
  body.cylinder(gold, 0, BRAKE_PIVOT.y, BRAKE_PIVOT.z, 0.023, 0.088, Math.PI / 2);
  body.cylinder(steel, 0, BRAKE_PIVOT.y, BRAKE_PIVOT.z, 0.012, 0.092, Math.PI / 2);
  door.box(paint, -0.825, 0.555, -0.032, 0.076, 0.544, 0.946);
  for (const side of [-1, 1]) {
    const card = side < 0 ? door : body;
    padded(card, hide, side * 0.753, 0.579, -0.032, 0.052, 0.482, 0.911, 0.024);
    padded(card, mat, side * 0.721, 0.612, -0.052, 0.029, 0.279, 0.703, 0.013);
    padded(card, hide, side * 0.692, 0.598, -0.064, 0.091, 0.06, 0.437, 0.026);
    card.box(chrome, side * 0.701, 0.728, 0.134, 0.021, 0.023, 0.107);
    card.box(piping, side * 0.72, 0.794, -0.034, 0.014, 0.008, 0.85);
    card.box(black, side * 0.69, 0.634, 0.069, 0.041, 0.012, 0.095);
    for (const z of [0.049, 0.086]) card.box(chrome, side * 0.69, 0.641, z, 0.029, 0.004, 0.023);
  }
  door.box(chrome, -0.863, 0.803, -0.032, 0.018, 0.018, 0.946);
  door.box(chrome, -0.875, 0.744, -0.37, 0.042, 0.024, 0.164);
  door.box(chrome, -0.794, 0.889, -0.032, 0.025, 0.025, 0.946);
  for (const z of [-0.499, 0.436]) {
    const end = z < 0 ? z : 0.148;
    door.line(chrome, new THREE.Vector3(-0.79, 0.827, z), new THREE.Vector3(-0.677, 1.399, end), 0.017);
  }
  door.line(chrome, new THREE.Vector3(-0.677, 1.399, -0.499), new THREE.Vector3(-0.677, 1.399, 0.148), 0.017);
  const window = new THREE.BufferGeometry();
  window.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.784, 0.856, -0.51, -0.784, 0.856, 0.445, -0.681, 1.399, 0.14, -0.681, 1.399, -0.51,
  ], 3));
  window.setIndex([0, 1, 2, 0, 2, 3]);
  window.computeVertexNormals();
  door.add(window, glass, 0, 0, 0);
  window.dispose();
  const dash = assets.material('#343433');
  const dial = assets.material('#9ee8d7', 'plain', true);
  const walnut = assets.material('#633c2a');
  padded(body, dash, 0, 0.813, 0.558, 1.383, 0.236, 0.312, 0.042);
  padded(body, black, 0, 0.922, 0.542, 1.414, 0.064, 0.346, 0.029);
  body.box(walnut, 0, 0.87, 0.396, 1.356, 0.054, 0.02);
  body.box(chrome, 0, 0.893, 0.385, 1.354, 0.006, 0.009);
  padded(body, black, 0.355, 0.773, 0.398, 0.395, 0.128, 0.019, 0.009);
  padded(body, mat, 0.355, 0.773, 0.39, 0.383, 0.116, 0.012, 0.006);
  body.box(chrome, 0.355, 0.803, 0.379, 0.106, 0.012, 0.014);
  // Cowled analogue dials behind the sprung steering column.
  padded(body, black, -0.35, 0.947, 0.47, 0.385, 0.202, 0.219, 0.064);
  bar(black, KITE_WHEEL.toArray(), [-0.35, 0.868, 0.46], 0.035);
  for (const [x, radius] of [[-0.468, 0.04], [SPEEDO.x, 0.067], [-0.232, 0.04]]) {
    round(chrome, x, SPEEDO.y, 0.357, radius + 0.004, 0.018);
    round(black, x, SPEEDO.y, 0.346, radius, 0.009);
    for (let i = 0; i <= 28; i++) {
      const angle = (i / 28 - 0.5) * 4.66;
      const len = radius * (i % 4 ? 0.08 : 0.18);
      const r = radius * 0.93 - 0.5 * len;
      body.box(i > 24 ? ruby : dial, x - r * Math.sin(angle), SPEEDO.y + r * Math.cos(angle),
        0.341, 0.0022, len, 0.0018, 0, angle);
    }
    if (x !== SPEEDO.x) bar(lamp, [x, SPEEDO.y, 0.337], [x - 0.014, SPEEDO.y + 0.023, 0.337], 0.0017);
    round(chrome, x, SPEEDO.y, 0.334, 0.006, 0.009);
  }
  padded(body, mat, 0, 0.788, 0.418, 0.251, 0.316, 0.131, 0.032);
  for (const x of [-0.611, -0.059, 0.059, 0.611]) {
    const z = Math.abs(x) < 0.1 ? 0.349 : 0.378;
    padded(body, black, x, 0.894, z, 0.103, 0.057, 0.031, 0.012);
    for (let i = -1; i <= 1; i++) body.box(steel, x, 0.894 + 0.013 * i, z - 0.016, 0.086, 0.005, 0.007);
    body.box(chrome, x, 0.894, z - 0.021, 0.025, 0.007, 0.006);
  }
  padded(body, black, 0, 0.815, 0.345, 0.215, 0.074, 0.025, 0.009);
  body.box(dial, 0, 0.828, 0.331, 0.114, 0.007, 0.003);
  body.box(ruby, -0.019, 0.828, 0.328, 0.005, 0.016, 0.003);
  for (let i = -2; i <= 2; i++) body.box(steel, i * 0.024, 0.801, 0.329, 0.019, 0.01, 0.009);
  for (const x of [-0.08, 0.08]) {
    round(chrome, x, 0.818, 0.331, 0.017, 0.014);
    round(black, x, 0.818, 0.324, 0.014, 0.006);
  }
  for (const x of [-0.072, 0, 0.072]) {
    round(chrome, x, 0.737, 0.348, 0.028, 0.02);
    round(black, x, 0.737, 0.334, 0.024, 0.018);
    body.box(dial, x + 0.009, 0.749, 0.324, 0.003, 0.01, 0.002, 0, -0.59);
  }
  // A pleated gaiter surrounds the short gear stick ahead of the handbrake.
  padded(body, chrome, 0, 0.653, 0.248, 0.147, 0.017, 0.154, 0.008);
  const boot = new THREE.LatheGeometry([[0.072, 0], [0.065, 0.018], [0.053, 0.021], [0.061, 0.03],
    [0.037, 0.041], [0.043, 0.05], [0.024, 0.062], [0.019, 0.078]].map(([r, h]) => new THREE.Vector2(r, h)), 28);
  body.add(boot, black, 0, 0.66, 0.249);
  boot.dispose();
  bar(chrome, [0, 0.714, 0.249], [0, 0.833, 0.231], 0.01);
  body.add(lens, walnut, 0, 0.833, 0.231, 0.036, 0.037, 0.035);
  body.cylinder(gold, 0, 0.865, 0.231, 0.018, 0.004);
  body.box(black, 0, 0.868, 0.231, 0.025, 0.001, 0.002);
  for (const i of [-1, 0, 1]) body.box(black, i * 0.011, 0.868, 0.231, 0.002, 0.001, 0.018);
  body.box(black, 0, 0.894, -1.042, 1.315, 0.043, 0.466);
  shape(hide, [[0.896, 0.663, -1.052, -0.838, 0.075], [1.012, 0.651, -1.09, -0.909, 0.074],
    [1.046, 0.61, -1.068, -0.952, 0.051]]);
  bar(piping, [-0.563, 1.034, -0.934], [0.563, 1.034, -0.934], 0.006);
  padded(body, mat, 0, 1.397, -0.306, 1.256, 0.017, 1.166, 0.008);
  for (const x of [-0.33, 0.33]) padded(body, dash, x, 1.372, 0.155, 0.39, 0.027, 0.153, 0.013);
  const mirror = REAR_MIRROR;
  padded(body, black, 0, mirror.y, mirror.z + 0.023, 0.246, 0.078, 0.033, 0.016, mirror.tilt);
  padded(body, chrome, 0, mirror.y, mirror.z + 0.005, 0.224, 0.062, 0.007, 0.003, mirror.tilt);
  bar(black, [0, 1.318, 0.305], [0, 1.412, 0.245], 0.011);
  for (const side of [-1, 1]) bar(ruby, [side * 0.018, 1.29, 0.274], [0, 1.197, 0.253], 0.0018);
  body.box(gold, 0, 1.188, 0.253, 0.024, 0.024, 0.006, 0, Math.PI / 4);
  body.box(paint, 0, 1.188, 0.249, 0.014, 0.014, 0.005, 0, Math.PI / 4);
  const plate = document.createElement('canvas');
  plate.width = 320;
  plate.height = 88;
  const ink = plate.getContext('2d')!;
  ink.fillStyle = '#e8e0c8';
  ink.fillRect(0, 0, 320, 88);
  ink.fillStyle = '#21373d';
  ink.textAlign = 'center';
  ink.font = 'bold 52px monospace';
  ink.fillText('UP65 A 081', 160, 62, 302);
  const tag = finish('#ffffff', 0.13, 0.46);
  tag.map = new THREE.CanvasTexture(plate);
  tag.map.colorSpace = THREE.SRGBColorSpace;
  tag.map.anisotropy = 4;
  assets.textures.add(tag.map);
  const number = new THREE.PlaneGeometry(0.437, 0.12);
  for (const x of [-1, 1]) {
    const arch = wing(x);
    body.add(arch, paint, 0, 0, 0);
    arch.dispose();
    for (const [offset, y, z0, z1, mat, r] of [
      [0.704, 0.86, 0.701, 0.235, paint, 0.05], [0.677, 0.866, 0.766, 0.301, chrome, 0.016],
      [0.782, 0.856, -0.482, -0.545, black, 0.037], [0.79, 0.856, -0.455, -0.52, chrome, 0.012],
      [0.704, 0.854, -1.23, -0.851, paint, 0.106], [0.649, 0.858, -1.329, -0.926, chrome, 0.019],
    ] as const) bar(mat, [x * offset, y, z0], [x * (offset - 0.096), 1.428, z1], r);
    bar(chrome, [x * 0.794, 0.889, -1.208], [x * 0.794, 0.889, x < 0 ? -0.51 : 0.649], 0.014);
    if (x < 0) bar(chrome, [-0.794, 0.889, 0.445], [-0.794, 0.889, 0.649], 0.014);
    bar(black, [x * 0.611, 0.906, 0.782], [x * 0.034, 0.932, 0.769], 0.008);
    bar(black, [x * 0.46, 0.902, 0.77], [x * 0.311, 0.927, 0.772], 0.012);
    bar(chrome, [x * 0.464, 0.885, 0.796], [x * 0.443, 0.834, 1.69], 0.009);
    body.box(chrome, x * 0.866, 0.286, 0, 0.023, 0.041, 1.54);
    for (const d of [-0.51, 0.445]) body.box(black, x * 0.865, 0.55, d, 0.019, 0.5, 0.009);
    if (x > 0) {
      body.box(chrome, x * 0.875, 0.744, -0.37, 0.042, 0.024, 0.164);
      bar(chrome, [x * 0.859, 0.803, -0.51], [x * 0.859, 0.803, 0.51], 0.009);
      body.box(chrome, x * 0.674, 0.889, 0.132, 0.016, 0.011, 1.13);
    }
    bar(chrome, [x * 0.739, 0.918, 0.594], [x * 0.915, 0.99, 0.592], 0.012);
    round(chrome, x * 0.932, 1.014, 0.593, 0.069, 0.044);
    round(black, x * 0.932, 1.014, 0.569, 0.06, 0.008);
    const light = x * 0.665;
    round(paint, light, 0.636, 1.777, 0.173, 0.065);
    round(chrome, light, 0.636, 1.814, 0.148, 0.065);
    round(black, light, 0.636, 1.846, 0.131, 0.005);
    body.add(reflector, chrome, light, 0.636, 1.85, 1, 1, 1, 0, Math.PI / 2);
    body.add(lens, lamp, light, 0.636, 1.867, 0.037, 0.035, 0.024);
    body.add(lens, glass, light, 0.636, 1.89, 0.122, 0.122, 0.024);
    for (let i = -5; i <= 5; i++) {
      const chord = Math.sqrt(1 - (i / 6) ** 2);
      body.ball(glass, light + i * 0.02, 0.636, 1.89 + chord * 0.019, 0.004, 0.112 * chord, 0.007);
    }
    body.add(hoop, chrome, light, 0.636, 1.889, 0.126);
    for (const u of [0.503, 0.699]) {
      round(chrome, x * u, 0.617, -1.822, 0.099, 0.112);
      body.add(lens, ruby, x * u, 0.617, -1.874, 0.088, 0.088, 0.027);
      body.add(hoop, brake, x * u, 0.617, -1.892, 0.067);
      body.add(lens, u > 0.6 ? brake : ruby, x * u, 0.617, -1.898, 0.05, 0.05, 0.012);
    }
    round(chrome, x * 0.56, 0.218, -1.822, 0.053, 0.168);
    round(black, x * 0.56, 0.218, -1.907, 0.043, 0.006);
    for (const end of [-1, 1]) {
      body.add(disc, black, x * 0.737, 0.43, end * 1.187, 0.307, 0.022, 0.37, 0, 0, Math.PI / 2);
      bar(chrome, [x * 0.68, 0.357, end * 1.854], [x * 0.835, 0.364, end * 1.718], 0.049);
      body.box(chrome, x * 0.379, 0.383, end * 1.857, 0.06, 0.172, 0.095);
      body.box(black, x * 0.379, 0.383, end * 1.902, 0.037, 0.146, 0.016);
    }
    shape(chrome, [[0.311, 0.688, x * 1.858 - 0.016, x * 1.858 + 0.016, 0.014],
      [0.324, 0.713, x * 1.858 - 0.041, x * 1.858 + 0.041, 0.031],
      [0.389, 0.713, x * 1.858 - 0.041, x * 1.858 + 0.041, 0.031],
      [0.403, 0.688, x * 1.858 - 0.016, x * 1.858 + 0.016, 0.014]]);
    body.box(black, 0, 0.5, x * 1.878, 0.465, 0.145, 0.036);
    body.add(number, tag, 0, 0.5, x * 1.898, 1, 1, 1, x < 0 ? Math.PI : 0);
  }
  const meshes = body.finish(new THREE.Group());
  for (const mesh of door.finish(new THREE.Group())) {
    mesh.name = 'Driver door';
    meshes.push(mesh);
  }
  number.dispose();
  disc.dispose();
  hoop.dispose();
  reflector.dispose();
  lens.dispose();
  for (const m of meshes) if (m.material === glass) m.castShadow = false;
  return meshes;
}

function alloy(assets: WorldAssets, doubleSided = false) {
  const parts = new GeometryBatch(assets);
  const rubber = assets.material('#1b1c1e');
  const moulding = assets.material('#343435');
  const steel = new THREE.MeshStandardMaterial({ color: '#c3bfaf', metalness: 0.79, roughness: 0.25 });
  assets.materials.add(steel);
  // The crown and rain channels sit inside the rolling radius used by the axles.
  const shoulder = [[0.201, 0.088], [0.216, 0.099], [0.244, 0.105], [0.273, 0.104],
    [0.302, 0.096], [0.321, 0.084], [0.328, 0.068], [0.328, 0.046], [0.321, 0.043],
    [0.321, 0.038], [0.329, 0.035], [0.329, 0.005], [0.321, 0.003]];
  const tyre = new THREE.LatheGeometry([...shoulder.map(([r, x]) => new THREE.Vector2(r, -x)),
    ...shoulder.reverse().map(([r, x]) => new THREE.Vector2(r, x))], 64);
  parts.add(tyre, rubber, 0, 0, 0, 1, 1, 1, 0, 0, Math.PI / 2);
  tyre.dispose();
  const drum = new THREE.CylinderGeometry(1, 1, 1, 56);
  const disc = (mat: THREE.Material, x: number, r: number, depth: number) =>
    parts.add(drum, mat, x, 0, 0, r, depth, r, 0, 0, Math.PI / 2);
  disc(rubber, 0, 0.218, 0.148);
  const ring = (mat: THREE.Material, x: number, r: number, thickness: number) => {
    const hoop = new THREE.TorusGeometry(r, thickness, 6, 64);
    parts.add(hoop, mat, x, 0, 0, 1, 1, 1, Math.PI / 2);
    hoop.dispose();
  };
  for (const side of doubleSided ? [-1, 1] : [1]) {
    ring(moulding, side * 0.104, 0.244, 0.0022);
    ring(moulding, side * 0.099, 0.29, 0.002);
    ring(steel, side * 0.102, 0.198, 0.01);
    ring(steel, side * 0.1, 0.185, 0.004);
    disc(assets.material('#454444'), side * 0.078, 0.155, 0.012);
    disc(moulding, side * 0.087, 0.094, 0.012);
    disc(steel, side * 0.1, 0.083, 0.029);
    disc(rubber, side * 0.116, 0.045, 0.008);
    ring(steel, side * 0.119, 0.042, 0.003);
    parts.add(assets.box, assets.material('#ddad65'), side * 0.121, 0, 0, 0.004, 0.04, 0.04, 0, Math.PI / 4);
    for (let i = 0; i < 5; i++) {
      const angle = Math.PI * 2 * i / 5;
      const y = 0.062 * Math.cos(angle), z = 0.062 * Math.sin(angle);
      parts.cylinder(rubber, side * 0.114, y, z, 0.012, 0.008, Math.PI / 2);
      parts.cylinder(steel, side * 0.119, y, z, 0.007, 0.009, Math.PI / 2);
    }
    for (let i = 0; i < 10; i++) {
      const a = Math.PI * (i + 0.5) / 5;
      for (const branch of [-1, 1]) {
        const t = a + branch * 0.076;
        parts.add(assets.box, steel, side * 0.099, 0.132 * Math.cos(t), 0.132 * Math.sin(t),
          0.019, 0.126, 0.013, 0, a + branch * 0.137, 0.06 * side);
      }
    }
    for (let i = 0; i < 56; i++) {
      const t = Math.PI * i / 28;
      parts.add(assets.box, moulding, side * 0.082, 0.316 * Math.cos(t), 0.316 * Math.sin(t),
        0.031, 0.01, 0.014, 0, t, -0.55 * side);
    }
  }
  drum.dispose();
  return parts.finish(new THREE.Group());
}

const DRIVER_ROOT = new THREE.Vector3(0, -0.17, 0.124);
const KITE_SEAT = new THREE.Vector3(-0.35, -0.235, -0.193);
const KITE_WHEEL = new THREE.Vector3(-0.35, 0.993, 0.205);
const SPEEDO = new THREE.Vector3(-0.35, 0.955, 0.337);
const BRAKE_PIVOT = new THREE.Vector3(0, 0.695, -0.184);
const BRAKE_GRIP = 0.258;
const RIM = 0.166;
const STEERING_POST = new THREE.Vector3(0, 0.99, 0.557);
const GRIP = 0.203;
const leftGrip = new THREE.Vector3();
const rightGrip = new THREE.Vector3();
const leverGrip = new THREE.Vector3();
const feet = [new THREE.Vector3(), new THREE.Vector3()] as const;

function pedalPad(assets: WorldAssets) {
  const parts = new GeometryBatch(assets);
  const shoe = assets.material('#393638');
  const edge = assets.material('#b7b1a1');
  const tread = BIKE.pedalTread;
  padded(parts, edge, 0, 0, 0, 0.093, 0.019, 0.115, 0.009);
  padded(parts, shoe, 0, 0.01, 0, 0.086, 0.007, 0.108, 0.003);
  for (let i = -3; i <= 3; i++) parts.box(edge, 0, tread - 0.002, 0.015 * i, 0.068, 0.004, 0.005);
  const bend = new THREE.Vector3(0, -0.046, 0.098);
  parts.line(shoe, new THREE.Vector3(0, -0.014, 0), bend, 0.012);
  parts.line(shoe, bend, new THREE.Vector3(0, 0.188, 0.292), 0.011);
  return parts.finish(new THREE.Group());
}

function brakeLever(assets: WorldAssets) {
  const parts = new GeometryBatch(assets);
  const leather = assets.material('#37201b');
  const rib = assets.material('#754331');
  const brass = assets.material('#edb55e');
  const steel = new THREE.MeshStandardMaterial({ color: '#d6cec2', roughness: 0.26, metalness: 0.68 });
  assets.materials.add(steel);
  const barrel = new THREE.CylinderGeometry(1, 1, 1, 32);
  const section = (mat: THREE.Material, z: number, radius: number, length: number) =>
    parts.add(barrel, mat, 0, 0, z, radius, length, radius, 0, Math.PI / 2);
  section(steel, 0.106, 0.014, 0.199);
  section(leather, 0.075, 0.02, 0.075);
  section(brass, 0.112, 0.021, 0.006);
  section(leather, BRAKE_GRIP, 0.025, 0.152);
  for (const end of [-1, 1]) section(brass, BRAKE_GRIP + end * 0.073, 0.026, 0.008);
  for (let i = -7; i <= 7; i++) {
    const z = BRAKE_GRIP + 0.009 * i;
    section(rib, z, 0.0254, 0.0011);
    parts.box(brass, 0.019, 0.016, z, 0.002, 0.002, 0.004);
  }
  section(steel, 0.342, 0.012, 0.02);
  parts.ball(steel, 0, 0, 0.352, 0.012, 0.012, 0.005);
  barrel.dispose();
  return parts.finish(new THREE.Group());
}

function steeringWheel(assets: WorldAssets) {
  const parts = new GeometryBatch(assets);
  const leather = assets.material('#271b17'), steel = assets.material('#a99f84');
  const rim = new THREE.TorusGeometry(RIM, 0.015, 12, 64);
  parts.add(rim, leather, 0, 0, 0);
  rim.dispose();
  parts.ball(leather, 0, 0, 0, 0.053, 0.053, 0.048);
  parts.add(assets.cylinder, steel, 0, 0, -0.043, 0.035, 0.01, 0.035, 0, Math.PI / 2);
  parts.box(assets.material('#17484c'), 0, 0, -0.05, 0.036, 0.036, 0.005, 0, Math.PI / 4);
  parts.box(steel, 0, 0, -0.054, 0.021, 0.021, 0.005, 0, Math.PI / 4);
  for (let i = 0; i < 3; i++) {
    const t = [0, 1.78, -1.78][i];
    const dx = Math.sin(t), dy = -Math.cos(t);
    parts.box(steel, dx * 0.099, dy * 0.099, 0, 0.032, 0.132, 0.012, 0, t);
    parts.box(leather, dx * 0.1, dy * 0.1, -0.006, 0.021, 0.086, 0.005, 0, t);
    parts.ball(leather, dx * 0.148, dy * 0.148, 0, 0.022, 0.022, 0.014);
  }
  return parts.finish(new THREE.Group());
}

function autoBars(assets: WorldAssets) {
  const parts = new GeometryBatch(assets);
  const chrome = assets.material('#d1ceb7');
  const rubber = assets.material('#172428');
  parts.cylinder(chrome, 0, 0, 0, 0.016, 0.48, Math.PI / 2);
  parts.box(rubber, 0, 0.018, 0, 0.145, 0.082, 0.098);
  for (const side of [-1, 1]) {
    parts.cylinder(rubber, side * GRIP, 0, 0, 0.022, 0.103, Math.PI / 2);
    parts.cylinder(chrome, side * 0.258, 0, 0, 0.022, 0.009, Math.PI / 2);
  }
  return parts.finish(new THREE.Group());
}

function autoBody(assets: WorldAssets) {
  const body = new GeometryBatch(assets);
  const green = assets.material('#137350');
  const gold = assets.material('#ffb72c');
  const chrome = assets.material('#d1ceb7');
  const trim = assets.material('#172428');
  const glass = assets.material('#284558');
  const windscreen = new THREE.MeshStandardMaterial({
    color: '#7499ab', metalness: 0.35, roughness: 0.15, transparent: true, opacity: 0.28, depthWrite: false,
  });
  assets.materials.add(windscreen);
  const brake = assets.material('#ff3922', 'plain', true);
  const lamp = assets.material('#ffedb1', 'plain', true);
  const shell = (material: THREE.Material, rows: Parameters<typeof panel>[0]) => {
    const shape = panel(rows);
    body.add(shape, material, 0, 0, 0);
    shape.dispose();
  };
  shell(green, [[0.154, 0.56, -1.24, 0.71, 0.14], [0.205, 0.63, -1.32, 0.79, 0.16]]);
  shell(green, [[0.2, 0.63, -1.32, -0.42, 0.14], [0.59, 0.63, -1.31, -0.46, 0.13]]);
  shell(green, [[0.58, 0.63, -1.32, -1, 0.13], [0.89, 0.63, -1.31, -1.05, 0.12]]);
  shell(green, [[0.2, 0.43, 0.69, 0.806, 0.05], [0.48, 0.44, 0.69, 1.27, 0.17],
    [0.8, 0.53, 0.68, 1.26, 0.21], [1.05, 0.535, 0.68, 1.13, 0.19]]);
  shell(windscreen, [[1.04, 0.528, 0.94, 1.12, 0.086], [1.673, 0.568, 0.78, 0.894, 0.055]]);
  shell(trim, [[0.83, 0.634, -1.31, -1.06, 0.09], [1.673, 0.62, -1.23, -1.07, 0.07]]);
  shell(gold, [[1.666, 0.648, -1.29, 0.937, 0.15], [1.706, 0.657, -1.284, 0.94, 0.15],
    [1.765, 0.599, -1.22, 0.85, 0.16], [1.79, 0.48, -1.12, 0.77, 0.23]]);
  body.box(chrome, 0, 1.223, -1.275, 0.84, 0.36, 0.036);
  body.box(glass, 0, 1.223, -1.298, 0.808, 0.324, 0.03);
  body.box(gold, 0, 0.85, -1.32, 1.1, 0.063, 0.024);
  body.box(gold, 0, 0.422, -1.321, 0.394, 0.112, 0.027);
  body.box(trim, 0, 0.42, -1.339, 0.296, 0.021, 0.007);
  body.box(chrome, 0, 0.322, -1.316, 1.25, 0.059, 0.062);
  for (let slat = 0; slat < 5; slat++) body.box(trim, 0, 0.566 + slat * 0.048, -1.32, 0.64, 0.026, 0.035);
  body.box(trim, 0, 0.642, -0.716, 1.175, 0.113, 0.52);
  body.box(trim, 0, 0.848, -1.005, 1.175, 0.408, 0.128);
  body.box(trim, 0, 0.21, 0.125, 1.15, 0.012, 1.13);
  body.box(green, 0, 0.348, 0.092, 0.476, 0.272, 0.303);
  body.box(trim, 0, 0.522, DRIVER_ROOT.z, 0.59, 0.096, 0.335);
  body.box(trim, 0, 0.72, -0.047, 0.566, 0.46, 0.068);
  body.line(chrome, new THREE.Vector3(0, 0.21, 0.662), STEERING_POST, 0.026);
  body.line(trim, new THREE.Vector3(-0.37, 1.085, 1.115), new THREE.Vector3(0.09, 1.192, 1.074), 0.012);
  body.box(trim, 0, 0.155, -0.235, 1.06, 0.024, 1.99);
  body.cylinder(trim, 0, 0.156, -0.94, 0.047, 1.14, Math.PI / 2);
  body.box(trim, 0, 0.138, -0.776, 0.47, 0.076, 0.48);
  for (let fin = 0; fin < 6; fin++) body.box(chrome, 0, 0.099, -0.95 + fin * 0.066, 0.35, 0.016, 0.021);
  body.line(chrome, new THREE.Vector3(0.185, 0.127, -0.7), new THREE.Vector3(0.338, 0.127, -1.27), 0.025);
  body.ball(gold, 0, 0.501, 1.06, 0.185, 0.084, 0.26);
  body.ball(chrome, 0, 0.801, 1.24, 0.132, 0.132, 0.082);
  body.ball(lamp, 0, 0.801, 1.283, 0.111, 0.111, 0.053);
  for (const side of [-1, 1]) {
    body.box(trim, side * 0.381, 0.137, -0.11, 0.073, 0.064, 1.68);
    body.line(trim, new THREE.Vector3(side * 0.381, 0.135, 0.621), new THREE.Vector3(side * 0.106, 0.248, 1.06), 0.028);
    body.box(trim, side * 0.619, 0.2, 0.078, 0.082, 0.082, 1.15);
    body.box(brake, side * 0.461, 0.633, -1.315, 0.127, 0.183, 0.033);
    body.box(gold, side * 0.461, 0.741, -1.314, 0.127, 0.047, 0.033);
    body.box(trim, side * 0.616, 0.94, -0.17, 0.047, 1.47, 0.053);
    body.box(gold, side * 0.626, 1.614, -0.17, 0.045, 0.116, 1.923);
    body.box(trim, side * 0.626, 1.555, -0.17, 0.046, 0.015, 1.923);
    body.box(chrome, side * 0.618, 0.747, -0.56, 0.035, 0.032, 0.79);
    body.line(trim, new THREE.Vector3(side * 0.486, 0.99, 0.982), new THREE.Vector3(side * 0.568, 1.675, 0.82), 0.035);
    body.line(chrome, new THREE.Vector3(side * 0.483, 1.01, 0.883), new THREE.Vector3(side * 0.674, 1.158, 0.988), 0.016);
    body.ball(trim, side * 0.679, 1.163, 0.985, 0.065, 0.086, 0.031);
    body.ball(glass, side * 0.681, 1.163, 0.968, 0.056, 0.073, 0.028);
  }
  const meshes = body.finish(new THREE.Group());
  for (const mesh of meshes) if (mesh.material === windscreen) mesh.castShadow = false;
  return meshes;
}

export class StreetCar extends CarMotion {
  readonly group = new THREE.Group();
  readonly door = new THREE.Group();
  readonly handbrake = new THREE.Group();
  private readonly chassis = new THREE.Group();
  private readonly shell = new THREE.Group();
  readonly handlebar?: THREE.Group;
  readonly steeringWheel?: THREE.Group;
  private readonly needle = new THREE.Group();
  private readonly pedals: THREE.Group[] = [];
  private pressure = 0;
  private readonly wheels: THREE.Group[] = [];
  private readonly crushed: THREE.BufferGeometry[] = [];
  private readonly brake = new THREE.MeshStandardMaterial({ color: '#a61d12', emissive: '#ff280e', roughness: 0.27 });

  constructor(assets: WorldAssets, z: number, kind: RoadVehicle = 'car', bridge = false) {
    super(z, kind, bridge);
    const auto = kind === 'rickshaw';
    this.group.add(this.chassis);
    this.chassis.add(this.shell);
    this.door.position.set(-0.86, 0, 0.445);
    if (!auto) this.shell.add(this.door);
    const body = auto ? assets.sharedModel('auto-body', () => autoBody(assets)) : assets.sharedModel('kite-body', () => coachwork(assets));
    for (const source of body) {
      const mesh = source.clone();
      if (source.material === assets.material('#ff3922', 'plain', true)) mesh.material = this.brake;
      if (mesh.name === 'Driver door') {
        mesh.position.sub(this.door.position);
        this.door.add(mesh);
      } else this.shell.add(mesh);
    }
    if (auto) {
      this.handlebar = new THREE.Group();
      this.handlebar.position.copy(STEERING_POST);
      for (const mesh of assets.sharedModel('auto-bars', () => autoBars(assets))) this.handlebar.add(mesh.clone());
      this.shell.add(this.handlebar);
    } else {
      this.steeringWheel = new THREE.Group();
      this.steeringWheel.position.copy(KITE_WHEEL);
      for (const mesh of assets.sharedModel('kite-wheel-rim', () => steeringWheel(assets))) this.steeringWheel.add(mesh.clone());
      this.handbrake.position.copy(BRAKE_PIVOT);
      for (const mesh of assets.sharedModel('kite-handbrake', () => brakeLever(assets))) this.handbrake.add(mesh.clone());
      this.shell.add(this.steeringWheel, this.handbrake);
      const hand = new THREE.Mesh(assets.box, assets.material('#ff6b32', 'plain', true));
      hand.position.y = 0.021;
      hand.scale.set(0.003, 0.068, 0.001);
      this.needle.add(hand);
      this.needle.position.copy(SPEEDO);
      this.shell.add(this.needle);
      const pads = assets.sharedModel('kite-pedal', () => pedalPad(assets));
      for (const [i, name] of ['Clutch', 'Brake', 'Accelerator'].entries()) {
        const pedal = new THREE.Group();
        pedal.name = name;
        for (const part of pads) pedal.add(part.clone());
        if (i === 2) pedal.scale.set(0.77, 1, 1.18);
        this.shell.add(pedal);
        this.pedals.push(pedal);
      }
      this.placePedals(0);
    }
    const rim = assets.sharedModel('kite-wheel', () => alloy(assets));
    const axles = auto ? [[-1, -0.94], [1, -0.94], [0, 1.06]] : [[-1, -1.187], [1, -1.187], [-1, 1.187], [1, 1.187]];
    for (const [side, axle] of axles) {
      const wheel = new THREE.Group();
      wheel.position.set(side * (auto ? 0.57 : 0.861), auto ? 0.24 : 0.329, axle);
      if (auto) wheel.scale.setScalar(0.24 / 0.329);
      for (const source of side ? rim : assets.sharedModel('auto-front-wheel', () => alloy(assets, true))) {
        const mesh = source.clone();
        if (side < 0) mesh.rotation.y = Math.PI;
        wheel.add(mesh);
      }
      this.chassis.add(wheel);
      this.wheels.push(wheel);
    }
    this.pose(0);
  }

  rearWheel(side: number) {
    return this.wheels[side < 0 ? 0 : 1];
  }

  private crumple() {
    // The showroom, parked and retry Kites share the undamaged body.
    const side = this.jumpSide;
    for (const part of this.shell.children) {
      if (!(part instanceof THREE.Mesh)) continue;
      const original = part.geometry as THREE.BufferGeometry;
      original.computeBoundingBox();
      if (original.boundingBox!.max.z < 0.89) continue;
      const mesh = original.clone();
      const v = mesh.attributes.position;
      for (let i = 0; i < v.count; i++) {
        const x = v.getX(i), y = v.getY(i), z = v.getZ(i);
        if (z < 0.89) continue;
        const fold = THREE.MathUtils.smoothstep(z, 0.89, 1.87);
        const corner = THREE.MathUtils.smoothstep(side * x, -0.55, 0.72);
        const ridge = Math.sin(Math.PI * fold) * THREE.MathUtils.smoothstep(y, 0.38, 0.86);
        const buckle = Math.sin(12 * (z - 0.89) + 3 * side * x);
        v.setXYZ(i, x * (1 + fold * 0.09) - side * fold * 0.09 * corner,
          y + ridge * (0.22 + 0.19 * corner) + fold * (0.15 - 0.22 * corner + 0.055 * buckle),
          z - fold * (0.38 + 0.31 * corner + 0.06 * buckle));
      }
      mesh.computeVertexNormals();
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
      part.geometry = mesh;
      this.crushed.push(mesh);
    }
    for (const wheel of this.wheels) if (wheel.position.z > 0)
      wheel.position.z -= wheel.position.x * side > 0 ? 0.27 : 0.14;
  }

  pose(dt: number, braking = false, odometer?: number, rearOdometer = odometer): void {
    const auto = this.kind === 'rickshaw';
    if (this.jump === 'wreck' && !this.crushed.length) this.crumple();
    this.brake.emissiveIntensity = braking ? 3.5 : 0.18;
    this.group.position.set(this.x, this.surface, this.z);
    this.group.rotation.y = this.heading;
    const lift = auto ? this.roll - THREE.MathUtils.clamp(this.roll, -0.105, 0.105) * Math.cos(this.roll) : 0;
    const sin = Math.sin(lift);
    const cos = Math.cos(lift);
    this.chassis.rotation.x = this.airPitch;
    const tumbling = this.jump === 'fall' || this.jump === 'wreck' || this.jump === 'splash';
    this.chassis.rotation.z = tumbling ? this.roll : lift;
    const rise = Math.max(0.63 * Math.abs(sin) + 0.2 * (1 - cos) * cos, 0.657 * Math.abs(sin) - 0.25 * cos);
    this.chassis.position.set(0.82 * sin, this.jump === 'wreck' ? this.crashClearance : rise, 0);
    const bump = this.jump === 'wreck' || this.jump === 'caught'
      ? Math.sin(this.jumpTime * 19) * Math.exp(-this.jumpTime * 6) : 0;
    this.shell.rotation.set(this.pitch * cos + bump * (this.jump === 'wreck' ? 0.035 : 0.106), 0, this.roll - this.chassis.rotation.z);
    if ((this.jump === 'aboard' || this.jump === 'land') && this.jumpTime < 0.3)
      this.shell.position.y = -0.052 * Math.sin(this.jumpTime * Math.PI / 0.3);
    else this.shell.position.y = 0;
    if (this.handlebar) this.handlebar.rotation.y = this.wheelAngle;
    if (this.steeringWheel) this.steeringWheel.rotation.set(0.38, 0, -0.74 * Math.tanh(this.wheelAngle * 16));
    const speed = this.carried ? this.speed - this.trainSpeed : this.speed;
    this.needle.rotation.z = (Math.min(1, Math.abs(speed) / this.spec.top) - 0.5) * 4.66;
    for (const wheel of this.wheels) {
      const travel = wheel.position.z < 0 ? rearOdometer : odometer;
      const lock = this.jump === 'aboard' && wheel.position.z < 0 ? 1 - 0.94 * this.slip : 1;
      const spin = travel !== undefined ? travel / wheel.position.y
        : this.bridge && this.crossingTime <= 0 ? speed * this.crossingTime / wheel.position.y
        : wheel.rotation.x + speed * lock * dt / wheel.position.y;
      const buckle = this.jump === 'wreck' && wheel.position.z > 0 ? Math.sign(wheel.position.x) : 0;
      const bent = buckle * this.jumpSide > 0 ? 0.57 : 0.32;
      wheel.rotation.set(spin, wheel.position.z > 0 ? this.wheelAngle + buckle * bent : 0, buckle * bent * 0.5, 'YXZ');
    }
  }

  private placePedals(pressure: number): void {
    const [clutch, brake, gas] = this.pedals;
    const transfer = THREE.MathUtils.smoothstep(-pressure, 0, 0.38);
    const stop = THREE.MathUtils.smoothstep(-pressure, 0.38, 1);
    const push = Math.max(0, pressure);
    clutch.position.set(-0.503, 0.38, 0.45);
    clutch.rotation.x = -0.49;
    brake.position.set(-0.357, 0.393 - 0.018 * stop, 0.432 + 0.034 * stop);
    brake.rotation.x = -0.46 - 0.075 * stop;
    gas.position.set(-0.209, 0.391 - 0.011 * push, 0.456 + 0.038 * push);
    gas.rotation.x = -0.5 - 0.09 * push;
    feet[0].copy(clutch.position).sub(KITE_SEAT);
    feet[1].lerpVectors(gas.position, brake.position, transfer).sub(KITE_SEAT);
    feet[1].y += 0.036 * Math.sin(Math.PI * transfer);
  }

  seatDriver(driver: Traveler, brakeReach = 0, pedal = 0, dt = 0): void {
    const rider = driver.group;
    const bar = this.handlebar ?? this.steeringWheel!;
    const seat = this.handlebar ? DRIVER_ROOT : KITE_SEAT;
    const grip = this.handlebar ? GRIP : RIM;
    // Seat, feet and bars share the sprung body, including during a rollover.
    this.shell.localToWorld(rider.position.copy(seat));
    this.shell.getWorldQuaternion(rider.quaternion);
    leftGrip.set(-grip, 0, 0).applyQuaternion(bar.quaternion).add(bar.position).sub(seat);
    rightGrip.set(grip, 0, 0).applyQuaternion(bar.quaternion).add(bar.position).sub(seat);
    if (this.steeringWheel && brakeReach > 0) {
      leverGrip.set(0, 0, BRAKE_GRIP).applyQuaternion(this.handbrake.quaternion).add(this.handbrake.position).sub(seat);
      rightGrip.lerp(leverGrip, brakeReach);
      rightGrip.y += 0.05 * Math.sin(Math.PI * brakeReach);
    }
    driver.setSeated(1);
    if (this.handlebar) driver.seatedReach(leftGrip, rightGrip, 0.21, -0.17);
    else {
      // Live driving eases across from gas to brake. A film supplies the exact pose on every seek.
      this.pressure = dt ? THREE.MathUtils.damp(this.pressure, pedal, 14, dt) : pedal;
      this.placePedals(this.pressure);
      driver.seatedReach(leftGrip, rightGrip, 0.105 + 0.4 * this.pitch, -0.1 - 0.45 * this.airPitch, feet);
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const geometry of this.crushed) geometry.dispose();
    this.brake.dispose();
  }
}
