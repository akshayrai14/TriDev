import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ghats } from '../data/ghats';
import { BikeRide, spotKey } from './BikeRide';
import type { BikeHost, BikeStage } from './BikeRide';
import type { BikeInput } from './bikeMath';
import { ROLL_OFF, STEP_OFF } from './bikeRideMath';
import type { BikeSpot } from './bikeStands';
import { ghatCenter, insideSolid, PLAYER_RADIUS, shoreX } from './ghatMath';
import type { Solid } from './ghatMath';
import { FOOT_OFFSET, landHeight } from './landMath';
import { Traveler } from './Traveler';

const Z = ghatCenter(ghats[20]);
/** Deep in the lanes on the old city's one level, where nothing but the test's own solids stands. */
const X = shoreX(Z) - 60;
const G = landHeight(X, Z);
const DT = 1 / 60;
const IDLE: BikeInput = { pedal: 0, brake: 0, steer: 0, sprint: false };
const PEDAL: BikeInput = { pedal: 1, brake: 0, steer: 0, sprint: false };

interface Stand { x: number; y: number; z: number; yaw: number }

function setup(spots: BikeSpot[] = [{ x: X, y: G, z: Z, yaw: 0 }], solids: Solid[] = []) {
  const scene = new THREE.Scene();
  const traveler = new Traveler();
  scene.add(traveler.group);
  const log = { messages: [] as string[], sounds: [] as string[], stands: [] as Stand[], prewarmed: 0 };
  const host: BikeHost = {
    scene,
    traveler,
    spots: (z, range, out) => {
      out.length = 0;
      for (const spot of spots) if (Math.abs(spot.z - z) <= range) out.push(spot);
      return out;
    },
    solids: () => solids,
    prewarm: () => { log.prewarmed++; },
    stand: (x, y, z, yaw) => {
      log.stands.push({ x, y, z, yaw });
      traveler.group.position.set(x, y, z);
      traveler.group.rotation.set(0, yaw, 0);
    },
    message: key => { log.messages.push(key); },
    sound: kind => { log.sounds.push(kind); },
    time: () => 0,
  };
  const bike = new BikeRide(host);
  // On its left, beside the saddle.
  traveler.group.position.set(X + 0.9, G + FOOT_OFFSET, Z);
  bike.tick(DT);
  return { bike, traveler, scene, log, spots };
}

/** Plays frames for up to `seconds`, stopping early once `until` holds; returns the stages passed through, in order. */
function play(bike: BikeRide, seconds: number, input: BikeInput = IDLE, until?: () => boolean): BikeStage[] {
  const stages: BikeStage[] = [];
  for (let t = 0; t < seconds; t += DT) {
    bike.tick(DT);
    bike.update(DT, input);
    const stage = bike.debug.stage;
    if (stages[stages.length - 1] !== stage) stages.push(stage);
    if (until?.()) break;
  }
  return stages;
}

