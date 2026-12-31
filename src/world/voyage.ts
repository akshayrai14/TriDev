import { MathUtils } from 'three';
import { blendAngle, createBoatBody, isShip } from './boatMath';
import type { BoatBody, BoatContact } from './boatMath';
import { WHIRLPOOL_GATES } from './navik';
import type { Thread } from './threadGame';
import { windAt } from './waterMath';

const { clamp, degToRad } = MathUtils;
const BRACE_LIMIT = degToRad(55);
const BRACE_RATE = degToRad(38);

/** A square sail's normal and the apparent airflow both point downwind.
 * Angles are relative to the bow, in radians, positive towards local +X. */
export class SailRig {
  wind = 0;
  trim = 0;
  power = 0;
  drive = 0;
  leeway = 0;
  hull = 3;
  listSide = 1;
  readonly breaches: { side: number; z: number }[] = [];
  private clock = 0;
  private readonly breeze = { x: 0, z: 0 };
  private readonly strikes = new Map<BoatBody, number>();

  /** The solver can see a rubbing hull 120 times a second. Re-arm that
   * particular hull only after clear water, not merely a solver rebound. */
  contact(body: BoatBody, other: BoatBody, point: BoatContact, closing: number, time: number) {
    if (body.anchored || !isShip(other.kind) || this.breaches.length >= 3) return;
    const last = this.strikes.get(other);
    if (last !== undefined && time - last < 1.25) {
      this.strikes.set(other, time);
      return;
    }
    if (closing < 0.85) return;
    this.strikes.set(other, time);
    const dx = point.x - body.x, dz = point.z - body.z;
    const fx = Math.sin(body.yaw), fz = Math.cos(body.yaw);
    const side = Math.sign(dx * fz - dz * fx) || 1;
    this.breaches.push({ side, z: clamp(dx * fx + dz * fz, -12, 12) });
    this.listSide = -side;
  }

  advance(body: BoatBody, dt: number, brace: number) {
    this.hull = 3 - this.breaches.length;
    this.clock += dt;
    this.trim = clamp(this.trim + clamp(brace, -1, 1) * BRACE_RATE * dt, -BRACE_LIMIT, BRACE_LIMIT);
    // At mast height the evening wind follows the channel; the same gusts
    // that disturb the river veer it across the deck.
    const air = windAt(body.x, body.z, this.clock, this.breeze);
    const x = (air.x - 0.48) * 19 + 3.8 * Math.cos(this.clock * 0.18 - 0.5) - body.vx;
    const z = 13.35 + (air.z + 0.35) * 10 - body.vz;
    const fx = Math.sin(body.yaw), fz = Math.cos(body.yaw);
    const along = x * fx + z * fz;
    const across = x * fz - z * fx;
    this.wind = Math.atan2(across, along);
    const c = Math.cos(this.trim), s = Math.sin(this.trim);
    const normal = along * c + across * s;
    // Pressure varies with the square of airspeed normal to the cloth.
    // The keel sheds most, but not all, of the sideways component.
    this.power = body.submerged || !this.hull ? 0 : clamp(normal / 12, 0, 1) ** 2;
    this.drive = this.power * 2.05 * c * (1 - (3 - this.hull) * 0.065);
    this.leeway = body.submerged ? 0 : this.power * 0.56 * s + across * Math.abs(across) * 0.0015;
  }
}

/** Double-ended river ferries change propeller direction, not position or
 * heading, at the ends of their runs. The ordinary hull solver does the rest. */
export class Crossing {
  readonly body: BoatBody;
  private readonly axis: number;
  private direction = 1;

  constructor(index: number, private readonly x: number, private readonly z: number, offset: number,
    private delay: number, private readonly startZ: number) {
    this.axis = -Math.sign(offset);
    const body = this.body = createBoatBody(`night-ferry-${index}`, 'cruise', x + offset, z, this.axis * Math.PI / 2);
    body.specs = { ...body.specs, length: 15, beam: 4.6, mass: 13000, thrust: 23000 };
    body.doubleEnded = true;
  }

  advance(dt: number, captainZ: number) {
    const { body, axis } = this;
    if (body.anchored) {
      if (captainZ < this.startZ) return;
      this.delay -= dt;
      if (this.delay > 0) return;
      body.anchored = false;
    }
    if ((body.x - this.x) * axis * this.direction > 33) this.direction *= -1;
    const desired = axis * Math.PI / 2 + clamp((body.z - this.z) * axis * this.direction * 0.095, -0.4, 0.4);
    const error = blendAngle(body.yaw, desired, 1) - body.yaw;
    body.steer = clamp((body.omega - error) * 5, -1, 1) * (body.vx * axis < -0.15 ? -1 : 1);
    body.throttle = this.direction * 0.6;
  }
}

export function ferryRuns(course: readonly Thread[], count: number) {
  const runs: Crossing[] = [];
  const [first, last] = WHIRLPOOL_GATES;
  const gate = course[first - 1];
  const add = (x: number, z: number, offset: number, delay = 0, startZ = -Infinity) =>
    runs.push(new Crossing(runs.length, x, z, offset, delay, startZ));
  if (count < first) {
    add(gate.x, gate.z - 12, 34, 4);
    add(gate.x, gate.z + 10, -3);
    add(gate.x, gate.z + 19, -34, 9.5);
    add(gate.x, gate.z + 42, 34, 14);
  } else if (count <= last) {
    const next = course[count === first ? first : last];
    // Start the crossing upstream of the spin, clear of the respawned bow.
    add(next.x, next.z - 33, -34);
  }
  if (count <= first) {
    const start = course[first].z + 23;
    add(gate.x, course[last].z - 73, -34, 2, start);
    add(gate.x, course[last].z - 49, 4, 0, start - 6);
  }
  return runs;
}
