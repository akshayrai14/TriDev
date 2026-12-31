import { describe, expect, it } from 'vitest';
import { AIR_CONTROL, GAIT_ACCELERATION, GaitMotion, RUN_SPEED, WALK_SPEED } from './landMath';

const step = 1 / 60;

function settle(gait: GaitMotion, directionX: number, directionZ: number, topSpeed: number, seconds: number): number {
  let travelled = 0;
  for (let i = 0; i < Math.round(seconds / step); i++) {
    const { dx, dz } = gait.advance(step, directionX, directionZ, topSpeed);
    travelled += Math.hypot(dx, dz);
  }
  return travelled;
}

describe('GaitMotion', () => {
  it('builds up to the walking pace instead of starting at it', () => {
    const gait = new GaitMotion();
    const first = gait.advance(step, 0, -1, WALK_SPEED);
    expect(Math.hypot(first.dx, first.dz) / step).toBeLessThan(WALK_SPEED);
    settle(gait, 0, -1, WALK_SPEED, 1);
    expect(gait.speed).toBeCloseTo(WALK_SPEED, 5);
  });

  it('keeps the published top speeds once it is up to pace', () => {
    for (const top of [WALK_SPEED, RUN_SPEED]) {
      const gait = new GaitMotion();
      settle(gait, 1, 0, top, 2);
      expect(gait.speed).toBeCloseTo(top, 5);
      const { dx, dz } = gait.advance(step, 1, 0, top);
      expect(Math.hypot(dx, dz) / step).toBeCloseTo(top, 5);
    }
  });

  it('reaches the walking pace in well under a quarter of a second', () => {
    const gait = new GaitMotion();
    settle(gait, 0, -1, WALK_SPEED, WALK_SPEED / GAIT_ACCELERATION + step);
    expect(gait.speed).toBeCloseTo(WALK_SPEED, 5);
  });

  it('coasts to a stop when the keys are released', () => {
    const gait = new GaitMotion();
    settle(gait, 1, 0, RUN_SPEED, 2);
    const coasted = settle(gait, 0, 0, RUN_SPEED, 1);
    expect(coasted).toBeGreaterThan(0.2);
    expect(gait.speed).toBe(0);
  });

  it('only nudges the direction of travel while airborne', () => {
    const ground = new GaitMotion();
    const air = new GaitMotion();
    ground.advance(step, 1, 0, RUN_SPEED, true);
    air.advance(step, 1, 0, RUN_SPEED, false);
    expect(air.speed).toBeCloseTo(ground.speed * AIR_CONTROL, 6);
  });

  it('normalises diagonal input so corners are not faster', () => {
    const gait = new GaitMotion();
    settle(gait, 1, 1, WALK_SPEED, 2);
    expect(gait.speed).toBeCloseTo(WALK_SPEED, 5);
  });

  it('sheds speed when a wall stops the step', () => {
    const gait = new GaitMotion();
    settle(gait, 1, 0, RUN_SPEED, 2);
    gait.blocked(0, 0, step);
    expect(gait.speed).toBe(0);
  });

  it('keeps the stride along a wall when the other axis is blocked', () => {
    const gait = new GaitMotion();
    settle(gait, 1, -1, RUN_SPEED, 2);
    const alongWall = gait.velocityZ;
    gait.blocked(0, alongWall * step, step);
    expect(gait.velocityX).toBe(0);
    expect(gait.velocityZ).toBeCloseTo(alongWall);
  });

  it('keeps speed when the step went through unimpeded', () => {
    const gait = new GaitMotion();
    settle(gait, 1, 0, RUN_SPEED, 2);
    const before = gait.speed;
    gait.blocked(before * step, 0, step);
    expect(gait.speed).toBeCloseTo(before, 6);
  });

  it('holds still for a zero step and refuses nonsense input', () => {
    const gait = new GaitMotion();
    expect(gait.advance(0, 1, 0, WALK_SPEED)).toEqual({ dx: 0, dz: 0 });
    expect(() => gait.advance(-1, 1, 0, WALK_SPEED)).toThrow();
    expect(() => gait.advance(step, 1, 0, Number.NaN)).toThrow();
  });

  it('resets to a standstill', () => {
    const gait = new GaitMotion();
    settle(gait, 1, 0, RUN_SPEED, 1);
    gait.reset();
    expect(gait.speed).toBe(0);
  });
});
