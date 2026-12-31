import { RIVER_EDGE, ROUTE_LENGTH, shoreX } from './ghatMath';
import { riverBed } from './swimMath';
import { sandEdge, WATER_LEVEL } from './waterMath';

const GRAVITY = 9.81;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (from: number, to: number, value: number) => {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const easeInOut = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t));
const easeOut = (t: number) => 1 - (1 - clamp01(t)) ** 3;
const easeIn = (t: number) => clamp01(t) ** 2;

export const PIRATE_NAME = 'Black Pearl';

/** Words that can be typed while exploring. */
export const COMMANDS = ['pearl', 'aladin'] as const;
export type Command = (typeof COMMANDS)[number];
export const COMMAND_TIMEOUT = 2.5;
/** Letters of a word typed before it is taken from the controls; a lone first letter may just be a control. */
const COMMAND_HOLD = 2;

/**
 * Collects letters typed while exploring. Once two keys start a known word, the
 * rest of that word is held back from the controls, so typing "pearl" does not
 * also interact or push off. The first letter still reaches them: the A of
 * "aladin" is also a strafe, and holding it must go on strafing.
 */
export class CommandBuffer {
  private typed = '';
  private lastKeyAt = -Infinity;

  constructor(readonly words: readonly string[] = COMMANDS, readonly timeout = COMMAND_TIMEOUT) {
    if (!words.length || words.some(word => !/^[a-z]+$/.test(word))) throw new Error('Commands must be lower-case words.');
    if (!(timeout > 0)) throw new Error('A command timeout must be positive.');
  }

  /** The word being typed, once it is two letters in, or '' once it has timed out. */
  text(now: number): string {
    const typed = this.current(now);
    return typed.length >= COMMAND_HOLD ? typed : '';
  }

  /** Offers a key; true when it belongs to a word being typed and must not reach the controls. */
  feed(key: string, now: number): boolean {
    if (!Number.isFinite(now)) throw new Error('Key times must be finite.');
    const letter = key.length === 1 ? key.toLowerCase() : '';
    if (!/^[a-z]$/.test(letter)) return false;
    const next = this.current(now) + letter;
    const word = this.words.some(w => w.startsWith(next)) ? next : this.words.some(w => w.startsWith(letter)) ? letter : '';
    this.typed = word;
    this.lastKeyAt = word ? now : -Infinity;
    return word.length >= COMMAND_HOLD;
  }

  private current(now: number): string {
    return now - this.lastKeyAt > this.timeout ? '' : this.typed;
  }

  /** Enter: the complete word typed, or null. The buffer is cleared either way. */
  submit(now: number): string | null {
    const typed = this.text(now);
    this.clear();
    return this.words.includes(typed) ? typed : null;
  }

  clear(): void {
    this.typed = '';
    this.lastKeyAt = -Infinity;
  }
}

export const THROW_SPEED = 14;
export const THROW_ELEVATION = 0.6;
export interface ThrowPlan {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Seconds until it meets the water. */
  time: number;
  landX: number;
  landZ: number;
}

/** An overarm throw from the hand at (x, y, z) along `heading`, to where it meets the surface. */
export function planThrow(
  x: number, y: number, z: number, heading: number, surface = WATER_LEVEL, speed = THROW_SPEED, elevation = THROW_ELEVATION,
): ThrowPlan {
  if (![x, y, z, heading, surface, speed, elevation].every(Number.isFinite) || speed <= 0) {
    throw new Error('A throw needs a finite position, heading and a positive speed.');
  }
  const flat = speed * Math.cos(elevation);
  const vx = Math.sin(heading) * flat;
  const vz = Math.cos(heading) * flat;
  const vy = speed * Math.sin(elevation);
  const discriminant = vy * vy + 2 * GRAVITY * (y - surface);
  if (discriminant < 0) throw new Error('The throw starts too far below the water to reach it.');
  const time = (vy + Math.sqrt(discriminant)) / GRAVITY;
  return { x, y, z, vx, vy, vz, time, landX: x + vx * time, landZ: z + vz * time };
}

