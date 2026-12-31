/**
 * A roadster bicycle's geometry, its rider's joint angles and its riding physics, kept free of three.js so they
 * can be tested exactly. Frames:
 * - bike frame: +z forward, +y up, +x the rider's left, origin on the ground under the bottom bracket;
 * - lean frame: the bike frame rolled about the ground line (its z axis) by the bicycle's lean; the frame,
 *   wheels and rider all live in it;
 * - rig frame: the rider's skeleton root, offset in the lean frame by (rootX, rootY, rootZ) and not rotated.
 * Joint angles follow three.js Euler 'XYZ' order, so a bone's matrix is Rx·Ry·Rz, and the bones match Traveler's.
 */
export interface Point3 { x: number; y: number; z: number }

export interface RiderPose {
  rootX: number;
  rootY: number;
  rootZ: number;
  lean: number;
  /** The torso's turn about its spine toward the way the bars are turned, so the far hand still reaches its grip. */
  twist: number;
  headX: number;
  armX: [number, number];
  armY: [number, number];
  armZ: [number, number];
  forearm: [number, number];
  legX: [number, number];
  legZ: [number, number];
  knee: [number, number];
}

export interface RiderJoints {
  hands: [Point3, Point3];
  feet: [Point3, Point3];
}

/** What the rider's body follows from the bicycle. */
export interface RiderState {
  crank: number;
  steer: number;
  /** 0..1: how hard he is pushing; he crouches lower into a sprint. */
  effort: number;
  /** 0..1: how far he has slid off the saddle to stand one foot on the ground. */
  footDown: number;
  /** The side that foot goes down on, -1 or 1 (+x is the rider's left). */
  footSide: number;
  /** The bicycle's whole roll, positive toward +x, so the planted foot still finds the ground. */
  roll: number;
  /** Height of the ground under the planted foot above the ground under the wheels. */
  footGround?: number;
}

export interface BikeInput {
  pedal: number;
  brake: number;
  steer: number;
  sprint: boolean;
  /** Both hands on the levers: brakes like `brake`, but holds him still at a stop instead of paddling backwards. */
  handbrake?: boolean;
}

export const BIKE = {
  wheelRadius: 0.355,
  wheelbase: 1.14,
  rearZ: -0.43,
  frontZ: 0.71,
  bottomBracketY: 0.28,
  crankLength: 0.165,
  /** Where the ball of each foot sits across the pedal, out from the frame's centre: a roadster's narrow tread. */
  pedalX: 0.13,
  /** The pedal's tread sits this far above its spindle; the sole rests on it. */
  pedalTread: 0.017,
  /** The top of the sprung leather saddle. */
  saddle: { y: 0.82, z: -0.25 },
  riderRootY: 0.06,
  riderRootZ: -0.22,
  /** The middle of each rubber grip on the swept-back roadster bar, with the bar straight. */
  grip: { x: 0.2675, y: 1.07, z: 0.2325 },
  /** A point on the steering axis, the top of the head tube, and the axis's rise from horizontal. */
  headAxis: { x: 0, y: 0.95, z: 0.36 },
  headTubeAngle: 1.15,
  driveRatio: 44 / 18,
  maxSteer: 0.6,
  maxLean: 0.45,
} as const;

/**
 * The bicycle's body for collisions: circles of `radius` centred `along` its length from the bottom bracket, covering
 * both mudguards and the bar ends, and how tall it stands parked and with a rider aboard.
 */
export const BIKE_BODY = { along: [-0.6, 0.14, 0.88], radius: 0.3, parkedHeight: 1.15, riddenHeight: 1.9 } as const;

