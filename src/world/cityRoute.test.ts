import { describe, expect, it } from 'vitest';
import { ghats } from '../data/ghats';
import { boatDocks } from './boatMath';
import { CityRoute, citySites, cityStreets, ghatPin, type Point } from './cityRoute';
import { FOOTPATH_CENTER } from './edgeMath';
import { allGaliPlans } from './galiMath';
import { ghatAt, resolveWalk, shoreX, spawnAt } from './ghatMath';
import { roadCenter } from './roadMath';

const walking = (p: Point) => ({ ...p, region: 'ghats' as const, heading: Math.PI });
const nextTo = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

function walkPath(path: Point[]) {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const index = ghatAt(a.z).index;
    const solids = allGaliPlans().slice(Math.max(0, index - 1), index + 2).flatMap(p => p.solids)
      .filter(o => o.minX < Math.max(a.x, b.x) + 0.3 && o.maxX > Math.min(a.x, b.x) - 0.3
        && o.minZ < Math.max(a.z, b.z) + 0.3 && o.maxZ > Math.min(a.z, b.z) - 0.3);
    const reached = resolveWalk(a.x, a.z, b.x - a.x, b.z - a.z, solids);
    expect(nextTo(reached, b), JSON.stringify({ a, b, reached })).toBeLessThan(0.04);
  }
}

describe('Free Roam directions', () => {
  it('follows the waterfront from Assi to the last ghat and recognises arrival', () => {
    const target = ghatPin(ghats.at(-1)!.id);
    const route = new CityRoute(target);
    const trip = route.directions(walking(spawnAt('assi')));
    expect(trip.instruction).toMatch(/^Straight/);
    expect(trip.distance).toBeGreaterThan(2300);
    expect(trip.distance).toBeLessThan(2350);
    expect(nextTo(trip.path.at(-1)!, target)).toBeCloseTo(0);
    walkPath(trip.path);
    expect(route.directions(walking(target)).arrived).toBe(true);
  });

  it('crosses open lanes and reconnects after a detour to either courtyard entrance', () => {
    for (const site of citySites.slice(0, 2)) {
      const route = new CityRoute(site);
      const start = spawnAt('sakka');
      const trip = route.directions(walking(start));
      expect(trip.distance).toBeGreaterThan(nextTo(start, site));
      expect(trip.distance).toBeLessThan(355);
      expect(nextTo(trip.path.at(-1)!, site)).toBeCloseTo(0);
      walkPath(trip.path);
      const alley = [...cityStreets().junctions.values()].find(n => n.z === -2166.5 && Math.abs(n.x - shoreX(n.z) + 63) < 0.1)!;
      const detour = route.directions(walking(alley));
      expect(nextTo(detour.path[0], alley)).toBeCloseTo(0);
      expect(nextTo(detour.path.at(-1)!, site)).toBeCloseTo(0);
      walkPath(detour.path);
      walkPath(new CityRoute(ghatPin('sakka')).directions(walking(alley)).path);
    }
  });

  it('guides a wrong-way car to the shop, brakes, then continues from the pavement', () => {
    const shop = citySites[0];
    const route = new CityRoute(shop);
    function drive(z: number, direction: number, speed: number) {
      return route.directions({ ...walking({ x: shoreX(z) + roadCenter(direction), z }), car: { direction, speed } });
    }
    expect(drive(shop.z - 100, -1, 12).instruction).toContain('R · Turn south');
    expect(drive(shop.z - 100, 1, 12).instruction).toContain('Drive south');
    expect(drive(shop.z - 9, 1, 22).instruction).toContain('Brake');
    expect(drive(shop.z, 1, 0).instruction).toContain('Park');
    const walk = route.directions(walking({ x: shoreX(shop.z) + FOOTPATH_CENTER, z: shop.z }));
    expect(walk.arrived).toBe(false);
    expect(walk.distance).toBeLessThan(7);
    walkPath(walk.path);
  });

  it('aims through the open shop entrance after overshooting the final turn, but not through a wall', () => {
    const shop = citySites[0];
    const route = new CityRoute(shop);
    const past = walking({ x: shop.x - 2.85, z: shop.z + 1.12 });
    const direct = route.directions(past);
    expect(direct.path).toHaveLength(2);
    walkPath(direct.path);
    const wall = { minX: shop.x - 1.6, maxX: shop.x - 1.3, minZ: shop.z + 0.4, maxZ: shop.z + 1, minY: 0, maxY: 8 };
    const detour = route.directions(past, [wall]);
    expect(detour.path.length).toBeGreaterThan(2);
    expect(nextTo(detour.path.at(-1)!, shop)).toBeCloseTo(0);
  });

  it('uses a legal dock to cross the river and walks to a quiet ghat after landing', () => {
    const camp = citySites.find(s => s.sand)!;
    const trip = new CityRoute(camp);
    const out = trip.directions(walking(spawnAt('assi')));
    expect(out.path.some(p => boatDocks.some(d => nextTo(p, d.landing) < 0.05))).toBe(true);
    expect(nextTo(out.path.at(-1)!, camp)).toBeCloseTo(0);
    const dock = boatDocks.find(d => nextTo(out.path.at(-3)!, d.landing) < 0.05)!;
    const stairs = { x: dock.landing.x - 5, z: dock.z };
    expect(trip.directions(walking(stairs)).path[1].x).toBeGreaterThan(stairs.x);
    expect(trip.directions({ ...walking(camp), x: camp.x - 10, z: camp.z + 1, region: 'sand' }).path[1].x).toEqual(camp.x);
    const quiet = ghatPin(ghats.find(g => g.quiet)!.id);
    const back = new CityRoute(quiet).directions({ x: 83, z: quiet.z, region: 'river', boat: true, heading: 0 });
    expect(back.path.some(p => boatDocks.some(d => nextTo(p, d.landing) < 0.05))).toBe(true);
    expect(nextTo(back.path.at(-1)!, quiet)).toBeCloseTo(0);
    expect(new CityRoute(camp).directions({ ...walking(camp), region: 'sand' }).arrived).toBe(true);
  });
});
