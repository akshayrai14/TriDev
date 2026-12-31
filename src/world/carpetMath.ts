const GRAVITY = 9.81;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const smooth01 = (value: number) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};
const smoother01 = (value: number) => {
  const t = clamp01(value);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const smooth = (from: number, to: number, value: number) => smooth01((value - from) / (to - from));
const smoother = (from: number, to: number, value: number) => smoother01((value - from) / (to - from));
const finite = (value: number) => Number.isFinite(value);
const angleDelta = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export const RUB = {
  rub: 0,
  glint: 1.25,
  smoke: 1.35,
  swirl: 2.1,
  burst: 3.4,
  unroll: 3.75,
  unrolled: 5,
  step: 5.25,
  aboard: 6.2,
  lift: 6.35,
  flight: 9.2,
} as const;

export interface CarpetFlight {
  x: number;
  y: number;
  z: number;
  spin: number;
}

export interface CarpetInput {
  throttle: number;
  turn: number;
  climb: number;
}

export const CARPET = {
  cruise: 7,
  fast: 14,
  slow: 1.5,
  climb: 3.5,
  maxBank: 0.55,
  ceiling: 70,
  clearance: 0.6,
} as const;

export function rubTimeScale(t: number): number {
  if (!finite(t)) throw new Error('Rub time must be finite.');
  const down = smoother(0.35, RUB.burst, t);
  const up = smoother(RUB.aboard, RUB.flight, t);
  return Math.max(0.2, 1 - 0.78 * down * (1 - up));
}

export function rubStroke(t: number): number {
  if (!finite(t)) throw new Error('Rub time must be finite.');
  if (t < RUB.rub || t > RUB.glint) return 0;
  const u = (t - RUB.rub) / (RUB.glint - RUB.rub);
  return Math.sin(u * Math.PI * 3) ** 2;
}

export function smokeRate(t: number): number {
  if (!finite(t)) throw new Error('Smoke time must be finite.');
  if (t < RUB.smoke || t > RUB.unrolled) return 0;
  const rise = smooth(RUB.smoke, RUB.swirl + 0.35, t);
  const fall = 1 - smooth(RUB.burst + 0.35, RUB.unrolled, t);
  return 114 * rise * fall;
}

export function swirlAmount(t: number): number {
  if (!finite(t)) throw new Error('Swirl time must be finite.');
  if (t < RUB.swirl || t > RUB.burst + 0.9) return 0;
  return smooth(RUB.swirl, RUB.burst - 0.25, t) * (1 - smooth(RUB.burst + 0.2, RUB.burst + 0.9, t));
}

export function burstFlash(t: number): number {
  if (!finite(t)) throw new Error('Burst time must be finite.');
  const d = Math.abs(t - RUB.burst);
  return d >= 0.42 ? 0 : Math.exp(-36 * d * d) * (1 - smooth(0.26, 0.42, d));
}

export function carpetUnroll(t: number): number {
  if (!finite(t)) throw new Error('Unroll time must be finite.');
  return smoother(RUB.unroll, RUB.unrolled, t);
}

export function carpetFly(t: number, out: CarpetFlight): CarpetFlight {
  if (!finite(t)) throw new Error('Carpet flight time must be finite.');
  const u = smoother(RUB.smoke, RUB.unroll, t);
  const arc = Math.sin(u * Math.PI);
  out.x = 0.35 * Math.sin(u * Math.PI * 2.4) * (1 - u);
  out.y = 0.15 + 1.25 * arc;
  out.z = 0.15 + 1.45 * u;
  out.spin = (1 - u) * (Math.PI * 3.5) + 0.18 * Math.sin(u * Math.PI * 2);
  return out;
}

export function carpetLift(t: number): number {
  if (!finite(t)) throw new Error('Lift time must be finite.');
  return 4.5 * smoother(RUB.lift, RUB.flight, t);
}

export class CarpetBody {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  speed = 0;
  bank = 0;
  pitch = 0;
  climbRate = 0;

  reset(x: number, y: number, z: number, yaw: number): void {
    if (!finite(x) || !finite(y) || !finite(z) || !finite(yaw)) throw new Error('A carpet reset needs finite coordinates.');
    this.x = x;
    this.y = y;
    this.z = z;
    this.yaw = yaw;
    this.speed = CARPET.cruise;
    this.bank = 0;
    this.pitch = 0;
    this.climbRate = 0;
  }

  step(
    dt: number,
    input: CarpetInput,
    floor: (x: number, z: number) => number,
    bounds: (x: number, z: number) => boolean,
  ): void {
    if (!finite(dt) || dt < 0 || !finite(input.throttle) || !finite(input.turn) || !finite(input.climb)) {
      throw new Error('A carpet step needs finite input.');
    }
    if (dt === 0) return;
    const throttle = clamp(input.throttle, -1, 1);
    const turn = clamp(input.turn, -1, 1);
    const climb = clamp(input.climb, -1, 1);
    const currentFloor = floor(this.x, this.z);
    if (!finite(currentFloor)) throw new Error('The carpet floor height must be finite.');

    const targetSpeed = throttle >= 0
      ? CARPET.cruise + (CARPET.fast - CARPET.cruise) * throttle
      : CARPET.cruise + (CARPET.cruise - CARPET.slow) * throttle;
    this.speed += (targetSpeed - this.speed) * (1 - Math.exp(-2.2 * dt));
    this.bank += (turn * CARPET.maxBank - this.bank) * (1 - Math.exp(-4.8 * dt));
    this.yaw += GRAVITY * Math.tan(this.bank) / Math.max(this.speed, 3) * dt;

    const headingX = Math.sin(this.yaw);
    const headingZ = Math.cos(this.yaw);
    const aheadT = 1.5;
    const aheadDistance = Math.max(2.5, this.speed * aheadT);
    const aheadFloor = floor(this.x + headingX * aheadDistance, this.z + headingZ * aheadDistance);
    if (!finite(aheadFloor)) throw new Error('The carpet floor height must be finite.');
    const aheadMin = aheadFloor + CARPET.clearance;
    const preClimb = Math.max(0, (aheadMin - this.y) / aheadT);
    // A descent eases off over the last few metres above whatever is below or ahead, so it settles instead of bouncing.
    const room = this.y - Math.max(currentFloor + CARPET.clearance, aheadMin);
    const wanted = climb * CARPET.climb * (climb < 0 ? clamp01(room / 2.5) : 1);
    // A roof ahead overrides a dive; otherwise the rider's climb or descent stands.
    const targetClimb = clamp(preClimb > 0 ? Math.max(wanted, preClimb) : wanted, -CARPET.climb, CARPET.climb);
    this.climbRate += (targetClimb - this.climbRate) * (1 - Math.exp(-3.6 * dt));

    const oldX = this.x;
    const oldZ = this.z;
    const nextX = this.x + headingX * this.speed * dt;
    const nextZ = this.z + headingZ * this.speed * dt;
    if (bounds(nextX, nextZ)) {
      this.x = nextX;
      this.z = nextZ;
    } else {
      const backYaw = Math.atan2(oldX - nextX, oldZ - nextZ);
      this.yaw += angleDelta(this.yaw, backYaw) * Math.min(1, dt * 1.8);
      this.speed = Math.min(this.speed, CARPET.cruise);
    }

    this.y += this.climbRate * dt;
    const floorHere = floor(this.x, this.z);
    if (!finite(floorHere)) throw new Error('The carpet floor height must be finite.');
    const minY = floorHere + CARPET.clearance;
    if (this.y < minY) {
      this.y += (minY - this.y) * Math.min(1, dt * 5.5);
      this.climbRate = Math.max(this.climbRate, 0);
      if (this.y < minY - 0.02) this.y = minY - 0.02;
    }
    if (this.y > CARPET.ceiling) {
      this.y = CARPET.ceiling;
      this.climbRate = Math.min(0, this.climbRate);
    }

    const climbPitch = clamp(this.climbRate / CARPET.climb, -1, 1) * 0.25;
    const speedPitch = -0.08 * clamp01((this.speed - CARPET.cruise) / (CARPET.fast - CARPET.cruise));
    this.pitch += (climbPitch + speedPitch - this.pitch) * (1 - Math.exp(-4.5 * dt));
  }

  land(groundY: number, dt: number): boolean {
    if (!finite(groundY) || !finite(dt) || dt < 0) throw new Error('A carpet landing needs finite input.');
    if (dt === 0) return this.y <= groundY + CARPET.clearance + 0.01;
    this.speed += (0 - this.speed) * (1 - Math.exp(-3.2 * dt));
    this.bank += (0 - this.bank) * (1 - Math.exp(-5 * dt));
    this.pitch += (0 - this.pitch) * (1 - Math.exp(-5 * dt));
    const target = groundY + CARPET.clearance;
    this.y = Math.max(target, this.y - 1.6 * dt);
    this.climbRate = this.y <= target + 0.001 ? 0 : -1.6;
    if (this.y <= target + 0.001) {
      this.y = target;
      this.speed = Math.abs(this.speed) < 0.05 ? 0 : this.speed;
      return true;
    }
    return false;
  }

  hoverBob(time: number): number {
    if (!finite(time)) throw new Error('Hover time must be finite.');
    return Math.sin(time * 1.7) * 0.03 + Math.sin(time * 2.9 + 0.4) * 0.01;
  }
}
