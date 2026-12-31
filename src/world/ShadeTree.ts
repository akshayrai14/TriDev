import * as THREE from 'three';
import type { GeometryBatch } from './geometry';
import { seededRandom } from './math';

const TAU = 2 * Math.PI;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const foliage = {
  neem: ['#4c702e', '#75953c', '#92ae4c', '#b0c962'],
  peepal: ['#446238', '#648846', '#809e53', '#9dbb65'],
  gulmohar: ['#425e29', '#789437', '#df3015', '#ff4c18', '#ff7022'],
  banyan: ['#3d572f', '#597339', '#74924b', '#97a859'],
};

interface TreeSite {
  kind: keyof typeof foliage;
  seed: number;
  x: number; y: number; z: number;
  spread: number; rise: number;
  clearance?: number;
  /** Only a tree behind the verge has room for new pillars to reach the ground. */
  pillars?: boolean;
}

const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const out = (p: THREE.Vector3, a: number, r: number, y: number) =>
  point(p.x + Math.cos(a) * r, y, p.z + Math.sin(a) * r);
const fold = (a: number, y: number) => Math.cos(5 * a + y * 0.86) * (y < 0.5 ? 0.12 : 0.065);

/** Tapered rings follow each fork. All the forks, flutes and roots share one indexed skin. */
export class Boughs {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];
  private readonly bark: THREE.Color;

  constructor(color: string) {
    this.bark = new THREE.Color(color);
  }

  grow(path: THREE.Vector3[], widths: number[], sides = 5, trunk = false): void {
    const axis = point(0, 1, 0), across = point(1, 0, 0), side = new THREE.Vector3(), normal = new THREE.Vector3();
    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      if (!trunk) {
        axis.subVectors(path[Math.min(i + 1, path.length - 1)], path[Math.max(0, i - 1)]).normalize();
        if (Math.abs(across.dot(axis)) > 0.98) {
          if (Math.abs(axis.z) < 0.9) across.set(0, 0, 1);
          else across.set(0, 1, 0);
        }
        across.addScaledVector(axis, -axis.dot(across)).normalize();
      }
      side.crossVectors(axis, across);
      const start = this.positions.length / 3;
      for (let j = 0; j < sides; j++) {
        const a = TAU * j / sides;
        normal.copy(across).multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
        const groove = trunk ? fold(-a, p.y) : 0.055 * Math.sin(a * 3 + p.y);
        const r = widths[i] * (1 + groove);
        this.positions.push(p.x + normal.x * r, p.y + normal.y * r, p.z + normal.z * r);
        const shade = (0.82 + 2.8 * groove + 0.18 * normal.y) * (p.y < 0.25 ? 0.68 : 1);
        this.colors.push(this.bark.r * shade, this.bark.g * shade, this.bark.b * shade);
        if (i) {
          const u = start + j, v = start + (j + 1) % sides;
          this.indices.push(u - sides, v - sides, u, v - sides, v, u);
        }
      }
    }
  }

  geometry(): THREE.BufferGeometry {
    const bark = new THREE.BufferGeometry();
    bark.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    bark.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    bark.setIndex(this.indices);
    bark.computeVertexNormals();
    return bark;
  }
}

/** Small cupped flowers on the edges of the red sprays, with a single flame-coloured standard petal. */
function raceme(): THREE.BufferGeometry {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const red = new THREE.Color('#ff3912'), orange = new THREE.Color('#ff801d'), heart = new THREE.Color('#ffcf4b');
  for (let i = 0; i < 4; i++) {
    const cx = 0.15 * Math.cos(i * GOLDEN), cy = 0.12 * Math.sin(i * GOLDEN), cz = 0.04 * (i % 3);
    const start = positions.length / 3;
    positions.push(cx, cy, cz);
    colors.push(heart.r, heart.g, heart.b);
    for (let j = 0; j < 10; j++) {
      const a = i + TAU * j / 10, r = j % 2 ? 0.111 : 0.059;
      positions.push(cx + r * Math.cos(a), cy + r * Math.sin(a), cz + r * 0.42);
      const color = j === 1 ? orange : red;
      colors.push(color.r, color.g, color.b);
      indices.push(start, start + j + 1, start + (j + 1) % 10 + 1);
    }
  }
  const flowers = new THREE.BufferGeometry();
  flowers.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  flowers.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  flowers.setIndex(indices);
  flowers.computeVertexNormals();
  return flowers;
}

