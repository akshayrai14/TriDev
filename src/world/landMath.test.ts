import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  CHARACTER_HEIGHT, ceilingHeight, FootMotion, FOOT_OFFSET, GRAVITY, isDryLand, JUMP_SPEED,
  landHeight, landRegion, resolveLandWalk, RUN_SPEED, SAND_DRY_OFFSET, SAND_INLAND_LIMIT, supportHeight, WALK_SPEED,
} from './landMath';
import { groundAt, RIVER_EDGE, ROUTE_LENGTH, shoreX } from './ghatMath';
import { sandEdge, sandHeight } from './waterMath';
import { boatAccess, boatDocks, createBoatBody, nearestBoat, RiverPhysics, boatSpeed } from './boatMath';
import { BoatTransfer, shoreWalkPath } from './BoatTransfer';

describe('grounded jumping and a livelier walking pace', () => {
  it('follows a finite jump arc, refuses a second jump, and lands at the original height', () => {
    const foot = new FootMotion();
    foot.land(1.816);
    expect(foot.jump()).toBe(true);
    expect(foot.jump()).toBe(false);
    const heights = [];
    for (let i = 0; i < 120; i++) heights.push(foot.advance(1 / 120, 1.816));
    expect(Math.max(...heights) - 1.816).toBeCloseTo(JUMP_SPEED ** 2 / (2 * GRAVITY), 4);
    expect(foot.y).toBe(1.816);
    expect(foot.grounded).toBe(true);
    expect(foot.velocity).toBe(0);
    expect(foot.jump()).toBe(true);
  });

  it('pauses airborne motion and checks head clearance instead of jumping through a temple ceiling', () => {
    const foot = new FootMotion();
    foot.land(2);
    foot.jump();
    foot.advance(0.1, 2);
    const before = { ...foot };
    foot.advance(0, 2);
    expect({ ...foot }).toEqual(before);
    const ceiling = 2 + CHARACTER_HEIGHT + 0.3;
    for (let i = 0; i < 120; i++) {
      foot.advance(1 / 120, 2, ceiling);
      expect(foot.y + CHARACTER_HEIGHT).toBeLessThanOrEqual(ceiling);
    }
    expect(foot.grounded).toBe(true);
    expect(() => foot.advance(NaN, 2)).toThrow(/finite/);
  });

  it('keeps ordinary risers grounded and lands on the higher or lower surface after jumping', () => {
    const foot = new FootMotion();
    foot.land(1.816);
    expect(foot.advance(1 / 60, 2.016)).toBeCloseTo(2.016);
    expect(foot.grounded).toBe(true);
    foot.jump();
    for (let i = 0; i < 30; i++) foot.advance(1 / 60, 2.016);
    for (let i = 0; i < 90; i++) foot.advance(1 / 60, 2.416);
    expect(foot.y).toBe(2.416);
    foot.jump();
    for (let i = 0; i < 120; i++) foot.advance(1 / 60, 1.416);
    expect(foot.y).toBe(1.416);
  });

  it('moves exactly 4.2 metres walking and 8 metres running in one second of unobstructed input', () => {
    const z = -75;
    const x = sandEdge(z) + 45;
    for (const speed of [WALK_SPEED, RUN_SPEED]) {
      let position = { x, z };
      for (let i = 0; i < 60; i++) position = resolveLandWalk(position.x, position.z, speed / 60, 0, []);
      expect(position.x - x).toBeCloseTo(speed, 6);
    }
    expect(WALK_SPEED).toBe(4.2);
    expect(RUN_SPEED).toBe(8);
  });

  it('keeps walls solid in the air and supplies real support and ceiling planes', () => {
    const z = -75, x = sandEdge(z) + 45;
    const ground = landHeight(x, z);
    const wall = { minX: x + 0.6, maxX: x + 1, minZ: z - 4, maxZ: z + 4, minY: ground, maxY: ground + 3 };
    const next = resolveLandWalk(x, z, 4, 0, [wall], ground + 1);
    expect(next.x).toBeLessThan(wall.minX - 0.25);
    const bench = { ...wall, minX: x - 1, maxX: x + 1, maxY: ground + 0.6 };
    const roof = { ...bench, minY: ground + 2.4, maxY: ground + 2.6 };
    expect(supportHeight(x, z, ground + 0.9, [bench])).toBeCloseTo(bench.maxY + FOOT_OFFSET);
    expect(ceilingHeight(x, z, ground, [roof])).toBe(roof.minY);
    expect(ceilingHeight(x, z, ground, [bench])).toBe(Infinity);
  });

  it('walks up and down a flight of step solids but still stops at a wall or a tall riser', () => {
    const z = -14, x = shoreX(z) - 2;
    const ground = groundAt(x, z);
    const treads = Array.from({ length: 8 }, (_, i) => ({
      minX: x + 0.6 + i * 0.3, maxX: x + 0.9 + i * 0.3 + (i === 7 ? 2 : 0), minZ: z - 1, maxZ: z + 1,
      minY: ground, maxY: ground + (i + 1) * 0.2, step: true,
    }));
    const foot = new FootMotion();
    foot.land(ground + FOOT_OFFSET);
    let position = { x, z };
    for (let i = 0; i < 150; i++) {
      position = resolveLandWalk(position.x, position.z, 1.6 / 60, 0, treads, foot.y);
      foot.advance(1 / 60, supportHeight(position.x, position.z, foot.y, treads));
    }
    expect(foot.grounded).toBe(true);
    expect(foot.y).toBeCloseTo(ground + 1.6 + FOOT_OFFSET, 5);
    for (let i = 0; i < 180; i++) {
      position = resolveLandWalk(position.x, position.z, -1.6 / 60, 0, treads, foot.y);
      foot.advance(1 / 60, supportHeight(position.x, position.z, foot.y, treads));
    }
    expect(foot.y).toBeCloseTo(ground + FOOT_OFFSET, 5);
    const riser = { ...treads[0], maxY: ground + 0.4 };
    expect(resolveLandWalk(x, z, 2, 0, [riser], ground + FOOT_OFFSET).x).toBeLessThan(riser.minX);
    const { step: _, ...wall } = treads[0];
    expect(resolveLandWalk(x, z, 2, 0, [wall], ground + FOOT_OFFSET).x).toBeLessThan(wall.minX);
  });
});

