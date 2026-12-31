import { describe, expect, it } from 'vitest';
import { ghats } from '../data/ghats';
import { BIKE, BIKE_BODY, createRiderPose, gripPoint, groundFoot, pedalSpindle, riderJoints, riderPose } from './bikeMath';
import type { Point3, RiderPose } from './bikeMath';
import {
  GRAB_LEAN, MOUNT_STAND, PUSH_CRANK, RIDE, ROLL_OFF, RideTrack, SEAT_ROLL, WheelDrop, afterRise, blocksRide, bodyClear,
  canRise, catmullRom, mountable, parkedBoxes, rollPoint, standClear, standFoot, standingPose, swingPose, walkUpTime, wheelGround,
} from './bikeRideMath';
import type { RideWorld, SwingRoll } from './bikeRideMath';
import { ghatCenter, shoreX } from './ghatMath';
import type { Solid } from './ghatMath';
import { landHeight } from './landMath';

const Z = ghatCenter(ghats[20]);
/** Deep in the lanes on the old city's one level, where nothing but the test's own solids stands. */
const X = shoreX(Z) - 60;
const G = landHeight(X, Z);
const WEST = -Math.PI / 2;
const point = (): Point3 => ({ x: 0, y: 0, z: 0 });
const distance = (a: Point3, b: Point3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const box = (minX: number, maxX: number, minZ: number, maxZ: number, minY: number, maxY: number, step = false): Solid =>
  ({ minX, maxX, minZ, maxZ, minY, maxY, step });
const world = (solids: Solid[] = [], others: Solid[] = []): RideWorld => ({ solids: () => solids, others: () => others });

/** Rides at a steady pedalling push, unsteered, as far as the way allows, and reports how it ended. */
function ride(track: RideTrack, frames: number, place: RideWorld, start = 4.1, cruise = 4.1) {
  let pace = start;
  let stopped: string | null = null;
  const bumps: number[] = [];
  for (let i = 0; i < frames; i++) {
    pace = Math.min(cruise, pace + 1.5 / 60);
    pace = track.move(pace / 60, track.yaw, pace, place);
    if (track.bump > RIDE.freeRise) bumps.push(track.bump);
    stopped = track.stopped ?? stopped;
    if (track.stopped) pace = 0;
  }
  return { pace, stopped, bumps };
}

describe('the ground under a tyre', () => {
  it('is the land, or the top of a step or a mat it can roll onto', () => {
    expect(landHeight(X - 12, Z)).toBe(G);
    expect(landHeight(X + 12, Z)).toBe(G);
    const kerb = box(X - 1, X, Z - 2, Z + 2, G, G + 0.18, true);
    const wall = box(X - 1, X, Z - 2, Z + 2, G, G + 0.18);
    const tall = box(X - 1, X, Z - 2, Z + 2, G, G + 0.3, true);
    const mat = box(X - 1, X, Z - 2, Z + 2, G, G + 0.02);
    expect(wheelGround(X - 0.5, Z, G, [])).toBe(G);
    expect(wheelGround(X - 0.5, Z, G, [kerb])).toBeCloseTo(G + 0.18, 9);
    expect(wheelGround(X - 0.5, Z, G, [wall])).toBe(G);
    expect(wheelGround(X - 0.5, Z, G, [tall])).toBe(G);
    expect(wheelGround(X - 0.5, Z, G, [mat])).toBeCloseTo(G + 0.02, 9);
    // A tyre just short of a kerb's edge is already rolling up onto it; one clear of it is not.
    expect(wheelGround(X + 0.04, Z, G, [kerb])).toBeCloseTo(G + 0.18, 9);
    expect(wheelGround(X + 0.08, Z, G, [kerb])).toBe(G);
    // From on top of one step the next is in reach.
    expect(wheelGround(X - 0.5, Z, G + 0.18, [kerb, box(X - 1, X, Z - 2, Z + 2, G, G + 0.36, true)])).toBeCloseTo(G + 0.36, 9);
  });

  it('is bumped up a kerb only at a pace, which the bump costs', () => {
    expect(canRise(0, 0.05)).toBe(true);
    expect(afterRise(2, 0.05)).toBe(2);
    expect(canRise(2, 0.18)).toBe(false);
    expect(canRise(2.5, 0.18)).toBe(true);
    expect(canRise(-2.5, 0.18)).toBe(true);
    expect(canRise(9, 0.25)).toBe(false);
    expect(afterRise(4.1, 0.18)).toBeCloseTo(Math.sqrt(4.1 * 4.1 - 4 * 9.81 * 0.18), 9);
    expect(afterRise(-2.6, 0.1)).toBeLessThan(0);
    // Never turned round by a bump.
    expect(afterRise(1, 0.2, 2)).toBe(0);
    expect(walkUpTime(0)).toBe(0.25);
    expect(walkUpTime(5)).toBe(0.8);
  });
});

describe('what a bicycle runs into', () => {
  it('is a wall or a tall step, not road, a hoppable step or anything overhead', () => {
    expect(blocksRide(box(0, 1, 0, 1, G, G + 2), G)).toBe(true);
    expect(blocksRide(box(0, 1, 0, 1, G + 2, G + 3), G)).toBe(false);
    expect(blocksRide(box(0, 1, 0, 1, G, G + 0.18, true), G)).toBe(false);
    expect(blocksRide(box(0, 1, 0, 1, G, G + 0.3, true), G)).toBe(true);
    expect(blocksRide(box(0, 1, 0, 1, G, G + 0.03), G)).toBe(false);
  });

  it('checks the frame, the bars and the rider, and the parked bicycles', () => {
    const ahead = box(X - 1.2, X - 1.0, Z - 2, Z + 2, G, G + 3);
    expect(bodyClear(X, Z, WEST, G, G, BIKE_BODY.riddenHeight, [ahead])).toBe(false);
    expect(bodyClear(X, Z, WEST, G, G, BIKE_BODY.riddenHeight, [box(X - 1.6, X - 1.4, Z + 1, Z + 3, G, G + 3)])).toBe(true);
    const boxes: [Solid, Solid, Solid] = [box(0, 0, 0, 0, 0, 0), box(0, 0, 0, 0, 0, 0), box(0, 0, 0, 0, 0, 0)];
    parkedBoxes(X - 1.2, G, Z, 0, boxes);
    expect(boxes[1].maxY).toBeCloseTo(G + BIKE_BODY.parkedHeight, 9);
    expect((boxes[0].minZ + boxes[0].maxZ) / 2).toBeCloseTo(Z + BIKE_BODY.along[0], 9);
    expect(bodyClear(X, Z, WEST, G, G, BIKE_BODY.riddenHeight, [], boxes)).toBe(false);
    expect(standClear(X, Z, [], [])).toBe(true);
    expect(standClear(X, Z, [ahead], boxes)).toBe(true);
    expect(standClear(X - 1.2, Z, [], boxes)).toBe(false);
    expect(standClear(X, Z, [], [], G + 0.5)).toBe(false);
  });

  it('sees each part of the frame over its own ground, so the next step of a flight is a step and not a wall', () => {
    const first = box(X - 30, X - 1, Z - 2, Z + 2, G, G + 0.18, true);
    const second = box(X - 30, X - 1.8, Z - 2, Z + 2, G, G + 0.36, true);
    // Front tyre half way along the first step's tread, rear still below: the second step, just ahead, is the front's to climb.
    expect(bodyClear(X - 0.8, Z, WEST, G, G + 0.18, BIKE_BODY.riddenHeight, [first, second])).toBe(true);
    expect(bodyClear(X - 0.8, Z, WEST, G, G, BIKE_BODY.riddenHeight, [first, second])).toBe(false);
  });
});

describe('riding the lanes', () => {
  it('rolls where it is steered on open ground', () => {
    const track = new RideTrack();
    track.reset(X, G, Z, WEST, world());
    expect(track.ground).toBe(G);
    expect(track.level).toBe(true);
    const pace = track.move(1, WEST, 4, world());
    expect(pace).toBe(4);
    expect(track.stopped).toBeNull();
    expect(track.x).toBeCloseTo(X - 1, 9);
    expect(track.z).toBeCloseTo(Z, 9);
    track.move(0, WEST + 0.2, 0, world());
    expect(track.yaw).toBeCloseTo(WEST + 0.2, 9);
  });

  it('bumps up a single kerb at a cruise, both wheels, for a price', () => {
    const track = new RideTrack();
    track.reset(X, G, Z, WEST, world());
    const kerb = box(X - 20, X - 2, Z - 3, Z + 3, G, G + 0.18, true);
    const result = ride(track, 90, world([kerb]), 4.1, 4.1);
    expect(result.stopped).toBeNull();
    expect(track.rear).toBeCloseTo(G + 0.18, 9);
    expect(track.front).toBeCloseTo(G + 0.18, 9);
    expect(result.bumps.length).toBe(2);
    expect(track.x).toBeLessThan(X - 3);
  });

  it('cannot be ridden slowly up a kerb, nor up a flight of steps', () => {
    const slow = new RideTrack();
    slow.reset(X, G, Z, WEST, world());
    const kerb = box(X - 20, X - 2, Z - 3, Z + 3, G, G + 0.18, true);
    const crawl = ride(slow, 120, world([kerb]), 1.5, 1.5);
    expect(crawl.stopped).toBe('steps');
    expect(slow.front).toBe(G);
    expect(slow.level).toBe(true);

    const flight: Solid[] = [];
    for (let i = 0; i < 5; i++) flight.push(box(X - 30, X - 2 - 0.8 * i, Z - 3, Z + 3, G, G + 0.18 * (i + 1), true));
    const track = new RideTrack();
    track.reset(X, G, Z, WEST, world());
    const climb = ride(track, 240, world(flight), 4.1, 4.1);
    expect(climb.stopped).toBe('steps');
    expect(track.front).toBeLessThan(G + 0.18 * 3 + 1e-9);
    // Backing off the flight is always possible.
    for (let i = 0; i < 90; i++) track.move(-0.9 / 60, WEST, -0.9, world(flight));
    expect(track.stopped).toBeNull();
    expect(track.x).toBeGreaterThan(X - 2 - 1);
  });

  it('stops dead at a wall met head on, and slides along one met at a slant', () => {
    const head = new RideTrack();
    head.reset(X, G, Z, WEST, world());
    const wall = box(X - 6, X - 5, Z - 5, Z + 5, G, G + 3);
    const hit = ride(head, 120, world([wall]));
    expect(hit.stopped).toBe('wall');
    expect(head.x).toBeGreaterThan(X - 5 + BIKE_BODY.along[2] + BIKE_BODY.radius - 0.001);
    expect(head.x).toBeLessThan(X - 5 + BIKE_BODY.along[2] + BIKE_BODY.radius + RIDE.subStep);

    const slant = new RideTrack();
    const side = box(X - 30, X + 5, Z + 1.6, Z + 3, G, G + 3);
    slant.reset(X, G, Z, WEST + 0.5, world([side]));
    const glance = ride(slant, 90, world([side]));
    expect(glance.stopped).toBeNull();
    expect(slant.x).toBeLessThan(X - 3);
    expect(slant.yaw).toBeLessThan(WEST + 0.5);
    expect(slant.z + Math.cos(slant.yaw) * BIKE_BODY.along[2]).toBeLessThan(Z + 1.6 - BIKE_BODY.radius + 1e-9);
  });

  it('reports the crosswise force of a glancing contact without firing actions during a path query', () => {
    const track = new RideTrack();
    const side = box(X - 8, X + 5, Z + 1.6, Z + 3, G, G + 2);
    side.impact = () => { throw new Error('A path query triggered a reaction'); };
    const yaw = WEST + 0.5;
    track.reset(X, G, Z, yaw, world([side]));
    track.move(2.2, yaw, 6, world([side]));
    expect(track.hit).toBe(side);
    expect(track.stopped).toBeNull();
    expect(track.impactSpeed).toBeCloseTo(6 * Math.sin(0.5));
    track.move(0, track.yaw, 0, world([side]));
    expect(track.hit).toBeNull();
  });

  it('rolls down the river steps and stops at the water', () => {
    const profile = ghats[20].appearance;
    const x = shoreX(Z) + (profile.walkFrom + profile.walkTo) / 2;
    const track = new RideTrack();
    track.reset(x, landHeight(x, Z), Z, Math.PI / 2, world());
    const down = ride(track, 600, world(), 3, 3);
    expect(down.stopped).toBe('edge');
    expect(track.front).toBeLessThan(landHeight(x, Z));
    expect(track.x + BIKE.frontZ - shoreX(Z)).toBeLessThan(13.8 - RIDE.tyre + 1e-9);
    expect(track.x + BIKE.frontZ + RIDE.subStep - shoreX(Z)).toBeGreaterThan(13.8 - RIDE.tyre);
  });

  it('will not ride off a drop deeper than a couple of steps', () => {
    const ledge = box(X - 5, X + 5, Z - 3, Z + 3, G, G + 0.6);
    const track = new RideTrack();
    track.reset(X, G + 0.6, Z, WEST, world([ledge]));
    expect(track.rear).toBeCloseTo(G + 0.6, 9);
    const off = ride(track, 180, world([ledge]));
    expect(off.stopped).toBe('edge');
    expect(track.front).toBeCloseTo(G + 0.6, 9);
  });
});

describe('a wheel seen dropping and climbing', () => {
  it('climbs a riser quickly and falls off one under gravity, landing hard enough to hear', () => {
    const wheel = new WheelDrop();
    wheel.reset(G);
    expect(wheel.follow(G + 0.18, 4, 1 / 60)).toBe(0);
    expect(wheel.y).toBeGreaterThan(G + 0.04);
    for (let i = 0; i < 6; i++) wheel.follow(G + 0.18, 4, 1 / 60);
    expect(wheel.y).toBeCloseTo(G + 0.18, 9);
    let impact = 0;
    let frames = 0;
    while (impact === 0 && frames < 60) {
      impact = wheel.follow(G, 4, 1 / 120);
      frames++;
    }
    expect(frames / 120).toBeCloseTo(Math.sqrt(2 * 0.18 / 9.81), 1);
    expect(impact).toBeGreaterThan(1.3);
    expect(wheel.y).toBe(G);
    // Falling onto ground that rose under it is a landing too.
    wheel.reset(G + 0.4);
    for (let i = 0; i < 10; i++) wheel.follow(G, 4, 1 / 60);
    expect(wheel.follow(G + 0.4, 4, 1 / 60)).toBeGreaterThan(0.5);
    expect(wheel.y).toBe(G + 0.4);
  });
});

describe('getting on', () => {
  it('interpolates a spline through its points', () => {
    const points = [{ x: 0, y: 0, z: 0 }, { x: 1, y: 2, z: 0 }, { x: 2, y: 0, z: 1 }];
    const out = point();
    expect(catmullRom(points, 0, out)).toEqual({ x: 0, y: 0, z: 0 });
    expect(catmullRom(points, 0.5, out)).toEqual({ x: 1, y: 2, z: 0 });
    expect(catmullRom(points, 1, out)).toEqual({ x: 2, y: 0, z: 1 });
    expect(catmullRom(points, 0.25, out).y).toBeGreaterThan(1);
    expect(() => catmullRom(points.slice(0, 1), 0.5, out)).toThrow();
  });

  it('is offered standing by the saddle on the left, whichever way the bicycle faces', () => {
    for (const yaw of [0, 1.1, -2.5]) {
      const left = (x: number, along: number) => [
        X + x * Math.cos(yaw) + along * Math.sin(yaw), Z - x * Math.sin(yaw) + along * Math.cos(yaw),
      ] as const;
      expect(mountable(...left(MOUNT_STAND.x, MOUNT_STAND.z), X, Z, yaw)).toBe(true);
      expect(mountable(...left(0.9, 0.6), X, Z, yaw)).toBe(true);
      expect(mountable(...left(-0.5, 0), X, Z, yaw)).toBe(false);
      expect(mountable(...left(0.3, 1.6), X, Z, yaw)).toBe(false);
      expect(mountable(...left(1.8, 0), X, Z, yaw)).toBe(false);
    }
  });

  const grips = (steer: number, roll: number) => [0, 1].map(i => rollPoint(gripPoint(steer, i), roll, point()));

  it('holds both grips standing beside the bicycle, the bars turned or straight', () => {
    for (const steer of [0.22, 0, -0.1]) {
      for (const lean of [0, 0.06]) {
        const pose = standingPose(steer, lean, 0, 1, 1, createRiderPose());
        const joints = riderJoints(pose);
        const [right, left] = grips(steer, -lean);
        expect(distance(joints.hands[0], right)).toBeLessThan(0.005);
        expect(distance(joints.hands[1], left)).toBeLessThan(0.005);
        expect(distance(joints.feet[0], standFoot(0, point()))).toBeLessThan(0.002);
        expect(distance(joints.feet[1], standFoot(1, point()))).toBeLessThan(0.002);
        expect(pose.lean).toBe(GRAB_LEAN);
      }
    }
    // Rolled off its stand, his feet are left behind until each steps up after it.
    const rolled = riderJoints(standingPose(0, 0.06, ROLL_OFF, 0, 1, createRiderPose()));
    expect(rolled.feet[0].z).toBeLessThan(standFoot(0, point()).z - ROLL_OFF + 0.01);
    expect(distance(rolled.feet[1], standFoot(1, point()))).toBeLessThan(0.002);
  });

  const joints = (pose: RiderPose) => riderJoints(pose);
  const sameJoints = (a: RiderPose, b: RiderPose) => {
    const ja = joints(a);
    const jb = joints(b);
    for (let i = 0; i < 2; i++) {
      expect(distance(ja.hands[i], jb.hands[i])).toBeLessThan(1e-6);
      expect(distance(ja.feet[i], jb.feet[i])).toBeLessThan(1e-6);
    }
    for (const key of ['rootX', 'rootY', 'rootZ', 'lean', 'twist', 'headX'] as const) expect(a[key]).toBeCloseTo(b[key], 6);
  };

  it('swings the right leg over the back from standing to sitting on the top tube with a foot down', () => {
    for (const steer of [0, 0.15]) {
      for (const footGround of [0, 0.1]) {
        const roll: SwingRoll = { bike: 0, rider: 0 };
        sameJoints(swingPose(0, PUSH_CRANK, steer, footGround, createRiderPose(), roll), standingPose(steer, 0.06, ROLL_OFF, 1, 1, createRiderPose()));
        expect(roll.bike).toBeCloseTo(0.06, 12);
        expect(roll.rider).toBe(0);
        const seated = riderPose({ crank: PUSH_CRANK, steer, effort: 0, footDown: 1, footSide: 1, roll: SEAT_ROLL, footGround });
        sameJoints(swingPose(1, PUSH_CRANK, steer, footGround, createRiderPose(), roll), seated);
        expect(roll.bike).toBeCloseTo(SEAT_ROLL, 12);
        expect(roll.rider).toBeCloseTo(SEAT_ROLL, 12);
      }
    }
  });

  it('keeps his hands on the grips, the planted foot down and the swinging foot over the carrier and saddle', () => {
    const roll: SwingRoll = { bike: 0, rider: 0 };
    const pose = createRiderPose();
    const foot = point();
    let highest = 0;
    for (let t = 0; t <= 1.0001; t += 0.02) {
      swingPose(t, PUSH_CRANK, 0, 0, pose, roll);
      const j = riderJoints(pose);
      const [right, left] = grips(0, roll.rider - roll.bike);
      expect(distance(j.hands[0], right)).toBeLessThan(0.005);
      expect(distance(j.hands[1], left)).toBeLessThan(0.005);
      // The planted foot, back in the upright frame, stays where it stood until he sits.
      const planted = rollPoint(j.feet[1], -roll.rider, foot);
      if (t <= 0.6) expect(distance(planted, standFoot(1, point()))).toBeLessThan(0.01);
      else expect(planted.y).toBeLessThan(0.05);
      // The swinging foot, in the bicycle's frame, clears the carrier and the saddle's back as it crosses them.
      const swung = rollPoint(j.feet[0], roll.bike - roll.rider, foot);
      // The carrier's rails are 7.5 cm either side of the middle and a foot half a sole's width across; its ball is a tread under the sole.
      if (Math.abs(swung.x) < 0.145 && swung.z < -0.3 && swung.z > -0.75) expect(swung.y).toBeGreaterThan(0.8);
      highest = Math.max(highest, swung.y);
    }
    expect(highest).toBeGreaterThan(1);
    // And at the end, sitting with the right foot on its pedal ready to push off.
    const spindle = pedalSpindle(PUSH_CRANK, 0);
    expect(distance(riderJoints(swingPose(1, PUSH_CRANK, 0, 0, pose, roll)).feet[0], spindle)).toBeLessThan(0.002);
    expect(distance(riderJoints(pose).feet[1], groundFoot(1, SEAT_ROLL, 0))).toBeLessThan(0.002);
  });
});
