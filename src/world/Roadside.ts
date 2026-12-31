import * as THREE from 'three';
import { EDGE_REACH, RAJ_TRACK_Z, RING_ROAD as R, roadYaw } from './edgeMath';
import { CITY_LEVEL as Y, GHAT_LENGTH, ROUTE_LENGTH, shoreX } from './ghatMath';
import { GeometryBatch, copyGeometry, weatherUniforms } from './geometry';
import type { WorldAssets } from './geometry';
import { seededRandom } from './math';
import { shadeTree } from './ShadeTree';

const LIGHT_GAP = 35;
const MEDIAN = (R.medianFrom + R.medianTo) / 2;
const COURT = 10.5;
const SETBACK = 5.6;
// Local +z is out through the front door. From the forest bank the approach is east and north (+x, -z).
const TEMPLES = [
  { z: -2100, yaw: Math.PI - 0.60, name: 'Sun gate', build: sunGate },
  { z: -2030, yaw: Math.PI - 0.70, name: 'Lotus pavilion', build: pavilion },
];

/** The festival walks, with quieter stretches of wooded verge between them. */
export function onPromenade(z: number): boolean {
  const stop = -z / GHAT_LENGTH;
  return stop >= 56 && stop < 79 || stop >= 34 && stop < 39 || stop >= 16 && stop < 24 || stop >= 3 && stop < 7;
}

/** Clear the court itself and a narrowing sightline along the avenue in front of it, in both forest LODs. */
export function templeClearing(localX: number, z: number): boolean {
  if (localX < R.verge - 24 || z < TEMPLES[0].z - 40 || z > TEMPLES[1].z + 16) return false;
  for (const site of TEMPLES) {
    const dz = z - site.z;
    if (dz > -40 && dz < 16 && localX > R.verge - 24 + Math.max(0, -15 - dz) * 0.69) return true;
  }
  return false;
}

// One veteran on the forest side of the wall, with space for its own grove of prop roots.
const BANYAN = { localX: R.verge - 6, z: -2156 };
export function banyanClearing(localX: number, z: number): boolean {
  return (localX - BANYAN.localX) ** 2 + (z - BANYAN.z) ** 2 < 7.4 ** 2;
}

const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Vertex alpha gives both the lamp glass and its pool on the paving a soft falloff, without point lights. */
function wash(colour: string, strength: number, spread: number): THREE.BufferGeometry {
  const disc = new THREE.RingGeometry(0, 1, 10, 3);
  disc.deleteAttribute('normal');
  disc.deleteAttribute('uv');
  const pos = disc.attributes.position;
  const tint = new THREE.Color(colour);
  const colors: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const r = Math.min(1, Math.hypot(pos.getX(i), pos.getY(i)));
    colors.push(tint.r, tint.g, tint.b, strength * (1 - r ** spread) ** 2);
  }
  disc.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  return disc;
}

/** A single ribbon tightly wound round the taper of a trunk or a lamppost. */
function rope(bottom: number, top: number, rise: number, turns: number): THREE.BufferGeometry {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const green = new THREE.Color('#42fa8a'), white = new THREE.Color('#fff9e1'), saffron = new THREE.Color('#ff942b');
  for (let i = 0; i <= turns * 9; i++) {
    const t = i / (turns * 9);
    const r = bottom + (top - bottom) * t;
    const a = t * turns * 2 * Math.PI;
    const c = t < 0.34 ? green : t < 0.68 ? white : saffron;
    for (const h of [-0.035, 0.035]) {
      positions.push(Math.cos(a) * r, t * rise + h, Math.sin(a) * r);
      colors.push(c.r, c.g, c.b, 1);
    }
    const k = i * 2;
    if (i) indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
  }
  const band = new THREE.BufferGeometry();
  band.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  band.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  band.setIndex(indices);
  return band;
}

