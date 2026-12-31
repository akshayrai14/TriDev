import { seededRandom } from './math';

export interface PeepalPoint { x: number; y: number; z: number }
export interface PeepalSegment { from: PeepalPoint; to: PeepalPoint; r0: number; r1: number; depth: number }
export interface PeepalCollider { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number; step?: boolean }

export const TRUNK_RADIUS = 0.75;
export const CHABUTRA = { radius: 2.7, height: 0.42, stepRadius: 3.1, stepHeight: 0.2 } as const;
export const PEEPAL_FORK = { x: -0.06, y: 4.58, z: 0.04 } as const;
export const PEEPAL_LIMB: readonly PeepalPoint[] = [
  PEEPAL_FORK,
  { x: 2.15, y: 4.9, z: 0.34 },
  { x: 5.15, y: 5.3, z: 0.72 },
  { x: 8.35, y: 5.7, z: 0.36 },
  { x: 11.35, y: 5.98, z: -0.24 },
  { x: 14.45, y: 6.1, z: -0.82 },
] as const;
/** Where the climb begins: at the foot of the trunk on its landward (-x) side, up on the chabutra, clear of the root flare. */
export const PEEPAL_CLIMB = {
  start: { x: -1.85, y: CHABUTRA.height, z: 0.02 },
} as const;

export const PEEPAL_COLLIDERS: readonly PeepalCollider[] = [
  { minX: -3.1, maxX: 3.1, minY: 0, maxY: CHABUTRA.stepHeight, minZ: -1.18, maxZ: 1.18, step: true },
  { minX: -1.18, maxX: 1.18, minY: 0, maxY: CHABUTRA.stepHeight, minZ: -3.1, maxZ: 3.1, step: true },
  { minX: -2.7, maxX: 2.7, minY: CHABUTRA.stepHeight, maxY: CHABUTRA.height, minZ: -1.0, maxZ: 1.0, step: true },
  { minX: -1.0, maxX: 1.0, minY: CHABUTRA.stepHeight, maxY: CHABUTRA.height, minZ: -2.7, maxZ: 2.7, step: true },
  { minX: -0.98, maxX: 0.98, minY: CHABUTRA.height, maxY: 4.25, minZ: -0.95, maxZ: 0.95 },
  { minX: -1.55, maxX: 1.25, minY: CHABUTRA.height, maxY: 1.35, minZ: -1.3, maxZ: 1.3 },
] as const;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};
const finite = (...values: number[]) => values.every(Number.isFinite);

const SEGMENT_LENGTHS = (() => {
  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < PEEPAL_LIMB.length; i++) {
    const a = PEEPAL_LIMB[i - 1];
    const b = PEEPAL_LIMB[i];
    total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    lengths.push(total);
  }
  return lengths;
})();
const LIMB_LENGTH = SEGMENT_LENGTHS[SEGMENT_LENGTHS.length - 1];

export function limbLength(): number {
  return LIMB_LENGTH;
}

export function limbPoint(s: number, out: PeepalPoint): PeepalPoint {
  if (!Number.isFinite(s)) throw new Error('Limb distance must be finite.');
  const distance = Math.min(LIMB_LENGTH, Math.max(0, s));
  let previous = 0;
  for (let i = 1; i < PEEPAL_LIMB.length; i++) {
    const end = SEGMENT_LENGTHS[i - 1];
    if (distance <= end || i === PEEPAL_LIMB.length - 1) {
      const a = PEEPAL_LIMB[i - 1];
      const b = PEEPAL_LIMB[i];
      const leg = end - previous;
      const k = leg > 1e-9 ? (distance - previous) / leg : 0;
      out.x = a.x + (b.x - a.x) * k;
      out.y = a.y + (b.y - a.y) * k;
      out.z = a.z + (b.z - a.z) * k;
      return out;
    }
    previous = end;
  }
  const tip = PEEPAL_LIMB[PEEPAL_LIMB.length - 1];
  out.x = tip.x;
  out.y = tip.y;
  out.z = tip.z;
  return out;
}