export function throwPoint(plan: ThrowPlan, t: number, out: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  out.x = plan.x + plan.vx * t;
  out.y = plan.y + plan.vy * t - 0.5 * GRAVITY * t * t;
  out.z = plan.z + plan.vz * t;
  return out;
}

/** River water at least `depth` deep, clear of the ghat steps and the sandbank. */
export function openWater(x: number, z: number, depth = 0.6): boolean {
  if (![x, z].every(Number.isFinite) || z > -1 || z < -ROUTE_LENGTH + 1) return false;
  return x - shoreX(z) >= RIVER_EDGE + 0.4 && x <= sandEdge(z) - 0.5 && WATER_LEVEL - riverBed(x, z) >= depth;
}

/** Room the rising ship keeps from the ghat edge and from the sandbank, in metres. */
export const GHAT_CLEARANCE = 9;
export const SAND_CLEARANCE = 12;
export interface RiseSpot { x: number; z: number; yaw: number }

/** Whether a hull this size, lying along the river, floats clear of the bed with room from both banks. */
export function hullFits(x: number, z: number, length: number, beam: number, draft: number): boolean {
  const half = length / 2;
  if (z + half + 4 > -2 || z - half - 4 < -ROUTE_LENGTH + 2) return false;
  for (const along of [-half, 0, half]) {
    const at = z + along;
    if (x - beam / 2 - (shoreX(at) + RIVER_EDGE) < GHAT_CLEARANCE) return false;
    if (sandEdge(at) - (x + beam / 2) < SAND_CLEARANCE) return false;
    for (const side of [-1, 1]) if (WATER_LEVEL - riverBed(x + side * beam / 2, at) < draft + 0.9) return false;
  }
  return true;
}

/**
 * Where a ship can come up near a point on the river: moving out from the
 * nearer bank and along the stream until the hull has depth and room, and
 * `clear` confirms no boat, pier or bathing area is in the way. The bow
 * points downstream (-z) by default, or up the course (+z) in the story.
 */
export function findRiseSpot(
  fromX: number, fromZ: number, clear: (x: number, z: number, yaw: number) => boolean,
  length = 31, beam = 8.6, draft = 1.3, yaw = Math.PI,
): RiseSpot | null {
  if (![fromX, fromZ, length, beam, draft].every(Number.isFinite) || length <= 0 || beam <= 0) {
    throw new Error('A rise spot needs a finite starting point and hull size.');
  }
  const outward = fromX - shoreX(fromZ) - RIVER_EDGE <= sandEdge(fromZ) - fromX ? 1 : -1;
  for (let s = 0; s <= 96; s += 3) {
    for (const dz of [0, -9, 9, -18, 18, -27, 27]) {
      const x = fromX + outward * s;
      const z = fromZ + dz;
      if (hullFits(x, z, length, beam, draft) && clear(x, z, yaw)) return { x, z, yaw };
    }
  }
  return null;
}

/**
 * The rise, in story seconds from the first stirring: the water churns, the
 * mastheads break the surface, the hull bursts up bow-high, slams back down
 * and rocks itself still.
 */
export const RISE = { masts: 1.8, breach: 4.4, peak: 5.6, slam: 6.3, settled: 11 } as const;
export const SUNK_DEPTH = 36;
export interface ShipLift { y: number; pitch: number; roll: number }

