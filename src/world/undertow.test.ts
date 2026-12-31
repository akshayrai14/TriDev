import * as THREE from 'three';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { BoatFleet } from './BoatFleet';
import { BoatmanLibrary } from './Boatman';
import { createBoatBody, RiverPhysics } from './boatMath';
import { clearCurrent } from './DeckFlight';
import { createShipInBottle, Galleon, PEARL_DECK } from './Galleon';
import { WorldAssets } from './geometry';
import { WHIRLPOOL_GATES } from './navik';
import { BOTTLES, CAST, MOORING } from './relics';
import { REFLECTED_LAYER } from './riverMirror';
import { navikChapter } from './screenplay';
import { launchPoint, ThreadGame } from './threadGame';
import { twilightAt } from './twilight';
import { Undertow } from './undertow';
import { Whirlpool } from './Whirlpool';

function sail(count: number, traffic = true) {
  const run = new ThreadGame({ mode: 'navik', count });
  const { x, z, yaw } = launchPoint(run.gate!);
  const body = createBoatBody('captain', 'galleon', x, z, yaw);
  const river = new RiverPhysics();
  body.anchored = false;
  river.boats.push(body);
  const tide = new Undertow(body, run.course, count);
  if (traffic) river.boats.push(...tide.crossings.map(c => c.body));
  const move = (dt: number, down = false, trim = 0, throttle = 1) => {
    tide.advance(dt, down, run.count, trim);
    const eye = tide.eye;
    if (eye) river.waves.vortex.set(eye.x, eye.z, eye.radius, river.waves.time);
    else river.waves.vortex.z = 0;
    body.anchored = tide.caught;
    river.advance(dt, body, body.id, { throttle, steer: 0 });
  };
  return { body, run, river, tide, move };
}

