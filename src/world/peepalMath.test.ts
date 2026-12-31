import { describe, expect, it } from 'vitest';
import {
  CHABUTRA, forkLift, limbHeading, limbLength, limbPoint, limbRadius, limbSlope, MONKEY_BEAT, monkeyBeatStart, monkeyClimbPoint,
  monkeyClimbTime, nearestOnLimb, PEEPAL_CLIMB, PEEPAL_COLLIDERS, PEEPAL_FORK, PEEPAL_LIMB, peepalChains, peepalSkeleton,
  trunkRadiusAt,
} from './peepalMath';
import type { MonkeyClimbPoint, PeepalPoint, PeepalSegment } from './peepalMath';

const out = { x: 0, y: 0, z: 0 };

const blankClimb = (): MonkeyClimbPoint => ({
  x: 0, y: 0, z: 0, pitch: 0, roll: 0, yaw: 0, from: 'crouch', to: 'crouch', mix: 0, weight: 0, mirror: false, beat: 0, k: 0,
});

/** The pose a climb point holds outright, or null while it is still blending between two. */
function heldPose(point: MonkeyClimbPoint): string | null {
  if (point.from === point.to || point.mix <= 1e-6) return point.from;
  return point.mix >= 1 - 1e-6 ? point.to : null;
}

function distanceToSegment(point: PeepalPoint, a: PeepalPoint, b: PeepalPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const len2 = dx * dx + dy * dy + dz * dz;
  const u = len2 > 1e-9 ? Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy + (point.z - a.z) * dz) / len2)) : 0;
  return Math.hypot(point.x - (a.x + dx * u), point.y - (a.y + dy * u), point.z - (a.z + dz * u));
}

function inWalkingTunnel(point: PeepalPoint): boolean {
  const nearest = nearestOnLimb(point.x, point.y, point.z);
  const line = limbPoint(nearest.s, { x: 0, y: 0, z: 0 });
  if (nearest.distance <= 1.5 && point.y >= line.y && point.y <= line.y + 3) return true;
  return point.x <= PEEPAL_FORK.x && point.x >= PEEPAL_FORK.x - 4.5
    && Math.abs(point.z - PEEPAL_FORK.z) <= 1.5
    && point.y >= PEEPAL_FORK.y && point.y <= PEEPAL_FORK.y + 3;
}

function segmentIntrudes(segment: PeepalSegment): boolean {
  for (let i = 0; i <= 24; i++) {
    const u = i / 24;
    const point = {
      x: segment.from.x + (segment.to.x - segment.from.x) * u,
      y: segment.from.y + (segment.to.y - segment.from.y) * u,
      z: segment.from.z + (segment.to.z - segment.from.z) * u,
    };
    if (inWalkingTunnel(point)) return true;
  }
  return false;
}

describe('the Assi peepal limb', () => {
  it('reaches safe deep water height and distance', () => {
    const tip = PEEPAL_LIMB[PEEPAL_LIMB.length - 1];
    expect(tip.x).toBeGreaterThanOrEqual(14);
    expect(tip.y).toBeGreaterThanOrEqual(5.6);
    expect(tip.y).toBeLessThanOrEqual(6.4);
    expect(Math.abs(tip.z)).toBeLessThanOrEqual(1.5);
  });

  it('keeps a walkable slope along the whole limb', () => {
    const length = limbLength();
    for (let i = 0; i <= 80; i++) expect(Math.abs(limbSlope(length * i / 80))).toBeLessThanOrEqual(0.35);
  });

  it('keeps the bark wide enough under the walking line', () => {
    const length = limbLength();
    expect(limbRadius(0)).toBeGreaterThanOrEqual(0.45);
    expect(limbRadius(length)).toBeGreaterThanOrEqual(0.2);
    for (let i = 0; i <= 40; i++) expect(limbRadius(length * i / 40)).toBeGreaterThanOrEqual(0.2);
  });

  it('round-trips sampled points through nearestOnLimb', () => {
    const length = limbLength();
    for (let i = 0; i <= 20; i++) {
      const s = length * i / 20;
      limbPoint(s, out);
      const nearest = nearestOnLimb(out.x, out.y, out.z);
      expect(nearest.s).toBeCloseTo(s, 6);
      expect(nearest.distance).toBeLessThan(1e-8);
    }
  });
});

