import { describe, expect, it } from 'vitest';
import { getGhat } from '../data/ghats';
import { approach, atGate, launchPoint, missedNavikGate, needsGate, ThreadGame, weaveCourse } from './threadGame';
import { ghatAt, groundAt, shoreX } from './ghatMath';
import { isDryLand } from './landMath';
import { FOOTPATH_CENTER } from './edgeMath';

const launchPieces = ['assi', 'ganga-mahal-south', 'rewa', 'tulsi', 'bhadaini', 'janaki'] as const;

describe('The three chapters', () => {
  it('awards bundles only at their physical objectives and reserves the last diamond for combat', () => {
    const run = new ThreadGame({ mode: 'navik', count: 0 });
    expect(new Set(run.course.map(t => t.id)).size).toBe(81);
    for (const i of [0, ...Array.from({ length: 21 }, (_, n) => n + 10), 40, 50, 60,
      ...Array.from({ length: 10 }, (_, n) => n + 70)]) {
      expect(run.count).toBe(i);
      if (i <= 40) expect(run.outfit).toBe('street');
      const target = run.course[i];
      if (i === 15) {
        expect(run.collect(target.x, target.y, target.z)).toBeNull();
        expect(run.finishErrand('sword')).toBe(true);
      }
      if (i === 30) {
        expect(run.leg?.id).toBe('road');
        expect(run.gate).toBeNull();
        expect(run.finishErrand('shop')).toBe(false);
        expect(run.finishErrand('park')).toBe(true);
        expect(run.finishErrand('return')).toBe(false);
        expect(run.finishErrand('shop')).toBe(false);
        expect(run.finishErrand('shop', 'Black Pearl')).toBe(true);
        expect(run.collect(target.x, target.y, target.z, 'car')).toBeNull();
        expect(run.finishErrand('return')).toBe(true);
        expect(run.leg?.id).toBe('ghats');
        expect(run.reachShip(3)).toBeNull();
        expect(run.loseBottle()).toBeUndefined();
        expect(run.finishErrand('throw')).toBe(true);
        expect(run.finishErrand('board')).toBe(false);
        expect(run.reachShip(14)).toBeNull();
        expect(run.reachShip(12)).toBe(target);
        expect(run.reachShip(10)).toBeNull();
        continue;
      }
      if (i === 40) {
        expect(run.leg?.chapter).toBe(2);
        expect(run.unlocked('ship')).toBe(false);
        expect(run.equip('captain')).toBe(false);
        expect(run.gate).toBeNull();
        expect(run.finishErrand('board')).toBe(true);
        expect(run.leg?.chapter).toBe(3);
        expect(run.outfit).toBe('captain');
        expect(run.equip('street')).toBe(false);
      }
      const vehicle = i === 0 || i >= 20 && i < 30 ? 'car' : i >= 70 ? 'carpet' : i >= 40 ? 'ship' : undefined;
      const next = run.course[i + (i === 0 || vehicle === 'ship' ? 10 : 1)];
      expect(run.gate?.vehicle).toBe(vehicle);
      expect(run.unlocked('ship')).toBe(i >= 40);
      expect(run.unlocked('carpet')).toBe(i >= 70);
      expect(run.collect(next.x, next.y, next.z, vehicle)).toBeNull();
      expect(run.collect(target.x, target.y, target.z, vehicle ? undefined : 'ship')).toBeNull();
      expect(run.defeatShadow()).toBeNull();
      if (run.gate) {
        const start = launchPoint(run.gate);
        expect(atGate(run.gate, start.x, start.z)).toBe(false);
      }
      expect(run.collect(target.x, target.y, target.z, vehicle)).toBe(target);
      expect(run.collect(target.x, target.y, target.z, vehicle)).toBeNull();
    }
    expect(run.points).toBe(12000);
    const last = run.next!;
    expect(run.collect(last.x, last.y, last.z)).toBeNull();
    expect(run.leg?.chapter).toBe(3);
    expect(run.defeatShadow()).toBe(last);
    expect(run.defeatShadow()).toBeNull();
    expect(run.view(0, 0)).toMatchObject({ target: null, points: 12100, sky: 'dawn' });
    expect(new Set(run.view(0, 0).collected).size).toBe(81);
    expect(run.complete).toBe(true);
  });

  it('misses the underside of the bridge and the corners outside a flight ring', () => {
    const first = new ThreadGame({ mode: 'navik', count: 0 });
    const bridge = first.gate!;
    expect(first.collect(bridge.x, 11.5, bridge.z, 'car')).toBeNull();
    expect(first.collect(bridge.x, 17.51, bridge.z, 'car')).toBeNull();
    expect(first.collect(bridge.x, bridge.y, bridge.z + 2.1, 'car')).toBeTruthy();
    expect(first.points).toBe(1000);
    const run = new ThreadGame({ mode: 'navik', count: 70 });
    const { x, y, z } = run.gate!;
    expect(run.collect(x, y - 4, z, 'carpet')).toBeNull();
    expect(run.collect(x + 6, y + 3, z, 'carpet')).toBeNull();
    expect(run.collect(x, y - 3, z, 'carpet')).toBeTruthy();
  });

  it.each([40, 50, 60, 70, 79])('allows a late correction before declaring a missed gate at %i diamonds', count => {
    const run = new ThreadGame({ mode: 'navik', count });
    const gate = run.gate!;
    const far = gate.z + (gate.vehicle === 'ship' ? 5 : 2.6);
    expect(run.collect(gate.x + gate.halfWidth + 1, gate.y, gate.z, gate.vehicle)).toBeNull();
    expect(missedNavikGate(gate, far)).toBe(false);
    expect(missedNavikGate(gate, far + 0.01)).toBe(true);
    expect(missedNavikGate(gate, launchPoint(gate).z)).toBe(false);
    expect(run.collect(gate.x, gate.y, far - 0.01, gate.vehicle)).toBeTruthy();
    expect(missedNavikGate(run.gate, far + 0.01)).toBe(false);
  });
});

