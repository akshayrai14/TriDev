import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Solid } from './ghatMath';
import { Landmarks, RAJ_BRIDGE } from './Landmarks';
import { FOOT_OFFSET } from './landMath';
import { limbHeading, limbLength, limbPoint, PEEPAL_CLIMB, PEEPAL_COLLIDERS } from './peepalMath';
import type { PeepalTree } from './PeepalTree';
import { FATAL_DROP, Perch, PerchFall, SAFE_DEPTH } from './Perch';
import type { FallEnd, PerchHost, PerchInput } from './Perch';
import { riverBed } from './swimMath';
import type { Traveler } from './Traveler';
import { WATER_LEVEL } from './waterMath';

const landmarks = new Landmarks(null as never);
const origin = landmarks.peepalOrigin;
const bridge = landmarks.bridge;
const raj = bridge.trackZ - RAJ_BRIDGE.track;

const solids: Solid[] = [
  ...PEEPAL_COLLIDERS.map(({ minX, maxX, minY, maxY, minZ, maxZ, step }) => ({
    minX: minX + origin.x, maxX: maxX + origin.x,
    minY: minY + origin.y, maxY: maxY + origin.y,
    minZ: minZ + origin.z, maxZ: maxZ + origin.z,
    ...step ? { step } : {},
  })),
  { minX: 0.85, maxX: 5.15, minY: -1.3, maxY: RAJ_BRIDGE.deckBottom - 0.05, minZ: raj - 15.5, maxZ: raj - 6.5 },
];
const solidsAt = (x: number, z: number) => solids.filter((s) => x >= s.minX - 1 && x <= s.maxX + 1 && z >= s.minZ - 1 && z <= s.maxZ + 1);

const land = (fall: PerchFall): FallEnd => {
  let end: FallEnd = 'air';
  for (let i = 0; i < 600 && end === 'air'; i++) end = fall.step(1 / 60, solidsAt);
  return end;
};

const limbFeet = (s: number) => {
  const at = limbPoint(s, { x: 0, y: 0, z: 0 });
  return { x: origin.x + at.x, feet: origin.y + at.y, z: origin.z + at.z };
};

function stage() {
  const group = new THREE.Group();
  let phase = 0;
  const traveler = {
    group,
    get stepPhase() { return phase; },
    setAction: () => {},
    clearAction: () => {},
    setAirborne: () => {},
    update: (dt: number, moving: number) => { phase += dt * moving * 9; },
  };
  const log = {
    messages: [] as string[],
    stings: [] as string[],
    splashes: [] as PerchFall[],
    touchdowns: [] as { drop: number; wet: boolean }[],
    stands: [] as { x: number; feet: number; z: number; yaw: number }[],
  };
  const host: PerchHost = {
    traveler: traveler as unknown as Traveler,
    landmarks,
    solids: solidsAt,
    boatAt: () => false,
    splashInto: (fall) => { log.splashes.push(fall); },
    touchDown: (fall, wet) => { log.touchdowns.push({ drop: fall.peak - fall.floor, wet }); },
    stand: (x, feet, z, yaw) => { log.stands.push({ x, feet, z, yaw }); },
    message: (key) => { log.messages.push(key); },
    sound: () => {},
    sting: (id) => { log.stings.push(id); },
    time: () => 0,
  };
  const perch = new Perch(host);
  const still: PerchInput = { x: 0, z: 0, running: false };
  const run = (seconds: number, until: () => boolean, input: () => PerchInput = () => still) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      if (until()) return true;
      perch.update(1 / 60, input());
    }
    return until();
  };
  return { perch, log, group, run };
}