describe('two land regions, never a walking bridge across deep water', () => {
  it('uses the actual sand bed on the opposite bank and preserves city-side heights', () => {
    for (let z = -10; z > -ROUTE_LENGTH; z -= 37) {
      const sandX = sandEdge(z) + 18;
      expect(landRegion(sandX, z)).toBe('sand');
      expect(landHeight(sandX, z)).toBe(sandHeight(sandX, z));
      expect(isDryLand(sandX, z)).toBe(true);
      const cityX = shoreX(z) - 0.7;
      expect(landRegion(cityX, z)).toBe('ghats');
      expect(landHeight(cityX, z)).toBe(groundAt(cityX, z));
      expect(isDryLand(90, z)).toBe(false);
    }
  });

  it('sweeps walking, running and airborne movement against both waterlines and finite inland bounds', () => {
    const z = -50, x = sandEdge(z) + 10;
    const west = resolveLandWalk(x, z, -240, 0, [], 4);
    expect(west.x).toBeGreaterThanOrEqual(sandEdge(z) + SAND_DRY_OFFSET + 0.28);
    expect(west.x).toBeLessThan(sandEdge(z) + SAND_DRY_OFFSET + 0.41);
    const east = resolveLandWalk(x, z, 240, 0, []);
    expect(east.x).toBeLessThanOrEqual(sandEdge(z) + SAND_INLAND_LIMIT - 0.28);
    const city = resolveLandWalk(shoreX(z) + 8, z, 240, 0, [], 4);
    expect(city.x).toBeLessThanOrEqual(shoreX(z) + RIVER_EDGE - 0.28);
    expect(() => resolveLandWalk(NaN, z, 0, 0, [])).toThrow(/finite/);
  });

  for (const kind of ['motor', 'rowing'] as const) {
    it(`beaches and permits a continuous walking exit and reboarding of the same ${kind} boat`, () => {
      const dock = boatDocks.find(dock => dock.ghat === 'assi' && dock.kind === kind)!;
      const body = createBoatBody(dock.id, kind, sandEdge(-30) - 10, -30, Math.PI / 2, dock);
      body.anchored = false;
      body.vx = 7;
      const physics = new RiverPhysics();
      physics.boats.push(body);
      physics.advance(30, body, body.id, { throttle: 1, steer: 0 });
      physics.advance(3, body, body.id, { throttle: 0, steer: 0 });
      expect(boatSpeed(body)).toBeLessThan(0.3);
      expect(body.grounding).toBeGreaterThan(0.5);
      const access = boatAccess(body);
      expect(access?.region).toBe('sand');
      expect(isDryLand(access!.landing.x, access!.landing.z)).toBe(true);
      expect(access!.landing.y).toBeCloseTo(sandHeight(access!.landing.x, access!.landing.z) + FOOT_OFFSET);
      const end = access!.landing.clone().add(new THREE.Vector3(0.85, 0, 0));
      end.y = landHeight(end.x, end.z) + FOOT_OFFSET;
      const shorePath = shoreWalkPath(access!.landing, end, []);
      expect(shorePath).not.toBeNull();
      const float = physics.waves.floatPose(body.x, body.z, body.yaw, body.specs.length, body.specs.beam);
      const matrix = new THREE.Matrix4().makeRotationY(body.yaw).setPosition(body.x, float.y, body.z);
      const exit = new BoatTransfer(false, kind, access!, shorePath!, matrix);
      let previous = exit.sample(0, matrix).position;
      for (let t = 0.01; t < exit.duration; t += 0.01) {
        const pose = exit.sample(t, matrix);
        expect(pose.position.distanceTo(previous)).toBeLessThan(0.033);
        previous = pose.position;
      }
      expect(exit.sample(exit.duration, matrix).position.distanceTo(end)).toBeLessThan(1e-8);
      body.anchored = true;
      expect(nearestBoat(end, [body])?.id).toBe(body.id);
      expect(nearestBoat(dock.landing, [body])).toBeNull();
      const enter = new BoatTransfer(true, kind, access!, shorePath!.slice().reverse(), matrix);
      expect(enter.sample(0, matrix).position.distanceTo(end)).toBeLessThan(1e-8);
      expect(enter.sample(enter.duration, matrix).seated).toBe(1);
    });
  }
});
