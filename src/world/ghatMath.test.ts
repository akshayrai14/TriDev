import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { ghats, getGhat } from '../data/ghats';
import { Passerby } from './Promenade';
import { isDryLand, resolveLandWalk } from './landMath';
import { sandEdge, sandHeight } from './waterMath';
import {
  GHAT_LENGTH, ROUTE_LENGTH, RIVER_EDGE, ghatAt, ghatCenter, groundAt,
  promenadeHeight, resolveWalk, shoreX, spawnAt, surfaceBands, surfaceSlices, upperTerraceEdge, UPPER_RISE,
} from './ghatMath';

describe('the complete ghat walk', () => {
  it('contains 84 uniquely named, researched stops in south-to-north order', () => {
    expect(ghats).toHaveLength(84);
    expect(new Set(ghats.map(ghat => ghat.id)).size).toBe(84);
    expect(new Set(ghats.map(ghat => ghat.name)).size).toBe(84);
    expect(ghats[0].id).toBe('assi');
    expect(ghats.at(-1)?.id).toBe('adi-keshav');
    expect(getGhat('chet-singh').index).toBeLessThan(getGhat('kedar').index);
    expect(getGhat('kedar').index).toBeLessThan(getGhat('dashashwamedh').index);
    expect(getGhat('manikarnika').index).toBeLessThan(getGhat('panchganga').index);
  });

  it('provides a clear, dry arrival point and a story for every stop', () => {
    for (const ghat of ghats) {
      const spawn = spawnAt(ghat.id);
      expect(ghatAt(spawn.z).id).toBe(ghat.id);
      expect(spawn.y).toBe(promenadeHeight(spawn.z));
      expect(spawn.x - shoreX(spawn.z)).toBeCloseTo(-0.7);
      expect(ghat.story.length).toBeGreaterThan(90);
    }
  });

  it('uses exactly the rendered surface heights for the walking controller', () => {
    for (const ghat of ghats) {
      const slices = surfaceSlices(ghat.index);
      expect(slices[0].start).toBe(-ghat.index * GHAT_LENGTH);
      expect(slices.at(-1)?.end).toBeCloseTo(-(ghat.index + 1) * GHAT_LENGTH);
      for (const slice of slices) {
        const z = (slice.start + slice.end) / 2;
        expect(promenadeHeight(z)).toBeCloseTo(slice.height);
        for (const band of surfaceBands(slice.height, ghat.index)) {
          const x = shoreX(z) + (band.from + band.to) / 2;
          expect(groundAt(x, z)).toBeCloseTo(band.height);
        }
      }
    }
  });

  it('can walk the entire riverfront, including every longitudinal staircase', () => {
    let position = spawnAt('assi');
    let transitions = 0;
    let previousHeight = position.y;
    for (let z = position.z - 0.15; z > -ROUTE_LENGTH + 1; z -= 0.15) {
      const next = resolveWalk(position.x, position.z, shoreX(z) - 0.7 - position.x, z - position.z, []);
      expect(next.z).toBeCloseTo(z);
      const y = groundAt(next.x, next.z);
      expect(Math.abs(y - previousHeight)).toBeLessThanOrEqual(0.181);
      if (Math.abs(y - previousHeight) > 0.1) transitions++;
      position = { ...next, y };
      previousHeight = y;
    }
    expect(transitions).toBeGreaterThan(80);
  });

  it('climbs and descends every upper and lower stair band', () => {
    for (const ghat of ghats) {
      const z = ghatCenter(ghat);
      const origin = shoreX(z);
      const terrace = upperTerraceEdge(ghat.index) - 0.5;
      const upper = resolveWalk(origin, z, terrace, 0, []);
      expect(upper.x).toBeCloseTo(origin + terrace);
      expect(groundAt(upper.x, z) - groundAt(origin, z)).toBeCloseTo(ghat.appearance.upperSteps * UPPER_RISE);
      const lower = resolveWalk(upper.x, z, 13 - terrace, 0, []);
      expect(lower.x).toBeCloseTo(origin + 13);
      expect(groundAt(lower.x, z)).toBeLessThan(0.4);
    }
  });

  it('blocks the river and the ends of the route without teleporting', () => {
    const start = spawnAt('assi');
    const river = resolveWalk(start.x, start.z, 40, 0, []);
    expect(river.x - shoreX(river.z)).toBeLessThan(RIVER_EDGE);
    expect(resolveWalk(start.x, start.z, 0, 40, []).z).toBeLessThanOrEqual(-0.6);
    const end = spawnAt('adi-keshav');
    expect(resolveWalk(end.x, end.z, 0, -40, []).z).toBeGreaterThanOrEqual(-ROUTE_LENGTH + 0.6);
  });

  it('slides beside solid objects and cannot tunnel through a thin wall', () => {
    const solid = { minX: 1, maxX: 1.1, minZ: -14, maxZ: -8, minY: 0, maxY: 4 };
    const next = resolveWalk(0, -10, 4, -1, [solid]);
    expect(next.x).toBeLessThan(0.73);
    expect(next.z).toBeCloseTo(-11);
    expect(() => resolveWalk(NaN, -10, 1, 1, [])).toThrow(/finite/);
  });

  it('reports a blocking dog without startling it on a path query, then clears the same cached footprint after contact', () => {
    const z = -15.5, x = shoreX(z) + 1.5;
    const dog = new Passerby(x, z, 0, true, 37);
    const solids = [dog.solid];
    const step = resolveWalk(x - 1, z, 2, 0, solids);
    expect(step.hit).toBe(dog.solid);
    expect(step.x).toBeLessThan(x - 0.6);
    expect(dog.alert).toBe(0);
    const player = new Vector3(step.x, dog.y, z);
    step.hit!.impact!(player.x, player.z, 4);
    dog.advance(0, player, solids, []);
    expect(dog.x).toBe(x);
    for (let i = 0; i < 40; i++) dog.advance(1 / 60, player, solids, []);
    expect(resolveWalk(step.x, z, 1.5, 0, solids).hit).toBeUndefined();
    expect(resolveWalk(dog.x - 1, dog.z, 2, 0, solids).hit).toBe(dog.solid);
  });

  it('keeps a moving pedestrian out of both street furniture and a bicycle', () => {
    const z = -15.5, x = shoreX(z) + 2;
    const person = new Passerby(x, z, 0, false, 45);
    const wall = { minX: x + 0.45, maxX: x + 1, minZ: z - 6, maxZ: z + 6, minY: 0, maxY: 4 };
    const bike = { ...wall, minX: x - 1, maxX: x - 0.45 };
    const player = new Vector3(x, person.y, z - 0.7);
    person.solid.impact!(player.x, player.z, 6);
    for (let i = 0; i < 120; i++) {
      person.advance(1 / 30, player, [wall, person.solid], [bike]);
      expect(person.solid.maxX).toBeLessThanOrEqual(wall.minX);
      expect(person.solid.minX).toBeGreaterThanOrEqual(bike.maxX);
    }
    expect(person.stride).toBeGreaterThan(1);
  });

  it('lets a boatyard worker yield on sloped sand without stepping into the river', () => {
    const z = -2289, x = sandEdge(z) + 2.55;
    const worker = new Passerby(x, z, 0, false, 43);
    const solids = [worker.solid];
    const step = resolveLandWalk(x + 1, z, -1, 0, solids);
    expect(step.hit).toBe(worker.solid);
    const player = new Vector3(step.x, sandHeight(step.x, z), z);
    step.hit!.impact!(player.x, player.z, 5);
    for (let i = 0; i < 40; i++) {
      worker.advance(1 / 60, player, solids, []);
      expect(isDryLand(worker.x, worker.z, 0.24)).toBe(true);
      expect(worker.solid.minY).toBeCloseTo(sandHeight(worker.x, worker.z));
    }
    expect(resolveLandWalk(step.x, z, -0.6, 0, solids).hit).toBeUndefined();
  });

  it('keeps solemn sites free of celebratory interactions', () => {
    expect(getGhat('manikarnika').quiet).toBe(true);
    expect(getGhat('harishchandra').quiet).toBe(true);
    expect(getGhat('dashashwamedh').quiet).toBe(false);
  });
});
