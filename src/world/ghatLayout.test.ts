import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { getGhat, ghats } from '../data/ghats';
import { AnimalFleet } from './AnimalFleet';
import { CityRoute, citySites, ghatPin } from './cityRoute';
import { GhatWorld } from './GhatWorld';
import { ghatLayout } from './ghatLayout';
import { groundAt, resolveWalk, shoreX, spawnAt } from './ghatMath';
import { resolveLandWalk } from './landMath';
import { BRIDGE, LANDING } from './navik';
import { BOATYARD } from './RajghatBank';
import { approach, weaveCourse } from './threadGame';

function sceneWorld() {
  const context = {
    fillRect() {}, strokeRect() {}, fillText() {}, beginPath() {}, ellipse() {}, fill() {}, closePath() {},
    moveTo() {}, lineTo() {}, stroke() {}, save() {}, restore() {}, translate() {}, rotate() {},
    measureText: () => ({ width: 100 }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
  return new GhatWorld(new Scene());
}

describe('individual ghat architectural footprints', () => {
  it('can walk the mapped stairs at Sakka and enter the Brass Lantern without hitting the frontage', ({ onTestFinished }) => {
    onTestFinished(() => { vi.unstubAllGlobals(); });
    const world = sceneWorld();
    onTestFinished(() => world.dispose());
    const start = spawnAt('sakka');
    for (const [from, to] of [[start, citySites[0]], [citySites[0], ghatPin('sakka')]] as const) {
      const { path } = new CityRoute(to).directions({ ...from, heading: 0, region: 'ghats' });
      for (let i = 1; i < path.length; ++i) {
        const a = path[i - 1], b = path[i];
        world.ensureAround(a.z, 0);
        world.ensureAround(b.z, 0);
        const reached = resolveWalk(a.x, a.z, b.x - a.x, b.z - a.z, world.solidsNear(a.z));
        expect(Math.hypot(reached.x - b.x, reached.z - b.z), JSON.stringify({ a, b, reached })).toBeLessThan(0.04);
      }
    }
  }, 15000);

  it('keeps all frontages on their own raised terrace, not on a uniform staircase', () => {
    for (const ghat of ghats) {
      const layout = ghatLayout(ghat);
      expect(layout.front).toBeLessThan(layout.edge);
      expect(layout.y).toBeCloseTo(groundAt(layout.front - 1, layout.center));
      for (const house of layout.houses) {
        expect(house.front).toBeLessThan(layout.edge);
        expect(house.front - shoreX(layout.center)).toBeLessThan(ghat.appearance.walkFrom - 2);
        for (const side of [-1, 1]) {
          expect(house.base).toBeLessThanOrEqual(groundAt(house.front - house.depth / 2, layout.center + house.z + side * (house.width / 2 - 0.01)));
        }
      }
    }
  });

  it('keeps the sprint past Dandi and the guided descents to the river clear of street furniture', ({ onTestFinished }) => {
    onTestFinished(() => { vi.unstubAllGlobals(); });
    const world = sceneWorld();
    onTestFinished(() => world.dispose());
    const sprint = weaveCourse('sprint', 75);
    const story = weaveCourse('story', 43);
    for (const id of ['hanuman', 'chausathi', 'dashashwamedh']) {
      const target = (id === 'hanuman' ? sprint : story).find(t => t.id === id)!;
      const from = id === 'hanuman' ? sprint.find(t => t.id === 'dandi')! : approach(target);
      world.ensureAround(from.z, 0);
      world.ensureAround(target.z, 0);
      const walk = resolveWalk(from.x, from.z, target.x - from.x, target.z - from.z, world.solidsNear(from.z));
      expect(walk.hit, id).toBeUndefined();
      expect(walk.x, id).toBeCloseTo(target.x);
      expect(walk.z, id).toBeCloseTo(target.z);
    }
  });

  it('stops a sandbank walk at the piers and boatyard but leaves a path around the cutwaters', ({ onTestFinished }) => {
    onTestFinished(() => { vi.unstubAllGlobals(); });
    const world = sceneWorld();
    onTestFinished(() => world.dispose());
    world.animals = new AnimalFleet(world.assets);
    world.ensureAround(BRIDGE.z, 0);
    const walk = (x: number, z: number) => resolveLandWalk(x, z, -10, 0, world.solidsAt(x, z));
    for (const x of [189, 220, 251]) {
      const blocked = walk(x + 5, BRIDGE.z);
      expect(blocked.hit).toBeDefined();
      expect(blocked.x).toBeGreaterThan(x + 1.5);
      expect(walk(x + 5, BRIDGE.z + 7).x).toBeCloseTo(x - 5);
    }
    expect(walk(BOATYARD.x + 8, BOATYARD.z).hit).toBeDefined();
    expect(walk(BOATYARD.x + 8, BOATYARD.z - 14).hit).toBeUndefined();
    const crew = world.debug.life.find(chunk => chunk.ghat === 'raj')!.actors.filter(person => person.x > 160);
    expect(crew.length).toBeGreaterThan(0);
    for (const { x, z } of crew) {
      const step = resolveLandWalk(x + 0.8, z, -0.8, 0, world.solidsAt(x, z));
      expect(step.hit?.impact).toBeDefined();
    }
  });

  it('refreshes the portrait shadow on the cut from the key to the car, not on small movements', ({ onTestFinished }) => {
    onTestFinished(() => { vi.unstubAllGlobals(); });
    const world = sceneWorld();
    onTestFinished(() => world.dispose());
    world.crossing = true;
    const camera = new PerspectiveCamera();
    const player = new Vector3(LANDING.x, 0, LANDING.z);
    const { sun } = world;
    const wide = sun.shadow.camera.zoom;
    const frame = (portrait: boolean) => {
      camera.position.copy(player);
      world.update(0, player, camera, false, [], portrait);
    };
    frame(true);
    expect(sun.shadow.camera.zoom).toBeGreaterThan(wide);
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();
    sun.shadow.updateMatrices(sun);
    sun.shadow.needsUpdate = false;
    player.x += 0.1;
    frame(true);
    expect(sun.shadow.needsUpdate).toBe(false);
    player.set(BRIDGE.start, BRIDGE.surface, BRIDGE.z);
    frame(true);
    expect(sun.shadow.needsUpdate).toBe(true);
    frame(false);
    expect(sun.shadow.camera.zoom).toBe(wide);
  });

  it('makes Assi open, Chet Singh fort-only, and Shivala a tall palace and hotel', () => {
    const assi = getGhat('assi');
    const fort = getGhat('chet-singh');
    const shivala = getGhat('shivala');
    expect(assi.appearance.walkTo - assi.appearance.walkFrom).toBe(13);
    expect(assi.appearance.upperSteps).toBe(6);
    expect(Math.max(...ghatLayout(assi).houses.map(house => house.height))).toBeLessThan(5.2);
    expect(ghatLayout(fort).houses).toHaveLength(0);
    expect(fort.appearance.upperSteps).toBe(24);
    expect(ghatLayout(shivala).houses[0].palace).toBe(true);
    expect(ghatLayout(shivala).houses[0].height).toBeGreaterThan(14);
    expect(shivala.appearance.upperSteps).toBe(22);
  });
});
