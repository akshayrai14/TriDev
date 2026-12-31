import { describe, expect, it } from 'vitest';
import { RIVER_EDGE, shoreX } from './ghatMath';
import {
  CommandBuffer, crossed, findRiseSpot, hullFits, ladderTime, openWater, pathLength, planThrow, RISE, risePose,
  riseShotWeight, riseTimeScale, samplePath, sinkPose, SUNK_DEPTH, throwPoint,
} from './pearlMath';
import { riverBed } from './swimMath';
import { sandEdge, WATER_LEVEL } from './waterMath';

describe('typed commands', () => {
  it('recognises a word, swallowing its letters from the second, and only on Enter', () => {
    const buffer = new CommandBuffer();
    expect([...'pearl'].map((key, i) => buffer.feed(key, i * 0.2))).toEqual([false, true, true, true, true]);
    expect(buffer.text(1)).toBe('pearl');
    expect(buffer.submit(1.1)).toBe('pearl');
    expect(buffer.text(1.2)).toBe('');
    expect([...'Aladin'].map((key, i) => buffer.feed(key, 2 + i * 0.2))).toEqual([false, true, true, true, true, true]);
    expect(buffer.submit(3.2)).toBe('aladin');
  });

  it('lets a held strafe key through, and still takes the word it starts', () => {
    const buffer = new CommandBuffer();
    expect([0, 0.03, 0.06, 0.09].map(t => buffer.feed('a', t))).toEqual([false, false, false, false]);
    expect(buffer.text(0.1)).toBe('');
    expect(buffer.submit(0.1)).toBeNull();
    buffer.feed('a', 0.5);
    expect([...'aladin'].map((key, i) => buffer.feed(key, 0.6 + i * 0.15))).toEqual([false, true, true, true, true, true]);
    expect(buffer.text(1.5)).toBe('aladin');
    expect(buffer.submit(1.5)).toBe('aladin');
  });

  it('leaves ordinary controls alone and forgets a word left unfinished', () => {
    const buffer = new CommandBuffer();
    expect(buffer.feed('w', 0)).toBe(false);
    expect(buffer.feed('e', 0.1)).toBe(false);
    expect(buffer.feed('Shift', 0.2)).toBe(false);
    expect(buffer.feed('P', 0.3)).toBe(false);
    expect(buffer.feed('x', 0.4)).toBe(false);
    expect(buffer.text(0.5)).toBe('');
    buffer.feed('p', 1);
    expect(buffer.feed('e', 1.2)).toBe(true);
    expect(buffer.text(1.3)).toBe('pe');
    expect(buffer.text(5)).toBe('');
    expect(buffer.submit(5)).toBeNull();
    buffer.feed('p', 6);
    expect(buffer.submit(6.1)).toBeNull();
    expect(() => new CommandBuffer(['Pearl'])).toThrow();
  });
});

describe('the bottle throw', () => {
  it('follows a ballistic arc out to where it meets the water', () => {
    const plan = planThrow(10, 1.6, -40, Math.PI / 2);
    expect(plan.time).toBeGreaterThan(1.3);
    expect(plan.time).toBeLessThan(2.1);
    expect(plan.landX - 10).toBeGreaterThan(12);
    expect(plan.landZ).toBeCloseTo(-40, 5);
    const point = throwPoint(plan, plan.time, { x: 0, y: 0, z: 0 });
    expect(point.y).toBeCloseTo(WATER_LEVEL, 5);
    expect(throwPoint(plan, plan.time / 2, { x: 0, y: 0, z: 0 }).y).toBeGreaterThan(3);
    expect(() => planThrow(0, 0, 0, Number.NaN)).toThrow();
  });

  it('accepts deep river water only', () => {
    const z = -300;
    expect(openWater(shoreX(z) + RIVER_EDGE + 30, z)).toBe(true);
    expect(openWater(shoreX(z) + 2, z)).toBe(false);
    expect(openWater(sandEdge(z) + 4, z)).toBe(false);
    expect(openWater(shoreX(z) + RIVER_EDGE + 30, 40)).toBe(false);
  });
});

