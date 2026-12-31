import { getGhat, ghats } from '../data/ghats';
import type { Ghat, GhatId } from '../data/ghats';

export const GHAT_LENGTH = 28;
export const ROUTE_LENGTH = ghats.length * GHAT_LENGTH;
export const PLAYER_RADIUS = 0.28;
export const RIVER_EDGE = 13.8;
export function sandEdge(z: number): number {
  return 169 + Math.sin(z * 0.012) * 8.5 + Math.sin(z * 0.028 + 1.4) * 3.8;
}
export const CITY_EDGE = -39;
export const GALI_EDGE = -96;
/** The Ring Road's footpath runs behind the last lanes; its railing is as far inland as anyone walks. */
export const WALK_EDGE = -99.15;
export const STEP_RISE = 0.18;
export const LOWER_TREAD = 0.72;
export const UPPER_TREAD = 0.85;
export const UPPER_RISE = 0.2;
export const STAIR_RUN = 0.85;

export interface Solid {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  /** A tread or platform low enough to walk up onto without jumping. */
  step?: boolean;
  /** Only actual contact fires this, never a clearance, placement or path query. */
  impact?: (x: number, z: number, speed: number) => void;
}

export interface WalkStep { x: number; z: number; hit?: Solid }
/** The tallest riser a walker climbs without jumping. */
export const STEP_UP = 0.25;
/**
 * A strip of ground running the length of a slice. `nose` marks a step of the flight between a terrace and the lanes,
 * with the edge that stands proud: `to` when the step climbs inland, `from` when it drops inland.
 */
export interface SurfaceBand { from: number; to: number; height: number; nose?: 'from' | 'to' }
export interface SurfaceSlice { start: number; end: number; height: number }

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function ghatAt(z: number): Ghat {
  return ghats[clamp(Math.floor(-z / GHAT_LENGTH), 0, ghats.length - 1)];
}

export function ghatCenter(ghat: Ghat): number {
  return -(ghat.index + 0.5) * GHAT_LENGTH;
}

// shoreX runs for nearly every height query, so the ghat boundaries are tabulated once.
const SHORE_BOUNDARY = Array.from({ length: ghats.length + 2 }, (_, i) => Math.sin(i * 0.13) * 7 + Math.sin(i * 0.31) * 1.4);

export function shoreX(z: number): number {
  const along = clamp(-z / GHAT_LENGTH, 0, ghats.length);
  const index = Math.floor(along);
  const t = along - index;
  return SHORE_BOUNDARY[index] * (1 - t) + SHORE_BOUNDARY[index + 1] * t;
}

const sliceCache: SurfaceSlice[][] = [];

/** Cached per ghat; callers must treat the result as read-only. */
export function surfaceSlices(index: number): readonly SurfaceSlice[] {
  const cached = sliceCache[index];
  if (cached) return cached;
  const current = ghats[index].appearance.level;
  const next = index === ghats.length - 1 ? current : ghats[index + 1].appearance.level;
  const count = Math.abs(next - current);
  const start = -index * GHAT_LENGTH;
  const transition = GHAT_LENGTH - count * STAIR_RUN;
  const slices: SurfaceSlice[] = [{ start, end: start - transition, height: 1.8 + current * STEP_RISE }];
  for (let step = 1; step <= count; step++) {
    slices.push({
      start: start - transition - (step - 1) * STAIR_RUN,
      end: start - transition - step * STAIR_RUN,
      height: 1.8 + (current + Math.sign(next - current) * step) * STEP_RISE,
    });
  }
  sliceCache[index] = slices;
  return slices;
}

export function promenadeHeight(z: number): number {
  const slices = surfaceSlices(ghatAt(z).index);
  for (let i = 0; i < slices.length; i++) if (z > slices[i].end) return slices[i].height;
  return slices[slices.length - 1].height;
}

export function upperTerraceEdge(index: number): number {
  const profile = ghats[index].appearance;
  return profile.walkFrom - profile.upperSteps * profile.upperTread;
}

export function upperTerraceHeight(z: number): number {
  return promenadeHeight(z) + ghatAt(z).appearance.upperSteps * UPPER_RISE;
}

/** The old city behind the ghats stands on one level, so every lane meets the next without a step. */
export const CITY_LEVEL = 5.4;
/** Every flight between a ghat's terrace and the lanes has arrived at the lanes' level by here. */
export const CITY_STEPS_END = CITY_EDGE - 0.5;
const CITY_RISE = 0.2;
const CITY_TREAD = 1.3;

/** Where a ghat's terrace may start to step towards the lanes: behind its temples, palaces and side houses. */
export function cityStepsFrom(index: number): number {
  return upperTerraceEdge(index) - ghats[index].appearance.setback - 10.6;
}

/** The flight joining a terrace at `terrace` to the lanes, up or down, packed against the lanes' end. */
export function cityFlight(terrace: number, index: number): { count: number; tread: number; drop: number } {
  const drop = CITY_LEVEL - terrace;
  const count = Math.ceil(Math.abs(drop) / CITY_RISE - 1e-6);
  return { count, tread: count ? Math.min(CITY_TREAD, (cityStepsFrom(index) - CITY_STEPS_END) / count) : 0, drop };
}

/** The ground behind a ghat's upper steps: its terrace, then the flight, then the lanes' one level. */
function behindTerrace(localX: number, terrace: number, index: number): number {
  if (localX <= CITY_STEPS_END) return CITY_LEVEL;
  const { count, tread, drop } = cityFlight(terrace, index);
  if (!count) return terrace;
  const step = Math.floor((localX - CITY_STEPS_END) / tread);
  return step >= count ? terrace : CITY_LEVEL - drop * step / count;
}

