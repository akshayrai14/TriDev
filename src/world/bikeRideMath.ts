/**
 * Riding a bicycle through the lanes and along the ghats, kept free of three.js so it can be tested exactly: what each
 * tyre rolls on, which steps a wheel can be bumped up at speed, what the frame and its rider would run into, how a
 * wheel drops off a step, and the arcs a body follows getting on and off. Frames are bikeMath's: +z forward, +x the
 * rider's left, origin on the ground under the bottom bracket.
 */
import { BIKE, BIKE_BODY, gripPoint, groundFoot, pedalSpindle, solveArm, solveLeg } from './bikeMath';
import type { Point3, RiderPose } from './bikeMath';
import { blocksBody, insideSolid, PLAYER_RADIUS, STEP_UP } from './ghatMath';
import type { Solid } from './ghatMath';
import { CHARACTER_HEIGHT, FOOT_OFFSET, isDryLand, landHeight } from './landMath';

export const RIDE = {
  /** A rise the tyres roll over without the rider noticing. */
  freeRise: 0.07,
  /** The tallest step a wheel can be bumped up, and the pace that takes: more for a taller step. */
  bumpRise: 0.21,
  bumpSpeed: 1.4,
  bumpSpeedPerMetre: 6,
  /** Hitting a step costs more than lifting the bicycle over it would: v'^2 = v^2 - loss * g * rise. */
  bumpLoss: 4,
  /** The deepest drop he will ride off. */
  maxDrop: 0.45,
  /** Anything this little above the wheels is part of the road. */
  flat: 0.035,
  /** A tyre this close to a raised solid's edge is already rolling up onto it. */
  contact: 0.05,
  /** A tyre needs this much dry land around it. */
  tyre: 0.1,
  /** Moves are checked in steps no longer than this, so nothing is tunnelled through. */
  subStep: 0.12,
} as const;

/** Getting on: taking the bars, rolling it off its stand, swinging a leg over the back, settling on the saddle. */
export const MOUNT = { grab: 0.45, lift: 0.4, swing: 0.85, settle: 0.35 } as const;
/** Getting off: the leg back over, the stand down, and letting go. */
export const DISMOUNT = { swing: 0.75, stand: 0.45, release: 0.45 } as const;
/** Where he stands to get on or off, in the bicycle's frame: beside the saddle on its left, close enough to hold both grips. */
export const MOUNT_STAND: Readonly<Point3> = { x: 0.3, y: FOOT_OFFSET, z: -0.02 };
/** How he stands holding the bars from there: leaning in, shoulders turned a little toward the bicycle. */
export const GRAB_LEAN = 0.3;
export const GRAB_TWIST = -0.15;
/** Where the body's root passes, halfway over, with his weight still on the left foot. */
export const SWING_ROOT: Readonly<Point3> = { x: 0.2, y: 0, z: -0.08 };
/**
 * The right foot's arc over the back of the saddle and the carrier, between where it stands and its pedal: back and up
 * behind him, over the top at hip height, and down on the far side.
 */
export const SWING_ARC: readonly Readonly<Point3>[] = [
  { x: 0.24, y: 0.62, z: -0.45 },
  { x: 0, y: 1.06, z: -0.6 },
  { x: -0.3, y: 0.62, z: -0.3 },
];
/** How far out to his left he steps once off. */
export const STEP_OFF = 0.62;
/** How far the bicycle rolls forward off its stand. */
export const ROLL_OFF = 0.22;
/** The right pedal set forward and up, ready to push off. */
export const PUSH_CRANK = -0.8;
/** How far a bicycle's wheels may differ in height for it to stand on its stand. */
export const LEVEL = 0.04;
/** The bicycle's lean toward the planted left foot when stopped, as the rider's pose has it. */
export const SEAT_ROLL = 0.12;
/** The body's root sitting forward on the top tube with a foot down, as riderPose puts it. */
const SEAT_ROOT: Readonly<Point3> = { x: 0, y: BIKE.riderRootY - 0.07, z: BIKE.riderRootZ + 0.08 };
/** A standing foot's ball above the ground, a tread under a sole the idle traveller's straight legs leave 2.7 cm up. */
const STAND_BALL = 0.01;

