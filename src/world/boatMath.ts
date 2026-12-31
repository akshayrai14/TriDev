import * as THREE from 'three';
import { ghats } from '../data/ghats';
import type { GhatId } from '../data/ghats';
import { ghatAt, ghatCenter, groundAt, RIVER_EDGE, ROUTE_LENGTH, shoreX } from './ghatMath';
import { sandEdge, sandHeight, WATER_LEVEL, WaveField, windAt } from './waterMath';
import { seededRandom } from './math';
import { FOOT_OFFSET, SAND_DRY_OFFSET, landRegion } from './landMath';
import type { LandRegion } from './landMath';
import type { SailRig } from './voyage';

export type BoatKind = 'rowing' | 'motor' | 'cruise' | 'galleon';
/** Big hulls that are boarded by rope ladder from the water, never from a ghat. */
export type ShipKind = Extract<BoatKind, 'cruise' | 'galleon'>;
export type HireBoatKind = Exclude<BoatKind, ShipKind>;
export type BoatId = `${GhatId}-${HireBoatKind}`;
export const isShip = (kind: BoatKind): kind is ShipKind => kind === 'cruise' || kind === 'galleon';
export const BOARD_DISTANCE = 3.7;
export const BOAT_HEADING_AT_DOCK = Math.PI / 2;
export const PASSENGER_SEAT = new THREE.Vector3(0, -0.30, -1.42);
export const BOATMAN_SEAT = new THREE.Vector3(0, 0.55, 1.42);
export const DECK_WALK_X = 0.54;
export const DECK_WALK_Y = 0.434;
const FIXED_STEP = 1 / 120;

export interface BoatDock {
  id: BoatId;
  ghat: GhatId;
  kind: HireBoatKind;
  ghatName: string;
  boatman: string;
  index: number;
  x: number;
  z: number;
  landing: { x: number; y: number; z: number };
}
export interface NearbyBoat {
  id: BoatId;
  kind: HireBoatKind;
  ghatName: string;
  boatman: string;
  distance: number;
  region: LandRegion;
}
export interface BoatInput { throttle: number; steer: number }
export interface BoatSpecs { mass: number; length: number; beam: number; thrust: number; draft: number; drag: number }
export const boatSpecs: Record<BoatKind, BoatSpecs> = {
  rowing: { mass: 440, length: 6.5, beam: 2.1, thrust: 345, draft: 0.30, drag: 1.08 },
  motor: { mass: 650, length: 6.5, beam: 2.1, thrust: 3100, draft: 0.36, drag: 0.92 },
  cruise: { mass: 24000, length: 26, beam: 8.2, thrust: 38000, draft: 0.85, drag: 0.87 },
  galleon: { mass: 120000, length: 31, beam: 8.6, thrust: 150000, draft: 1.3, drag: 0.8 },
};
const names = ['Mohan', 'Ravi', 'Deepak', 'Sohan', 'Arun', 'Kishan'] as const;
export const boatDocks: readonly BoatDock[] = ghats.filter(ghat => !ghat.quiet).flatMap(ghat => {
  const kinds: HireBoatKind[] = ghat.id === 'assi' ? ['motor', 'rowing']
    : [ghat.id === 'ganga-mahal-south' || seededRandom(ghat.index * 913 + 772)() < 0.52 ? 'rowing' : 'motor'];
  return kinds.map((kind, i) => {
    const z = ghatCenter(ghat) + (i === 0 ? 5 : -8);
    const shore = shoreX(z);
    const landingX = shore + RIVER_EDGE - 1.35;
    return {
      id: `${ghat.id}-${kind}` as BoatId, ghat: ghat.id, kind, ghatName: ghat.name,
      boatman: names[(ghat.index + i) % names.length], index: ghat.index,
      x: shore + RIVER_EDGE + 3.65, z,
      landing: { x: landingX, y: groundAt(landingX, z) + 0.016, z },
    };
  });
});

export function blendAngle(from: number, to: number, amount: number): number {
  return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * amount;
}

export interface BoatBody {
  id: string;
  kind: BoatKind;
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  omega: number;
  anchored: boolean;
  submerged?: boolean;
  sail?: SailRig;
  doubleEnded?: boolean;
  interactive: boolean;
  dock: BoatDock | null;
  specs: BoatSpecs;
  grounding: number;
  throttle: number;
  steer: number;
  stroke: number;
  travelled: number;
  collisions: number;
  impact: number;
  pushOff: number;
}