function fittings(assets: WorldAssets, glow: THREE.Material) {
  return {
    glow, halo: assets.own(wash('#ffe3aa', 0.73, 0.73)), pool: assets.own(wash('#ffc578', 0.18, 1.8)),
    lantern: assets.material('#fff0ce', 'plain', true), flame: assets.material('#ffab48', 'plain', true),
    iron: assets.material('#293f3b'), brass: assets.material('#d59c45'), shade: assets.material('#333134'),
    coping: assets.material('#f0dab0'), tile: assets.material('#a85034'), leaf: assets.material('#657d40'),
    cream: assets.material('#fff2ce', 'stone'), rose: assets.material('#f4ada0', 'stone'),
    ochre: assets.material('#ffb337', 'stone'), vermilion: assets.material('#bd3826', 'stone'),
    red: assets.material('#de251d'), marigold: assets.material('#ff8514'), recess: assets.material('#412428'),
    bead: assets.own(new THREE.OctahedronGeometry(1)), lintel: cusps(assets),
    bell: turned(assets, [[0.36, 0], [0.36, 0.06], [0.27, 0.13], [0.21, 0.44], [0.11, 0.55], [0.04, 0.58]]),
    arm: assets.own(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      point(0, 7.1, 0), point(0.55, 8.15, 0), point(1.54, 8.66, 0), point(2.28, 8.5, 0), point(2.48, 8.18, 0),
    ]), 9, 0.061, 6, false)),
    treeWrap: assets.own(rope(1, 1, 4.16, 8)),
    poleWrap: assets.own(rope(0.104, 0.104, 3.95, 10)),
  };
}

type Fittings = ReturnType<typeof fittings>;

function streetlight(b: GeometryBatch, f: Fittings, z: number): void {
  const x = shoreX(z) + MEDIAN, y = R.surface + 0.16;
  b.cylinder(f.iron, x, y + 4.42, z, 0.09, 8.84);
  b.cylinder(f.iron, x, y + 0.75, z, 0.18, 1.5);
  for (const h of [1.51, 7.12, 8.8]) b.cylinder(f.brass, x, y + h, z, h < 2 ? 0.19 : 0.136, 0.13);
  b.add(b.assets.cone, f.brass, x, y + 9.02, z, 0.13, 0.36, 0.13);
  if (onPromenade(z)) b.add(f.poleWrap, f.glow, x, y + 1.68, z);
  for (const side of [-1, 1]) {
    const tip = x + side * 2.48;
    b.add(f.arm, f.iron, x, y, z, 1, 1, 1, side > 0 ? 0 : Math.PI);
    b.beam(f.brass, point(x, y + 8.06, z), point(x + side * 1.48, y + 8.64, z), 0.05, 0.05);
    b.add(b.assets.cone, f.iron, tip, y + 8.11, z, 0.47, 0.3, 0.32);
    b.add(b.assets.cylinder, f.lantern, tip, y + 7.9, z, 0.39, 0.14, 0.26);
    b.add(f.halo, f.glow, tip, y + 7.87, z, 1.18, 1.05, 1);
    b.add(f.pool, f.glow, x + side * 4.1, R.surface + 0.007, z, 3.4, 8.5, 1, 0, -Math.PI / 2);
  }
}

function wallPanel(b: GeometryBatch, f: Fittings, z: number): void {
  if (TEMPLES.some(site => Math.abs(z - site.z) < COURT)) return;
  const x = shoreX(z) + R.verge - 0.15;
  const yaw = roadYaw(z, 1), length = 3.51 / Math.cos(yaw);
  b.box(f.coping, x, Y + 0.48, z, 0.26, 0.96, length, yaw);
  b.box(f.tile, x, Y + 0.14, z, 0.32, 0.28, length, yaw);
  b.box(f.tile, x, Y + 0.98, z, 0.34, 0.095, length, yaw);
  b.box(f.iron, x + 0.14, Y + 0.61, z, 0.04, 0.45, 2.92, yaw);
  for (const n of [-1, 0, 1]) {
    const at = z + n * 0.87;
    b.box(f.coping, shoreX(at) + R.verge + 0.03, Y + 0.61, at, 0.29, 0.29, 0.04, yaw + Math.PI / 2, Math.PI / 4);
  }
  const end = z - 1.75, pier = shoreX(end) + R.verge - 0.15;
  b.box(f.tile, pier, Y + 0.59, end, 0.4, 1.18, 0.36, yaw);
  b.box(f.coping, pier, Y + 1.19, end, 0.48, 0.1, 0.46, yaw);
  if (end % 14 === 0) {
    b.box(f.lantern, pier, Y + 1.37, end, 0.23, 0.29, 0.23);
    b.add(b.assets.roof, f.iron, pier, Y + 1.61, end, 0.29, 0.2, 0.29, Math.PI / 4);
    b.add(f.halo, f.glow, pier + 0.1, Y + 1.36, end, 0.73, 0.73, 1, -0.64);
  }
}