function limbLeg(s: number): number {
  const distance = Math.min(LIMB_LENGTH, Math.max(0, s));
  for (let i = 0; i < SEGMENT_LENGTHS.length; i++) if (distance <= SEGMENT_LENGTHS[i] || i === SEGMENT_LENGTHS.length - 1) return i + 1;
  return PEEPAL_LIMB.length - 1;
}

export function limbHeading(s: number): number {
  if (!Number.isFinite(s)) throw new Error('Limb distance must be finite.');
  const i = limbLeg(s);
  const a = PEEPAL_LIMB[i - 1];
  const b = PEEPAL_LIMB[i];
  return Math.atan2(b.x - a.x, b.z - a.z);
}

export function limbSlope(s: number): number {
  if (!Number.isFinite(s)) throw new Error('Limb distance must be finite.');
  const i = limbLeg(s);
  const a = PEEPAL_LIMB[i - 1];
  const b = PEEPAL_LIMB[i];
  const flat = Math.hypot(b.x - a.x, b.z - a.z);
  return Math.atan2(b.y - a.y, flat);
}

export function limbRadius(s: number): number {
  if (!Number.isFinite(s)) throw new Error('Limb distance must be finite.');
  const u = clamp01(s / LIMB_LENGTH);
  return 0.56 + (0.22 - 0.56) * (u * 0.86 + 0.14 * smooth(u));
}