describe('the langur climb', () => {
  it('starts crouched on the chabutra and ends standing at the fork, facing along the limb', () => {
    const point = monkeyClimbPoint(0, blankClimb());
    expect(point.beat).toBe(MONKEY_BEAT.eye);
    expect(point.x).toBeCloseTo(PEEPAL_CLIMB.start.x, 6);
    expect(point.y).toBeCloseTo(CHABUTRA.height, 6);
    expect(point.z).toBeCloseTo(PEEPAL_CLIMB.start.z, 6);
    expect(heldPose(point)).toBe('crouch');
    monkeyClimbPoint(monkeyClimbTime(), point);
    expect(point.beat).toBe(MONKEY_BEAT.rise);
    expect(point.x).toBeCloseTo(PEEPAL_FORK.x, 6);
    expect(point.y).toBeCloseTo(PEEPAL_FORK.y, 6);
    expect(point.z).toBeCloseTo(PEEPAL_FORK.z, 6);
    expect(point.yaw).toBeCloseTo(limbHeading(0), 6);
    expect(point.pitch).toBeCloseTo(0, 6);
    expect(point.roll).toBeCloseTo(0, 6);
    expect(heldPose(point)).toBe('balance');
    expect(point.weight).toBeCloseTo(0.4, 6);
  });

  it('moves without jumps, and starts each beat in the pose the last one ended in', () => {
    const previous = monkeyClimbPoint(0, blankClimb());
    const point = blankClimb();
    const end = monkeyClimbTime();
    for (let t = 1 / 240; t <= end + 1e-9; t += 1 / 240) {
      monkeyClimbPoint(t, point);
      expect(Math.hypot(point.x - previous.x, point.y - previous.y, point.z - previous.z)).toBeLessThan(0.05);
      expect(Math.abs(point.pitch - previous.pitch)).toBeLessThan(0.05);
      expect(Math.abs(point.roll - previous.roll)).toBeLessThan(0.05);
      expect(Math.abs(point.yaw - previous.yaw)).toBeLessThan(0.05);
      Object.assign(previous, point);
    }
    for (let beat = 1; beat <= MONKEY_BEAT.rise; beat++) {
      const start = monkeyBeatStart(beat);
      const before = monkeyClimbPoint(start - 1e-9, blankClimb());
      const after = monkeyClimbPoint(start, blankClimb());
      expect(after.beat).toBe(beat);
      expect(heldPose(before)).not.toBeNull();
      expect(heldPose(after)).toBe(heldPose(before));
      expect(after.weight).toBeCloseTo(before.weight, 6);
    }
  });

  it('lifts the body off the fork only while the squat and the stand blend', () => {
    for (const rising of [true, false]) {
      expect(forkLift(0, rising)).toBeCloseTo(0, 6);
      expect(forkLift(1, rising)).toBeCloseTo(0, 6);
      for (let i = 0; i <= 20; i++) {
        const lift = forkLift(i / 20, rising);
        expect(lift).toBeGreaterThanOrEqual(0);
        expect(lift).toBeLessThanOrEqual(0.1);
      }
    }
  });
});

describe('the tree structure', () => {
  it('is deterministic for a given seed', () => {
    expect(peepalSkeleton(7)).toEqual(peepalSkeleton(7));
    expect(peepalSkeleton(7)).not.toEqual(peepalSkeleton(8));
  });

  it('keeps branches out of the walking and camera tunnel', () => {
    for (const segment of peepalSkeleton(7)) {
      const isWalkingLimb = segment.depth === 1 && distanceToSegment(segment.from, { x: PEEPAL_FORK.x, y: PEEPAL_FORK.y - limbRadius(0), z: PEEPAL_FORK.z }, PEEPAL_LIMB[PEEPAL_LIMB.length - 1]) < 0.85;
      if (!isWalkingLimb) expect(segmentIntrudes(segment)).toBe(false);
    }
  });

  it('roots every great bough inside the trunk or the walking limb, so none floats', () => {
    const chains = peepalChains(7);
    const walk = chains.find(chain => chain.depth === 1);
    expect(walk).toBeDefined();
    const boughs = chains.filter(chain => chain.depth === 2);
    expect(boughs.length).toBeGreaterThanOrEqual(6);
    for (const bough of boughs) {
      const anchor = bough.points[0];
      const inTrunk = anchor.y <= 4.3 && Math.hypot(anchor.x, anchor.z) < trunkRadiusAt(anchor.y) * 0.8;
      let inLimb = false;
      for (let i = 1; walk && i < walk.points.length; i++) {
        if (distanceToSegment(anchor, walk.points[i - 1], walk.points[i]) < walk.radii[i] * 0.9) inLimb = true;
      }
      expect(inTrunk || inLimb).toBe(true);
    }
  });

  it('keeps the walking limb bark flush with the walking line', () => {
    const walk = peepalChains(7).find(chain => chain.depth === 1);
    for (let i = 1; walk && i < walk.points.length; i++) {
      const line = PEEPAL_LIMB[i - 1];
      expect(walk.points[i].y + walk.radii[i]).toBeCloseTo(line.y, 6);
    }
  });

  it('offers only step rises the player can mount', () => {
    const levels = [...new Set(PEEPAL_COLLIDERS.filter(c => c.step).flatMap(c => [c.minY, c.maxY]))].sort((a, b) => a - b);
    for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1]).toBeLessThanOrEqual(0.25);
  });
});