function verge(b: GeometryBatch, trees: GeometryBatch, f: Fittings, start: number): void {
  const walk = onPromenade(start - GHAT_LENGTH / 2);
  if (start >= BANYAN.z && start - GHAT_LENGTH < BANYAN.z) {
    shadeTree(trees, { kind: 'banyan', seed: 2156, x: shoreX(BANYAN.z) + BANYAN.localX, y: Y, z: BANYAN.z,
      spread: 1.59, rise: 1.75, pillars: true });
  }
  for (let i = 0; i < 8; i++) {
    const z = start - 3.5 * i;
    const x = shoreX(z), shift = shoreX(z - 1.75) - x;
    // Alternate painted kerbstones, with the reflectors set back on the median rather than on the tyres' path.
    for (const [a, c, h] of [[R.kerbTo, R.carriageTo, Y], [R.medianTo, R.medianTo + 0.2, R.surface + 0.2],
      [R.medianFrom - 0.2, R.medianFrom, R.surface + 0.2], [R.carriageFrom, R.kerb, Y + 0.03]]) {
      b.slab(f.shade, x + a - 0.006, x + c + 0.006, shift, z, z - 1.75, h + 0.006, R.surface + 0.01);
    }
    if (i % 2 === 1) {
      for (const side of [-1, 1])
        b.box(f.lantern, x + MEDIAN + side * 0.59, R.surface + 0.237, z, 0.14, 0.07, 0.18);
    }
    if (!walk) continue;
    wallPanel(b, f, z - 1.75);
    b.add(b.assets.pebble, f.leaf, x + MEDIAN, R.surface + 0.9, z, 0.41, 0.18 + 0.09 * Math.sin(z), 1.26, roadYaw(z, 1));
    if (i % 4 !== 2 || templeClearing(R.verge + 1, z)) continue;
    const trunk = x + R.verge + 1;
    b.box(f.tile, trunk, Y + 0.105, z, 1.42, 0.21, 1.42);
    b.box(f.iron, trunk, Y + 0.21, z, 1.14, 0.025, 1.14);
    const random = seededRandom(z);
    const pick = random();
    const kind = pick < 0.48 ? 'neem' : pick < 0.76 ? 'peepal' : 'gulmohar';
    const spread = 1.06 + random() * 0.17;
    const trim = kind === 'gulmohar' && (templeClearing(R.verge + 1, z - 7) || templeClearing(R.verge + 1, z + 7));
    const surface = shadeTree(trees, { kind, seed: z * 1139, x: trunk, y: Y, z,
      spread: trim ? 0.91 : spread, rise: 1.47 + random() * 0.14, clearance: 4.8 });
    const band = copyGeometry(f.treeWrap);
    const pos = band.getAttribute('position');
    for (let k = 0; k < pos.count; k++) {
      const p = surface(0.37 + pos.getY(k), Math.atan2(pos.getZ(k), pos.getX(k)));
      pos.setXYZ(k, p.x, p.y, p.z);
    }
    b.add(band, f.glow, trunk, Y, z);
    band.dispose();
    b.add(f.pool, f.glow, trunk, Y + 0.224, z, 0.92, 0.92, 1, 0, -Math.PI / 2);
  }
}

