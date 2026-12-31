import * as THREE from 'three';
import { groundAt, sandEdge, shoreX, type Solid } from './ghatMath';
import { SAND_INLAND_LIMIT } from './landMath';
import { BRIDGE, bridgeBend, CRACK, FORK, FREIGHT, freightOffset, SHOULDERS, SPAN } from './navik';
import { GeometryBatch } from './geometry';
import { RAJ_BRIDGE } from './Landmarks';

/** Malviya's bowstring spans. Each portal follows the upper road, but its
 * lower chords and bearings follow the straight railway. */
function arch(deck: GeometryBatch, z: number, from: number, to: number) {
  const web = deck.assets.material('#713c31', 'iron'), flange = deck.assets.material('#934833', 'iron');
  const plate = deck.assets.material('#553530', 'iron'), bolt = deck.assets.material('#a87251', 'iron');
  const y = BRIDGE.surface;
  const joint = (k: number, s: number, foot = false) => {
    const u = k / 8, x = from + u * (to - from);
    return new THREE.Vector3(x, y + (foot ? -0.35 : 5.85 + 16 * u * (1 - u)), z + bridgeBend(x) + s * 5.82);
  };
  for (let k = 0; k < 8; k++) {
    const left = joint(k, -1), right = joint(k, 1);
    const portal = k % 2 === 0 && left.x < BRIDGE.portal - 32;
    if (portal) {
      deck.beam(web, left, right, 0.38, 0.35);
      deck.box(flange, left.x, left.y - 0.22, (left.z + right.z) / 2, 0.45, 0.09, 12.1);
      for (let i = 0; i < 2; i++) {
        const a = joint(k, i ? 1 : -1), b = joint(k + 2, i ? -1 : 1);
        deck.beam(plate, a, b, 0.1, 0.13);
      }
    }
    for (const side of [-1, 1]) {
      const a = joint(k, side), b = joint(k + 1, side), foot = joint(k, side, true);
      const next = joint(k + 1, side, true);
      deck.beam(web, a, b, 0.46, 0.28);
      deck.beam(web, foot, next, 0.55, 0.38);
      deck.beam(web, a, foot, 0.34, 0.12);
      for (const dx of [-0.17, 0.17])
        deck.box(flange, a.x + dx, (a.y + foot.y) / 2, a.z, 0.042, a.y - foot.y, 0.32);
      deck.beam(web, k < 4 ? a : b, k < 4 ? next : foot, 0.29, 0.18);
      if (portal) {
        deck.beam(web, new THREE.Vector3(a.x, a.y - 2.5, a.z), new THREE.Vector3(a.x, a.y, a.z - side * 2.26), 0.25, 0.23);
        deck.box(plate, a.x, a.y - 0.26, a.z - side * 0.15, 1.07, 1.05, 0.1);
        for (const d of [-1, 1]) {
          deck.box(flange, a.x + d * 0.19, a.y - 0.13, a.z - side * 1.25, 0.052, 0.48, 2.45);
          for (let j = 0; j < 5; j++)
            deck.box(bolt, a.x + d * 0.233, a.y - 0.22, a.z - side * (0.38 + 0.41 * j), 0.044, 0.063, 0.063);
        }
      }
      deck.box(plate, a.x, y + 0.42, a.z - side * 0.14, 0.79, 1.58, 0.15);
      for (const u of [-0.27, 0.27]) for (const v of [0.36, 0.72, 1.06]) {
        deck.box(bolt, a.x + u, y + v, a.z - side * 0.24, 0.056, 0.057, 0.06);
      }
      a.y += 0.25;
      b.y += 0.25;
      deck.beam(flange, a, b, 0.081, 0.48);
      const railZ = z + side * 3.07;
      deck.beam(web, new THREE.Vector3(a.x, 13.1, railZ), new THREE.Vector3(b.x, 18.67, railZ), 0.26, 0.22);
      deck.beam(plate, new THREE.Vector3(a.x, 18.67, railZ), new THREE.Vector3(b.x, 13.1, railZ), 0.17, 0.18);
    }
  }
  if (to === BRIDGE.portal) {
    for (const side of [-1, 1]) {
      const top = joint(8, side);
      deck.beam(web, top, joint(8, side, true), 0.49, 0.29);
      deck.box(plate, to, y + 0.53, top.z, 0.94, 1.74, 0.36);
      deck.beam(web, top, new THREE.Vector3(to + 5.1, y - 0.24, top.z), 0.34, 0.24);
    }
    deck.beam(flange, joint(8, -1), joint(8, 1), 0.42, 0.4);
  }
}