const GRAVITY = 9.81;
const NONE: readonly Solid[] = [];
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (from: number, to: number, value: number) => {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** Seconds to walk up to the saddle from `distance` away. */
export function walkUpTime(distance: number): number {
  return Math.min(0.8, Math.max(0.25, distance / 1.4));
}

/** What a tyre rolls on at (x, z): the ground, or the top of a step or a low platform it can get onto from `base`. */
export function wheelGround(x: number, z: number, base: number, solids: readonly Solid[]): number {
  let ground = landHeight(x, z);
  for (const solid of solids) {
    if (solid.maxY <= ground || solid.maxY > base + (solid.step ? RIDE.bumpRise : RIDE.flat)) continue;
    if (insideSolid(x, z, solid, RIDE.contact)) ground = solid.maxY;
  }
  return ground;
}

/** Whether a wheel leading at `speed` can be bumped up `rise`. */
export function canRise(speed: number, rise: number): boolean {
  if (rise <= RIDE.freeRise) return true;
  return rise <= RIDE.bumpRise && Math.abs(speed) >= RIDE.bumpSpeed + RIDE.bumpSpeedPerMetre * rise;
}

/** The speed left once a wheel is bumped up `rise`, never turned round; check `canRise` first for a leading wheel. */
export function afterRise(speed: number, rise: number, loss: number = RIDE.bumpLoss): number {
  if (rise <= RIDE.freeRise) return speed;
  return Math.sign(speed) * Math.sqrt(Math.max(0, speed * speed - loss * GRAVITY * rise));
}

/** Whether a solid is in the way of a bicycle whose wheels are on `base`: not overhead, not road, not a step it can hop. */
export function blocksRide(solid: Solid, base: number, height: number = BIKE_BODY.riddenHeight): boolean {
  return solid.minY < base + height && solid.maxY > base + RIDE.flat
    && !(solid.step === true && solid.maxY - base <= RIDE.bumpRise);
}

/** Whether the frame, the bars and the rider fit at (x, z) heading `yaw`, each part over the ground under it between the tyres. */
export function bodyClear(
  x: number, z: number, yaw: number, rear: number, front: number, height: number,
  solids: readonly Solid[], others: readonly Solid[] = NONE,
): boolean {
  return !bodyBlocker(x, z, yaw, rear, front, height, solids, others);
}

function bodyBlocker(
  x: number, z: number, yaw: number, rear: number, front: number, height: number,
  solids: readonly Solid[], others: readonly Solid[],
): Solid | null {
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  const low = Math.min(rear, front);
  const high = Math.max(rear, front);
  for (const along of BIKE_BODY.along) {
    const px = x + s * along;
    const pz = z + c * along;
    const base = Math.min(high, Math.max(low, rear + (front - rear) * (along - BIKE.rearZ) / BIKE.wheelbase));
    for (const solid of solids) if (blocksRide(solid, base, height) && insideSolid(px, pz, solid, BIKE_BODY.radius)) return solid;
    for (const solid of others) if (blocksRide(solid, base, height) && insideSolid(px, pz, solid, BIKE_BODY.radius)) return solid;
  }
  return null;
}

/** Whether someone on foot fits at (x, z): dry land, no wall, within a step of `near` if given. */
export function standClear(x: number, z: number, solids: readonly Solid[], others: readonly Solid[] = NONE, near?: number): boolean {
  if (!isDryLand(x, z)) return false;
  const feet = landHeight(x, z);
  if (near !== undefined && Math.abs(feet - near) > STEP_UP) return false;
  for (const solid of solids) if (blocksBody(solid, feet, CHARACTER_HEIGHT) && insideSolid(x, z, solid, PLAYER_RADIUS)) return false;
  for (const solid of others) if (blocksBody(solid, feet, CHARACTER_HEIGHT) && insideSolid(x, z, solid, PLAYER_RADIUS)) return false;
  return true;
}

/** Whether someone standing at (px, pz) is on a parked bicycle's left, close enough to its saddle to get on. */
export function mountable(px: number, pz: number, bx: number, bz: number, yaw: number): boolean {
  const dx = px - bx;
  const dz = pz - bz;
  const along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
  const left = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  return left > 0.15 && Math.abs(along) < 1.3 && Math.hypot(left - MOUNT_STAND.x, along - MOUNT_STAND.z) < 1.3;
}

/** Writes a parked bicycle's three boxes, which nobody can walk or ride through, into `out`. */
export function parkedBoxes(x: number, y: number, z: number, yaw: number, out: readonly [Solid, Solid, Solid]): void {
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  const r = BIKE_BODY.radius;
  for (let i = 0; i < 3; i++) {
    const along = BIKE_BODY.along[i];
    const box = out[i];
    box.minX = x + s * along - r;
    box.maxX = x + s * along + r;
    box.minZ = z + c * along - r;
    box.maxZ = z + c * along + r;
    box.minY = y;
    box.maxY = y + BIKE_BODY.parkedHeight;
  }
}

/** A point along a uniform Catmull-Rom spline through `points` (two or more), `t` from 0 at the first to 1 at the last. */
export function catmullRom(points: readonly Readonly<Point3>[], t: number, out: Point3): Point3 {
  const last = points.length - 1;
  if (last < 1) throw new Error('A spline needs at least two points.');
  const u = clamp01(t) * last;
  const i = Math.min(last - 1, Math.floor(u));
  const f = u - i;
  const p0 = points[Math.max(0, i - 1)];
  const p1 = points[i];
  const p2 = points[i + 1];
  const p3 = points[Math.min(last, i + 2)];
  const f2 = f * f;
  const f3 = f2 * f;
  const blend = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f2 + (3 * b - a - 3 * c + d) * f3);
  out.x = blend(p0.x, p1.x, p2.x, p3.x);
  out.y = blend(p0.y, p1.y, p2.y, p3.y);
  out.z = blend(p0.z, p1.z, p2.z, p3.z);
  return out;
}

