import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorldAssets } from './geometry';
import { AnimalRig } from './AnimalRig';
import { animalSpecs } from './animalMath';
import type { AnimalBody } from './animalMath';
import { createSandGeometry, sandEdge, sandHeight } from './waterMath';
import { Traveler } from './Traveler';

beforeEach(() => {
  const context = { fillRect() {}, strokeRect() {}, fillText() {}, beginPath() {}, ellipse() {}, fill() {}, measureText: () => ({ width: 100 }) };
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('original volumetric animals and saddle alignment', () => {
  for (const kind of ['horse', 'camel'] as const) {
    it(`gives a ${kind} four articulated legs, grounded feet, moving reins and a correctly placed rider`, () => {
      const assets = new WorldAssets();
      vi.spyOn(assets, 'materialMaps').mockReturnValue({ color: new THREE.Texture(), height: new THREE.Texture() });
      const body: AnimalBody = { id: `${kind}-0`, kind, name: 'Companion', x: sandEdge(-50) + 32,
        z: -50, yaw: Math.PI / 4, speed: 0, phase: 0, travelled: 0, blocked: false };
      const rig = new AnimalRig(body, assets, 0);
      rig.update(0.1, 1, false, false);
      expect(rig.debug.legs).toHaveLength(4);
      for (const foot of rig.debug.feet) expect(Math.abs(foot.y - sandHeight(foot.x, foot.z))).toBeLessThan(0.13);
      const bounds = new THREE.Box3().setFromObject(rig.group);
      expect(bounds.max.y - bounds.min.y).toBeGreaterThan(kind === 'camel' ? 3 : 2.3);
      expect(bounds.max.x - bounds.min.x).toBeGreaterThan(1.7);
      const resting = rig.debug;
      body.speed = 4;
      body.phase = 4;
      rig.update(0.1, 2, true, false);
      expect(rig.debug.legs).not.toEqual(resting.legs);
      expect(rig.debug.head).not.toEqual(resting.head);
      rig.group.traverse(object => expect(object.matrixWorld.elements.every(Number.isFinite)).toBe(true));
      const traveler = new Traveler();
      traveler.setSaddle(1);
      traveler.update(0.1, 0, false, 2);
      rig.saddlePose(traveler.group.position);
      const ground = sandHeight(body.x, body.z);
      expect(traveler.group.position.y + 0.82 - ground).toBeCloseTo(animalSpecs[kind].saddleY, 0);
      body.speed = 0;
      rig.update(0.1, 2, true, false);
      rig.saddlePose(traveler.group.position);
      const height = traveler.group.position.y;
      for (let i = 0; i < 120; i++) rig.update(1 / 60, 2 + i / 60, true, true);
      rig.saddlePose(traveler.group.position);
      if (kind === 'camel') expect(height - traveler.group.position.y).toBeGreaterThan(0.4);
      else expect(Math.abs(height - traveler.group.position.y)).toBeLessThan(0.1);
      traveler.dispose();
      assets.dispose();
    });

    it(`keeps planted ${kind} feet in contact with the rendered sand even on slopes at speed`, () => {
      const assets = new WorldAssets();
      vi.spyOn(assets, 'materialMaps').mockReturnValue({ color: new THREE.Texture(), height: new THREE.Texture() });
      const body: AnimalBody = { id: `${kind}-0`, kind, name: 'Companion', x: sandEdge(-50) + 14,
        z: -50, yaw: Math.PI / 3, speed: animalSpecs[kind].run, phase: 0, travelled: 0, blocked: false };
      const rig = new AnimalRig(body, assets, 0);
      const geometry = createSandGeometry(2352);
      const material = new THREE.MeshBasicMaterial();
      const sand = new THREE.Mesh(geometry, material);
      const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
      for (let phase = 0; phase < Math.PI * 2; phase += 0.45) {
        body.phase = phase;
        rig.update(1 / 60, phase, true, false);
        for (const foot of rig.debug.feet.filter(foot => foot.planted)) {
          ray.ray.origin.set(foot.x, 6, foot.z);
          const hit = ray.intersectObject(sand)[0];
          expect(hit).toBeDefined();
          const sole = foot.y - (kind === 'camel' ? 0.005 : 0.045);
          expect(Math.abs(sole - hit.point.y)).toBeLessThan(0.055);
        }
      }
      geometry.dispose();
      material.dispose();
      assets.dispose();
    });
  }

  it('shares rigid geometry across reloaded animals instead of accumulating it', () => {
    const assets = new WorldAssets();
    vi.spyOn(assets, 'materialMaps').mockReturnValue({ color: new THREE.Texture(), height: new THREE.Texture() });
    const body: AnimalBody = { id: 'horse-0', kind: 'horse', name: 'Badal', x: 210, z: -50, yaw: 0, speed: 0, phase: 0, travelled: 0, blocked: false };
    const first = new AnimalRig(body, assets, 0);
    const count = assets.geometries.size;
    assets.disposeBatches(first.group);
    for (let i = 0; i < 6; i++) {
      const next = new AnimalRig(body, assets, 0);
      assets.disposeBatches(next.group);
      expect(assets.geometries.size).toBe(count);
    }
    assets.dispose();
  });
});