/** Only the road and its railings tear away. Keep the lower railway live. */
export function upperDeck(deck: GeometryBatch, z: number, insert: GeometryBatch, bank: Solid[]) {
  const { surface: y, halfWidth: half } = BRIDGE;
  const { assets } = deck;
  const tar = assets.material('#605f5b', 'asphalt');
  const cream = assets.material('#d1c4a6');
  const amber = assets.material('#c29442');
  const steel = assets.material('#493f3a', 'iron');
  const rust = assets.material('#88452e', 'iron');
  const lamp = assets.material('#ffda90', 'plain', true);
  const edge = assets.material('#a99f8d', 'stone');
  const cuts = SHOULDERS.map(() => new GeometryBatch(assets));
  const part = (x: number, side = 0) => {
    if (x < SPAN.east) return insert;
    const i = SHOULDERS.findIndex(p => p.side === side && x > p.west && x < p.east);
    return cuts[i] ?? deck;
  };
  // The straight viaducts can be single runs. Short sheared sections follow
  // the tyre path on the S bend and share their end edges exactly.
  const joints = [RAJ_BRIDGE.west, SPAN.west, SPAN.east, 214, 534, RAJ_BRIDGE.east];
  for (let x = 218; x < 534; x += 4) joints.push(x);
  for (const panel of SHOULDERS) joints.push(panel.west, panel.east);
  joints.sort((a, b) => a - b);
  for (let i = 1; i < joints.length; i++) {
    const x = joints[i - 1], end = joints[i];
    if (x === end) continue;
    const center = (x + end) / 2;
    const z0 = z + bridgeBend(x), z1 = z + bridgeBend(end);
    const main = part(center);
    const section = (batch: GeometryBatch, from: number, to: number) => {
      const mid = (from + to) / 2;
      batch.strip(steel, x, end, z0 + mid, z1 + mid, y - 0.34, 0.5, to - from);
      batch.strip(tar, x, end, z0 + mid, z1 + mid, y - 0.05, 0.1, to - from);
    };
    const cut = SHOULDERS.find(p => center > p.west && center < p.east);
    const inner = half - CRACK.width;
    if (cut) {
      section(main, cut.side < 0 ? -inner : -half, cut.side > 0 ? inner : half);
      section(part(center, cut.side), cut.side < 0 ? -half : inner, cut.side < 0 ? -inner : half);
    } else section(main, -half, half);
    for (const side of [-1, 1]) {
      const batch = part(center, side);
      const rail = side * (half + 0.18);
      const line = side * (half - 0.35);
      for (const rib of [side * 1.6, side * 4.55]) {
        batch.strip(steel, x, end, z0 + rib, z1 + rib, y - 0.79, 0.44, 0.26);
        batch.strip(rust, x, end, z0 + rib, z1 + rib, y - 1.03, 0.095, 0.51);
      }
      batch.strip(amber, x, end, z0 + line, z1 + line, y + 0.009, 0.014, 0.12);
      batch.strip(edge, x, end, z0 + rail, z1 + rail, y + 0.09, 0.38, 0.38);
      for (let j = 0; j < 3; j++) batch.strip(steel, x, end, z0 + rail, z1 + rail, y + 0.42 + j * 0.29, 0.085, 0.115);
      batch.strip(rust, x, end, z0 + rail, z1 + rail, y - 0.42, 0.39, 0.21);
    }
  }
  for (let x = -54; x < RAJ_BRIDGE.east; x += 8) {
    if (x >= SPAN.west - 2 && x <= SPAN.west + 2 || x >= SPAN.east - 2 && x <= SPAN.east + 2) continue;
    const batch = part(x);
    batch.strip(cream, x - 1.55, x + 1.55, z + bridgeBend(x - 1.55), z + bridgeBend(x + 1.55), y + 0.01, 0.015, 0.115);
    for (const s of [-1, 1]) batch.box(lamp, x + 2.3, y + 0.018, z + bridgeBend(x + 2.3) + s * 0.14, 0.1, 0.025, 0.065);
  }
  for (const side of [-1, 1]) {
    for (let x = -57; x < RAJ_BRIDGE.east; x += 3) {
      const rail = z + bridgeBend(x) + side * (half + 0.18);
      const batch = part(x, side);
      batch.box(steel, x, y + 0.65, rail, 0.105, 0.92, 0.125);
      batch.strip(x % 6 ? cream : rust, x - 1.48, x + 1.48, z + bridgeBend(x - 1.48) + side * (half - 0.018),
        z + bridgeBend(x + 1.48) + side * (half - 0.018), y + 0.135, 0.21, 0.018);
      batch.box(lamp, x + 0.06, y + 0.96, rail - side * 0.035, 0.069, 0.11, 0.08);
      if ((x + 57) % 24) continue;
      batch.cylinder(steel, x, y + 2.42, rail, 0.06, 4.84);
      batch.cylinder(rust, x, y + 0.76, rail, 0.144, 1.52);
      batch.line(steel, new THREE.Vector3(x, y + 4.77, rail), new THREE.Vector3(x, y + 5.1, rail - side * 1.38), 0.053);
      batch.box(steel, x, y + 5.1, rail - side * 1.53, 0.28, 0.115, 0.85);
      batch.box(lamp, x, y + 5.04, rail - side * 1.53, 0.225, 0.042, 0.71);
    }
  }
  for (let x = 3 - 45 * 15.5; x < RAJ_BRIDGE.east; x += 15.5) {
    const batch = part(x);
    const axis = z + bridgeBend(x);
    const cut = SHOULDERS.find(p => x > p.west && x < p.east);
    // Transfer the curved road onto the straight railway truss. At a tear
    // only the surviving half of the crosshead stays with the upper road.
    const left = cut?.side === -1 ? axis - half + CRACK.width : Math.min(axis - 5.6, z - 3.3);
    const right = cut?.side === 1 ? axis + half - CRACK.width : Math.max(axis + 5.6, z + 3.3);
    batch.box(steel, x, y - 0.81, (left + right) / 2, 0.42, 0.49, right - left);
    batch.box(rust, x, y - 1.09, (left + right) / 2, 0.63, 0.08, right - left);
    for (const side of [-1, 1]) {
      const strut = z + side * 3.12;
      if (!cut) {
        batch.box(steel, x, 15.88, strut, 0.3, 5.15, 0.27);
        batch.beam(rust, new THREE.Vector3(x, 14.9, strut),
          new THREE.Vector3(x, y - 0.81, THREE.MathUtils.clamp(strut + side * 1.85, left, right)), 0.26, 0.25);
      }
      if (Math.abs(axis - z) > 4 && side === Math.sign(axis - z)) {
        const support = axis + side * 2.8;
        batch.box(edge, x, 9.1, support, 1.33, 17.2, 2.2);
        batch.box(edge, x, 17.59, support, 1.8, 0.72, 4.35);
        batch.box(steel, x, 18.05, support, 1.58, 0.2, 3.78);
        batch.box(edge, x, 1.78, support, 1.74, 0.68, 2.84);
        for (const s of [-1, 1]) batch.beam(edge, new THREE.Vector3(x, 16.02, support + s * 0.74),
          new THREE.Vector3(x, 17.44, support + s * 1.87), 0.52, 1.32);
        const worldZ = BRIDGE.z + support - z;
        if (x < sandEdge(worldZ) + SAND_INLAND_LIMIT) {
          bank.push({ minX: x - 0.665, maxX: x + 0.665, minY: 0.5, maxY: 18.3, minZ: worldZ - 1.1, maxZ: worldZ + 1.1 });
        }
      }
    }
  }
  const middle = (SPAN.west + SPAN.east) / 2;
  arch(insert, z, SPAN.west - 62, SPAN.west);
  arch(insert, z, SPAN.west, middle);
  arch(insert, z, middle, SPAN.east);
  // The western end of the approach has lost its crown too: leave the
  // flight path and the view from the moving carrier unobstructed.
  arch(insert, z, SPAN.east, SPAN.east + 62);
  for (let x = SPAN.east + 62; x < BRIDGE.portal; x += 62) arch(deck, z, x, x + 62);
  for (let x = -30; x < RAJ_BRIDGE.east; x += 15.5) {
    if (x >= SPAN.west && x < SPAN.east) continue;
    for (const side of [-1, 1]) {
      const mid = z + bridgeBend(x) + side * half / 2;
      part(x, side).box(steel, x, y + 0.009, mid, 0.084, 0.014, half - 0.04);
    }
  }
  return cuts.map((batch, i) => {
    const panel = SHOULDERS[i];
    const pivot = new THREE.Group(), slab = new THREE.Group();
    const x = (panel.west + panel.east) / 2;
    pivot.position.set(x, y, z + bridgeBend(x) + panel.side * (half - CRACK.width));
    slab.position.copy(pivot.position).negate();
    batch.finish(slab);
    pivot.add(slab);
    return pivot;
  });
}

