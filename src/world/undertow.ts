import { MathUtils } from 'three';
import type { BoatBody } from './boatMath';
import { WHIRLPOOL_GATES } from './navik';
import { SUNK_DEPTH } from './pearlMath';
import type { Thread } from './threadGame';
import { ferryRuns, SailRig } from './voyage';
import type { Crossing } from './voyage';

const { clamp, lerp, radToDeg, smoothstep } = MathUtils;
const RADIUS = 14.5;
const HOLD = 1.35;
const PLUNGE = 2.5;
const CROSSING = 22;
const SURFACE = 2.6;
const SWEEP = 3.8;
const FOUNDER = 4.6;

type Phase = 'sailing' | 'diving' | 'under' | 'rising' | 'caught' | 'sinking' | 'lost';
export interface Eddy { x: number; z: number; radius: number; side: 'left' | 'right' }
export interface UndertowView {
  phase: Phase;
  ahead: number;
  depth: number;
  hull: number;
  /** Direction of apparent airflow and yard normal, in degrees from the bow. */
  wind: number;
  trim: number;
  power: number;
}

/** The diamond is below the eye. Keep the current alive until both the
 * checkpoint has advanced and the stern has passed the outer ring. */
export class Undertow {
  readonly lift = { y: 0, pitch: 0, roll: 0 };
  readonly eddies: Eddy[];
  readonly crossings: Crossing[];
  private readonly sail = new SailRig();
  phase: Phase = 'sailing';
  private next = 0;
  private time = 0;
  private held = 0;
  private spent = false;
  private from = { x: 0, z: 0, yaw: 0, y: 0, pitch: 0, roll: 0 };

  constructor(readonly body: BoatBody, course: readonly Thread[], count: number) {
    this.eddies = WHIRLPOOL_GATES.map(i => {
      const { x, z } = course[i];
      const left = x > course[i - 1].x;
      return { x, z, radius: RADIUS, side: left ? 'left' : 'right' };
    });
    this.next = WHIRLPOOL_GATES.filter(i => i < count).length;
    this.crossings = ferryRuns(course, count);
    body.sail = this.sail;
    this.sail.advance(body, 0, 0);
  }

  get eye(): Eddy | undefined { return this.eddies[this.next]; }
  get hull() { return this.sail.hull; }
  get caught() { return this.phase === 'caught' || this.phase === 'sinking' || this.phase === 'lost'; }
  get sinkProgress() { return this.caught ? Math.min(1, this.time / (this.hull ? SWEEP : FOUNDER)) : 0; }
  blocks(count: number) {
    return this.caught || WHIRLPOOL_GATES.some(i => i === count && (this.phase !== 'under' || i !== WHIRLPOOL_GATES[this.next]));
  }

  get view(): UndertowView {
    const { eye, body, phase, sail } = this;
    return {
      phase, ahead: eye ? eye.z - body.z : 0, depth: -this.lift.y,
      hull: sail.hull, wind: radToDeg(sail.wind), trim: radToDeg(sail.trim), power: sail.power,
    };
  }

  release() {
    this.held = 0;
    this.spent = false;
  }

  private touches(eye: Eddy) {
    // Project onto the same rounded hull centreline as the river solver.
    const { x, z, yaw, specs } = this.body;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const half = (specs.length - specs.beam) / 2;
    const along = clamp((eye.x - x) * fx + (eye.z - z) * fz, -half, half);
    return Math.hypot(x + along * fx - eye.x, z + along * fz - eye.z) < eye.radius + specs.beam / 2;
  }

  advance(dt: number, down: boolean, count: number, trimInput = 0) {
    const { body, eye, lift } = this;
    if (dt <= 0) return;
    for (const crossing of this.crossings) crossing.advance(dt, body.z);
    if (this.phase === 'lost') return;
    this.time += dt;
    if (!this.caught) {
      this.sail.advance(body, dt, trimInput);
      const list = (3 - this.hull) * 0.087 * this.sail.listSide;
      const heel = -this.sail.leeway * Math.max(0, body.throttle) * 0.24;
      lift.roll = lerp(lift.roll, list + heel, 1 - Math.exp(-dt * 2.8));
      if (this.hull === 0) this.stop('sinking');
      else if (eye) this.cross(eye, dt, down, count);
    }
    if (this.caught) this.founder(eye);
    body.submerged = lift.y < -3;
  }