/** The rider's bones, as Traveler builds them. */
const HIP_X = 0.092;
const HIP_Y = 0.82;
const TORSO_Y = 0.81;
const SHOULDER_X = 0.2;
const SHOULDER_Y = 0.42;
const THIGH = 0.39;
const UPPER_ARM = 0.27;
/** In the knee's frame: the ball of the foot, one tread's depth under the sole, is what sits on a pedal spindle. */
export const RIDER_FOOT: Readonly<Point3> = { x: 0, y: -(0.4185 + BIKE.pedalTread), z: 0.09 };
/** In the forearm's frame: the middle of the hand, which closes round a grip. */
export const RIDER_PALM: Readonly<Point3> = { x: 0, y: -0.215, z: 0.009 };
const FOOT_Y = -RIDER_FOOT.y;
const FOOT_Z = RIDER_FOOT.z;
const SHIN = Math.hypot(FOOT_Y, FOOT_Z);
const FOOT_BEND = Math.atan2(FOOT_Z, FOOT_Y);
const PALM_Y = -RIDER_PALM.y;
const PALM_Z = RIDER_PALM.z;
const FOREARM = Math.hypot(PALM_Y, PALM_Z);
const PALM_BEND = Math.atan2(PALM_Z, PALM_Y);
/** A planted foot stands this far out from the frame and behind the bottom bracket. */
const FOOT_OUT = 0.3;
const FOOT_BACK = -0.08;
const ELBOW_FLARE = 0.12;
/** Torso twist and extra lean per radian of steer: turning the bars hard, a rider turns his shoulders with them. */
const TWIST = 0.5;
const TURN_LEAN = 0.17;
/** Pedalling: the push fades as the cadence rises, so a heavy roadster takes a few seconds to reach its cruise. */
const PULL = 0.44;
const EASY_PACE = 6.05;
const SPRINT_PACE = 9.3;
const BRAKING = 3.8;
const REVERSE_SPEED = -0.9;
const GRAVITY = 9.81;
const EPSILON = 1e-6;
const AXIS_Y = Math.sin(BIKE.headTubeAngle);
const AXIS_Z = -Math.cos(BIKE.headTubeAngle);

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const clamp01 = (value: number) => clamp(value, 0, 1);
const finite = (value: number) => Number.isFinite(value);
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const approach = (from: number, to: number, rate: number) => from + clamp(to - from, -rate, rate);
const sideOf = (index: number) => index === 0 ? -1 : 1;
const point = (): Point3 => ({ x: 0, y: 0, z: 0 });

function checkSide(index: number): void {
  if (index !== 0 && index !== 1) throw new Error('A side must be 0 or 1.');
}

export function createRiderPose(): RiderPose {
  return {
    rootX: 0, rootY: BIKE.riderRootY, rootZ: BIKE.riderRootZ, lean: 0.2, twist: 0, headX: -0.08,
    armX: [-0.7, -0.7], armY: [0, 0], armZ: [-ELBOW_FLARE, ELBOW_FLARE], forearm: [-0.9, -0.9],
    legX: [-1, -1], legZ: [-0.1, 0.1], knee: [1, 1],
  };
}

export function createRiderJoints(): RiderJoints {
  return { hands: [point(), point()], feet: [point(), point()] };
}

/** A pedal spindle's centre; the cranks turn with the wheels, so the front pedal pushes down as he rides forward. */
export function pedalSpindle(crank: number, index: number, out: Point3 = point()): Point3 {
  if (!finite(crank)) throw new Error('A pedal needs a finite crank angle.');
  checkSide(index);
  const angle = crank + (index === 0 ? 0 : Math.PI);
  out.x = sideOf(index) * BIKE.pedalX;
  out.y = BIKE.bottomBracketY - Math.sin(angle) * BIKE.crankLength;
  out.z = Math.cos(angle) * BIKE.crankLength;
  return out;
}

