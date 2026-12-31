import { getGhat } from '../data/ghats';
import { CITY_LEVEL, GALI_EDGE, RIVER_EDGE, ROUTE_LENGTH, WALK_EDGE, ghatCenter, shoreX } from './ghatMath';

/**
 * The world never simply stops. Behind the last lanes runs the Ring Road, beyond it a forest without end, and at
 * either end of the ghats a stream comes down to the Ganga: the Assi in the south, the wider Varuna in the north.
 * Distances across the world are local x - metres from the shore line, negative inland.
 */
export const RING_ROAD = {
  /** The paving starts where the last houses stand. */
  footpath: GALI_EDGE,
  /** The kerb, with the pedestrian railing on it, is as far as anyone walks. */
  kerb: WALK_EDGE,
  railing: -99.3,
  carriageFrom: -99.45,
  medianFrom: -106.45,
  medianTo: -107.85,
  carriageTo: -114.85,
  kerbTo: -115.1,
  verge: -118,
  /** The asphalt lies a kerb's height below the footpath. */
  surface: CITY_LEVEL - 0.15,
} as const;

export const FOOTPATH_CENTER = (RING_ROAD.footpath + RING_ROAD.kerb) / 2;

export interface TrafficLane {
  offset: number;
  /** +1 runs south, towards Assi; -1 north. */
  heading: 1 | -1;
  speed: number;
  slow: boolean;
}

/** India drives on the left: southbound traffic keeps to the side of the lanes, northbound to the forest's. */
export const TRAFFIC_LANES: readonly TrafficLane[] = [
  { offset: -101.2, heading: 1, speed: 9.5, slow: true },
  { offset: -104.7, heading: 1, speed: 14.5, slow: false },
  { offset: -109.6, heading: -1, speed: 15, slow: false },
  { offset: -113.1, heading: -1, speed: 10, slow: true },
];

/** The two streams, as the stretch of z each crosses on its way to the Ganga. */
export const ASSI_STREAM = { from: 0, to: 9 } as const;
export const VARUNA_STREAM = { from: -ROUTE_LENGTH - 17, to: -ROUTE_LENGTH } as const;
export const STREAM_LEVEL = -0.03;
/** Where each stream's water gives way to the Ganga's, in local x. */
export const STREAM_MOUTH = 12;
/** The shore line beyond the north end, where it runs straight on. */
export const NORTH_SHORE = shoreX(-ROUTE_LENGTH - 1);
/** How far the road, the forest floor and the far banks run on past either end: well into the haze. */
export const EDGE_REACH = 420;
/** The inland end of the forest floor, in local x. */
export const FOREST_FLOOR_END = -560;
/** The height of the treetops above the forest floor, for anything flying over. */
export const CANOPY = 12.5;
export const FOREST_CELL = 7.5;

/** The railway to Raj Ghat crosses the forest on its viaduct; the trees are kept clear of it. */
export const RAJ_TRACK_Z = ghatCenter(getGhat('raj')) - 11;
const RAIL_CLEARING = 10;

/** The road north of the railway separates from the line as it reaches Padao. */
export function padaoRoadZ(x: number): number {
  const fork = x - 543;
  return RAJ_TRACK_Z - 32 - 9 * Math.sin(x * 0.018) - 0.215 * (fork + Math.hypot(fork, 26));
}

/** The ground beyond either stream falls from the old city's level through the trees to a muddy beach. */
const BANK_TOP = -45;
const BANK_FOOT = 10;
const BANK_FOOT_Y = 0.12;

/** The spit beyond the Varuna mouth curves back into the Ganga. */
export function bankShift(z: number): number {
  const d = VARUNA_STREAM.from - z;
  if (d <= 0) return 0;
  return (1 - Math.exp(-d * 0.035)) * (8 - 11 * Math.cos(d * 0.043) + 2.1 * Math.sin(d * 0.13));
}

export function bankHeight(local: number): number {
  if (local <= BANK_TOP) return CITY_LEVEL;
  if (local >= BANK_FOOT) return Math.max(-1.2, BANK_FOOT_Y - (local - BANK_FOOT) * 0.16);
  const t = (local - BANK_TOP) / (BANK_FOOT - BANK_TOP);
  return BANK_FOOT_Y + (CITY_LEVEL - BANK_FOOT_Y) * (1 + Math.cos(Math.PI * t)) / 2;
}

export function bankSurfaceY(local: number, z: number): number {
  const y = bankHeight(local - bankShift(z));
  if (z > VARUNA_STREAM.from || local < -34) return y;
  // Fade the stone cut into a sloping silt bar at the mouth of the Varuna.
  const width = 8 + 3 * Math.sin(local * 0.24);
  const slope = Math.min(1, (VARUNA_STREAM.from - z) / width) * Math.min(1, (local + 34) / 20);
  const cut = Math.min(1, (local + 34) / 20) - slope;
  return y - (y + 0.56) * cut;
}

/** South of the Assi or north of the Varuna: past the ghats altogether. */
export function beyondStreams(z: number): boolean {
  return z > ASSI_STREAM.to || z < VARUNA_STREAM.from;
}

/** Within the stretch of z either stream's channel crosses. */
export function inChannel(z: number): boolean {
  return (z > ASSI_STREAM.from && z < ASSI_STREAM.to) || (z > VARUNA_STREAM.from && z < VARUNA_STREAM.to);
}

export function inStream(x: number, z: number): boolean {
  return inChannel(z) && x - shoreX(z) <= STREAM_MOUTH;
}

