import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  BIKE, BikeBody, RIDER_FOOT, RIDER_PALM, createRiderJoints, createRiderPose, gripPoint, groundFoot,
  pedalSpindle, riderJoints, riderPose, soleAngle, steered, steeringAxis,
} from './bikeMath';
import type { BikeInput, Point3, RiderPose, RiderState } from './bikeMath';

const distance = (a: Point3, b: Point3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const state =  (crank: number, steer = 0, extra: Partial<RiderState> = {}): RiderState => ({
  crank, steer, effort: 0, footDown: 0, footSide: 1, roll: 0, ...extra,
});

/** The rider's skeleton built bone for bone as Traveler builds it, inside a rolled lean frame. */
function skeleton(pose: RiderPose, roll = 0) {
  const lean = new THREE.Group();
  lean.rotation.z = -roll;
  const root = new THREE.Group();
  root.position.set(pose.rootX, pose.rootY, pose.rootZ);
  lean.add(root);
  const torso = new THREE.Group();
  torso.position.y = 0.81;
  torso.rotation.set(pose.lean, pose.twist, 0);
  root.add(torso);
  const forearms: THREE.Group[] = [];
  const knees: THREE.Group[] = [];
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    const arm = new THREE.Group();
    arm.position.set(side * 0.2, 0.42, 0);
    arm.rotation.set(pose.armX[i], pose.armY[i], pose.armZ[i]);
    torso.add(arm);
    const forearm = new THREE.Group();
    forearm.position.y = -0.27;
    forearm.rotation.x = pose.forearm[i];
    arm.add(forearm);
    forearms.push(forearm);
    const leg = new THREE.Group();
    leg.position.set(side * 0.092, 0.82, 0);
    leg.rotation.set(pose.legX[i], 0, pose.legZ[i]);
    root.add(leg);
    const knee = new THREE.Group();
    knee.position.y = -0.39;
    knee.rotation.x = pose.knee[i];
    leg.add(knee);
    knees.push(knee);
  }
  lean.updateMatrixWorld(true);
  // Back into the lean frame, where the bicycle's own points are given.
  const inverse = new THREE.Matrix4().copy(lean.matrixWorld).invert();
  const local = (object: THREE.Object3D, at: Point3) => {
    const v = object.localToWorld(new THREE.Vector3(at.x, at.y, at.z)).applyMatrix4(inverse);
    return { x: v.x, y: v.y, z: v.z };
  };
  return {
    hand: (i: number) => local(forearms[i], RIDER_PALM),
    foot: (i: number) => local(knees[i], RIDER_FOOT),
    soleUp: (i: number) => {
      const q = new THREE.Quaternion();
      knees[i].getWorldQuaternion(q);
      q.premultiply(new THREE.Quaternion().setFromRotationMatrix(inverse));
      return new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    },
  };
}

