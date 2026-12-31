import { groundAt, RIVER_EDGE, ROUTE_LENGTH, shoreX } from './ghatMath';
import { isDryLand, RUN_SPEED, SAND_DRY_OFFSET, WALK_SPEED } from './landMath';
import { sandEdge, sandHeight, WATER_LEVEL, windAt } from './waterMath';

/** Deeper than this, a wader lifts off the bed and swims. */
export const SWIM_DEPTH = 1.22;
/** Shallower than this, a swimmer finds their feet again. */
export const STAND_DEPTH = 1.05;
/** Water this deep takes a head-first dive safely. */
export const DIVE_DEPTH = 1.8;
/** The traveller's hip pivot, measured up from the soles. */
export const HIP_HEIGHT = 0.85;
/** Hip to the centre of the head along the spine. */
export const HEAD_REACH = 0.66;
/** Hip to the fingertips with the arms stretched overhead. */
export const HAND_REACH = 0.92;
export const SWIMMER_MASS = 72;
export const SWIMMER_LENGTH = 0.9;
export const SWIMMER_BEAM = 0.62;
export const BREAST_PERIOD = 1.06;
export const CRAWL_PERIOD = 0.92;
export const TREAD_PERIOD = 1.6;
const GRAVITY = 9.81;
const RUN_DEPTH = 0.35;
const TURN_RATE = 4.8;
const PRONE_HIP = 0.12;
const TREAD_HIP = 0.52;
const BUOY_K = 22;
const BUOY_C = 5.5;
const DRAG_LINEAR = 0.52;
const DRAG_QUADRATIC = 0.88;
const PULL_THRUST = 12;
const KICK_THRUST = 17;
const CRAWL_ARM_THRUST = 14;
const FLUTTER_THRUST = 2.4;

const TAU = Math.PI * 2;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const damp = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
export const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
/** A half-sine pulse between two points of a cycle. */
export const pulse = (phase: number, from: number, to: number) =>
  phase <= from || phase >= to ? 0 : Math.sin(Math.PI * (phase - from) / (to - from));

/**
 * Height of the river bed under a point, or of the dry ground above it. The
 * ghat stairs keep descending under the water: three submerged risers, a
 * waist-deep bathing shelf where bathers stand, then a drop into the channel.
 * The opposite bank shelves gently, so its beach is a long wade.
 */
export function riverBed(x: number, z: number): number {
  const out = x - shoreX(z) - RIVER_EDGE;
  let bed: number;
  if (out <= 0) bed = groundAt(x, z);
  else if (out < 0.9) bed = -0.06 - 0.24 * Math.floor(out / 0.3);
  else if (out <= 1.9) bed = -0.78;
  else if (out <= 2.6) bed = -0.78 - 1.52 * smooth(1.9, 2.6, out);
  else bed = -2.3 - 0.9 * Math.min(1, (out - 2.6) / 9.4);
  return Math.max(bed, sandHeight(x, z));
}

/** Where water mode may place the traveller: the last ghat step, the river and the wet sand. */
export function inWaterBounds(x: number, z: number): boolean {
  if (z > -0.6 || z < -ROUTE_LENGTH + 0.6) return false;
  return x - shoreX(z) >= RIVER_EDGE - 0.75 && x - sandEdge(z) <= SAND_DRY_OFFSET + 0.7;
}

/** A leap may start on the lower ghat steps, the sand's edge or a boat deck, but must stay over the river. */
function inFlightBounds(x: number, z: number): boolean {
  if (z > -0.6 || z < -ROUTE_LENGTH + 0.6) return false;
  return x - shoreX(z) >= RIVER_EDGE - 2.6 && x - sandEdge(z) <= SAND_DRY_OFFSET + 1.5;
}

/** Take-off speeds for a leap into the river: a standing spring, more with a run-up. */
export const LEAP_RISE = 3.2;
export const LEAP_WINDUP = 0.3;
export function leapSpeed(runSpeed: number): number {
  return 2.4 + 0.25 * Math.max(0, Math.min(RUN_SPEED, runSpeed));
}