/** Street furniture is static, split into five-ghat batches. Cull with the forest, not on every frame. */
export class Roadside {
  private readonly sections: { group: THREE.Group; x: number; z: number; radius: number }[] = [];
  private readonly glow = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    forceSinglePass: true, opacity: 0.5, fog: false,
  });

  constructor(parent: THREE.Group, assets: WorldAssets, registerLamp: (material: THREE.MeshStandardMaterial) => void) {
    assets.materials.add(this.glow);
    const f = fittings(assets, this.glow);
    registerLamp(f.lantern);
    registerLamp(f.flame);
    const section = (name: string, z: number, radius: number) => {
      const group = new THREE.Group();
      group.name = name;
      parent.add(group);
      this.sections.push({ group, x: shoreX(z) + R.verge, z, radius });
      return group;
    };
    const north = -ROUTE_LENGTH - EDGE_REACH;
    for (let start = EDGE_REACH; start > north; start -= 5 * GHAT_LENGTH) {
      const end = Math.max(north, start - 5 * GHAT_LENGTH);
      const b = new GeometryBatch(assets);
      const trees = new GeometryBatch(assets);
      for (let z = start - LIGHT_GAP / 2; z > end; z -= LIGHT_GAP) {
        if (Math.abs(z - RAJ_TRACK_Z) >= 9) streetlight(b, f, z);
      }
      for (let z = start; z > end; z -= GHAT_LENGTH)
        if (z <= 0 && z > -ROUTE_LENGTH) verge(b, trees, f, z);
      const group = section('Ring Road · twin lanterns and verge', (start + end) / 2, (start - end) / 2 + 12);
      b.finish(group, false);
      trees.finish(group);
    }
    for (const site of TEMPLES) {
      const temple = section(`Ring Road · ${site.name}`, site.z, 28);
      temple.position.set(shoreX(site.z) + R.verge - SETBACK, Y + 0.04, site.z);
      temple.rotation.y = site.yaw;
      const b = new GeometryBatch(assets);
      court(b, f, site.z, site.yaw);
      site.build(b, f);
      for (const mesh of b.finish(temple)) {
        if (mesh.material === this.glow || mesh.material === f.flame) mesh.castShadow = false;
      }
    }
  }

  cull(x: number, z: number, far: number): void {
    for (const s of this.sections) s.group.visible = (x - s.x) ** 2 + (z - s.z) ** 2 < (far + s.radius) ** 2;
  }

  setAtmosphere(evening: boolean): void {
    this.glow.opacity = evening ? 1 : Math.min(1, 0.05 + 1.8 * weatherUniforms.weatherEvening.value);
  }
}

function turned(assets: WorldAssets, profile: number[][], sides = 12): THREE.BufferGeometry {
  return assets.own(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides));
}

/** The paving and retaining walls square up to the road; the steps and building turn into the court. */
function court(b: GeometryBatch, f: Fittings, z: number, yaw: number): void {
  const angle = roadYaw(z, 1) - yaw;
  const c = Math.cos(angle), s = Math.sin(angle);
  const x0 = SETBACK * Math.cos(yaw), z0 = SETBACK * Math.sin(yaw);
  const place = (material: THREE.Material, x: number, h: number, dz: number, w: number, height: number, d: number,
    shape: THREE.BufferGeometry = b.assets.box) =>
    b.add(shape, material, x0 + c * x + s * dz, h, z0 - s * x + c * dz, w, height, d, angle);
  const sand = b.assets.material('#ce9c75', 'stone');
  place(sand, -8.91, -0.1, 0, 18.18, 0.2, COURT * 2);
  place(f.tile, -17.86, 0.48, 0, 0.32, 1, COURT * 2);
  place(f.cream, -17.86, 1, 0, 0.44, 0.13, COURT * 2);
  for (const end of [-COURT, COURT]) {
    place(f.tile, -9, 0.36, end, 17.76, 0.74, 0.31);
    place(f.cream, -9, 0.76, end, 17.9, 0.12, 0.39);
    place(f.vermilion, -0.35, 0.79, end, 0.64, 1.6, 0.64);
    place(f.cream, -0.35, 1.63, end, 0.8, 0.13, 0.8);
    place(f.flame, -0.35, 1.94, end, 0.32, 0.49, 0.32);
    place(f.brass, -0.35, 2.3, end, 0.46, 0.3, 0.46, b.assets.cone);
    place(f.glow, -0.17, 1.94, end, 1.08, 1.08, 1, f.halo);
  }
}

