import { describe, expect, it } from 'vitest';
import { CameraSpring, LandingDip, LookAhead, speedFieldOfView, SteadyCameraHeight } from './cameraMath';

describe('CameraSpring', () => {
  it('closes on the target without overshooting it', () => {
    const spring = new CameraSpring();
    spring.set(0);
    let maximum = 0;
    for (let i = 0; i < 400; i++) maximum = Math.max(maximum, spring.update(4, 1 / 60, 9));
    expect(maximum).toBeLessThanOrEqual(4.0001);
    expect(spring.value).toBeCloseTo(4, 3);
  });

  it('eases out of rest rather than jumping on the first frame', () => {
    const spring = new CameraSpring();
    spring.set(0);
    const first = spring.update(10, 1 / 60, 9);
    const second = spring.update(10, 1 / 60, 9) - first;
    expect(second).toBeGreaterThan(first);
  });

  it('reaches the same place at different frame rates', () => {
    const fast = new CameraSpring();
    const slow = new CameraSpring();
    for (let i = 0; i < 120; i++) fast.update(3, 1 / 120, 8);
    for (let i = 0; i < 30; i++) slow.update(3, 1 / 30, 8);
    expect(fast.value).toBeCloseTo(slow.value, 1);
  });

  it('holds still for a zero step', () => {
    const spring = new CameraSpring();
    spring.set(2);
    expect(spring.update(9, 0, 8)).toBe(2);
  });
});

describe('speedFieldOfView', () => {
  it('leaves a standing view untouched and widens with pace', () => {
    expect(speedFieldOfView(56, 0, 8)).toBe(56);
    expect(speedFieldOfView(56, 8, 8)).toBeCloseTo(61, 5);
    expect(speedFieldOfView(56, 4, 8)).toBeLessThan(speedFieldOfView(56, 6, 8));
  });

  it('never exceeds the kick, whatever the speed', () => {
    expect(speedFieldOfView(56, 900, 8, 5)).toBeCloseTo(61, 5);
  });
});

describe('LookAhead', () => {
  it('leads in the direction of travel and settles', () => {
    const lead = new LookAhead();
    for (let i = 0; i < 300; i++) lead.update(1 / 60, 0, -8, 8, 1.6);
    expect(lead.z).toBeCloseTo(-1.6, 2);
    expect(lead.x).toBeCloseTo(0, 5);
  });

  it('returns to centre when the traveller stops', () => {
    const lead = new LookAhead();
    for (let i = 0; i < 200; i++) lead.update(1 / 60, 8, 0, 8);
    for (let i = 0; i < 400; i++) lead.update(1 / 60, 0, 0, 8);
    expect(Math.hypot(lead.x, lead.z)).toBeLessThan(0.01);
  });
});

describe('LandingDip', () => {
  it('dips downward on impact and recovers to rest', () => {
    const dip = new LandingDip();
    dip.strike(-5.6);
    dip.update(1 / 60);
    expect(dip.offset).toBeLessThan(0);
    for (let i = 0; i < 600; i++) dip.update(1 / 60);
    expect(dip.offset).toBe(0);
  });

  it('dips further after a longer fall', () => {
    const gentle = new LandingDip();
    const heavy = new LandingDip();
    gentle.strike(-2);
    heavy.strike(-9);
    gentle.update(1 / 60);
    heavy.update(1 / 60);
    expect(heavy.offset).toBeLessThan(gentle.offset);
  });
});

describe('SteadyCameraHeight', () => {
  it('still ignores a single stair riser', () => {
    const steady = new SteadyCameraHeight();
    steady.update(0, 1 / 60, true);
    for (let i = 0; i < 20; i++) steady.update(0.3, 1 / 60);
    expect(steady.height).toBeCloseTo(0, 3);
  });
});