export function surfaceBands(height: number, index: number): SurfaceBand[] {
  const profile = ghats[index].appearance;
  const terrace = height + profile.upperSteps * UPPER_RISE;
  const flight = cityFlight(terrace, index);
  const bands: SurfaceBand[] = [
    { from: GALI_EDGE, to: CITY_STEPS_END, height: CITY_LEVEL },
    {
      from: CITY_STEPS_END + flight.count * flight.tread, to: upperTerraceEdge(index), height: terrace,
      ...flight.drop < 0 && flight.count ? { nose: 'from' as const } : {},
    },
    { from: profile.walkFrom, to: profile.walkTo, height },
  ];
  // Each step's proud edge faces down the flight: towards the terrace when the lanes stand higher, inland when lower.
  for (let i = 0; i < flight.count; i++) {
    bands.push({
      from: CITY_STEPS_END + i * flight.tread, to: CITY_STEPS_END + (i + 1) * flight.tread,
      height: CITY_LEVEL - flight.drop * i / flight.count,
      ...flight.drop > 0 ? { nose: 'to' as const } : i > 0 ? { nose: 'from' as const } : {},
    });
  }
  for (let i = 0; i < profile.upperSteps; i++) {
    bands.push({ from: profile.walkFrom - (i + 1) * profile.upperTread, to: profile.walkFrom - i * profile.upperTread, height: height + (i + 1) * UPPER_RISE });
  }
  const lowerSteps = Math.max(1, Math.ceil((height - 0.18) / STEP_RISE - 1e-6));
  const lowerTread = (RIVER_EDGE - profile.walkTo) / lowerSteps;
  for (let i = 0; i < lowerSteps; i++) {
    bands.push({ from: profile.walkTo + i * lowerTread, to: profile.walkTo + (i + 1) * lowerTread, height: Math.max(0.18, height - (i + 1) * STEP_RISE) });
  }
  return bands;
}

export function groundAt(x: number, z: number): number {
  const localX = x - shoreX(z);
  const height = promenadeHeight(z);
  const ghat = ghatAt(z);
  const profile = ghat.appearance;
  if (localX < profile.walkFrom) {
    const step = Math.floor((profile.walkFrom - localX) / profile.upperTread) + 1;
    if (step < profile.upperSteps) return height + step * UPPER_RISE;
    return behindTerrace(localX, height + profile.upperSteps * UPPER_RISE, ghat.index);
  }
  if (localX > profile.walkTo) {
    const count = Math.max(1, Math.ceil((height - 0.18) / STEP_RISE - 1e-6));
    const tread = (RIVER_EDGE - profile.walkTo) / count;
    const step = Math.min(count, Math.floor((localX - profile.walkTo) / tread) + 1);
    return Math.max(0.18, height - step * STEP_RISE);
  }
  return height;
}

export function spawnAt(id: GhatId): { x: number; y: number; z: number } {
  const z = ghatCenter(getGhat(id)) + 5;
  const x = shoreX(z) - 0.7;
  return { x, y: groundAt(x, z), z };
}

export function insideSolid(x: number, z: number, solid: Solid, radius = PLAYER_RADIUS): boolean {
  return x > solid.minX - radius && x < solid.maxX + radius
    && z > solid.minZ - radius && z < solid.maxZ + radius;
}

/** Whether a solid is in the way of a body standing at `feet`; a step no higher than a riser is not. */
export function blocksBody(solid: Solid, feet: number, clearance = 1.72): boolean {
  return feet + clearance > solid.minY && feet + 0.035 < solid.maxY && !(solid.step === true && solid.maxY - feet <= STEP_UP);
}

export function resolveWalk(
  x: number, z: number, dx: number, dz: number, solids: readonly Solid[],
  feetY?: number,
): WalkStep {
  if (![x, z, dx, dz].every(Number.isFinite)) throw new Error('Walking coordinates must be finite.');
  // Small swept steps prevent tunnelling through stalls and keep every riser climbable.
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12));
  let nx = x;
  let nz = z;
  let hit: Solid | undefined;
  const allowed = (tx: number, tz: number) => {
    const local = tx - shoreX(tz);
    const height = groundAt(tx, tz);
    const feet = Math.max(height, feetY ?? height);
    if (tz > -0.6 || tz < -ROUTE_LENGTH + 0.6 || local < WALK_EDGE + PLAYER_RADIUS || local > RIVER_EDGE - PLAYER_RADIUS
      || height - (feetY ?? groundAt(nx, nz)) > 0.25) return false;
    const obstacle = solids.find(solid => blocksBody(solid, feet) && insideSolid(tx, tz, solid));
    if (obstacle) hit ??= obstacle;
    return !obstacle;
  };
  for (let i = 0; i < steps; i++) {
    if (dx && allowed(nx + dx / steps, nz)) nx += dx / steps;
    if (dz && allowed(nx, nz + dz / steps)) nz += dz / steps;
  }
  return { x: nx, z: nz, hit };
}

export function surfaceName(x: number, z: number): string {
  const local = x - shoreX(z);
  const ghat = ghatAt(z);
  if (local < GALI_EDGE) return 'Ring Road footpath';
  if (local <= CITY_STEPS_END) return 'Old city lanes';
  if (local < upperTerraceEdge(ghat.index)) {
    const flight = cityFlight(upperTerraceHeight(z), ghat.index);
    return local < CITY_STEPS_END + flight.count * flight.tread ? 'Lane steps' : 'Upper terrace';
  }
  if (local < ghat.appearance.walkFrom) return 'City-side steps';
  if (local > ghat.appearance.walkTo) return 'River steps';
  return 'Riverfront walk';
}