describe('bicycle geometry', () => {
  it('turns the pedals forward with the wheels: the front pedal goes down', () => {
    const front = pedalSpindle(0, 0);
    const later = pedalSpindle(0.3, 0);
    expect(front.z).toBeCloseTo(BIKE.crankLength, 6);
    expect(later.y).toBeLessThan(front.y);
    expect(pedalSpindle(0, 1).z).toBeCloseTo(-BIKE.crankLength, 6);
    expect(pedalSpindle(0, 0).x).toBeLessThan(0);
    expect(pedalSpindle(0, 1).x).toBeGreaterThan(0);
  });

  it('matches a three.js crank turned by the crank angle', () => {
    const crank = new THREE.Object3D();
    crank.position.set(0, BIKE.bottomBracketY, 0);
    for (const angle of [-2.4, -0.7, 0, 0.9, 2.2]) {
      crank.rotation.x = angle;
      crank.updateMatrixWorld(true);
      const end = crank.localToWorld(new THREE.Vector3(0, 0, BIKE.crankLength));
      const pedal = pedalSpindle(angle, 0);
      expect(end.y).toBeCloseTo(pedal.y, 6);
      expect(end.z).toBeCloseTo(pedal.z, 6);
    }
  });

  it('turns the bars about the raked head tube, like a quaternion about its axis', () => {
    const axis = steeringAxis();
    const direction = new THREE.Vector3(axis.x, axis.y, axis.z);
    const pivot = new THREE.Vector3(BIKE.headAxis.x, BIKE.headAxis.y, BIKE.headAxis.z);
    for (const steer of [-0.6, -0.2, 0.35, 0.6]) {
      for (let side = 0; side < 2; side++) {
        const grip = gripPoint(steer, side);
        const expected = new THREE.Vector3((side ? 1 : -1) * BIKE.grip.x, BIKE.grip.y, BIKE.grip.z)
          .sub(pivot).applyQuaternion(new THREE.Quaternion().setFromAxisAngle(direction, steer)).add(pivot);
        expect(distance(grip, expected)).toBeLessThan(1e-9);
      }
    }
    // A positive steer turns toward +x: that side's grip comes back toward the rider, the wheel's front swings to +x.
    expect(gripPoint(0.3, 1).z).toBeLessThan(gripPoint(0, 1).z);
    expect(gripPoint(0.3, 0).z).toBeGreaterThan(gripPoint(0, 0).z);
    expect(steered(0, BIKE.wheelRadius, BIKE.frontZ + 0.3, 0.3).x).toBeGreaterThan(0);
    const straight = gripPoint(0, 1);
    expect(distance(straight, BIKE.grip)).toBeLessThan(1e-12);
  });

  it('plants a foot on level ground beside the bicycle, even when it leans', () => {
    for (const roll of [0, 0.15, -0.15]) {
      const foot = groundFoot(roll >= 0 ? 1 : -1, roll);
      // Back into the upright bike frame: rotate by -roll about z.
      const y = -foot.x * Math.sin(roll) + foot.y * Math.cos(roll);
      expect(y).toBeCloseTo(-BIKE.pedalTread + 0.004, 9);
    }
  });
});

