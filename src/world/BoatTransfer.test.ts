import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BoatTransfer, shoreWalkPath } from './BoatTransfer';
import { boatAccess, boatDocks, createBoatBody, DECK_WALK_Y, PASSENGER_SEAT } from './boatMath';
import { groundAt } from './ghatMath';
import { CAST } from './relics';

describe('walking between the steps and the boat', () => {
  it('walks from the Naya bottle throw to the helm rather than the passenger seat', () => {
    const dock = boatDocks.find(d => d.ghat === 'naya')!;
    const body = createBoatBody(dock.id, dock.kind, dock.x, dock.z);
    const access = boatAccess(body)!;
    const matrix = new THREE.Matrix4().makeRotationY(body.yaw).setPosition(body.x, 0, body.z);
    const start = new THREE.Vector3(CAST.x, groundAt(CAST.x, CAST.z), CAST.z);
    const path = shoreWalkPath(start, access.landing, [])!;
    const boarding = new BoatTransfer(true, dock.kind, access, path, matrix, true);
    const end = boarding.sample(boarding.duration, matrix);
    expect(end.position.distanceTo(PASSENGER_SEAT.clone().applyMatrix4(matrix))).toBeLessThan(0.001);
  });

  for (const kind of ['motor', 'rowing'] as const) {
    it(`walks along the gangway and deck before sitting in a ${kind} boat`, () => {
      const dock = boatDocks.find(dock => dock.ghat === 'assi' && dock.kind === kind)!;
      const body = createBoatBody(dock.id, kind, dock.x, dock.z, Math.PI / 2, dock);
      const access = boatAccess(body)!;
      const matrix = new THREE.Matrix4().makeRotationY(body.yaw).setPosition(body.x, 0, body.z);
      const from = access.landing.clone().add(new THREE.Vector3(-2, 0, 0));
      from.y = groundAt(from.x, from.z) + 0.016;
      const path = shoreWalkPath(from, access.landing, []);
      expect(path).not.toBeNull();
      const transfer = new BoatTransfer(true, kind, access, path!, matrix);
      expect(transfer.duration).toBeGreaterThan(3.4);
      expect(transfer.sample(0, matrix).position.distanceTo(from)).toBeLessThan(1e-8);
      let previous = from;
      let walked = 0;
      for (let time = 0.016; time < transfer.duration; time += 0.016) {
        const pose = transfer.sample(time, matrix);
        expect(Math.hypot(pose.position.x - previous.x, pose.position.z - previous.z)).toBeLessThan(0.028);
        if (pose.walking) {
          expect(pose.seated).toBe(0);
          walked += pose.position.distanceTo(previous);
        }
        previous = pose.position;
      }
      expect(walked).toBeGreaterThan(4);
      const final = transfer.sample(transfer.duration, matrix);
      const seat = PASSENGER_SEAT.clone();
      if (kind === 'motor') seat.z *= -1;
      expect(final.position.distanceTo(seat.applyMatrix4(matrix))).toBeLessThan(1e-8);
      expect(final.seated).toBe(1);
      expect(final.finished).toBe(true);
    });
  }

  it('stands first, walks off a parked boat and finishes beyond the gangway on dry stone', () => {
    const dock = boatDocks[0];
    const body = createBoatBody(dock.id, 'motor', dock.x, dock.z, Math.PI / 2, dock);
    const access = boatAccess(body)!;
    const end = access.landing.clone().add(new THREE.Vector3(-0.85, 0, 0));
    end.y = groundAt(end.x, end.z) + 0.016;
    const matrix = new THREE.Matrix4().makeRotationY(body.yaw).setPosition(body.x, 0.04, body.z);
    const transfer = new BoatTransfer(false, 'motor', access, [access.landing, end], matrix);
    const sitting = transfer.sample(0, matrix);
    expect(sitting.seated).toBe(1);
    const rising = transfer.sample(0.36, matrix);
    expect(rising.walking).toBe(false);
    expect(rising.seated).toBeCloseTo(0.5);
    expect(rising.position.x).toBeCloseTo(sitting.position.x);
    const standing = transfer.sample(0.72, matrix);
    expect(standing.seated).toBe(0);
    expect(standing.position.y).toBeCloseTo(DECK_WALK_Y + 0.04);
    const final = transfer.sample(transfer.duration + 1, matrix);
    expect(final.position.distanceTo(end)).toBeLessThan(1e-8);
    expect(final.position.y).toBeGreaterThan(0.15);
    expect(final.walking).toBe(false);
    expect(final.finished).toBe(true);
  });

  it('does not automate a walk through blocked shore geometry', () => {
    const from = new THREE.Vector3(3, 1.8, -10);
    const to = new THREE.Vector3(5, 1.8, -10);
    const wall = { minX: 3.8, maxX: 4, minZ: -14, maxZ: -5, minY: 0, maxY: 6 };
    expect(shoreWalkPath(from, to, [wall])).toBeNull();
  });
});