  private cross(eye: Eddy, dt: number, down: boolean, count: number) {
    const { body, lift } = this;
    const ahead = eye.z - body.z;
    const clear = body.specs.length / 2 + eye.radius + 1;
    const passed = count > WHIRLPOOL_GATES[this.next];
    if (!down) this.release();
    else if (!this.spent && this.phase === 'sailing' && !passed) {
      this.held = body.vz > 0.25 ? this.held + dt : 0;
      if (this.held >= HOLD) {
        this.phase = 'diving';
        this.spent = true;
        this.time = 0;
      }
    }
    if (this.phase === 'diving') {
      const u = smoothstep(this.time, 0, PLUNGE);
      lift.y = -SUNK_DEPTH * u;
      lift.pitch = 0.32 * Math.sin(Math.PI * u);
      if (u === 1) this.phase = 'under';
    }
    if (this.phase === 'under' && (ahead < -clear || this.time >= CROSSING)) {
      this.phase = 'rising';
      this.time = 0;
    }
    if (this.phase === 'rising') {
      const u = smoothstep(this.time, 0, SURFACE);
      lift.y = -SUNK_DEPTH * (1 - u);
      lift.pitch = -0.27 * Math.sin(Math.PI * u);
      if (u === 1) this.phase = 'sailing';
    }
    if (lift.y > -3 && this.touches(eye)) this.stop('caught');
    else if (this.phase === 'sailing' && passed && ahead < -clear) this.next++;
  }

  private stop(phase: 'caught' | 'sinking') {
    const { body, lift } = this;
    this.from = { x: body.x, z: body.z, yaw: body.yaw, ...lift };
    this.phase = phase;
    this.time = 0;
    this.sail.power = this.sail.drive = this.sail.leeway = 0;
    body.vx = body.vz = body.omega = 0;
  }

  private founder(eye?: Eddy) {
    const { body, from, lift } = this;
    const swept = this.phase === 'caught' && eye;
    const u = smoothstep(this.sinkProgress, 0, 1);
    if (swept) {
      const dx = from.x - swept.x, dz = from.z - swept.z;
      // The current takes the bow broadside first. Bank into the eye, then
      // let the keel drop as the spiral tightens under the stern.
      const tangent = Math.atan2(-dx, -dz) - 1.19 - from.yaw;
      const turn = Math.atan2(Math.sin(tangent), Math.cos(tangent));
      const angle = u * (1.86 + 2.4 * u);
      const bank = smoothstep(u, 0, 0.38);
      const plunge = smoothstep(u, 0.42, 0.98);
      body.x = swept.x + (1 - u) * (dx * Math.cos(angle) + dz * Math.sin(angle));
      body.z = swept.z + (1 - u) * (dz * Math.cos(angle) - dx * Math.sin(angle));
      body.yaw = from.yaw + turn * bank + angle + 0.68 * plunge;
      lift.roll = lerp(from.roll, -0.49, bank) - 0.46 * plunge;
      lift.pitch = lerp(from.pitch, 0.14, bank) + 0.64 * plunge;
      lift.y = lerp(from.y, -SUNK_DEPTH, u ** 3);
    } else {
      lift.roll = lerp(from.roll, this.sail.listSide * 1.28, smoothstep(u, 0, 0.8));
      lift.pitch = lerp(from.pitch, 0.62, u);
      lift.y = lerp(from.y, -SUNK_DEPTH, u * (0.34 + 0.66 * u));
    }
    if (u === 1) this.phase = 'lost';
  }

  dispose() {
    if (this.body.sail === this.sail) {
      delete this.body.sail;
      this.body.submerged = false;
      this.lift.y = this.lift.pitch = this.lift.roll = 0;
    }
  }
}
