import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyGeometry, GeometryBatch, mergeRigidMeshes, WorldAssets } from './geometry';
import { Nandi } from './Nandi';
import { RelicBag } from './RelicBag';
import { combHair, hairLock, HairWind } from './StoryFace';
import { Traveler } from './Traveler';

beforeEach(() => {
  const context = {
    fillRect() {}, strokeRect() {}, fillText() {}, beginPath() {}, ellipse() {}, fill() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: () => ({ width: 100 }),
  };
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
});
afterEach(() => vi.unstubAllGlobals());

describe('GeometryBatch', () => {
  it('carries both pickups from the palm into a fuller satchel and relaxes it when the bottle comes out', () => {
    const assets = new WorldAssets();
    const adi = new Traveler('street');
    const bag = new RelicBag(assets, false);
    adi.group.rotation.y = 0;
    adi.carryBag(bag.group);
    const leatherDepth = () => {
      bag.group.updateWorldMatrix(true, true);
      const bounds = new THREE.Box3();
      bag.group.traverseVisible(part => {
        if (part instanceof THREE.Mesh && part.morphTargetInfluences) bounds.expandByObject(part, true);
      });
      return bounds.max.z - bounds.min.z;
    };
    const empty = leatherDepth();
    let swordOnly = 0;
    for (const item of ['River talwar', 'Ship in a bottle']) {
      const sword = item === 'River talwar';
      bag.take(sword ? undefined : 'Interceptor');
      bag.pose(adi, 0.25);
      adi.update(0.25, 0, false, 0);
      bag.place(adi);
      const palm = adi.handPosition(new THREE.Vector3(), sword ? 'right' : 'left');
      const carried = bag.group.getObjectByName(item)!;
      expect(carried.getWorldPosition(new THREE.Vector3()).distanceTo(palm)).toBeLessThan(0.005);
      bag.pose(adi, bag.duration);
      adi.update(0, 0, false, 0);
      if (sword) {
        swordOnly = leatherDepth();
        expect(swordOnly).toBeGreaterThan(empty + 0.04);
      } else expect(leatherDepth()).toBeGreaterThan(swordOnly + 0.04);
    }
    bag.unpack();
    expect(leatherDepth()).toBeCloseTo(swordOnly);
    expect(bag.group.getObjectByName('Ship in a bottle')).toBeUndefined();
    adi.carryBag();
    bag.dispose();
    adi.dispose();
    assets.dispose();
  });

  it('keeps indexed locks and their root-to-tip wind weights when merging a head', () => {
    const assets = new WorldAssets();
    const head = new THREE.Group();
    const wind = new HairWind();
    const lock = hairLock(0.01, [0, 0.1, 0], [0.02, 0, 0], [0, -0.1, 0]);
    for (const [i, ink] of ['#ff0000', '#0000ff'].entries()) {
      const material = assets.material(ink);
      combHair(material, wind);
      const strand = new THREE.Mesh(lock, material);
      strand.position.x = i;
      head.add(strand);
    }
    mergeRigidMeshes(head, assets.geometries, assets.baker);
    expect(head.children).toHaveLength(1);
    const geometry = (head.children[0] as THREE.Mesh).geometry;
    const { position, uv, color } = geometry.attributes;
    const n = lock.attributes.position.count;
    expect(position.count).toBe(2 * n);
    expect(geometry.index!.getX(lock.index!.count)).toBe(n + lock.index!.getX(0));
    expect(position.getX(n) - position.getX(0)).toBeCloseTo(1);
    expect(uv.getY(n)).toBeCloseTo(0);
    expect(uv.getY(2 * n - 1)).toBe(-1);
    expect([color.getX(0), color.getZ(n)]).toEqual([1, 1]);
    lock.dispose();
    assets.dispose();
  });

  it('keeps the herd material through the cut to driving but gives the chase fresh poses', () => {
    const assets = new WorldAssets();
    const body = (herd: Nandi) => herd.group.children.find(mesh => mesh.castShadow) as THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>;
    const preview = new Nandi(assets);
    const first = body(preview);
    const disposed = vi.fn();
    first.material.addEventListener('dispose', disposed);
    preview.dispose();

    const chase = new Nandi(assets);
    expect(body(chase).material).toBe(first.material);
    expect(body(chase).instanceMatrix).not.toBe(first.instanceMatrix);
    chase.dispose();
    expect(disposed).not.toHaveBeenCalled();
    assets.dispose();
    expect(disposed).toHaveBeenCalledTimes(1);
  });

  it('places each part exactly where three.js would move it', () => {
    const assets = new WorldAssets();
    const material = new THREE.MeshStandardMaterial({ color: '#556677' });
    const batch = new GeometryBatch(assets);
    batch.add(assets.cylinder, material, 3, -2, 7, 0.4, 2.5, 0.7, 0.9, -0.3, 1.2);
    const [mesh] = batch.finish(new THREE.Group());

    const object = new THREE.Object3D();
    object.position.set(3, -2, 7);
    object.rotation.set(-0.3, 0.9, 1.2);
    object.scale.set(0.4, 2.5, 0.7);
    object.updateMatrix();
    const expected = copyGeometry(assets.cylinder).applyMatrix4(object.matrix);
    for (const name of ['position', 'normal', 'uv'] as const) {
      const got = Array.from(mesh.geometry.getAttribute(name).array);
      Array.from(expected.getAttribute(name).array).forEach((value, i) => expect(got[i]).toBeCloseTo(value, 6));
    }
    expect(Array.from(mesh.geometry.index!.array)).toEqual(Array.from(assets.cylinder.index!.array));
    assets.dispose();
  });

  it('bakes palette colours into byte colours on one shared material', () => {
    const assets = new WorldAssets();
    const red = assets.material('#ff0000');
    const blue = assets.material('#0000ff');
    const baked = assets.baker.resolve(red)!;
    const batch = new GeometryBatch(assets);
    batch.box(red, 0, 0, 0, 1, 1, 1);
    batch.box(blue, 2, 0, 0, 1, 1, 1);
    batch.box(baked, 4, 0, 0, 1, 1, 1);
    const meshes = batch.finish(new THREE.Group());

    expect(meshes).toHaveLength(1);
    expect(meshes[0].material).toBe(baked);
    const color = meshes[0].geometry.getAttribute('color');
    expect([color.itemSize, color.normalized, color.array.constructor]).toEqual([4, true, Uint8Array]);
    const box = assets.box.attributes.position.count;
    expect(Array.from(color.array.slice(0, 4))).toEqual([255, 0, 0, 255]);
    expect(Array.from(color.array.slice(box * 4, box * 4 + 4))).toEqual([0, 0, 255, 255]);
    // A part drawn with the baked material itself brings no colour, so it stays white.
    expect(Array.from(color.array.slice(box * 8, box * 8 + 4))).toEqual([255, 255, 255, 255]);
    expect(meshes[0].geometry.getAttribute('uv')).toBeUndefined();
    assets.dispose();
  });

  it('indexes unindexed parts that share a material with indexed ones', () => {
    const assets = new WorldAssets();
    const material = new THREE.MeshStandardMaterial({ color: '#556677' });
    const batch = new GeometryBatch(assets);
    batch.add(assets.pebble, material, 0, 0, 0);
    batch.box(material, 1, 0, 0, 1, 1, 1);
    const [mesh] = batch.finish(new THREE.Group());

    const pebble = assets.pebble.attributes.position.count;
    const index = Array.from(mesh.geometry.index!.array);
    expect(index).toHaveLength(pebble + assets.box.index!.count);
    expect(index.slice(0, pebble)).toEqual(Array.from({ length: pebble }, (_, i) => i));
    expect(index.slice(pebble)).toEqual(Array.from(assets.box.index!.array, i => i + pebble));
    expect(mesh.geometry.getAttribute('position').count).toBe(pebble + assets.box.attributes.position.count);
    assets.dispose();
  });

  it('tiles textured surfaces from where they stand, so neighbouring parts meet without a seam', () => {
    const assets = new WorldAssets();
    const stone = assets.material('#c2b280', 'stone');
    const batch = new GeometryBatch(assets);
    batch.box(stone, 0, 1, 0, 2, 2, 2);
    batch.box(stone, 2, 1, 0, 2, 2, 2);
    const [mesh] = batch.finish(new THREE.Group());

    const position = mesh.geometry.getAttribute('position');
    const normal = mesh.geometry.getAttribute('normal');
    const uv = mesh.geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(normal.getZ(i)) < 0.5) continue;
      expect(uv.getX(i)).toBeCloseTo(position.getX(i) / 3.4, 6);
      expect(uv.getY(i)).toBeCloseTo(position.getY(i) / 3.4, 6);
    }
    assets.dispose();
  });

  it('works out the bounds three.js would, so a new mesh costs its first frame nothing', () => {
    const assets = new WorldAssets();
    const stone = assets.material('#c2b280', 'stone');
    const glass = new THREE.MeshStandardMaterial({ color: '#88ccff', transparent: true, opacity: 0.5 });
    const batch = new GeometryBatch(assets);
    batch.box(stone, -4, 1, 2, 2, 3, 1, 0.4);
    batch.ball(stone, 6, 0.5, -3, 0.7, 1.4, 0.7);
    batch.line(glass, new THREE.Vector3(-2, 0, 0), new THREE.Vector3(3, 4, -5), 0.1);
    batch.add(assets.pebble, glass, 1, -2, 8, 0.6, 0.6, 0.6, 1, 2, 3);
    for (const mesh of batch.finish(new THREE.Group())) {
      const box = mesh.geometry.boundingBox!.clone();
      const sphere = mesh.geometry.boundingSphere!.clone();
      mesh.geometry.computeBoundingBox();
      mesh.geometry.computeBoundingSphere();
      expect(box.equals(mesh.geometry.boundingBox!)).toBe(true);
      expect(sphere.equals(mesh.geometry.boundingSphere!)).toBe(true);
    }
    assets.dispose();
  });
});