describe('riderPose', () => {
  it('puts the ball of each foot exactly on its pedal through the whole crank cycle', () => {
    const pose = createRiderPose();
    const joints = createRiderJoints();
    for (let sample = 0; sample < 24; sample++) {
      const crank = -Math.PI + sample * Math.PI * 2 / 24;
      for (const effort of [0, 1]) {
        riderPose(state(crank, 0, { effort }), pose);
        riderJoints(pose, joints);
        for (let side = 0; side < 2; side++) expect(distance(joints.feet[side], pedalSpindle(crank, side))).toBeLessThan(1e-3);
      }
    }
  });

  it('keeps both hands on the grips across the steering range', () => {
    const pose = createRiderPose();
    const joints = createRiderJoints();
    for (const steer of [-0.6, -0.45, -0.3, 0, 0.3, 0.45, 0.6]) {
      for (const [effort, footDown] of [[0, 0], [1, 0], [0, 1]]) {
        riderPose(state(0.4, steer, { effort, footDown, roll: 0.15 }), pose);
        riderJoints(pose, joints);
        for (let side = 0; side < 2; side++) expect(distance(joints.hands[side], gripPoint(steer, side))).toBeLessThan(1e-3);
      }
    }
  });

  it('turns his shoulders and leans a little into a hard turn of the bars', () => {
    const straight = riderPose(state(0, 0));
    const left = riderPose(state(0, 0.6));
    const right = riderPose(state(0, -0.6));
    expect(straight.twist).toBe(0);
    expect(left.twist).toBeGreaterThan(0.2);
    expect(right.twist).toBeCloseTo(-left.twist, 9);
    expect(left.lean).toBeGreaterThan(straight.lean);
    expect(right.lean).toBeCloseTo(left.lean, 9);
    // The far arm stays a little bent even at full lock.
    for (const pose of [left, right]) for (let side = 0; side < 2; side++) expect(pose.forearm[side]).toBeLessThan(-0.35);
  });

  it('agrees with a three.js skeleton built like the traveller', () => {
    const pose = createRiderPose();
    const joints = createRiderJoints();
    for (const [crank, steer, footDown, roll] of [[0, 0, 0, 0], [1.1, 0.4, 0, 0.2], [-2.3, -0.5, 0, -0.3], [2.7, 0.1, 1, 0.15], [0.6, -0.2, 0.5, -0.1]]) {
      riderPose(state(crank, steer, { footDown, footSide: roll >= 0 ? 1 : -1, roll }), pose);
      riderJoints(pose, joints);
      const body = skeleton(pose, roll);
      for (let side = 0; side < 2; side++) {
        expect(distance(body.hand(side), joints.hands[side])).toBeLessThan(1e-6);
        expect(distance(body.foot(side), joints.feet[side])).toBeLessThan(1e-6);
        expect(distance(body.hand(side), gripPoint(steer, side))).toBeLessThan(1e-3);
        if (footDown === 0) expect(distance(body.foot(side), pedalSpindle(crank, side))).toBeLessThan(1e-3);
        const up = body.soleUp(side);
        expect(Math.atan2(up.z, up.y)).toBeCloseTo(soleAngle(pose, side), 6);
      }
    }
  });

  it('pedals with a roadster rider\'s knee: nearly straight at the bottom, well bent at the top', () => {
    const pose = createRiderPose();
    let straightest = Infinity;
    let deepest = -Infinity;
    for (let sample = 0; sample < 48; sample++) {
      riderPose(state(sample * Math.PI * 2 / 48), pose);
      for (let side = 0; side < 2; side++) {
        straightest = Math.min(straightest, pose.knee[side]);
        deepest = Math.max(deepest, pose.knee[side]);
        expect(pose.legX[side]).toBeLessThan(0);
        // Knees track over the feet instead of splaying out.
        expect(Math.abs(pose.legZ[side])).toBeLessThan(0.2);
      }
    }
    expect(straightest).toBeGreaterThan(0.6);
    expect(straightest).toBeLessThan(0.95);
    expect(deepest).toBeGreaterThan(1.8);
    expect(deepest).toBeLessThan(2.3);
  });

  it('sits upright with elbows bent and eyes up the lane, lower in a sprint', () => {
    const easy = riderPose(state(0));
    const hard = riderPose(state(0, 0, { effort: 1 }));
    expect(hard.lean).toBeGreaterThan(easy.lean);
    for (const pose of [easy, hard]) {
      expect(pose.lean + pose.headX).toBeCloseTo(0.12, 6);
      for (let side = 0; side < 2; side++) {
        const outward = side === 0 ? -1 : 1;
        expect(pose.armZ[side] * outward).toBeGreaterThan(0.1);
        expect(pose.forearm[side]).toBeLessThan(-0.5);
        expect(pose.forearm[side]).toBeGreaterThan(-1.6);
        expect(pose.armX[side]).toBeLessThan(0);
      }
    }
  });

  it('stands one foot on the ground at a stop while the other stays on its pedal', () => {
    const pose = createRiderPose();
    const joints = createRiderJoints();
    for (const footSide of [-1, 1]) {
      const roll = footSide * 0.15;
      riderPose(state(-0.5, 0, { footDown: 1, footSide, roll }), pose);
      riderJoints(pose, joints);
      const planted = footSide < 0 ? 0 : 1;
      expect(distance(joints.feet[planted], groundFoot(footSide, roll))).toBeLessThan(1e-3);
      expect(distance(joints.feet[1 - planted], pedalSpindle(-0.5, 1 - planted))).toBeLessThan(1e-3);
      // Reached with a soft knee, not a locked or stretched leg.
      expect(pose.knee[planted]).toBeGreaterThan(0.35);
      expect(pose.rootZ).toBeGreaterThan(BIKE.riderRootZ);
    }
  });

  it('lifts the foot clear of the pedal on its way between pedal and ground', () => {
    const pose = createRiderPose();
    const joints = createRiderJoints();
    riderPose(state(0, 0, { footDown: 0.5, footSide: 1, roll: 0.07 }), pose);
    riderJoints(pose, joints);
    const pedal = pedalSpindle(0, 1);
    const ground = groundFoot(1, 0.07);
    expect(joints.feet[1].y).toBeGreaterThan((pedal.y + ground.y) / 2 + 0.05);
    expect(joints.feet[1].x).toBeGreaterThan(pedal.x);
  });

  it('rejects impossible inputs', () => {
    expect(() => riderPose(state(Number.NaN))).toThrow();
    expect(() => pedalSpindle(0, 2)).toThrow();
    expect(() => gripPoint(Number.POSITIVE_INFINITY, 0)).toThrow();
  });
});