export interface LeapPlan { entry: 'dive' | 'jump'; x: number; z: number; depth: number; time: number }

/**
 * Where a leap meets the water and whether that water takes a head-first dive.
 * Timed from the hips reaching the surface, which is where the body's weight goes in.
 */
export function planLeap(
  x: number, feet: number, z: number, vx: number, vy: number, vz: number, surface = WATER_LEVEL, diveAllowed = true,
): LeapPlan {
  if (![x, feet, z, vx, vy, vz, surface].every(Number.isFinite)) throw new Error('A leap needs a finite start and velocity.');
  const drop = Math.max(0.05, feet + HIP_HEIGHT - surface);
  const time = (vy + Math.sqrt(vy * vy + 2 * GRAVITY * drop)) / GRAVITY;
  const landX = x + vx * time;
  const landZ = z + vz * time;
  const depth = surface - riverBed(landX, landZ);
  return { entry: diveAllowed && depth >= DIVE_DEPTH ? 'dive' : 'jump', x: landX, z: landZ, depth, time };
}

export type Shore = 'ghats' | 'sand';

/** The shore a walker is stepping off, if they stand at the water's edge and head into it. */
export function waterEntry(x: number, z: number, directionX: number, directionZ: number): Shore | null {
  const length = Math.hypot(directionX, directionZ);
  if (length < 1e-6 || z > -0.6 || z < -ROUTE_LENGTH + 0.6) return null;
  const toward = directionX / length;
  const inland = x - sandEdge(z);
  if (inland < -24) return x - shoreX(z) >= RIVER_EDGE - 0.4 && toward > 0.35 ? 'ghats' : null;
  return inland <= SAND_DRY_OFFSET + 0.6 && toward < -0.35 ? 'sand' : null;
}

/** The shore a wader has walked back onto, if any. */
export function waterExit(x: number, z: number): Shore | null {
  if (x - shoreX(z) < RIVER_EDGE - 0.45) return 'ghats';
  return x - sandEdge(z) > SAND_DRY_OFFSET + 0.45 && isDryLand(x, z) ? 'sand' : null;
}

/** The knees lift higher in a sprint, but the bed stops helping below the waist. */
export function wadingSpeed(depth: number, running: boolean): number {
  const d = Math.max(0, depth);
  const walk = WALK_SPEED / (1 + 2.6 * d * d);
  return running ? walk + (RUN_SPEED - WALK_SPEED) * (1 - smooth(0, SWIM_DEPTH, d)) / (1 + (d / RUN_DEPTH) ** 2) : walk;
}

export type SwimStance = 'wading' | 'swimming' | 'air' | 'under';
export type SwimStroke = 'breast' | 'crawl' | 'tread';
export type WaterEntry = 'dive' | 'jump' | 'duck';
export type SwimEventKind = 'dive' | 'jump' | 'surface' | 'submerge' | 'stroke' | 'kick' | 'tread' | 'swim-off' | 'stand' | 'land';
export interface SwimEvent { kind: SwimEventKind; x: number; y: number; z: number; strength: number; side: number }
export interface SwimControl { x: number; z: number; fast: boolean }
export interface WaterSurface { height(x: number, z: number): number; time: number }

/** Forward thrust, per unit mass, at a point of the stroke cycle. */
export function strokeThrust(stroke: SwimStroke, phase: number): number {
  if (stroke === 'breast') return PULL_THRUST * pulse(phase, 0.08, 0.32) + KICK_THRUST * pulse(phase, 0.5, 0.68);
  if (stroke === 'crawl') {
    return CRAWL_ARM_THRUST * (pulse(phase, 0.05, 0.4) + pulse(phase, 0.55, 0.9)) + FLUTTER_THRUST;
  }
  return 0;
}