describe('where and how the ship rises', () => {
  it('finds room with depth under the whole hull, moving out from the ghats', () => {
    const z = -620;
    const near = shoreX(z) + RIVER_EDGE + 3;
    const spot = findRiseSpot(near, z, () => true);
    expect(spot).not.toBeNull();
    expect(spot!.x).toBeGreaterThan(near);
    expect(spot!.yaw).toBeCloseTo(Math.PI, 6);
    expect(hullFits(spot!.x, spot!.z, 31, 8.6, 1.3)).toBe(true);
    for (const along of [-15.5, 0, 15.5]) {
      expect(WATER_LEVEL - riverBed(spot!.x, spot!.z + along)).toBeGreaterThan(2.2);
      expect(spot!.x - 4.3 - (shoreX(spot!.z + along) + RIVER_EDGE)).toBeGreaterThanOrEqual(9);
      expect(sandEdge(spot!.z + along) - (spot!.x + 4.3)).toBeGreaterThanOrEqual(12);
    }
  });

  it('gives up rather than rising through boats or piers', () => {
    expect(findRiseSpot(shoreX(-620) + 40, -620, () => false)).toBeNull();
    const blocked = findRiseSpot(shoreX(-620) + 40, -620, (_x, z) => Math.abs(z + 620) > 8);
    expect(Math.abs(blocked!.z + 620)).toBeGreaterThan(8);
  });

  it('comes up masts first, bursts out bow-high, slams down and settles', () => {
    expect(risePose(0).y).toBe(-SUNK_DEPTH);
    expect(risePose(RISE.breach).y).toBeCloseTo(-6, 5);
    const peak = risePose(RISE.peak);
    expect(peak.y).toBeGreaterThan(1.5);
    expect(peak.pitch).toBeLessThan(-0.2);
    expect(risePose(RISE.slam).y).toBeLessThan(-0.4);
    const settled = risePose(RISE.settled);
    expect(Math.abs(settled.y) + Math.abs(settled.pitch) + Math.abs(settled.roll)).toBeLessThan(1e-9);
    let previous = risePose(0).y;
    for (let t = 0.1; t <= RISE.peak; t += 0.1) {
      const y = risePose(t).y;
      expect(y).toBeGreaterThanOrEqual(previous - 1e-9);
      previous = y;
    }
  });

  it('slows time around the breach and returns to normal once settled', () => {
    expect(riseTimeScale(1)).toBe(1);
    expect(riseTimeScale(5)).toBeCloseTo(0.38, 5);
    expect(riseTimeScale(RISE.settled)).toBe(1);
    expect(riseShotWeight(0)).toBe(0);
    expect(riseShotWeight(5)).toBe(1);
    expect(riseShotWeight(RISE.settled + 0.5)).toBe(0);
  });

  it('sinks bow first and all the way down', () => {
    expect(sinkPose(0).y).toBeCloseTo(0, 9);
    expect(sinkPose(2.5).pitch).toBeGreaterThan(0.1);
    expect(sinkPose(5).y).toBeCloseTo(-SUNK_DEPTH, 6);
    expect(crossed(-1, 1, 0)).toBe(true);
    expect(crossed(1, -1, 0)).toBe(true);
    expect(crossed(1, 2, 0)).toBe(false);
  });
});

describe('walking the deck and climbing aboard', () => {
  it('samples a walk along its legs with each leg heading', () => {
    const walk = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 4 }, { x: 3, y: 0, z: 4 }];
    const out = { x: 0, y: 0, z: 0 };
    expect(pathLength(walk)).toBeCloseTo(7, 9);
    expect(samplePath(walk, 2, out)).toBeCloseTo(0, 9);
    expect(out.z).toBeCloseTo(2, 9);
    expect(samplePath(walk, 5.5, out)).toBeCloseTo(Math.PI / 2, 9);
    expect(out.x).toBeCloseTo(1.5, 9);
    samplePath(walk, 99, out);
    expect(out.x).toBeCloseTo(3, 9);
    expect(ladderTime(5.6)).toBeGreaterThan(5);
    expect(() => ladderTime(-1)).toThrow();
  });
});