/** Turns a point about the ground line (the z axis) by `roll`, as from a frame into one rolled `roll` further toward +x. */
export function rollPoint(point: Readonly<Point3>, roll: number, out: Point3): Point3 {
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  const x = point.x;
  const y = point.y;
  out.x = x * c - y * s;
  out.y = x * s + y * c;
  out.z = point.z;
  return out;
}

/** Where a foot stands beside the bicycle while he holds it (0 right, 1 left): under the hip, the ball a little ahead. */
export function standFoot(index: number, out: Point3): Point3 {
  out.x = MOUNT_STAND.x + (index === 0 ? -0.1 : 0.1);
  // A standing traveller's legs are all but straight, which leaves his soles this high: the ball a tread under them.
  out.y = STAND_BALL;
  out.z = MOUNT_STAND.z + 0.09;
  return out;
}

const scratchFoot: Point3 = { x: 0, y: 0, z: 0 };
const scratchLeft: Point3 = { x: 0, y: 0, z: 0 };
const scratchGrip: Point3 = { x: 0, y: 0, z: 0 };
const scratchRoot: Point3 = { x: 0, y: 0, z: 0 };
const ROOT_PATH: readonly Readonly<Point3>[] = [MOUNT_STAND, SWING_ROOT, SEAT_ROOT];
const footPath: Point3[] = [{ x: 0, y: 0, z: 0 }, ...SWING_ARC.map(p => ({ ...p })), { x: 0, y: 0, z: 0 }];

/**
 * Standing on the bicycle's left holding both grips, in the upright frame: the bicycle leant `bikeRoll` toward him and
 * rolled `rolled` forward of where his feet stood, each foot `stepRight`/`stepLeft` (0..1) through its shuffle after it.
 */
