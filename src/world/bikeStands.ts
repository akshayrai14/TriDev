import type { Ghat, GhatId } from '../data/ghats';
import { BIKE_BODY } from './bikeMath';
import { blocksBody, ghatCenter, GHAT_LENGTH, groundAt, insideSolid, PLAYER_RADIUS, shoreX } from './ghatMath';
import type { Solid } from './ghatMath';
import { CHARACTER_HEIGHT, FOOT_OFFSET, isDryLand } from './landMath';

/** Where a bicycle stands on its stand: the ground under its bottom bracket and the way it faces. */
export interface BikeSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Somewhere a bicycle is never left: a stall's counter, or where E already starts a climb. */
export interface KeepClear {
  x: number;
  z: number;
  r: number;
}

/**
 * The only bicycles in Banaras, one on its stand on each of three riverfront promenades: under the great peepal at
 * Assi, below the fort at Chet Singh and at the foot of the railway bridge at Raj Ghat. Each is an anchor, in metres
 * from the shore line toward the river (`local`) and along the river from the ghat's centre (`along`); the bicycle
 * stands at the nearest clear, level place to it.
 */
export const BIKE_STANDS: Readonly<Partial<Record<GhatId, { local: number; along: number }>>> = {
  assi: { local: -2.65, along: 2 },
  'chet-singh': { local: 0.4, along: -4 },
  raj: { local: 1.5, along: -2.5 },
};

/** The part of a promenade a bicycle may stand on: clear of the planters by its back wall and the edge of the steps. */
const BACK_MARGIN = 2.4;
const STEP_MARGIN = 0.6;
/** How far from its anchor a stand is looked for, and how finely. */
const SEARCH = 9;
const GRID = 0.25;
/** Facing north along the promenade first, then south. */
const FACINGS: readonly number[] = [Math.PI, 0];
/** The tyres' contact points behind and ahead of the bottom bracket, which must stand level. */
const REAR = 0.43;
const FRONT = 0.71;
const LEVEL = 0.04;
/** Where a rider stands to get on, to the bicycle's left, and the clear, flat run ahead to ride off along. */
const MOUNT = 0.62;
const RUN: readonly number[] = [0, 1.5, 3, 4.5, 6];
const FLAT_RUN = 0.05;

/**
 * Where the bicycle of `ghat` stands, or null if the ghat keeps none or nowhere near its anchor will do: on the
 * promenade, level on both tyres, clear of every solid, with room on its left to get on and a clear, flat run ahead,
 * all within the ghat, and nowhere near `keepClear`. The same inputs always give the same spot.
 */
export function standBike(ghat: Ghat, solids: readonly Solid[], keepClear: readonly KeepClear[]): BikeSpot | null {
  const anchor = BIKE_STANDS[ghat.id];
  if (!anchor) return null;
  const center = ghatCenter(ghat);
  const half = GHAT_LENGTH / 2 - 0.5;
  const from = ghat.appearance.walkFrom + BACK_MARGIN;
  const to = ghat.appearance.walkTo - STEP_MARGIN;
  const anchorX = shoreX(center + anchor.along) + anchor.local;
  const reach = SEARCH + Math.max(...RUN) + 2;
  const near = solids.filter(solid => solid.maxX > anchorX - reach && solid.minX < anchorX + reach
    && solid.maxZ > center + anchor.along - reach && solid.minZ < center + anchor.along + reach);
  const clear = (x: number, z: number, feet: number, radius: number, height: number) =>
    !near.some(solid => blocksBody(solid, feet, height) && insideSolid(x, z, solid, radius));
  const kept = (x: number, z: number) => keepClear.some(spot => Math.hypot(spot.x - x, spot.z - z) < spot.r);
  const walkable = (x: number, z: number) => isDryLand(x, z) && Math.abs(z - center) < half
    && clear(x, z, groundAt(x, z) + FOOT_OFFSET, PLAYER_RADIUS, CHARACTER_HEIGHT);

  const candidates: { local: number; along: number; distance: number }[] = [];
  for (let along = anchor.along - SEARCH; along <= anchor.along + SEARCH + 1e-9; along += GRID) {
    for (let local = from; local <= to + 1e-9; local += GRID) {
      const distance = Math.hypot(local - anchor.local, along - anchor.along);
      if (distance <= SEARCH) candidates.push({ local, along, distance });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance || a.along - b.along || a.local - b.local);

  for (const { local, along } of candidates) {
    const z = center + along;
    const x = shoreX(z) + local;
    const y = groundAt(x, z);
    for (const yaw of FACINGS) {
      const ahead = { x: Math.sin(yaw), z: Math.cos(yaw) };
      const left = { x: Math.cos(yaw), z: -Math.sin(yaw) };
      if (!isDryLand(x, z) || kept(x, z)) continue;
      if (Math.abs(groundAt(x - ahead.x * REAR, z - ahead.z * REAR) - groundAt(x + ahead.x * FRONT, z + ahead.z * FRONT)) > LEVEL) continue;
      if (!BIKE_BODY.along.every(a => clear(x + ahead.x * a, z + ahead.z * a, y, BIKE_BODY.radius, BIKE_BODY.parkedHeight))) continue;
      const mountX = x + left.x * MOUNT;
      const mountZ = z + left.z * MOUNT;
      if (kept(mountX, mountZ) || !walkable(mountX, mountZ)) continue;
      if (!RUN.every(d => {
        const px = x + ahead.x * d;
        const pz = z + ahead.z * d;
        return Math.abs(groundAt(px, pz) - y) <= FLAT_RUN && walkable(px, pz);
      })) continue;
      return { x, y, z, yaw };
    }
  }
  return null;
}
