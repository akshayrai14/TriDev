import { GALI_EDGE, GHAT_LENGTH, shoreX } from './ghatMath';
import type { GaliFacade, GaliHouse, GaliPlan, GaliShop } from './galiMath';
import { BLADE, LANE_Z } from './relics';

export const SHUTTERS = ['#098b88', '#287691', '#46815d', '#244d80', '#993e2c'] as const;
export const FABRICS = ['#b9273e', '#d78924', '#2e8a63', '#b12f83', '#e0b54e', '#415b9d'] as const;
const LIMEWASH = ['#ecb12c', '#f3e4c5', '#64b8b3', '#e7dace', '#df963e', '#f8eccf', '#ba7654', '#74a69c'];
const RHYTHM = [1, 2, 1, 3, 5, 1, 2, 2, 1];
// The road's paired lots fit five units apiece. Break at the alleys, not at every party wall.
const ARCADES = [RHYTHM.slice(0, 3), RHYTHM.slice(3, 4), RHYTHM.slice(4, 5), RHYTHM.slice(5, 8), RHYTHM.slice(8)];

export function hashString(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export const hash01 = (seed: string) => hashString(seed) / 0xffffffff;
export const pick = <T>(items: readonly T[], seed: string): T => items[hashString(seed) % items.length];

export interface Bay {
  offset: number;
  width: number;
  seed: string;
  shop?: GaliShop;
}

export interface Frontage {
  house: GaliHouse;
  face: GaliFacade;
  seed: string;
  bays: Bay[];
  recess: number;
  spare?: GaliFacade;
  portal?: 'door' | 'gate' | 'shutter' | 'cycle';
  sign?: string;
  shrine?: number;
}

export interface Recess {
  yaw: number;
  from: number;
  to: number;
  depth: number;
}

interface Lot {
  house: GaliHouse;
  face: GaliFacade;
  shop?: GaliShop;
  neighbour?: GaliHouse;
}

export function along(face: GaliFacade, offset: number, length: number): GaliFacade {
  return { ...face, x: face.x + Math.cos(face.yaw) * offset, z: face.z - Math.sin(face.yaw) * offset, length };
}

const onSpine = (face: GaliFacade) => Math.abs(face.z - LANE_Z) < 2 && Math.abs(Math.sin(face.yaw)) < 0.1;

function stairWall(plan: GaliPlan, { house, face }: Lot): boolean {
  if (house.hasExternalStair || face.laneId === 'lamp-dead-end') return true;
  const dx = Math.abs(Math.cos(face.yaw)) * face.length / 2 + 0.24;
  const dz = Math.abs(Math.sin(face.yaw)) * face.length / 2 + 0.24;
  return plan.stairs.some(stair => stair.steps.some(step => step.minX < face.x + dx && step.maxX > face.x - dx
    && step.minZ < face.z + dz && step.maxZ > face.z - dz));
}

/** A visual subdivision only. The maze, doors, shop anchors and every solid stay in the seeded plan. */
export function galiFrontages(plan: GaliPlan) {
  const facades = new Map<GaliHouse, GaliFacade[]>();
  const paint = new Map<GaliHouse, string>();
  const cuts = new Map<GaliHouse, Recess>();
  const fronts: Frontage[] = [];
  const street: Lot[] = [], lanes: Lot[] = [];
  for (const house of plan.houses) {
    let faces = house.facades;
    const west = house.x - house.depth / 2;
    // The final quarter straddles a chunk seam, beyond the last footpath waypoint.
    if (west - shoreX(house.z) < GALI_EDGE + 0.7 && !faces.some(f => f.kind === 'footpath')) {
      faces = [...faces, { x: west, z: house.z, yaw: -Math.PI / 2, length: house.width,
        kind: 'footpath', laneId: `footpath-${plan.ghat}-seam` }];
    }
    facades.set(house, faces);
    const shop = plan.shops.find(s => s.houseId === house.id);
    for (const face of faces) {
      const road = face.kind === 'footpath';
      if (road || onSpine(face) || face.kind === 'narrow' && hash01(house.id) < 0.36)
        paint.set(house, pick(LIMEWASH, `${house.id}:wash`));
      (road ? street : lanes).push({ house, face, shop: house.shopFacade === face ? shop : undefined });
    }
  }

  const lots: Lot[] = [];
  street.sort((a, b) => a.face.z - b.face.z);
  for (let i = 0; i < street.length; i++) {
    const lot = street[i], next = street[i + 1];
    const a = lot.face, b = next?.face;
    if (b && !lot.shop && !next.shop && Math.abs(a.x - b.x) < 0.001
      && Math.abs(b.z - a.z - (a.length + b.length) / 2 - 0.06) < 0.001) {
      const length = b.z - a.z + (a.length + b.length) / 2;
      lots.push({ ...lot, neighbour: next.house, face: along(a, (length - a.length) / 2, length) });
      i++;
    } else lots.push(lot);
  }
  const spine = lanes.filter(lot => onSpine(lot.face)).sort((a, b) => b.face.x - a.face.x);
  // Recess an existing merchant before considering a second, decorative counter around the corner.
  lots.push(...lanes.filter(l => l.shop), ...spine.filter(l => !l.shop), ...lanes.filter(l => !l.shop && !onSpine(l.face)));
  for (const lot of lots) {
    const { face, house, neighbour, shop } = lot;
    const seed = `${house.id}:${face.laneId}`;
    const front: Frontage = { face, house, seed, bays: [], recess: 0, spare: face };
    fronts.push(front);
    if (house.hasDoor && house.facades[0] === face) {
      front.portal = 'door';
      front.sign = shop?.sign;
      continue;
    }
    if (!shop && stairWall(plan, lot)) {
      front.spare = undefined;
      continue;
    }
    const road = face.kind === 'footpath';
    const sakka = onSpine(face);
    const right = face.z > LANE_Z;
    const at = sakka ? spine.filter(l => (l.face.z > LANE_Z) === right).indexOf(lot) : -1;
    if (sakka && Math.abs(face.x - BLADE.x) < face.length / 2) {
      // Leave the sword and the reverse-shot camera their own stretch of wall.
      if (right) front.shrine = RHYTHM[at % RHYTHM.length] * 0.88;
      front.spare = undefined;
      continue;
    }
    let beats: number[] = [];
    if (shop) beats = [pick(RHYTHM, seed)];
    else if (road) {
      const block = Math.floor((face.z - LANE_Z) / (GHAT_LENGTH / 4));
      beats = ARCADES[(block % ARCADES.length + ARCADES.length) % ARCADES.length];
    } else if (sakka) beats = [RHYTHM[(at + (right ? 0 : 7)) % RHYTHM.length]];
    else if (face.length > 1.45 && !cuts.has(house) && (face.kind === 'bazaar' || face.laneId.startsWith('spine-'))
      && hash01(`${seed}:trader`) < (face.kind === 'bazaar' ? 0.65 : 0.28)) beats = [pick(RHYTHM, seed)];

    if (beats.length) {
      const total = beats.reduce((a, b) => a + b);
      const width = Math.min(face.length - 0.14, Math.max(shop ? 1.62 : 0, total * (road ? 0.98 : 0.88)));
      const free = face.length - width;
      const sign = hash01(`${seed}:side`) > 0.5 ? 1 : -1;
      const offset = shop || free < 0.85 ? 0 : sign * (free / 2 - 0.12);
      let cursor = offset - width / 2;
      for (const [i, beat] of beats.entries()) {
        const span = width * beat / total;
        front.bays.push({ width: span, offset: cursor + span / 2, seed: `${seed}:${i}`, shop });
        cursor += span;
      }
      front.spare = offset ? along(face, -sign * (width / 2 + 0.06), free - 0.22) : undefined;
      const buildings = neighbour ? [house, neighbour] : [house];
      if (!buildings.some(h => cuts.has(h))) {
        const tx = Math.cos(face.yaw), tz = -Math.sin(face.yaw);
        const depth = Math.min(0.72 + hash01(`${seed}:depth`) * 0.24,
          ...buildings.map(h => 0.44 * (Math.abs(tx) > 0.5 ? h.width : h.depth)));
        front.recess = depth;
        for (const h of buildings) {
          const half = (Math.abs(tx) > 0.5 ? h.depth : h.width) / 2;
          const middle = offset + (face.x - h.x) * tx + (face.z - h.z) * tz;
          const from = Math.max(-half, middle - width / 2), to = Math.min(half, middle + width / 2);
          if (to > from) cuts.set(h, { yaw: face.yaw, from, to, depth });
        }
      }
    }
    const spare = front.spare;
    if (!spare || spare.length < 1.14) continue;
    const style = hash01(`${seed}:door`);
    if (spare.length > 1.72 && (sakka ? right && at === 1 : style < (road ? 0.25 : 0.016))) front.portal = 'cycle';
    else if (style < 0.22 || (road || sakka) && (spare.length < 1.6 || style < 0.66)) front.portal = 'gate';
    else if (road || sakka) front.portal = 'shutter';
    else if (spare.length > 1.6 && style < 0.29) front.portal = 'shutter';
  }
  return { facades, cuts, fronts, paint };
}