export function standingPose(
  steer: number, bikeRoll: number, rolled: number, stepRight: number, stepLeft: number, out: RiderPose,
): RiderPose {
  if (![steer, bikeRoll, rolled, stepRight, stepLeft].every(Number.isFinite)) throw new Error('A standing pose needs finite inputs.');
  out.rootX = MOUNT_STAND.x;
  out.rootY = MOUNT_STAND.y;
  out.rootZ = MOUNT_STAND.z;
  out.lean = GRAB_LEAN;
  out.twist = GRAB_TWIST;
  out.headX = 0.12 - GRAB_LEAN;
  for (let i = 0; i < 2; i++) {
    const step = clamp01(i === 0 ? stepRight : stepLeft);
    const foot = standFoot(i, scratchFoot);
    foot.z -= rolled * (1 - step);
    foot.y += 0.05 * Math.sin(Math.PI * step);
    solveLeg(out, i, foot);
    solveArm(out, i, rollPoint(gripPoint(steer, i, scratchGrip), -bikeRoll, scratchGrip));
  }
  return out;
}

export interface SwingRoll {
  /** The bicycle's lean, and the rider's frame's: upright as he stands, the bicycle's once he sits. */
  bike: number;
  rider: number;
}

/**
 * Swinging the right leg over the back: `t` runs from 0, standing as `standingPose` leaves him with the bicycle leant a
 * little toward him, to 1, sitting forward on the top tube with the right foot on its pedal at `crank` and the left
 * foot down on `footGround`, exactly as `riderPose` has a stopped rider. The pose is in the rider's frame, which
 * `roll.rider` rolls from upright to the bicycle's lean, `roll.bike`.
 */
export function swingPose(t: number, crank: number, steer: number, footGround: number, out: RiderPose, roll: SwingRoll): RiderPose {
  if (![t, crank, steer, footGround].every(Number.isFinite)) throw new Error('A swing pose needs finite inputs.');
  const s = smooth(0, 1, t);
  const bikeRoll = lerp(0.06, SEAT_ROLL, s);
  const riderRoll = bikeRoll * smooth(0.15, 0.9, t);
  roll.bike = bikeRoll;
  roll.rider = riderRoll;
  const root = catmullRom(ROOT_PATH, smooth(0.05, 1, t), scratchRoot);
  out.rootX = root.x;
  out.rootY = root.y;
  out.rootZ = root.z;
  // He leans well forward to counter the leg going up behind him.
  out.lean = lerp(GRAB_LEAN, 0.14 + 0.17 * Math.abs(steer), s) + 0.3 * Math.sin(Math.PI * clamp01(t));
  out.twist = lerp(GRAB_TWIST, 0.5 * steer, s);
  out.headX = 0.12 - out.lean;
  rollPoint(standFoot(0, scratchFoot), riderRoll, footPath[0]);
  rollPoint(pedalSpindle(crank, 0, scratchFoot), riderRoll - bikeRoll, footPath[footPath.length - 1]);
  solveLeg(out, 0, catmullRom(footPath, smooth(0, 0.92, t), scratchFoot));
  // The left foot stays planted, and steps in beside the bottom bracket as he sits.
  const k = smooth(0.6, 1, t);
  const from = standFoot(1, scratchLeft);
  const to = groundFoot(1, 0, footGround, scratchFoot);
  from.x = lerp(from.x, to.x, k);
  from.y = lerp(from.y, to.y, k) + 0.03 * Math.sin(Math.PI * k);
  from.z = lerp(from.z, to.z, k);
  solveLeg(out, 1, rollPoint(from, riderRoll, scratchLeft));
  for (let i = 0; i < 2; i++) solveArm(out, i, rollPoint(gripPoint(steer, i, scratchGrip), riderRoll - bikeRoll, scratchGrip));
  return out;
}

export interface RideWorld {
  /** The solids near a point, read-only. */
  solids(x: number, z: number): readonly Solid[];
  /** Parked bicycles near a point, as boxes, read-only. */
  others(x: number, z: number): readonly Solid[];
}