describe('BikeBody', () => {
  const input = (pedal: number, brake: number, steer: number, sprint = false): BikeInput => ({ pedal, brake, steer, sprint });

  it('builds up to an easy cruise over a few seconds, faster in a sprint', () => {
    const bike = new BikeBody();
    bike.reset(0, 0, 0);
    for (let i = 0; i < 60; i++) bike.step(1 / 60, input(1, 0, 0), 0);
    expect(bike.speed).toBeGreaterThan(1.5);
    expect(bike.speed).toBeLessThan(3.2);
    for (let i = 0; i < 540; i++) bike.step(1 / 60, input(1, 0, 0), 0);
    expect(bike.speed).toBeGreaterThan(3.6);
    expect(bike.speed).toBeLessThan(4.8);
    for (let i = 0; i < 600; i++) bike.step(1 / 60, input(1, 0, 0, true), 0);
    expect(bike.speed).toBeGreaterThan(5.7);
    expect(bike.speed).toBeLessThan(7.4);
  });

  it('brakes to a stop, then backs up slowly if the brake stays held', () => {
    const bike = new BikeBody();
    for (let i = 0; i < 480; i++) bike.step(1 / 60, input(1, 0, 0, true), 0);
    let steps = 0;
    while (bike.speed > 0 && steps < 220) { bike.step(1 / 60, input(0, 1, 0), 0); steps++; }
    expect(bike.speed).toBeCloseTo(0, 9);
    for (let i = 0; i < 12; i++) bike.step(1 / 60, input(0, 1, 0), 0);
    expect(bike.speed).toBeCloseTo(0, 9);
    const z = bike.z;
    let wheelTurn = 0;
    for (let i = 0; i < 90; i++) {
      const wheel = bike.wheel;
      const move = bike.step(1 / 60, input(0, 1, 0), 0);
      bike.commit(move.dx, move.dz, 1 / 60);
      wheelTurn += Math.atan2(Math.sin(bike.wheel - wheel), Math.cos(bike.wheel - wheel));
    }
    expect(bike.speed).toBeLessThan(-0.5);
    expect(bike.speed).toBeGreaterThanOrEqual(-0.9);
    expect(bike.z).toBeLessThan(z);
    expect(wheelTurn).toBeLessThan(-1);
    // A roadster freewheels backwards: the cranks stay level instead of spinning back with the wheel.
    expect(Math.min(Math.abs(bike.crank), Math.PI - Math.abs(bike.crank))).toBeLessThan(0.02);
    // Letting go stops the roll back.
    for (let i = 0; i < 40; i++) bike.step(1 / 60, input(0, 0, 0), 0);
    expect(bike.speed).toBeCloseTo(0, 9);
  });

  it('holds still on the handbrake instead of backing up', () => {
    const bike = new BikeBody();
    for (let i = 0; i < 240; i++) bike.step(1 / 60, input(1, 0, 0), 0);
    const hold: BikeInput = { ...input(0, 1, 0), handbrake: true };
    let steps = 0;
    while (bike.speed > 0 && steps < 220) { bike.step(1 / 60, hold, 0); steps++; }
    expect(bike.speed).toBeCloseTo(0, 9);
    const z = bike.z;
    for (let i = 0; i < 180; i++) {
      const move = bike.step(1 / 60, hold, 0);
      bike.commit(move.dx, move.dz, 1 / 60);
    }
    expect(bike.speed).toBeCloseTo(0, 9);
    expect(bike.z).toBeCloseTo(z, 9);
  });

  it('leans into left and right turns with sane turning radii', () => {
    const bike = new BikeBody();
    bike.speed = 4;
    for (let i = 0; i < 90; i++) bike.step(1 / 60, input(0.5, 0, 1), 0);
    expect(bike.lean).toBeGreaterThan(0);
    expect(bike.yaw).toBeGreaterThan(0);
    expect(Math.abs(BIKE.wheelbase / Math.tan(bike.steer))).toBeGreaterThan(2);
    for (let i = 0; i < 180; i++) bike.step(1 / 60, input(0.5, 0, -1), 0);
    expect(bike.lean).toBeLessThan(0);
  });

  it('lets slopes affect coasting speed', () => {
    const down = new BikeBody();
    const up = new BikeBody();
    down.speed = 3;
    up.speed = 3;
    for (let i = 0; i < 120; i++) {
      down.step(1 / 60, input(0, 0, 0), -0.06);
      up.step(1 / 60, input(0, 0, 0), 0.06);
    }
    expect(down.speed).toBeGreaterThan(up.speed);
  });

  it('settles freewheeling cranks level, or where the rider sets them', () => {
    const bike = new BikeBody();
    bike.speed = 3;
    bike.crank = Math.PI / 2;
    for (let i = 0; i < 240; i++) bike.step(1 / 60, input(0, 0, 0), 0);
    expect(Math.min(Math.abs(bike.crank), Math.abs(Math.PI - Math.abs(bike.crank)))).toBeLessThan(0.08);
    bike.restCrank = -0.5;
    for (let i = 0; i < 240; i++) bike.step(1 / 60, input(0, 0, 0), 0);
    expect(bike.crank).toBeCloseTo(-0.5, 2);
  });

  it('reports committed collision bumps and clamps speed to achieved motion, either way', () => {
    const bike = new BikeBody();
    bike.speed = 4;
    const move = bike.step(0.1, input(0, 0, 0), 0);
    bike.commit(move.dx * 0.1, move.dz * 0.1, 0.1);
    expect(bike.bumped).toBe(true);
    expect(bike.speed).toBeLessThan(1);
    const back = new BikeBody();
    back.speed = -0.8;
    const reverse = back.step(0.1, input(0, 1, 0), 0);
    back.commit(0, 0, 0.1);
    expect(reverse.dz).toBeLessThan(0);
    expect(back.speed).toBeCloseTo(0, 9);
    expect(back.bumped).toBe(false);
  });

  it('is deterministic', () => {
    const a = new BikeBody();
    const b = new BikeBody();
    for (let i = 0; i < 300; i++) {
      const steer = Math.sin(i * 0.07);
      a.step(1 / 60, input(i % 4 ? 1 : 0, i % 29 === 0 ? 0.3 : 0, steer, i > 140), Math.sin(i * 0.03) * 0.02);
      b.step(1 / 60, input(i % 4 ? 1 : 0, i % 29 === 0 ? 0.3 : 0, steer, i > 140), Math.sin(i * 0.03) * 0.02);
    }
    expect([a.x, a.z, a.yaw, a.speed, a.steer, a.lean, a.crank, a.wheel]).toEqual([b.x, b.z, b.yaw, b.speed, b.steer, b.lean, b.crank, b.wheel]);
  });
});