export function createBoatBody(
  id: string, kind: BoatKind, x: number, z: number, yaw = BOAT_HEADING_AT_DOCK, dock: BoatDock | null = null,
): BoatBody {
  return {
    id, kind, x, z, yaw, dock, specs: boatSpecs[kind], vx: 0, vz: 0, omega: 0,
    anchored: true, interactive: dock !== null, grounding: 0, throttle: 0, steer: 0,
    stroke: 0, travelled: 0, collisions: 0, impact: 0, pushOff: 0,
  };
}

export function boatSpeed(body: BoatBody): number {
  return Math.hypot(body.vx, body.vz);
}

export function nearestBoat(position: { x: number; y: number; z: number }, boats: readonly BoatBody[]): NearbyBoat | null {
  let result: NearbyBoat | null = null;
  for (const boat of boats) {
    if (!boat.dock || !boat.anchored) continue;
    const access = boatAccess(boat, nearestScratch);
    if (!access || landRegion(position.x, position.z) !== access.region || Math.abs(position.y - access.landing.y) > 0.75) continue;
    const distance = Math.hypot(position.x - access.landing.x, position.z - access.landing.z);
    if (distance > BOARD_DISTANCE) continue;
    if (!result || distance < result.distance) {
      result = {
        id: boat.dock.id, kind: boat.dock.kind, ghatName: ghatAt(boat.z).name,
        boatman: boat.dock.boatman, distance: Math.max(0, distance), region: access.region,
      };
    }
  }
  return result;
}

export interface BoatAccess { landing: THREE.Vector3; entry: THREE.Vector3; region: LandRegion }
export interface BathingArea {
  id: string; x: number; z: number; length: number; beam: number;
  bathers?: readonly { x: number; z: number }[];
}

const ACCESS_ALONG = [-2.1, -0.62, 0.62, 2.1];
const nearestScratch: BoatAccess = { landing: new THREE.Vector3(), entry: new THREE.Vector3(), region: 'ghats' };

/**
 * Where a moored boat can be boarded from, or null while it drifts. Hot paths
 * pass `out` to reuse one result; without it a fresh object is returned that
 * the caller may keep.
 */
export function boatAccess(body: BoatBody, out?: BoatAccess): BoatAccess | null {
  if (boatSpeed(body) > 0.65 || Math.abs(body.omega) > 0.22 || isShip(body.kind)) return null;
  let region: LandRegion | null = null;
  let nearest = Infinity;
  let landingX = 0;
  let landingY = 0;
  let landingZ = 0;
  let entryX = 0;
  let entryZ = 0;
  const sin = Math.sin(body.yaw);
  const cos = Math.cos(body.yaw);
  for (const along of ACCESS_ALONG) for (let side = -1; side <= 1; side += 2) {
    const across = side * DECK_WALK_X;
    const x = body.x + sin * along + cos * across;
    const z = body.z + cos * along - sin * across;
    if (z > -1 || z < -ROUTE_LENGTH + 1) continue;
    const bankX = shoreX(z) + RIVER_EDGE - 1.0;
    const distance = x - bankX;
    if (!ghatAt(z).quiet && distance >= 0 && distance < 3.05 && distance < nearest) {
      nearest = distance;
      region = 'ghats';
      landingX = bankX;
      landingY = groundAt(bankX, z) + 0.016;
      landingZ = z;
      entryX = across;
      entryZ = along;
    }
    const sandX = Math.max(sandEdge(z) + SAND_DRY_OFFSET + 0.4, x + 0.8);
    const sandDistance = sandX - x;
    if (body.grounding > 0.5 && sandDistance >= 0 && sandDistance < 5.6 && sandDistance < nearest) {
      nearest = sandDistance;
      region = 'sand';
      landingX = sandX;
      landingY = sandHeight(sandX, z) + FOOT_OFFSET;
      landingZ = z;
      entryX = across;
      entryZ = along;
    }
  }
  if (!region) return null;
  const access = out ?? { landing: new THREE.Vector3(), entry: new THREE.Vector3(), region };
  access.landing.set(landingX, landingY, landingZ);
  access.entry.set(entryX, DECK_WALK_Y, entryZ);
  access.region = region;
  return access;
}

export function boatLanding(body: BoatBody): THREE.Vector3 | null {
  return boatAccess(body)?.landing ?? null;
}