/**
 * A swimmer as a rigid body: stroke-timed thrust along the body, quadratic
 * drag against the moving river, a buoyancy spring toward the float line and
 * a ballistic flight for dives and jumps. The hip is the tracked point; the
 * rig is posed around it with `yaw`, `pitch` and `roll` (Euler order YXZ).
 */
export class SwimBody {
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0;
  pitch = 0;
  roll = 0;
  /** 0 upright, 1 stretched out along the surface. */
  prone = 0;
  phase = 0;
  effort = 0;
  stroke: SwimStroke = 'tread';
  stance: SwimStance = 'wading';
  entry: WaterEntry | null = null;
  surface = WATER_LEVEL;
  bed = 0;
  /** Sole height while wading. */
  feet = 0;
  /** Seconds of breath left on a dive before the swimmer heads up. */
  breath = 0;
  /** Pitch rate during a flight. */
  spin = 0;
  /** Pooled events since the last `clearEvents`; the owner reads them after each step, then clears. */
  readonly events: SwimEvent[] = [];
  /** Optional wall test for wading on the ghat's last step. */
  blocked: ((x: number, z: number, feet: number) => boolean) | null = null;
  private pool: SwimEvent[] = Array.from({ length: 12 }, () => ({ kind: 'stroke' as SwimEventKind, x: 0, y: 0, z: 0, strength: 0, side: 0 }));
  private wind = { x: 0, z: 0 };
  private spine = { x: 0, y: 1, z: 0 };
  private crawlSide = 1;