export const TUNNEL_LIGHTS = { first: SPAN.west - 1.8, spacing: 7.6, height: 21.12 };

/** Raised enamel strokes, facing the approaching train (+X, so right is -Z). */
function tunnelLettering(batch: GeometryBatch, paint: THREE.Material, x: number, y: number, z: number) {
  const strokes: Record<string, number[][]> = {
    R: [[0, 0, 0, 7, 4, 7, 5, 6, 5, 4, 4, 3, 0, 3], [2, 3, 5, 0]],
    A: [[0, 0, 0, 4, 2, 7, 3, 7, 5, 4, 5, 0], [0, 3, 5, 3]],
    J: [[1, 7, 5, 7], [4, 7, 4, 1, 3, 0, 1, 0, 0, 1, 0, 2]],
    G: [[5, 5, 5, 6, 4, 7, 1, 7, 0, 6, 0, 1, 1, 0, 5, 0, 5, 3, 2.5, 3]],
    H: [[0, 0, 0, 7], [5, 0, 5, 7], [0, 3.5, 5, 3.5]],
    T: [[0, 7, 5, 7], [2.5, 7, 2.5, 0]],
    U: [[0, 7, 0, 1, 1, 0, 4, 0, 5, 1, 5, 7]],
    N: [[0, 0, 0, 7, 5, 0, 5, 7]],
    E: [[5, 7, 0, 7, 0, 0, 5, 0], [0, 3.5, 4, 3.5]],
    L: [[0, 7, 0, 0, 5, 0]],
  };
  const title = 'RAJGHAT TUNNEL';
  for (let i = 0; i < title.length; i++) {
    const left = z + ((title.length - 1) / 2 - i) * 0.95 + 0.31;
    for (const path of strokes[title[i]] ?? []) {
      const point = (j: number) => new THREE.Vector3(x, y + path[j + 1] * 0.154, left - path[j] * 0.124);
      for (let j = 2; j < path.length; j += 2) batch.beam(paint, point(j - 2), point(j), 0.156, 0.156);
    }
  }
}