export interface BoatContact { nx: number; nz: number; depth: number; x: number; z: number }

/**
 * Closest points between the two hull capsules. Pass `out` to reuse one result
 * inside the fixed-step loop, which runs 120 times a second for every boat.
 */
export function boatContact(a: BoatBody, b: BoatBody, out?: BoatContact): BoatContact | null {
  const radius = (a.specs.length + b.specs.length) / 2;
  if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > radius ** 2) return null;
  const halfA = Math.max(0, (a.specs.length - a.specs.beam) / 2);
  const halfB = Math.max(0, (b.specs.length - b.specs.beam) / 2);
  const pxh = Math.sin(a.yaw) * halfA;
  const pzh = Math.cos(a.yaw) * halfA;
  const qxh = Math.sin(b.yaw) * halfB;
  const qzh = Math.cos(b.yaw) * halfB;
  const pax = a.x - pxh;
  const paz = a.z - pzh;
  const qax = b.x - qxh;
  const qaz = b.z - qzh;
  const d1x = a.x + pxh - pax;
  const d1z = a.z + pzh - paz;
  const d2x = b.x + qxh - qax;
  const d2z = b.z + qzh - qaz;
  const rx = pax - qax;
  const rz = paz - qaz;
  const aa = d1x * d1x + d1z * d1z;
  const ee = d2x * d2x + d2z * d2z;
  const bb = d1x * d2x + d1z * d2z;
  const cc = d1x * rx + d1z * rz;
  const ff = d2x * rx + d2z * rz;
  const denominator = aa * ee - bb * bb;
  let s = denominator > 1e-9 ? THREE.MathUtils.clamp((bb * ff - cc * ee) / denominator, 0, 1)
    : ee < 1e-9 && aa > 1e-9 ? THREE.MathUtils.clamp(-cc / aa, 0, 1) : 0;
  let t = ee > 1e-9 ? (bb * s + ff) / ee : 0;
  if (t < 0) { t = 0; s = aa > 1e-9 ? THREE.MathUtils.clamp(-cc / aa, 0, 1) : 0; }
  else if (t > 1) { t = 1; s = aa > 1e-9 ? THREE.MathUtils.clamp((bb - cc) / aa, 0, 1) : 0; }
  const ax = pax + d1x * s;
  const az = paz + d1z * s;
  const bx = qax + d2x * t;
  const bz = qaz + d2z * t;
  const radiusA = a.specs.beam / 2;
  const separation = Math.hypot(ax - bx, az - bz);
  const depth = radiusA + b.specs.beam / 2 - separation;
  if (depth <= 0) return null;
  const fallback = Math.hypot(a.x - b.x, a.z - b.z);
  const nx = separation > 1e-6 ? (ax - bx) / separation : fallback > 1e-6 ? (a.x - b.x) / fallback : 1;
  const nz = separation > 1e-6 ? (az - bz) / separation : fallback > 1e-6 ? (a.z - b.z) / fallback : 0;
  const contact = out ?? { nx: 0, nz: 0, depth: 0, x: 0, z: 0 };
  contact.nx = nx;
  contact.nz = nz;
  contact.depth = depth;
  contact.x = ax - nx * (radiusA - depth * 0.5);
  contact.z = az - nz * (radiusA - depth * 0.5);
  return contact;
}

function inverseInertia(body: BoatBody): number {
  return body.anchored ? 0 : 12 / (body.specs.mass * (body.specs.length ** 2 + body.specs.beam ** 2));
}