export type RideStop = 'steps' | 'edge' | 'wall';

/**
 * Where a ridden bicycle is and what its tyres are on, moved in short steps so it can hop a kerb, roll off a step,
 * glance along a wall, or stop dead against one.
 */
export class RideTrack {
  x = 0;
  z = 0;
  yaw = 0;
  /** The ground under each tyre. */
  rear = 0;
  front = 0;
  /** The tallest rise bumped up in the last move; 0 for none. */
  bump = 0;
  /** What stopped the last move short, if anything. */
  stopped: RideStop | null = null;
  hit: Solid | null = null;
  impactSpeed = 0;
  private why: RideStop | null = null;
  private obstruction: Solid | null = null;
  private nextRear = 0;
  private nextFront = 0;
  private nextSpeed = 0;
  private nextRise = 0;

  /** Stands the bicycle at (x, z) heading `yaw`, its tyres on whatever is there at about `y`. */
  reset(x: number, y: number, z: number, yaw: number, world: RideWorld): void {
    if (![x, y, z, yaw].every(Number.isFinite)) throw new Error('A bicycle track needs a finite place.');
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    const solids = world.solids(x, z);
    this.rear = wheelGround(x + s * BIKE.rearZ, z + c * BIKE.rearZ, y, solids);
    this.front = wheelGround(x + s * BIKE.frontZ, z + c * BIKE.frontZ, y, solids);
    this.bump = 0;
    this.stopped = null;
    this.hit = null;
    this.impactSpeed = 0;
  }

  /** The ground under the bottom bracket, between the tyres. */
  get ground(): number {
    return this.rear + (this.front - this.rear) * (-BIKE.rearZ / BIKE.wheelbase);
  }

  /** Rise over run between the tyres, positive uphill. */
  get slope(): number {
    return (this.front - this.rear) / BIKE.wheelbase;
  }

  get level(): boolean {
    return Math.abs(this.front - this.rear) <= LEVEL;
  }