function railTunnel(batch: GeometryBatch, z: number) {
  const { west } = SPAN;
  const end = BRIDGE.finish - FREIGHT.hitch - FREIGHT.length / 2 - 12;
  const length = west - end, mid = (west + end) / 2;
  const brick = batch.assets.material('#914e38', 'stone');
  const sand = batch.assets.material('#deba87', 'stone');
  const cap = batch.assets.material('#a47a57', 'stone');
  const slate = batch.assets.material('#323941', 'stone');
  const lining = batch.assets.material('#71838b', 'stone');
  const soot = batch.assets.material('#14191d', 'iron');
  const steel = batch.assets.material('#51555a', 'iron');
  const green = batch.assets.material('#20755c', 'iron');
  const enamel = batch.assets.material('#123432', 'iron');
  const brass = batch.assets.material('#dba359', 'iron');
  const lantern = batch.assets.material('#ffd486', 'plain', true);
  const white = batch.assets.material('#fff9ec', 'plain', true);
  const blue = batch.assets.material('#368dff', 'plain', true);
  const strip = batch.assets.material('#bde7f8', 'plain', true);
  strip.emissiveIntensity = 1.32;
  white.emissiveIntensity = 1.65;
  blue.emissiveIntensity = 1.8;
  const spring = 16.95;
  // The service road stays straight until out of sight beyond the finish.
  const turn = BRIDGE.finish - 1;
  const axis = (x: number) => z - 4.25 * (Math.max(0, turn - x) / (turn - end)) ** 2;
  const course = (material: THREE.Material, y: number, offset: number, h: number, w: number, setback = 0) => {
    let next = west - setback;
    for (let j = 0; j <= 6; j++) {
      const x = turn - j * (turn - end) / 6;
      batch.strip(material, x, next, axis(x) + offset, axis(next) + offset, y, h, w);
      next = x;
    }
  };
  const arc = (x: number, angle: number, radius: number, side = 1) =>
    new THREE.Vector3(x, spring + radius * Math.sin(angle), axis(x) + side * radius * Math.cos(angle));
  const vault = new THREE.PlaneGeometry(length, Math.PI, 16, 20);
  const vertices = vault.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const x = mid + vertices.getX(i), angle = vertices.getY(i);
    vertices.setXYZ(i, x, spring + 5.25 * Math.cos(angle), axis(x) + 5.25 * Math.sin(angle));
  }
  vault.computeVertexNormals();
  batch.add(vault, lining, 0, 0, 0);
  vault.dispose();
  batch.box(soot, end, 18, axis(end), 0.8, 10.5, 12.5);
  course(soot, 13.05, 0, 0.69, 10.8);
  course(lining, 23.1, 0, 1.35, 13.5);
  course(cap, 23.96, 0, 0.62, 16.8, 7);
  course(brick, 6.21, 0, 13.3, 18.2, 7);

  // A continuous spandrel and gable behind the individually cut arch stones.
  const face = new THREE.Shape();
  face.moveTo(-9.25, 13);
  face.lineTo(-5.26, 13);
  face.absarc(0, spring, 5.26, Math.PI, 0, true);
  face.lineTo(5.26, 13);
  face.lineTo(9.25, 13);
  face.lineTo(9.25, 24.4);
  face.lineTo(0, 30.62);
  face.lineTo(-9.25, 24.4);
  face.closePath();
  const portal = new THREE.ExtrudeGeometry(face, { depth: 7.5, curveSegments: 10, bevelEnabled: false });
  batch.add(portal, brick, west - 7.2, 0, z, 1, 1, 1, Math.PI / 2);
  portal.dispose();
  const wedge = new THREE.ExtrudeGeometry(new THREE.Shape([
    new THREE.Vector2(-0.37, 5.16), new THREE.Vector2(0.37, 5.16),
    new THREE.Vector2(0.455, 6.31), new THREE.Vector2(-0.455, 6.31),
  ]), { depth: 0.64, bevelEnabled: false });
  for (let i = -10; i <= 10; i++) {
    batch.add(wedge, Math.abs(i) % 3 === 1 ? cap : sand,
      west + 0.26, spring, z, 1, 1, i === 0 ? 1.3 : 1, Math.PI / 2, i * Math.PI / 21);
  }
  wedge.dispose();
  for (const side of [-1, 1]) {
    const s = (offset: number, x = west) => axis(x) + side * offset;
    course(brick, 18.34, side * 7.42, 11.33, 2.76, 7);
    course(sand, 24.52, side * 8.26, 0.68, 0.64, 7);
    for (let x = west - 13; x > end + 1; x -= 8.4) {
      batch.box(cap, x, 15.9, s(8.97, x), 1.22, 17.4, 0.82);
      batch.box(sand, x, 24.79, s(8.41, x), 1.53, 0.42, 1.14);
      batch.box(steel, x, 25.56, s(8.4, x), 0.14, 1.12, 0.14);
      batch.box(lantern, x, 26.18, s(8.4, x), 0.29, 0.36, 0.29);
      batch.box(soot, x, 26.39, s(8.4, x), 0.46, 0.09, 0.46);
    }
    // Only the north bank flares out; the launch and the Namo steps are on the south.
    for (let i = 0; side < 0 && i < 8; i++) {
      const height = 18.8 - 1.96 * i;
      const reach = 26 - 1.27 * i;
      batch.box(i < 4 ? brick : cap, reach - 12, height / 2 - 0.6, s(FORK.separation + 6.8 + i * 3), 24, height, 3.01);
      batch.box(sand, reach - 12, height - 0.4, s(FORK.separation + 6.8 + i * 3), 24.24, 0.41, 3.09);
    }
    batch.box(brick, west - 5.8, 14.4, s(7.19), 11.7, 16.7, 3.6);
    batch.box(cap, west - 5.8, 2.61, s(7.2), 12.04, 6.68, 3.95);
    batch.box(cap, west - 5.8, 6.13, s(7.2), 12.2, 0.85, 4);
    for (let i = 0; i < 16; i++) {
      batch.box(i % 3 ? cap : sand, west + 0.34, 7.1 + i * 1.06, s(8.61), 0.82, 1.02, i % 2 ? 1.41 : 1.91);
    }
    batch.box(sand, west + 0.54, 14.98, s(5.77), 0.72, 3.96, 1.18);
    batch.box(sand, west + 0.68, spring, s(7.25), 0.94, 0.42, 4.39);
    batch.box(slate, west + 0.54, 19.14, s(7.08), 0.54, 2.31, 0.95);
    batch.box(brass, west + 0.94, 19.14, s(7.08), 0.39, 1.64, 0.52);
    batch.box(lantern, west + 1.18, 19.14, s(7.08), 0.22, 1.19, 0.35);
    batch.box(soot, west + 1.07, 20.02, s(7.08), 0.79, 0.16, 0.85);

    const rake = (paint: THREE.Material, x: number, dy: number, thick: number, depth: number) =>
      batch.beam(paint, new THREE.Vector3(west + x, 30.94 + dy, z),
        new THREE.Vector3(west + x, 23.98 + dy, s(10.35)), thick, depth);
    rake(slate, -3.08, 0, 0.81, 9.56);
    rake(soot, 1.73, 0, 0.87, 0.18);
    rake(green, 1.87, -0.09, 0.45, 0.16);
    rake(brass, 1.88, -0.39, 0.064, 0.17);
    for (let i = 1; i < 10; i++) {
      batch.box(slate, west + 0.92, 30.24 - i * 0.673, s(i), 1.14, 0.46, 0.21);
    }
    for (let i = 0; i < 3; i++) batch.box(brass, west + 0.53, 28.22 - i * 0.19,
      s(1.74 - i * 0.16), 0.12, 0.11, 1.66 - i * 0.32);

    course(lining, 15.01, side * 5.88, 4.02, 1.31);
    course(slate, 14.45, side * 5.19, 2.24, 0.22);
    course(sand, 15.46, side * 5.06, 0.14, 0.09);
    for (const h of [14.16, 14.43, 16.98]) course(steel, h, side * 5.02, 0.086, 0.13);
    course(slate, 17.26, side * 5, 0.42, 0.14);
    course(strip, 17.35, side * 4.91, 0.057, 0.05);
    course(soot, 21.93, side * 0.76, 0.18, 0.26, 1);
    course(strip, 21.81, side * 0.76, 0.06, 0.14, 1);
  }
  batch.box(slate, west - 3.02, 31.1, z, 9.94, 0.58, 0.55);
  batch.box(green, west + 0.56, 23.94, z, 1.04, 0.67, 19.56);
  batch.box(sand, west + 0.59, 23.44, z, 1.23, 0.26, 19.31);
  batch.box(brass, west + 0.89, 24.98, z, 0.67, 2.05, 14.48);
  batch.box(enamel, west + 1.2, 24.98, z, 0.16, 1.86, 14.29);
  tunnelLettering(batch, white, west + 1.32, 24.44, z);
  batch.cylinder(enamel, west + 0.46, 28.06, z, 0.99, 0.33, Math.PI / 2);
  batch.add(batch.assets.ring, brass, west + 0.68, 28.06, z, 0.83, 0.83, 0.83, Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const dy = Math.cos(i * Math.PI / 5) * 0.82, dz = Math.sin(i * Math.PI / 5) * 0.82;
    batch.beam(brass, new THREE.Vector3(west + 0.66, 28.06 - dy, z - dz),
      new THREE.Vector3(west + 0.66, 28.06 + dy, z + dz), 0.071, 0.083);
  }
  batch.cylinder(lantern, west + 0.74, 28.06, z, 0.22, 0.22, Math.PI / 2);

  for (let x = TUNNEL_LIGHTS.first; x > end + 2; x -= TUNNEL_LIGHTS.spacing) {
    for (let i = 0; i < 20; i++) {
      batch.beam(steel, arc(x, i * Math.PI / 20, 5.16), arc(x, (i + 1) * Math.PI / 20, 5.16), 0.23, 0.29);
    }
    for (const side of [-1, 1]) {
      for (const dx of [0, 3.8]) {
        batch.box(white, x - dx, 17.05, axis(x - dx) + side * 4.89, 1.67, 0.075, 0.055);
      }
      batch.strip(strip, x - 2.3, x + 1.1, axis(x - 2.3) + side * 3.36, axis(x + 1.1) + side * 3.36, 20.61, 0.105, 0.125);
      batch.beam(soot, arc(x, 0.32, 5.02, side), arc(x, 0.68, 5.02, side), 0.21, 0.56);
      batch.beam(white, arc(x, 0.36, 4.84, side), arc(x, 0.64, 4.84, side), 0.13, 0.32);
      batch.box(steel, x, 15.23, axis(x) + side * 5.11, 0.29, 3.62, 0.24);
      batch.box(soot, x, 16.23, axis(x) + side * 4.91, 0.76, 0.96, 0.25);
      batch.box(blue, x, 16.24, axis(x) + side * 4.73, 0.39, 0.62, 0.14);
      batch.box(lantern, x, 14.3, axis(x) + side * 4.91, 0.67, 0.075, 0.12);
    }
    batch.box(soot, x, 21.99, axis(x), 0.85, 0.26, 1.45);
    batch.box(lantern, x, 21.8, axis(x), 0.61, 0.16, 1.08);
  }
}