/** Returns the closing speed at the contact before the impulse. */
export function resolveBoatContact(a: BoatBody, b: BoatBody, contact: BoatContact): number {
  const ma = a.anchored ? 0 : 1 / a.specs.mass;
  const mb = b.anchored ? 0 : 1 / b.specs.mass;
  if (!ma && !mb) return 0;
  const ia = inverseInertia(a);
  const ib = inverseInertia(b);
  const rax = contact.x - a.x;
  const raz = contact.z - a.z;
  const rbx = contact.x - b.x;
  const rbz = contact.z - b.z;
  const rvx = a.vx + a.omega * raz - b.vx - b.omega * rbz;
  const rvz = a.vz - a.omega * rax - b.vz + b.omega * rbx;
  const vn = rvx * contact.nx + rvz * contact.nz;
  const torqueA = raz * contact.nx - rax * contact.nz;
  const torqueB = rbz * contact.nx - rbx * contact.nz;
  const correction = Math.max(0, contact.depth - 0.003) * 0.88 / (ma + mb);
  a.x += contact.nx * correction * ma;
  a.z += contact.nz * correction * ma;
  b.x -= contact.nx * correction * mb;
  b.z -= contact.nz * correction * mb;
  if (vn >= 0) return 0;
  const restitution = Math.abs(vn) < 0.25 ? 0 : 0.56;
  const impulse = -(1 + restitution) * vn / (ma + mb + torqueA ** 2 * ia + torqueB ** 2 * ib);
  a.vx += contact.nx * impulse * ma;
  a.vz += contact.nz * impulse * ma;
  b.vx -= contact.nx * impulse * mb;
  b.vz -= contact.nz * impulse * mb;
  a.omega += torqueA * impulse * ia;
  b.omega -= torqueB * impulse * ib;
  if (vn < -0.45) {
    a.collisions++;
    b.collisions++;
    a.impact = b.impact = Math.min(1, -vn / 5);
  }
  return -vn;
}

export class RiverPhysics {
  readonly waves = new WaveField();
  readonly boats: BoatBody[] = [];
  private accumulator = 0;
  private time = 0;
  private wakeAt = 0;
  private staticObstacles: BoatBody[] = [];
  private bathingAreas: BoatBody[] = [];
  private bathers: BoatBody[] = [];
  private obstacles: BoatBody[] = [];
  // Reused every step so the simulation does not feed the garbage collector.
  private nearby: BoatBody[] = [];
  private moving: BoatBody[] = [];
  private contact: BoatContact = { nx: 0, nz: 0, depth: 0, x: 0, z: 0 };
  private wind = { x: 0, z: 0 };

  constructor() {
    const bridgeZ = ghatCenter(ghats.find(ghat => ghat.id === 'raj')!) - 11;
    for (let i = 0; i < 8; i++) {
      const pier = createBoatBody(`bridge-pier-${i}`, 'cruise', 3 + i * 31, bridgeZ, 0);
      pier.specs = { ...boatSpecs.cruise, length: 10.6, beam: 4.5 };
      this.staticObstacles.push(pier);
    }
    const templeGhat = ghats.find(ghat => ghat.id === 'scindia')!;
    const templeZ = ghatCenter(templeGhat) + 3.5;
    const temple = createBoatBody('leaning-temple', 'cruise', shoreX(templeZ) + 15.2, templeZ, 0);
    temple.specs = { ...boatSpecs.cruise, length: 4.0, beam: 2.8 };
    this.staticObstacles.push(temple);
    this.obstacles = [...this.staticObstacles];
  }

  setBathingAreas(areas: readonly BathingArea[]): void {
    this.bathingAreas = areas.map(area => {
      if (![area.x, area.z, area.length, area.beam].every(Number.isFinite) || area.beam <= 0 || area.length < area.beam) {
        throw new Error('Bathing-area boundaries must have finite positions and valid dimensions.');
      }
      const barrier = createBoatBody(`bathing-area:${area.id}`, 'rowing', area.x, area.z, 0);
      barrier.specs = { ...boatSpecs.rowing, length: area.length, beam: area.beam };
      return barrier;
    });
    this.bathers = areas.flatMap(area => (area.bathers ?? []).map(({ x, z }, i) => {
      const person = createBoatBody(`bather:${area.id}:${i}`, 'rowing', x, z, 0);
      person.specs = { ...boatSpecs.rowing, length: 0.49, beam: 0.49 };
      return person;
    }));
    this.obstacles = [...this.staticObstacles, ...this.bathingAreas];
  }

