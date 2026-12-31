import * as THREE from 'three';
import { GeometryBatch, type WorldAssets } from './geometry';
import { CITY_LEVEL, sandEdge, shoreX, type Solid } from './ghatMath';
import { padaoRoadZ, VARUNA_STREAM } from './edgeMath';
import { seededRandom } from './math';
import { BRIDGE } from './navik';
import { sandHeight } from './waterMath';

export const BOATYARD = { x: sandEdge(BRIDGE.z + 32) + 8, z: BRIDGE.z + 32 };

// Trace the planks down to the keel and back up the inside of the boat.
const hullSection = [[-1, 1], [-0.91, 0.45], [-0.64, 0.06], [-0.29, -0.14],
  [0.29, -0.14], [0.64, 0.06], [0.91, 0.45], [1, 1], [0.94, 1],
  [0.85, 0.48], [0.59, 0.14], [0.29, -0.03], [-0.29, -0.03], [-0.59, 0.14], [-0.85, 0.48], [-0.94, 1], [-1, 1]];

function landing(batch: GeometryBatch, center: number, solids: Solid[]) {
  const a = batch.assets;
  const wood = a.material('#855b39', 'wood'), dark = a.material('#392d24', 'wood');
  const rope = a.material('#987656'), hull = a.material('#814629', 'wood');
  const tin = a.material('#484c4a'), lime = a.material('#d3c1a1', 'wood');
  const colors = ['#b07a43', '#256469', '#6f412b', '#596473'].map(c => a.material(c, 'wood'));
  const solid = (x: number, z: number, w: number, d: number, h: number) => solids.push({
    minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: -1, maxY: h,
  });
  for (const [i, shift] of [0, 12, 24, 43, 52, 69, 84, -49, -66, -98, -113].entries()) {
    const cabin = i === 0;
    const z = BOATYARD.z + shift;
    const x = cabin ? BOATYARD.x : sandEdge(z) + 1.9 + Math.cos(i * 7.6) * 2.1;
    const y = sandHeight(x, z) + (cabin ? 0.24 : 0.1);
    const tilt = cabin ? -0.68 : 0.13 * Math.sin(i + 1);
    const yaw = cabin ? -0.45 : 0.15 + 0.24 * Math.cos(i * 1.9);
    const frame = new THREE.Euler(0, yaw, tilt);
    const point = (u: number, v: number, w: number) => new THREE.Vector3(u, v, w).applyEuler(frame)
      .add(new THREE.Vector3(x, y, z - center));
    const box = (mat: THREE.Material, u: number, v: number, w: number, width: number, h: number, d: number) => {
      const p = point(u, v, w);
      batch.box(mat, p.x, p.y, p.z, width, h, d, yaw, tilt);
    };
    const length = cabin ? 5.1 : 3.2 + (i % 3) * 0.37;
    const beam = cabin ? 1.67 : 0.88;
    const height = cabin ? 0.94 : 0.45;
    const width = (u: number) => beam * (0.025 + 0.975 * (1 - u * u) ** 0.74);
    const sheer = (u: number) => 0.13 * u * u + 0.21 * u ** 4;
    const shell = new THREE.PlaneGeometry(1, 1, 18, hullSection.length - 1);
    const pos = shell.attributes.position;
    const bounds = new THREE.Box3(), section = new THREE.Box3();
    for (let j = 0; j <= 18; j++) {
      const u = j / 9 - 1;
      section.makeEmpty();
      for (const [k, [w, h]] of hullSection.entries()) {
        const p = point(w * width(u), height * h + sheer(u), u * length);
        pos.setXYZ(k * 19 + j, p.x, p.y, p.z);
        section.expandByPoint(p);
      }
      if (cabin && u * length >= -2.4 && u * length <= 1.85) {
        for (const s of [-1, 1]) section.expandByPoint(point(1.24 * s, 2.61, u * length));
      }
      bounds.union(section);
      if (j && j % 3 === 0) {
        solids.push({ minX: bounds.min.x, maxX: bounds.max.x, minZ: bounds.min.z + center, maxZ: bounds.max.z + center,
          minY: -1, maxY: bounds.max.y });
        bounds.copy(section);
      }
      if (!j) continue;
      const v = (j - 1) / 9 - 1;
      for (const s of [-1, 1]) {
        const edge = (t: number) => point(s * width(t), height + sheer(t), length * t);
        batch.beam(lime, edge(v), edge(u), 0.063, 0.092);
        if (cabin) {
          const strake = (t: number) => point(s * width(t) * 0.93, height * 0.48 + sheer(t), length * t);
          batch.beam(dark, strake(v), strake(u), 0.089, 0.093);
        }
      }
    }
    shell.computeVertexNormals();
    batch.add(shell, cabin ? hull : colors[i % 4], 0, 0, 0);
    shell.dispose();
    for (const j of [-2, -1, 0, 1, 2]) {
      const u = j * 0.295;
      if (!cabin) box(wood, 0, 0.35 + sheer(u), length * u, width(u) * 1.88, 0.079, 0.32);
      else box(wood, 0, 0.57 + sheer(u), length * u, width(u) * 1.77, 0.087, 1.53);
    }
    if (cabin) {
      box(hull, 0, 1.13, -0.29, 2.46, 1.17, 4.26);
      box(dark, 0, 2.16, -0.29, 2.15, 1.08, 3.98);
      box(lime, 0, 2.69, -0.29, 2.87, 0.17, 4.82);
      box(tin, 0, 2.79, -0.29, 3.06, 0.08, 4.93);
      box(wood, 0.73, 3.93, -1.3, 0.12, 2.3, 0.12);
      for (const s of [-1, 1]) {
        const end = -0.29 + s * 2.1;
        for (let j = 0; j < 6; j++) {
          box(j % 3 ? wood : hull, 0, 1.03 + j * 0.12, end + s * 0.057, 2.52, 0.108, 0.054);
          box(j % 3 ? hull : wood, s * 1.242, 1.03 + j * 0.12, -0.29, 0.047, 0.113, 4.3);
        }
        for (const j of [-1.5, -0.5, 0.5, 1.5]) {
          box(wood, 0.78 * j, 2.16, end, 0.156, 1.07, 0.16);
          box(wood, s * 1.18, 2.16, j * 1.39 - 0.29, 0.135, 1.07, 0.16);
        }
        for (const level of [0.96, 1.72, 2.55]) {
          box(lime, 0, level, end, 2.66, 0.11, 0.23);
          box(lime, s * 1.23, level, -0.29, 0.19, 0.11, 4.23);
        }
        for (const corner of [-1, 1]) {
          batch.line(rope, point(0.73, 4.89, -1.3), point(1.34 * corner, 2.82, end), 0.016);
        }
        box(wood, s * 1.33, 3.11, 0, 0.052, 0.057, 4.1);
        for (let j = -2; j <= 2; j++) box(wood, s * 1.33, 2.97, j, 0.05, 0.34, 0.05);
      }
    }
    const post = x + beam + 2.35;
    const postZ = z + (cabin ? 4.3 : 0);
    const top = sandHeight(post, postZ) + 1.06;
    batch.cylinder(wood, post, top - 0.73, postZ - center, 0.08, 1.5);
    const cleat = point(0, height + sheer(1), length), tie = new THREE.Vector3(post, top - 0.13, postZ - center);
    const slack = cleat.clone().lerp(tie, 0.5);
    slack.y -= cabin ? 0.61 : 0.28;
    batch.line(rope, cleat, slack, 0.019);
    batch.line(rope, slack, tie, 0.019);
    solid(post, postZ, 0.19, 0.19, top);
    for (let k = 0; k < 3; k++) batch.add(a.ring, rope, post, top - 0.18 + 0.032 * k, postZ - center,
      0.093, 0.093, 0.16, 0, Math.PI / 2);
    if (!cabin && i % 3) {
      for (const side of [-1, 1]) {
        const row = point(0.42 * side, 0.46, -length * 0.73);
        batch.line(wood, row, point(0.29 * side, 0.44, length * 0.34), 0.027);
        box(lime, 0.41 * side, 0.46, -length * 0.62, 0.145, 0.045, 0.68);
      }
    }
  }
  const random = seededRandom(493);
  // Bundles of bamboo, drying nets and coils beside the repair slip.
  for (const [dx, dz] of [[-3.5, -5.8], [4.7, -6.2], [-1, 8.2], [-2.4, 19]]) {
    const x = BOATYARD.x + dx, z = BOATYARD.z + dz, y = sandHeight(x, z);
    for (let j = 0; j < 13; j++) {
      const u = x + j % 5 * 0.157 - 0.31, v = z - center + random() * 0.53;
      const h = y + 0.07 + Math.floor(j / 5) * 0.137;
      batch.line(j % 3 ? rope : wood, new THREE.Vector3(u, h, v - 1.8),
        new THREE.Vector3(u + 0.17, h + 0.08 * random(), v + 1.57), 0.074);
    }
    for (const s of [-1, 1]) batch.add(a.ring, dark, x + 0.08, y + 0.204, z - center + s, 0.43, 0.265, 0.42);
    solid(x + 0.08, z, 0.88, 3.73, y + 0.48);
    const deck = sandHeight(x + 0.99, z);
    for (let k = 0; k < 6; k++) batch.add(a.ring, rope, x + 0.98, deck + 0.03 + 0.047 * k, z - center + 0.02 * k,
      0.39 - k * 0.022, 0.32 - k * 0.011, 0.3, 0, Math.PI * 0.5 + random() * 0.09);
  }
  for (const dz of [-10.4, 15.4]) {
    const x = BOATYARD.x + 2.4, z = BOATYARD.z + dz;
    const y = sandHeight(x, z);
    for (const s of [-1, 1]) {
      batch.cylinder(dark, x, y + 0.89, z - center + s * 2.1, 0.063, 2.12);
      solid(x, z + s * 2.1, 0.15, 0.15, y + 1.95);
    }
    const net = (u: number, v: number) => new THREE.Vector3(x + 0.27 * v,
      y + 1.69 - 0.48 * (1 - u * u) - 0.95 * v, z - center + 2.1 * u);
    for (let j = -12; j <= 12; j++) {
      const u = j / 12;
      batch.line(rope, net(u, 0), net(u, 1), 0.009);
      if (j % 3 === 0) {
        const p = net(u, 0);
        batch.ball(j % 2 ? lime : hull, p.x, p.y, p.z, 0.068);
      }
      if (j < 12) for (const v of [0, 0.22, 0.45, 0.68, 0.86, 1])
        batch.beam(rope, net(u, v), net(u + 1 / 12, v), v ? 0.013 : 0.037, 0.014);
    }
    solid(x + 0.12, z, 0.25, 4.2, y + 1.65);
  }
  for (let i = 0; i < 164; i++) {
    const z = BOATYARD.z + random() * 74 - 29, x = sandEdge(z) + random() * 15;
    const r = 0.05 + random() ** 3 * 0.38;
    batch.add(a.pebble, i % 3 ? rope : hull, x, sandHeight(x, z), z - center, r, r * 0.53, r * 0.76, i);
  }
}

