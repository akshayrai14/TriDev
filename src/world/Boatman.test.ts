import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BoatmanLibrary, rowingMotion } from './Boatman';
import { BOATMAN_SEAT, PASSENGER_SEAT } from './boatMath';
import { Traveler } from './Traveler';

describe('a boatman present before boarding', () => {
  it('has a volumetric face, separate fingers, articulated limbs and a seated distant model', () => {
    const library = new BoatmanLibrary();
    const rower = library.create('Mohan');
    let vertices = 0;
    rower.group.traverse(item => {
      if (item instanceof THREE.Mesh) vertices += item.geometry.attributes.position.count;
    });
    expect(vertices).toBeGreaterThan(12000);
    expect(rower.group.getObjectByName('head')).toBeDefined();
    expect(rower.group.getObjectByName('left-hand')).toBeDefined();
    expect(rower.debug.seated).toBe(true);
    rower.setDetailed(false);
    expect(rower.group.children.filter(child => child.visible)).toHaveLength(1);
    expect(new THREE.Box3().setFromObject(rower.group).getSize(new THREE.Vector3()).z).toBeGreaterThan(0.6);
    library.dispose();
  });

  it('keeps hands on the real handles and both arm lengths intact throughout a complete rowing stroke', () => {
    const library = new BoatmanLibrary();
    const rower = library.create('Mohan');
    const boat = new THREE.Group();
    boat.position.set(32, 0.11, -72);
    boat.rotation.set(0.02, 1.1, 0.03);
    rower.group.position.copy(BOATMAN_SEAT);
    rower.group.rotation.y = Math.PI;
    boat.add(rower.group);
    const oars = [-1, 1].map(side => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.96, 0.76, 1.08);
      boat.add(pivot);
      return { side, pivot };
    });
    for (let i = 0; i <= 100; i++) {
      const phase = i / 100 * Math.PI * 2;
      const motion = rowingMotion(phase, 1);
      for (const { side, pivot } of oars) pivot.rotation.set(0, -side * motion.sweep, side * motion.dip);
      boat.updateMatrixWorld(true);
      const grips = [...oars].reverse().map(({ side, pivot }) => {
        const position = pivot.localToWorld(new THREE.Vector3(-side * 0.78, 0, 0));
        const direction = pivot.localToWorld(new THREE.Vector3(-side * 1.3, 0, 0)).sub(position).normalize();
        return { position, direction };
      });
      rower.update(phase, phase, 1, grips, null);
      expect(rower.debug.armReachError).toBeLessThan(0.001);
      rower.debug.hands.forEach((hand, j) => {
        expect(new THREE.Vector3().fromArray(hand).distanceTo(grips[j].position)).toBeLessThan(0.00001);
      });
    }
    library.dispose();
  });

  it('seats the captain on the bench with feet on the planks, then restores his walking stance', () => {
    const traveler = new Traveler();
    traveler.setSeated(1);
    traveler.update(0.1, 0, false, 0);
    traveler.group.position.copy(PASSENGER_SEAT);
    const seated = new THREE.Box3().setFromObject(traveler.group, true);
    expect(seated.min.y).toBeGreaterThan(0.07);
    expect(seated.min.y).toBeLessThan(0.11);
    expect(seated.max.y).toBeLessThan(1.5);
    traveler.setSeated(0);
    traveler.group.position.set(0, 0, 0);
    traveler.update(0.1, 0, false, 0);
    const standing = new THREE.Box3().setFromObject(traveler.group);
    expect(standing.min.y).toBeGreaterThan(0);
    expect(standing.max.y).toBeGreaterThan(1.6);
    traveler.dispose();
  });
});
