import * as THREE from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { BikeKit, Bicycle, ParkedBicycles, PARKED_POSE } from './Bicycle';
import { BIKE, pedalSpindle } from './bikeMath';

const kit = new BikeKit();
afterAll(() => kit.dispose());

function lowest(geometry: THREE.BufferGeometry): number {
  const position = geometry.getAttribute('position');
  let low = Infinity;
  for (let i = 0; i < position.count; i++) low = Math.min(low, position.getY(i));
  return low;
}

describe('BikeKit', () => {
  it('merges every part into geometry that draws with the one shared material', () => {
    for (const geometry of [kit.frame, kit.wheel, kit.front, kit.crank, kit.pedal, kit.stand, kit.lever, kit.parked]) {
      expect(Object.keys(geometry.attributes).sort()).toEqual(['aFinish', 'color', 'normal', 'position']);
      expect(geometry.index).not.toBeNull();
    }
    expect(kit.material.vertexColors).toBe(true);
    expect(kit.triangles).toBeGreaterThan(6000);
    expect(kit.triangles).toBeLessThan(11000);
  });

  it('stands a parked bicycle on its tyres and stand, exactly on the ground', () => {
    expect(lowest(kit.parked)).toBeCloseTo(0, 4);
    kit.parked.computeBoundingBox();
    const box = kit.parked.boundingBox!;
    expect(box.max.y).toBeGreaterThan(1.05);
    expect(box.max.y).toBeLessThan(1.15);
    expect(box.min.z).toBeLessThan(BIKE.rearZ - BIKE.wheelRadius);
    expect(box.max.z).toBeGreaterThan(BIKE.frontZ + BIKE.wheelRadius);
  });

  it('gives a wheel the rolling radius the physics uses', () => {
    kit.wheel.computeBoundingBox();
    expect(kit.wheel.boundingBox!.max.y).toBeCloseTo(BIKE.wheelRadius, 3);
    expect(kit.wheel.boundingBox!.min.z).toBeCloseTo(-BIKE.wheelRadius, 3);
  });
});

describe('Bicycle', () => {
  it('puts each pedal on its crank spindle and turns it to the sole', () => {
    const bike = new Bicycle(kit);
    bike.pose({ wheel: 0, crank: 1.3, steer: 0, roll: 0, stand: 1, pedals: [0.4, -0.2] });
    const pedals = bike.leanGroup.children.find(child => (child as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    for (let i = 0; i < 2; i++) {
      pedals.getMatrixAt(i, matrix);
      matrix.decompose(position, quaternion, new THREE.Vector3());
      const spindle = pedalSpindle(1.3, i);
      expect(position.distanceTo(new THREE.Vector3(spindle.x, spindle.y, spindle.z))).toBeLessThan(1e-6);
      expect(new THREE.Euler().setFromQuaternion(quaternion).x).toBeCloseTo(i === 0 ? 0.4 : -0.2, 6);
    }
    bike.dispose();
  });

  it('places, leans and rings, and refuses non-finite input', () => {
    const bike = new Bicycle(kit);
    const scene = new THREE.Scene();
    scene.add(bike.group);
    bike.place(4, 1, -2, 0.7, 0.05);
    bike.pose({ ...PARKED_POSE, roll: 0.2 });
    expect(bike.group.position.toArray()).toEqual([4, 1, -2]);
    expect(bike.group.rotation.y).toBeCloseTo(0.7, 9);
    expect(bike.leanGroup.rotation.z).toBeCloseTo(-0.2, 9);
    bike.ring();
    bike.update(0.1);
    bike.update(1);
    expect(() => bike.place(Number.NaN, 0, 0, 0)).toThrow();
    expect(() => bike.pose({ ...PARKED_POSE, crank: Number.POSITIVE_INFINITY })).toThrow();
    expect(() => bike.update(-1)).toThrow();
    bike.dispose();
    expect(bike.group.parent).toBeNull();
  });
});

describe('ParkedBicycles', () => {
  it('draws only the bicycles added, up to its capacity', () => {
    const parked = new ParkedBicycles(kit, 2);
    expect(parked.mesh.visible).toBe(false);
    parked.clear();
    expect(parked.add(0, 0, 0, 0)).toBe(true);
    expect(parked.add(3, 0, 1, 1)).toBe(true);
    expect(parked.add(6, 0, 2, 2)).toBe(false);
    parked.commit();
    expect(parked.count).toBe(2);
    expect(parked.mesh.count).toBe(2);
    expect(parked.mesh.visible).toBe(true);
    parked.clear();
    parked.commit();
    expect(parked.mesh.visible).toBe(false);
    expect(() => new ParkedBicycles(kit, 0)).toThrow();
    parked.dispose();
  });
});