describe('PerchFall', () => {
  it('jumps from the peepal limb tip into deep water', () => {
    const s = limbLength() - 0.3;
    const { x, feet, z } = limbFeet(s);
    const yaw = limbHeading(s);
    const fall = new PerchFall();
    fall.launch(x, feet, z, yaw, Math.sin(yaw) * 3.2, 3.2, Math.cos(yaw) * 3.2, 'jump');
    expect(land(fall)).toBe('water');
    expect(WATER_LEVEL - riverBed(fall.x, fall.z)).toBeGreaterThanOrEqual(SAFE_DEPTH);
    expect(fall.feet).toBeGreaterThan(WATER_LEVEL);
  });

  it('kills a jump from the fork onto the ghat steps', () => {
    const { x, feet, z } = limbFeet(0);
    const yaw = limbHeading(0);
    const fall = new PerchFall();
    fall.launch(x, feet, z, yaw, Math.sin(yaw) * 3.2, 3.2, Math.cos(yaw) * 3.2, 'jump');
    expect(land(fall)).toBe('ground');
    expect(fall.peak - fall.floor).toBeGreaterThanOrEqual(FATAL_DROP);
  });

  it('turns a high dive head first by the time it reaches the river', () => {
    const fall = new PerchFall();
    fall.launch(60, bridge.railTop, bridge.railZ, 0, 0, 2.9, 2.8, 'dive');
    expect(land(fall)).toBe('water');
    expect(fall.pitch).toBeGreaterThan(2.2);
    expect(fall.lead).toBeLessThan(fall.feet);
  });

  it('spins a dive once round its long axis, square again before the water, and leaves a jump untwisted', () => {
    const tip = limbFeet(limbLength() - 0.3);
    const yaw = limbHeading(limbLength() - 0.3);
    const tree = new PerchFall();
    tree.launch(tip.x, tip.feet, tip.z, yaw, Math.sin(yaw) * 3.6, 3.0, Math.cos(yaw) * 3.6, 'dive');
    const span = new PerchFall();
    span.launch(60, bridge.railTop, bridge.railZ, 0, 0, 2.9, 2.8, 'dive');
    for (const fall of [tree, span]) {
      let spinning = false;
      let end: FallEnd = 'air';
      for (let i = 0; i < 600 && end === 'air'; i++) {
        end = fall.step(1 / 60, solidsAt);
        if (fall.twist > 0.1 && fall.twist < Math.PI * 2 - 0.1) spinning = true;
      }
      expect(end).toBe('water');
      expect(spinning).toBe(true);
      expect(fall.twist).toBeCloseTo(Math.PI * 2, 6);
    }
    const hop = new PerchFall();
    hop.launch(60, bridge.railTop, bridge.railZ, 0, 0, 2.6, 2.4, 'jump');
    expect(land(hop)).toBe('water');
    expect(hop.twist).toBe(0);
  });

  it('is safe off the bridge over mid-river and fatal over the ghat steps', () => {
    const river = new PerchFall();
    river.launch(60, bridge.railTop, bridge.railZ, 0, 0, 2.6, 2.4, 'jump');
    expect(land(river)).toBe('water');
    const steps = new PerchFall();
    steps.launch(bridge.ladderX, bridge.railTop, bridge.railZ, 0, 0, 2.6, 2.4, 'jump');
    expect(['ground', 'shallows']).toContain(land(steps));
    expect(steps.peak - steps.floor).toBeGreaterThanOrEqual(FATAL_DROP);
  });

  it('rejects a start or a step that is not finite', () => {
    const fall = new PerchFall();
    expect(() => fall.launch(Number.NaN, 1, 0, 0, 0, 0, 0, 'jump')).toThrow();
    expect(() => fall.step(-1, solidsAt)).toThrow();
  });
});