  get depth(): number {
    return this.surface - this.bed;
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  /** Spine direction in world space; the head is `HEAD_REACH` along it from the hip. */
  axis(out: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
    const lean = Math.sin(this.pitch);
    out.x = lean * Math.sin(this.yaw);
    out.y = Math.cos(this.pitch);
    out.z = lean * Math.cos(this.yaw);
    return out;
  }

  get headY(): number {
    return this.y + HEAD_REACH * Math.cos(this.pitch);
  }

  /** True once the whole head is below the water line. */
  get submerged(): boolean {
    return this.headY + 0.11 < this.surface;
  }

  /** Stands the body in the water at a sole position. */
  wadeAt(x: number, z: number, feet: number, yaw: number, vx = 0, vz = 0): void {
    if (![x, z, feet, yaw, vx, vz].every(Number.isFinite)) throw new Error('A wader needs a finite position and heading.');
    this.x = x;
    this.z = z;
    this.feet = feet;
    this.y = feet + HIP_HEIGHT;
    this.vx = vx;
    this.vz = vz;
    this.vy = 0;
    this.yaw = yaw;
    this.pitch = this.roll = this.prone = this.effort = 0;
    this.stance = 'wading';
    this.stroke = 'tread';
    this.entry = null;
  }

  /** Leaves the ground or a deck on a ballistic arc. */
  launch(x: number, feet: number, z: number, yaw: number, vx: number, vy: number, vz: number, entry: 'dive' | 'jump', pitch = 0): void {
    if (![x, feet, z, yaw, vx, vy, vz, pitch].every(Number.isFinite)) throw new Error('A launch needs finite position and velocity.');
    this.x = x;
    this.z = z;
    this.y = feet + HIP_HEIGHT * Math.cos(pitch);
    this.vx = vx;
    this.vy = vy;
    this.vz = vz;
    this.yaw = yaw;
    this.pitch = pitch;
    this.roll = 0;
    this.prone = 0;
    this.entry = entry;
    this.stance = 'air';
    // A dive rotates head-first so the hands meet the water about 35 degrees past horizontal.
    const flight = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * GRAVITY * Math.max(0.2, this.y - WATER_LEVEL)))) / GRAVITY;
    this.spin = entry === 'dive' ? (2.15 - pitch) / Math.max(0.35, flight) : 0.12;
  }

  /** Lets go of a rope ladder in deep water: afloat at the surface, treading water, head up. */
  floatAt(x: number, z: number, yaw: number, surface: number): void {
    if (![x, z, yaw, surface].every(Number.isFinite)) throw new Error('A swimmer needs a finite position, heading and surface.');
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.surface = surface;
    this.bed = riverBed(x, z);
    this.y = surface - TREAD_HIP;
    this.feet = this.y - HIP_HEIGHT;
    this.vx = this.vy = this.vz = 0;
    this.pitch = 0.2;
    this.roll = this.prone = this.effort = 0;
    this.phase = 0;
    this.stance = 'swimming';
    this.stroke = 'tread';
    this.entry = null;
  }

  /** Space while swimming: tip head-first under the surface and glide for a breath. */
  duckDive(): boolean {
    if (this.stance !== 'swimming' || this.depth < 1.7) return false;
    this.emit('submerge', 0.4, 0.8, 0);
    this.stance = 'under';
    this.entry = 'duck';
    this.breath = 1.4;
    this.pitch = Math.max(this.pitch, 2.25);
    const axis = this.axis(this.spine);
    const push = 1.85 + this.speed * 0.7;
    this.vx = axis.x * push;
    this.vy = axis.y * push;
    this.vz = axis.z * push;
    return true;
  }

  /** Space while wading: a hop in the shallows, or a lunge into a swim where it is deep enough. */
  push(): boolean {
    if (this.stance !== 'wading') return false;
    if (this.depth > 0.6) {
      this.stance = 'swimming';
      this.stroke = 'breast';
      this.prone = 0.55;
      this.effort = 0.8;
      this.vx += Math.sin(this.yaw) * 2.25;
      this.vz += Math.cos(this.yaw) * 2.25;
      this.emit('swim-off', 0.8, 0.6, 0);
      return true;
    }
    this.launch(this.x, this.feet, this.z, this.yaw, this.vx * 0.6, 3.1, this.vz * 0.6, 'jump');
    return true;
  }

  step(dt: number, control: SwimControl, water: WaterSurface): void {
    if (!Number.isFinite(dt) || dt < 0 || !Number.isFinite(control.x) || !Number.isFinite(control.z)) {
      throw new Error('Swimming needs finite time and direction.');
    }
    if (dt === 0) return;
    const steps = Math.ceil(dt / (1 / 90));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) this.integrate(h, control, water);
  }

  private integrate(h: number, control: SwimControl, water: WaterSurface): void {
    this.surface = water.height(this.x, this.z);
    this.bed = riverBed(this.x, this.z);
    const length = Math.hypot(control.x, control.z);
    const amount = Math.min(1, length);
    const wantX = length > 1e-6 ? control.x / length : 0;
    const wantZ = length > 1e-6 ? control.z / length : 0;
    if (this.stance === 'wading') this.wade(h, wantX, wantZ, amount, control.fast);
    else if (this.stance === 'swimming') this.swim(h, wantX, wantZ, amount, control.fast, water.time);
    else if (this.stance === 'air') this.fly(h);
    else this.glide(h, wantX, wantZ, amount);
  }

  private wade(h: number, wantX: number, wantZ: number, amount: number, fast: boolean): void {
    const depth = Math.max(0, this.depth);
    const top = wadingSpeed(depth, fast) * amount;
    const rate = amount > 0 ? 30 / (1 + 2.7 * depth) : 32 * (1 + depth);
    const gapX = wantX * top - this.vx;
    const gapZ = wantZ * top - this.vz;
    const gap = Math.hypot(gapX, gapZ);
    if (gap <= rate * h) {
      this.vx += gapX;
      this.vz += gapZ;
    } else {
      this.vx += gapX / gap * rate * h;
      this.vz += gapZ / gap * rate * h;
    }
    const nx = this.x + this.vx * h;
    if (this.canWade(nx, this.z)) this.x = nx; else this.vx = 0;
    const nz = this.z + this.vz * h;
    if (this.canWade(this.x, nz)) this.z = nz; else this.vz = 0;
    const speed = this.speed;
    if (speed > 0.08) this.yaw += wrap(Math.atan2(this.vx, this.vz) - this.yaw) * (1 - Math.exp(-10 * h));
    this.bed = riverBed(this.x, this.z);
    this.feet = this.bed > this.feet ? this.bed : damp(this.feet, this.bed, 14, h);
    this.y = this.feet + HIP_HEIGHT;
    this.vy = 0;
    // Pushing through deeper water tips the body into it.
    this.pitch = damp(this.pitch, 0.04 + Math.min(0.16, depth * speed * 0.12), 6, h);
    this.roll = damp(this.roll, 0, 6, h);
    this.prone = damp(this.prone, 0, 3, h);
    this.effort = damp(this.effort, 0, 3, h);
    if (this.depth > SWIM_DEPTH) {
      this.stance = 'swimming';
      this.stroke = 'tread';
      this.emit('swim-off', 0.45, 0.4, 0);
    }
  }

  private canWade(x: number, z: number): boolean {
    return inWaterBounds(x, z) && riverBed(x, z) - this.feet <= 0.32 && !this.blocked?.(x, z, this.feet);
  }

  private swim(h: number, wantX: number, wantZ: number, amount: number, fast: boolean, time: number): void {
    const stroking = amount > 0.05;
    if (stroking && this.stroke === 'tread' && this.effort < 0.15) this.phase = 0.065;
    this.effort = damp(this.effort, amount, stroking ? 10 : 4.5, h);
    this.stroke = stroking ? fast ? 'crawl' : 'breast' : 'tread';
    const period = this.stroke === 'crawl' ? CRAWL_PERIOD : this.stroke === 'breast' ? BREAST_PERIOD : TREAD_PERIOD;
    const previous = this.phase;
    this.phase = (this.phase + h / period) % 1;
    this.strokeEvents(previous, this.phase);
    let alignment = 0;
    if (stroking) {
      // A swimmer turns the body, and only thrusts where the body points.
      const error = wrap(Math.atan2(wantX, wantZ) - this.yaw);
      const turn = clamp(error, -TURN_RATE * h, TURN_RATE * h);
      this.yaw += turn;
      alignment = Math.max(0, Math.cos(error - turn));
    }
    this.prone = damp(this.prone, stroking ? 1 : 0, stroking ? 5.8 : 2.1, h);
    const thrust = strokeThrust(this.stroke, this.phase) * this.effort * alignment * (0.6 + 0.4 * this.prone);
    const flow = smooth(0.8, 2.6, this.depth);
    windAt(this.x, this.z, time, this.wind);
    const relativeX = this.vx - (0.032 + this.wind.x * 0.045) * flow;
    const relativeZ = this.vz - (-0.09 + this.wind.z * 0.04) * flow;
    const relative = Math.hypot(relativeX, relativeZ);
    // Drawing the legs up for the kick is the drag spike that makes breaststroke surge.
    const recovery = this.stroke === 'breast' ? pulse(this.phase, 0.34, 0.5) : 0;
    const drag = (DRAG_LINEAR + DRAG_QUADRATIC * relative) * (1 + 0.62 * recovery) * (1 + 1.5 * (1 - this.prone))
      + (stroking ? 3.6 * (1 - alignment) : 0);
    this.vx += (Math.sin(this.yaw) * thrust - drag * relativeX) * h;
    this.vz += (Math.cos(this.yaw) * thrust - drag * relativeZ) * h;
    const nx = this.x + this.vx * h;
    if (inWaterBounds(nx, this.z)) this.x = nx; else this.vx = 0;
    const nz = this.z + this.vz * h;
    if (inWaterBounds(this.x, nz)) this.z = nz; else this.vz = 0;
    const pull = this.stroke === 'breast' ? pulse(this.phase, 0.1, 0.4) : 0;
    const bob = this.stroke === 'tread' ? Math.sin(this.phase * TAU) * 0.025 : 0;
    const target = this.surface - (TREAD_HIP + (PRONE_HIP - TREAD_HIP) * this.prone) + pull * 0.07 * this.prone + bob;
    const lift = clamp(BUOY_K * (target - this.y) - BUOY_C * this.vy, -6, 3.2);
    this.vy += lift * h;
    this.y = Math.max(this.bed + 0.3, this.y + this.vy * h);
    const flat = this.stroke === 'crawl' ? 1.5 : 1.4;
    this.pitch = damp(this.pitch, 0.2 + (flat - 0.2) * this.prone - pull * 0.16 * this.prone, 5, h);
    this.roll = damp(this.roll, this.stroke === 'crawl' ? Math.sin(this.phase * TAU) * 0.5 * this.prone : 0, 8, h);
    // Swimmers keep stroking over the bathing shelf and stand where their hands meet the steps.
    if (this.depth < 0.55 || this.depth < STAND_DEPTH && this.effort < 0.15) this.standUp();
  }

  private strokeEvents(previous: number, phase: number): void {
    const crossed = (at: number) => previous < at && phase >= at || previous > phase && (at > previous || at <= phase);
    if (this.stroke === 'breast') {
      if (crossed(0.08)) this.emit('stroke', 0.35 * this.effort, 1.05, 0);
      if (crossed(0.5)) this.emit('kick', 0.5 * this.effort, -1.0, 0);
    } else if (this.stroke === 'crawl') {
      for (const at of [0, 0.5]) if (crossed(at)) {
        this.crawlSide = at === 0 ? -1 : 1;
        this.emit('stroke', 0.55 * this.effort, 1.5, this.crawlSide);
      }
      for (const at of [0.25, 0.75]) if (crossed(at)) this.emit('kick', 0.3 * this.effort, -1.0, 0);
    } else if (crossed(0)) this.emit('tread', 0.2, 0.3, 0);
  }

  private standUp(): void {
    this.stance = 'wading';
    this.feet = Math.min(this.y - HIP_HEIGHT, this.bed + 0.4);
    this.vy = 0;
    this.emit('stand', 0.5, 0.3, 0);
  }

  private fly(h: number): void {
    this.vy -= GRAVITY * h;
    const nx = this.x + this.vx * h;
    if (inFlightBounds(nx, this.z)) this.x = nx; else this.vx = 0;
    const nz = this.z + this.vz * h;
    if (inFlightBounds(this.x, nz)) this.z = nz; else this.vz = 0;
    this.y += this.vy * h;
    this.pitch += this.spin * h;
    const up = Math.cos(this.pitch);
    const feet = this.y - HIP_HEIGHT * up;
    const lead = this.entry === 'dive' ? this.y + HAND_REACH * up : feet;
    if (this.vy < 0 && lead <= this.surface) {
      const strength = Math.min(1.4, Math.hypot(this.vx, this.vy, this.vz) / 5.5);
      this.emit(this.entry === 'dive' ? 'dive' : 'jump', strength, this.entry === 'dive' ? 1.1 : 0, 0);
      this.stance = 'under';
      this.breath = this.entry === 'dive' ? 1.0 : 0.55;
      if (this.entry === 'dive') {
        // Momentum turns along the streamlined body instead of stopping dead.
        const speed = Math.hypot(this.vx, this.vy, this.vz);
        const axis = Math.sin(this.pitch);
        this.vx = Math.sin(this.yaw) * axis * speed * 0.8;
        this.vz = Math.cos(this.yaw) * axis * speed * 0.8;
        this.vy = Math.cos(this.pitch) * speed * 0.8;
      }
      return;
    }
    if (this.vy < 0 && feet <= this.bed) this.touchDown(this.bed);
  }

  private touchDown(bed: number): void {
    const strength = Math.min(1, -this.vy / 6);
    this.stance = 'wading';
    this.feet = bed;
    this.y = bed + HIP_HEIGHT;
    this.vy = 0;
    this.vx *= 0.3;
    this.vz *= 0.3;
    this.pitch = 0;
    this.entry = null;
    this.emit('land', strength, 0, 0);
  }

  private glide(h: number, wantX: number, wantZ: number, amount: number): void {
    this.breath -= h;
    const streamlined = this.entry !== 'jump';
    // Water resists a body far more across it than along it, so a glide follows the spine.
    const axis = this.axis(this.spine);
    const along = this.vx * axis.x + this.vy * axis.y + this.vz * axis.z;
    const crossX = this.vx - along * axis.x;
    const crossY = this.vy - along * axis.y;
    const crossZ = this.vz - along * axis.z;
    const speed = Math.hypot(this.vx, this.vy, this.vz);
    const alongDrag = (streamlined ? 0.3 + 0.35 * speed : 0.7 + 0.8 * speed) * along;
    const crossDrag = 1.2 + 2.2 * speed;
    let ax = -alongDrag * axis.x - crossDrag * crossX;
    let ay = -alongDrag * axis.y - crossDrag * crossY + 0.35;
    let az = -alongDrag * axis.z - crossDrag * crossZ;
    if (this.breath <= 0) {
      const target = this.surface - (streamlined ? 0.15 : 0.45);
      ay += clamp(8 * (target - this.y) - 3.2 * this.vy, -4, 4.2);
    }
    if (amount > 0.05) {
      this.yaw += clamp(wrap(Math.atan2(wantX, wantZ) - this.yaw), -3.4 * h, 3.4 * h);
      ax += Math.sin(this.yaw) * 3.6 * amount;
      az += Math.cos(this.yaw) * 3.6 * amount;
    }
    this.vx += ax * h;
    this.vy += ay * h;
    this.vz += az * h;
    const nx = this.x + this.vx * h;
    if (inWaterBounds(nx, this.z)) this.x = nx; else this.vx = 0;
    const nz = this.z + this.vz * h;
    if (inWaterBounds(this.x, nz)) this.z = nz; else this.vz = 0;
    this.y += this.vy * h;
    // The body levels out on the glide, then tips head-up to rise.
    const level = streamlined ? this.breath > 0 ? 1.75 : 1.15 : this.breath > 0 ? 0.08 : 0.18;
    this.pitch = damp(this.pitch, level, 2.4, h);
    this.roll = damp(this.roll, 0, 4, h);
    const up = Math.cos(this.pitch);
    const lowest = Math.min(this.y - HIP_HEIGHT * up, this.y + HEAD_REACH * up);
    if (lowest < this.bed + 0.05) {
      this.y += this.bed + 0.05 - lowest;
      this.vy = Math.max(0, this.vy);
      if (this.depth < STAND_DEPTH) {
        this.touchDown(this.bed);
        return;
      }
    }
    if (this.breath <= 0 && this.headY > this.surface) {
      this.emit('surface', Math.min(1, 0.4 + Math.max(0, this.vy) * 0.5), 0.5, 0);
      this.stance = 'swimming';
      this.prone = streamlined ? 0.45 : 0.05;
      this.effort = streamlined ? 0.5 : 0;
      this.entry = null;
      this.phase = 0;
    }
  }

  clearEvents(): void {
    this.events.length = 0;
  }

  private emit(kind: SwimEventKind, strength: number, along: number, side: number): void {
    if (this.events.length >= this.pool.length) return;
    const event = this.pool[this.events.length];
    const lean = Math.sin(this.pitch);
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    event.kind = kind;
    event.strength = Math.max(0, strength);
    event.side = side;
    event.x = this.x + fx * lean * along + fz * side * 0.24;
    event.z = this.z + fz * lean * along - fx * side * 0.24;
    event.y = this.surface;
    this.events.push(event);
  }
}
