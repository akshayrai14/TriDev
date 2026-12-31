import { ghats } from '../data/ghats';
import type { GhatId } from '../data/ghats';
import {
  CITY_EDGE, CITY_LEVEL, GALI_EDGE, GHAT_LENGTH, PLAYER_RADIUS, ROUTE_LENGTH, groundAt, shoreX,
} from './ghatMath';
import type { Solid } from './ghatMath';
import { FOOTPATH_CENTER } from './edgeMath';
import { seededRandom } from './math';
import { COUNTER, MANDIR, SHOP, TUNNEL_EXIT } from './relics';

export type GaliDistrictId =
  | 'assi-market' | 'bhadaini-tulsi' | 'bengali-tola' | 'godowlia' | 'vishwanath'
  | 'kachori-manikarnika' | 'chowk' | 'panchganga-trilochan' | 'raj-adi-keshav';
export type GaliLaneKind = 'narrow' | 'ordinary' | 'bazaar' | 'mouth' | 'stair' | 'footpath';
export type GaliShopKind =
  | 'cafe' | 'guest-house' | 'music' | 'books' | 'lassi' | 'temple-goods' | 'saree'
  | 'bangles' | 'flowers' | 'brass' | 'sweets' | 'kachori' | 'paan' | 'chai'
  | 'hotel' | 'handloom' | 'utensils';

export interface GaliLane {
  id: string;
  name: string;
  kind: GaliLaneKind;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
  deadEnd?: boolean;
}

export interface GaliFacade {
  x: number;
  z: number;
  yaw: number;
  length: number;
  kind: GaliLaneKind;
  laneId: string;
}

export interface GaliHouse {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  yaw: number;
  baseY: number;
  height: number;
  storeys: number;
  color: string;
  shop?: GaliShopKind;
  shopFacade?: GaliFacade;
  facades: GaliFacade[];
  hasExternalStair?: boolean;
  hasDoor?: boolean;
}