function plinth(b: GeometryBatch, f: Fittings, width: number, flight: number, steps: number): void {
  const top = steps * 0.18, run = 0.39;
  b.box(f.cream, 0, top / 2, -2.97, width, top, 6.94);
  b.box(f.tile, 0, 0.1, -2.97, width + 0.12, 0.2, 7.06);
  b.box(f.coping, 0, top - 0.09, -2.97, width + 0.22, 0.15, 7.16);
  for (let i = 1; i < steps; i++) {
    const h = top - i * 0.18, z = 0.5 + run * (i - 0.5);
    b.box(f.cream, 0, h / 2, z, flight, h, run);
    b.box(f.tile, 0, h - 0.059, z + run / 2, flight, 0.038, 0.026);
  }
  for (const side of [-1, 1]) {
    const x = side * (flight / 2 - 0.12);
    const end = 0.5 + run * (steps - 1) - 0.13;
    b.cylinder(f.brass, x, top + 0.45, 0.37, 0.043, 0.9);
    b.cylinder(f.brass, x, 0.63, end, 0.043, 0.9);
    b.line(f.brass, point(x, top + 0.9, 0.37), point(x, 1.08, end), 0.045);
  }
}

function bell(b: GeometryBatch, f: Fittings, x: number, y: number, z: number, scale: number): void {
  b.cylinder(f.brass, x, y - 0.32 * scale, z, 0.026 * scale, 0.64 * scale);
  b.add(f.bell, f.brass, x, y - 1.2 * scale, z, scale);
  b.add(f.bead, f.flame, x, y - 1.24 * scale, z, 0.105 * scale, 0.18 * scale, 0.105 * scale);
  b.add(f.halo, f.glow, x, y - 1.18 * scale, z, scale, scale, 1);
}

function festoon(b: GeometryBatch, f: Fittings, x: number, y: number, z: number, width: number, fall: number): void {
  const count = Math.ceil(width / 0.15);
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const m = i % 5 === 0 ? f.flame : i % 5 === 1 ? f.red : f.marigold;
    b.add(f.bead, m, x + width * (t - 0.5), y - Math.sin(t * Math.PI) * fall, z, 0.113, 0.137, 0.105);
  }
}

function flag(b: GeometryBatch, f: Fittings, x: number, y: number, z: number, h: number, size: number): void {
  b.cylinder(f.brass, x, y + h / 2, z, 0.046, h);
  b.add(f.bead, f.brass, x, y + h, z, 0.102, 0.19, 0.102);
  b.add(b.assets.pennant, f.marigold, x, y + h - 0.12, z, size * 1.16, size * 1.96, 1, -0.22);
  b.add(b.assets.pennant, f.red, x, y + h - 0.22, z + 0.02, size, size * 1.64, 1, -0.34);
}

/** Nine lobes cut out of the lintel, leaving the space below it open all the way to the doors. */
function cusps(assets: WorldAssets): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-1, 0);
  shape.lineTo(-1.14, 0);
  shape.lineTo(-1.14, 1.2);
  shape.lineTo(1.14, 1.2);
  shape.lineTo(1.14, 0);
  shape.lineTo(1, 0);
  for (let i = 1; i <= 9; i++) {
    const a = (i - 0.5) * Math.PI / 9, end = i * Math.PI / 9;
    shape.quadraticCurveTo(Math.cos(a) * 1.14, Math.sin(a) * 1.14, Math.cos(end), Math.sin(end));
  }
  return assets.own(new THREE.ExtrudeGeometry(shape, { depth: 1, curveSegments: 4, bevelEnabled: false }));
}