  /**
   * Keeps a swimmer out of hulls, bridge piers and the leaning temple. A free
   * hull takes its share of the push by mass, so a swimmer barely moves a
   * boat, and a moving boat shoulders a swimmer aside rather than through them.
   */
  collideSwimmer(swimmer: BoatBody): boolean {
    let touched = false;
    // Boats stay outside the rope; a swimmer can pass between the actual bathers.
    for (let list = 0; list < 3; list++) {
      for (const other of list === 0 ? this.boats : list === 1 ? this.staticObstacles : this.bathers) {
        const contact = boatContact(swimmer, other, this.contact);
        if (!contact) continue;
        touched = true;
        const ms = 1 / swimmer.specs.mass;
        const mo = other.anchored ? 0 : 1 / other.specs.mass;
        const share = ms / (ms + mo);
        swimmer.x += contact.nx * contact.depth * share;
        swimmer.z += contact.nz * contact.depth * share;
        other.x -= contact.nx * contact.depth * (1 - share);
        other.z -= contact.nz * contact.depth * (1 - share);
        const vn = (swimmer.vx - other.vx) * contact.nx + (swimmer.vz - other.vz) * contact.nz;
        if (vn >= 0) continue;
        // Bodies and wet planks barely bounce.
        const impulse = -1.1 * vn / (ms + mo);
        swimmer.vx += contact.nx * impulse * ms;
        swimmer.vz += contact.nz * impulse * ms;
        other.vx -= contact.nx * impulse * mo;
        other.vz -= contact.nz * impulse * mo;
      }
    }
    return touched;
  }

