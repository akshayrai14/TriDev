import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getGhat } from '../data/ghats';
import { GeometryBatch, WorldAssets } from './geometry';
import { ghatLayout } from './ghatLayout';
import { groundAt, resolveWalk } from './ghatMath';
import { buildTemple, templeContains } from './Temple';

beforeEach(() => {
  const context = {
    fillRect() {}, strokeRect() {}, fillText() {}, beginPath() {}, ellipse() {}, fill() {},
    measureText: () => ({ width: 100 }),
  };
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
});
afterEach(() => vi.unstubAllGlobals());

describe('physical, enterable temples', () => {
  for (const id of ['assi', 'kedar', 'nepali', 'adi-keshav'] as const) {
    it(`keeps the ${id} doorway open, but walls and the altar solid`, () => {
      const assets = new WorldAssets();
      const ghat = getGhat(id);
      const layout = ghatLayout(ghat);
      const base = new GeometryBatch(assets);
      const detail = new GeometryBatch(assets);
      const scale = id === 'assi' ? 0.9 : 1;
      const { site, solids } = buildTemple(assets, base, detail, id,
        layout.front - 2.36 * scale, layout.y, 0, layout.center, ghat.color, 'shiva', scale, id === 'nepali');
      const room = new THREE.Group();
      base.finish(room);
      detail.finish(room);
      const approach = site.entryX + 1.1;
      const entered = resolveWalk(approach, site.z, -2.1, 0, solids);
      expect(entered.x).toBeCloseTo(approach - 2.1);
      expect(templeContains(site, entered.x, groundAt(entered.x, entered.z), entered.z)).toBe(true);
      const wall = resolveWalk(approach, site.z + 1.65 * scale, -2.1, 0, solids);
      expect(wall.x).toBeGreaterThan(site.entryX);
      const altar = resolveWalk(entered.x, entered.z, -4, 0, solids);
      expect(altar.x).toBeGreaterThan(site.x - 0.5);
      const exited = resolveWalk(entered.x, entered.z, 2.1, 0, solids);
      expect(exited.x).toBeCloseTo(approach);
      expect(room.children.length).toBeGreaterThan(5);
      assets.dispose();
    });
  }

  it('unloads merged room geometry without disposing shared idol prototypes', () => {
    const assets = new WorldAssets();
    const build = () => {
      const base = new GeometryBatch(assets);
      const detail = new GeometryBatch(assets);
      buildTemple(assets, base, detail, 'assi', -15, 3, 0, -14, '#b9543d', 'shiva');
      const room = new THREE.Group();
      base.finish(room);
      detail.finish(room);
      return room;
    };
    const room = build();
    const loaded = assets.geometries.size;
    assets.disposeBatches(room);
    expect(assets.geometries.size).toBeLessThan(loaded);
    const retained = assets.geometries.size;
    const shared = assets.sharedModel('idol:shiva', () => { throw new Error('Shared idol was lost during unloading.'); });
    for (const mesh of shared) expect(assets.geometries.has(mesh.geometry)).toBe(true);
    assets.disposeBatches(build());
    expect(assets.geometries.size).toBe(retained);
    assets.dispose();
  });
});