/** A point on the fork or the bars, turned with the steering about the raked head tube. Positive steer turns toward +x. */
export function steered(x: number, y: number, z: number, steer: number, out: Point3 = point()): Point3 {
  if (![x, y, z, steer].every(finite)) throw new Error('A steered point must be finite.');
  const vx = x - BIKE.headAxis.x;
  const vy = y - BIKE.headAxis.y;
  const vz = z - BIKE.headAxis.z;
  const c = Math.cos(steer);
  const s = Math.sin(steer);
  const along = (AXIS_Y * vy + AXIS_Z * vz) * (1 - c);
  out.x = BIKE.headAxis.x + vx * c + (AXIS_Y * vz - AXIS_Z * vy) * s;
  out.y = BIKE.headAxis.y + vy * c + AXIS_Z * vx * s + AXIS_Y * along;
  out.z = BIKE.headAxis.z + vz * c - AXIS_Y * vx * s + AXIS_Z * along;
  return out;
}

/** The unit steering axis, for turning the fork's mesh the same way. */
export function steeringAxis(out: Point3 = point()): Point3 {
  out.x = 0;
  out.y = AXIS_Y;
  out.z = AXIS_Z;
  return out;
}

export function gripPoint(steer: number, index: number, out: Point3 = point()): Point3 {
  checkSide(index);
  return steered(sideOf(index) * BIKE.grip.x, BIKE.grip.y, BIKE.grip.z, steer, out);
}

/** Where a planted foot's ball goes, beside the bicycle, in the lean frame; `ground` lifts it onto a kerb or a step. */
export function groundFoot(side: number, roll: number, ground = 0, out: Point3 = point()): Point3 {
  if (![side, roll, ground].every(finite)) throw new Error('A planted foot needs a finite side, roll and ground.');
  const x = (side < 0 ? -1 : 1) * FOOT_OUT;
  // The sole a few millimetres above the ground rather than in it.
  const y = ground - BIKE.pedalTread + 0.004;
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  out.x = x * c - y * s;
  out.y = x * s + y * c;
  out.z = FOOT_BACK;
  return out;
}

/** Bends one leg so the ball of its foot lands on `target` (lean frame), or reaches straight toward it if too far. */
export function solveLeg(pose: RiderPose, index: number, target: Point3): void {
  checkSide(index);
  let tx = target.x - pose.rootX - sideOf(index) * HIP_X;
  let ty = target.y - pose.rootY - HIP_Y;
  let tz = target.z - pose.rootZ;
  let distance = Math.hypot(tx, ty, tz);
  if (!finite(distance)) throw new Error('A leg target must be finite.');
  const longest = THIGH + SHIN - 0.0005;
  const shortest = 0.3;
  if (distance < EPSILON) { tx = 0; ty = -shortest; tz = 0; distance = shortest; }
  const reach = clamp(distance, shortest, longest);
  if (reach !== distance) {
    const scale = reach / distance;
    tx *= scale; ty *= scale; tz *= scale;
    distance = reach;
  }
  const knee = FOOT_BEND + Math.acos(clamp((distance * distance - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN), -1, 1));
  const a = -THIGH - FOOT_Y * Math.cos(knee) - FOOT_Z * Math.sin(knee);
  const b = -FOOT_Y * Math.sin(knee) + FOOT_Z * Math.cos(knee);
  const legZ = Math.asin(clamp(tx / -a, -1, 1));
  pose.legZ[index] = legZ;
  pose.legX[index] = wrap(Math.atan2(tz, ty) - Math.atan2(b, a * Math.cos(legZ)));
  pose.knee[index] = knee;
}