describe('Perch', () => {
  it('offers the peepal only while it stands, and the ladder at its foot', () => {
    const { perch } = stage();
    expect(perch.near(origin.x - 2.2, origin.y, origin.z)).toBeNull();
    landmarks.peepal = { shake: () => {} } as unknown as PeepalTree;
    try {
      expect(perch.near(origin.x - 2.2, origin.y, origin.z)).toBe('peepal');
      expect(perch.near(origin.x - 2.2, origin.y + 3, origin.z)).toBeNull();
    } finally {
      landmarks.peepal = null;
    }
    expect(perch.near(bridge.ladderX, bridge.ladderFootY, bridge.ladderZ + 0.8)).toBe('bridge');
    expect(perch.near(bridge.ladderX + 4, bridge.ladderFootY, bridge.ladderZ)).toBeNull();
  });

  it('climbs the peepal, refuses the leap over stone, and leaps from far out on the limb', () => {
    const { perch, log, group, run } = stage();
    group.position.set(origin.x - 2.4, origin.y + FOOT_OFFSET, origin.z + 0.5);
    expect(perch.climb('peepal')).toBe(true);
    expect(run(20, () => perch.stage === 'perched')).toBe(true);
    expect(group.position.y).toBeGreaterThan(origin.y + 4);

    perch.leap();
    expect(log.messages).toContain('perch-shallow');
    expect(perch.stage).toBe('perched');

    const out = () => {
      const heading = limbHeading(perch.debug.along);
      return { x: Math.sin(heading), z: Math.cos(heading), running: false };
    };
    expect(run(15, () => perch.debug.along >= limbLength() - 0.31, out)).toBe(true);
    perch.interact();
    expect(log.messages).toContain('perch-down');

    perch.leap();
    expect(perch.cutscene).toBe(true);
    const cut = perch.cut;
    let slowest = 1;
    expect(run(10, () => {
      slowest = Math.min(slowest, perch.timeScale);
      return !perch.active;
    })).toBe(true);
    expect(log.splashes).toHaveLength(1);
    expect(log.stings).toContain('splashdown');
    expect(perch.cut).toBe(cut + 1);
    expect(slowest).toBeGreaterThanOrEqual(0.2);
    expect(slowest).toBeLessThan(0.5);
    expect(perch.leaping).toBe(true);
    perch.tick(4);
    expect(perch.leaping).toBe(false);
    expect(perch.timeScale).toBe(1);
  });

  it('climbs back down the peepal onto the platform', () => {
    const { perch, log, run } = stage();
    perch.climb('peepal');
    expect(run(20, () => perch.stage === 'perched')).toBe(true);
    perch.interact();
    expect(perch.stage).toBe('down');
    expect(run(15, () => !perch.active)).toBe(true);
    expect(log.stands).toHaveLength(1);
    const [stand] = log.stands;
    expect(stand.x).toBeLessThan(origin.x + PEEPAL_CLIMB.start.x);
    expect(stand.feet).toBeCloseTo(origin.y + PEEPAL_CLIMB.start.y + FOOT_OFFSET, 3);
  });

  it('dies jumping off the bridge above the steps and dives safely over mid-river', () => {
    const { perch, log, group, run } = stage();
    group.position.set(bridge.ladderX, bridge.ladderFootY + FOOT_OFFSET, bridge.ladderZ + 0.8);
    expect(perch.climb('bridge')).toBe(true);
    expect(run(20, () => perch.stage === 'perched')).toBe(true);
    expect(group.position.y).toBeCloseTo(bridge.footwayY + FOOT_OFFSET, 3);
    perch.leap();
    expect(log.messages).toContain('perch-shallow');
    perch.space();
    expect(run(8, () => !perch.active)).toBe(true);
    expect(log.touchdowns).toHaveLength(1);
    expect(log.touchdowns[0].drop).toBeGreaterThanOrEqual(FATAL_DROP);

    group.position.set(bridge.ladderX, bridge.ladderFootY + FOOT_OFFSET, bridge.ladderZ + 0.8);
    perch.climb('bridge');
    expect(run(20, () => perch.stage === 'perched')).toBe(true);
    expect(run(20, () => perch.debug.along >= 60, () => ({ x: 1, z: 0, running: true }))).toBe(true);
    perch.leap();
    expect(perch.cutscene).toBe(true);
    expect(run(12, () => !perch.active)).toBe(true);
    expect(log.splashes).toHaveLength(1);
    expect(WATER_LEVEL - riverBed(log.splashes[0].x, log.splashes[0].z)).toBeGreaterThanOrEqual(SAFE_DEPTH);
  });

  it('climbs down the ladder from the footway', () => {
    const { perch, log, group, run } = stage();
    group.position.set(bridge.ladderX, bridge.ladderFootY + FOOT_OFFSET, bridge.ladderZ + 0.8);
    perch.climb('bridge');
    expect(run(20, () => perch.stage === 'perched')).toBe(true);
    perch.interact();
    expect(run(20, () => !perch.active)).toBe(true);
    expect(log.stands).toHaveLength(1);
    expect(log.stands[0].feet).toBeCloseTo(bridge.ladderFootY + FOOT_OFFSET, 3);
  });
});