/** Build in tree space, then batch into the existing wood and cut-out leaf materials. Returns the surface for lights. */
export function shadeTree(base: GeometryBatch, site: TreeSite, thread?: GeometryBatch) {
  const { kind, x, y, z, rise, spread, pillars } = site;
  const random = seededRandom(site.seed);
  const neem = kind === 'neem', peepal = kind === 'peepal', banyan = kind === 'banyan', red = kind === 'gulmohar';
  const assets = base.assets;
  const leaves = foliage[kind].map(color => assets.foliage(color));
  const wood = new Boughs(peepal ? '#ad9780' : banyan ? '#a18b6b' : red ? '#785d49' : '#89725a');
  const flowers = red ? raceme() : null;
  const plain = flowers && assets.baker.resolve(assets.material('#ffffff'));
  const origin = point(0, 0, 0);
  const bend = peepal ? (thread ? 0.58 : 2.48) + (random() - 0.5) * 0.82 : random() * TAU;
  const lean = peepal ? 0.86 + random() * 0.32 : 0.65 + random() * 0.65;
  const levels = [-0.07, 0.16, 0.57, 1.12, 1.64, 2.08, 2.47, 2.94, 3.52, 4.18, neem ? 5.47 : 4.95];
  const offsets = peepal ? [0, 0, -0.04, 0.01, 0.1, 0.02, 0.35, 1.05, 1.43, 1.24, 1.58]
    : [0, 0, 0.02, -0.03, 0.025, 0.08, 0.04, 0.18, 0.39, 0.32, 0.57];
  const stem = levels.map((h, i) => out(out(origin, bend, offsets[i] * lean, h),
    bend + Math.PI / 2, (random() - 0.5) * (h < 2 ? 0.045 : 0.32), h));
  const girth = pillars ? 2.4 : banyan || peepal ? 1 : 0.83;
  const widths = [0.39, 0.36, 0.312, 0.284, 0.266, 0.294, 0.255, 0.218, 0.175, 0.102, 0.024].map(r => r * girth);
  wood.grow(stem, widths, 14, true);

  function section(h: number) {
    let i = 1;
    while (i < stem.length - 1 && h > stem[i].y) i++;
    const t = (h - stem[i - 1].y) / (stem[i].y - stem[i - 1].y);
    return { centre: stem[i - 1].clone().lerp(stem[i], t), radius: THREE.MathUtils.lerp(widths[i - 1], widths[i], t) };
  }

  // Buttresses stay inside the existing foot of the tree on the walking terraces.
  for (let i = 0; i < (banyan ? 12 : 6); i++) {
    const a = i * GOLDEN, foot = pillars ? 1 + random() * 0.95 : 0.37 + random() * 0.045;
    const start = section((banyan ? 1.95 : 0.65) + random() * 0.48);
    const end = out(origin, a, foot, -0.045);
    wood.grow([out(start.centre, a + 0.32, start.radius * 0.78, start.centre.y),
      out(stem[2], a + 0.12, widths[2] * 0.95, 0.56), end],
      [0.049 * girth, 0.076 * girth, pillars ? 0.17 : 0.031], 5);
  }

  if (peepal) {
    const scar = out(stem[6], bend - 1.69, 0.48, 2.76);
    wood.grow([stem[6], scar, out(scar, bend - 2.1, 0.16, 3.16), out(scar, bend - 2.1, 0.17, 3.2)],
      [0.175, 0.135, 0.089, 0.006], 7);
  }

  function spray(p: THREE.Vector3, w: number, h: number, shade: number) {
    // Lift the lowest roadside sprays clear of buses; let the forest and riverside grow untrimmed.
    const floor = site.clearance ?? 0;
    const sy = Math.min(h * rise, Math.max(0.85, p.y * rise - floor));
    const pitch = (random() - 0.5) * 0.32;
    const height = Math.max(p.y * rise, floor + 1.02 * sy + 1.12 * w * spread * Math.abs(pitch));
    base.add(assets.leafCluster, leaves[shade], x + p.x * spread, y + height, z + p.z * spread,
      w * spread, sy, w * (0.71 + random() * 0.26) * spread, random() * TAU, pitch);
  }

  function crown(p: THREE.Vector3, a: number, size: number, shade: number) {
    const w = size * (0.91 + random() * 0.19);
    spray(p, w, w * (neem ? 0.89 : peepal ? 0.66 : 0.45), red ? shade % 2 : shade);
    if (flowers && plain) {
      const tuft = out(p, a, w * 0.13, p.y + 0.37);
      spray(tuft, w * 1.04, w * 0.42, 2 + Math.floor(random() * 3));
      const lip = out(tuft, a, w * 0.72, tuft.y - 0.18);
      base.add(flowers, plain, x + lip.x * spread, y + lip.y * rise, z + lip.z * spread,
        spread, spread, spread, Math.PI / 2 - a, random() - 0.5, random() * TAU);
    }
  }

  function aerialRoots(from: THREE.Vector3, to: THREE.Vector3, i: number) {
    const t = 0.21 + random() * 0.58;
    for (let j = 0; j < 4; j++) {
      const top = from.clone().lerp(to, t + j * 0.045);
      const prop = pillars && i % 3 !== 1 && j === 0;
      const bottom = prop ? -0.04 : Math.max(pillars ? 0.42 : 2.62, top.y - 0.58 - random() * 2.18);
      wood.grow([top, out(top, i + j, 0.053, (top.y + bottom) / 2),
        out(top, i, 0.055 + random() * 0.1, bottom)],
        prop ? [0.15, 0.075, 0.14] : [0.035, 0.019, 0.006], prop ? 7 : 4);
    }
  }

  const count = banyan ? 9 : neem ? 7 : 6;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const a = bend + Math.PI + i * GOLDEN + (random() - 0.5) * 0.63;
    const from = section(2.07 + t * 1.49).centre;
    const length = (banyan ? 4.55 : red ? 3.46 : peepal ? 2.56 : 2.04) * (0.85 + random() * 0.3 - 0.16 * t);
    const h = (neem ? 4.04 + 1.32 * t : peepal ? 4.18 + t : 4.14 + 0.57 * t) + random() * 0.5;
    const kink = (i % 2 ? -1 : 1) * (0.26 + random() * 0.31);
    const fork = out(from, a + kink, length * 0.31, from.y + (h - from.y) * (banyan ? 0.39 : 0.65));
    const elbow = out(from, a - kink * 0.16, length * 0.72, h - (banyan ? 0.96 : 0.54));
    const tip = out(from, a, length, h);
    const width = (banyan ? 0.208 : 0.151) * (1.1 - 0.38 * t) * (pillars ? 1.57 : 1);
    wood.grow([from, fork, elbow, tip], [width, width * 0.72, width * 0.41, 0.021], 6);
    const split = out(fork, a + kink * 1.9, length * 0.46, h + random() * 0.39);
    const knuckle = out(fork, a + kink * 1.21, length * 0.27, split.y - 0.45);
    wood.grow([fork, knuckle, split], [width * 0.54, width * 0.3, 0.018], 4);
    if (banyan) aerialRoots(fork, elbow, i);
    crown(tip, a, banyan ? 2.06 : red ? 1.65 : 1.46, i % 3);
    crown(split, a + kink * 1.9, banyan ? 1.88 : 1.34, 1 + i % 3);
    if (!red) {
      const twig = out(elbow, a - 1.45, 0.6 + random() * 0.44, h - random() * 0.66);
      wood.grow([elbow, twig], [0.042, 0.008], 4);
      spray(twig, 0.91 + random() * 0.29, neem ? 1.14 : 0.76, i % 2);
    }
  }
  const leader = stem[stem.length - 1];
  crown(leader, bend, banyan ? 2.65 : 1.88, 2);
  crown(out(leader, bend + 2.5, 0.98, leader.y + (neem ? 0.55 : 0.23)), bend + 2.5, 1.41, 3);
  const bark = wood.geometry();
  base.add(bark, assets.baker.resolve(assets.material('#ffffff', 'wood'))!, x, y, z, spread, rise, spread);
  bark.dispose();
  flowers?.dispose();

  if (thread) {
    for (let i = 0; i < 4; i++) {
      const h = 1 + i * 0.065;
      const { centre, radius } = section(h / rise);
      const r = radius * spread * 1.037;
      thread.add(assets.ring, assets.material(i % 2 ? '#c0453a' : '#be754c'),
        x + centre.x * spread, y + h, z + centre.z * spread, r, r, r, 0, Math.PI / 2);
    }
  }

  return (height: number, angle: number) => {
    const { centre, radius } = section(height / rise);
    const r = radius * (1 + fold(angle, centre.y)) * spread + 0.023;
    return point(centre.x * spread + r * Math.cos(angle), height, centre.z * spread + r * Math.sin(angle));
  };
}