/** Bends one arm so its hand closes on `target` (lean frame), elbow turned out a little; uses the pose's root, lean and twist. */
export function solveArm(pose: RiderPose, index: number, target: Point3): void {
  checkSide(index);
  const side = sideOf(index);
  const gx = target.x - pose.rootX;
  const gy = target.y - pose.rootY - TORSO_Y;
  const gz = target.z - pose.rootZ;
  // Into the torso's frame, whose Euler (lean, twist, 0) is Rx·Ry: undo the lean, then the twist.
  const c = Math.cos(pose.lean);
  const s = Math.sin(pose.lean);
  const py = c * gy + s * gz;
  const pz = -s * gy + c * gz;
  const tc = Math.cos(pose.twist);
  const ts = Math.sin(pose.twist);
  let tx = gx * tc - pz * ts - side * SHOULDER_X;
  let ty = py - SHOULDER_Y;
  let tz = gx * ts + pz * tc;
  let distance = Math.hypot(tx, ty, tz);
  if (!finite(distance)) throw new Error('An arm target must be finite.');
  const longest = UPPER_ARM + FOREARM - 0.0005;
  const shortest = 0.12;
  if (distance < EPSILON) { tx = 0; ty = -shortest; tz = 0; distance = shortest; }
  const reach = clamp(distance, shortest, longest);
  if (reach !== distance) {
    const scale = reach / distance;
    tx *= scale; ty *= scale; tz *= scale;
    distance = reach;
  }
  const forearm = PALM_BEND - Math.acos(clamp((distance * distance - UPPER_ARM * UPPER_ARM - FOREARM * FOREARM) / (2 * UPPER_ARM * FOREARM), -1, 1));
  const a = -UPPER_ARM - PALM_Y * Math.cos(forearm) - PALM_Z * Math.sin(forearm);
  const b = -PALM_Y * Math.sin(forearm) + PALM_Z * Math.cos(forearm);
  // The elbow flares out; further when the hand must reach wide of the shoulder with a nearly straight arm.
  const needed = Math.sqrt(Math.max(0, tx * tx - b * b)) / -a;
  const armZ = side * Math.max(ELBOW_FLARE, Math.asin(clamp(needed + 0.02, 0, 1)));
  const wx = -a * Math.sin(armZ);
  const wy = a * Math.cos(armZ);
  const wz = b;
  const heading = Math.atan2(wz, wx);
  const spread = Math.acos(clamp(tx / Math.hypot(wx, wz), -1, 1));
  const first = wrap(heading - spread);
  const second = wrap(heading + spread);
  const armY = Math.abs(first) <= Math.abs(second) ? first : second;
  const uz = -wx * Math.sin(armY) + wz * Math.cos(armY);
  pose.armX[index] = wrap(Math.atan2(tz, ty) - Math.atan2(uz, wy));
  pose.armY[index] = armY;
  pose.armZ[index] = armZ;
  pose.forearm[index] = forearm;
}

/** The rider on the saddle: feet on the pedals (or one on the ground when stopped), hands on the grips, eyes up the lane. */
export function riderPose(state: RiderState, out: RiderPose = createRiderPose()): RiderPose {
  const ground = state.footGround ?? 0;
  if (![state.crank, state.steer, state.effort, state.footDown, state.footSide, state.roll, ground].every(finite)) {
    throw new Error('A rider pose needs finite inputs.');
  }
  const effort = clamp01(state.effort);
  const down = clamp01(state.footDown);
  const side = state.footSide < 0 ? -1 : 1;
  out.rootX = 0;
  // Stopping, he slides forward off the saddle onto the top tube, which lets a foot reach the ground.
  out.rootY = BIKE.riderRootY - 0.07 * down;
  out.rootZ = BIKE.riderRootZ + 0.08 * down;
  out.lean = 0.2 + 0.14 * effort - 0.06 * down + TURN_LEAN * Math.abs(state.steer);
  out.twist = TWIST * state.steer;
  out.headX = 0.12 - out.lean;
  for (let i = 0; i < 2; i++) {
    const target = pedalSpindle(state.crank, i, scratchTarget);
    if (sideOf(i) === side && down > 0) {
      const planted = groundFoot(side, state.roll, ground, scratchGround);
      // The foot lifts up and out of the pedal's way on its way down, and back.
      const lift = Math.sin(Math.PI * down);
      target.x += (planted.x - target.x) * down + side * 0.06 * lift;
      target.y += (planted.y - target.y) * down + 0.09 * lift;
      target.z += (planted.z - target.z) * down;
    }
    solveLeg(out, i, target);
    solveArm(out, i, gripPoint(state.steer, i, scratchGrip));
  }
  return out;
}

const scratchTarget = point();
const scratchGround = point();
const scratchGrip = point();

