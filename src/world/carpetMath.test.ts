import { InstancedMesh, Matrix4, Mesh, Texture, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { MagicCarpet } from './MagicCarpet';
import {
  CARPET,
  CarpetBody,
  RUB,
  burstFlash,
  carpetLift,
  carpetUnroll,
  rubStroke,
  rubTimeScale,
} from './carpetMath';

describe('lamp and carpet story timing', () => {
  it('keeps the rub sequence ordered and between eight and ten seconds', () => {
    const times = [RUB.rub, RUB.glint, RUB.smoke, RUB.swirl, RUB.burst, RUB.unroll, RUB.unrolled, RUB.step, RUB.aboard, RUB.lift, RUB.flight];
    for (let i = 1; i < times.length; i++) expect(times[i]).toBeGreaterThan(times[i - 1]);
    expect(RUB.flight - RUB.rub).toBeGreaterThanOrEqual(8);
    expect(RUB.flight - RUB.rub).toBeLessThanOrEqual(10);
  });

  it('slows smoothly for the burst and returns to normal flight time', () => {
    let previous = rubTimeScale(0);
    let minimum = previous;
    for (let i = 1; i <= 920; i++) {
      const scale = rubTimeScale(i / 100);
      minimum = Math.min(minimum, scale);
      expect(scale).toBeGreaterThanOrEqual(0.2);
      expect(scale).toBeLessThanOrEqual(1);
      expect(Math.abs(scale - previous)).toBeLessThan(0.012);
      previous = scale;
    }
    expect(rubTimeScale(0)).toBeCloseTo(1);
    expect(minimum).toBeLessThan(0.24);
    expect(rubTimeScale(RUB.flight)).toBeCloseTo(1);
  });

  it('contains exactly three rub strokes before the glint', () => {
    let peaks = 0;
    let rising = false;
    let previous = rubStroke(RUB.rub);
    for (let i = 1; i <= 500; i++) {
      const t = RUB.rub + (RUB.glint - RUB.rub) * i / 500;
      const stroke = rubStroke(t);
      if (stroke > previous) rising = true;
      if (rising && stroke < previous && previous > 0.98) {
        peaks++;
        rising = false;
      }
      previous = stroke;
    }
    expect(peaks).toBe(3);
    expect(rubStroke(RUB.rub - 0.01)).toBe(0);
    expect(rubStroke(RUB.glint + 0.01)).toBe(0);
  });

  it('keeps unroll and lift monotonic without overshoot', () => {
    let unroll = carpetUnroll(0);
    let lift = carpetLift(0);
    for (let i = 1; i <= 1000; i++) {
      const t = RUB.flight * i / 1000;
      const nextUnroll = carpetUnroll(t);
      const nextLift = carpetLift(t);
      expect(nextUnroll).toBeGreaterThanOrEqual(unroll - 1e-8);
      expect(nextLift).toBeGreaterThanOrEqual(lift - 1e-8);
      expect(nextUnroll).toBeLessThanOrEqual(1);
      expect(nextLift).toBeLessThanOrEqual(4.5);
      unroll = nextUnroll;
      lift = nextLift;
    }
    expect(carpetUnroll(RUB.unrolled)).toBeCloseTo(1);
    expect(carpetLift(RUB.flight)).toBeCloseTo(4.5);
    expect(burstFlash(RUB.burst)).toBeGreaterThan(0.9);
  });
});

it('keeps the fringe on the moving hem and unrolls immediately when a flight restarts', ({ onTestFinished }) => {
  const carpet = new MagicCarpet({ color: new Texture(), height: new Texture() });
  onTestFinished(() => carpet.dispose());
  const cloth = carpet.group.getObjectByName('Banarasi flying carpet') as Mesh;
  const fringe = carpet.group.children.find(child => child instanceof InstancedMesh)!;
  const { position, uv } = cloth.geometry.attributes;
  const root = new Vector3(), matrix = new Matrix4();
  for (const [time, open] of [[7, 1], [9, 0], [0, 1]]) {
    carpet.update(time, open, CARPET.fast, CARPET.maxBank);
    const edges = [];
    for (let j = 0; j < position.count; j++) {
      if (uv.getY(j) === 0 || uv.getY(j) === 1) edges.push(new Vector3().fromBufferAttribute(position, j));
    }
    expect(edges.some(vertex => vertex.z > 0)).toBe(Boolean(open));
    for (let i = 0; i < fringe.count; i++) {
      fringe.getMatrixAt(i, matrix);
      root.setFromMatrixPosition(matrix);
      expect(edges.some(vertex => vertex.distanceTo(root) < 0.001)).toBe(true);
    }
  }
});

describe('flying carpet body', () => {
  const flat = () => 0;
  const open = () => true;

  it('eases toward slow, cruise and fast speed targets', () => {
    const body = new CarpetBody();
    body.reset(0, 1, 0, 0);
    for (let i = 0; i < 240; i++) body.step(1 / 60, { throttle: 1, turn: 0, climb: 0 }, flat, open);
    expect(body.speed).toBeCloseTo(CARPET.fast, 1);
    for (let i = 0; i < 240; i++) body.step(1 / 60, { throttle: -1, turn: 0, climb: 0 }, flat, open);
    expect(body.speed).toBeCloseTo(CARPET.slow, 1);
    for (let i = 0; i < 240; i++) body.step(1 / 60, { throttle: 0, turn: 0, climb: 0 }, flat, open);
    expect(body.speed).toBeCloseTo(CARPET.cruise, 1);
  });

  it('banks right and turns toward +x from a +z heading', () => {
    const body = new CarpetBody();
    body.reset(0, 1, 0, 0);
    for (let i = 0; i < 90; i++) body.step(1 / 60, { throttle: 0, turn: 1, climb: 0 }, flat, open);
    expect(body.bank).toBeGreaterThan(0);
    expect(body.yaw).toBeGreaterThan(0);
    expect(body.x).toBeGreaterThan(0);
  });

  it('holds floor clearance and starts pre-climbing before a roof step', () => {
    const body = new CarpetBody();
    const stepFloor = (_x: number, z: number) => z > 24 ? 5 : 0;
    body.reset(0, CARPET.clearance, 0, 0);
    let preStepHeight = 0;
    for (let i = 0; i < 220; i++) {
      body.step(1 / 60, { throttle: 0, turn: 0, climb: 0 }, stepFloor, open);
      expect(body.y).toBeGreaterThanOrEqual(stepFloor(body.x, body.z) + CARPET.clearance - 0.021);
      if (body.z < 24) preStepHeight = Math.max(preStepHeight, body.y);
    }
    expect(preStepHeight).toBeGreaterThan(1.2);
    expect(body.y).toBeGreaterThanOrEqual(5 + CARPET.clearance - 0.021);
  });

  it('honours the ceiling', () => {
    const body = new CarpetBody();
    body.reset(0, CARPET.ceiling - 0.1, 0, 0);
    for (let i = 0; i < 240; i++) body.step(1 / 60, { throttle: 0, turn: 0, climb: 1 }, flat, open);
    expect(body.y).toBe(CARPET.ceiling);
    expect(body.climbRate).toBeLessThanOrEqual(0);
  });

  it('descends on request and settles just above the floor without bouncing', () => {
    const body = new CarpetBody();
    body.reset(0, 20, 0, 0);
    for (let i = 0; i < 60; i++) body.step(1 / 60, { throttle: 0, turn: 0, climb: -1 }, flat, open);
    expect(body.y).toBeLessThan(18.5);
    expect(body.climbRate).toBeLessThan(-2);
    let lowest = Infinity;
    for (let i = 0; i < 900; i++) {
      body.step(1 / 60, { throttle: 0, turn: 0, climb: -1 }, flat, open);
      lowest = Math.min(lowest, body.y);
    }
    expect(lowest).toBeGreaterThanOrEqual(CARPET.clearance - 0.021);
    expect(body.y).toBeLessThan(CARPET.clearance + 0.3);
    expect(Math.abs(body.climbRate)).toBeLessThan(0.2);
  });

  it('holds its height with no climb input', () => {
    const body = new CarpetBody();
    body.reset(0, 12, 0, 0);
    for (let i = 0; i < 240; i++) body.step(1 / 60, { throttle: 0, turn: 0, climb: 0 }, flat, open);
    expect(body.y).toBeCloseTo(12, 3);
  });

  it('does not leave the supplied bounds', () => {
    const body = new CarpetBody();
    const bounded = (x: number, z: number) => Math.abs(x) <= 2 && z <= 6 && z >= -2;
    body.reset(0, 1, 0, 0);
    for (let i = 0; i < 160; i++) body.step(1 / 60, { throttle: 1, turn: 0, climb: 0 }, flat, bounded);
    expect(bounded(body.x, body.z)).toBe(true);
    expect(body.z).toBeLessThanOrEqual(6);
  });

  it('lands gently and reports touchdown', () => {
    const body = new CarpetBody();
    body.reset(0, 5, 0, 0);
    let landed = false;
    for (let i = 0; i < 240 && !landed; i++) landed = body.land(0, 1 / 60);
    expect(landed).toBe(true);
    expect(body.y).toBeCloseTo(CARPET.clearance);
    expect(Math.abs(body.bank)).toBeLessThan(0.001);
    expect(Math.abs(body.pitch)).toBeLessThan(0.001);
  });
});