describe('the bicycles of the lanes', () => {
  it('makes its kit only near a bicycle, and lets it go once none is near', () => {
    const { bike, scene, traveler, log } = setup();
    expect(bike.debug.built).toBe(true);
    expect(log.prewarmed).toBe(2);
    const parked = scene.getObjectByName('Parked bicycles') as THREE.InstancedMesh;
    expect(parked.count).toBe(1);
    expect(parked.visible).toBe(true);
    expect(bike.blockers).toHaveLength(3);
    const version = bike.blockerVersion;
    play(bike, 2);
    expect(bike.blockerVersion).toBe(version);
    traveler.group.position.set(X, G + FOOT_OFFSET, Z + 500);
    play(bike, 5);
    expect(bike.debug.built).toBe(true);
    play(bike, 6);
    expect(bike.debug.built).toBe(false);
    expect(scene.getObjectByName('Parked bicycles')).toBeUndefined();
    expect(scene.getObjectByName('Bicycle')).toBeUndefined();
    expect(bike.blockers).toHaveLength(0);
  });

  it('offers the ride from its left side only, and says why from its right', () => {
    const { bike, traveler, log } = setup();
    expect(bike.offer(true)?.title).toBe('Ride the bicycle');
    expect(bike.offer(false)).toBeNull();
    traveler.group.position.set(X - 0.9, G + FOOT_OFFSET, Z);
    expect(bike.offer(true)?.title).toBe('Get on from its left side');
    expect(bike.interact(true)).toBe(true);
    expect(log.messages).toContain('bike-side');
    expect(bike.active).toBe(false);
    traveler.group.position.set(X + 3, G + FOOT_OFFSET, Z);
    expect(bike.offer(true)).toBeNull();
    expect(bike.interact(true)).toBe(false);
    // A floor above it, he is not beside it.
    traveler.group.position.set(X + 0.9, G + 3 + FOOT_OFFSET, Z);
    expect(bike.offer(true)).toBeNull();
  });

  it('gets on in order, rides where it is pedalled, and is left standing where he gets off', () => {
    const { bike, traveler, log, spots } = setup();
    expect(bike.ring()).toBe(false);
    expect(bike.interact(true)).toBe(true);
    expect(bike.mounting).toBe(true);
    expect(bike.debug.parked).toBe(0);
    expect(bike.debug.visible).toBe(true);
    expect(play(bike, 4, IDLE, () => bike.riding)).toEqual(['walk', 'grab', 'lift', 'swing', 'settle', 'ride']);
    expect(log.sounds).toContain('stand');
    expect(bike.debug.x).toBeCloseTo(X, 6);
    expect(bike.debug.z - Z).toBeCloseTo(ROLL_OFF, 6);
    expect(bike.status()?.title).toBe('Ready to ride');

    const startZ = bike.debug.z;
    play(bike, 3, PEDAL);
    expect(bike.speed).toBeGreaterThan(1.5);
    expect(bike.debug.z - startZ).toBeGreaterThan(2);
    expect(Math.abs(bike.debug.x - X)).toBeLessThan(0.5);
    expect(bike.debug.footDown).toBe(0);
    expect(bike.status()?.title).toBe('Riding');
    const p = traveler.group.position;
    expect(Math.hypot(p.x - bike.debug.drawn.x, p.z - bike.debug.drawn.z)).toBeLessThan(0.5);
    expect(bike.ring()).toBe(true);
    expect(log.sounds).toContain('ring');

    expect(bike.interact(true)).toBe(true);
    expect(bike.status()?.title).toBe('Stopping to get off');
    expect(play(bike, 8, IDLE, () => !bike.active)).toEqual(['ride', 'unswing', 'stand', 'release', 'none']);
    expect(log.stands).toHaveLength(1);
    expect(bike.debug.visible).toBe(false);
    expect(bike.debug.moved).toBe(1);
    expect(bike.debug.parked).toBe(1);
    const left = bike.debug.spots[0];
    expect(left.z).toBeGreaterThan(Z + 2);
    const stand = log.stands[0];
    const out = (stand.x - left.x) * Math.cos(left.yaw) - (stand.z - left.z) * Math.sin(left.yaw);
    expect(out).toBeGreaterThanOrEqual(STEP_OFF - 1e-9);
    expect(stand.y).toBeCloseTo(G + FOOT_OFFSET, 9);
    for (const part of bike.blockers) expect(insideSolid(stand.x, stand.z, part, PLAYER_RADIUS)).toBe(false);
    expect(bike.offer(true)?.title).toBe('Ride the bicycle');

    // Its ghat let go and built again hands out a new spot object; the bicycle is still only where he left it.
    spots[0] = { ...spots[0] };
    expect(spotKey(spots[0])).toBe(spotKey({ x: X, y: G, z: Z, yaw: 0 }));
    play(bike, 1.1);
    expect(bike.debug.parked).toBe(1);
    expect(bike.debug.spots[0].z).toBeCloseTo(left.z, 9);
  });

  it('puts a bicycle back on its spot when the ride is cut short before it moved', () => {
    const { bike, traveler } = setup();
    bike.interact(true);
    play(bike, 0.2);
    expect(bike.debug.stage).toBe('walk');
    bike.cancel();
    expect(bike.active).toBe(false);
    bike.tick(DT);
    expect(bike.debug.moved).toBe(0);
    expect(bike.debug.parked).toBe(1);
    expect(bike.debug.spots[0].z).toBe(Z);
    expect(bike.debug.visible).toBe(false);
    // Cut short once it has been ridden off, it stays where it got to.
    traveler.group.position.set(X + 0.9, G + FOOT_OFFSET, Z);
    bike.interact(true);
    play(bike, 4, IDLE, () => bike.riding);
    play(bike, 2, PEDAL);
    const z = bike.debug.z;
    bike.cancel();
    bike.tick(DT);
    expect(bike.debug.moved).toBe(1);
    expect(bike.debug.spots.some(spot => Math.abs(spot.z - z) < 1e-9)).toBe(true);
  });

  it('runs into a parked bicycle instead of through it', () => {
    const { bike, log } = setup([{ x: X, y: G, z: Z, yaw: 0 }, { x: X, y: G, z: Z + 8, yaw: 0 }]);
    expect(bike.debug.parked).toBe(2);
    bike.interact(true);
    play(bike, 4, IDLE, () => bike.riding);
    expect(bike.blockers).toHaveLength(3);
    play(bike, 5, PEDAL);
    expect(bike.debug.z).toBeLessThan(Z + 8 - 0.6 - 0.88 - 0.6 + 1e-6);
    expect(bike.debug.stopped).toBe('wall');
    expect(log.sounds).toContain('thump');
  });

  it('exposes a moving footprint and transfers actual approach speed before stopping at a breakable', () => {
    const solids: Solid[] = [];
    const { bike } = setup(undefined, solids);
    let hit = 0;
    solids.push({ minX: X - 0.4, maxX: X + 0.4, minY: G, maxY: G + 0.54, minZ: Z + 14, maxZ: Z + 14.6,
      impact: (_x, _z, speed) => { hit = speed; if (speed > 5) solids.pop(); } });
    bike.interact(true);
    play(bike, 4, IDLE, () => bike.riding);
    expect(hit).toBe(0);
    const pedal = { ...PEDAL, sprint: true };
    play(bike, 8, pedal, () => hit > 0);
    expect(hit).toBeGreaterThan(5);
    expect(bike.debug.z).toBeLessThan(Z + 14);
    expect(bike.footprints.some(box => insideSolid(X, Z + 13, box))).toBe(true);
    expect(bike.footprints.some(box => insideSolid(X, Z, box))).toBe(false);
    play(bike, 3, pedal);
    expect(bike.debug.z).toBeGreaterThan(Z + 15);
  });

  it('will not be got off where there is no room on its left', () => {
    const wall: Solid = { minX: X + 0.5, maxX: X + 3, minZ: Z + 3, maxZ: Z + 40, minY: G, maxY: G + 3 };
    const { bike, log } = setup(undefined, [wall]);
    bike.interact(true);
    play(bike, 4, IDLE, () => bike.riding);
    play(bike, 3, PEDAL);
    expect(bike.debug.z).toBeGreaterThan(Z + 4);
    bike.interact(true);
    play(bike, 8, IDLE, () => !bike.debug.leaving);
    expect(bike.riding).toBe(true);
    expect(log.messages).toContain('bike-room');
    expect(log.stands).toHaveLength(0);
  });

  it('holds still on the handbrake, and only the plain brake backs it up', () => {
    const { bike } = setup();
    bike.interact(true);
    play(bike, 4, IDLE, () => bike.riding);
    play(bike, 2, PEDAL);
    const handbrake: BikeInput = { pedal: 0, brake: 1, steer: 0, sprint: false, handbrake: true };
    play(bike, 3, handbrake);
    const z = bike.debug.z;
    play(bike, 2, handbrake);
    expect(bike.debug.speed).toBeCloseTo(0, 9);
    expect(bike.debug.z).toBeCloseTo(z, 9);
    play(bike, 2, { ...handbrake, handbrake: false });
    expect(bike.debug.speed).toBeLessThan(-0.5);
    expect(bike.debug.z).toBeLessThan(z - 0.5);
  });
});