export function risePose(t: number, out: ShipLift = { y: 0, pitch: 0, roll: 0 }): ShipLift {
  if (!Number.isFinite(t)) throw new Error('Rise time must be finite.');
  if (t < RISE.masts) {
    out.y = -SUNK_DEPTH;
    out.pitch = out.roll = 0;
  } else if (t < RISE.breach) {
    const u = (t - RISE.masts) / (RISE.breach - RISE.masts);
    out.y = -SUNK_DEPTH + (SUNK_DEPTH - 6) * easeInOut(u);
    out.pitch = -0.12 * easeInOut(u);
    out.roll = 0.02 * Math.sin(u * Math.PI);
  } else if (t < RISE.peak) {
    const u = (t - RISE.breach) / (RISE.peak - RISE.breach);
    out.y = -6 + 7.7 * easeOut(u);
    out.pitch = -0.12 - 0.1 * Math.sin(u * Math.PI / 2);
    out.roll = 0.025 * Math.sin(u * Math.PI);
  } else if (t < RISE.slam) {
    const u = easeIn((t - RISE.peak) / (RISE.slam - RISE.peak));
    out.y = 1.7 - 2.2 * u;
    out.pitch = -0.22 + 0.29 * u;
    out.roll = 0;
  } else {
    // A damped rocking; faded out entirely by the time the river takes over.
    const s = t - RISE.slam;
    const fade = 1 - smooth(RISE.settled - 1.2, RISE.settled, t);
    out.y = -0.5 * Math.exp(-0.9 * s) * Math.cos(2.2 * s) * fade;
    out.pitch = 0.07 * Math.exp(-s) * Math.cos(1.9 * s) * fade;
    out.roll = 0.045 * Math.exp(-0.8 * s) * Math.sin(1.6 * s) * fade;
  }
  return out;
}

/** Story seconds per real second: slow motion from just before the hull breaks the surface until after the slam. */
export function riseTimeScale(t: number): number {
  return 1 - 0.62 * smooth(3.6, RISE.breach, t) * (1 - smooth(RISE.slam, RISE.slam + 1, t));
}

/** How much the view hands over from the traveller to the ship during the rise. */
export function riseShotWeight(t: number): number {
  return smooth(0.1, 1.3, t) * (1 - smooth(RISE.settled - 1.8, RISE.settled + 0.3, t));
}

/** A recalled ship goes down by the bow, then all at once. */
export const SINK_TIME = 5;
export function sinkPose(t: number, out: ShipLift = { y: 0, pitch: 0, roll: 0 }): ShipLift {
  if (!Number.isFinite(t)) throw new Error('Sink time must be finite.');
  const u = clamp01(t / SINK_TIME);
  out.y = -SUNK_DEPTH * easeIn(u) * (0.35 + 0.65 * u);
  out.pitch = 0.11 * smooth(0, 0.35, u);
  out.roll = 0.035 * Math.sin(u * Math.PI);
  return out;
}

/** True when `value` passes `at` between two samples, in either direction. */
export function crossed(previous: number, value: number, at: number): boolean {
  return previous < at !== value < at;
}

export interface PathPoint { x: number; y: number; z: number }

/** How a ship is boarded from the water and sailed, in the ship's own frame with the bow toward +z. */
export interface ShipDeck {
  /** The starboard rope ladder, from its foot in the water up to the rail; the port ladder mirrors it. */
  ladder: readonly PathPoint[];
  /** From just inside the rail to where the captain stands to sail her. */
  walk: readonly PathPoint[];
  /** Heading at the end of the walk, in the ship's frame; 0 faces the bow. */
  facing: number;
  /** Where the captain springs over the starboard rail from the helm, and the rail's height above that deck; the port side mirrors it. */
  dive: PathPoint;
  rail: number;
  /** Camera focus above the captain's feet, and the base chase distance. */
  eye: number;
  chase: number;
}

export function pathLength(points: readonly PathPoint[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y, points[i].z - points[i - 1].z);
  }
  return length;
}

/** The point `distance` along a walk and the heading of the leg it lies on. */
export function samplePath(points: readonly PathPoint[], distance: number, out: PathPoint): number {
  if (points.length < 2) throw new Error('A walk needs at least two points.');
  let left = Math.max(0, distance);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const leg = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const heading = Math.atan2(b.x - a.x, b.z - a.z);
    if (left <= leg || i === points.length - 1) {
      const k = leg > 1e-6 ? Math.min(1, left / leg) : 1;
      out.x = a.x + (b.x - a.x) * k;
      out.y = a.y + (b.y - a.y) * k;
      out.z = a.z + (b.z - a.z) * k;
      return heading;
    }
    left -= leg;
  }
  return 0;
}

/** Hand over hand up a rope ladder: slower than stairs, and each rung is a pull. */
export const LADDER_SPEED = 0.95;
export function ladderTime(height: number): number {
  if (!Number.isFinite(height) || height < 0) throw new Error('A ladder height must be finite and positive.');
  return height / LADDER_SPEED;
}