  /** Turns toward `yaw`, then rolls `distance` (negative backward) as far as the way allows; returns the speed left. */
  move(distance: number, yaw: number, speed: number, world: RideWorld): number {
    if (![distance, yaw, speed].every(Number.isFinite)) throw new Error('A bicycle move must be finite.');
    this.bump = 0;
    this.stopped = null;
    this.hit = null;
    this.impactSpeed = 0;
    let pace = speed;
    const way = distance < 0 || (distance === 0 && speed < 0) ? -1 : 1;
    // A turn the bars or the frame would hit something on is refused.
    if (Math.abs(Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw))) > 1e-9
      && this.fits(this.x, this.z, yaw, pace, way, world)) {
      pace = this.take(this.x, this.z, yaw);
    }
    const steps = Math.max(1, Math.ceil(Math.abs(distance) / RIDE.subStep));
    const step = distance / steps;
    for (let i = 0; i < steps && step !== 0; i++) {
      const dx = Math.sin(this.yaw) * step;
      const dz = Math.cos(this.yaw) * step;
      if (this.fits(this.x + dx, this.z + dz, this.yaw, pace, way, world)) {
        pace = this.take(this.x + dx, this.z + dz, this.yaw);
        continue;
      }
      const why = this.why;
      const obstacle = why === 'wall' ? this.obstruction : null;
      // Glancing off a wall, it slides along it and swings a little into line with it; steps and edges stop it.
      if (why === 'wall' && Math.abs(dx) >= Math.abs(step) * 0.5 && this.fits(this.x + dx, this.z, this.yaw, pace, way, world)) {
        this.contact(obstacle, pace * Math.cos(this.yaw));
        pace = this.take(this.x + dx, this.z, this.yaw);
        this.align(Math.atan2(Math.sign(dx) * way, 0), pace, way, world);
        continue;
      }
      if (why === 'wall' && Math.abs(dz) >= Math.abs(step) * 0.5 && this.fits(this.x, this.z + dz, this.yaw, pace, way, world)) {
        this.contact(obstacle, pace * Math.sin(this.yaw));
        pace = this.take(this.x, this.z + dz, this.yaw);
        this.align(Math.atan2(0, Math.sign(dz) * way), pace, way, world);
        continue;
      }
      this.stopped = why;
      this.contact(obstacle, pace);
      break;
    }
    return pace;
  }

  private contact(obstacle: Solid | null, speed: number): void {
    if (!obstacle || Math.abs(speed) <= this.impactSpeed) return;
    this.hit = obstacle;
    this.impactSpeed = Math.abs(speed);
  }

  private align(target: number, pace: number, way: number, world: RideWorld): void {
    const turn = Math.atan2(Math.sin(target - this.yaw), Math.cos(target - this.yaw));
    const yaw = this.yaw + turn * 0.25;
    if (this.fits(this.x, this.z, yaw, pace, way, world)) this.take(this.x, this.z, yaw);
  }

  private fits(x: number, z: number, yaw: number, pace: number, way: number, world: RideWorld): boolean {
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    const rx = x + s * BIKE.rearZ;
    const rz = z + c * BIKE.rearZ;
    const fx = x + s * BIKE.frontZ;
    const fz = z + c * BIKE.frontZ;
    this.why = 'edge';
    if (!isDryLand(rx, rz, RIDE.tyre) || !isDryLand(fx, fz, RIDE.tyre)) return false;
    const solids = world.solids(x, z);
    const rear = wheelGround(rx, rz, this.rear, solids);
    const front = wheelGround(fx, fz, this.front, solids);
    if (this.rear - rear > RIDE.maxDrop || this.front - front > RIDE.maxDrop) return false;
    this.why = 'steps';
    // The leading wheel has to be bumped up at pace; he then lifts his weight off the other, which follows it up.
    const lead = way > 0 ? front - this.front : rear - this.rear;
    const follow = way > 0 ? rear - this.rear : front - this.front;
    if (!canRise(pace, lead) || follow > RIDE.bumpRise) return false;
    const speed = afterRise(afterRise(pace, lead), follow, RIDE.bumpLoss / 2);
    this.why = 'wall';
    this.obstruction = bodyBlocker(x, z, yaw, rear, front, BIKE_BODY.riddenHeight, solids, world.others(x, z));
    if (this.obstruction) return false;
    this.why = null;
    this.nextRear = rear;
    this.nextFront = front;
    this.nextSpeed = speed;
    this.nextRise = Math.max(0, front - this.front, rear - this.rear);
    return true;
  }

  private take(x: number, z: number, yaw: number): number {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.rear = this.nextRear;
    this.front = this.nextFront;
    this.bump = Math.max(this.bump, this.nextRise);
    return this.nextSpeed;
  }
}

/** A wheel's height as it is seen: rolled up a step as fast as the bicycle meets it, dropped off one under gravity. */
export class WheelDrop {
  y = 0;
  private velocity = 0;

  reset(y: number): void {
    if (!Number.isFinite(y)) throw new Error('A wheel height must be finite.');
    this.y = y;
    this.velocity = 0;
  }

  /** Follows the ground under the tyre; returns how hard it landed, in m/s, on the frame it lands after a drop. */
  follow(ground: number, speed: number, dt: number): number {
    if (![ground, speed, dt].every(Number.isFinite) || dt < 0) throw new Error('A wheel needs finite ground, speed and time.');
    if (ground >= this.y) {
      const falling = -this.velocity;
      this.velocity = 0;
      // Dropping onto ground that came up to meet it is a landing; otherwise the tyre rolls up the riser it met.
      if (falling > 0.5) {
        this.y = ground;
        return falling;
      }
      this.y = Math.min(ground, this.y + (0.3 + 0.7 * Math.abs(speed)) * dt);
      return 0;
    }
    this.velocity -= GRAVITY * dt;
    this.y += this.velocity * dt;
    if (this.y > ground) return 0;
    const impact = -this.velocity;
    this.y = ground;
    this.velocity = 0;
    return impact;
  }
}
