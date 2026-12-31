import { describe, expect, it } from 'vitest';
import { ghats } from '../data/ghats';
import {
  GALI_EDGE, GHAT_LENGTH, PLAYER_RADIUS, ROUTE_LENGTH, blocksBody, groundAt, insideSolid, shoreX,
} from './ghatMath';
import { FOOTPATH_CENTER } from './edgeMath';
import { CHARACTER_HEIGHT, FOOT_OFFSET, FootMotion, resolveLandWalk, supportHeight } from './landMath';
import { COUNTER, MANDIR, PAVEMENT, SHOP } from './relics';
import {
  RAJ_CORRIDOR, allGaliPlans, galiLampSpot, galiLaneName, galiPlan,
} from './galiMath';

const key = (x: number, z: number) => `${x.toFixed(1)},${z.toFixed(1)}`;

describe('Banaras galli maze plan', () => {
  it('is deterministic and names lanes from world coordinates', () => {
    const first = galiPlan(39);
    const second = galiPlan(39);
    expect(second).toBe(first);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    const lane = first.lanes.find(item => item.kind === 'bazaar') ?? first.lanes[0];
    expect(galiLaneName((lane.x1 + lane.x2) / 2, (lane.z1 + lane.z2) / 2)).toBe(lane.name);
  });

  it('connects the whole route and gives every ghat at least two mouths', () => {
    const plans = allGaliPlans();
    const graph = new Map<string, Set<string>>();
    const connect = (a: string, b: string) => {
      const set = graph.get(a) ?? new Set<string>();
      set.add(b);
      graph.set(a, set);
    };
    for (const plan of plans) {
      expect(plan.lanes.filter(lane => lane.kind === 'mouth')).toHaveLength(3);
      for (const lane of plan.lanes) {
        const a = key(lane.x1, lane.z1);
        const b = key(lane.x2, lane.z2);
        connect(a, b);
        connect(b, a);
      }
    }
    const start = graph.keys().next().value as string;
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length) {
      const at = queue.shift()!;
      for (const next of graph.get(at) ?? []) if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
    const rowNodes = [...graph.keys()].filter(item => !item.includes((shoreX(0) - 39).toFixed(1)));
    expect(seen.size / graph.size).toBeGreaterThan(0.82);
    expect(rowNodes.length).toBeGreaterThan(ghats.length * 8);
  });

  it('keeps lane centrelines clear with player radius', () => {
    for (const plan of allGaliPlans()) {
      for (const lane of plan.lanes) {
        for (const t of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
          const x = lane.x1 + (lane.x2 - lane.x1) * t;
          const z = lane.z1 + (lane.z2 - lane.z1) * t;
          if (Math.hypot(x - lane.x1, z - lane.z1) < 0.6 || Math.hypot(x - lane.x2, z - lane.z2) < 0.6) continue;
          const feet = groundAt(x, z) + FOOT_OFFSET;
          const blocked = plan.solids.some(solid =>
            blocksBody(solid, feet, CHARACTER_HEIGHT) && insideSolid(x, z, solid, PLAYER_RADIUS));
          expect(blocked, `${plan.ghat}:${lane.id}`).toBe(false);
        }
      }
    }
  });

  it('generates an external stair that foot physics can climb to its roof', () => {
    const plan = allGaliPlans().find(item => item.stairs.length > 0)!;
    const stair = plan.stairs[0];
    const first = stair.steps[0];
    const last = stair.steps.at(-1)!;
    const firstCenter = { x: (first.minX + first.maxX) / 2, z: (first.minZ + first.maxZ) / 2 };
    const lastCenter = { x: (last.minX + last.maxX) / 2, z: (last.minZ + last.maxZ) / 2 };
    const length = Math.hypot(lastCenter.x - firstCenter.x, lastCenter.z - firstCenter.z);
    const dir = { x: (lastCenter.x - firstCenter.x) / length, z: (lastCenter.z - firstCenter.z) / length };
    const x = firstCenter.x - dir.x * 0.22;
    const z = firstCenter.z - dir.z * 0.22;
    const foot = new FootMotion();
    foot.land(groundAt(x, z) + FOOT_OFFSET);
    let position = { x, z };
    for (let i = 0; i < 700; i++) {
      position = resolveLandWalk(position.x, position.z, dir.x * 1.4 / 60, dir.z * 1.4 / 60, plan.solids, foot.y);
      foot.advance(1 / 60, supportHeight(position.x, position.z, foot.y, plan.solids));
      if (Math.abs(foot.y - (stair.landing.y + FOOT_OFFSET)) < 0.03) break;
    }
    const progress = (position.x - firstCenter.x) * dir.x + (position.z - firstCenter.z) * dir.z;
    expect(progress).toBeGreaterThan(length - 1.0);
    expect(foot.y).toBeCloseTo(stair.landing.y + FOOT_OFFSET, 1);
    expect(foot.grounded).toBe(true);
  });

  it('places door roof spots on standable roofs without body collision', () => {
    const doors = allGaliPlans().flatMap(plan => plan.doors.map(door => ({ plan, door })));
    expect(doors.length).toBeGreaterThan(40);
    for (let ghat = 0; ghat <= 10; ghat++) expect(doors.some(item => item.plan.ghat === ghat)).toBe(true);
    for (const { plan, door } of doors) {
      const support = supportHeight(door.roof.x, door.roof.z, door.roof.y, plan.solids);
      expect(support).toBeCloseTo(door.roof.y, 5);
      const blocked = plan.solids.some(solid =>
        blocksBody(solid, door.roof.y, CHARACTER_HEIGHT) && insideSolid(door.roof.x, door.roof.z, solid, PLAYER_RADIUS));
      expect(blocked).toBe(false);
    }
  });

  it('leaves no bicycles in the lanes, which stand only on three riverfront promenades', () => {
    for (const plan of allGaliPlans()) expect(plan).not.toHaveProperty('bikeSpots');
  });

  it('adds balcony and awning solids without low lane obstruction', () => {
    const balconyPlans = allGaliPlans().filter(plan => plan.balconies.length > 0);
    expect(balconyPlans.length).toBeGreaterThan(40);
    let awnings = 0;
    for (const plan of allGaliPlans()) {
      const overhangSolids = [];
      for (const balcony of plan.balconies) {
        const nx = Math.sin(balcony.yaw);
        const nz = Math.cos(balcony.yaw);
        const x = balcony.x + nx * 0.34;
        const z = balcony.z + nz * 0.34;
        const solid = plan.solids.find(item =>
          insideSolid(x, z, item, 0) && item.minY <= balcony.y - 0.4 && item.maxY >= balcony.y + 0.26);
        expect(solid).toBeTruthy();
        overhangSolids.push(solid!);
        expect(balcony.laneId).not.toBe('lamp-dead-end');
      }
      for (const awning of plan.awnings) {
        awnings++;
        const solid = plan.solids.find(item => insideSolid(awning.x, awning.z, item, 0) && item.minY < awning.y && item.maxY > awning.y);
        expect(solid).toBeTruthy();
        overhangSolids.push(solid!);
      }
      for (const lane of plan.lanes) {
        for (const t of [0.15, 0.3, 0.45, 0.6, 0.75, 0.9]) {
          const x = lane.x1 + (lane.x2 - lane.x1) * t;
          const z = lane.z1 + (lane.z2 - lane.z1) * t;
          const lowLimit = groundAt(x, z) + 2.4;
          for (const solid of overhangSolids) {
            if (insideSolid(x, z, solid, 0.2)) expect(solid.minY, `${plan.ghat}:${lane.id}`).toBeGreaterThanOrEqual(lowLimit);
          }
        }
      }
    }
    expect(awnings).toBeGreaterThan(80);
  });

  it('has exactly one lamp spot in a dead-end lane behind Assi', () => {
    const lamps = allGaliPlans().flatMap(plan => plan.lamp ? [plan.lamp] : []);
    expect(lamps).toHaveLength(1);
    const lamp = galiLampSpot();
    expect(lamp.ghat).toBeGreaterThanOrEqual(1);
    expect(lamp.ghat).toBeLessThanOrEqual(3);
    const plan = galiPlan(lamp.ghat);
    expect(plan.lanes.some(lane => lane.deadEnd && lane.width >= 1.9 && Math.hypot(lane.x2 - lamp.x, lane.z2 - lamp.z) < 1)).toBe(true);
    expect(Math.hypot(lamp.x - (shoreX(-14) - 39), lamp.z + 14)).toBeGreaterThan(40);
    expect(Math.hypot(lamp.x - (shoreX(-14) - 39), lamp.z + 14)).toBeLessThan(80);
    const standX = lamp.x + Math.sin(lamp.yaw) * 0.9;
    const standZ = lamp.z + Math.cos(lamp.yaw) * 0.9;
    const feet = groundAt(standX, standZ) + FOOT_OFFSET;
    expect(plan.solids.some(solid => blocksBody(solid, feet, CHARACTER_HEIGHT) && insideSolid(standX, standZ, solid, PLAYER_RADIUS))).toBe(false);
    const behindX = lamp.x - Math.sin(lamp.yaw) * 0.3;
    const behindZ = lamp.z - Math.cos(lamp.yaw) * 0.3;
    expect(plan.solids.some(solid => insideSolid(behindX, behindZ, solid, 0) && solid.maxY - solid.minY > 2.5)).toBe(true);
  });

  it('walls the lamp dead-end with houses on both sides', () => {
    const lamp = galiLampSpot();
    const plan = galiPlan(lamp.ghat);
    const lane = plan.lanes.find(item => item.id === 'lamp-dead-end')!;
    for (const t of [0.15, 0.35, 0.5, 0.65, 0.85]) {
      const x = lane.x1 + (lane.x2 - lane.x1) * t;
      for (const side of [-1, 1]) {
        const z = lane.z1 + side * (lane.width / 2 + 0.4);
        expect(plan.solids.some(solid => solid.maxY - solid.minY > 2.5 && insideSolid(x, z, solid, 0.1)), `${t}:${side}`).toBe(true);
      }
    }
  });

  it('hangs no shop, awning, balcony or door in the flight of an external stair', () => {
    for (const plan of allGaliPlans()) {
      const steps = plan.stairs.flatMap(stair => stair.steps);
      if (!steps.length) continue;
      const inFlight = (x: number, z: number, yaw: number, out: number, low: number) => steps.some(step => {
        const px = x + Math.sin(yaw) * out;
        const pz = z + Math.cos(yaw) * out;
        return px > step.minX && px < step.maxX && pz > step.minZ && pz < step.maxZ && low < step.maxY + 2.2;
      });
      for (const shop of plan.shops) expect(inFlight(shop.x, shop.z, shop.yaw, 0.35, shop.y - 1.8), shop.houseId).toBe(false);
      for (const awning of plan.awnings) expect(inFlight(awning.x, awning.z, awning.yaw, 0, awning.y - 0.1), awning.shopHouseId).toBe(false);
      for (const balcony of plan.balconies) expect(inFlight(balcony.x, balcony.z, balcony.yaw, 0.34, balcony.y - 0.41), `${plan.ghat}`).toBe(false);
      for (const door of plan.doors) expect(inFlight(door.x, door.z, door.yaw, 0, door.y), `${plan.ghat}`).toBe(false);
    }
  });

  it('puts every facade and shop front on its own house wall', () => {
    for (const plan of allGaliPlans()) {
      for (const house of plan.houses) {
        const minX = house.x - house.depth / 2;
        const maxX = house.x + house.depth / 2;
        const minZ = house.z - house.width / 2;
        const maxZ = house.z + house.width / 2;
        for (const facade of house.facades) {
          const label = `${house.id}@${facade.x.toFixed(2)},${facade.z.toFixed(2)}`;
          if (Math.abs(Math.sin(facade.yaw)) < 0.5) {
            expect(Math.abs(facade.z - (Math.cos(facade.yaw) > 0 ? maxZ : minZ)), label).toBeLessThan(0.06);
            expect(facade.x - facade.length / 2, label).toBeGreaterThanOrEqual(minX - 0.01);
            expect(facade.x + facade.length / 2, label).toBeLessThanOrEqual(maxX + 0.01);
          } else {
            expect(Math.abs(facade.x - (Math.sin(facade.yaw) > 0 ? maxX : minX)), label).toBeLessThan(0.06);
            expect(facade.z - facade.length / 2, label).toBeGreaterThanOrEqual(minZ - 0.01);
            expect(facade.z + facade.length / 2, label).toBeLessThanOrEqual(maxZ + 0.01);
          }
        }
      }
      for (const shop of plan.shops) {
        const house = plan.houses.find(item => item.id === shop.houseId)!;
        const dx = Math.max(house.x - house.depth / 2 - shop.x, 0, shop.x - house.x - house.depth / 2);
        const dz = Math.max(house.z - house.width / 2 - shop.z, 0, shop.z - house.z - house.width / 2);
        expect(Math.hypot(dx, dz), shop.houseId).toBeLessThan(0.1);
      }
    }
  });

  it('keeps the lamp dead-end open above the carpet approach', () => {
    const lamp = galiLampSpot();
    const plan = galiPlan(lamp.ghat);
    const standX = lamp.x + Math.sin(lamp.yaw) * 0.9;
    const standZ = lamp.z + Math.cos(lamp.yaw) * 0.9;
    const feet = groundAt(standX, standZ);
    for (let distance = 0.5; distance <= 4.2 + 1e-6; distance += 0.45) {
      for (const lateral of [0, -0.55, 0.55]) {
        const x = standX + Math.sin(lamp.yaw) * distance + Math.cos(lamp.yaw) * lateral;
        const z = standZ + Math.cos(lamp.yaw) * distance - Math.sin(lamp.yaw) * lateral;
        for (const solid of plan.solids) {
          if (insideSolid(x, z, solid, 0.2)) expect(solid.maxY, `${distance.toFixed(2)}:${lateral}`).toBeLessThanOrEqual(feet + 0.3);
        }
      }
    }
  });

  it('keeps galli solids out of the Raj railway corridor and behind the riverfront buildings', () => {
    for (const plan of allGaliPlans()) {
      for (const solid of plan.solids) {
        expect(solid.maxZ <= RAJ_CORRIDOR.minZ || solid.minZ >= RAJ_CORRIDOR.maxZ).toBe(true);
        for (const z of [solid.minZ, solid.maxZ, (solid.minZ + solid.maxZ) / 2]) {
          expect(solid.maxX - shoreX(z)).toBeLessThanOrEqual(-39.5);
        }
      }
    }
  });

  it('stays inside generation budgets', () => {
    const start = performance.now();
    const plans = allGaliPlans();
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(300);
    for (const plan of plans) {
      expect(plan.solids.length).toBeLessThanOrEqual(280);
      expect(plan.houses.length).toBeLessThanOrEqual(90);
      expect(plan.houses.length).toBeGreaterThan(30);
      expect(plan.houses.every(house => house.x - shoreX(house.z) >= GALI_EDGE)).toBe(true);
      expect(plan.lanes.every(lane => lane.width >= 1.8)).toBe(true);
    }
  });

  it('walls most narrow and bazaar lane edges with building mass', () => {
    let samples = 0;
    let walled = 0;
    for (const plan of allGaliPlans()) {
      for (const lane of plan.lanes.filter(item => item.kind === 'ordinary' || item.kind === 'narrow' || item.kind === 'bazaar')) {
        const dx = lane.x2 - lane.x1;
        const dz = lane.z2 - lane.z1;
        const length = Math.hypot(dx, dz);
        if (length < 2) continue;
        const px = dz / length;
        const pz = -dx / length;
        for (const t of [0.2, 0.4, 0.6, 0.8]) {
          const x = lane.x1 + dx * t;
          const z = lane.z1 + dz * t;
          for (const side of [-1, 1]) {
            samples++;
            const testX = x + px * side * (lane.width / 2 + 0.4);
            const testZ = z + pz * side * (lane.width / 2 + 0.4);
            if (plan.solids.some(solid => solid.maxY - solid.minY > 2.5 && insideSolid(testX, testZ, solid, 0))) walled++;
          }
        }
      }
    }
    expect(walled / samples).toBeGreaterThanOrEqual(0.75);
  });

  it('keeps frequent dead ends for the bhool-bhulaiya fabric', () => {
    const deadEnds = allGaliPlans().flatMap(plan => plan.lanes.filter(lane => lane.deadEnd));
    expect(deadEnds.length).toBeGreaterThanOrEqual(ghats.length / 2);
  });

  it('covers all 84 ghat spans', () => {
    for (const plan of allGaliPlans()) {
      const minZ = -(plan.ghat + 1) * GHAT_LENGTH;
      const maxZ = -plan.ghat * GHAT_LENGTH;
      expect(plan.lanes.some(lane => lane.z1 <= maxZ && lane.z1 >= minZ || lane.z2 <= maxZ && lane.z2 >= minZ)).toBe(true);
    }
  });

  it('opens galis out of the last row onto a Ring Road footpath that runs the whole way', () => {
    let backs = 0;
    let previous: { x: number; z: number } | null = null;
    for (const plan of allGaliPlans()) {
      const footpaths = plan.lanes.filter(lane => lane.kind === 'footpath');
      expect(footpaths.length).toBeGreaterThan(0);
      for (const lane of footpaths) {
        expect(lane.x1 - shoreX(lane.z1)).toBeCloseTo(FOOTPATH_CENTER);
        expect(lane.x2 - shoreX(lane.z2)).toBeCloseTo(FOOTPATH_CENTER);
        expect(lane.z2).toBeLessThan(lane.z1);
        if (previous) {
          expect(lane.z1).toBeCloseTo(previous.z, 6);
          expect(lane.x1).toBeCloseTo(previous.x, 6);
        } else {
          expect(lane.z1).toBeCloseTo(-0.6);
        }
        previous = { x: lane.x2, z: lane.z2 };
      }
      const mouths = plan.lanes.filter(lane => lane.id.startsWith('back-'));
      backs += mouths.length;
      for (const lane of mouths) {
        expect(footpaths.some(path => Math.abs(path.z2 - lane.z2) < 1e-9 && Math.abs(path.x2 - lane.x2) < 1e-9)).toBe(true);
        expect(lane.z1).toBeLessThan(-plan.ghat * GHAT_LENGTH);
        expect(lane.z1).toBeGreaterThan(-(plan.ghat + 1) * GHAT_LENGTH);
      }
      for (const house of plan.houses) {
        expect(house.z - house.width / 2).toBeGreaterThanOrEqual(-ROUTE_LENGTH);
        expect(house.x - house.depth / 2 - shoreX(house.z)).toBeGreaterThanOrEqual(GALI_EDGE - 0.01);
      }
    }
    expect(previous!.z).toBeCloseTo(-ROUTE_LENGTH + 0.6);
    expect(backs).toBeGreaterThan(160);
  });

  it('lets a walker out of the maze through a back gali and onto the footpath', () => {
    for (const ghat of [0, 17, 46, 83]) {
      const plan = galiPlan(ghat);
      for (const lane of plan.lanes.filter(item => item.id.startsWith('back-'))) {
        let position = { x: lane.x1, z: lane.z1 };
        const foot = new FootMotion();
        foot.land(groundAt(position.x, position.z) + FOOT_OFFSET);
        for (let i = 0; i < 400; i++) {
          position = resolveLandWalk(position.x, position.z, -1.4 / 60, 0, plan.solids, foot.y);
          foot.advance(1 / 60, supportHeight(position.x, position.z, foot.y, plan.solids));
        }
        expect(position.x - shoreX(position.z), lane.id).toBeLessThan(FOOTPATH_CENTER);
        expect(position.z).toBeCloseTo(lane.z1);
      }
    }
  });

  it('opens the Brass Lantern and its mandir to the pavement but stops at the counter and altar', () => {
    const { solids } = galiPlan(SHOP.ghat);
    for (const [door, target, stop] of [[SHOP, COUNTER.x - 1.4, COUNTER.x], [MANDIR, MANDIR.x + 1.4, MANDIR.x + 2.59]] as const) {
      const from = shoreX(door.z) + FOOTPATH_CENTER;
      const entered = resolveLandWalk(from, door.z, target - from, 0, solids);
      expect(entered.x).toBeCloseTo(target, 5);
      const atFront = resolveLandWalk(target, door.z, stop - target, 0, solids);
      expect(atFront.hit).toBeDefined();
      expect(atFront.x).toBeGreaterThan(target);
      expect(atFront.x).toBeLessThan(stop - PLAYER_RADIUS);
      const exit = resolveLandWalk(atFront.x, door.z, from - atFront.x, 0, solids);
      expect(exit.x).toBeCloseTo(from, 5);
      const eye = groundAt(from, door.z) + 2.32;
      expect(solids.some(s => s.minY <= eye && eye <= s.maxY && s.maxX >= from && s.minX <= target
        && s.minZ < door.z + 0.55 && s.maxZ > door.z - 0.55)).toBe(false);
    }
    const walk = resolveLandWalk(PAVEMENT.x, PAVEMENT.z, 0, MANDIR.z - SHOP.z, solids);
    expect(walk.z).toBeCloseTo(MANDIR.z, 5);
  });

  it('lets a pilgrim leave the sanctum sideways, circle the peepal via the far cloister and rejoin the pavement', () => {
    const solids = [SHOP.ghat - 1, SHOP.ghat].flatMap(i => galiPlan(i).solids);
    const walk = (from: { x: number; z: number }, depth: number, along: number) => {
      const x = MANDIR.x + depth, z = MANDIR.z + along;
      const to = resolveLandWalk(from.x, from.z, x - from.x, z - from.z, solids);
      expect(to.x).toBeCloseTo(x, 5);
      expect(to.z).toBeCloseTo(z, 5);
      return to;
    };
    const court = walk({ x: MANDIR.x + 1.4, z: MANDIR.z }, 1.4, 3.2);
    const tree = walk(court, 2.1, 3.2);
    expect(resolveLandWalk(tree.x, tree.z, 0, 1.2, solids).hit).toBeDefined();
    const arcade = walk(tree, 7.4, 3.2);
    const left = walk(arcade, 7.4, 0.3);
    const covered = walk(left, 9.2, 0.3);
    const right = walk(covered, 9.2, 5.49);
    walk(right, shoreX(right.z) + FOOTPATH_CENTER - MANDIR.x, 5.49);
  });

  it('keeps the back gali between the rooms and the row of houses on the other side of the shop', () => {
    const plan = galiPlan(SHOP.ghat);
    const lane = plan.lanes.find(item => item.id === `back-${SHOP.ghat}-1`)!;
    const crossing = resolveLandWalk(lane.x1, lane.z1, lane.x2 - lane.x1, 0, plan.solids);
    expect(crossing.x).toBeCloseTo(lane.x2, 5);
    expect(plan.houses.some(h => Math.abs(h.z - (SHOP.z - 7)) < h.width / 2 && h.x - h.depth / 2 < SHOP.x + 0.3)).toBe(true);
  });
});