function screen(b: GeometryBatch, f: Fittings, x: number, y: number, z: number, w: number, h: number): void {
  b.box(f.recess, x, y, z, w, h, 0.12);
  const spacing = w / 3;
  for (let d = 0; d < (w + h) / 2; d += spacing) {
    const lo = Math.max(-w / 2, -h / 2 - d), hi = Math.min(w / 2, h / 2 - d);
    for (const side of [-1, 1]) {
      const bar = (u: number, v: number) => point(x + side * u, y + v, z + 0.079);
      b.beam(f.brass, bar(lo, lo + d), bar(hi, hi + d), 0.037, 0.037);
      if (d > 0) b.beam(f.brass, bar(-lo, -lo - d), bar(-hi, -hi - d), 0.037, 0.037);
    }
  }
}

function sunGate(b: GeometryBatch, f: Fittings): void {
  const a = b.assets;
  plinth(b, f, 11.82, 4.2, 4);
  b.add(f.lintel, f.coping, 0, 3.19, -0.58, 1.92, 1.65, 0.83);
  b.add(f.lintel, f.vermilion, 0, 3.22, 0.24, 2.04, 1.77, 0.13);
  b.box(f.recess, 0, 2.98, -5.82, 4.46, 4.52, 0.4);
  for (const side of [-1, 1]) {
    const x = side * 3.93;
    b.box(f.ochre, x, 2.98, -3, 3.55, 4.52, 6);
    b.add(a.arch(2.7, 3.9, false), f.tile, x, 0.97, 0.015);
    b.add(a.arch(2.52, 3.77, false), f.ochre, x, 1.01, 0.063);
    b.add(a.arch(2.82, 4.02, true), f.coping, x, 0.92, 0.014);
    b.add(a.arch(1.29, 2.02, false), f.recess, x, 1.64, 0.1);
    b.add(a.arch(1.44, 2.19, true), f.brass, x, 1.59, 0.13);
    b.box(f.vermilion, x, 1.58, 0.17, 1.6, 0.21, 0.52);
    bell(b, f, x, 3.59, 0.31, 1.16);
    b.add(f.pool, f.glow, x, 2.13, 0.34, 1.66, 2.4, 1);
    for (const u of [2.13, 5.64]) {
      b.box(f.vermilion, u * side, 2.93, 0.1, 0.42, 4.42, 0.53);
      for (const y of [0.93, 3.23, 4.9]) b.box(f.brass, u * side, y, 0.12, 0.57, 0.18, 0.64);
    }
    for (const z of [-1.55, -4.36]) {
      b.add(a.arch(1.29, 2.02, false), f.recess, side * 5.72, 1.64, z, 1, 1, 1, side * Math.PI / 2);
      b.add(a.arch(1.44, 2.19, true), f.coping, side * 5.75, 1.59, z, 1, 1, 1, side * Math.PI / 2);
      b.box(f.vermilion, side * 5.73, 1.55, z, 0.35, 0.17, 1.75);
    }
    screen(b, f, side * 1.03, 2.69, -1.11, 2.04, 3.94);
    b.box(f.tile, side * 0.08, 2.69, -0.97, 0.15, 3.94, 0.12);
    b.add(a.ring, f.brass, side * 0.24, 2.03, -0.91, 0.115);
    festoon(b, f, x, 4.92, 0.41, 3.46, 0.44);
  }
  b.add(f.pool, f.glow, 0, 2.45, -0.88, 2.7, 2.34, 1);
  bell(b, f, 0, 4.92, 0.02, 1.24);
  b.box(f.vermilion, 0, 5.2, -2.8, 11.91, 0.35, 6.71);
  b.box(f.coping, 0, 5.44, -2.8, 12.34, 0.19, 7.15);
  b.box(f.ochre, 0, 7.07, -3.1, 10.68, 3.12, 5.45);
  for (const x of [-3.22, 0, 3.22]) {
    screen(b, f, x, 6.99, -0.337, 1.29, 1.92);
    for (const s of [-1, 1]) b.box(f.coping, x + s * 0.7, 6.98, -0.24, 0.126, 2.09, 0.26);
    b.box(f.cream, x, 5.98, -0.23, 1.84, 0.14, 0.45);
    b.box(f.cream, x, 8.04, -0.17, 1.98, 0.15, 0.72);
    festoon(b, f, x, 5.27, 0.81, 3.18, 0.39);
  }
  b.box(f.tile, 0, 8.61, -3, 11.52, 0.28, 6.4);
  b.box(f.cream, 0, 8.82, -3, 12.02, 0.16, 6.9);
  b.box(f.flame, 0, 8.64, 0.24, 11.61, 0.056, 0.1);
  for (let i = -11; i <= 11; i++) b.box(f.brass, i * 0.48, 8.4, -0.08, 0.19, 0.21, 0.55);
  // A wheel in relief above the roof, between two little open chhatris.
  b.add(a.arch(3.1, 1.99, false), f.vermilion, 0, 8.89, -0.87, 1, 1, 13);
  b.add(a.arch(3.1, 1.99, true), f.cream, 0, 8.89, -0.415);
  b.add(a.ring, f.brass, 0, 9.72, -0.23, 0.687);
  for (let i = 0; i < 6; i++) b.box(f.brass, 0, 9.72, -0.23, 1.36, 0.076, 0.085, 0, i * Math.PI / 6);
  b.add(f.bead, f.flame, 0, 9.72, -0.14, 0.23);
  b.add(f.halo, f.glow, 0, 9.72, -0.1, 1.32);
  for (const x of [-4.8, 4.8]) {
    b.box(f.cream, x, 9, -0.93, 1.05, 0.22, 1.05);
    for (const u of [-0.4, 0.4]) for (const v of [-0.4, 0.4])
      b.cylinder(f.coping, x + u, 9.51, -0.93 + v, 0.072, 0.86);
    b.box(f.cream, x, 9.98, -0.93, 1.21, 0.15, 1.21);
    b.add(a.cone, f.tile, x, 10.42, -0.93, 0.68, 0.82, 0.68);
    b.add(f.bead, f.brass, x, 10.87, -0.93, 0.117, 0.28, 0.117);
    bell(b, f, x, 9.94, -0.93, 0.5);
  }
  flag(b, f, 0, 10.74, -0.66, 1.45, 0.9);
}

