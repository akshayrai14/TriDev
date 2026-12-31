import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Magic } from './Magic';
import { Traveler } from './Traveler';
import {
  CHANGE, changeGlow, changeLift, changeShot, changeSpin, changeSwirlRate, changeTimeScale, changeZoom, Transformation,
} from './Transformation';
import type { ChangeHost } from './Transformation';

function host() {
  const calls = { swirl: 0, burst: 0, stings: [] as string[], sounds: [] as string[] };
  const magic = {
    swirl: (_c: THREE.Vector3, _r: number, _h: number, count: number) => { calls.swirl += count; },
    burst: () => { calls.burst++; },
  } as unknown as Magic;
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 2, 6);
  const traveler = new Traveler();
  const value: ChangeHost = {
    traveler, camera,
    magic: () => magic,
    sting: id => { calls.stings.push(id); },
    sound: kind => { calls.sounds.push(kind); },
  };
  return { value, calls, traveler };
}

describe('a change of character', () => {
  it('slows the world smoothly and gives it back in about three real seconds', () => {
    let real = 0;
    let previous = 1;
    let slowest = 1;
    for (let t = 0; t < CHANGE.end; ) {
      const scale = changeTimeScale(t);
      expect(Math.abs(scale - previous)).toBeLessThan(0.02);
      previous = scale;
      slowest = Math.min(slowest, scale);
      const dt = 1 / 240;
      real += dt;
      t += dt * scale;
    }
    expect(slowest).toBeGreaterThan(0.4);
    expect(slowest).toBeLessThan(0.5);
    expect(real).toBeGreaterThan(2.5);
    expect(real).toBeLessThan(3.4);
    expect(changeTimeScale(-1)).toBe(1);
    expect(changeTimeScale(CHANGE.end + 1)).toBe(1);
  });

  it('peaks the glow at the swap, turns exactly once and settles back to the ground', () => {
    expect(changeGlow(CHANGE.swap)).toBeCloseTo(1, 5);
    expect(changeGlow(0)).toBe(0);
    expect(changeGlow(CHANGE.end)).toBe(0);
    expect(changeSpin(CHANGE.end)).toBeCloseTo(Math.PI * 2, 6);
    expect(changeLift(CHANGE.swap)).toBeGreaterThan(0.2);
    expect(changeLift(CHANGE.end - 1e-6)).toBeLessThan(0.01);
    expect(changeShot(CHANGE.swap)).toBeCloseTo(1, 5);
    expect(changeZoom(CHANGE.swap)).toBeLessThan(0.9);
    expect(changeSwirlRate(0.5)).toBeGreaterThan(100);
    expect(changeSwirlRate(CHANGE.settle)).toBe(0);
    expect(() => changeGlow(Number.NaN)).toThrow();
  });

  it('swaps the costume inside the flash, then hands on to whatever comes next', () => {
    const { value, calls, traveler } = host();
    const change = new Transformation(value);
    traveler.group.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.7);
    let finished = 0;
    expect(change.begin('captain', 'sea', () => { finished++; })).toBe(true);
    expect(change.begin('prince', 'lamp')).toBe(false);
    expect(calls.stings).toEqual(['transform']);
    let swappedAt = -1;
    let elapsed = 0;
    while (change.active && elapsed < 10) {
      change.pose();
      traveler.update(1 / 60, 0, false, elapsed);
      change.place();
      const dt = 1 / 60 * change.timeScale;
      change.update(dt);
      elapsed += dt;
      if (swappedAt < 0 && traveler.outfit === 'captain') swappedAt = elapsed;
    }
    expect(finished).toBe(1);
    expect(swappedAt).toBeGreaterThanOrEqual(CHANGE.swap - 0.05);
    expect(swappedAt).toBeLessThan(CHANGE.swap + 0.05);
    expect(calls.swirl).toBeGreaterThan(60);
    expect(calls.burst).toBe(1);
    expect(change.timeScale).toBe(1);
    expect(change.zoom).toBe(1);
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(traveler.group.quaternion);
    expect(Math.atan2(forward.x, forward.z)).toBeCloseTo(0.7, 3);
    traveler.dispose();
  });

  it('runs the next step at once when already dressed for it, and snaps without a show', () => {
    const { value, calls, traveler } = host();
    const change = new Transformation(value);
    let finished = 0;
    change.begin('traveler', 'home', () => { finished++; });
    expect(finished).toBe(1);
    expect(change.active).toBe(false);
    expect(calls.stings).toEqual([]);
    change.begin('prince', 'lamp');
    change.update(0.2);
    change.snap('traveler');
    expect(change.active).toBe(false);
    expect(traveler.outfit).toBe('traveler');
    traveler.dispose();
  });
});