describe('A Thread Home', () => {
  it('requires the boat, car, bicycle bell and ship, in order, before opening the city', () => {
    const game = new ThreadGame({ mode: 'story', seed: 175 });
    expect(game.nearest(0, 0)).toMatchObject({ id: 'assi', sky: 'dawn', site: 'Ganga' });
    for (const vehicle of ['boat', 'boat', 'boat', 'car', 'car', 'car', 'bike', 'ship', 'ship', 'ship'] as const) {
      const g = game.gate!;
      expect(g.vehicle).toBe(vehicle);
      expect(game.mission!.vehicle).toBe(vehicle);
      expect(game.nearest(0, 0, -1)).toBe(g);
      const start = launchPoint(g);
      expect(atGate(g, start.x, start.z)).toBe(false);
      expect(missedNavikGate(g, start.z)).toBe(false);
      game.sky = g.sky === 'dawn' ? 'evening' : 'dawn';
      expect(game.collect(g.x, g.y, g.z, vehicle, true)).toBeNull();
      game.sky = g.sky;
      expect(game.collect(g.x, g.y, g.z)).toBeNull();
      expect(game.collect(g.x, g.y, g.z, vehicle === 'boat' ? 'ship' : 'boat', true)).toBeNull();
      expect(game.collect(g.x + g.halfWidth + 0.1, g.y, g.z, vehicle, true)).toBeNull();
      if (vehicle === 'bike') expect(game.collect(g.x, g.y, g.z, 'bike')).toBeNull();
      if (vehicle === 'car') expect(game.collect(g.x, g.y, g.z, 'rickshaw')).toBeNull();
      expect(game.gate).toBe(g);
      const piece = game.next;
      const result = game.collect(g.x, g.y, g.z, vehicle, true);
      expect(result).toBe(g.step === g.total || vehicle === 'ship' ? piece : null);
      expect(game.gate).not.toBe(g);
      expect(game.unlocked('car')).toBe(game.count >= 1);
      expect(game.unlocked('ship')).toBe(game.count >= 3);
      expect(game.unlocked('carpet')).toBe(game.count >= 6);
      expect(game.unlocked('rickshaw')).toBe(game.count >= 6);
    }
    expect(game.gate).toBeNull();
    expect(game.count).toBe(6);
    expect(game.mission?.number).toBe('05');
  });

  it('weaves 81 distinct pieces in both skies and leaves quiet frontages alone', () => {
    const game = new ThreadGame({ mode: 'story', seed: 175, collected: launchPieces });
    expect(new Set(game.course.map(t => t.id)).size).toBe(81);
    for (const t of game.course) {
      expect(ghatAt(t.z).id).toBe(t.id);
      if (!game.at(t.id)) continue;
      if (getGhat(t.id).quiet) expect(t.x - shoreX(t.z)).toBeCloseTo(FOOTPATH_CENTER);
      expect(isDryLand(t.x, t.z)).toBe(true);
      const from = approach(t);
      expect(isDryLand(from.x, from.z)).toBe(true);
      expect(game.nearest(from.x, from.z)).toBe(t);
      expect(game.collect(from.x, from.y, from.z)).toBeNull();
      game.sky = t.sky === 'evening' ? 'dawn' : 'evening';
      expect(game.collect(t.x, t.y, t.z)).toBeNull();
      game.sky = t.sky;
      expect(game.collect(t.x, t.y + 3, t.z)).toBeNull();
      expect(game.collect(t.x, groundAt(t.x, t.z), t.z)).toBe(t);
      expect(game.collect(t.x, t.y, t.z)).toBeNull();
      expect(game.unlocked('car')).toBe(true);
      expect(game.unlocked('ship')).toBe(game.count >= 3);
      expect(game.unlocked('carpet')).toBe(game.count >= 6);
      expect(game.complete).toBe(game.count === 81);
    }
    expect(game.view(0, 0).target).toBeNull();
  });

  it('continues a partly woven route without counting duplicates or losing out-of-order pieces', () => {
    const entry = { mode: 'story', seed: 531 } as const;
    const game = new ThreadGame(entry);
    const grabbed = [game.course[3], game.course[0], game.course[5]];
    const ids = grabbed.map(t => t.id);
    const resumed = new ThreadGame({ ...entry, collected: [...ids, ...ids] });
    expect(resumed.next).toEqual(game.course[1]);
    expect(resumed.view(0, 0).collected).toEqual(ids);
    expect(resumed.unlocked('ship')).toBe(true);
    expect(resumed.unlocked('carpet')).toBe(false);
    for (const t of grabbed) expect(resumed.at(t.id)).toBeUndefined();
  });

  it('resumes the first missing ship gate in a legacy save, never crediting future or skipped gates', () => {
    const game = new ThreadGame({ mode: 'story', seed: 24, collected: [...launchPieces.slice(0, 4), 'janaki', 'jain'] });
    expect(game.gate).toMatchObject({ step: 2, id: 'bhadaini', vehicle: 'ship', sky: 'dawn' });
    const future = game.course[7];
    game.sky = future.sky;
    expect(game.collect(future.x, future.y, future.z, 'car')).toBeNull();
    expect(game.collect(future.x, future.y, future.z)).toBeNull();
    const { x, z, sky } = game.gate!;
    game.sky = sky;
    expect(game.collect(x, 5, z, 'ship')).toBe(game.course[4]);
    expect(game.gate).toBeNull();
    const far = game.course.at(-1)!;
    const target = game.nearest(far.x, far.z)!;
    expect(game.course.slice(6, 8)).toContain(target);
    expect(needsGate(far.x, far.z, target)).toBe(true);
  });

  it('keeps every remaining objective in its own mission, including the last row', () => {
    const game = new ThreadGame({ mode: 'story', seed: 41, collected: launchPieces });
    while (game.next) {
      const { mission, target } = game.view(game.next.x, game.next.z);
      expect(mission).not.toBeNull();
      expect(game.course.slice(mission!.start, mission!.end)).toContain(target);
      game.sky = game.next.sky;
      expect(game.collect(game.next.x, game.next.y, game.next.z)).toBe(target);
    }
    expect(game.mission).toBeNull();
  });

  it('routes the car along its carriageway and only awards matching roadside pieces', () => {
    const game = new ThreadGame({ mode: 'story', seed: 49, collected: launchPieces });
    const [south, north] = game.course.filter(t => t.site === 'Ring Road' && game.at(t.id));
    const z = south.z - 10;
    expect(game.nearest(-104, z, -1)).toBe(north);
    expect(game.nearest(-104, z, 1)).toBe(south);
    const offRoad = game.next!;
    game.sky = offRoad.sky;
    expect(game.collect(-104, 5, offRoad.z, 'car')).toBeNull();
    game.sky = south.sky;
    expect(game.collect(-104, 5, south.z + 4, 'car')).toBeNull();
    expect(game.collect(-104, 5, south.z, 'car')).toBe(south);
    expect(game.nearest(-104, z, 1)).toBe(north);
    game.sky = north.sky;
    expect(game.collect(-104, 5, north.z, 'rickshaw')).toBe(north);
  });

  it('scores the final barrier before ending a road race and keeps the trial out of the campaign', () => {
    const race = new ThreadGame({ mode: 'drive', vehicle: 'rickshaw' });
    for (const gate of race.course) {
      expect(race.collect(gate.x, gate.y, gate.z - 2, 'rickshaw')).toBeNull();
      expect(race.collect(gate.x, gate.y, gate.z, 'car')).toBeNull();
      race.broken++;
      expect(race.collect(gate.x, gate.y, gate.z + 1, 'rickshaw')).toBe(gate);
    }
    expect(race.complete).toBe(true);
    expect(race.view(0, 0)).toMatchObject({ seconds: 12, mission: null, drive: 'rickshaw' });
    expect(race.unlocked('car')).toBe(false);
  });

  it('gives a repeatable seven-stop sprint with a new route on replay and no story unlocks', () => {
    const game = new ThreadGame({ mode: 'sprint', seed: 30, collected: ['assi'] });
    expect(game.mission).toBeNull();
    expect(game.equip('weaver')).toBe(false);
    expect(game.course).toEqual(weaveCourse('sprint', 30));
    expect(game.course[0].id).not.toBe(weaveCourse('sprint', 47)[0].id);
    expect(game.course).toHaveLength(7);
    expect(game.count).toBe(0);
    expect(game.course[0].sky).not.toBe(game.course[1].sky);
    for (const t of game.course) {
      expect(getGhat(t.id).quiet).toBeFalsy();
      game.sky = t.sky;
      expect(game.collect(t.x, t.y, t.z)).toBe(t);
    }
    expect(game.complete).toBe(true);
    expect(game.unlocked('car')).toBe(false);
    expect(game.unlocked('ship')).toBe(false);
    expect(game.unlocked('carpet')).toBe(false);
  });
});