export function nearestOnLimb(x: number, y: number, z: number): { s: number; distance: number } {
  if (!finite(x, y, z)) throw new Error('Nearest limb point needs a finite position.');
  let bestS = 0;
  let bestDistance = Infinity;
  let travelled = 0;
  for (let i = 1; i < PEEPAL_LIMB.length; i++) {
    const a = PEEPAL_LIMB[i - 1];
    const b = PEEPAL_LIMB[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const len2 = dx * dx + dy * dy + dz * dz;
    const u = len2 > 1e-9 ? clamp01(((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / len2) : 0;
    const px = a.x + dx * u;
    const py = a.y + dy * u;
    const pz = a.z + dz * u;
    const distance = Math.hypot(x - px, y - py, z - pz);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestS = travelled + Math.sqrt(len2) * u;
    }
    travelled += Math.sqrt(len2);
  }
  return { s: bestS, distance: bestDistance };
}

/** The trunk's centre line: flared into the chabutra, fluted, and domed off just under the fork's saddle. */
const TRUNK_TOP = 4.3;
const TRUNK_NODES = 7;
/** Sides of the trunk's bark tube. Its flutes are sampled at these, so the climb's contact maths uses them too. */
export const TRUNK_SIDES = 18;

const axisA: PeepalPoint = { x: 0, y: 0, z: 0 };
const axisB: PeepalPoint = { x: 0, y: 0, z: 0 };
const barkAxis: PeepalPoint = { x: 0, y: 0, z: 0 };


export function trunkRadiusAt(y: number): number {
  if (!Number.isFinite(y)) throw new Error('Trunk height must be finite.');
  const i = Math.min(TRUNK_NODES, Math.max(0, (y - CHABUTRA.height) / (TRUNK_TOP - CHABUTRA.height) * TRUNK_NODES));
  const lower = Math.floor(i);
  const upper = Math.min(TRUNK_NODES, lower + 1);
  const k = i - lower;
  return trunkNodeRadius(lower) + (trunkNodeRadius(upper) - trunkNodeRadius(lower)) * k;
}

function trunkNodeRadius(i: number): number {
  return 0.7 + 0.5 * (1 - i / TRUNK_NODES) ** 1.5 + (i === 0 ? 0.14 : 0);
}

/** A node of the trunk's centre line: tucked into the chabutra at the foot, then wandering a little as it rises. */
function trunkNode(i: number, out: PeepalPoint): PeepalPoint {
  out.x = i === 0 ? -0.12 : Math.sin(i * 0.82) * 0.09;
  out.y = CHABUTRA.height - (i === 0 ? 0.05 : 0) + (TRUNK_TOP - CHABUTRA.height) * i / TRUNK_NODES;
  out.z = i === 0 ? 0.07 : Math.cos(i * 0.67) * 0.08;
  return out;
}

/** Where the trunk's centre line passes height `y`. */
export function trunkAxisAt(y: number, out: PeepalPoint): PeepalPoint {
  if (!Number.isFinite(y)) throw new Error('Trunk height must be finite.');
  const i = Math.min(TRUNK_NODES, Math.max(0, (y - CHABUTRA.height) / (TRUNK_TOP - CHABUTRA.height) * TRUNK_NODES));
  const lower = Math.min(TRUNK_NODES - 1, Math.floor(i));
  const k = i - lower;
  trunkNode(lower, axisA);
  trunkNode(lower + 1, axisB);
  out.x = axisA.x + (axisB.x - axisA.x) * k;
  out.y = y;
  out.z = axisA.z + (axisB.z - axisA.z) * k;
  return out;
}

/** The bark's flutes: how far out the trunk's surface stands, as a share of its radius, at angle `a` around it. */
export function barkFold(a: number, y: number): number {
  return 1 + Math.sin(a * 7 + y * 0.35) * 0.09 + Math.sin(a * 3 - y * 0.6) * 0.045;
}

/**
 * The bark's surface on the trunk's landward (-x) face, `across` to one side of its centre line in z, as the tube
 * is actually built - straight edges between its sides, flutes and all. The langur climb holds to this.
 */
export function trunkBarkX(y: number, across: number): number {
  if (!finite(y, across)) throw new Error('A point on the bark needs a finite height and offset.');
  const base = trunkRadiusAt(y);
  const side = Math.max(-0.8 * base, Math.min(0.8 * base, across));
  let face = 0;
  for (let j = 0; j < TRUNK_SIDES; j++) {
    const a0 = j / TRUNK_SIDES * Math.PI * 2;
    const a1 = (j + 1) / TRUNK_SIDES * Math.PI * 2;
    const r0 = base * barkFold(a0, y);
    const r1 = base * barkFold(a1, y);
    // Around each ring the tube runs out along (cos a, -sin a) in x and z.
    const z0 = -Math.sin(a0) * r0;
    const z1 = -Math.sin(a1) * r1;
    if ((z0 - side) * (z1 - side) > 0 || z0 === z1) continue;
    const x0 = Math.cos(a0) * r0;
    face = Math.min(face, x0 + (Math.cos(a1) * r1 - x0) * (side - z0) / (z1 - z0));
  }
  return trunkAxisAt(y, barkAxis).x + face;
}

/** The poses the langur climb moves through; each is one of the traveller's own. */
export type MonkeyPose = 'crouch' | 'monkeyReach' | 'monkeyTuck' | 'monkeyPull' | 'monkeyPress' | 'monkeySquat' | 'lookout' | 'balance';

export interface MonkeyClimbPoint extends PeepalPoint {
  /** Lean toward the bark (positive tips the head in) and roll to the side. */
  pitch: number;
  roll: number;
  /** Heading of the body: PI/2 faces the trunk and, beyond it, the river. */
  yaw: number;
  from: MonkeyPose;
  to: MonkeyPose;
  /** Blend from `from` to `to`, before the traveller's own easing, and how fully the pose is held. */
  mix: number;
  weight: number;
  /** Swaps left and right, so each bound leads with the other hand. */
  mirror: boolean;
  /** Which beat of the climb this is (see MONKEY_BEAT), and how far through it, 0..1. */
  beat: number;
  k: number;
}

/**
 * Up the trunk like a langur, in story seconds: a long look up from a crouch, a spring onto the bark, bounds
 * up it - reach, then hop the feet up under the body - a haul over the rim of the fork, a squat there to take in
 * the river, and a rise onto the walking limb.
 */
export const MONKEY_CLIMB = {
  eye: 0.55,
  spring: 0.42,
  bound: 0.56,
  bounds: 3,
  haul: 1.3,
  squat: 1.3,
  rise: 0.5,
  /** Sole height of the first hold on the bark. */
  hold: 1.35,
  /** Height each bound gains; three of them bring the hands of the last tuck up to the lip of the fork. */
  lift: 0.6,
  /** The body's lean in toward the bark while on it. */
  lean: 0.08,
} as const;

export const MONKEY_BEAT = {
  eye: 0,
  spring: 1,
  bound: 2,
  haul: 2 + MONKEY_CLIMB.bounds,
  squat: 3 + MONKEY_CLIMB.bounds,
  rise: 4 + MONKEY_CLIMB.bounds,
} as const;

const MONKEY_STARTS = (() => {
  const lengths = [
    MONKEY_CLIMB.eye, MONKEY_CLIMB.spring, ...Array.from({ length: MONKEY_CLIMB.bounds }, () => MONKEY_CLIMB.bound),
    MONKEY_CLIMB.haul, MONKEY_CLIMB.squat, MONKEY_CLIMB.rise,
  ];
  const starts = [0];
  for (const length of lengths) starts.push(starts[starts.length - 1] + length);
  return starts;
})();

/** Story seconds from the first look up to standing on the limb. */
export function monkeyClimbTime(): number {
  return MONKEY_STARTS[MONKEY_STARTS.length - 1];
}

/** When a beat of the climb begins, in story seconds. */
export function monkeyBeatStart(beat: number): number {
  if (!Number.isInteger(beat) || beat < 0 || beat > MONKEY_BEAT.rise) throw new Error('No such beat in the climb.');
  return MONKEY_STARTS[beat];
}

/** Soles in body space - tucked up under the body on the bark, and stretched out below it - measured on the rig. */
const TUCK_FEET = { y: 0.392, z: 0.369 } as const;
const REACH_FEET = { y: 0.204, z: 0.353 } as const;
/** The hands of the pull-up to the rim and of the press up over it. */
const PULL_HANDS = { y: 1.168, z: 0.369 } as const;
const PRESS_HANDS = { y: 0.677, z: 0.401 } as const;
/** The lean at the top of the pull-up, which keeps the soles on the bark under the rim. */
const PULL_PITCH = 0.2;
/** Where the bark's lip at the top of the trunk's landward face sits, measured on the built tube; the pull-up grips it. */
const RIM = { x: -0.72, y: 4.4 } as const;
/** Where the pressing hands go down on the top of the trunk, from the rim the pull-up gripped. */
const PRESS_REACH = { x: 0.12, y: 0.1 } as const;
/** How high the hop from the press onto the fork carries the body above the saddle. */
const HOP_ARC = 0.1;
/** How far to either side of the spine the feet grip the bark. */
const FEET_ACROSS = 0.41;
/** Extra lean on the first hold, where the root flare falls away from the soles up to the hands. */
const FLARE_LEAN = 0.07;
/** Of each bound, the share spent stretching up with the feet planted; the rest is the hop. */
const STRETCH = 0.42;

/** Of the haul, where the pull-up ends and where the press up onto the arms ends; the rest is the hop. */
const PULL_END = 0.3;
const PRESS_END = 0.6;

const bodyAxis: PeepalPoint = { x: 0, y: 0, z: 0 };
const pose2 = { x: 0, y: 0 };

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const between = (from: number, to: number, value: number) => smooth((value - from) / (to - from));

/** The origin of a body on the bark whose soles are at `feet`, leaning `pitch` and `blend` of the way to the stretch. */
function onBark(feet: number, pitch: number, blend: number, out: { x: number; y: number }): { x: number; y: number } {
  const c = Math.cos(pitch);
  const s = Math.sin(pitch);
  const fy = lerp(TUCK_FEET.y, REACH_FEET.y, blend);
  const fz = lerp(TUCK_FEET.z, REACH_FEET.z, blend);
  const bark = (trunkBarkX(feet, FEET_ACROSS) + trunkBarkX(feet, -FEET_ACROSS)) / 2;
  out.x = bark - (fy * s + fz * c);
  out.y = feet - (fy * c - fz * s);
  return out;
}

/** The lean in toward the bark with the soles at `feet`: deeper low down, where the root flare falls away above them. */
function barkLean(feet: number): number {
  return MONKEY_CLIMB.lean + FLARE_LEAN * (1 - smooth((feet - MONKEY_CLIMB.hold) / 0.6));
}

/**
 * Where the body sits across the trunk: over its centre line, halfway up the body - drifting over to the fork's line
 * near the top, where the lip is only flat enough to grip near the middle.
 */
function bodyZ(y: number): number {
  return lerp(trunkAxisAt(y + 0.8, bodyAxis).z, PEEPAL_FORK.z, smooth((y - 1.6) / 1.2));
}

/**
 * The haul over the rim, keyed from the last tuck: a pull-up on the rim with the soles walking up the bark, a press
 * up onto straight arms with the hands on the top of the trunk, then a hop up onto the fork.
 */
const HAUL = (() => {
  const feet = MONKEY_CLIMB.hold + MONKEY_CLIMB.bounds * MONKEY_CLIMB.lift;
  const start = onBark(feet, MONKEY_CLIMB.lean, 0, { x: 0, y: 0 });
  const pc = Math.cos(PULL_PITCH);
  const ps = Math.sin(PULL_PITCH);
  return {
    start,
    pull: { x: RIM.x - (PULL_HANDS.y * ps + PULL_HANDS.z * pc), y: RIM.y - (PULL_HANDS.y * pc - PULL_HANDS.z * ps) },
    press: { x: RIM.x + PRESS_REACH.x - PRESS_HANDS.z, y: RIM.y + PRESS_REACH.y - PRESS_HANDS.y },
  };
})();

/**
 * Height to add to the body while the traveller blends between squatting on the fork and standing on the limb:
 * halfway through, the blend of the two poses sinks the soles up to 9 cm below where either pose holds them
 * (measured on the rig). Rising (lookout to balance) and crouching back down (balance to monkeySquat) dip at
 * slightly different points of the blend.
 */
export function forkLift(mix: number, rising: boolean): number {
  const u = rising ? (mix - 0.02) / 0.86 : (mix - 0.11) / 0.89;
  return 0.094 * Math.max(0, Math.sin(Math.PI * clamp01(u))) ** 1.5;
}

/** Pure: where the langur climb has the body `t` story seconds in, and how it is posed. */
export function monkeyClimbPoint(t: number, out: MonkeyClimbPoint): MonkeyClimbPoint {
  if (!Number.isFinite(t)) throw new Error('Climb time must be finite.');
  const time = Math.min(monkeyClimbTime(), Math.max(0, t));
  let beat = 0;
  while (beat < MONKEY_BEAT.rise && time >= MONKEY_STARTS[beat + 1]) beat++;
  const k = clamp01((time - MONKEY_STARTS[beat]) / (MONKEY_STARTS[beat + 1] - MONKEY_STARTS[beat]));
  const start = PEEPAL_CLIMB.start;
  out.beat = beat;
  out.k = k;
  out.yaw = Math.PI / 2;
  out.pitch = 0;
  out.roll = 0;
  out.mirror = false;
  out.weight = 1;
  if (beat === MONKEY_BEAT.eye) {
    // Crouched at the foot of the trunk, arms back, looking up it.
    out.x = start.x;
    out.y = start.y;
    out.z = start.z;
    out.from = out.to = 'crouch';
    out.mix = 1;
    out.weight = smooth(k / 0.7);
    return out;
  }
  if (beat === MONKEY_BEAT.spring) {
    // Arms thrown up, the body springs onto the bark and the feet tuck up to meet it.
    const lean = barkLean(MONKEY_CLIMB.hold);
    const hold = onBark(MONKEY_CLIMB.hold, lean, 0, pose2);
    // Up off the chabutra first, then in onto the bark over the root flare.
    out.x = lerp(start.x, hold.x, smooth(k));
    out.y = lerp(start.y, hold.y, k) + 0.25 * 4 * k * (1 - k);
    out.z = lerp(start.z, bodyZ(hold.y), k);
    out.pitch = lean * smooth(k);
    out.mirror = true;
    if (k < 0.5) {
      out.from = 'crouch';
      out.to = 'monkeyReach';
      out.mix = k / 0.5;
    } else {
      out.from = 'monkeyReach';
      out.to = 'monkeyTuck';
      out.mix = (k - 0.5) / 0.5;
    }
    return out;
  }
  if (beat < MONKEY_BEAT.haul) {
    const bound = beat - MONKEY_BEAT.bound;
    const planted = MONKEY_CLIMB.hold + bound * MONKEY_CLIMB.lift;
    const side = bound % 2 === 1 ? -1 : 1;
    out.mirror = side < 0;
    let at: { x: number; y: number };
    if (k < STRETCH) {
      // Feet planted, the body stretches up and one hand reaches high.
      const u = k / STRETCH;
      out.from = 'monkeyTuck';
      out.to = 'monkeyReach';
      out.mix = u;
      out.pitch = barkLean(planted);
      at = onBark(planted, out.pitch, smooth(u), pose2);
    } else {
      // The hop: hands and feet let go together and the feet come up under the body.
      const u = (k - STRETCH) / (1 - STRETCH);
      const feet = planted + MONKEY_CLIMB.lift * smooth(u);
      out.from = 'monkeyReach';
      out.to = 'monkeyTuck';
      out.mix = u;
      out.pitch = barkLean(feet);
      at = onBark(feet, out.pitch, 1 - smooth(u), pose2);
      at.x -= 0.07 * Math.sin(Math.PI * u);
    }
    out.x = at.x;
    out.y = at.y;
    out.z = bodyZ(at.y) + 0.04 * side * Math.sin(Math.PI * k);
    out.roll = 0.06 * side * Math.sin(Math.PI * k);
    return out;
  }
  const fork = PEEPAL_FORK;
  if (beat === MONKEY_BEAT.haul) {
    const { start: from, pull, press } = HAUL;
    out.z = lerp(bodyZ(from.y), fork.z, smooth(k));
    // Positions ease exactly as the traveller eases between the poses, so hands and soles stay where they hold.
    if (k < PULL_END) {
      // Hands on the rim of the fork, a pull-up, the soles walking up the bark beneath it.
      const u = k / PULL_END;
      out.x = lerp(from.x, pull.x, smooth(u));
      out.y = lerp(from.y, pull.y, smooth(u));
      out.pitch = lerp(MONKEY_CLIMB.lean, PULL_PITCH, smooth(u));
      out.from = 'monkeyTuck';
      out.to = 'monkeyPull';
      out.mix = u;
    } else if (k < PRESS_END) {
      // Up onto straight arms, the hands going over onto the top of the trunk and a knee to the rim.
      const u = (k - PULL_END) / (PRESS_END - PULL_END);
      out.x = lerp(pull.x, press.x, smooth(u));
      out.y = lerp(pull.y, press.y, smooth(u));
      out.pitch = PULL_PITCH * (1 - smooth(u));
      out.from = 'monkeyPull';
      out.to = 'monkeyPress';
      out.mix = u;
    } else {
      // A hop off the hands up onto the saddle: up clear of the rim first, then forward, landing into the squat.
      const u = (k - PRESS_END) / (1 - PRESS_END);
      out.x = lerp(press.x, fork.x, between(0.25, 1, u));
      out.y = lerp(press.y, fork.y, between(0, 0.6, u)) + HOP_ARC * Math.sin(Math.PI * clamp01((u - 0.35) / 0.65));
      out.from = 'monkeyPress';
      out.to = 'monkeySquat';
      out.mix = u;
    }
    return out;
  }
  out.x = fork.x;
  out.y = fork.y;
  out.z = fork.z;
  if (beat === MONKEY_BEAT.squat) {
    // Squatting on the fork, pointing out over the Ganga and looking one way along it, then the other.
    out.from = 'monkeySquat';
    out.to = 'lookout';
    out.mix = between(0.12, 0.42, k);
    out.yaw = Math.PI / 2 + 0.42 * Math.sin(Math.PI * 2 * between(0.25, 0.95, k));
    return out;
  }
  // Up off the haunches to stand on the limb, turning to face along it.
  out.y += forkLift(k, true);
  out.from = 'lookout';
  out.to = 'balance';
  out.mix = k;
  out.weight = 1 - 0.6 * smooth(k);
  out.yaw = Math.PI / 2 + (limbHeading(0) - Math.PI / 2) * smooth(k);
  return out;
}

function point(x: number, y: number, z: number): PeepalPoint {
  return { x, y, z };
}

/**
 * One continuous run of bark - the trunk, the walking limb, a bough or a twig - drawn as a single tube so
 * its joints never open up. Depth 0 is the trunk, 1 the walking limb, 2 the great boughs and 3-4 twigs.
 */
export interface PeepalChain {
  points: PeepalPoint[];
  radii: number[];
  depth: number;
  /** The low bough the shrine's bells and cloth hang from. */
  bells?: boolean;
}

/** A bough: from inside the trunk, out through a knee that clears the walking tunnel, then arching to its end. */
function bough(
  random: () => number, anchor: PeepalPoint, knee: PeepalPoint, end: PeepalPoint, r0: number, r1: number,
): PeepalChain {
  const chain: PeepalChain = { points: [anchor, knee], radii: [r0 * 1.12, r0], depth: 2 };
  const joints = 3 + Math.floor(random() * 2);
  for (let i = 1; i <= joints; i++) {
    const u = i / joints;
    const bend = Math.sin(u * Math.PI) * (0.35 + random() * 0.45);
    const side = random() < 0.5 ? -1 : 1;
    chain.points.push(point(
      knee.x + (end.x - knee.x) * u + side * bend * 0.18,
      knee.y + (end.y - knee.y) * u + Math.sin(u * Math.PI) * (0.25 + random() * 0.35),
      knee.z + (end.z - knee.z) * u + side * bend,
    ));
    chain.radii.push(r0 + (r1 - r0) * u);
  }
  return chain;
}

function twigFan(
  chains: PeepalChain[], random: () => number, base: PeepalPoint, outwardX: number, outwardZ: number, r: number, depth: number,
): void {
  const count = depth === 3 ? 3 : 2;
  const length = depth === 3 ? 2.1 : 1.3;
  for (let i = 0; i < count; i++) {
    const yaw = Math.atan2(outwardX, outwardZ) + (random() - 0.5) * 1.25 + (i - (count - 1) / 2) * 0.55;
    const lift = 0.45 + random() * 1.05;
    const reach = length * (0.72 + random() * 0.48);
    const end = point(base.x + Math.sin(yaw) * reach, base.y + lift, base.z + Math.cos(yaw) * reach);
    chains.push({ points: [base, end], radii: [r, r * 0.5], depth });
    if (depth < 4) twigFan(chains, random, end, Math.sin(yaw), Math.cos(yaw), r * 0.45, depth + 1);
  }
}

/** Twigs that hang off the walking limb's flanks, always below the walking line so they stay out of the way. */
function droopFan(chains: PeepalChain[], random: () => number, s: number, side: 1 | -1): void {
  const at = limbPoint(s, point(0, 0, 0));
  const heading = limbHeading(s);
  const r = limbRadius(s);
  const px = Math.cos(heading) * side;
  const pz = -Math.sin(heading) * side;
  const base = point(at.x + px * r * 0.55, at.y - r * 1.05, at.z + pz * r * 0.55);
  const yaw = Math.atan2(px, pz) + (random() - 0.5) * 0.7;
  const reach = 1.2 + random() * 0.6;
  const end = point(base.x + Math.sin(yaw) * reach, base.y - 0.25 - random() * 0.45, base.z + Math.cos(yaw) * reach);
  chains.push({ points: [base, end], radii: [0.1, 0.055], depth: 3 });
  for (let k = 0; k < 2; k++) {
    const twist = yaw + (k - 0.5) * 0.8 + (random() - 0.5) * 0.4;
    const length = 0.8 + random() * 0.6;
    const tip = point(end.x + Math.sin(twist) * length, end.y - 0.15 - random() * 0.5, end.z + Math.cos(twist) * length);
    chains.push({ points: [end, tip], radii: [0.05, 0.022], depth: 4 });
  }
}

export function peepalChains(seed: number): PeepalChain[] {
  if (!Number.isFinite(seed)) throw new Error('Peepal seed must be finite.');
  const random = seededRandom(Math.trunc(seed));
  const chains: PeepalChain[] = [];

  const trunk: PeepalChain = { points: [], radii: [], depth: 0 };
  for (let i = 0; i <= TRUNK_NODES; i++) {
    trunk.points.push(trunkNode(i, point(0, 0, 0)));
    trunk.radii.push(trunkNodeRadius(i));
  }
  chains.push(trunk);

  // The walking limb's centre runs a radius under the walking line, so the line is the top of the bark.
  const walk: PeepalChain = { points: [point(-0.32, 3.98, 0.02)], radii: [limbRadius(0) + 0.01], depth: 1 };
  let travelled = 0;
  for (let i = 0; i < PEEPAL_LIMB.length; i++) {
    if (i > 0) {
      const a = PEEPAL_LIMB[i - 1];
      const b = PEEPAL_LIMB[i];
      travelled += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    }
    const at = PEEPAL_LIMB[i];
    const r = limbRadius(travelled);
    walk.points.push(point(at.x, at.y - r, at.z));
    walk.radii.push(r);
  }
  chains.push(walk);

  // The great boughs. Each leaves the trunk low enough, and far enough out, to keep the climb, the fork and the
  // walk along the limb clear, then arches up into the crown.
  const boughs: readonly [PeepalPoint, PeepalPoint, PeepalPoint, number, number][] = [
    [point(-0.15, 2.8, 0.25), point(-0.72, 3.2, 0.92), point(-2.0, 3.45, 5.35), 0.36, 0.18],
    [point(-0.2, 3.7, -0.25), point(-0.95, 4.2, -1.55), point(-8.2, 8.6, -5.8), 0.48, 0.18],
    [point(0.2, 3.8, -0.3), point(0.55, 4.3, -1.7), point(4.5, 11.2, -9.4), 0.46, 0.16],
    [point(0.1, 3.9, 0.3), point(0.3, 4.35, 1.65), point(1.2, 16.2, 3.6), 0.52, 0.17],
    [point(0.3, 3.8, 0.35), point(1.1, 4.25, 1.9), point(10.8, 13.9, 6.4), 0.46, 0.15],
    [point(4.4, 4.7, 0.5), point(4.6, 5.0, -1.25), point(12.2, 15.0, -7.2), 0.32, 0.13],
    [point(-0.25, 3.75, 0.3), point(-0.9, 4.25, 1.65), point(-7.4, 12.0, 5.4), 0.44, 0.15],
    [point(0.0, 3.4, -0.3), point(0.2, 3.8, -1.6), point(-3.5, 7.2, -8.5), 0.38, 0.15],
  ] as const;
  for (let b = 0; b < boughs.length; b++) {
    const [anchor, knee, end, r0, r1] = boughs[b];
    const chain = bough(random, anchor, knee, end, r0, r1);
    if (b === 0) chain.bells = true;
    chains.push(chain);
    const outwardX = end.x - knee.x;
    const outwardZ = end.z - knee.z;
    // Twigs sprout all along each bough past its knee, not only at its end, so the crown fills in.
    for (let j = 2; j < chain.points.length; j++) {
      twigFan(chains, random, chain.points[j], outwardX, outwardZ, chain.radii[j] * 0.62, 3);
    }
  }
  // Staggered along each flank, so the hanging twigs never line up like a fishbone.
  for (const s of [3.0, 6.3, 9.7, 12.9]) droopFan(chains, random, s, 1);
  for (const s of [4.7, 8.0, 11.3]) droopFan(chains, random, s, -1);
  return chains;
}

/** The same tree as straight segments, for placing leaves and checking clearances. */
export function chainSegments(chains: readonly PeepalChain[]): PeepalSegment[] {
  const segments: PeepalSegment[] = [];
  for (const chain of chains) {
    for (let i = 1; i < chain.points.length; i++) {
      segments.push({ from: chain.points[i - 1], to: chain.points[i], r0: chain.radii[i - 1], r1: chain.radii[i], depth: chain.depth });
    }
  }
  return segments;
}

export function peepalSkeleton(seed: number): PeepalSegment[] {
  return chainSegments(peepalChains(seed));
}