/** A curving, stepped shikhara, with pink ribs along the edges of its eight faces. */
function shikhara(b: GeometryBatch, f: Fittings): void {
  const z = -3.83, foot = 6.18;
  const radius = (i: number) => 2.43 - 1.67 * (i / 8) ** 1.55;
  const profile: number[][] = [];
  for (let i = 0; i < 8; i++) {
    const r = radius(i), y = i * 0.47;
    profile.push([r, y], [r, y + 0.075], [r - 0.1, y + 0.14], [radius(i + 1) - 0.1, y + 0.47]);
  }
  b.add(turned(b.assets, profile, 8), f.cream, 0, foot, z);
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4;
    const edge = (i: number) => point(radius(i) * Math.sin(a), foot + i * 0.47, z + radius(i) * Math.cos(a));
    for (let i = 0; i < 8; i += 2) b.beam(f.rose, edge(i), edge(i + 2), 0.17, 0.19);
  }
  b.cylinder(f.rose, 0, 9.97, z, 0.83, 0.18);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    b.add(b.assets.pebble, f.coping, Math.sin(a) * 0.57, 10.15, z + Math.cos(a) * 0.57, 0.32, 0.26, 0.32);
  }
  b.cylinder(f.brass, 0, 10.35, z, 0.52, 0.14);
  b.ball(f.brass, 0, 10.58, z, 0.33, 0.28, 0.33);
  b.add(b.assets.cone, f.brass, 0, 10.91, z, 0.27, 0.52, 0.27);
  flag(b, f, 0, 10.91, z, 1.31, 1.14);
}