function turnout(batch: GeometryBatch, z: number) {
  const { west } = SPAN;
  const { points, separation, landing, floor, halfWidth } = FORK;
  const { deckTop } = RAJ_BRIDGE;
  const end = BRIDGE.finish - FREIGHT.hitch - 14;
  const steel = batch.assets.material('#524e49', 'iron'), rail = batch.assets.material('#b4b6ad', 'iron');
  const rust = batch.assets.material('#874933', 'iron'), plank = batch.assets.material('#5b4636', 'wood');
  const brick = batch.assets.material('#914e38', 'stone'), sand = batch.assets.material('#deba87', 'stone');
  const tar = batch.assets.material('#4b5254', 'asphalt'), dark = batch.assets.material('#14191d', 'iron');
  const white = batch.assets.material('#fff9ec', 'plain', true), amber = batch.assets.material('#ffd486', 'plain', true);
  const branch = z - separation;
  const axis = (x: number) => z + freightOffset(x);
  const beam = (mat: THREE.Material, a: number, b: number, h: number, offset: number, height: number, width: number) =>
    batch.beam(mat, new THREE.Vector3(a, h, axis(a) + offset), new THREE.Vector3(b, h, axis(b) + offset), height, width);
  for (let a = points; a > end;) {
    const b = a > west ? Math.max(west, a - 2) : end;
    batch.strip(steel, b, a, axis(b), axis(a), deckTop - 0.47, 0.9, 6.45);
    for (const side of [-1, 1]) {
      beam(rust, a, b, deckTop - 1.14, side * 2.4, 0.72, 0.4);
      beam(dark, a, b, deckTop + 0.09, side * 0.84, 0.12, 0.19);
      beam(rail, a, b, deckTop + 0.17, side * 0.84, 0.06, 0.12);
    }
    a = b;
  }
  for (let x = points - 0.5; x > end; x -= x > west ? 0.92 : 2.76) {
    const yaw = Math.atan2(axis(x - 0.5) - axis(x + 0.5), 1);
    if (x > west && axis(x) > z - 0.8) continue;
    batch.box(plank, x, deckTop + 0.048, axis(x), 0.24, 0.096, 3.2, yaw);
    if (x < west) continue;
    for (const side of [-1, 1]) batch.box(steel, x, deckTop + 0.107, axis(x) + side * 0.84, 0.2, 0.05, 0.41, yaw);
  }
  // Tapered switch blades, check rails and the crossing frog.
  for (const side of [-1, 1]) {
    const blade = z + side * 0.84;
    batch.beam(rail, new THREE.Vector3(points, deckTop + 0.15, blade),
      new THREE.Vector3(points - 7, deckTop + 0.15, blade - 0.96), 0.13, 0.063);
    batch.box(steel, points - 10, deckTop + 0.14, z + side * 0.62, 6.4, 0.1, 0.085);
  }
  for (const x of [65, 49]) {
    const dz = freightOffset(x);
    batch.box(rust, x, 11.85, z + dz / 2, 1.25, 1.4, 6.55 - dz);
    batch.box(sand, x, 5.4, z + dz, 3.85, 11.5, 5.5);
  }
  // Recess the freight arch behind the main gable, with a shared central pier.
  const mouth = west - 2;
  const mid = (mouth + end) / 2;
  const face = new THREE.Shape();
  face.moveTo(-5.75, 12.6);
  face.lineTo(-4.65, 12.6);
  face.absarc(0, 17, 4.65, Math.PI, 0, true);
  face.lineTo(4.65, 12.6);
  face.lineTo(6, 12.6);
  face.lineTo(6, 24.1);
  face.lineTo(-5.75, 24.1);
  face.closePath();
  const masonry = new THREE.ExtrudeGeometry(face, { depth: 4, bevelEnabled: false, curveSegments: 16 });
  batch.add(masonry, brick, mouth - 4, 0, branch, 1, 1, 1, Math.PI / 2);
  masonry.dispose();
  batch.box(sand, mouth - 2, 24.2, branch, 4.7, 0.46, 11.95);
  batch.box(brick, mid, 5.88, branch, mouth - end, 13.2, 11.5);
  batch.box(dark, mid, 22.81, branch, mouth - end, 2, 10);
  batch.box(dark, end, 17, branch, 0.4, 10, 10);
  for (const side of [-1, 1]) {
    batch.box(dark, mid, 17.45, branch + side * 5.06, mouth - end, 9.4, 0.92);
    batch.box(sand, mouth + 0.16, 15, branch + side * 5, 0.41, 4.12, 0.7);
    for (let x = mouth; x > end; x -= 8) batch.box(amber, x, 16.72, branch + side * 4.54, 1.48, 0.1, 0.16);
  }
  const archPoint = (i: number) => new THREE.Vector3(mouth + 0.2,
    17 + 4.95 * Math.sin(i * Math.PI / 19), branch + 4.95 * Math.cos(i * Math.PI / 19));
  for (let i = 0; i < 19; i++) batch.beam(i % 3 ? sand : brick, archPoint(i), archPoint(i + 1), 0.7, 0.5);

  // A steel loading ramp descends to the asphalt between the tunnel kerbs.
  const toe = landing + 2, lip = west + 10;
  const ramp = (mat: THREE.Material, dz: number, y: number, h: number, w: number) =>
    batch.beam(mat, new THREE.Vector3(toe, floor + y, z + dz), new THREE.Vector3(lip, floor + y + 2.1, z + dz), h, w);
  ramp(steel, 0, -0.14, 0.28, halfWidth * 2);
  batch.box(tar, (toe + end) / 2, floor - 0.13, z, toe - end, 0.26, halfWidth * 2);
  for (const side of [-1, 1]) {
    const rim = side * (halfWidth - 0.2);
    ramp(amber, rim, 0.017, 0.027, 0.12);
    ramp(rust, side * 2.36, -0.44, 0.38, 0.27);
    batch.box(steel, lip - 1, floor + 0.87, z + side * 2.36, 0.74, 1.83, 0.46);
    batch.box(sand, (toe + end) / 2, floor - 0.01, z + side * (halfWidth + 0.28), toe - end, 0.34, 0.56);
    batch.box(rail, (toe + end) / 2, floor + 0.01, z + rim, toe - end, 0.015, 0.11);
    for (let x = toe - 1; x > end; x -= 5) batch.box(white, x, floor + 0.18, z + side * 3.46, 0.44, 0.04, 0.09);
    for (const x of [lip - 2, lip - 5, lip - 8]) {
      const y = floor + 0.04 + (x - toe) * 2.1 / (lip - toe);
      batch.beam(white, new THREE.Vector3(x, y, z + side * 1.86), new THREE.Vector3(x - 1.13, y - 0.13, z), 0.036, 0.18);
    }
  }
}