describe('The Black Pearl', () => {
  it.each(BOTTLES)('keeps the rocking %s clear of the tapered glass', kind => {
    const bottle = createShipInBottle(kind);
    onTestFinished(() => bottle.dispose());
    const { group } = bottle;
    const glass = group.children.find(o => o instanceof THREE.Mesh && o.geometry instanceof THREE.LatheGeometry);
    const profile = (glass as THREE.Mesh<THREE.LatheGeometry>).geometry.parameters.points;
    const point = new THREE.Vector3();
    let clearance = Infinity;
    const ship = group.getObjectByName(kind + ' miniature')!;
    for (let t = 0; t < 6.5; t += 0.4) {
      bottle.rock(t);
      group.updateMatrixWorld(true);
      ship.traverse(o => {
        if (!(o instanceof THREE.Mesh)) return;
        const positions = o.geometry.attributes.position;
        for (let i = 0; i < positions.count; i++) {
          point.fromBufferAttribute(positions, i).applyMatrix4(o.matrixWorld);
          const j = profile.findIndex(p => p.y >= point.x);
          const a = profile[j - 1], b = profile[j];
          const radius = THREE.MathUtils.mapLinear(point.x, a.y, b.y, a.x, b.x);
          clearance = Math.min(clearance, radius - Math.hypot(point.y, point.z));
        }
      });
    }
    expect(clearance).toBeGreaterThan(0.002);
  });

  it('shows the last whirlpool on approach but not after continuing past it', () => {
    for (const count of [60, 70]) {
      const { tide, run } = sail(count);
      const warning = navikChapter('ship', count).some(scene => scene.shot === 'undertow');
      expect(warning).toBe(count === 60);
      expect(tide.eye?.z).toBe(warning ? run.gate!.z : undefined);
    }
  });

  it('keeps the stern below the eye until clear and does not repeat the lift at the next sky ring', () => {
    const { body, tide, run, move } = sail(60, false);
    const eye = tide.eye!;
    for (let i = 0; i < 1200 && run.count < 70; i++) {
      move(1 / 60, true);
      if (!tide.blocks(run.count)) run.collect(body.x, tide.lift.y, body.z, 'ship');
    }
    expect(run.count).toBe(70);
    const sample = (u: number) => clearCurrent(u, body.specs.length, eye.radius);
    expect(sample(0).y).toBeCloseTo(tide.lift.y);
    for (let i = 0; i <= 100; i++) {
      const { y, distance } = sample(i / 100);
      if (y > -3) expect(body.z + distance - body.specs.length / 2).toBeGreaterThan(eye.z + eye.radius);
    }
    expect(sample(1).y).toBeCloseTo(0);
    expect(navikChapter('flight', run.count, 'helm')[0].shot).toBe('surface');
    expect(navikChapter('flight', run.count + 1, 'helm')[0].shot).toBe('establish');
  });

  it('joins the sunset shots to the playable flight and resets the sky on replay and homecoming', () => {
    const start = launchPoint(sail(70).run.gate!).z;
    const day = twilightAt('ship', undefined, 0, -1360);
    const gold = twilightAt('flight', 'weave', 1, -1320);
    const dusk = twilightAt('flight', 'takeoff', 1, -1300);
    const blue = twilightAt('flight', undefined, 0, -60);
    const night = twilightAt('shadow', undefined, 0, -60);
    expect([day, gold, dusk, blue].every((t, i) => t < [gold, dusk, blue, night][i])).toBe(true);
    expect(twilightAt('flight', 'surface', 1, -1320)).toBe(day);
    expect(twilightAt('flight', 'weave', 0, -1320)).toBe(day);
    expect(twilightAt('flight', 'takeoff', 0, -1320)).toBe(gold);
    expect(twilightAt('flight', 'establish', 0, start)).toBe(dusk);
    expect(twilightAt('shadow', 'stillness', 0, -60)).toBe(blue);
    expect(twilightAt('shadow', 'stillness', 1, -60)).toBe(night);
    expect(twilightAt(undefined, 'home', 1, -60)).toBe(day);
  });

  it('catches short taps, keeps the first string of diamonds and resets the current on retry', () => {
    const { body, run, tide, move } = sail(40);
    const eye = tide.eye!;
    for (let i = 0; i < 1500 && !tide.caught; i++) {
      move(1 / 60, (i % 74) < 70);
      if (!tide.blocks(run.count)) run.collect(body.x, 0, body.z, 'ship');
    }
    expect(tide.phase).toBe('caught');
    expect(body.z).toBeLessThan(eye.z - 20);
    for (let i = 0; i < 250; i++) move(1 / 60, true);
    expect(tide.phase).toBe('lost');
    expect(body.x).toBeCloseTo(eye.x);
    expect(body.z).toBeCloseTo(eye.z);
    expect(run.count).toBe(50);
    const retry = sail(run.count);
    expect(retry.tide.eye).toEqual(eye);
    expect(retry.tide.view.ahead).toBeCloseTo(53);
    expect(retry.tide.caught).toBe(false);
  });

  it.each([50, 60])('banks broadside toward eye %i before the final bow-first plunge', count => {
    const { body, tide, move } = sail(count);
    const eye = tide.eye!;
    for (let i = 0; i < 600 && !tide.caught; i++) move(1 / 60);
    expect(tide.phase).toBe('caught');
    const distance = () => Math.hypot(eye.x - body.x, eye.z - body.z);
    const entry = distance();
    for (let i = 0; i < 96; i++) move(1 / 60);
    const inward = (eye.x - body.x) * Math.cos(body.yaw) - (eye.z - body.z) * Math.sin(body.yaw);
    expect(-Math.sin(tide.lift.roll) * inward / distance()).toBeGreaterThan(0.35);
    expect(distance()).toBeLessThan(entry);
    expect(tide.view.depth).toBeLessThan(3);
    const rim = distance();
    for (let i = 0; i < 75; i++) move(1 / 60);
    expect(distance()).toBeLessThan(rim * 0.4);
    expect(tide.lift.pitch).toBeGreaterThan(0.5);
    expect(tide.view.depth).toBeGreaterThan(15);
    for (let i = 0; i < 60; i++) move(1 / 60);
    expect(tide.phase).toBe('lost');
    for (const { body: ferry } of tide.crossings) {
      expect(Math.hypot(ferry.x - eye.x, ferry.z - eye.z)).toBeGreaterThan(eye.radius + ferry.specs.length / 2);
    }
  });

  it.each([30, 60, 120])('requires a sustained hold, clears the whole mast and resurfaces after the stern at %i Hz', hz => {
    const { body, run, tide, move } = sail(50);
    const eye = tide.eye!;
    for (let i = 0; i < hz * 22 && tide.eye === eye; i++) {
      move(1 / hz, true);
      if (i === hz) expect(tide.phase).toBe('sailing');
      if (run.count === 50 && Math.abs(eye.z - body.z) < 5) {
        expect(tide.lift.y).toBeLessThan(-32);
        expect(body.grounding).toBe(0);
        expect(body.vz).toBeGreaterThan(4);
        expect(tide.blocks(run.count)).toBe(false);
        run.collect(body.x, tide.lift.y, body.z, 'ship');
        expect(tide.blocks(run.count)).toBe(true);
      }
    }
    expect(run.count).toBe(60);
    expect(tide.phase).toBe('sailing');
    expect(tide.lift.y).toBeCloseTo(0);
    expect(body.submerged).toBe(false);
    expect(body.z).toBeGreaterThan(eye.z + body.specs.length / 2 + eye.radius);
    expect(tide.eye).not.toBe(eye);
    for (let i = 0; i < hz * 3; i++) move(1 / hz, true);
    expect(tide.phase).toBe('sailing');
    move(1 / hz, false);
    for (let i = 0; i < hz * 16 && run.count < 70; i++) {
      move(1 / hz, true);
      if (!tide.blocks(run.count)) run.collect(body.x, tide.lift.y, body.z, 'ship');
    }
    expect(run.count).toBe(70);
  });

  it.each([30, 60, 120])('meets moving traffic and clears all three gates with neutral or adjusted trim at %i Hz', hz => {
    for (const trim of [false, true]) {
      const { body, run, tide, move } = sail(40);
      const start = body.x;
      const docks = tide.crossings.map(c => c.body.x);
      const seen = new Set<number>();
      const checkpoints: number[] = [];
      for (let i = 0; i < hz * 55 && run.count < 70 && !tide.caught; i++) {
        const { ahead, wind, trim: angle } = tide.view;
        const down = tide.eye?.z === run.gate?.z && ahead <= 58;
        move(1 / hz, down, trim ? Math.sign(0.65 * wind - angle) : 0);
        if (!body.submerged) tide.crossings.forEach(({ body: ferry }, j) => {
          if ((docks[j] - start) * (ferry.x - start) < 0 && ferry.z > body.z && ferry.z - body.z < 70) seen.add(j);
        });
        if (!tide.blocks(run.count) && run.collect(body.x, tide.lift.y, body.z, 'ship')) checkpoints.push(run.count);
      }
      expect(checkpoints).toEqual([50, 60, 70]);
      expect(seen.size).toBeGreaterThanOrEqual(2);
      expect(tide.hull).toBe(3);
    }
  });

  it('fills the braced canvas from relative wind and converts the load to thrust, heel and leeway', () => {
    const full = sail(40);
    const luff = sail(40);
    for (let i = 0; i < 240; i++) {
      full.move(1 / 60, false, i < 40 ? 1 : 0);
      luff.move(1 / 60, false, i < 40 ? -1 : 0);
    }
    expect(full.tide.view.trim).toBeCloseTo(-luff.tide.view.trim);
    expect(full.tide.view.power).toBeGreaterThan(luff.tide.view.power + 0.15);
    expect(full.body.z).toBeGreaterThan(luff.body.z + 4);
    expect(full.body.x).toBeGreaterThan(luff.body.x + 0.3);
    expect(full.tide.lift.roll).toBeLessThan(luff.tide.lift.roll);
    const wind = full.tide.view.wind;
    full.body.vz = 0;
    full.tide.advance(1 / 120, false, 40);
    expect(full.tide.view.wind).toBeLessThan(wind - 5);
    full.body.yaw = Math.PI;
    full.tide.advance(1 / 120, false, 40);
    expect(Math.abs(full.tide.view.wind)).toBeGreaterThan(130);
    expect(full.tide.view.power).toBe(0);
  });

  it('charges one breach for a sustained broadside, then another after backing clear', () => {
    const { body, river, tide, move } = sail(40, false);
    const broadside = createBoatBody('broadside', 'cruise', body.x, body.z + 19.56, Math.PI / 2);
    river.boats.push(broadside);
    body.vz = 1.8;
    for (let i = 0; i < 240; i++) move(1 / 60);
    expect(body.collisions).toBeGreaterThan(1);
    expect(tide.hull).toBe(2);
    expect(Math.abs(tide.lift.roll)).toBeGreaterThan(0.07);
    for (let i = 0; i < 240; i++) move(1 / 60, false, 0, -0.6);
    for (let i = 0; i < 240; i++) move(1 / 60);
    expect(tide.hull).toBe(1);
  });

  it('can foul three distinct ferries, founder in place and retry with a sound hull', () => {
    const { tide, run, body, move } = sail(40);
    const damage: number[] = [];
    for (let i = 0; i < 30 * 60 && !tide.caught; i++) {
      const before = tide.hull;
      move(1 / 60, false, 0, i < 5 * 60 ? 0 : 1);
      if (tide.hull !== before) damage.push(tide.hull);
      if (!tide.blocks(run.count)) run.collect(body.x, tide.lift.y, body.z, 'ship');
    }
    expect(damage).toEqual([2, 1, 0]);
    expect(tide.crossings.filter(c => c.body.collisions > 0)).toHaveLength(3);
    expect(tide.view).toMatchObject({ phase: 'sinking', hull: 0, power: 0 });
    expect(tide.caught && tide.blocks(run.count)).toBe(true);
    const { x, z } = body;
    for (let i = 0; i < 120; i++) move(1 / 60, true, 1);
    expect(tide.view.depth).toBeGreaterThan(3);
    expect(tide.phase).toBe('sinking');
    for (let i = 0; i < 180; i++) move(1 / 60);
    expect(tide.view).toMatchObject({ phase: 'lost', hull: 0 });
    expect(tide.caught && body.submerged).toBe(true);
    expect([body.x, body.z, body.vx, body.vz]).toEqual([x, z, 0, 0]);
    expect(run.count).toBe(50);
    expect(sail(run.count).tide.view).toMatchObject({ phase: 'sailing', hull: 3 });
  });

  it('covers both edges of every threatened gate and cannot be bypassed by doubling back', () => {
    for (const count of WHIRLPOOL_GATES) for (const side of [-1, 1]) {
      const { tide, run, body } = sail(count);
      const gate = run.gate!;
      body.x = gate.x + side * 35;
      body.z = gate.z + 49;
      tide.advance(1 / 30, false, count);
      expect(tide.blocks(count)).toBe(true);
      body.x = gate.x + side * gate.halfWidth;
      body.z = gate.z;
      tide.advance(1 / 30, false, count);
      expect(tide.caught).toBe(true);
    }
  });

  it('rejects astern, freezes during a pause and surfaces on timeout', () => {
    const { body, tide } = sail(60);
    body.vz = -2;
    tide.advance(2, true, 60);
    expect(tide.phase).toBe('sailing');
    body.vz = 4;
    tide.advance(1.5, true, 60);
    tide.advance(1, true, 60);
    const before = tide.view;
    expect(before.depth).toBeGreaterThan(3);
    tide.advance(0, false, 60, 1);
    expect(tide.view).toEqual(before);
    for (let i = 0; i < 1600; i++) tide.advance(1 / 60, true, 60);
    expect(tide.phase).toBe('sailing');
    expect(body.submerged).toBe(false);
  });

  function riverFleet(seed: number) {
    const context = {
      fillRect() {}, strokeRect() {}, fillText() {}, setLineDash() {}, beginPath() {}, moveTo() {}, lineTo() {},
      closePath() {}, fill() {}, stroke() {}, arc() {}, ellipse() {}, save() {}, translate() {}, scale() {}, rotate() {}, restore() {},
      createLinearGradient: () => ({ addColorStop() {} }), measureText: () => ({ width: 100 }),
    };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const assets = new WorldAssets();
    const people = new BoatmanLibrary();
    onTestFinished(() => { people.dispose(); assets.dispose(); vi.unstubAllGlobals(); });
    return { assets, fleet: new BoatFleet(assets, people, seed, () => {}) };
  }

  it('keeps a swimmer clear of both Naya rowboats all the way to the rope ladder', () => {
    const { fleet } = riverFleet(30);
    const ladder = PEARL_DECK.ladder[0];
    const toX = MOORING.x - ladder.x;
    for (let x = CAST.x; x < toX; x += 0.25) {
      const f = (x - CAST.x) / (toX - CAST.x);
      const z = THREE.MathUtils.lerp(CAST.z, MOORING.z + ladder.z, f);
      expect(fleet.physics.obstacleAt(x, z, 0.4)?.id).toBeUndefined();
      expect(fleet.physics.obstacleAt(x, MOORING.z, 0.4)?.id).toBeUndefined();
    }
  });

  it('keeps roaming skiffs out of the open eye and returns them to the river after the voyage', () => {
    const { fleet, assets } = riverFleet(42);
    const run = new ThreadGame({ mode: 'navik', count: 60 });
    const { x, z } = run.gate!;
    const skiff = [...fleet.actors.values()].find(a => a.target && a.body.kind === 'rowing')!;
    Object.assign(skiff.body, { x, z });
    const dock = fleet.getBoat('assi-motor');
    const player = new THREE.Vector3(x, 0, z);
    const captain = createBoatBody('captain', 'galleon', x, z - 53);
    const tide = new Whirlpool(new THREE.Scene(), captain, run.course, 60, fleet.physics.waves, fleet, assets);
    fleet.update(player, captain.id, false);
    expect(skiff.group.visible).toBe(false);
    expect(fleet.physics.boats).not.toContain(skiff.body);
    expect(fleet.physics.boats).toContain(dock.body);
    tide.dispose();
    fleet.update(player, null, false);
    expect(skiff.group.visible).toBe(true);
    expect(fleet.physics.boats).toContain(skiff.body);
  });

  it('braces the cloth, reflects the ship and moving ferries and releases their models on exit', () => {
    const { assets, fleet } = riverFleet(111);
    const scene = new THREE.Scene();
    scene.add(fleet.root);
    const run = new ThreadGame({ mode: 'navik', count: 40 });
    const { x, z, yaw } = launchPoint(run.gate!);
    const player = new THREE.Vector3(x, 0, z);
    const body = createBoatBody('captain', 'galleon', x, z, yaw);
    const geometries = assets.geometries.size;
    const boats = fleet.physics.boats.length;
    const ship = new Galleon(assets, true);
    fleet.addShip(body, ship.group);
    fleet.setAfloat(body.id, true);
    body.anchored = false;
    const tide = new Whirlpool(scene, body, run.course, 40, fleet.physics.waves, fleet, assets);
    const sails = ship.group.getObjectByName('Tattered black sails') as THREE.Mesh;
    const cloth = sails.geometry.getAttribute('position');
    const corner = cloth.getZ(0);
    for (let i = 0; i < 30; i++) {
      tide.advance(1 / 30, false, 40, 1);
      fleet.advance(1 / 30, player, body.id, { throttle: 1, steer: 0 });
      ship.update(1 / 30, i / 30, body.vz, 0, true, true, body.sail);
    }
    fleet.update(player, body.id, false);
    const ferry = fleet.getBoat(tide.crossings.find(c => !c.body.anchored)!.body.id);
    expect(ferry.group.parent).toBe(fleet.root);
    expect(ferry.group.visible && ferry.wake.visible).toBe(true);
    expect(sails.layers.isEnabled(REFLECTED_LAYER)).toBe(true);
    expect(ferry.group.getObjectByProperty('isMesh', true)?.layers.isEnabled(REFLECTED_LAYER)).toBe(true);
    expect(ferry.wake.layers.isEnabled(REFLECTED_LAYER)).toBe(false);
    expect(ferry.group.position.x).toBeCloseTo(ferry.body.x);
    expect(Math.abs(cloth.getZ(0) - corner)).toBeGreaterThan(2);
    tide.dispose();
    expect(body.sail).toBeUndefined();
    expect(fleet.physics.waves.vortex.z).toBe(0);
    expect(scene.children).toHaveLength(1);
    expect(fleet.actors.has(ferry.body.id)).toBe(false);
    fleet.removeShip(body.id);
    ship.dispose();
    expect(fleet.physics.boats).toHaveLength(boats);
    expect(assets.geometries.size).toBe(geometries);
  });
});
