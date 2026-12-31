import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { advanceAnimal, animalGait, animalMountPoint, animalSolids, animalSpecs, idleAnimalInput, legAngles, legStride, nearestAnimal } from './animalMath';
import type { AnimalBody, AnimalKind } from './animalMath';
import { isDryLand, landHeight, SAND_DRY_OFFSET } from './landMath';
import { sandEdge } from './waterMath';
import { AnimalTransfer } from './AnimalTransfer';
import { shoreWalkPath } from './BoatTransfer';

function animal(kind: AnimalKind = 'horse'): AnimalBody {
  return { id: `${kind}-0`, name: 'Companion', kind, x: sandEdge(-200) + 40, z: -200, yaw: Math.PI, speed: 0, phase: 0, travelled: 0, blocked: false };
}

describe('rideable horses and camels', () => {
  it('has distinct measured speeds, acceleration and gait, and stops rather than drifting indefinitely', () => {
    const horse = animal(), camel = animal('camel');
    for (const body of [horse, camel]) advanceAnimal(body, { forward: 1, steer: 0, running: true, brake: false }, 5, []);
    expect(horse.speed).toBeCloseTo(12);
    expect(camel.speed).toBeCloseTo(7.4);
    expect(horse.travelled).toBeGreaterThan(camel.travelled + 9);
    expect(animalGait(horse)).toBe('Cantering');
    expect(animalGait(camel)).toBe('Loping');
    advanceAnimal(horse, idleAnimalInput, 2, []);
    expect(horse.speed).toBe(0);
    expect(animalGait(horse)).toBe('Resting');
  });

  it('steers, backs up and brakes, with frame-independent movement and no camera input', () => {
    const a = animal(), b = animal();
    const input = { forward: 1, steer: 0.4, running: false, brake: false };
    for (let i = 0; i < 120; i++) advanceAnimal(a, input, 1 / 60, []);
    for (let i = 0; i < 60; i++) advanceAnimal(b, input, 1 / 30, []);
    expect(a.x).toBeCloseTo(b.x, 6);
    expect(a.z).toBeCloseTo(b.z, 6);
    expect(a.yaw).toBeCloseTo(b.yaw, 6);
    expect(a.yaw).toBeLessThan(Math.PI);
    advanceAnimal(a, { ...input, brake: true }, 1, []);
    expect(a.speed).toBe(0);
    advanceAnimal(a, { ...input, forward: -1 }, 2, []);
    expect(a.speed).toBeCloseTo(-1.7);
    expect(() => advanceAnimal(a, input, NaN, [])).toThrow(/finite/);
  });

  it('does not advance gait or position while a dialog pauses simulation time', () => {
    const body = animal();
    const input = { forward: 1, steer: 0, running: true, brake: false };
    advanceAnimal(body, input, 2, []);
    const before = { ...body };
    advanceAnimal(body, input, 0, []);
    expect(body).toEqual(before);
  });

  for (const kind of ['horse', 'camel'] as const) {
    it(`keeps a ${kind} on sand and out of obstacles even at the fastest gait`, () => {
      const body = animal(kind);
      body.yaw = -Math.PI / 2;
      advanceAnimal(body, { forward: 1, steer: 0, running: true, brake: false }, 14, []);
      expect(body.x).toBeGreaterThanOrEqual(sandEdge(body.z) + SAND_DRY_OFFSET + animalSpecs[kind].radius);
      expect(body.blocked).toBe(true);
      const other = animal(kind);
      body.x = other.x;
      body.z = other.z + 12;
      body.yaw = Math.PI;
      body.speed = animalSpecs[kind].run;
      advanceAnimal(body, { forward: 1, steer: 0, running: true, brake: false }, 6, animalSolids(other));
      expect(body.z).toBeGreaterThan(other.z + 1.8);
      expect(isDryLand(body.x, body.z)).toBe(true);
    });
  }

  it('has a camel lateral pace and a horse diagonal trot with planted and raised feet', () => {
    const phase = Math.PI * 1.6;
    const horse = [0, 1, 2, 3].map(index => legStride('horse', phase, index, 4));
    const camel = [0, 1, 2, 3].map(index => legStride('camel', phase, index, 4));
    expect(horse[0]).toEqual(horse[3]);
    expect(horse[1]).toEqual(horse[2]);
    expect(camel[0]).toEqual(camel[2]);
    expect(camel[1]).toEqual(camel[3]);
    expect(horse[0].lift).toBeGreaterThan(0.1);
    expect(horse[1].lift).toBe(0);
    expect(legStride('horse', phase, 0, 0).z).toBeCloseTo(0);
    expect(legStride('horse', phase, 0, 0).lift).toBe(0);
  });

  it('solves articulated knees to reach the real sand under each planted foot', () => {
    for (const kind of ['horse', 'camel'] as const) {
      const specs = animalSpecs[kind];
      for (const bend of [-1, 1]) for (const forward of [-0.3, 0, 0.3]) {
        const down = specs.upperLeg + specs.lowerLeg - 0.16;
        const angles = legAngles(down, forward, specs.upperLeg, specs.lowerLeg, bend);
        expect(-specs.upperLeg * Math.sin(angles.hip) - specs.lowerLeg * Math.sin(angles.hip + angles.knee)).toBeCloseTo(forward, 6);
        expect(specs.upperLeg * Math.cos(angles.hip) + specs.lowerLeg * Math.cos(angles.hip + angles.knee)).toBeCloseTo(down, 6);
      }
    }
  });

  it('changes a fast horse to a three-beat canter rather than simply speeding up its trot', () => {
    const phases = [0, 1, 2, 3].map(index => legStride('horse', Math.PI, index, 12));
    expect(phases[1]).toEqual(phases[2]);
    expect(phases[0]).not.toEqual(phases[3]);
    expect(phases[0]).not.toEqual(phases[1]);
  });

  it('finds clear shore paths around the body for different mounting and dismounting headings', () => {
    for (const kind of ['horse', 'camel'] as const) for (let yaw = 0; yaw < Math.PI * 2; yaw += Math.PI / 8) {
      const body = animal(kind);
      body.yaw = yaw;
      const ownSolids = animalSolids(body);
      const from = new THREE.Vector3(body.x + 3, landHeight(body.x + 3, body.z) + 0.016, body.z);
      const point = animalMountPoint(body, from, []);
      expect(point).not.toBeNull();
      const outward = Math.sign((point!.x - body.x) * Math.cos(yaw) - (point!.z - body.z) * Math.sin(yaw));
      const end = point!.clone().add(new THREE.Vector3(outward * Math.cos(yaw) * 0.65, 0, -outward * Math.sin(yaw) * 0.65));
      end.y = landHeight(end.x, end.z) + 0.016;
      expect(shoreWalkPath(point!, end, ownSolids)).not.toBeNull();
    }
  });

  it('only offers grounded nearby animals and walks into and out of a straddled saddle without teleporting', () => {
    const body = animal();
    const from = new THREE.Vector3(body.x + 2.6, landHeight(body.x + 2.6, body.z) + 0.016, body.z);
    expect(nearestAnimal(from, [body])?.id).toBe(body.id);
    expect(nearestAnimal({ ...from, y: from.y + 1 }, [body])).toBeNull();
    const point = animalMountPoint(body, from, []);
    expect(point).not.toBeNull();
    const path = shoreWalkPath(from, point!, []);
    expect(path).not.toBeNull();
    const seat = new THREE.Vector3(body.x, landHeight(body.x, body.z) + animalSpecs.horse.saddleY - 0.82, body.z);
    const transfer = new AnimalTransfer(true, path!);
    expect(transfer.sample(0, seat).position.distanceTo(from)).toBeLessThan(1e-8);
    let previous = from;
    for (let t = 0.01; t < transfer.duration; t += 0.01) {
      const pose = transfer.sample(t, seat);
      expect(pose.position.distanceTo(previous)).toBeLessThan(0.04);
      previous = pose.position;
    }
    expect(transfer.sample(transfer.duration, seat).saddle).toBe(1);
    const exit = new AnimalTransfer(false, path!.slice().reverse());
    expect(exit.sample(0, seat).position.distanceTo(seat)).toBeLessThan(1e-8);
    expect(exit.sample(exit.duration, seat).position.distanceTo(from)).toBeLessThan(1e-8);
    expect(exit.sample(exit.duration, seat).saddle).toBe(0);
    const obstruction = { minX: body.x - 4, maxX: body.x + 4, minZ: body.z - 4, maxZ: body.z + 4, minY: 0, maxY: 5 };
    expect(animalMountPoint(body, from, [obstruction])).toBeNull();
  });
});