function pavilion(b: GeometryBatch, f: Fittings): void {
  const a = b.assets;
  plinth(b, f, 13.25, 5.92, 9);
  // The sanctum stands well back, leaving daylight through the side aisles and between the columns.
  b.box(f.rose, 0, 3.58, -4.9, 6.5, 3.93, 2.88);
  b.add(a.arch(3.24, 3.34, false), f.recess, 0, 1.64, -3.45);
  b.add(a.arch(3.41, 3.52, true), f.brass, 0, 1.63, -3.39);
  b.add(a.arch(3.7, 3.66, true), f.cream, 0, 1.63, -3.35);
  b.box(f.vermilion, 0, 1.92, -3.12, 2.95, 0.6, 0.76);
  b.box(f.brass, 0, 2.24, -3.12, 3.13, 0.11, 0.93);
  for (const x of [-0.95, 0, 0.95]) {
    b.cylinder(f.brass, x, 2.55, -3, 0.078, 0.56);
    b.ball(f.brass, x, 2.84, -3, 0.31, 0.13, 0.31);
    b.add(f.bead, f.flame, x, 3.1, -3, 0.13, 0.28, 0.13);
    b.add(f.halo, f.glow, x, 3.1, -2.93, 1.26);
  }
  b.add(f.pool, f.glow, 0, 1.632, -1.61, 2.83, 2.08, 1, 0, -Math.PI / 2);
  const column = turned(a, [[0.4, 0], [0.4, 0.13], [0.29, 0.2], [0.34, 0.37], [0.31, 0.51], [0.22, 0.62],
    [0.198, 2.57], [0.26, 2.68], [0.25, 2.82], [0.35, 2.9], [0.4, 3.12], [0.31, 3.22], [0.42, 3.43]]);
  const baluster = turned(a, [[0.12, 0], [0.086, 0.17], [0.12, 0.24], [0.056, 0.51], [0.11, 0.68]], 6);
  for (const s of [-1, 1]) {
    for (const [u, z] of [[2.68, -0.15], [4.39, -0.15], [6.03, -0.15], [6.03, -3.02], [6.03, -5.9]]) {
      const x = s * u;
      b.box(f.coping, x, 1.73, z, 0.85, 0.22, 0.85);
      b.add(column, f.cream, x, 1.84, z);
      b.cylinder(f.brass, x, 2.43, z, 0.294, 0.091);
      b.cylinder(f.brass, x, 4.61, z, 0.3, 0.096);
      b.box(f.rose, x, 5.34, z, 0.96, 0.22, 0.96);
    }
    b.box(f.cream, s * 4.76, 1.71, 0.41, 3.64, 0.18, 0.33);
    b.box(f.cream, s * 4.76, 2.53, 0.41, 3.64, 0.16, 0.33);
    for (let i = 0; i < 11; i++) b.add(baluster, f.coping, s * (3.14 + 0.32 * i), 1.78, 0.41);
    for (const x of [3.55, 5.25]) bell(b, f, s * x, 5.49, -0.08, 0.63);
    festoon(b, f, s * 4.36, 5.54, 0.53, 3.43, 0.57);
    flag(b, f, s * 3.24, 0, 1.36, s > 0 ? 7.64 : 6.92, s > 0 ? 1.76 : 1.45);
  }
  b.add(f.lintel, f.brass, 0, 4.26, -0.43, 2.44, 1.02, 0.66);
  b.add(f.lintel, f.rose, 0, 4.32, 0.22, 2.56, 1.07, 0.16);
  bell(b, f, 0, 5.34, -0.14, 1.04);
  b.box(f.cream, 0, 5.58, -2.9, 13.48, 0.32, 7.17);
  b.box(f.brass, 0, 5.76, -2.9, 13.77, 0.1, 7.39);
  b.box(f.rose, 0, 5.97, -2.9, 14, 0.36, 7.72);
  b.box(f.cream, 0, 6.18, -2.9, 14.25, 0.105, 7.95);
  b.box(f.flame, 0, 5.74, 0.834, 13.71, 0.069, 0.089);
  for (let i = -14; i <= 14; i++) b.add(f.bead, f.flame, i * 0.47, 5.47, 0.75, 0.073, 0.123, 0.073);
  shikhara(b, f);
}