export function brokenSpan(batch: GeometryBatch, z: number) {
  const { surface: y, halfWidth: half } = BRIDGE;
  const { west, east } = SPAN;
  const steel = batch.assets.material('#434d55', 'iron');
  const rust = batch.assets.material('#a95632', 'iron');
  const hot = batch.assets.material('#ff4a17', 'plain', true);
  railTunnel(batch, z);
  turnout(batch, z);
  for (const side of [-1, 1]) {
    const edge = z + side * 3.12;
    batch.box(steel, west, y + 2.78, z + side * 5.82, 0.38, 6.15, 0.27);
    batch.box(steel, (east + west) / 2, 12.91, edge, east - west, 1.32, 0.34);
    for (let i = 0; i < 32; i++) {
      const x = west + i * (east - west) / 32;
      const h = i % 2 ? 12.26 : 13.63;
      batch.beam(rust, new THREE.Vector3(x, h, edge + side * 0.21),
        new THREE.Vector3(x + (east - west) / 32, 25.89 - h, edge + side * 0.21), 0.16, 0.13);
      batch.box(steel, x, 12.94, edge + side * 0.23, 0.15, 1.45, 0.18);
    }
    const rail = z + side * 5.82;
    batch.beam(steel, new THREE.Vector3(east + 3, RAJ_BRIDGE.deckTop, edge),
      new THREE.Vector3(east + 0.38, y - 0.86, rail), 0.42, 0.34);
    batch.box(rust, east + 0.38, y - 0.86, z + side * 2.9, 0.71, 0.54, 5.8);
    batch.beam(rust, new THREE.Vector3(east, y + 1.2, rail), new THREE.Vector3(east + 11, y + 4.2, rail + side * 0.7), 0.43, 0.37);
    batch.box(steel, east, y + 1.07, rail, 0.48, 3.8, 0.33);
  }
  for (const panel of SHOULDERS) {
    const lip = panel.side * (half - CRACK.width);
    for (let x = panel.west + 0.5; x < panel.east; x++) {
      const edge = z + bridgeBend(x) + lip;
      batch.box(rust, x, y - 0.18, edge, 0.049, 0.07, 0.5 + 0.38 * Math.sin(x * 3.7));
      batch.add(batch.assets.pebble, steel, x, y - 0.08, edge, 0.37, 0.16, 0.23);
    }
    for (const x of [panel.west - 1.1, panel.east + 1.1]) {
      batch.box(hot, x, y + 0.6, z + bridgeBend(x) + panel.side * half, 0.24, 1.1, 0.21);
    }
  }
  for (const side of [-1, 1]) {
    const rail = z + side * (half + 0.18);
    batch.box(hot, east + 0.13, y + 0.47, rail, 0.22, 1.1, 0.31);
    for (let i = 0; i < 3; i++) {
      batch.line(steel, new THREE.Vector3(east, y + 0.42 + i * 0.29, rail),
        new THREE.Vector3(east - 1 - 0.6 * i, y - 0.7 + i * 0.44, rail + side * i * 0.45), 0.061);
    }
    batch.box(steel, east - 0.7, y - 2.1, rail - side, 4.9, 0.25, 0.23, 0, 0.85);
    for (let i = 0; i < 10; i++) {
      const drop = 0.22 + 0.12 * ((i * 5 + side + 1) % 7);
      batch.box(i % 3 ? steel : rust, east, y - 0.34 - drop * 0.31, z + side * (0.28 + 0.52 * i),
        drop * 1.24, 0.26, 0.48, 0, drop);
    }
  }
}