/** The road along the water, the junction and the two different sides of
 * the approach, read from the Rajghat / Padao map. Distances are compressed. */
export function rajghatBank(a: WorldAssets, root: THREE.Group, center: number): Solid[] {
  const z = BRIDGE.z - center;
  const solids: Solid[] = [];
  const beach = new GeometryBatch(a);
  landing(beach, center, solids);
  beach.finish(root);
  const random = seededRandom(14503);
  const soil = ['#a58257', '#898146', '#92703d', '#656733', '#796c43'].map(c => a.material(c, 'sand'));
  const wood = a.material('#604435', 'wood'), road = a.material('#827665', 'sand');
  const paving = a.material('#76716a', 'asphalt'), curb = a.material('#b79a75', 'stone');
  const brick = a.material('#9e6246', 'stone'), soot = a.material('#403735');
  const leaves = ['#686d37', '#427147', '#747c42', '#607849'].map(c => a.foliage(c));
  const walls = ['#bd8661', '#d1af83', '#b09972', '#ada995', '#9b674d', '#819684'].map(c => a.material(c, 'plaster'));
  const cloth = ['#aa5333', '#536d71', '#b38b56', '#647374'].map(c => a.material(c));
  const detail = seededRandom(745);
  const street = seededRandom(123);
  const batch = new GeometryBatch(a);
  const tree = (x: number, v: number, height: number) => {
    batch.add(a.trunk, wood, x, 1.51, v, height * 0.034, height * 0.6, height * 0.034, random() * 6);
    const tint = Math.floor(random() * leaves.length);
    for (let i = 0; i < 4; i++) {
      const angle = i * 2.4 + x, r = height * (0.29 + random() * 0.14);
      const u = x + height * Math.cos(angle) * 0.21, w = v + height * Math.sin(angle) * 0.24;
      const y = 1.56 + height * (i === 3 ? 0.81 : 0.56 + 0.1 * random());
      batch.add(a.pebble, soot, u, y, w, r * 0.62, r * 0.43, r * 0.57, angle);
      batch.add(a.leafCluster, leaves[(tint + i % 2) % leaves.length], u, y, w, r, r * 0.84, r, angle);
    }
  };
  const house = (x: number, v: number, side: number, ground = 1.6) => {
    const w = 6.7 + random() * 5.3, d = 5.3 + random() * 3.6;
    const floors = 1 + Math.floor(random() * 3), h = floors * 3.1;
    const face = v - side * d * 0.5;
    const paint = walls[Math.floor(random() * walls.length)];
    batch.box(paint, x, ground - 0.13 + h / 2, v, w, h + 0.24, d);
    batch.box(brick, x, ground + 0.28, v, w + 0.3, 0.57, d + 0.32);
    batch.box(brick, x, ground + 0.04 + h, v, w + 0.42, 0.26, d + 0.44);
    const top = ground + h;
    for (const sign of [-1, 1]) {
      batch.box(paint, x, top + 0.37, v + sign * d / 2, w, 0.6, 0.19);
      batch.box(paint, x + sign * w / 2, top + 0.37, v, 0.2, 0.6, d);
    }
    if (detail() < 0.65) {
      batch.box(paint, x - w * 0.25, top + 1.21, v + side, 2.6, 2.41, 3.4);
      batch.box(curb, x - w * 0.25, top + 2.44, v + side, 2.93, 0.17, 3.68);
      batch.box(soot, x - w * 0.25, top + 1.16, v - side * 0.72, 1.02, 2.04, 0.08);
    }
    if (random() > 0.44) {
      batch.cylinder(soot, x + 1, ground + h + 0.94, v, 0.74, 1.62);
      batch.cylinder(wood, x + 1, ground + h + 1.75, v, 0.55, 0.12);
    }
    for (let k = 0; k < floors; k++) {
      const y = ground + 1.41 + k * 3.1;
      const shutters = cloth[Math.floor(detail() * cloth.length)];
      for (const s of [-1, 0, 1]) {
        const u = x + s * w * 0.287;
        batch.box(!k && s && detail() < 0.5 ? shutters : soot, u, y, face, k ? 1.2 : w * 0.24, k ? 1.48 : 2.6, 0.12);
        if (k) {
          batch.box(shutters, u + 0.54, y, face - side * 0.12, 0.45, 1.55, 0.11, -side * 0.63);
          batch.box(curb, u, y - 0.77, face - side * 0.11, 1.43, 0.12, 0.39);
        }
      }
      for (const s of [-1, 1]) {
        batch.box(soot, x + s * w / 2, y, v, 0.092, 1.35, 1.51);
        batch.box(curb, x + s * w / 2, y + 0.74, v, 0.65, 0.14, 1.81);
      }
      batch.box(curb, x, y + 1.37, face - side * 0.14, w + 0.13, 0.14, 0.73);
      if (k && detail() > 0.54) {
        batch.box(curb, x, y - 1.42, face - side * 0.59, w * 0.94, 0.15, 1.3);
        batch.box(paint, x, y - 1, face - side * 1.16, w * 0.9, 0.77, 0.17);
        batch.box(soot, x, y - 0.51, face - side * 1.16, w * 0.94, 0.074, 0.061);
      }
    }
    if (random() < 0.63) {
      batch.add(a.box, cloth[Math.floor(random() * 4)], x, ground + 2.59, face - side * 1.12, w * 0.91, 0.11, 2.4, 0, -side * 0.23);
      for (const s of [-1, 1]) batch.box(wood, x + s * w * 0.43, ground + 1.14, face - side * 2.14, 0.095, 2.35, 0.1);
      if (ground < CITY_LEVEL && street() < 0.56) {
        const sign = [84, 86, 87, 88, 89, 94][Math.floor(street() * 6)];
        batch.sign(sign, x, ground + 3.04, face - side * 0.42, 0.76 * w, 0.77, side < 0 ? 0 : Math.PI);
        batch.box(wood, x, ground + 0.45, face - side * 1.74, w * 0.7, 0.9, 0.72);
      }
    } else if (ground < CITY_LEVEL) {
      batch.box(brick, x, ground + 0.68, face - side * 3.9, w * 0.65, 1.37, 0.29);
      batch.box(curb, x, ground + 1.4, face - side * 3.9, w * 0.66, 0.12, 0.4);
    }
  };

  // River Front Road runs across, not along, the railway approach.
  const riverside = (v: number) => 221 + 0.05 * v + 11 * Math.cos(v * 0.024);
  for (let v = -216; v < 216; v += 12) {
    batch.beam(paving, new THREE.Vector3(riverside(v), 1.6, z + v), new THREE.Vector3(riverside(v + 12), 1.6, z + v + 12), 0.17, 6.3);
    if (Math.abs(v) > 14 && detail() < 0.7) {
      const x = riverside(v) + 5.4 + detail() * 3.4;
      const height = 4.6 + detail() * 6.4;
      tree(x, z + v, height);
      const r = height * 0.042;
      solids.push({ minX: x - r, maxX: x + r, minY: 1.41, maxY: 1.6 + height * 0.6,
        minZ: BRIDGE.z + v - r, maxZ: BRIDGE.z + v + r });
    }
  }
  for (const side of [-1, 1]) {
    const lane = (x: number) => side < 0 ? padaoRoadZ(x) - center : z + 32 + 9 * Math.sin(x * 0.018);
    // Maintenance tracks flank the pier line. Leave the ground under the
    // two failed shoulders open for the car's run-out.
    const track = z + side * 15.6;
    batch.box(road, 522, 1.58, track, 476, 0.16, 4.25);
    for (const offset of [-0.84, 0.84]) batch.box(soil[0], 522, 1.65, track + offset, 476, 0.04, 0.32);
    for (let x = 300; x < 745; x += 31) {
      const fence = track + side * 3;
      batch.box(curb, x, 1.78, fence, 29.6, 0.37, 0.29);
      for (let j = 0; j < 5; j++) {
        const u = x + 6 * (j - 2);
        batch.box(brick, u, 2.04, fence, 0.36, 0.93, 0.41);
        const radius = 0.42 + 0.22 * Math.sin(u);
        batch.add(a.pebble, soil[4], u - 1, 1.68, fence - side * 0.74, radius, radius * 0.5, radius * 0.7, u);
      }
      batch.box(wood, x, 2.37, fence, 29.72, 0.09, 0.08);
    }
    for (let x = 229; x <= 740; x += 24) {
      batch.strip(side < 0 ? paving : road, x, x + 24, lane(x), lane(x + 24), 1.6, 0.14, side < 0 ? 8.4 : 4.2);
      if (side < 0) {
        for (let k = 0; k < 3; k++) {
          const start = x + k * 8 + 1, end = start + 3.2;
          const slope = (lane(x + 24) - lane(x)) / 24;
          batch.strip(curb, start, end, lane(x) + slope * (start - x), lane(x) + slope * (end - x), 1.676, 0.01, 0.115);
        }
        if (x > 289) {
          const back = (u: number) => lane(u) - 24;
          batch.strip(road, x, x + 24, back(x), back(x + 24), 1.59, 0.13, 4.8);
          if ((x - 229) % 72 === 0) {
            const u = x - 6;
            batch.box(road, u, 1.58, lane(u) - 14.5, 2.9, 0.14, 21);
          }
        }
      }
      const u = x + 8, depth = lane(u) + side * 5.3;
      if (x > 289) {
        batch.cylinder(wood, u, 5.08, depth, 0.095, 7.4);
        batch.box(soot, u, 8.4, depth, 0.19, 0.15, 1.9);
        if (x > 314) for (const s of [-1, 1]) {
          const v = lane(u - 24) + side * 5.3;
          const mid = new THREE.Vector3(u - 12, 7.6, (v + depth) / 2 + s * 0.76);
          batch.beam(soot, new THREE.Vector3(u - 24, 8.43, v + s * 0.76), mid, 0.039, 0.04);
          batch.beam(soot, mid, new THREE.Vector3(u, 8.43, depth + s * 0.76), 0.039, 0.04);
        }
      }
      if (x < 290) continue;
      if (side < 0 || x > 470 && x < 568) {
        for (let n = 0; n < 2; n++) {
          if (random() < 0.15) continue;
          const px = x + n * 12 + 1.1 * (detail() - 0.5);
          house(px, lane(px) + side * (11 + random() * 3), side);
          if (random() > 0.29) house(px, lane(px) + side * (34 + random() * 12), side);
          if (side < 0 && detail() > 0.29) house(px, lane(px) + side * (64 + detail() * 8), -side);
        }
      } else if (detail() > 0.58) {
        house(x, lane(x) + side * (13 + 5 * detail()), side);
        batch.strip(brick, x - 6, x + 16, lane(x) + 24, lane(x + 16) + 24, 2.28, 1.4, 0.29);
      }
      if (random() < 0.82) tree(u, lane(u) - side * 6, 4 + 6 * random());
    }
    for (let i = 0; i < 9; i++) {
      const x = 303 + i * 54;
      for (let j = 0; j < 3; j++) {
        const v = z + side * (112 + j * 42 + 0.045 * (x - 344));
        if (side < 0 && (i > 4 || (j === 0 && i % 2))) {
          for (let k = 0; k < 3; k++) house(x + k * 15, v + 7 * random(), side);
        } else {
          const slope = side * (1.2 + detail() * 4.5);
          const tint = soil[Math.floor(random() * soil.length)];
          const rows = 7 + Math.floor(detail() * 8);
          batch.strip(tint, x - 26, x + 26, v, v + slope, 1.6, 0.16, 40);
          for (let k = 0; k < rows; k++) {
            const row = v - 18 + 36 * k / (rows - 1);
            batch.strip(soil[(i + j) % soil.length], x - 25, x + 25, row, row + slope, 1.72, 0.12, 25 / rows);
          }
        }
        for (let k = 0; k < 3; k++) tree(x + 19 + random() * 8, v + random() * 26 - 13, 4 + random() * 8);
      }
    }
  }
  batch.finish(root);

  // Across the channel: a strip of settlement beyond the gardens and the
  // paired shaded platforms on the Kashi approach, above the Ring Road.
  for (let i = 0; i < 13; i++) {
    const v = VARUNA_STREAM.from - center - 9 - i * 12.3;
    for (const dx of [-69, -48]) {
      if (random() > 0.19) house(shoreX(BRIDGE.z) + dx + random() * 3, v, 1, CITY_LEVEL);
    }
  }
  for (const s of [-1, 1]) {
    const platform = z + 5.44 * s;
    batch.box(brick, -126, 13.1, platform, 119, 1.16, 4.56);
    batch.box(walls[1], -126, 13.77, platform, 119, 0.21, 4.7);
    for (const sign of [-1, 1]) batch.add(a.box, cloth[1], -126, 17.56, platform + sign * 1.22, 99, 0.16, 2.55, 0, 0.22 * sign);
    for (let i = 0; i < 13; i++) {
      const x = -174 + i * 8;
      batch.box(soot, x, 15.64, platform, 0.18, 3.75, 0.18);
      batch.box(soot, x, 17.13, platform, 0.12, 0.13, 4.7);
    }
  }
  batch.finish(root);
  return solids;
}