export interface GaliShop {
  kind: GaliShopKind;
  houseId: string;
  laneId: string;
  title: string;
  text: string;
  sign: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface GaliBalcony {
  x: number;
  y: number;
  z: number;
  yaw: number;
  laneId: string;
}

export interface GaliAwning {
  shopHouseId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface GaliDoor {
  x: number;
  y: number;
  z: number;
  yaw: number;
  roof: { x: number; y: number; z: number; yaw: number };
}

export interface GaliStair {
  houseId: string;
  steps: Solid[];
  landing: { x: number; y: number; z: number };
}

export interface GaliLampSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  ghat: number;
}

export interface GaliPlan {
  ghat: number;
  district: GaliDistrictId;
  lanes: GaliLane[];
  houses: GaliHouse[];
  shops: GaliShop[];
  doors: GaliDoor[];
  stairs: GaliStair[];
  balconies: GaliBalcony[];
  awnings: GaliAwning[];
  laneNames: string[];
  lamp: GaliLampSpot | null;
  solids: Solid[];
}

interface District {
  id: GaliDistrictId;
  from: number;
  to: number;
  lane: string;
  heightBias: number;
  bazaar: boolean;
  shops: readonly GaliShopKind[];
}

interface Footprint {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  facades: GaliFacade[];
}

interface AlleyCut {
  cell: number;
  z: number;
  xEnd: number;
  width: number;
  lane: GaliLane;
  lamp?: boolean;
}

const ROWS = [-42, -49, -56, -63, -70, -77, -84, -91] as const;
const CELL_LINES = [CITY_EDGE - 0.55, ...ROWS, GALI_EDGE] as const;
const Z_STEP = GHAT_LENGTH / 4;
const Z_COUNT = ghats.length * 4;
const RAJ_CENTER = -(82 + 0.5) * GHAT_LENGTH;
export const RAJ_CORRIDOR = { minZ: RAJ_CENTER - 16, maxZ: RAJ_CENTER - 6, heightLimit: 12 } as const;
const WALL_CLEARANCE = 0.05;
/** The quarters of each ghat where a gali runs out of the maze's last row to the Ring Road. */
const BACK_MOUTHS = [1, 3] as const;
const BACK_CELL = CELL_LINES.length - 2;

// Both sites face the road. The builder uses these same boxes, with local +x
// along the frontage (world +z) and local +z out of the door (world -x).
type LanternPart = 'wall' | 'roof' | 'jamb' | 'lintel' | 'case' | 'counter' | 'pillar' | 'altar' | 'spire'
  | 'arcade' | 'column' | 'screen' | 'peepal' | 'bench' | 'offerings' | 'lampstand';
export type LanternBlock = [part: LanternPart, x: number, y: number, z: number, w: number, h: number, d: number];
export const LANTERN_SHOP: LanternBlock[] = [
  ['wall', 0, 1.72, -3.26, 5.36, 3.44, 0.16],
  ['wall', -2.6, 1.72, -1.59, 0.16, 3.44, 3.18],
  ['wall', 2.6, 1.72, -1.59, 0.16, 3.44, 3.18],
  ['roof', 0, 3.56, -1.46, 5.46, 0.24, 3.9],
  ['jamb', -2.14, 1.72, -0.11, 1.08, 3.44, 0.22],
  ['jamb', 2.14, 1.72, -0.11, 1.08, 3.44, 0.22],
  ['lintel', 0, 3.15, 0.16, 5.36, 0.9, 0.72],
  ['case', 0, 1.45, -3.02, 5.02, 2.9, 0.32],
  ['case', -2.34, 1.45, -1.56, 0.36, 2.9, 2.56],
  ['case', 2.34, 1.45, -1.56, 0.36, 2.9, 2.56],
  ['counter', COUNTER.z - SHOP.z, 0.51, SHOP.x - COUNTER.x, 3.5, 1.02, 0.66],
];

// The last longitudinal gali crosses the court. Leave the entire strip
// between the mandapa and the far cloister open, including both lane mouths.
export const MANDIR_COURT = {
  minX: MANDIR.x, maxX: MANDIR.x + 10.44, minZ: MANDIR.z - 2.7, maxZ: MANDIR.z + 8.1,
};
export const CLOISTER_POSTS = [-2.43, -0.72, 1.48, 3.92, 6.12, 7.83] as const;
const column = (x: number, z: number): LanternBlock => ['column', x, 1.44, z, 0.32, 2.88, 0.32];
export const LANTERN_MANDIR: LanternBlock[] = [
  ['wall', 0, 1.72, -3.26, 2.36, 3.44, 0.16],
  ['wall', -2.6, 1.72, -1.67, 0.16, 3.44, 3.34],
  ['roof', 0, 3.79, -1.46, 5.46, 0.7, 3.9],
  ['lintel', 0, 3.29, -0.04, 5.36, 0.3, 0.4],
  ['pillar', -2.49, 1.57, -0.04, 0.38, 3.14, 0.38],
  ['pillar', -1.24, 1.57, -0.04, 0.38, 3.14, 0.38],
  ['pillar', 1.24, 1.57, -0.04, 0.38, 3.14, 0.38],
  ['pillar', 2.49, 1.57, -0.04, 0.38, 3.14, 0.38],
  ['pillar', 2.49, 1.57, -3.15, 0.38, 3.14, 0.38],
  ['lintel', 2.49, 3.29, -1.6, 0.38, 0.3, 3.11],
  ['lintel', 0, 3.29, -3.15, 5.36, 0.3, 0.38],
  ['altar', 0, 0.95, -2.59, 1.7, 1.9, 0.94],
  ['spire', 0, 6.89, -1.72, 3.16, 5.5, 3.16],
  ['spire', -1.99, 5.32, -0.63, 1.32, 2.36, 1.32],
  ['spire', 1.99, 5.32, -0.63, 1.32, 2.36, 1.32],
  ['peepal', 4.36, 1.36, -2.1, 1.32, 2.72, 1.32],
  ['arcade', 6.98, 3.02, -1.78, 2.24, 0.28, 3.4],
  ['screen', 7.98, 1.44, -1.78, 0.18, 2.88, 3.2],
  column(6.12, -0.37), column(6.12, -3.18),
  ['bench', 7.6, 0.23, -1.78, 0.52, 0.46, 1.84],
  ['arcade', 2.7, 3.02, -9.42, 10.8, 0.28, 2.04],
  ['screen', 2.7, 1.44, -10.35, 10.62, 2.88, 0.18],
  ...CLOISTER_POSTS.map(x => column(x, -8.54)),
  ['arcade', -1.58, 3.02, -7.36, 2.24, 0.28, 2.08],
  ['arcade', 6.98, 3.02, -7.36, 2.24, 0.28, 2.08],
  ['screen', -2.58, 1.44, -8.31, 0.18, 2.88, 3.9],
  ['screen', 7.98, 1.44, -8.31, 0.18, 2.88, 3.9],
  column(-0.72, -6.57), column(6.12, -6.57),
  ['offerings', -2.12, 0.43, -7.48, 0.66, 0.86, 1.48],
  ['bench', 7.6, 0.23, -7.48, 0.52, 0.46, 1.84],
  ['lampstand', 2.7, 1.02, -9.94, 1.12, 2.04, 0.62],
];
export const LANTERN_LOCALS = {
  Kaka: { site: SHOP, x: 1.82, z: 0.47, yaw: -0.24, w: 0.96, h: 1.36, d: 0.94 },
  Meera: { site: SHOP, x: 0.42, z: -2.67, yaw: -0.17, w: 0.57, h: 1.75, d: 0.38 },
  Customer: { site: SHOP, x: -1.4, z: -0.96, yaw: -2.16, w: 0.6, h: 1.72, d: 0.54 },
  Worshipper: { site: MANDIR, x: -1.48, z: -1.15, yaw: 2.34, w: 0.58, h: 1.7, d: 0.58 },
  Pilgrim: { site: MANDIR, x: 4.48, z: -7.02, yaw: -2.58, w: 0.58, h: 1.7, d: 0.58 },
};

function addLanternSolids(solids: Solid[]): void {
  const fill = (site: { x: number; z: number }, blocks: LanternBlock[]) => {
    for (const [, x, y, z, w, h, d] of blocks) solids.push(boxAabb(site.x - z, CITY_LEVEL + y, site.z + x, d, h, w));
  };
  fill(SHOP, LANTERN_SHOP);
  fill(MANDIR, LANTERN_MANDIR);
  for (const { site, x, z, w, h, d } of Object.values(LANTERN_LOCALS)) {
    solids.push(boxAabb(site.x - z, CITY_LEVEL + h / 2, site.z + x, d, h, w));
  }
}

const DISTRICTS: readonly District[] = [
  { id: 'assi-market', from: 0, to: 4, lane: 'Assi Market Gali', heightBias: 0.1, bazaar: true, shops: ['cafe', 'guest-house', 'music', 'books', 'lassi', 'chai'] },
  { id: 'bhadaini-tulsi', from: 3, to: 9, lane: 'Tulsi Akhara Lane', heightBias: -0.25, bazaar: false, shops: ['chai', 'paan', 'guest-house', 'temple-goods'] },
  { id: 'bengali-tola', from: 12, to: 33, lane: 'Bengali Tola Gali', heightBias: 0.2, bazaar: false, shops: ['sweets', 'guest-house', 'handloom', 'temple-goods'] },
  { id: 'godowlia', from: 34, to: 44, lane: 'Godowlia Bazaar Lane', heightBias: 0.55, bazaar: true, shops: ['saree', 'bangles', 'flowers', 'brass', 'temple-goods', 'hotel'] },
  { id: 'vishwanath', from: 41, to: 46, lane: 'Vishwanath Flower Gali', heightBias: 0.45, bazaar: true, shops: ['flowers', 'temple-goods', 'bangles', 'paan'] },
  { id: 'kachori-manikarnika', from: 47, to: 53, lane: 'Kachori Gali', heightBias: 0.25, bazaar: true, shops: ['kachori', 'sweets', 'chai', 'paan'] },
  { id: 'chowk', from: 50, to: 58, lane: 'Thatheri Bazaar', heightBias: 0.5, bazaar: true, shops: ['brass', 'utensils', 'saree', 'hotel'] },
  { id: 'panchganga-trilochan', from: 59, to: 78, lane: 'Old Courtyard Gali', heightBias: 0.0, bazaar: false, shops: ['chai', 'paan', 'temple-goods', 'guest-house'] },
  { id: 'raj-adi-keshav', from: 79, to: 83, lane: 'Raj Ghat Quiet Lane', heightBias: -0.45, bazaar: false, shops: ['chai', 'paan', 'guest-house'] },
];

const SHOP_COPY: Record<GaliShopKind, { sign: string; title: string; text: string }> = {
  cafe: { sign: 'चाय कैफ़े · Chai Cafe', title: 'A tiny lane cafe', text: 'A cool doorway, enamel cups and a slow fan make this a gentle pause behind the ghats.' },
  'guest-house': { sign: 'गंगा दर्शन गेस्ट हाउस · Ganga Darshan Guest House', title: 'Ganga Darshan Guest House', text: 'Narrow stairs climb past painted doors toward rooms where river light arrives over the roofs.' },
  music: { sign: 'संगीत · Sitar & Tabla', title: 'Sitar and tabla workshop', text: 'A small music shop keeps tanpura cases, tabla heads and repair tools stacked under a faded awning.' },
  books: { sign: 'पुस्तकें · Books', title: 'Books in the shade', text: 'Thin paperbacks, old guidebooks and poetry notebooks spill from a quiet timber counter.' },
  lassi: { sign: 'लस्सी · Lassi', title: 'Clay-cup lassi', text: 'A row of kulhads waits beside a brass pot and a painted wall cool from the morning shade.' },
  'temple-goods': { sign: 'रुद्राक्ष माला · Rudraksha Mala', title: 'Offerings and beads', text: 'Marigold strings, bells and rudraksha malas brighten this lane without using any real shop names.' },
  saree: { sign: 'बनारसी साड़ी · Banarasi Saree', title: 'Folded saree shelves', text: 'Bright cloth rolls sit behind the shutters, catching little flashes of colour in the crowded bazaar.' },
  bangles: { sign: 'चूड़ियाँ · Bangles', title: 'Bangle board', text: 'Glass bangles form small circles of colour on a board beside the lane.' },
  flowers: { sign: 'फूल माला · Flowers', title: 'Flowers for the walk', text: 'Loose marigolds, leaf bowls and cotton thread sit ready on a low counter.' },
  brass: { sign: 'पीतल के बर्तन · Brass Utensils', title: 'Brass utensil stack', text: 'Nested lotas and thalis make a warm metallic tower under the awning.' },
  sweets: { sign: 'मिष्ठान भंडार · Mishthan Bhandar', title: 'Sweet trays', text: 'Silver trays of laddus and syrup sweets glow beneath a hanging bulb.' },
  kachori: { sign: 'कचौड़ी भंडार · Kachori Bhandar', title: 'Kachori corner', text: 'A small counter suggests hot kachori and jalebi without crowding the respectful nearby lanes.' },
  paan: { sign: 'पान · Paan', title: 'Paan window', text: 'A green-painted hatch opens just enough for betel leaves, tins and a quick greeting.' },
  chai: { sign: 'चाय · Chai', title: 'Lane chai', text: 'The kettle is small, the bench is smaller, and the whole lane smells faintly of cardamom.' },
  hotel: { sign: 'होटल · Hotel', title: 'Small hotel sign', text: 'A modest sign points to rooms above the bazaar, reached by a steep interior stair.' },
  handloom: { sign: 'करघा · Handloom', title: 'Silk handloom room', text: 'A half-open shutter reveals cloth rolls and the suggestion of a loom deeper inside.' },
  utensils: { sign: 'ताँबे के बर्तन · Copper Utensils', title: 'Copper and brass', text: 'Copper pots and brass plates lean against a plaster wall polished by passing shoulders.' },
};

const DISTRICT_COLORS: Record<GaliDistrictId, readonly string[]> = {
  'assi-market': ['#eeb350', '#79c9cb', '#dc9480', '#f3d8a0', '#80b6a7', '#d28a5c'],
  'bhadaini-tulsi': ['#d9caa0', '#c6d3bd', '#b7c9d5', '#e2d9bd', '#c0b59c'],
  'bengali-tola': ['#e4c1b7', '#e9d9b4', '#b7d0c6', '#d7d4bd', '#b6c8d3'],
  godowlia: ['#e09f47', '#e58d82', '#74b3ad', '#eadfbd', '#bd95b2'],
  vishwanath: ['#efe3b6', '#d8a05f', '#c9d28b', '#e6c2a8', '#d4b76e'],
  'kachori-manikarnika': ['#c78c61', '#dfc481', '#d8a189', '#c9b18a', '#eadfbd'],
  chowk: ['#bfa77e', '#d7b878', '#b8a88d', '#d3c2a1', '#c8b37a'],
  'panchganga-trilochan': ['#cfc3a2', '#a9c9b3', '#b8d6dc', '#d8d0bd', '#c7b996'],
  'raj-adi-keshav': ['#bcb49f', '#c8c0a9', '#aeb9aa', '#d5ccb6', '#aaa28d'],
};

const edgeKey = (a: number, b: number, c: number, d: number) => `${a},${b}:${c},${d}`;
const nodeX = (row: number, z: number) => shoreX(z) + ROWS[row];
const nodeZ = (index: number) => -3.5 - index * Z_STEP;
const localX = (x: number, z: number) => x - shoreX(z);
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const overlapsRajCorridor = (minZ: number, maxZ: number) => maxZ > RAJ_CORRIDOR.minZ && minZ < RAJ_CORRIDOR.maxZ;
const normal = (yaw: number) => ({ x: Math.sin(yaw), z: Math.cos(yaw) });
const tangent = (yaw: number) => ({ x: Math.cos(yaw), z: -Math.sin(yaw) });
const LAMP_DEAD_END_LANE = 'lamp-dead-end';

function districtFor(index: number): District {
  for (let i = DISTRICTS.length - 1; i >= 0; i--) {
    const district = DISTRICTS[i];
    if (index >= district.from && index <= district.to) return district;
  }
  return DISTRICTS[0];
}

function laneWidth(kind: GaliLaneKind, seed: number): number {
  const random = seededRandom(seed);
  if (kind === 'bazaar') return 3.2 + random() * 1.0;
  if (kind === 'narrow') return 1.9 + random() * 0.45;
  if (kind === 'mouth') return 2.8 + random() * 0.5;
  return 2.45 + random() * 0.75;
}

function buildMazeEdges(): Set<string> {
  const random = seededRandom(0xbaa4a5);
  const visited = Array.from({ length: ROWS.length }, () => Array.from({ length: Z_COUNT }, () => false));
  const edges = new Set<string>();
  const stack: [number, number][] = [[0, 0]];
  visited[0][0] = true;
  while (stack.length) {
    const [row, zi] = stack[stack.length - 1];
    const options: [number, number][] = [];
    if (row > 0 && !visited[row - 1][zi]) options.push([row - 1, zi]);
    if (row < ROWS.length - 1 && !visited[row + 1][zi]) options.push([row + 1, zi]);
    if (zi > 0 && !visited[row][zi - 1]) options.push([row, zi - 1]);
    if (zi < Z_COUNT - 1 && !visited[row][zi + 1]) options.push([row, zi + 1]);
    if (!options.length) { stack.pop(); continue; }
    const [nr, nz] = options[Math.floor(random() * options.length)];
    edges.add(edgeKey(row, zi, nr, nz));
    edges.add(edgeKey(nr, nz, row, zi));
    visited[nr][nz] = true;
    stack.push([nr, nz]);
  }
  for (let zi = 0; zi < Z_COUNT - 1; zi++) {
    edges.add(edgeKey(0, zi, 0, zi + 1));
    edges.add(edgeKey(0, zi + 1, 0, zi));
  }
  for (let zi = 0; zi < Z_COUNT - 1; zi++) {
    for (let row = 0; row < ROWS.length; row++) {
      const district = districtFor(Math.floor(zi / 4));
      const loopChance = district.bazaar && (row === 1 || row === 2) ? 0.34 : 0.14;
      if (random() < loopChance) {
        edges.add(edgeKey(row, zi, row, zi + 1));
        edges.add(edgeKey(row, zi + 1, row, zi));
      }
    }
  }
  for (let g = 0; g < ghats.length; g += 3) {
    const zi = g * 4 + 1;
    const row = Math.min(ROWS.length - 1, 2 + g % 4);
    for (let r = 0; r < row; r++) {
      edges.add(edgeKey(r, zi, r + 1, zi));
      edges.add(edgeKey(r + 1, zi, r, zi));
    }
  }
  return edges;
}

const MAZE_EDGES = buildMazeEdges();
const planCache = new Map<number, GaliPlan>();

function laneSegment(rowA: number, ziA: number, rowB: number, ziB: number, ghatIndex: number): GaliLane {
  const z1 = nodeZ(ziA);
  const z2 = nodeZ(ziB);
  const district = districtFor(ghatIndex);
  const sameRow = rowA === rowB;
  const bazaar = district.bazaar && sameRow && (rowA === 1 || rowA === 2);
  const kind: GaliLaneKind = bazaar ? 'bazaar' : sameRow && rowA > 3 ? 'narrow' : 'ordinary';
  const name = bazaar ? district.lane : rowA <= 1 ? `${ghats[ghatIndex].name} Back Gali` : `${district.lane} ${rowA + 1}`;
  return {
    id: `${rowA}-${ziA}-${rowB}-${ziB}`,
    name,
    kind,
    x1: nodeX(rowA, z1), z1,
    x2: nodeX(rowB, z2), z2,
    width: laneWidth(kind, ghatIndex * 997 + rowA * 37 + ziA),
  };
}

function addHouseSolid(solids: Solid[], house: GaliHouse): void {
  solids.push({
    minX: house.x - house.depth / 2, maxX: house.x + house.depth / 2,
    minZ: house.z - house.width / 2, maxZ: house.z + house.width / 2,
    minY: house.baseY, maxY: house.baseY + house.height,
  });
}

function addParapets(solids: Solid[], house: GaliHouse, gapYaw: number): void {
  const top = house.baseY + house.height;
  const h = 0.78;
  const minX = house.x - house.depth / 2;
  const maxX = house.x + house.depth / 2;
  const minZ = house.z - house.width / 2;
  const maxZ = house.z + house.width / 2;
  if (Math.abs(gapYaw - Math.PI) > 0.01) solids.push({ minX, maxX, minZ, maxZ: minZ + 0.18, minY: top, maxY: top + h });
  if (Math.abs(gapYaw - 0) > 0.01) solids.push({ minX, maxX, minZ: maxZ - 0.18, maxZ, minY: top, maxY: top + h });
  if (Math.abs(gapYaw - (-Math.PI / 2)) > 0.01) solids.push({ minX, maxX: minX + 0.18, minZ, maxZ, minY: top, maxY: top + h });
  if (Math.abs(gapYaw - Math.PI / 2) > 0.01) solids.push({ minX: maxX - 0.18, maxX, minZ, maxZ, minY: top, maxY: top + h });
}

function boxAabb(
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  yaw = 0,
  roll = 0,
): Solid {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cz = Math.cos(roll);
  const sz = Math.sin(roll);
  const halfX = (Math.abs(cy * cz) * width + Math.abs(-cy * sz) * height + Math.abs(sy) * depth) / 2;
  const halfY = (Math.abs(sz) * width + Math.abs(cz) * height) / 2;
  const halfZ = (Math.abs(-sy * cz) * width + Math.abs(sy * sz) * height + Math.abs(cy) * depth) / 2;
  return { minX: x - halfX, maxX: x + halfX, minZ: z - halfZ, maxZ: z + halfZ, minY: y - halfY, maxY: y + halfY };
}

function staysBehindRiverfront(solid: Solid): boolean {
  return [solid.minZ, solid.maxZ, (solid.minZ + solid.maxZ) / 2].every(z => solid.maxX - shoreX(z) <= -39.5);
}

function addIfWithinGalli(solids: Solid[], solid: Solid): boolean {
  if (overlapsRajCorridor(solid.minZ, solid.maxZ) || !staysBehindRiverfront(solid)) return false;
  solids.push(solid);
  return true;
}

function overlapsLowLane(solid: Solid, lanes: readonly GaliLane[]): boolean {
  for (const lane of lanes) {
    for (const t of [0.15, 0.3, 0.45, 0.6, 0.75, 0.9]) {
      const x = lane.x1 + (lane.x2 - lane.x1) * t;
      const z = lane.z1 + (lane.z2 - lane.z1) * t;
      if (x > solid.minX - 0.2 && x < solid.maxX + 0.2 && z > solid.minZ - 0.2 && z < solid.maxZ + 0.2
        && solid.minY < groundAt(x, z) + 2.4) return true;
    }
  }
  return false;
}

function addIfValidOverhang(solids: Solid[], solid: Solid, lanes: readonly GaliLane[]): boolean {
  if (overlapsLowLane(solid, lanes)) return false;
  return addIfWithinGalli(solids, solid);
}

function buildStair(house: GaliHouse): GaliStair {
  const face = house.facades.find(item => Math.abs(Math.sin(item.yaw)) < 0.1) ?? house.facades[0];
  const n = normal(face?.yaw ?? Math.PI / 2);
  const t = tangent(face?.yaw ?? Math.PI / 2);
  const steps: Solid[] = [];
  const rise = 0.2;
  const tread = 0.31;
  const targetY = house.baseY + house.height;
  const roughCount = Math.ceil(house.height / rise);
  let startX = (face?.x ?? house.x + house.depth / 2) + n.x * 0.36 - t.x * roughCount * tread / 2;
  let startZ = (face?.z ?? house.z) + n.z * 0.36 - t.z * roughCount * tread / 2;
  const laneY = groundAt(startX, startZ);
  const count = Math.ceil((targetY - laneY) / rise);
  startX = (face?.x ?? house.x + house.depth / 2) + n.x * 0.36 - t.x * count * tread / 2;
  startZ = (face?.z ?? house.z) + n.z * 0.36 - t.z * count * tread / 2;
  for (let i = 0; i < count; i++) {
    const cx = startX + t.x * (i + 0.5) * tread;
    const cz = startZ + t.z * (i + 0.5) * tread;
    const top = Math.min(targetY, laneY + (i + 1) * rise);
    steps.push({
      minX: cx - Math.abs(t.x) * tread / 2 - Math.abs(n.x) * 0.28,
      maxX: cx + Math.abs(t.x) * tread / 2 + Math.abs(n.x) * 0.28,
      minZ: cz - Math.abs(t.z) * tread / 2 - Math.abs(n.z) * 0.28,
      maxZ: cz + Math.abs(t.z) * tread / 2 + Math.abs(n.z) * 0.28,
      minY: laneY,
      maxY: top,
      step: true,
    });
  }
  const lx = startX + t.x * (count * tread + 0.45);
  const lz = startZ + t.z * (count * tread + 0.45);
  steps.push({
    minX: lx - Math.abs(t.x) * 0.55 - Math.abs(n.x) * 0.3,
    maxX: lx + Math.abs(t.x) * 0.55 + Math.abs(n.x) * 0.3,
    minZ: lz - Math.abs(t.z) * 0.55 - Math.abs(n.z) * 0.3,
    maxZ: lz + Math.abs(t.z) * 0.55 + Math.abs(n.z) * 0.3,
    minY: laneY,
    maxY: targetY,
    step: true,
  });
  return { houseId: house.id, steps, landing: { x: lx, y: targetY, z: lz } };
}

function shopFor(house: GaliHouse): GaliShop | undefined {
  if (!house.shop || !house.shopFacade) return undefined;
  const copy = SHOP_COPY[house.shop];
  const n = normal(house.shopFacade.yaw);
  return {
    kind: house.shop,
    houseId: house.id,
    title: copy.title,
    text: copy.text,
    sign: copy.sign,
    laneId: house.shopFacade.laneId,
    x: house.shopFacade.x + n.x * 0.035,
    y: house.baseY + 1.65,
    z: house.shopFacade.z + n.z * 0.035,
    yaw: house.shopFacade.yaw,
  };
}

function face(x: number, z: number, yaw: number, length: number, lane: GaliLane): GaliFacade {
  return { x, z, yaw, length, kind: lane.kind, laneId: lane.id };
}

/**
 * The facades that still front a lane once a footprint is trimmed to `piece`: only those lying on one of its own
 * walls, cut to the stretch of that wall they share. A facade left on the far side of a cut would float in the open.
 */
function facadesWithin(facades: readonly GaliFacade[], piece: { minX: number; maxX: number; minZ: number; maxZ: number }): GaliFacade[] {
  const kept: GaliFacade[] = [];
  for (const facade of facades) {
    if (Math.abs(Math.sin(facade.yaw)) < 0.5) {
      if (Math.abs(facade.z - (Math.cos(facade.yaw) > 0 ? piece.maxZ : piece.minZ)) > 0.05) continue;
      const from = Math.max(piece.minX, facade.x - facade.length / 2);
      const to = Math.min(piece.maxX, facade.x + facade.length / 2);
      if (to - from >= 0.7) kept.push({ ...facade, x: (from + to) / 2, length: to - from });
    } else {
      if (Math.abs(facade.x - (Math.sin(facade.yaw) > 0 ? piece.maxX : piece.minX)) > 0.05) continue;
      const from = Math.max(piece.minZ, facade.z - facade.length / 2);
      const to = Math.min(piece.maxZ, facade.z + facade.length / 2);
      if (to - from >= 0.7) kept.push({ ...facade, z: (from + to) / 2, length: to - from });
    }
  }
  return kept;
}

function balconyFor(house: GaliHouse, facade: GaliFacade, floor: number): GaliBalcony | null {
  if (facade.laneId === LAMP_DEAD_END_LANE) return null;
  if (floor < 1 || floor >= 4 || (floor + house.id.length + Math.round(facade.z)) % 4 !== 0) return null;
  return {
    x: facade.x,
    y: house.baseY + floor * 3.05 + 1.05,
    z: facade.z,
    yaw: facade.yaw,
    laneId: facade.laneId,
  };
}

function balconySolid(balcony: GaliBalcony): Solid {
  const n = normal(balcony.yaw);
  const t = tangent(balcony.yaw);
  const points = [
    boxAabb(balcony.x + n.x * 0.34, balcony.y - 0.35, balcony.z + n.z * 0.34, 1.15, 0.12, 0.56, balcony.yaw),
    boxAabb(balcony.x + n.x * 0.56 + t.x * 0.52, balcony.y - 0.02, balcony.z + n.z * 0.56 + t.z * 0.52, 0.06, 0.58, 0.06, balcony.yaw),
    boxAabb(balcony.x + n.x * 0.56 - t.x * 0.52, balcony.y - 0.02, balcony.z + n.z * 0.56 - t.z * 0.52, 0.06, 0.58, 0.06, balcony.yaw),
  ];
  return {
    minX: Math.min(...points.map(point => point.minX)),
    maxX: Math.max(...points.map(point => point.maxX)),
    minZ: Math.min(...points.map(point => point.minZ)),
    maxZ: Math.max(...points.map(point => point.maxZ)),
    minY: balcony.y - 0.41,
    maxY: balcony.y + 0.27,
  };
}

function awningFor(shop: GaliShop): GaliAwning | null {
  if (shop.laneId === LAMP_DEAD_END_LANE) return null;
  const n = normal(shop.yaw);
  return {
    shopHouseId: shop.houseId,
    x: shop.x + n.x * 0.30,
    y: shop.y + 0.32,
    z: shop.z + n.z * 0.30,
    yaw: shop.yaw,
  };
}

function awningSolid(awning: GaliAwning): Solid {
  return boxAabb(awning.x, awning.y, awning.z, 1.75, 0.12, 0.75, awning.yaw, -0.08);
}

/** The shutter, counter and sign of a shop front, out to where a customer stands. */
function shopFront(shop: GaliShop): Solid {
  const n = normal(shop.yaw);
  return boxAabb(shop.x + n.x * 0.35, shop.y - 0.5, shop.z + n.z * 0.35, 1.6, 2.6, 0.7, shop.yaw);
}

/** A doorway on a facade and the step in front of it. */
function doorway(facade: GaliFacade, baseY: number): Solid {
  const n = normal(facade.yaw);
  return boxAabb(facade.x + n.x * 0.3, baseY + 1, facade.z + n.z * 0.3, 0.9, 2, 0.6, facade.yaw);
}

/** Whether `box` sits in a stair's flight, or low enough over it to meet someone climbing. */
function stairCovers(stairs: readonly GaliStair[], box: Solid): boolean {
  for (const stair of stairs) {
    for (const step of stair.steps) {
      if (box.minX < step.maxX + 0.05 && box.maxX > step.minX - 0.05 && box.minZ < step.maxZ + 0.05 && box.maxZ > step.minZ - 0.05
        && box.minY < step.maxY + 2.2) return true;
    }
  }
  return false;
}

function rowForLine(local: number): number {
  return ROWS.findIndex(row => Math.abs(row - local) < 0.01);
}

function markDeadEnds(lanes: GaliLane[]): void {
  const degree = new Map<string, number>();
  const key = (x: number, z: number) => `${x.toFixed(2)},${z.toFixed(2)}`;
  for (const lane of lanes) {
    const a = key(lane.x1, lane.z1);
    const b = key(lane.x2, lane.z2);
    degree.set(a, (degree.get(a) ?? 0) + 1);
    degree.set(b, (degree.get(b) ?? 0) + 1);
  }
  for (const lane of lanes) {
    const b = key(lane.x2, lane.z2);
    if (degree.get(b) === 1 && lane.kind !== 'footpath') lane.deadEnd = true;
  }
}

function pickLane(lanes: readonly GaliLane[], predicate: (lane: GaliLane) => boolean): GaliLane | null {
  return lanes.find(predicate) ?? null;
}

function solidsBlockLane(solids: readonly Solid[], lanes: readonly GaliLane[]): boolean {
  for (const lane of lanes) {
    for (const t of [0.18, 0.32, 0.5, 0.68, 0.82]) {
      const x = lane.x1 + (lane.x2 - lane.x1) * t;
      const z = lane.z1 + (lane.z2 - lane.z1) * t;
      const feet = groundAt(x, z) + 0.016;
      if (solids.some(solid => feet + 1.72 > solid.minY && feet + 0.035 < solid.maxY && !(solid.step === true && solid.maxY - feet <= 0.25)
        && x > solid.minX - PLAYER_RADIUS && x < solid.maxX + PLAYER_RADIUS
        && z > solid.minZ - PLAYER_RADIUS && z < solid.maxZ + PLAYER_RADIUS)) return true;
    }
  }
  return false;
}

function laneSide(lanes: readonly GaliLane[], row: number, ziA: number, ziB: number): GaliLane | null {
  const zA = nodeZ(ziA);
  const zB = nodeZ(ziB);
  const close = (a: number, b: number) => Math.abs(a - b) < 0.08;
  return pickLane(lanes, lane => lane.id === `${row}-${ziA}-${row}-${ziB}` || lane.id === `${row}-${ziB}-${row}-${ziA}`
    || (close(lane.z1, zA) && close(lane.z2, zB) && close(lane.x1, nodeX(row, zA)) && close(lane.x2, nodeX(row, zB)))
    || (close(lane.z1, zB) && close(lane.z2, zA) && close(lane.x1, nodeX(row, zB)) && close(lane.x2, nodeX(row, zA))));
}

function crossSide(lanes: readonly GaliLane[], row: number, zi: number): GaliLane | null {
  const z = nodeZ(zi);
  const xA = nodeX(row, z);
  const xB = nodeX(row + 1, z);
  const close = (a: number, b: number) => Math.abs(a - b) < 0.08;
  return pickLane(lanes, lane => lane.id === `${row}-${zi}-${row + 1}-${zi}` || lane.id === `${row + 1}-${zi}-${row}-${zi}`
    || (close(lane.z1, z) && close(lane.z2, z) && ((close(lane.x1, xA) && close(lane.x2, xB)) || (close(lane.x1, xB) && close(lane.x2, xA)))));
}

function addSplitHouses(
  houses: GaliHouse[],
  footprint: Footprint,
  ghatIndex: number,
  district: District,
  random: () => number,
): void {
  const depth = footprint.maxX - footprint.minX;
  const width = footprint.maxZ - footprint.minZ;
  if (depth < 0.78 || width < 0.78 || houses.length >= 90) return;
  const palette = DISTRICT_COLORS[district.id];
  const splitAlongZ = width >= depth;
  const available = splitAlongZ ? width : depth;
  const maxParts = available > 5.8 && district.bazaar ? 3 : available > 4.0 ? 2 : 1;
  const parts = Math.min(maxParts, 90 - houses.length);
  for (let i = 0; i < parts; i++) {
    const minX = splitAlongZ ? footprint.minX : footprint.minX + depth * i / parts + (i > 0 ? 0.03 : 0);
    const maxX = splitAlongZ ? footprint.maxX : footprint.minX + depth * (i + 1) / parts - (i < parts - 1 ? 0.03 : 0);
    const minZ = splitAlongZ ? footprint.minZ + width * i / parts + (i > 0 ? 0.03 : 0) : footprint.minZ;
    const maxZ = splitAlongZ ? footprint.minZ + width * (i + 1) / parts - (i < parts - 1 ? 0.03 : 0) : footprint.maxZ;
    if (maxX - minX < 0.72 || maxZ - minZ < 0.72) continue;
    const x = (minX + maxX) / 2;
    const z = (minZ + maxZ) / 2;
    const clippedFacades = facadesWithin(footprint.facades, { minX, maxX, minZ, maxZ });
    const baseY = groundAt(x, z);
    const rawStoreys = 1 + Math.floor(random() * (district.heightBias > 0.4 ? 6 : district.heightBias < -0.3 ? 4 : 5));
    const tallPulse = random() < (district.bazaar ? 0.24 : 0.13) ? 1 : 0;
    const lowPulse = random() < 0.18 ? -1 : 0;
    const storeys = clamp(rawStoreys + Math.round(district.heightBias) + tallPulse + lowPulse, 1, 6);
    const laneFacade = clippedFacades.find(item => item.kind === 'bazaar') ?? clippedFacades.find(item => item.kind === 'mouth')
      ?? clippedFacades[0];
    const wantsShop = laneFacade && ((district.bazaar && laneFacade.kind !== 'narrow' && random() < 0.82)
      || (!district.bazaar && random() < 0.11));
    const shop = wantsShop ? district.shops[(houses.length + ghatIndex) % district.shops.length] : undefined;
    houses.push({
      id: `g${ghatIndex}-h${houses.length}`,
      x, z,
      width: maxZ - minZ,
      depth: maxX - minX,
      yaw: laneFacade?.yaw ?? Math.PI / 2,
      baseY,
      height: storeys * (3.0 + random() * 0.2),
      storeys,
      color: palette[(houses.length + Math.floor(random() * palette.length)) % palette.length],
      shop,
      shopFacade: shop ? laneFacade : undefined,
      facades: clippedFacades,
      hasExternalStair: false,
      hasDoor: false,
    });
  }
}

function addFootprintsForCell(
  footprints: Footprint[],
  base: Footprint,
  cuts: readonly AlleyCut[],
  minX: number,
  maxX: number,
): void {
  if (!cuts.length) {
    footprints.push(base);
    return;
  }
  let current: Footprint[] = [base];
  for (const cut of cuts) {
    const next: Footprint[] = [];
    const half = cut.width / 2 + WALL_CLEARANCE;
    const wallX = cut.lamp ? cut.xEnd - 0.02 : cut.xEnd;
    for (const footprint of current) {
      if (cut.z - half <= footprint.minZ || cut.z + half >= footprint.maxZ) {
        next.push(footprint);
        continue;
      }
      const north = { ...footprint, minZ: cut.z + half };
      north.facades = [
        ...facadesWithin(footprint.facades, north),
        face((Math.max(minX, wallX) + maxX) / 2, cut.z + half, Math.PI, Math.max(0.7, maxX - Math.max(minX, wallX)), cut.lane),
      ];
      const south = { ...footprint, maxZ: cut.z - half };
      south.facades = [
        ...facadesWithin(footprint.facades, south),
        face((Math.max(minX, wallX) + maxX) / 2, cut.z - half, 0, Math.max(0.7, maxX - Math.max(minX, wallX)), cut.lane),
      ];
      const back: Footprint = {
        minX: footprint.minX,
        maxX: Math.min(footprint.maxX, wallX),
        minZ: cut.z - half,
        maxZ: cut.z + half,
        facades: [],
      };
      back.facades = [
        ...facadesWithin(footprint.facades.filter(item => Math.abs(item.yaw - Math.PI / 2) > 0.01), back),
        face(Math.min(footprint.maxX, wallX), cut.z, Math.PI / 2, cut.width, cut.lane),
      ];
      for (const item of [north, south, back]) if (item.maxX - item.minX > 0.72 && item.maxZ - item.minZ > 0.72) next.push(item);
    }
    current = next;
  }
  footprints.push(...current.filter(item => item.maxX - item.minX > 0.72 && item.maxZ - item.minZ > 0.72));
}

export function galiPlan(ghatIndex: number): GaliPlan {
  if (!Number.isInteger(ghatIndex) || ghatIndex < 0 || ghatIndex >= ghats.length) throw new Error('A galli plan needs a valid ghat index.');
  const cached = planCache.get(ghatIndex);
  if (cached) return cached;
  const district = districtFor(ghatIndex);
  const random = seededRandom(0x6411 + ghatIndex * 7919);
  const lanes: GaliLane[] = [];
  const zStart = ghatIndex * 4;
  const zEnd = zStart + 4;
  for (let zi = zStart; zi < zEnd; zi++) {
    for (let row = 0; row < ROWS.length; row++) {
      if (zi + 1 < Z_COUNT && MAZE_EDGES.has(edgeKey(row, zi, row, zi + 1))) lanes.push(laneSegment(row, zi, row, zi + 1, ghatIndex));
      if (row + 1 < ROWS.length && MAZE_EDGES.has(edgeKey(row, zi, row + 1, zi))) lanes.push(laneSegment(row, zi, row + 1, zi, ghatIndex));
    }
  }
  const mouths = [1, 3, ghatIndex % 2 ? 2 : 0];
  for (const quarter of mouths) {
    const z = -(ghatIndex * GHAT_LENGTH + quarter * Z_STEP + 3.5);
    lanes.push({
      id: `mouth-${ghatIndex}-${quarter}`,
      name: `${ghats[ghatIndex].name} lane mouth`,
      kind: 'mouth',
      x1: shoreX(z) + CITY_EDGE,
      z1: z,
      x2: shoreX(z) + ROWS[0],
      z2: z,
      width: laneWidth('mouth', ghatIndex * 31 + quarter),
    });
  }
  if (ghatIndex % 3 === 0 || district.bazaar || ghatIndex === TUNNEL_EXIT.index) {
    const z = -(ghatIndex * GHAT_LENGTH + 10.5);
    for (let row = 0; row < ROWS.length - 1; row++) {
      const kind = row < 3 && district.bazaar ? 'bazaar' : 'ordinary';
      lanes.push({
        id: `spine-${ghatIndex}-${row}`,
        name: kind === 'bazaar' ? district.lane : `${ghats[ghatIndex].name} lane`,
        kind,
        x1: shoreX(z) + ROWS[row],
        z1: z,
        x2: shoreX(z) + ROWS[row + 1],
        z2: z,
        width: laneWidth(kind, ghatIndex * 101 + row),
      });
    }
  }

  const cuts: AlleyCut[] = [];
  const stubQ = (ghatIndex + 1) % 4;
  const stubZ = -(ghatIndex * GHAT_LENGTH + stubQ * Z_STEP + Z_STEP);
  const stubLane: GaliLane = {
    id: `dead-alley-${ghatIndex}`,
    name: `${ghats[ghatIndex].name} blind gali`,
    kind: 'narrow',
    x1: shoreX(stubZ) + ROWS[0],
    z1: stubZ,
    x2: shoreX(stubZ) + ROWS[0] - 2.75,
    z2: stubZ,
    width: 2.0,
    deadEnd: true,
  };
  lanes.push(stubLane);
  cuts.push({ cell: 1, z: stubZ, xEnd: stubLane.x2, width: stubLane.width, lane: stubLane });

  if (ghatIndex === 2) {
    // Midway across its block and no wider than it can be, so houses still stand on both sides of the dead end.
    const z = -62.73;
    const lampLane: GaliLane = {
      id: 'lamp-dead-end',
      name: 'Peepal Shade Gali',
      kind: 'narrow',
      x1: shoreX(z) + ROWS[2],
      z1: z,
      x2: shoreX(z) - 61.42,
      z2: z,
      width: 1.9,
      deadEnd: true,
    };
    lanes.push(lampLane);
    cuts.push({ cell: 3, z, xEnd: lampLane.x2, width: lampLane.width, lane: lampLane, lamp: true });
  }
  // At the back, galis run out of the maze's last row to the Ring Road, whose footpath strings them all together.
  const backMouths: GaliLane[] = [];
  for (const quarter of BACK_MOUTHS) {
    const z = nodeZ(zStart + quarter);
    if (z > RAJ_CORRIDOR.minZ - 2 && z < RAJ_CORRIDOR.maxZ + 2) continue;
    backMouths.push({
      id: `back-${ghatIndex}-${quarter}`,
      name: 'Ring Road gali',
      kind: 'ordinary',
      x1: nodeX(ROWS.length - 1, z),
      z1: z,
      x2: shoreX(z) + FOOTPATH_CENTER,
      z2: z,
      width: laneWidth('ordinary', ghatIndex * 53 + quarter + 7),
    });
  }
  const footStops = [
    Math.min(-0.6, -ghatIndex * GHAT_LENGTH),
    ...backMouths.map(lane => lane.z1),
    Math.max(-ROUTE_LENGTH + 0.6, -(ghatIndex + 1) * GHAT_LENGTH),
  ];
  const footpaths: GaliLane[] = footStops.slice(1).map((z2, i) => ({
    id: `footpath-${ghatIndex}-${i}`,
    name: 'Ring Road footpath',
    kind: 'footpath',
    x1: shoreX(footStops[i]) + FOOTPATH_CENTER,
    z1: footStops[i],
    x2: shoreX(z2) + FOOTPATH_CENTER,
    z2,
    width: 3.2,
  }));
  lanes.push(...backMouths, ...footpaths);
  markDeadEnds(lanes);

  const footprints: Footprint[] = [];
  for (let q = 0; q < 4; q++) {
    const zi = zStart + q;
    const zNorth = nodeZ(zi);
    const zSouth = nodeZ(zi + 1);
    // The last quarter would run past the end of the ghats, over the Varuna.
    if (zSouth < -ROUTE_LENGTH || overlapsRajCorridor(zSouth, zNorth)) continue;
    const shoreSamples = [shoreX(zNorth), shoreX(zSouth), shoreX((zNorth + zSouth) / 2)];
    const minShore = Math.min(...shoreSamples);
    const maxShore = Math.max(...shoreSamples);
    for (let cell = 0; cell < CELL_LINES.length - 1; cell++) {
      // The mandir and pawn shop flank the first back mouth, not the second.
      if (ghatIndex === SHOP.ghat && cell === BACK_CELL && (q === 0 || q === 1)) continue;
      const localFront = CELL_LINES[cell];
      const localBack = CELL_LINES[cell + 1];
      const frontRow = rowForLine(localFront);
      const backRow = rowForLine(localBack);
      const frontLane = frontRow >= 0 ? laneSide(lanes, frontRow, zi, zi + 1) : null;
      const backLane = backRow >= 0 ? laneSide(lanes, backRow, zi, zi + 1) : null;
      const pairRow = cell > 0 && cell < ROWS.length ? cell - 1 : -1;
      const northLane = pairRow >= 0 ? crossSide(lanes, pairRow, zi) : null;
      const southLane = pairRow >= 0 ? crossSide(lanes, pairRow, zi + 1) : null;
      const frontSet = frontLane ? frontLane.width / 2 + WALL_CLEARANCE : 0;
      const backSet = backLane ? backLane.width / 2 + WALL_CLEARANCE : 0;
      let northSet = northLane ? northLane.width / 2 + WALL_CLEARANCE : 0;
      let southSet = southLane ? southLane.width / 2 + WALL_CLEARANCE : 0;
      if (cell === 0) {
        for (const lane of lanes.filter(item => item.kind === 'mouth')) {
          if (Math.abs(lane.z1 - zNorth) < 0.05) northSet = Math.max(northSet, lane.width / 2 + WALL_CLEARANCE);
          if (Math.abs(lane.z1 - zSouth) < 0.05) southSet = Math.max(southSet, lane.width / 2 + WALL_CLEARANCE);
        }
      }
      const northMouth = cell === BACK_CELL ? backMouths.find(lane => Math.abs(lane.z1 - zNorth) < 0.05) : undefined;
      const southMouth = cell === BACK_CELL ? backMouths.find(lane => Math.abs(lane.z1 - zSouth) < 0.05) : undefined;
      if (northMouth) northSet = Math.max(northSet, northMouth.width / 2 + WALL_CLEARANCE);
      if (southMouth) southSet = Math.max(southSet, southMouth.width / 2 + WALL_CLEARANCE);
      const minX = maxShore + localBack + backSet;
      const maxX = minShore + localFront - frontSet;
      const minZ = zSouth + southSet;
      const maxZ = zNorth - northSet;
      if (maxX - minX < 0.75 || maxZ - minZ < 0.75) continue;
      const facades: GaliFacade[] = [];
      if (frontLane) facades.push(face(maxX, (minZ + maxZ) / 2, Math.PI / 2, maxZ - minZ, frontLane));
      if (backLane) facades.push(face(minX, (minZ + maxZ) / 2, -Math.PI / 2, maxZ - minZ, backLane));
      if (northLane) facades.push(face((minX + maxX) / 2, maxZ, 0, maxX - minX, northLane));
      if (southLane) facades.push(face((minX + maxX) / 2, minZ, Math.PI, maxX - minX, southLane));
      if (northMouth) facades.push(face((minX + maxX) / 2, maxZ, 0, maxX - minX, northMouth));
      if (southMouth) facades.push(face((minX + maxX) / 2, minZ, Math.PI, maxX - minX, southMouth));
      if (cell === BACK_CELL) {
        // The last row of houses has windows on the Ring Road too.
        const middle = (minZ + maxZ) / 2;
        const footpath = footpaths.find(lane => middle <= lane.z1 && middle >= lane.z2);
        if (footpath) facades.push(face(minX, middle, -Math.PI / 2, maxZ - minZ, footpath));
      }
      const mouthCuts = cell === 0
        ? lanes.filter(lane => lane.kind === 'mouth' && lane.z1 < maxZ && lane.z1 > minZ)
          .map(lane => ({ cell, z: lane.z1, xEnd: minX, width: lane.width, lane }))
        : [];
      const localCuts = cuts.filter(cut => cut.cell === cell && cut.z < maxZ && cut.z > minZ);
      if (ghatIndex % 3 === 0 && q === 2 && cell === 5 && !district.bazaar) {
        continue;
      }
      addFootprintsForCell(footprints, { minX, maxX, minZ, maxZ, facades }, [...mouthCuts, ...localCuts], minX, maxX);
    }
  }

  const houses: GaliHouse[] = [];
  for (const footprint of footprints) addSplitHouses(houses, footprint, ghatIndex, district, random);
  // Reserve the courtyard across the ghat seam after the seeded split so
  // unrelated houses, shopfronts and roof access keep their original rolls.
  if (ghatIndex === SHOP.ghat || ghatIndex === SHOP.ghat - 1) {
    const court = MANDIR_COURT;
    for (let i = houses.length - 1; i >= 0; i--) {
      const { x, z, width, depth } = houses[i];
      if (x + depth / 2 > court.minX && x - depth / 2 < court.maxX
        && z + width / 2 > court.minZ && z - width / 2 < court.maxZ) houses.splice(i, 1);
    }
  }
  const solids: Solid[] = [];
  houses.forEach(house => addHouseSolid(solids, house));
  if (ghatIndex === SHOP.ghat) addLanternSolids(solids);

  const stairs: GaliStair[] = [];
  // Not on the last row, where a flight would run on out across the Ring Road's footpath.
  const stairCandidates = ghatIndex % 3 === 0
    ? houses.filter(house => house.storeys <= 2 && house.facades.length && !house.facades.some(item => item.kind === 'footpath')
      && !overlapsRajCorridor(house.z - 3, house.z + 3))
    : [];
  const stairHouse = stairCandidates.find(house => {
    const stair = buildStair(house);
    return !stair.steps.some(step => overlapsRajCorridor(step.minZ, step.maxZ)) && !solidsBlockLane(stair.steps, lanes);
  });
  if (stairHouse) {
    const stair = buildStair(stairHouse);
    stairHouse.hasExternalStair = true;
    stairs.push(stair);
    solids.push(...stair.steps);
    addParapets(solids, stairHouse, stairHouse.facades[0]?.yaw ?? Math.PI / 2);
  }

  const doors: GaliDoor[] = [];
  const doorHouse = houses.find(house => house.storeys >= 3 && house.depth > 2.0 && house.width > 2.0
    && house.facades.length && !overlapsRajCorridor(house.z - 2, house.z + 2) && !stairCovers(stairs, doorway(house.facades[0], house.baseY)));
  if (doorHouse) {
    doorHouse.hasDoor = true;
    const facade = doorHouse.facades[0];
    const n = normal(facade.yaw);
    const door = {
      x: facade.x + n.x * 0.34,
      y: doorHouse.baseY,
      z: facade.z + n.z * 0.34,
      yaw: facade.yaw + Math.PI,
      roof: {
        x: doorHouse.x,
        y: doorHouse.baseY + doorHouse.height + 0.016,
        z: doorHouse.z,
        yaw: Math.PI / 2,
      },
    };
    doors.push(door);
    addParapets(solids, doorHouse, facade.yaw);
  }

  const balconies: GaliBalcony[] = [];
  for (const house of houses) {
    for (const facade of house.facades) {
      for (let floor = 1; floor < Math.min(house.storeys, 5); floor++) {
        const balcony = balconyFor(house, facade, floor);
        if (!balcony) continue;
        const solid = balconySolid(balcony);
        if (!stairCovers(stairs, solid) && addIfValidOverhang(solids, solid, lanes)) balconies.push(balcony);
      }
    }
  }

  // A stair's flight runs along the wall of its lane, so nothing is hung on the stretch of wall behind it.
  const shops: GaliShop[] = [];
  const awnings: GaliAwning[] = [];
  for (const house of houses) {
    if (shops.length >= (district.bazaar ? 12 : 4)) break;
    const shop = shopFor(house);
    if (!shop) continue;
    const counter = shopFront(shop);
    if (stairCovers(stairs, counter) || lanes.some(lane =>
      Math.min(lane.x1, lane.x2) < counter.maxX + PLAYER_RADIUS && Math.max(lane.x1, lane.x2) > counter.minX - PLAYER_RADIUS &&
      Math.min(lane.z1, lane.z2) < counter.maxZ + PLAYER_RADIUS && Math.max(lane.z1, lane.z2) > counter.minZ - PLAYER_RADIUS
    ) || !addIfWithinGalli(solids, counter)) continue;
    shops.push(shop);
    const awning = awningFor(shop);
    if (!awning) continue;
    const solid = awningSolid(awning);
    if (!stairCovers(stairs, solid) && addIfValidOverhang(solids, solid, lanes)) awnings.push(awning);
  }
  const lamp = ghatIndex === 2
    ? (() => {
      const lane = lanes.find(item => item.id === 'lamp-dead-end')!;
      const x = lane.x2;
      return { x, y: groundAt(x, lane.z2) + 1.05, z: lane.z2, yaw: Math.PI / 2, ghat: 2 };
    })()
    : null;

  const plan = {
    ghat: ghatIndex,
    district: district.id,
    lanes,
    houses,
    shops,
    doors,
    stairs,
    balconies,
    awnings,
    laneNames: [...new Set(lanes.map(lane => lane.name))],
    lamp,
    solids,
  };
  planCache.set(ghatIndex, plan);
  return plan;
}

export function allGaliPlans(): readonly GaliPlan[] {
  return ghats.map((_, index) => galiPlan(index));
}

export function galiLampSpot(): GaliLampSpot {
  const lamp = galiPlan(2).lamp;
  if (!lamp) throw new Error('The galli lamp spot was not generated.');
  return lamp;
}

export function galiLaneName(x: number, z: number): string | null {
  if (!Number.isFinite(x) || !Number.isFinite(z) || z > 0 || z < -ROUTE_LENGTH) return null;
  const plan = galiPlan(clamp(Math.floor(-z / GHAT_LENGTH), 0, ghats.length - 1));
  let best: { name: string; distance: number } | null = null;
  for (const lane of plan.lanes) {
    const dx = lane.x2 - lane.x1;
    const dz = lane.z2 - lane.z1;
    const length2 = dx * dx + dz * dz;
    const t = length2 > 0 ? clamp(((x - lane.x1) * dx + (z - lane.z1) * dz) / length2, 0, 1) : 0;
    const px = lane.x1 + dx * t;
    const pz = lane.z1 + dz * t;
    const distance = Math.hypot(x - px, z - pz);
    if (distance <= lane.width / 2 + PLAYER_RADIUS && (!best || distance < best.distance)) best = { name: lane.name, distance };
  }
  if (best) return best.name;
  const local = localX(x, z);
  return local <= CITY_EDGE && local >= GALI_EDGE ? districtFor(Math.floor(-z / GHAT_LENGTH)).lane : null;
}

export function galiDistrictName(ghat: number | GhatId): string {
  const index = typeof ghat === 'number' ? ghat : ghats.find(item => item.id === ghat)?.index ?? 0;
  return districtFor(index).lane;
}
