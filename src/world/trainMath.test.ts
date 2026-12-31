import { describe, expect, it } from 'vitest';
import {
  carCenter, carX, rumbleAt, TRAIN, TrainSchedule, trainLength,
} from './trainMath';
import type { TrainEvent, TrainState } from './trainMath';

function collectRun(schedule: TrainSchedule): TrainEvent[] {
  const events: TrainEvent[] = [];
  for (let t = 0; t < 150; t += 0.25) {
    const event = schedule.update(0.25);
    if (event) events.push(event);
    if (event === 'arrive') break;
  }
  return events;
}

describe('Raj Ghat train maths', () => {
  it('keeps the consist dimensions and offsets explicit', () => {
    expect(trainLength()).toBeCloseTo(220.6, 9);
    expect(carCenter(0)).toBeCloseTo(9.5, 9);
    expect(carCenter(1)).toBeCloseTo(30.65, 9);
    expect(carCenter(9)).toBeCloseTo(trainLength() - TRAIN.coachLength * 0.5, 9);
    const state: TrainState = { running: true, front: 100, direction: 1, speed: 12.5, wait: 0 };
    expect(carX(state, 2)).toBeCloseTo(100 - carCenter(2), 9);
    state.direction = -1;
    expect(carX(state, 2)).toBeCloseTo(100 + carCenter(2), 9);
    expect(() => carCenter(10)).toThrow();
  });

  it('orders events across full runs in both directions', () => {
    const schedule = new TrainSchedule(22);
    schedule.hurry();
    while (!schedule.state.running) schedule.update(0.5);
    expect(collectRun(schedule)).toEqual(['horn', 'bridge', 'horn', 'clear', 'arrive']);
    schedule.hurry();
    while (!schedule.state.running) schedule.update(0.5);
    expect(schedule.state.direction).toBe(-1);
    expect(collectRun(schedule)).toEqual(['horn', 'bridge', 'horn', 'clear', 'arrive']);
  });

  it('uses the requested wait ranges and hurries an idle train', () => {
    for (let seed = 1; seed < 20; seed++) {
      const schedule = new TrainSchedule(seed);
      expect(schedule.state.wait).toBeGreaterThanOrEqual(25);
      expect(schedule.state.wait).toBeLessThan(45);
      schedule.hurry();
      expect(schedule.state.wait).toBeGreaterThanOrEqual(6);
      expect(schedule.state.wait).toBeLessThan(10);
      while (!schedule.state.running) schedule.update(1);
      collectRun(schedule);
      expect(schedule.state.wait).toBeGreaterThanOrEqual(70);
      expect(schedule.state.wait).toBeLessThan(150);
    }
  });

  it('is deterministic for a seed', () => {
    const a = new TrainSchedule(1234);
    const b = new TrainSchedule(1234);
    const seenA: (TrainEvent | null)[] = [];
    const seenB: (TrainEvent | null)[] = [];
    for (let i = 0; i < 1200; i++) {
      seenA.push(a.update(0.5));
      seenB.push(b.update(0.5));
      expect(a.state.front).toBeCloseTo(b.state.front, 9);
      expect(a.state.speed).toBeCloseTo(b.state.speed, 9);
      expect(a.state.wait).toBeCloseTo(b.state.wait, 9);
      expect(a.state.direction).toBe(b.state.direction);
      expect(a.state.running).toBe(b.state.running);
    }
    expect(seenA).toEqual(seenB);
  });

  it('falls off with listener distance and marks deck clatter', () => {
    const state: TrainState = { running: true, front: 120, direction: 1, speed: 12.5, wait: 0 };
    const close = rumbleAt(state, 90, TRAIN.railTopY, 4, 4);
    const closeLevel = close.level;
    expect(close.onBridge).toBe(1);
    expect(closeLevel).toBeGreaterThan(0.75);
    const far = rumbleAt(state, 90, TRAIN.railTopY - 40, 140, 4);
    expect(far.level).toBeLessThan(closeLevel * 0.35);
    const away: TrainState = { running: false, front: 0, direction: 1, speed: 0, wait: 10 };
    expect(rumbleAt(away, 0, 0, 0, 0)).toEqual({ level: 0, onBridge: 0 });
  });
});
