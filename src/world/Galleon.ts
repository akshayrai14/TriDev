import * as THREE from 'three';
import { GeometryBatch, mergeRigidMeshes } from './geometry';
import type { WorldAssets } from './geometry';
import { seededRandom } from './math';
import { pathLength, samplePath } from './pearlMath';
import type { PathPoint, ShipDeck } from './pearlMath';
import type { Bottle } from './relics';
import type { SailRig } from './voyage';

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (from: number, to: number, value: number) => {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const PEARL_ID = 'black-pearl';

// The hull form in the ship's own frame: bow toward +z and the waterline at y = 0.
export const HULL_STERN = -14.6;
export const HULL_BOW = 15.2;
const BEAM = 4.3;

/** Half the beam at the waterline: full amidships, a rounded entry forward and a narrower transom aft. */
export function halfBeam(z: number): number {
  if (z >= HULL_BOW) return 0;
  if (z > 4) return BEAM * Math.sqrt(Math.max(0, 1 - ((z - 4) / (HULL_BOW - 4)) ** 2));
  if (z < -2) return BEAM - 1.4 * Math.pow(Math.min(1, (-2 - z) / (-2 - HULL_STERN)), 1.6);
  return BEAM;
}

/** The underside of the keel, rising into the forefoot and toward the stern. */
export function keelLine(z: number): number {
  return -2.2 + 1.8 * smooth(9, HULL_BOW, z) + 1.0 * smooth(-11, HULL_STERN, z);
}

/** The top of the bulwarks: low in the waist, stepping up to the forecastle, quarterdeck and poop. */
export function sheerLine(z: number): number {
  return 4.3 + 1.1 * smooth(8.6, 10.2, z) + 1.8 * smooth(-4.2, -5.8, z) + 1.6 * smooth(-9.6, -11.2, z);
}

export function deckLevel(z: number): number {
  return z > 9.4 ? 4.3 : z >= -5 ? 3.2 : z >= -10.4 ? 5.0 : 6.6;
}

/** Half-width of the hull at height `y`: a round bilge below the waterline and tumblehome up to the rail. */
export function hullHalfWidth(z: number, y: number): number {
  const beam = halfBeam(z);
  if (y <= 0) {
    const keel = keelLine(z);
    const u = clamp01((y - keel) / -keel);
    return beam * (0.12 + 0.88 * Math.pow(Math.sin(u * Math.PI / 2), 0.6));
  }
  const v = clamp01(y / sheerLine(z));
  return beam * (1 - 0.14 * v * v);
}

const LADDER_Z = 3.6;
function ladderLine(): PathPoint[] {
  const points: PathPoint[] = [{ x: hullHalfWidth(LADDER_Z, 0) + 0.16, y: -1.25, z: LADDER_Z }];
  const top = sheerLine(LADDER_Z);
  for (let i = 0; i <= 10; i++) {
    const y = top * i / 10;
    points.push({ x: hullHalfWidth(LADDER_Z, y) + 0.08, y, z: LADDER_Z });
  }
  return points;
}

/** Up the starboard ladder amidships, across the waist and up the quarterdeck stairs to the wheel. */
export const PEARL_DECK: ShipDeck = {
  ladder: ladderLine(),
  walk: [
    { x: 3.05, y: 3.2, z: LADDER_Z }, { x: 1.4, y: 3.2, z: -2.8 }, { x: 1.4, y: 5.0, z: -5.0 },
    { x: 1.25, y: 5.0, z: -7.25 }, { x: 0, y: 5.0, z: -7.4 },
  ],
  facing: 0,
  dive: { x: hullHalfWidth(-7.4, 5.0) - 0.4, y: 5.0, z: -7.4 },
  rail: sheerLine(-7.4) - 5.0,
  eye: 2.6,
  chase: 21,
};

interface SailSpec {
  kind: 'square' | 'fore';
  /** Square: top-left, top-right, bottom-left, bottom-right. Fore-and-aft: head, tack, clew. */
  corners: THREE.Vector3[];
  belly: number;
  tile: number;
}

function square(mastZ: number, top: number, bottom: number, topWidth: number, bottomWidth: number, belly: number, tile: number): SailSpec {
  const z = mastZ + 0.45;
  return {
    kind: 'square', belly, tile,
    corners: [v3(-topWidth / 2, top, z), v3(topWidth / 2, top, z), v3(-bottomWidth / 2, bottom, z), v3(bottomWidth / 2, bottom, z)],
  };
}

const SAILS: readonly SailSpec[] = [
  square(8.4, 14.8, 8.4, 15.0, 16.4, 1.3, 0),
  square(8.4, 22.1, 15.3, 11.2, 14.6, 1.1, 1),
  square(8.4, 26.1, 22.6, 7.2, 10.6, 0.7, 0),
  square(-0.6, 16.8, 9.4, 17.0, 18.4, 1.5, 1),
  square(-0.6, 24.6, 17.4, 12.2, 16.0, 1.2, 0),
  square(-0.6, 29.1, 25.1, 8.2, 11.6, 0.8, 1),
  { kind: 'fore', belly: 0.75, tile: 0, corners: [v3(0, 23.7, 8.9), v3(0, 10.9, 26.6), v3(0.2, 11.2, 14.2)] },
  { kind: 'fore', belly: 0.6, tile: 1, corners: [v3(0, 16.4, 8.9), v3(0, 8.0, 20.2), v3(0.2, 7.4, 12.4)] },
  { kind: 'fore', belly: -0.85, tile: 0, corners: [v3(-0.35, 21.0, -14.0), v3(-0.35, 10.6, -5.0), v3(-0.35, 7.9, -13.8)] },
];
const SAIL_COLUMNS = 9;
const SAIL_ROWS = 7;
const CLOTH_STEP = 1 / 15;
const YARDS = [
  { z: 8.4, spars: [[17.2, 15, 16.2, 0.2], [24.3, 22.3, 12.2, 0.15], [28.4, 26.3, 8.2, 0.1]] },
  { z: -0.6, spars: [[19.3, 17, 18.2, 0.22], [26.7, 24.8, 13.2, 0.16], [31.4, 29.3, 9, 0.11]] },
] as const;
const CHANNELS = [
  { z: 8.4, head: 16.7, foot: 4, spread: [-1.3, -0.45, 0.45, 1.3] },
  { z: -0.6, head: 18.7, foot: 4, spread: [-1.4, -0.5, 0.5, 1.4] },
  { z: -9, head: 15.5, foot: 5.7, spread: [-1, 0, 1] },
] as const;

/** A grid of rows across the hull, station by station, wound so its normals face outboard on either side. */
function gridGeometry(rows: THREE.Vector3[][], starboard: boolean): THREE.BufferGeometry {
  const columns = rows[0].length;
  const positions = new Float32Array(rows.length * columns * 3);
  let k = 0;
  for (const row of rows) {
    for (const point of row) {
      positions[k++] = point.x;
      positions[k++] = point.y;
      positions[k++] = point.z;
    }
  }
  const index: number[] = [];
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < columns - 1; j++) {
      const a = i * columns + j;
      const b = a + columns;
      const c = a + 1;
      const d = b + 1;
      if (starboard) index.push(a, c, b, b, c, d);
      else index.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(rows.length * columns * 2), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const STATIONS = (() => {
  const stations: number[] = [];
  for (let z = HULL_STERN; z < 12; z += 1.2) stations.push(z);
  stations.push(12.8, 13.6, 14.3, 14.8, HULL_BOW);
  return stations;
})();
// Resolve the curves at the deck steps and stem only on the full-size ship.
const SHIP_STATIONS = [...STATIONS, -11.2, -10.7, -10.4, -10.1, -9.6, -5.8, -5.4, -4.6, -4.2,
  8.6, 9, 9.8, 10.2, 14.55, 15.06, 15.17].sort((a, b) => a - b);
const BOOT_TOP = 0.25;
const BOTTOM_ROWS = [0, 0.22, 0.45, 0.66, 0.84, 1];
const SIDE_ROWS = [0, 0.12, 0.26, 0.42, 0.58, 0.74, 0.88, 1];

function sectionPoint(side: number, z: number, y: number): THREE.Vector3 {
  return v3(side * hullHalfWidth(z, y), y, z);
}

/** Sweep a moulding's exposed faces along the exact same sections as the planking. */
function hullMoulding(side: number, line: (z: number) => number, profile: [number, number][]): THREE.BufferGeometry {
  return gridGeometry(SHIP_STATIONS.map(z => profile.map(([out, up]) => {
    const y = line(z) + up;
    return v3(side * Math.max(0, hullHalfWidth(z, y) + out), y, z);
  })), side > 0);
}

/** The lofted shell: tarred bottom, dark topsides and a flat transom. */
function hullShell(stations = STATIONS): { bottom: THREE.BufferGeometry[]; top: THREE.BufferGeometry[]; transom: THREE.BufferGeometry } {
  const bottom: THREE.BufferGeometry[] = [];
  const top: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    bottom.push(gridGeometry(stations.map(z => {
      const keel = keelLine(z);
      return [v3(0, keel - 0.1, z), ...BOTTOM_ROWS.map(r => sectionPoint(side, z, keel + (BOOT_TOP - keel) * r))];
    }), side > 0));
    top.push(gridGeometry(stations.map(z => {
      const sheer = sheerLine(z);
      return SIDE_ROWS.map(r => sectionPoint(side, z, BOOT_TOP + (sheer - BOOT_TOP) * r));
    }), side > 0));
  }
  // The transom closes the square stern: a fan from its middle round the section.
  const z = HULL_STERN;
  const keel = keelLine(z);
  const sheer = sheerLine(z);
  const outline: THREE.Vector3[] = [];
  const heights = [
    ...BOTTOM_ROWS.map(r => keel + (BOOT_TOP - keel) * r),
    ...SIDE_ROWS.slice(1).map(r => BOOT_TOP + (sheer - BOOT_TOP) * r),
  ];
  outline.push(v3(0, keel - 0.1, z));
  for (const y of heights) outline.push(sectionPoint(1, z, y));
  for (let i = heights.length - 1; i >= 0; i--) outline.push(sectionPoint(-1, z, heights[i]));
  const center = v3(0, (keel + sheer) / 2, z);
  const positions: number[] = [center.x, center.y, center.z];
  for (const point of outline) positions.push(point.x, point.y, point.z);
  const index: number[] = [];
  for (let i = 1; i < outline.length; i++) index.push(0, i + 1, i);
  index.push(0, 1, outline.length);
  const transom = new THREE.BufferGeometry();
  transom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  transom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
  transom.setIndex(index);
  transom.computeVertexNormals();
  return { bottom, top, transom };
}

/** A flat deck following the inside of the hull between two stations. */
function deckStrip(from: number, to: number, y: number): THREE.BufferGeometry {
  const count = Math.max(2, Math.ceil((to - from) / 0.6) + 1);
  const positions: number[] = [];
  for (let i = 0; i < count; i++) {
    const z = from + (to - from) * i / (count - 1);
    const w = Math.max(0.05, hullHalfWidth(z, y) - 0.1);
    positions.push(-w, y, z, w, y, z);
  }
  const index: number[] = [];
  for (let i = 0; i < count - 1; i++) {
    const l = i * 2;
    index.push(l, l + 2, l + 1, l + 1, l + 2, l + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 4), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Paint the folds and reef bands into the black canvas. */
function sailTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The sails could not be painted.');
  const random = seededRandom(1731);
  for (let tile = 0; tile < 2; tile++) {
    const x0 = tile * 256;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = tile ? '#212326' : '#27292c';
    ctx.fillRect(x0, 0, 256, 256);
    for (let p = 0; p < 10; p++) {
      const x = x0 + p * 25.6;
      const fold = ctx.createLinearGradient(x, 0, x + 25.6, 0);
      fold.addColorStop(0, 'rgba(5, 12, 19, 0.55)');
      fold.addColorStop(0.21, 'rgba(5, 12, 19, 0.13)');
      fold.addColorStop(0.77, `rgba(190, 198, 202, ${p % 2 ? 0.19 : 0.12})`);
      fold.addColorStop(1, 'rgba(4, 13, 20, 0.35)');
      ctx.fillStyle = fold;
      ctx.fillRect(x, 0, 25.6, 256);
    }
    for (const y of [58, 155]) {
      ctx.fillStyle = 'rgba(9, 15, 19, 0.4)';
      ctx.fillRect(x0, y, 256, 5);
      ctx.fillStyle = 'rgba(182, 160, 119, 0.36)';
      ctx.fillRect(x0, y, 256, 1.8);
    }
    for (let p = 0; p < 4; p++) {
      const w = 22 + random() * 34;
      const h = 18 + random() * 30;
      const x = x0 + 18 + random() * (220 - w);
      const y = 24 + random() * (190 - h);
      ctx.fillStyle = `rgba(${58 + random() * 26}, ${52 + random() * 20}, ${46 + random() * 14}, 0.5)`;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.setLineDash([2, 2]);
      ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
      ctx.setLineDash([]);
    }
    ctx.fillStyle = '#826843';
    ctx.fillRect(x0, 0, 256, 5);
    for (const side of [-1, 1]) {
      const x = x0 + 128 + side * 123;
      ctx.fillRect(x, 0, -side * 3.6, 256);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x - side * 26, 0);
      ctx.lineTo(x, 28);
      ctx.fill();
    }
    const grime = ctx.createLinearGradient(0, 120, 0, 256);
    grime.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grime.addColorStop(1, 'rgba(9, 14, 17, 0.42)');
    ctx.fillStyle = grime;
    ctx.fillRect(x0, 0, 256, 256);
    // Tatters: holes, long rips and a ragged foot, all cut right through.
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    for (let h = 0; h < 5; h++) {
      const cx = x0 + 34 + random() * 188;
      const cy = 40 + random() * 150;
      const radius = 4 + random() * 10;
      ctx.beginPath();
      for (let k = 0; k < 11; k++) {
        const angle = k / 11 * Math.PI * 2;
        const r = radius * (0.55 + random() * 0.75);
        const x = cx + Math.cos(angle) * r * 0.82;
        const y = cy + Math.sin(angle) * r * 1.4;
        if (k) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }
    for (let r = 0; r < 2; r++) {
      const x = x0 + 50 + random() * 150;
      const y = 60 + random() * 90;
      const length = 36 + random() * 44;
      const lean = (random() - 0.5) * 30;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + lean + 4, y + length);
      ctx.lineTo(x + lean - 2, y + length + 3);
      ctx.lineTo(x - 3, y + 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(x0, 256);
    for (let x = 0; x <= 256; x += 8) {
      const arch = Math.sin(x * Math.PI / 256);
      const tear = x % 64 === (tile ? 40 : 16) ? 34 : 11;
      ctx.lineTo(x0 + x, 254 - arch * (14 + random() * tear));
    }
    ctx.lineTo(x0 + 256, 256);
    ctx.closePath();
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** The pirate's flag: the common skull and crossed bones in white on black. */
function flagTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The flag could not be painted.');
  ctx.fillStyle = '#101010';
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = '#e8e2d2';
  ctx.strokeStyle = '#e8e2d2';
  ctx.lineCap = 'round';
  ctx.lineWidth = 11;
  for (const [ax, ay, bx, by] of [[74, 98, 182, 146], [182, 98, 74, 146]]) {
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    for (const [x, y] of [[ax, ay], [bx, by]]) {
      for (const offset of [-5, 5]) {
        ctx.beginPath();
        ctx.arc(x + offset * 0.6, y + offset, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.beginPath();
  ctx.arc(128, 62, 31, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(110, 78, 36, 24);
  ctx.fillStyle = '#101010';
  for (const x of [115, 141]) {
    ctx.beginPath();
    ctx.ellipse(x, 60, 9, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(128, 70);
  ctx.lineTo(123, 80);
  ctx.lineTo(133, 80);
  ctx.closePath();
  ctx.fill();
  for (let x = 116; x <= 140; x += 6) ctx.fillRect(x, 88, 2, 14);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function turned(profile: [number, number][], sides: number): THREE.LatheGeometry {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides);
}

/** A bevelled rim, turned handles and brass collars, all inside the original hand and deck clearances. */
function buildHelm(helm: GeometryBatch, oak: THREE.Material, brass: THREE.Material): void {
  const rim = turned([
    [0.547, -0.035], [0.563, -0.052], [0.637, -0.052], [0.653, -0.035], [0.653, 0.035],
    [0.637, 0.052], [0.563, 0.052], [0.547, 0.035], [0.547, -0.035],
  ], 48);
  const inlay = turned([[0.616, 0.049], [0.61, 0.058], [0.59, 0.058], [0.584, 0.049]], 40);
  const spoke = turned([
    [0.044, 0.1], [0.046, 0.17], [0.026, 0.24], [0.026, 0.46], [0.038, 0.54],
    [0.035, 0.65], [0.024, 0.71], [0.035, 0.79], [0.028, 0.825], [0.013, 0.84], [0, 0.84],
  ], 8);
  const collar = turned([[0.032, 0.648], [0.043, 0.655], [0.04, 0.68], [0.026, 0.688]], 8);
  const bolt = new THREE.CylinderGeometry(0.052, 0.052, 0.25, 6);
  // Follow the grain round the rim and along each handle, not across plank seams.
  const rimUV = rim.attributes.uv, spokeUV = spoke.attributes.uv;
  for (let i = 0; i < rimUV.count; i++) rimUV.setXY(i, 0.04 + rimUV.getY(i) * 0.16, rimUV.getX(i));
  for (let i = 0; i < spokeUV.count; i++) spokeUV.setX(i, 0.31 + spokeUV.getX(i) * 0.14);
  helm.add(rim, oak, 0, 0, 0, 1, 1, 1, 0, Math.PI / 2);
  for (let k = 0; k < 8; k++) {
    const angle = k * Math.PI / 4;
    helm.add(spoke, oak, 0, 0, 0, 1, 1, 1, 0, 0, angle);
    helm.add(collar, brass, 0, 0, 0, 1, 1, 1, 0, 0, angle);
  }
  helm.add(helm.assets.cylinder, oak, 0, 0, 0, 0.134, 0.19, 0.134, 0, Math.PI / 2);
  for (const side of [-1, 1]) {
    helm.add(inlay, brass, 0, 0, 0, 1, 1, 1, 0, side * Math.PI / 2);
    helm.add(helm.assets.cylinder, brass, 0, 0, side * 0.093, 0.145, 0.03, 0.145, 0, Math.PI / 2);
    helm.add(helm.assets.cylinder, oak, 0, 0, side * 0.106, 0.088, 0.02, 0.088, 0, Math.PI / 2);
  }
  helm.add(bolt, brass, 0, 0, 0, 1, 1, 1, 0, Math.PI / 2);
  for (const geometry of [rim, inlay, spoke, collar, bolt]) geometry.dispose();
}

/**
 * The captain's black-sailed galleon: an original three-masted design built from
 * scratch, only when summoned, and disposed of when she is sent back down.
 * Everything rigid is merged into a handful of draw calls; the sails and flag
 * are single meshes shaped on the CPU fifteen times a second.
 */
export class Galleon {
  readonly group = new THREE.Group();
  readonly deck = PEARL_DECK;
  private readonly wheel = new THREE.Group();
  private readonly yards: THREE.Group[] = [];
  private readonly breaches: THREE.Group[] = [];
  private readonly sails: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly flag: ReturnType<Galleon['createFlag']>;
  private readonly sailRest: Float32Array;
  private readonly sailAxis: Uint8Array;
  private readonly sailBelly: Float32Array;
  private readonly sailFlutter: Float32Array;
  private readonly sailPhase: Float32Array;
  private readonly topsides: THREE.MeshStandardMaterial;
  private readonly dryRoughness: number;
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private clothTimer = 0;
  private turn = 0;
  private fill = 0.25;
  private wet = 1;

  constructor(private readonly assets: WorldAssets, navik = false) {
    this.group.name = 'The Black Pearl - a black-sailed galleon';
    const wood = (color: string) => assets.material(color, 'wood');
    const plain = (color: string) => assets.material(color);
    const timber = (color: string, relief: number) => {
      const material = this.own(wood(color));
      material.userData.tiled = false;
      material.normalScale.setScalar(relief);
      material.bumpScale *= relief;
      return material;
    };
    // Offset the amber oak map with a cool black stain, keeping the grain and seams.
    this.topsides = timber('#243345', 0.32);
    this.topsides.side = THREE.DoubleSide;
    this.dryRoughness = this.topsides.roughness;
    const bottomPaint = this.own(wood('#111922'));
    this.blackFinish(this.topsides);
    this.blackFinish(bottomPaint);
    const pine = timber('#6f8293', 0.22);
    const oak = timber('#946443', 0.16);
    oak.roughness = 0.49;
    const trim = plain('#916c3f');
    const spar = wood('#283849');
    const bulk = wood('#222e3c');
    const teak = plain('#151719');
    const enamel = plain('#090b0d');
    const lid = plain('#1c1d20');
    const rung = navik ? assets.material('#cfa46c', 'wood', true) : wood('#57432d');
    const iron = plain('#394047');
    const dark = plain('#11181e');
    const rope = plain('#997245');
    const ladderRope = navik ? assets.material('#dbbf95', 'plain', true) : rope;
    const bronze = this.own(plain('#e5ad5b'));
    bronze.metalness = 0.51;
    bronze.roughness = 0.35;
    const glow = assets.material('#ffb561', 'plain', true);
    const batch = new GeometryBatch(assets);
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
      batch.add(geometry, material, 0, 0, 0);
      geometry.dispose();
    };

    const shell = hullShell(SHIP_STATIONS);
    shell.bottom.forEach(part => add(part, bottomPaint));
    // Run the planks fore to aft with a gentle upsweep at the bow and stern.
    for (const part of [...shell.top, shell.transom]) {
      const { position, uv } = part.attributes;
      for (let i = 0; i < position.count; i++) {
        const z = position.getZ(i);
        const along = part === shell.transom ? position.getX(i) : z;
        uv.setXY(i, (position.getY(i) - 0.36 * (z / 15) ** 2) / 1.32, along / 4.6);
      }
      add(part, this.topsides);
    }
    batch.box(bottomPaint, 0, -0.1, HULL_STERN - 0.2, 0.26, 2.3, 0.9);
    // An open beak with paired cheeks and a scroll beneath the bowsprit.
    batch.box(teak, 0, 2.97, HULL_BOW + 0.02, 0.27, 5.04, 0.26);
    batch.beam(bulk, v3(0, 2.9, HULL_BOW), v3(0, 5.04, HULL_BOW + 1.4), 0.38, 0.3);
    for (const side of [-1, 1]) {
      batch.beam(trim, sectionPoint(side, 14.55, 4.99), v3(side * 0.14, 5.02, HULL_BOW + 1.4), 0.16, 0.15);
      batch.beam(teak, sectionPoint(side, 14.55, 4.1), v3(side * 0.12, 4.45, HULL_BOW + 0.96), 0.14, 0.14);
    }
    const scroll = new THREE.TorusGeometry(0.29, 0.075, 6, 18);
    batch.add(scroll, bronze, 0, 5.25, HULL_BOW + 1.35, 1, 1, 1, Math.PI / 2);
    scroll.dispose();

    // Decks and the bulkheads where they step up.
    for (const [from, to] of [[9.4, 14.7], [-5, 9.4], [-10.4, -5], [HULL_STERN + 0.05, -10.4]]) {
      const strip = deckStrip(from, to, deckLevel((from + to) / 2));
      const { position, uv } = strip.attributes;
      for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / 1.48, position.getZ(i) / 5.2);
      add(strip, pine);
    }
    const bulkhead = (z: number, low: number, high: number) => {
      const w = hullHalfWidth(z, (low + high) / 2) - 0.12;
      batch.box(bulk, 0, (low + high) / 2, z, w * 2, high - low, 0.16);
    };
    bulkhead(9.4, 3.2, 4.3);
    bulkhead(-5, 3.2, 5.0);
    bulkhead(-10.4, 5.0, 6.6);
    for (const side of [-1, 1]) batch.box(dark, side * 1.3, 3.7, 9.31, 0.8, 0.95, 0.04);
    for (const [y, z, h] of [[3.95, -4.91, 1.45], [5.65, -10.31, 1.3]]) {
      batch.box(dark, 0, y, z, 1, h, 0.04);
      batch.box(enamel, 0, y, z + 0.025, 0.87, h - 0.1, 0.05);
      for (const side of [-1, 1]) batch.box(teak, side * 0.53, y, z + 0.05, 0.1, h, 0.12);
      batch.box(trim, 0, y + h / 2, z + 0.05, 1.24, 0.11, 0.16);
      batch.box(bronze, 0.32, y, z + 0.09, 0.08, 0.13, 0.09);
    }
    const arch = new THREE.Shape();
    arch.moveTo(-0.5, -0.5);
    arch.lineTo(0.5, -0.5);
    arch.lineTo(0.5, 0.16);
    arch.quadraticCurveTo(0.5, 0.5, 0, 0.5);
    arch.quadraticCurveTo(-0.5, 0.5, -0.5, 0.16);
    arch.closePath();
    const frame = new THREE.ExtrudeGeometry(arch, { depth: 1, bevelEnabled: false, curveSegments: 4 });
    const glass = new THREE.ShapeGeometry(arch, 4);
    const cabinLight = (x: number, y: number, z: number, yaw: number, w: number, h: number) => {
      const nx = Math.sin(yaw), nz = Math.cos(yaw);
      batch.add(frame, bronze, x - nx * 0.06, y, z - nz * 0.06, w, h, 0.18, yaw);
      batch.add(glass, glow, x + nx * 0.13, y, z + nz * 0.13, w - 0.15, h - 0.16, 1, yaw);
      batch.box(iron, x + nx * 0.14, y, z + nz * 0.14, 0.06, h - 0.1, 0.05, yaw);
      batch.box(iron, x + nx * 0.16, y + h * 0.06, z + nz * 0.16, w - 0.1, 0.06, 0.045, yaw);
      batch.box(teak, x + nx * 0.08, y - h / 2, z + nz * 0.08, w + 0.11, 0.085, 0.22, yaw);
    };
    for (const side of [-1, 1]) {
      cabinLight(side * 2.6, 4.2, -4.92, 0, 0.74, 0.69);
      cabinLight(side * 1.7, 5.85, -10.32, 0, 0.78, 0.8);
    }
    const balustrade = (z: number, y: number, height: number, gap: readonly [number, number] | null) => {
      const w = hullHalfWidth(z, y + height) - 0.15;
      const spans: [number, number][] = gap ? [[-w, -gap[1]], [-gap[0], gap[0]], [gap[1], w]] : [[-w, w]];
      for (const [from, to] of spans) {
        if (to - from < 0.2) continue;
        batch.box(trim, (from + to) / 2, y + height, z, to - from, 0.12, 0.17);
        batch.box(teak, (from + to) / 2, y + 0.06, z, to - from, 0.12, 0.14);
        const bays = Math.max(1, Math.round((to - from - 0.15) / 0.4));
        for (let i = 0; i <= bays; i++) {
          const x = from + 0.075 + (to - from - 0.15) * i / bays;
          const end = i === 0 || i === bays;
          batch.box(end ? enamel : teak, x, y + height / 2, z, end ? 0.13 : 0.075, height, 0.11);
        }
      }
    };
    balustrade(9.45, 4.3, 0.95, null);
    balustrade(-5.05, 5.0, 1.0, [0.9, 1.95]);
    balustrade(-10.45, 6.6, 0.9, null);
    // Stairs up to the quarterdeck on both sides of the cabin door.
    for (const side of [-1, 1]) {
      for (let k = 1; k <= 5; k++) batch.box(spar, side * 1.4, 3.2 + k * 0.3 - 0.045, -2.8 - (k - 0.5) * 0.44, 0.86, 0.09, 0.36);
      for (const edge of [-1, 1]) {
        const x = side * 1.4 + edge * 0.45;
        batch.beam(teak, v3(x, 3.2, -2.75), v3(x, 5, -5), 0.14, 0.11);
      }
      const x = side * 1.87;
      batch.beam(trim, v3(x, 4.1, -2.75), v3(x, 5.95, -5), 0.1, 0.1);
      for (const [z, y] of [[-2.79, 3.2], [-3.88, 4.1], [-4.98, 5]]) batch.box(teak, x, y + 0.46, z, 0.09, 0.92, 0.09);
    }

    // One continuous cap over the bulwarks. The paired wales sweep up clear of the gunports.
    const rise = (z: number) => 0.6 * smooth(8, HULL_BOW, z) + 0.32 * smooth(-8, HULL_STERN, z);
    for (const side of [-1, 1]) {
      add(hullMoulding(side, sheerLine, [[-0.015, -0.36], [0.065, -0.32], [0.065, -0.04]]), enamel);
      add(hullMoulding(side, sheerLine, [
        [-0.015, -0.06], [0.078, -0.06], [0.11, -0.026], [0.11, 0.075], [0.069, 0.115],
        [-0.104, 0.115], [-0.14, 0.075], [-0.14, -0.04], [-0.01, -0.04],
      ]), trim);
      for (const y of [1.37, 2.78]) {
        const line = (z: number) => y + rise(z);
        add(hullMoulding(side, line, [[-0.01, -0.13], [0.11, -0.1], [0.11, 0.045]]), teak);
        add(hullMoulding(side, line, [[0.11, 0.045], [0.125, 0.12], [-0.01, 0.15]]), bronze);
      }
      for (const z of [-13.7, -12, -9.3, -8.2, -6.3, -3.6, -1.7, 0.1, 2, 4.8, 6.6, 8.2, 10.8, 12.3, 13.6]) {
        const foot = deckLevel(z), top = sheerLine(z);
        batch.beam(teak, v3(side * (hullHalfWidth(z, foot) - 0.14), foot, z),
          v3(side * (hullHalfWidth(z, top) - 0.06), top, z), 0.16, 0.14);
      }
    }
    for (const base of [1.37, 2.78]) {
      const y = base + rise(HULL_STERN);
      const width = 2 * hullHalfWidth(HULL_STERN, y) + 0.22;
      batch.box(teak, 0, y - 0.04, HULL_STERN - 0.05, width, 0.18, 0.14);
      batch.box(bronze, 0, y + 0.09, HULL_STERN - 0.07, width + 0.03, 0.1, 0.15);
    }

    // Gunports down both sides, lids raised and the guns run out; the ladder has the gap amidships.
    const gun = turned([[0.157, -0.03], [0.11, 0.55], [0.135, 0.62], [0.135, 0.72], [0.078, 0.72], [0.078, 0.59]], 10);
    const band = turned([[0.114, 0.55], [0.145, 0.59], [0.145, 0.65], [0.133, 0.67]], 10);
    const bore = new THREE.CircleGeometry(0.086, 10);
    for (const side of [-1, 1]) {
      for (let k = 0; k < 8; k++) {
        const z = -7.8 + k * 2.3;
        if (Math.abs(z - LADDER_Z) < 1.2) continue;
        const w = hullHalfWidth(z, 2.0);
        const slope = (hullHalfWidth(z + 0.2, 2.0) - hullHalfWidth(z - 0.2, 2.0)) / 0.4;
        const ry = side * Math.atan(slope);
        const nx = side * Math.cos(ry), nz = -side * Math.sin(ry);
        const x = side * w;
        batch.box(teak, x + nx * 0.03, 2, z + nz * 0.03, 0.14, 0.88, 0.99, ry);
        batch.box(dark, x + nx * 0.1, 2, z + nz * 0.1, 0.05, 0.68, 0.79, ry);
        for (const [d, thickness, length, width, material] of [[0.34, 0.085, 0.72, 0.95, lid], [0.68, 0.11, 0.1, 0.98, trim]] as const) {
          const out = 0.12 + d * Math.cos(0.55);
          batch.box(material, x + nx * out, 2.35 + d * Math.sin(0.55), z + nz * out,
            thickness, length, width, ry, -side * (Math.PI / 2 - 0.55));
        }
        batch.add(gun, iron, x, 2, z, 1, 1, 1, ry, 0, -side * (Math.PI / 2 - 0.042));
        batch.add(band, bronze, x, 2, z, 1, 1, 1, ry, 0, -side * (Math.PI / 2 - 0.042));
        batch.add(bore, dark, x + nx * 0.61, 2.026, z + nz * 0.61, 1, 1, 1, ry + side * Math.PI / 2);
      }
    }
    gun.dispose();
    band.dispose();
    bore.dispose();

    // Masts, tops, yards, bowsprit and the channels the shrouds are set up to.
    const hoop = new THREE.CylinderGeometry(1, 1, 1, 8);
    const mast = (z: number, from: number, to: number, bottom: number, top: number) => {
      const geometry = new THREE.CylinderGeometry(top, bottom, to - from, bottom > 0.3 ? 16 : 10);
      const uv = geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * (to - from) / 4.6);
      batch.add(geometry, spar, 0, (from + to) / 2, z);
      batch.add(hoop, iron, 0, to - 0.22, z, top + 0.04, 0.29, top + 0.04);
      batch.add(hoop, trim, 0, to - 0.04, z, top + 0.055, 0.12, top + 0.055);
      geometry.dispose();
    };
    mast(8.4, 2.0, 17.4, 0.4, 0.33);
    mast(8.4, 16.2, 24.4, 0.26, 0.2);
    mast(8.4, 23.6, 28.6, 0.16, 0.08);
    mast(-0.6, 2.0, 19.4, 0.44, 0.36);
    mast(-0.6, 18.4, 26.8, 0.28, 0.21);
    mast(-0.6, 26.0, 31.6, 0.17, 0.08);
    mast(-9, 4.0, 16.2, 0.32, 0.26);
    mast(-9, 15.4, 22.2, 0.2, 0.09);
    for (const [z, r] of [[8.4, 0.4], [-0.6, 0.44]]) {
      batch.cylinder(iron, 0, 3.34, z, r + 0.1, 0.28);
      batch.cylinder(bronze, 0, 3.51, z, r + 0.06, 0.11);
    }
    for (const [y, z, w, d] of [[16.95, 8.2, 2.6, 2.1], [18.95, -0.8, 2.9, 2.3], [15.75, -9.2, 2, 1.6]]) {
      batch.box(bulk, 0, y, z, w, 0.14, d);
      batch.box(trim, 0, y - 0.1, z, w + 0.08, 0.08, d + 0.08);
    }
    for (const [z, y, width] of [[8.4, 24.05, 1.9], [-0.6, 26.45, 2.1]] as const) {
      batch.box(teak, 0, y, z, width, 0.11, 0.22);
      batch.box(teak, 0, y, z, 0.22, 0.1, 1.1);
    }
    const yard = new THREE.CylinderGeometry(0.72, 1, 1, 8);
    for (const { z, spars } of YARDS) {
      const yards = navik ? new GeometryBatch(assets) : batch;
      const offset = (navik ? 0 : z) + 0.45;
      for (const [head, y, length, radius] of spars) {
        for (const side of [-1, 1]) {
          const end = side * length * 0.48;
          const r = radius * 0.78 + 0.025;
          yards.add(yard, spar, side * length / 4, y, offset, radius, length / 2, radius, 0, 0, -side * Math.PI / 2);
          yards.add(hoop, trim, end, y, offset, r, 0.23, r, 0, 0, Math.PI / 2);
          yards.box(rope, side * length * 0.41, y - 0.09, offset, 0.15, radius + 0.34, radius * 1.8);
          if (navik) yards.beam(rope, v3(0, head, 0), v3(end, y, offset), 0.05, 0.05);
        }
      }
      if (navik) {
        const pivot = new THREE.Group();
        pivot.name = 'Braced yards';
        pivot.position.z = z;
        yards.finish(pivot);
        this.yards.push(pivot);
        this.group.add(pivot);
      }
    }
    yard.dispose();
    hoop.dispose();
    batch.line(spar, v3(-0.35, 10.2, -4.4), v3(-0.35, 21.4, -14.4), 0.13);
    batch.line(spar, v3(0, 4.9, 12.4), v3(0, 9.8, 24.2), 0.3);
    batch.line(spar, v3(0, 9.3, 22.6), v3(0, 11.5, 28.4), 0.17);
    for (const side of [-1, 1]) {
      for (const { z, foot, spread } of CHANNELS) {
        const out = hullHalfWidth(z, foot) + 0.6;
        batch.box(bulk, side * (out - 0.32), foot - 0.07, z, 0.73, 0.14, 3);
        batch.box(trim, side * (out + 0.04), foot - 0.08, z, 0.09, 0.15, 3.05);
        for (const dz of spread) {
          batch.beam(iron, sectionPoint(side, z + dz, foot - 0.81), v3(side * out, foot, z + dz), 0.1, 0.105);
          batch.box(teak, side * out, foot + 0.07, z + dz, 0.15, 0.2, 0.18);
        }
      }
    }

    // Hatches, the capstan, the ship's bell, and the wheel's pedestal.
    for (const [z, w, d] of [[3.3, 2.3, 1.9], [6.2, 1.8, 1.4]]) {
      batch.box(teak, 0, 3.27, z, w, 0.14, d);
      batch.box(dark, 0, 3.345, z, w - 0.35, 0.025, d - 0.35);
      for (let k = -3; k <= 3; k++) batch.box(trim, k * (w - 0.35) / 8, 3.37, z, 0.07, 0.05, d - 0.27);
      for (const side of [-1, 1]) batch.box(iron, 0, 3.39, z + side * d / 6, w - 0.25, 0.05, 0.085);
    }
    batch.cylinder(pine, 0, 3.65, 1.8, 0.42, 0.9);
    batch.cylinder(iron, 0, 3.31, 1.8, 0.5, 0.2);
    batch.cylinder(bronze, 0, 4.15, 1.8, 0.52, 0.12);
    for (let k = 0; k < 4; k++) batch.box(spar, 0, 3.95, 1.8, 2.4, 0.07, 0.07, k * Math.PI / 4);
    for (const side of [-1, 1]) batch.box(spar, side * 0.36, 4.8, 9.75, 0.1, 1.0, 0.1);
    batch.box(spar, 0, 5.3, 9.75, 0.9, 0.1, 0.12);
    const bell = turned([[0, -0.1], [0.13, -0.13], [0.15, -0.12], [0.1, 0.04], [0.07, 0.13], [0, 0.14]], 12);
    batch.add(bell, bronze, 0, 5.1, 9.75);
    bell.dispose();
    batch.box(teak, 0, 5.435, -6.62, 0.32, 0.87, 0.36);
    batch.box(bronze, 0, 5.68, -6.62, 0.34, 0.1, 0.37);
    batch.add(assets.cylinder, iron, 0, 5.87, -6.63, 0.154, 0.44, 0.154, 0, Math.PI / 2);
    batch.add(assets.cylinder, bronze, 0, 5.87, -6.41, 0.09, 0.04, 0.09, 0, Math.PI / 2);

    // The stern gallery wraps round both quarters, so the lights read in profile as well as from astern.
    const stern = HULL_STERN;
    for (let k = -2; k <= 2; k++) cabinLight(k * 1.035, 5.84, stern, Math.PI, 0.865, 1.08);
    for (const side of [-1, 1]) {
      for (const z of [-13.94, -12.84, -11.74]) {
        const slope = (hullHalfWidth(z + 0.2, 5.84) - hullHalfWidth(z - 0.2, 5.84)) / 0.4;
        cabinLight(side * hullHalfWidth(z, 5.84), 5.84, z, side * (Math.PI / 2 + Math.atan(slope)), 0.84, 1.02);
        batch.beam(teak, sectionPoint(side, z, 4.16), v3(side * (hullHalfWidth(z, 5) + 0.23), 5, z), 0.17, 0.18);
      }
      for (const y of [5.04, 6.55]) {
        const corner = (z: number) => v3(side * (hullHalfWidth(z, y) + 0.1), y, z);
        batch.beam(trim, corner(stern - 0.03), corner(-11.1), 0.17, 0.37);
      }
      batch.box(trim, side * 2.76, 5.9, stern - 0.45, 0.11, 0.11, 1);
      batch.beam(enamel, v3(side * 2.76, 5.1, stern - 0.13), v3(side * 2.76, 5.9, stern - 0.13), 0.12, 0.12);
    }
    frame.dispose();
    glass.dispose();
    batch.box(teak, 0, 4.95, stern - 0.44, 5.74, 0.18, 0.98);
    batch.box(trim, 0, 5.06, stern - 0.46, 5.87, 0.11, 1.03);
    batch.box(trim, 0, 5.9, stern - 0.91, 5.65, 0.12, 0.14);
    for (let i = -6; i <= 6; i++) batch.box(teak, i * 0.46, 5.5, stern - 0.91, 0.082, 0.82, 0.09);
    for (const x of [-2.5, -1.25, 0, 1.25, 2.5]) {
      batch.beam(teak, v3(x * 0.95, 3.96, stern), v3(x, 4.95, stern - 0.83), 0.19, 0.21);
    }
    batch.box(enamel, 0, 7.1, stern - 0.045, 5.01, 1.06, 0.15);
    batch.box(trim, 0, 6.55, stern - 0.1, 5.68, 0.18, 0.34);
    batch.box(teak, 0, 7.68, stern - 0.015, 5.17, 0.2, 0.32);
    for (const side of [-1, 1]) {
      batch.beam(trim, v3(side * 2.58, 7.74, stern - 0.06), v3(0, 7.98, stern - 0.06), 0.16, 0.26);
      batch.beam(bronze, v3(side * 2.36, 7.33, stern - 0.15), v3(side * 0.38, 6.96, stern - 0.15), 0.13, 0.09);
    }
    batch.box(bronze, 0, 7.11, stern - 0.16, 0.73, 0.73, 0.13, 0, Math.PI / 4);
    batch.box(enamel, 0, 7.11, stern - 0.23, 0.48, 0.48, 0.09, 0, Math.PI / 4);
    for (const x of [-1.9, 0, 1.9]) {
      const y = x ? 8.3 : 8.8;
      const z = stern + 0.25;
      batch.beam(iron, v3(x, 7.7, stern + 0.06), v3(x, y - 0.22, z), 0.105, 0.105);
      batch.cylinder(bronze, x, y - 0.22, z, 0.215, 0.1);
      batch.cylinder(glow, x, y, z, 0.165, 0.41);
      for (const side of [-1, 1]) batch.box(iron, x + side * 0.15, y, z, 0.05, 0.43, 0.15);
      batch.add(assets.cone, bronze, x, y + 0.31, z, 0.254, 0.24, 0.254);
    }

    // The wales project 12.5 cm from the hull. Stand only the visible ladder
    // out from the climb path so even the inboard edge of the rope clears them.
    const ladder = PEARL_DECK.ladder;
    const length = pathLength(ladder);
    const outboard = navik ? 0.1 : 0;
    const tie = navik ? new THREE.TorusGeometry(0.105, 0.027, 6, 16) : null;
    const strand = Array.from({ length: 7 }, (_, i) => {
      const angle = i * Math.PI / 3;
      return [0.028 * Math.cos(angle), 0.028 * Math.sin(angle)];
    });
    const point = { x: 0, y: 0, z: 0 };
    for (const side of [-1, 1]) {
      for (const dz of [-0.28, 0.28]) {
        // Share each ring at the climb samples rather than capping every rope segment.
        const path = ladder.map(p => v3(side * (p.x + outboard), p.y, p.z + dz));
        add(gridGeometry(path.map(p => strand.map(([rx, rz]) => v3(p.x + rx, p.y, p.z + rz))), false), ladderRope);
        if (tie) {
          const end = path[path.length - 1];
          const railX = side * hullHalfWidth(end.z, end.y);
          batch.add(tie, ladderRope, railX, end.y + 0.04, end.z, 1.38, 1.13, 1);
          batch.line(ladderRope, end, v3(railX + side * 0.09, end.y + 0.095, end.z), 0.028);
          batch.add(assets.pebble, ladderRope, end.x, end.y, end.z, 0.046);
        }
      }
      for (let d = 0.15; d < length - 0.1; d += 0.36) {
        samplePath(ladder, d, point);
        batch.box(rung, side * (point.x + outboard + 0.02), point.y, point.z, 0.05, 0.045, 0.6);
      }
    }
    tie?.dispose();
    batch.finish(this.group, true);

    if (navik) {
      const split = new THREE.Group();
      split.name = 'Splintered planking';
      const damage = new GeometryBatch(assets);
      const oak = plain('#c18b51');
      damage.box(dark, 0, 0, 0, 0.14, 0.92, 2.1);
      for (const side of [-1, 1]) {
        damage.beam(oak, v3(0.05, side * 0.47, -1.36), v3(0.25, side * 0.38, 0.52), 0.12, 0.08);
        damage.beam(oak, v3(0, side * 0.28, 1.49), v3(0.47, side * 0.13, 0.26), 0.15, 0.09);
      }
      damage.finish(split, false);
      split.visible = false;
      this.breaches.push(split, split.clone(), split.clone());
      this.group.add(...this.breaches);
    }

    // The wheel turns with the helm.
    this.wheel.name = 'Ship\'s wheel';
    this.wheel.position.set(0, 5.87, -6.95);
    const helm = new GeometryBatch(assets);
    buildHelm(helm, oak, bronze);
    helm.finish(this.wheel, true);
    this.group.add(this.wheel);

    this.group.add(this.rigging());
    const cloth = this.createSails();
    this.sails = cloth.mesh;
    this.sailRest = cloth.rest;
    this.sailAxis = cloth.axis;
    this.sailBelly = cloth.belly;
    this.sailFlutter = cloth.flutter;
    this.sailPhase = cloth.phase;
    this.group.add(this.sails);
    this.flag = this.createFlag();
    this.group.add(this.flag.mesh);
    this.flag.mesh.geometry.computeBoundingSphere();
    this.flag.mesh.geometry.boundingSphere!.radius += 0.6;
    this.shapeCloth(0);
    this.sails.geometry.computeBoundingSphere();
    this.sails.geometry.boundingSphere!.radius += 2;
  }

  /** Soaked through as she rises, drying in the sun over the next minute. */
  setWet(amount: number): void {
    if (!Number.isFinite(amount)) throw new Error('Wetness must be finite.');
    this.wet = clamp01(amount);
    this.applyWet();
  }

  get wetness(): number {
    return this.wet;
  }

  /** Turns the wheel, fills or slackens the sails and flies the flag; `near` limits cloth work to when it can be seen. */
  update(dt: number, time: number, speed: number, steer: number, near: boolean, drying: boolean, rig?: SailRig): void {
    if (![dt, time, speed, steer].every(Number.isFinite)) throw new Error('Ship updates must be finite.');
    this.turn += (steer - this.turn) * (1 - Math.exp(-3 * dt));
    this.wheel.rotation.z = -this.turn * 2.2;
    const pressure = rig ? rig.power : Math.min(1, 0.32 + Math.abs(speed) / 4.5) * (1 - 0.55 * this.wet);
    this.fill += (pressure - this.fill) * (1 - Math.exp(-(rig ? 5 : 0.8) * dt));
    if (drying && this.wet > 0) {
      this.wet = Math.max(0, this.wet - dt / 50);
      this.applyWet();
    }
    this.clothTimer -= dt;
    if (!near || this.clothTimer > 0) return;
    this.clothTimer = CLOTH_STEP;
    this.shapeCloth(time, rig);
    for (let i = 0; i < this.breaches.length; i++) {
      const split = this.breaches[i];
      const hit = rig?.breaches[i];
      if (!hit) { split.visible = false; continue; }
      if (split.visible) continue;
      const { side, z } = hit;
      const slope = (hullHalfWidth(z + 0.2, 1) - hullHalfWidth(z - 0.2, 1)) / 0.4;
      split.position.set(side * (hullHalfWidth(z, 1) + 0.045), 1, z);
      split.rotation.y = side * Math.atan(slope);
      split.scale.x = side;
      split.visible = true;
    }
  }

  dispose(): void {
    this.assets.disposeBatches(this.group);
    this.geometries.forEach(geometry => geometry.dispose());
    this.materials.forEach(material => material.dispose());
    this.textures.forEach(texture => texture.dispose());
  }

  /** A private copy of a shared surface, so the hull can glisten wet without changing the rest of the river. */
  private own(source: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    const material = source.clone();
    material.onBeforeCompile = source.onBeforeCompile;
    material.customProgramCacheKey = source.customProgramCacheKey;
    material.userData = { tiled: source.userData.tiled === true, textureKind: source.userData.textureKind };
    this.materials.push(material);
    return material;
  }

  // Keep the grain and moving highlights, but absorb the broad orange glare on the black dye at sunset.
  private blackFinish(material: THREE.MeshStandardMaterial): void {
    const surface = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
      surface.call(material, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */`
        vec3 ink = totalDiffuse + 0.32 * totalSpecular + totalEmissiveRadiance;
        outgoingLight = mix(vec3(dot(ink, vec3(0.2126, 0.7152, 0.0722))), ink, 0.28);
        #include <opaque_fragment>
      `);
    };
    material.customProgramCacheKey = () => `${key}-black-dye`;
  }

  private applyWet(): void {
    const wet = this.wet;
    this.topsides.roughness = THREE.MathUtils.lerp(this.dryRoughness, 0.59, wet);
    this.sails.material.roughness = THREE.MathUtils.lerp(0.93, 0.74, wet);
  }

  private rigging(): THREE.LineSegments {
    const points: number[] = [];
    const line = (a: THREE.Vector3, b: THREE.Vector3) => points.push(a.x, a.y, a.z, b.x, b.y, b.z);
    const shrouds = (z: number, head: number, foot: number, out: number, spread: readonly number[], spacing = 0.42) => {
      for (const side of [-1, 1]) {
        const top = v3(side * 0.25, head, z);
        const feet = spread.map(dz => v3(side * out, foot, z + dz));
        for (const f of feet) line(f, top);
        for (let y = foot + 0.5; y < head - 0.8; y += spacing) {
          const t = (y - foot) / (head - foot);
          line(feet[0].clone().lerp(top, t), feet[feet.length - 1].clone().lerp(top, t));
        }
      }
    };
    for (const { z, head, foot, spread } of CHANNELS) shrouds(z, head, foot, hullHalfWidth(z, foot) + 0.6, spread);
    shrouds(8.4, 24.0, 17.0, 1.25, [-0.5, 0.5]);
    shrouds(-0.6, 26.4, 19.0, 1.4, [-0.55, 0.55]);
    // Stays fore and aft, backstays, and lifts to each yardarm.
    line(v3(0, 16.8, 8.4), v3(0, 8.1, 20.8));
    line(v3(0, 24.0, 8.4), v3(0, 10.9, 26.8));
    line(v3(0, 28.4, 8.4), v3(0, 11.4, 28.3));
    line(v3(0, 18.8, -0.6), v3(0, 4.0, 8.0));
    line(v3(0, 26.4, -0.6), v3(0, 16.9, 8.4));
    line(v3(0, 31.3, -0.6), v3(0, 24.2, 8.4));
    line(v3(0, 15.5, -9), v3(0, 4.5, -1.4));
    line(v3(0, 22.0, -9), v3(0, 18.8, -0.6));
    for (const side of [-1, 1]) {
      line(v3(0, 24.2, 8.4), v3(side * (hullHalfWidth(5.2, 4.3) + 0.2), 4.3, 5.2));
      line(v3(0, 26.6, -0.6), v3(side * (hullHalfWidth(-4, 4.4) + 0.2), 4.4, -4.0));
      line(v3(0, 31.2, -0.6), v3(side * (hullHalfWidth(-7, 6.0) + 0.2), 6.0, -7.0));
      if (!this.yards.length) for (const { z, spars } of YARDS) for (const [head, y, length] of spars) {
        line(v3(0, head, z), v3(side * length * 0.48, y, z + 0.45));
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const material = new THREE.LineBasicMaterial({ color: '#1e2022' });
    this.geometries.push(geometry);
    this.materials.push(material);
    const rigging = new THREE.LineSegments(geometry, material);
    rigging.name = 'Standing rigging';
    return rigging;
  }

  private createSails() {
    const texture = sailTexture();
    this.textures.push(texture);
    const count = SAILS.length * SAIL_COLUMNS * SAIL_ROWS;
    const rest = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const axis = new Uint8Array(count);
    const belly = new Float32Array(count);
    const flutter = new Float32Array(count);
    const phase = new Float32Array(count);
    const index: number[] = [];
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    let k = 0;
    for (const sail of SAILS) {
      const start = k;
      for (let r = 0; r < SAIL_ROWS; r++) {
        const v = r / (SAIL_ROWS - 1);
        for (let c = 0; c < SAIL_COLUMNS; c++) {
          const u = c / (SAIL_COLUMNS - 1);
          if (sail.kind === 'square') {
            const [tl, tr, bl, br] = sail.corners;
            p.lerpVectors(tl, tr, u);
            q.lerpVectors(bl, br, u);
            p.lerp(q, v);
            axis[k] = 2;
            belly[k] = sail.belly * (0.25 + 0.75 * Math.sin(Math.PI * u)) * Math.sin(Math.PI * v * 0.8);
            flutter[k] = sail.belly * 0.18 * v;
            uv[k * 2] = (sail.tile + 0.02 + u * 0.96) * 0.5;
            uv[k * 2 + 1] = 1 - v;
          } else {
            const [head, tack, clew] = sail.corners;
            p.lerpVectors(tack, clew, u).lerp(head, v);
            axis[k] = 0;
            belly[k] = sail.belly * 4 * u * (1 - u) * (1 - v ** 1.5);
            flutter[k] = 0.14 * u * (1 - v);
            uv[k * 2] = (sail.tile + 0.02 + u * 0.96) * 0.5;
            uv[k * 2 + 1] = v;
          }
          rest[k * 3] = p.x;
          rest[k * 3 + 1] = p.y;
          rest[k * 3 + 2] = p.z;
          phase[k] = u * 4.2 + v * 3.1 + sail.tile * 1.7 + sail.corners[0].z * 0.3;
          k++;
        }
      }
      for (let r = 0; r < SAIL_ROWS - 1; r++) {
        for (let c = 0; c < SAIL_COLUMNS - 1; c++) {
          const a = start + r * SAIL_COLUMNS + c;
          const b = a + SAIL_COLUMNS;
          index.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(rest.slice(), 3);
    position.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', position);
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({
      map: texture, emissiveMap: texture, emissive: '#595e65', alphaTest: 0.45,
      side: THREE.DoubleSide, roughness: 0.93, metalness: 0,
    });
    this.blackFinish(material);
    this.geometries.push(geometry);
    this.materials.push(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Tattered black sails';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return { mesh, rest, axis, belly, flutter, phase };
  }

  private createFlag() {
    const texture = flagTexture();
    this.textures.push(texture);
    const length = 2.6;
    const geometry = new THREE.PlaneGeometry(length, 1.6, 10, 5);
    geometry.rotateY(-Math.PI / 2);
    geometry.translate(0, 0, length / 2);
    const position = geometry.attributes.position as THREE.BufferAttribute;
    position.setUsage(THREE.DynamicDrawUsage);
    const rest = new Float32Array(position.array);
    const reach = new Float32Array(position.count);
    for (let i = 0; i < position.count; i++) reach[i] = rest[i * 3 + 2] / length;
    const material = new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: 0.95, metalness: 0 });
    this.geometries.push(geometry);
    this.materials.push(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Skull and crossbones';
    mesh.position.set(0, 30.9, -0.46);
    return { mesh, rest, reach };
  }

  private shapeCloth(time: number, rig?: SailRig): void {
    const sail = this.sails.geometry.attributes.position as THREE.BufferAttribute;
    const out = sail.array as Float32Array;
    const rest = this.sailRest;
    const fill = this.fill;
    const slack = 1.2 - fill;
    const trim = rig?.trim ?? 0;
    const sin = Math.sin(trim), cos = Math.cos(trim);
    const cross = rig ? Math.sin(rig.wind) : 0;
    const damage = rig ? 3 - rig.hull : 0;
    for (const yard of this.yards) yard.rotation.y = trim;
    for (let k = 0; k < this.sailAxis.length; k++) {
      const i = k * 3;
      const flutter = this.sailFlutter[k] * (slack + 0.22 * damage)
        * Math.sin(time * (rig ? 5.8 : 2.6) + this.sailPhase[k]);
      if (rig && this.sailAxis[k] === 2) {
        // The yard and its pinned head turn about the mast, not the cloth centre.
        const offset = 0.45 + this.sailBelly[k] * fill + flutter;
        const loose = Math.max(0, -rest[i] * rig.listSide * 0.14);
        out[i] = rest[i] * cos + offset * sin;
        out[i + 1] = rest[i + 1] - this.sailFlutter[k] * (slack + damage * loose * 2.8);
        out[i + 2] = rest[i + 2] - 0.45 + offset * cos - rest[i] * sin;
      } else {
        out[i] = rest[i];
        out[i + 1] = rest[i + 1];
        out[i + 2] = rest[i + 2];
        out[i + this.sailAxis[k]] += (rig ? Math.abs(this.sailBelly[k]) * cross * 1.5 : this.sailBelly[k]) * fill + flutter;
      }
    }
    sail.needsUpdate = true;
    this.sails.geometry.computeVertexNormals();
    const { mesh, rest: flagRest, reach: flagReach } = this.flag;
    const flag = mesh.geometry.attributes.position as THREE.BufferAttribute;
    mesh.rotation.y = rig?.wind ?? 0;
    const cloth = flag.array as Float32Array;
    for (let k = 0; k < flagReach.length; k++) {
      const i = k * 3;
      const reach = flagReach[k];
      cloth[i] = flagRest[i] + 0.24 * reach * Math.sin(time * 7 - reach * 6.5 + flagRest[i + 1] * 1.2);
      cloth[i + 1] = flagRest[i + 1] - 0.12 * reach * reach * (1 - fill);
      cloth[i + 2] = flagRest[i + 2];
    }
    flag.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  }
}

/** A ship on a miniature sea, corked in a bottle held along the hand's x axis. */
export function createShipInBottle(kind: Bottle = 'Black Pearl') {
  const wreck = kind === 'Flying Dutchman', brig = kind === 'Interceptor';
  const group = new THREE.Group();
  group.name = 'Ship in a bottle';
  const geometries = new Set<THREE.BufferGeometry>();
  const materials: THREE.Material[] = [];
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, parent = group) => {
    geometries.add(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = material.transparent !== true;
    parent.add(mesh);
    return mesh;
  };
  const standard = (color: string, roughness: number, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const material = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });
    materials.push(material);
    return material;
  };

  // Use the full-size hull's stations. Shorter, braced yards leave room for
  // the mastheads under the curved glass and show canvas from either side.
  const ship = new THREE.Group();
  ship.name = `${kind} miniature`;
  ship.position.set(-0.014, -0.024, 0);
  ship.rotation.y = Math.PI / 2;
  ship.scale.set(brig ? 0.0035 : 0.0042, 0.00365, 0.0059);
  group.add(ship);
  const ebony = standard(wreck ? '#394431' : brig ? '#51251c' : '#0c0e10', 0.65, { side: THREE.DoubleSide });
  const gold = standard(wreck ? '#8fbb82' : brig ? '#ffd88a' : '#f1bd69', 0.43,
    { emissive: wreck ? '#6ffeb4' : '#e69b42', emissiveIntensity: 0.34 });
  const canvas = standard(wreck ? '#668763' : brig ? '#f5e2b6' : '#11141c', 0.87, { side: THREE.DoubleSide });
  const teal = standard(wreck ? '#197160' : brig ? '#195072' : '#152e3a', 0.43, { side: THREE.DoubleSide });
  const tube = new THREE.CylinderGeometry(1, 1, 1, 6);
  const up = v3(0, 1, 0);
  const rod = (material: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, radius: number) => {
    const span = b.clone().sub(a);
    const mesh = add(tube, material, 0, 0, 0, ship);
    mesh.position.lerpVectors(a, b, 0.5);
    mesh.scale.set(radius, span.length(), radius);
    mesh.quaternion.setFromUnitVectors(up, span.normalize());
  };
  const shell = hullShell();
  for (const piece of [...shell.bottom, ...shell.top, shell.transom]) add(piece, ebony, 0, 0, 0, ship);
  for (const [a, b] of [[HULL_STERN, -10.4], [-10.4, -5], [-5, 9.4], [9.4, HULL_BOW]]) {
    add(deckStrip(a, b, deckLevel((a + b) / 2)), ebony, 0, 0, 0, ship);
  }
  const port = new THREE.BoxGeometry(0.36, 0.84, 0.92);
  for (const side of [-1, 1]) {
    const rail = (z: number) => v3(side * hullHalfWidth(z, sheerLine(z)), sheerLine(z), z);
    for (let i = 1; i < STATIONS.length; i++) rod(gold, rail(STATIONS[i - 1]), rail(STATIONS[i]), 0.16);
    for (let z = -12; z <= 11; z += brig ? 4 : 3) {
      add(port, gold, side * hullHalfWidth(z, 2.6), 2.6, z, ship);
      if (wreck) {
        const rib = rail(z);
        rod(gold, rib, v3(rib.x * 0.93, -0.4, z + 0.83), 0.19);
        rod(ebony, rib, v3(rib.x * 1.16, rib.y + 1.8, z - 0.77), 0.18);
      }
    }
  }
  const sail = (z: number, top: number, foot: number, width: number) => {
    const at = (u: number, v: number) => {
      const across = (u - 0.5) * width * (0.76 + 0.24 * v);
      const arch = Math.sin(Math.PI * u);
      const belly = arch * Math.sin(2.5 * v) + 0.18 * Math.sin(26 * u) * v;
      const fray = wreck ? v ** 4 * (0.77 * Math.sin(u * 64 + z) + 0.7 * Math.sin(u * 39)) : 0;
      return v3(0.6 * across - 0.8 * belly, top + (foot - top + 0.45 * arch) * v + fray,
        z + 0.8 * across + 0.6 * belly + (wreck ? 1.3 * v : 0));
    };
    const rows = Array.from({ length: 5 }, (_, j) => Array.from({ length: 25 }, (_, i) => at(i / 24, j / 4)));
    add(gridGeometry(rows, true), canvas, 0, 0, 0, ship);
    rod(wreck ? ebony : gold, at(-0.08, 0), at(1.08, 0), 0.13);
    if (!wreck) for (let i = 0; i < 4; i++) rod(gold, at(i / 4, 1), at((i + 1) / 4, 1), 0.073);
    else for (let i = 1; i < 12; i += 2) {
      const edge = at(i / 12, 1);
      rod(canvas, edge, edge.clone().add(v3(0.07, -1.5 - 0.65 * Math.sin(i + z), 0.68)), 0.105);
    }
  };
  const spars = brig ? [[-3.6, 20.4, 13, 6, 11.9], [7.8, 17.9, 11.6, 6.1, 9.4]] : [
    [-9.5, 16.6, 11.9, 7.1, 7.7], [-0.9, 20.4, 13.4, 5.7, 9.9], [7.8, 18.4, 12.2, 6.1, 8.4],
  ];
  for (const [z, peak, yard, foot, width] of spars) {
    rod(ebony, v3(0, 0, z), v3(0, peak, z), 0.24);
    sail(z, yard, foot, width);
    sail(z, peak - 1.75, yard + 0.75, width * 0.75);
    for (const side of [-1, 1]) rod(ebony, v3(side * 3, 4, z + side * 2), v3(0, yard, z), 0.08);
  }
  const triangle = (material: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    const face = new THREE.BufferGeometry().setFromPoints([a, b, c]);
    face.computeVertexNormals();
    add(face, material, 0, 0, 0, ship);
  };
  const pennant = brig ? standard('#b62226', 0.83, { side: THREE.DoubleSide }) : canvas;
  const main = brig ? -3.6 : -0.9;
  triangle(pennant, v3(0, 20.4, main), v3(0, 18.8, main), v3(0.4, 19.3, main - 6));
  if (brig) {
    triangle(canvas, v3(0, 16.7, main), v3(0, 8.5, main - 1), v3(0, 9.8, -15.6));
    rod(ebony, v3(0, 8, main), v3(0, 9.8, -15.6), 0.22);
  }
  const head = v3(0, 16.7, 7.8), tip = v3(0, 7.1, 20.2);
  triangle(canvas, head, tip, v3(0, 6.4, 11.6));
  rod(gold, head, tip, 0.13);
  rod(ebony, v3(0, 4.3, 13), tip, 0.23);
  const sources = [...geometries];
  geometries.clear();
  mergeRigidMeshes(ship, geometries);
  sources.forEach(source => source.dispose());

  const glassShape = new THREE.LatheGeometry([
    new THREE.Vector2(0, -0.15), new THREE.Vector2(0.05, -0.15), new THREE.Vector2(0.056, -0.14),
    new THREE.Vector2(0.058, -0.1), new THREE.Vector2(0.058, 0.08), new THREE.Vector2(0.05, 0.11),
    new THREE.Vector2(0.024, 0.135), new THREE.Vector2(0.018, 0.15), new THREE.Vector2(0.018, 0.2),
    new THREE.Vector2(0.021, 0.205), new THREE.Vector2(0.021, 0.212), new THREE.Vector2(0.017, 0.214),
  ], 40);
  glassShape.rotateZ(-Math.PI / 2);
  const glass = standard('#a5dacf', 0.12, { transparent: true, opacity: 0.075, depthWrite: false, envMapIntensity: 1.45 });
  glass.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.4);
      float gleam = pow(max(0.0, dot(normal, normalize(vec3(-0.18, 0.86, 0.48)))), 72.0);
      outgoingLight += vec3(0.54, 0.78, 0.74) * rim + vec3(1.0, 0.87, 0.64) * gleam;
      diffuseColor.a += 0.56 * rim + 0.32 * gleam;
      #include <opaque_fragment>
    `);
  };
  const cork = new THREE.CylinderGeometry(0.019, 0.016, 0.04, 10);
  cork.rotateZ(-Math.PI / 2);
  add(cork, standard('#a17a4c', 0.9), 0.222, 0, 0);
  const brass = standard('#d79540', 0.28, { metalness: 0.55 });
  const binding = new THREE.TorusGeometry(0.0188, 0.0014, 6, 32).rotateY(Math.PI / 2);
  for (let i = 0; i < 5; i++) add(binding, brass, 0.182 + i * 0.0034, 0, 0);
  const seal = new THREE.CylinderGeometry(0.014, 0.015, 0.005, 18).rotateX(Math.PI / 2);
  add(seal, standard(wreck ? '#227359' : brig ? '#174884' : '#932025', 0.36), 0.189, -0.009, 0.017);
  const sea = new THREE.SphereGeometry(1, 24, 12);
  sea.scale(0.116, 0.014, 0.035);
  add(sea, teal, -0.014, -0.036, 0);
  add(glassShape, glass).renderOrder = 2;
  return {
    kind, group,
    rock(time: number) {
      ship.position.y = -0.024 + 0.00095 * Math.sin(time * 2.28);
      ship.rotation.set(0.055 * Math.cos(time * 1.94), Math.PI / 2 + 0.135 * Math.sin(time * 0.97),
        0.04 * Math.sin(time * 1.65), 'YXZ');
    },
    dispose() {
      group.removeFromParent();
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
    },
  };
}

/** The dark shape of something huge under the surface, spread over the water as it comes up. */
export function createLoom(): { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; dispose(): void } {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The shadow under the river could not be drawn.');
  const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  gradient.addColorStop(0, '#ffffff');
  gradient.addColorStop(0.55, '#b0b0b0');
  gradient.addColorStop(1, '#000000');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const alpha = new THREE.CanvasTexture(canvas);
  const geometry = new THREE.PlaneGeometry(1, 1);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({ color: '#040605', alphaMap: alpha, transparent: true, opacity: 0, depthWrite: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Shadow under the river';
  mesh.renderOrder = 1;
  return {
    mesh,
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      alpha.dispose();
    },
  };
}