/** Off the riverfront and its lanes: on the Ring Road, in the forest, over a stream or on the banks beyond. */
export function inEdgeLands(x: number, z: number): boolean {
  const local = x - shoreX(z);
  return local < RIVER_EDGE && (z > 0 || z < -ROUTE_LENGTH || local < GALI_EDGE);
}

const onRoad = (local: number) => local <= RING_ROAD.footpath && local >= RING_ROAD.verge;

/** The height of whatever is underfoot in the edge lands: road, bridge deck, stream, bank or forest floor. */
export function edgeGround(x: number, z: number): number {
  const local = x - shoreX(z);
  const asphalt = local < RING_ROAD.carriageFrom && local > RING_ROAD.carriageTo
    && !(local < RING_ROAD.medianFrom && local > RING_ROAD.medianTo);
  if (onRoad(local)) return asphalt ? RING_ROAD.surface : CITY_LEVEL;
  if (inChannel(z)) return STREAM_LEVEL;
  if (beyondStreams(z)) return bankSurfaceY(local, z);
  return CITY_LEVEL;
}

/** Whether a tree may grow at (x, z): anywhere in the edge lands except the road, the streams and the rail clearing. */
export function forestAt(x: number, z: number): boolean {
  const local = x - shoreX(z);
  if (local > 4 + bankShift(z)) return false;
  if (local > RING_ROAD.verge - 1.2 && local < RING_ROAD.footpath + 1.5) return false;
  if (z > ASSI_STREAM.from - 2.5 && z < ASSI_STREAM.to + 3) return false;
  if (z > VARUNA_STREAM.from - 3 && z < VARUNA_STREAM.to + 2.5) return false;
  if (Math.abs(z - RAJ_TRACK_Z) < RAIL_CLEARING) return false;
  if (z < VARUNA_STREAM.from && z > VARUNA_STREAM.from - 175 && local > -80 && local < -34) return false;
  return beyondStreams(z) || local < RING_ROAD.verge;
}

/** The floor for anything flying over the edge lands: the treetops over the forest, the ground or water elsewhere. */
export function edgeFloor(x: number, z: number): number {
  const ground = edgeGround(x, z);
  return forestAt(x, z) ? ground + CANOPY : ground;
}

/** A well-mixed whole-number hash of a grid cell, the same on every visit. */
export function cellHash(i: number, j: number, salt: number): number {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

const unit = (hash: number) => hash / 4294967296;

export type TreeKind = 0 | 1 | 2;
export const BROADLEAF: TreeKind = 0;
export const ASHOKA: TreeKind = 1;
export const SHRUB: TreeKind = 2;

export interface ForestTree {
  x: number;
  y: number;
  z: number;
  kind: TreeKind;
  scale: number;
  yaw: number;
  /** 0 to 1, for the tint of its leaves. */
  tint: number;
}

/** The tree in a forest cell, if one grows there; always the same tree for the same cell. */
export function treeInCell(i: number, j: number, out: ForestTree): boolean {
  const h = cellHash(i, j, 1);
  if ((h & 0xff) < 16) return false;
  out.x = (i + 0.15 + 0.7 * unit(cellHash(i, j, 2))) * FOREST_CELL;
  out.z = (j + 0.15 + 0.7 * unit(cellHash(i, j, 3))) * FOREST_CELL;
  if (!forestAt(out.x, out.z)) return false;
  const local = out.x - shoreX(out.z);
  const pick = unit(cellHash(i, j, 4));
  // The forest's face to the road is a wall of tall ashokas, the way Indian avenues are planted; behind it the
  // broadleafs close overhead.
  const avenue = !beyondStreams(out.z) && local > RING_ROAD.verge - 9;
  out.kind = avenue ? (pick < 0.72 ? ASHOKA : BROADLEAF) : pick < 0.7 ? BROADLEAF : pick < 0.86 ? ASHOKA : SHRUB;
  out.scale = 0.85 + 0.45 * unit(cellHash(i, j, 5));
  out.yaw = unit(cellHash(i, j, 6)) * Math.PI * 2;
  out.tint = unit(cellHash(i, j, 7));
  out.y = edgeGround(out.x, out.z);
  return true;
}

/** The undergrowth in a forest cell, if there is any: a shrub somewhere beside its tree, the same on every visit. */
export function undergrowthInCell(i: number, j: number, out: ForestTree): boolean {
  if ((cellHash(i, j, 8) & 0xff) < 40) return false;
  out.x = (i + 0.05 + 0.9 * unit(cellHash(i, j, 9))) * FOREST_CELL;
  out.z = (j + 0.05 + 0.9 * unit(cellHash(i, j, 10))) * FOREST_CELL;
  if (!forestAt(out.x, out.z)) return false;
  out.kind = SHRUB;
  out.scale = 0.75 + 0.6 * unit(cellHash(i, j, 11));
  out.yaw = unit(cellHash(i, j, 12)) * Math.PI * 2;
  out.tint = unit(cellHash(i, j, 13));
  out.y = edgeGround(out.x, out.z);
  return true;
}

/** Wraps a distance along the road into the window of `half` metres either side of the watcher. */
export function wrapAlong(distance: number, half: number): number {
  const span = half * 2;
  return (((distance + half) % span) + span) % span - half;
}

/** The road's heading at z for traffic running `heading`, as a yaw: 0 faces +z. */
export function roadYaw(z: number, heading: 1 | -1): number {
  const slope = (shoreX(z + 1.5) - shoreX(z - 1.5)) / 3;
  return Math.atan2(heading * slope, heading);
}