export function namaste(batch: GeometryBatch, center: number,
  solid: (x: number, y: number, z: number, width: number, height: number, depth: number) => void) {
  const { assets } = batch;
  const bronze = assets.material('#b76e39');
  bronze.metalness = 0.66;
  bronze.roughness = 0.31;
  const copper = assets.material('#75462f');
  const gold = assets.material('#e7ae54');
  const stone = assets.material('#d69c6a', 'stone');
  const seal = assets.material('#7e4131', 'stone');
  const sphere = new THREE.SphereGeometry(1, 18, 12);
  for (const [z, size] of [[-3.1, 1], [2.8, 0.56], [9.1, 0.42]]) {
    const x = shoreX(center + z) + 4.55;
    const base = groundAt(x, center + z);
    const y = base + 0.79 * size;
    for (let j = 0; j < 4; j++) {
      batch.cylinder(j === 2 ? seal : stone, x, base + (j * 0.215 - 0.03) * size, z, (2.16 - 0.21 * j) * size, 0.34 * size);
    }
    solid(x, base - 0.25, z, size * 4.1, size * 8.6, size * 4.1);
    for (const side of [-1, 1]) {
      const sculpt = (u: number, v: number, w: number, a: number, b: number, c: number, lean: number) =>
        batch.add(sphere, bronze, x + u * size, y + v * size, z + w * side * size,
          a * size, b * size, c * size, 0, -side * lean);
      sculpt(-0.14, 1.52, 1.01, 0.71, 1.97, 0.59, 0.39);
      sculpt(0, 3.6, 0.44, 1.11, 1.83, 0.5, 0.115);
      for (let j = 0; j < 4; j++) {
        const top = [7.09, 7.56, 7.22, 6.53][j];
        sculpt(0.78 - 0.49 * j, (top + 4.1) / 2, 0.244, 0.257, (top - 4.1) / 2, 0.258, 0.072);
      }
      sculpt(0.9, 3.7, 0.41, 0.355, 1.16, 0.34, 0.21);
      for (let j = 0; j < 4; j++) {
        batch.add(assets.cylinder, j % 2 ? copper : gold, x - size * 0.05,
          y + (1.65 + j * 0.16) * size, z + side * (0.99 - 0.065 * j) * size, size * 0.81, size * 0.114, size * 0.707, 0, -side * 0.39);
      }
    }
  }
  sphere.dispose();
}