  /**
   * How far along a sight line (0..1) it first passes through a hull above the water, or 1 when clear.
   * Boats are not world solids, so the camera asks here before settling beside a swimmer.
   */
  sightBlocked(ax: number, ay: number, az: number, bx: number, by: number, bz: number, surface: number): number {
    const length = Math.hypot(bx - ax, by - ay, bz - az);
    const steps = Math.max(2, Math.ceil(length / 0.2));
    const midX = (ax + bx) / 2;
    const midZ = (az + bz) / 2;
    let nearest = 1;
    for (const body of this.boats) {
      const half = Math.max(0, (body.specs.length - body.specs.beam) / 2);
      const radius = body.specs.beam / 2;
      if (Math.hypot(body.x - midX, body.z - midZ) > length / 2 + half + radius) continue;
      const top = surface + (body.kind === 'galleon' ? 4.2 : body.kind === 'cruise' ? 2.4 : 1.65);
      const fx = Math.sin(body.yaw);
      const fz = Math.cos(body.yaw);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        if (t >= nearest) break;
        if (ay + (by - ay) * t > top) continue;
        const x = ax + (bx - ax) * t - body.x;
        const z = az + (bz - az) * t - body.z;
        const along = THREE.MathUtils.clamp(x * fx + z * fz, -half, half);
        const dx = x - fx * along;
        const dz = z - fz * along;
        if (dx * dx + dz * dz < radius * radius) {
          nearest = t;
          break;
        }
      }
    }
    return nearest;
  }

  /** The hull, pier or temple covering a point on the river, widened by `margin`. */
  obstacleAt(x: number, z: number, margin = 0): BoatBody | null {
    for (let list = 0; list < 2; list++) {
      for (const body of list === 0 ? this.boats : this.staticObstacles) {
        const half = Math.max(0, (body.specs.length - body.specs.beam) / 2);
        const fx = Math.sin(body.yaw);
        const fz = Math.cos(body.yaw);
        const along = THREE.MathUtils.clamp((x - body.x) * fx + (z - body.z) * fz, -half, half);
        const dx = x - body.x - fx * along;
        const dz = z - body.z - fz * along;
        const reach = body.specs.beam / 2 + margin;
        if (dx * dx + dz * dz < reach * reach) return body;
      }
    }
    return null;
  }

  /** Whether a hull placed here would clear every boat, bridge pier, the temple and the bathing areas by `margin`. */
  hullClear(x: number, z: number, yaw: number, length: number, beam: number, margin = 0, ignoreId: string | null = null): boolean {
    if (![x, z, yaw, length, beam, margin].every(Number.isFinite)) throw new Error('A hull clearance check needs finite values.');
    const probe = createBoatBody('clearance-probe', 'rowing', x, z, yaw);
    probe.specs = { ...probe.specs, length: length + margin * 2, beam: beam + margin * 2 };
    for (let list = 0; list < 2; list++) {
      for (const other of list === 0 ? this.boats : this.obstacles) {
        if (other.id !== ignoreId && boatContact(probe, other, this.contact)) return false;
      }
    }
    return true;
  }

  advance(dt: number, player: { x: number; z: number }, controlledId: string | null, input: BoatInput): void {
    if (!Number.isFinite(dt) || dt < 0 || !Number.isFinite(input.throttle) || !Number.isFinite(input.steer)) {
      throw new Error('Boat controls and simulation time must be finite.');
    }
    this.accumulator += dt;
    const obstacles = this.obstacles;
    const nearby = this.nearby;
    nearby.length = 0;
    for (const body of this.boats) {
      if (Math.hypot(body.x - player.x, body.z - player.z) < 230 || body.id === controlledId || isShip(body.kind)) nearby.push(body);
    }
    while (this.accumulator + 1e-9 >= FIXED_STEP) {
      this.accumulator -= FIXED_STEP;
      this.time += FIXED_STEP;
      this.waves.update(this.time);
      for (const body of nearby) {
        if (body.id === controlledId) this.integrate(body, input.throttle, input.steer);
        else this.integrate(body, body.throttle, body.steer);
      }
      for (let i = 0; i < nearby.length; i++) {
        const a = nearby[i];
        if (!a.anchored) this.bankContact(a);
        if (a.submerged) continue;
        for (let j = i + 1; j < nearby.length; j++) {
          const b = nearby[j];
          if (b.submerged || a.anchored && b.anchored) continue;
          const contact = boatContact(a, b, this.contact);
          if (contact) {
            const closing = resolveBoatContact(a, b, contact);
            a.sail?.contact(a, b, contact, closing, this.time);
            b.sail?.contact(b, a, contact, closing, this.time);
          }
        }
        if (!a.anchored) for (const obstacle of obstacles) {
          const contact = boatContact(a, obstacle, this.contact);
          if (contact) resolveBoatContact(a, obstacle, contact);
        }
      }
    }
    if (this.time - this.wakeAt > 0.22) {
      this.wakeAt = this.time;
      // Up to three moving boats near the player leave a wake, the one being sailed first.
      const moving = this.moving;
      moving.length = 0;
      for (let pass = 0; pass < 2; pass++) for (const body of nearby) {
        if (moving.length >= 3) break;
        if (body.submerged || (body.id === controlledId) !== (pass === 0)) continue;
        if (boatSpeed(body) > 0.55 && Math.hypot(body.x - player.x, body.z - player.z) < 85) moving.push(body);
      }
      for (const body of moving) {
        for (let side = -1; side <= 1; side += 2) {
          const x = body.x - Math.sin(body.yaw) * body.specs.length * 0.43 + Math.cos(body.yaw) * side * body.specs.beam * 0.35;
          const z = body.z - Math.cos(body.yaw) * body.specs.length * 0.43 - Math.sin(body.yaw) * side * body.specs.beam * 0.35;
          this.waves.addWake(x, z, Math.min(0.09, boatSpeed(body) * 0.008 + (body.kind === 'galleon' ? 0.05 : body.kind === 'cruise' ? 0.035 : 0)));
        }
      }
      this.waves.update(this.time);
    }
  }

  private integrate(body: BoatBody, throttle: number, steer: number): void {
    body.throttle = body.anchored ? 0 : THREE.MathUtils.clamp(throttle, -0.6, 1);
    body.steer = body.anchored ? 0 : THREE.MathUtils.clamp(steer, -1, 1);
    body.impact *= Math.exp(-FIXED_STEP * 3.8);
    if (body.anchored) { body.vx = body.vz = body.omega = 0; return; }
    const fx = Math.sin(body.yaw);
    const fz = Math.cos(body.yaw);
    const rx = fz;
    const rz = -fx;
    // The funnel displaces the surface, not the bed below the diving ship.
    const depth = (body.submerged ? WATER_LEVEL : this.waves.height(body.x, body.z)) - sandHeight(body.x, body.z);
    body.grounding = 1 - THREE.MathUtils.smoothstep(depth, 0.01, body.specs.draft + 0.22);
    body.pushOff = Math.max(0, body.pushOff - FIXED_STEP);
    const dragging = body.grounding * (body.pushOff ? 0.12 : 1);
    const wind = windAt(body.x, body.z, this.time, this.wind);
    let currentX = (0.032 + wind.x * 0.045) * (1 - body.grounding);
    let currentZ = (-0.09 + wind.z * 0.04) * (1 - body.grounding);
    if (body.sail && body.submerged) {
      // Below the surface shear the channel runs south towards the ghats.
      currentX = -0.16;
      currentZ = 0.9;
    } else if (!body.submerged && this.waves.vortex.z > 0) {
      const flow = this.waves.vortexFlow(body.x, body.z, this.wind);
      currentX += flow.x;
      currentZ += flow.z;
    }
    const forward = (body.vx - currentX) * fx + (body.vz - currentZ) * fz;
    const lateral = (body.vx - currentX) * rx + (body.vz - currentZ) * rz;
    if (Math.abs(body.throttle) > 0.01 || body.kind === 'rowing' && Math.abs(body.steer) > 0.01) {
      body.stroke += FIXED_STEP * (body.kind === 'rowing' ? 2.7 : 9);
    }
    const stroke = body.kind === 'rowing' ? 0.24 + Math.max(0, Math.cos(body.stroke)) * 1.9 : 1;
    const propeller = 1 - THREE.MathUtils.smoothstep(body.grounding, 0.65, 0.94);
    const sail = body.sail;
    const drive = sail && body.throttle > 0 && !body.submerged ? sail.drive : 1;
    const force = body.specs.thrust / body.specs.mass * body.throttle * stroke * propeller * drive;
    const axialDrag = forward * ((0.12 + Math.abs(forward) * 0.032) * body.specs.drag + dragging * 9.0);
    const sideDrag = lateral * (1.7 + Math.abs(lateral) * 0.11 + dragging * 12.0);
    const side = (sail && !body.submerged ? sail.leeway * Math.max(0, body.throttle) * propeller : 0) - sideDrag;
    body.vx += ((force - axialDrag) * fx + side * rx - (body.pushOff ? 4.6 : 0)) * FIXED_STEP;
    body.vz += ((force - axialDrag) * fz + side * rz) * FIXED_STEP;
    const speed = boatSpeed(body);
    if (speed > 0 && dragging > 0) {
      const friction = Math.max(0, speed - dragging * 0.95 * FIXED_STEP) / speed;
      body.vx *= friction;
      body.vz *= friction;
    }
    const turn = body.kind === 'rowing' ? 0.58 : body.kind === 'galleon' ? 0.075 : body.kind === 'cruise' ? 0.09 : 0.36;
    const rudder = body.kind === 'rowing' ? 0.7 + Math.abs(forward) * 0.25 : Math.min(2.2, Math.abs(forward) * 0.48);
    const turnDirection = forward < -0.15 ? -1 : 1;
    body.omega += (-body.steer * turn * rudder * turnDirection - body.omega * (1.5 + dragging * 4)) * FIXED_STEP;
    body.yaw += body.omega * FIXED_STEP;
    const distance = boatSpeed(body) * FIXED_STEP;
    body.x += body.vx * FIXED_STEP;
    body.z += body.vz * FIXED_STEP;
    body.travelled += distance;
    if (body.grounding > 0.65 && !body.pushOff && boatSpeed(body) < 0.045) body.vx = body.vz = body.omega = 0;
  }

  private bankContact(body: BoatBody): void {
    const half = Math.max(0, (body.specs.length - body.specs.beam) / 2);
    const x = Math.sin(body.yaw) * half;
    const z = Math.cos(body.yaw) * half;
    const radius = body.specs.beam / 2;
    // Both ends are measured before either correction moves the hull.
    const ax = body.x - x;
    const az = body.z - z;
    const bx = body.x + x;
    const bz = body.z + z;
    this.bankEnd(body, ax, az, radius);
    this.bankEnd(body, bx, bz, radius);
  }

  private bankEnd(body: BoatBody, x: number, z: number, radius: number): void {
    const overlap = shoreX(z) + RIVER_EDGE + radius - x;
    if (overlap > 0) {
      body.x += overlap + 0.002;
      if (body.vx < 0) {
        if (body.vx < -0.45) { body.collisions++; body.impact = Math.min(1, -body.vx / 4); }
        body.vx *= -0.4;
        body.omega *= 0.5;
      }
    }
    const edge = z > -1 ? -1 - z - radius : z < -ROUTE_LENGTH + 1 ? -ROUTE_LENGTH + 1 - z + radius : 0;
    if (edge) {
      body.z += edge;
      if (body.vz * edge < 0) body.vz *= -0.35;
    }
  }
}

export type RidePhase = 'boarding' | 'sailing' | 'disembarking';
export interface RideSnapshot {
  boatId: string;
  kind: HireBoatKind;
  boatman: string;
  phase: RidePhase;
  speed: number;
  throttle: number;
  steering: number;
  distance: number;
  grounded: boolean;
  canDisembark: boolean;
  landingRegion: LandRegion | null;
  collisions: number;
  heading: number;
  paused: boolean;
  progress: number;
}