/** Forward kinematics, exactly as three.js would place them: each hand's middle and each foot's ball, in the lean frame. */
export function riderJoints(pose: RiderPose, out: RiderJoints = createRiderJoints()): RiderJoints {
  const values = [pose.rootX, pose.rootY, pose.rootZ, pose.lean, pose.twist, pose.headX,
    ...pose.armX, ...pose.armY, ...pose.armZ, ...pose.forearm, ...pose.legX, ...pose.legZ, ...pose.knee];
  if (!values.every(finite)) throw new Error('A rider pose must be finite.');
  const leanCos = Math.cos(pose.lean);
  const leanSin = Math.sin(pose.lean);
  const twistCos = Math.cos(pose.twist);
  const twistSin = Math.sin(pose.twist);
  for (let i = 0; i < 2; i++) {
    const side = sideOf(i);
    const f = pose.forearm[i];
    let x = 0;
    let y = -UPPER_ARM - PALM_Y * Math.cos(f) - PALM_Z * Math.sin(f);
    let z = -PALM_Y * Math.sin(f) + PALM_Z * Math.cos(f);
    let t = pose.armZ[i];
    [x, y] = [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
    t = pose.armY[i];
    [x, z] = [x * Math.cos(t) + z * Math.sin(t), -x * Math.sin(t) + z * Math.cos(t)];
    t = pose.armX[i];
    [y, z] = [y * Math.cos(t) - z * Math.sin(t), y * Math.sin(t) + z * Math.cos(t)];
    x += side * SHOULDER_X;
    y += SHOULDER_Y;
    [x, z] = [x * twistCos + z * twistSin, -x * twistSin + z * twistCos];
    [y, z] = [y * leanCos - z * leanSin, y * leanSin + z * leanCos];
    const hand = out.hands[i];
    hand.x = pose.rootX + x;
    hand.y = pose.rootY + TORSO_Y + y;
    hand.z = pose.rootZ + z;
    const k = pose.knee[i];
    x = 0;
    y = -THIGH - FOOT_Y * Math.cos(k) - FOOT_Z * Math.sin(k);
    z = -FOOT_Y * Math.sin(k) + FOOT_Z * Math.cos(k);
    t = pose.legZ[i];
    [x, y] = [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
    t = pose.legX[i];
    [y, z] = [y * Math.cos(t) - z * Math.sin(t), y * Math.sin(t) + z * Math.cos(t)];
    const foot = out.feet[i];
    foot.x = pose.rootX + side * HIP_X + x;
    foot.y = pose.rootY + HIP_Y + y;
    foot.z = pose.rootZ + z;
  }
  return out;
}

/** The pitch of a sole in the lean frame, so a pedal under it can turn flush with it. */
export function soleAngle(pose: RiderPose, index: number): number {
  checkSide(index);
  const x = pose.legX[index];
  const z = pose.legZ[index];
  const k = pose.knee[index];
  const up = Math.cos(k) * Math.cos(z);
  return Math.atan2(up * Math.sin(x) + Math.sin(k) * Math.cos(x), up * Math.cos(x) - Math.sin(k) * Math.sin(x));
}

export class BikeBody {
  x = 0;
  z = 0;
  yaw = 0;
  speed = 0;
  steer = 0;
  lean = 0;
  crank = 0;
  wheel = 0;
  bumped = false;
  /** Where the cranks come to rest when he stops pedalling; null leaves them level. */
  restCrank: number | null = null;
  private intended = 0;
  private wobble = 0;
  private backing = 0;
  private result = { dx: 0, dz: 0 };

  reset(x: number, z: number, yaw: number): void {
    if (![x, z, yaw].every(finite)) throw new Error('A bike reset needs a finite position and heading.');
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.speed = 0;
    this.steer = 0;
    this.lean = 0;
    this.crank = 0;
    this.wheel = 0;
    this.bumped = false;
    this.restCrank = null;
    this.intended = 0;
    this.wobble = 0;
    this.backing = 0;
    this.result.dx = 0;
    this.result.dz = 0;
  }

  /** Advances the ride by `dt` on a slope (rise over run, positive uphill) and returns the move it wants to make. */
  step(dt: number, input: BikeInput, slope: number): { dx: number; dz: number } {
    if (![dt, input.pedal, input.brake, input.steer, slope].every(finite) || dt < 0) throw new Error('A bike step needs finite inputs.');
    this.bumped = false;
    const pedal = clamp01(input.pedal);
    const brake = clamp01(input.brake);
    // Held on the brake at a standstill, he paddles the bicycle backwards with his feet; the handbrake just holds him.
    this.backing = brake > 0.5 && !input.handbrake && pedal < 0.02 && this.speed <= 0.05 ? this.backing + dt : 0;
    if (this.backing > 0.3) this.speed = approach(this.speed, REVERSE_SPEED, 2 * dt);
    else if (this.speed < 0) this.speed = approach(this.speed, 0, 3 * dt);
    else {
      // Cruises near 4.1 m/s, sprints near 6; rough stone lanes coast him to a stop in about eight seconds.
      const drive = pedal * PULL * Math.max(0, (input.sprint ? SPRINT_PACE : EASY_PACE) - this.speed);
      const drag = 0.03 * this.speed * this.speed + 0.35;
      this.speed = Math.max(0, this.speed + (drive - GRAVITY * slope - drag - brake * BRAKING) * dt);
    }
    const pace = Math.abs(this.speed);
    const maxSteer = clamp(BIKE.maxSteer - Math.max(0, pace - 1.1) * 0.072, 0.2, BIKE.maxSteer);
    this.steer = approach(this.steer, clamp(input.steer, -1, 1) * maxSteer, 2.5 * dt);
    this.wobble += dt * (1.7 + pace * 0.25);
    const wobble = pace < 1.2 ? Math.sin(this.wobble) * (1.2 - pace) * 0.055 : 0;
    const turnSteer = this.steer + wobble;
    this.yaw += this.speed * Math.tan(turnSteer) / BIKE.wheelbase * dt;
    const balance = clamp(Math.atan(this.speed * this.speed * Math.tan(turnSteer) / (GRAVITY * BIKE.wheelbase)), -BIKE.maxLean, BIKE.maxLean);
    this.lean += (balance - this.lean) * (1 - Math.exp(-6 * dt));
    if (pedal > 0.02 && this.speed > 0) this.crank = wrap(this.crank + this.speed / BIKE.wheelRadius / BIKE.driveRatio * dt);
    else {
      const rest = this.restCrank ?? (Math.abs(wrap(this.crank)) < Math.abs(wrap(this.crank - Math.PI)) ? 0 : Math.PI);
      this.crank = wrap(this.crank + wrap(rest - this.crank) * (1 - Math.exp(-2.2 * dt)));
    }
    this.wheel = wrap(this.wheel + this.speed / BIKE.wheelRadius * dt);
    this.intended = this.speed * dt;
    this.result.dx = Math.sin(this.yaw) * this.intended;
    this.result.dz = Math.cos(this.yaw) * this.intended;
    return this.result;
  }

  /** Takes the move collisions allowed; running into something scrubs speed down to what was achieved. */
  commit(movedX: number, movedZ: number, dt: number): void {
    if (![movedX, movedZ, dt].every(finite) || dt < 0) throw new Error('A bike commit needs finite movement and time.');
    const moved = Math.hypot(movedX, movedZ);
    const intended = Math.abs(this.intended);
    this.bumped = this.speed > 2 && intended > EPSILON && moved < intended * 0.3;
    if (dt > EPSILON && intended > EPSILON) {
      if (this.speed > 0) this.speed = Math.min(this.speed, moved / dt);
      else if (this.speed < 0) this.speed = Math.max(this.speed, -moved / dt);
    }
    this.x += movedX;
    this.z += movedZ;
  }
}
