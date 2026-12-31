import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FOOT_OFFSET } from './landMath';
import { CHAI_STALL, CUP_GRIP, STALL_HAND_OFFSET, STALL_REACH } from './stallMath';
import { Traveler } from './Traveler';
import { REFLECTED_LAYER } from './riverMirror';
import { Whirlpool } from './Whirlpool';
import { RIDER_PALM } from './bikeMath';
import type { OutfitId } from './Traveler';

const shownMeshes = (traveler: Traveler) => {
  const meshes: THREE.Mesh[] = [];
  traveler.group.traverseVisible(item => { if (item instanceof THREE.Mesh) meshes.push(item); });
  return meshes;
};

describe('Aarav, the walking character', () => {
  it('is a complete volumetric figure with ground-level feet in every outfit', () => {
    const traveler = new Traveler();
    expect(traveler.outfit).toBe('traveler');
    expect(traveler.group.name).toContain('Aarav');
    for (const [id, word] of [['traveler', 'exploring'], ['street', 'streetwear'], ['weaver', 'weaver'],
      ['racer', 'racer'], ['captain', 'captain'], ['prince', 'prince']] as [OutfitId, string][]) {
      traveler.setOutfit(id);
      expect(traveler.group.name).toContain(word);
      traveler.group.updateMatrixWorld(true);
      const bounds = new THREE.Box3();
      const meshes = shownMeshes(traveler);
      for (const mesh of meshes) bounds.expandByObject(mesh);
      expect(bounds.min.y).toBeGreaterThanOrEqual(0);
      expect(bounds.min.y).toBeLessThan(0.03);
      expect(bounds.max.y).toBeGreaterThan(1.55);
      expect(bounds.max.y).toBeLessThan(1.9);
      expect(bounds.max.z - bounds.min.z).toBeGreaterThan(0.3);
      for (const item of meshes) {
        expect(item.geometry.attributes.position.count).toBeGreaterThan(12);
        expect(Array.from(item.geometry.attributes.position.array).every(Number.isFinite)).toBe(true);
      }
      expect(meshes.length).toBeGreaterThan(15);
      expect(meshes.length).toBeLessThan(60);
    }
    traveler.dispose();
  });

  it('changes character on the same skeleton, keeping the pose, the wet clothes and what is in hand', () => {
    const traveler = new Traveler();
    const bottle = new THREE.Group();
    traveler.setProp(bottle);
    traveler.setWet(1, 0.5);
    traveler.setAction('bottle', 'bottle', 1, 1);
    traveler.update(1 / 60, 0, false, 0);
    const traveling = shownMeshes(traveler);
    traveler.setOutfit('captain');
    traveler.update(1 / 60, 0, false, 0);
    const captain = shownMeshes(traveler);
    // Nothing of one outfit shows through the other; the bones and the bottle are shared.
    expect(captain.some(mesh => traveling.includes(mesh))).toBe(false);
    expect(bottle.parent?.name).toBe('ForearmRight');
    expect(traveler.pose.arms[1]).toBeCloseTo(-1.3, 2);
    expect(traveler.wetness).toEqual({ legs: 1, body: 0.5 });
    const boot = captain.find(mesh => mesh.parent?.name === 'KneeLeft (captain)' && (mesh.material as THREE.MeshStandardMaterial).color.r < 0.1);
    expect(boot).toBeDefined();
    // Built once: changing back and forth reuses the same meshes.
    traveler.setOutfit('traveler');
    traveler.setOutfit('captain');
    expect(shownMeshes(traveler)).toEqual(captain);
    // The glow of a transformation lights only the figure being shown and is gone from the one taken off.
    traveler.setGlow(1);
    const lit = (mesh: THREE.Mesh) => (mesh.material as THREE.MeshStandardMaterial).emissive.r > 0.5;
    expect(captain.every(lit)).toBe(true);
    traveler.setOutfit('prince');
    expect(captain.some(lit)).toBe(false);
    expect(shownMeshes(traveler).every(lit)).toBe(true);
    traveler.setGlow(0);
    expect(shownMeshes(traveler).some(lit)).toBe(false);
    expect(() => traveler.setGlow(NaN)).toThrow(/finite/);
    traveler.dispose();
  });

  it('keeps the full figure visible when dressing on the ladder or at the submerged helm', () => {
    const adi = new Traveler('racer');
    adi.setLayer(REFLECTED_LAYER, true);
    adi.setOutfit('weaver');
    expect(shownMeshes(adi).every(part => part.layers.isEnabled(REFLECTED_LAYER))).toBe(true);
    adi.setLayer(Whirlpool.layer, true);
    adi.setOutfit('captain');
    adi.setLayer(REFLECTED_LAYER, false);
    for (const id of ['captain', 'racer'] as const) {
      adi.setOutfit(id);
      expect(shownMeshes(adi).every(part => part.layers.isEnabled(0) && part.layers.isEnabled(Whirlpool.layer)
        && !part.layers.isEnabled(REFLECTED_LAYER))).toBe(true);
    }
    adi.dispose();
  });

  it('keeps both palms on a turning wheel as the boat pitches and rolls', () => {
    const traveler = new Traveler();
    traveler.setSeated(1);
    traveler.group.position.set(43, -0.3, -75);
    traveler.group.rotation.set(0.18, 1.1, -0.12);
    for (const turn of [-0.55, 0, 0.55]) {
      const hands = [-1, 1].map(side => new THREE.Vector3(
        side * Math.cos(turn) * 0.205, 1.16 + side * Math.sin(turn) * 0.205, 0.43));
      traveler.seatedReach(hands[0], hands[1], 0.09, -0.06);
      traveler.update(1 / 60, 0, false, 2);
      hands.forEach((hand, i) => {
        const arm = traveler.group.getObjectByName(i ? 'ForearmRight' : 'ForearmLeft')!;
        const palm = arm.localToWorld(new THREE.Vector3().copy(RIDER_PALM));
        expect(palm.distanceTo(traveler.group.localToWorld(hand))).toBeLessThan(0.005);
      });
    }
    traveler.dispose();
  });

  it('joins the fingertips in front of the chest and bows without stepping for darshan', () => {
    const adi = new Traveler();
    const wrists = ['WristLeft', 'WristRight'].map(name => adi.group.getObjectByName(name)!);
    const torso = adi.group.getObjectByName('Torso')!;
    const foot = adi.group.getObjectByName('AnkleRight')!;
    const planted = foot.getWorldPosition(new THREE.Vector3());
    for (const weight of [0, 0.25, 0.5, 0.75, 1]) {
      adi.setAction('darshan', 'darshan', 1, weight);
      adi.update(1 / 60, 0, false, weight);
      expect(foot.getWorldPosition(new THREE.Vector3()).distanceTo(planted)).toBeLessThan(0.001);
    }
    const tips = wrists.map((wrist, i) => torso.worldToLocal(wrist.localToWorld(new THREE.Vector3(i ? -0.027 : 0.027, -0.094, 0.012))));
    expect(tips[0].distanceTo(tips[1])).toBeLessThan(0.005);
    expect(tips[0].y).toBeGreaterThan(0.35);
    expect(tips[0].z).toBeGreaterThan(0.16);
    expect(adi.pose.headPitch).toBeGreaterThan(0.15);
    adi.clearAction();
    adi.update(1 / 60, 0, false, 1.1);
    expect(wrists.every(wrist => wrist.quaternion.w === 1)).toBe(true);
    adi.dispose();
  });

  it('keeps both soles planted while bracing and casting from either hand on the carpet', () => {
    const adi = new Traveler('prince');
    adi.group.position.y = FOOT_OFFSET;
    const feet = ['AnkleLeft', 'AnkleRight'].map(name => adi.group.getObjectByName(name)!);
    const sole = new THREE.Box3();
    adi.rideCarpet(0, 0, 0);
    const planted = feet.map(foot => foot.getWorldPosition(new THREE.Vector3()));
    for (const action of ['crouch', 'castLeft', 'castRight'] as const) {
      for (const mix of [0, 0.25, 0.5, 0.75, 1]) {
        adi.rideCarpet(1 / 60, mix, 0, action, mix);
        feet.forEach((foot, index) => {
          expect(foot.getWorldPosition(new THREE.Vector3()).distanceTo(planted[index])).toBeLessThan(0.003);
          expect(Math.abs(sole.setFromObject(foot, true).min.y)).toBeLessThan(0.004);
        });
      }
      if (action === 'crouch') continue;
      const left = action === 'castLeft';
      const palm = adi.group.worldToLocal(adi.handPosition(new THREE.Vector3(), left ? 'left' : 'right'));
      expect(palm.y).toBeGreaterThan(1.2);
      expect(palm.z).toBeGreaterThan(0.35);
      expect(left ? -palm.x : palm.x).toBeGreaterThan(0.3);
    }
    adi.dispose();
  });

  it('anchors the bow and string to the two hands through a bank, then lets the drawing hand follow through', () => {
    const adi = new Traveler('prince');
    const bow = new THREE.Group(), rest = new THREE.Vector3(0.03, 0.056, -0.22);
    adi.group.position.set(38, 1.15, -35);
    adi.group.rotation.set(0, -Math.PI / 2, -0.24);
    adi.rideCarpet(0, 0, 0.24, 'throw', 1);
    const throwingHand = adi.handPosition(new THREE.Vector3());
    adi.rideCarpet(0, 0, 0.24);
    const target = new THREE.Vector3(26, 4.2, -30);
    const bone = (name: string) => adi.group.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
    const planted = bone('AnkleLeft');
    adi.takeBow(bow, new THREE.Group());
    for (const [lift, draw, follow, hurt, fall] of [
      [0, 0, 0, 0, 0], [0.8, 0.3, 0, 0, 0], [1, 1, 0, 0, 0], [1, 1, 1, 0, 0], [0, 0, 0, 1, 0], [0, 0, 0, 0, 1],
    ]) {
      const length = adi.bowPose(0, 0.24, bow, rest, target, lift, draw, follow, hurt, fall);
      const nock = bow.localToWorld(rest.clone().setZ(-length));
      const grip = bow.getWorldPosition(new THREE.Vector3());
      expect(adi.handPosition(new THREE.Vector3(), 'left').distanceTo(grip)).toBeLessThan(0.001);
      const gap = adi.handPosition(new THREE.Vector3()).distanceTo(nock);
      if (follow) expect(gap).toBeGreaterThan(0.12);
      else expect(gap).toBeLessThan(0.001);
      expect(bone('AnkleLeft').distanceTo(planted)).toBeLessThan(0.003);
      if (draw === 1 && !follow) {
        expect(nock.distanceTo(bone('Head'))).toBeLessThan(0.17);
        expect(bone('WristLeft').distanceTo(bone('ArmLeft'))).toBeGreaterThan(0.445);
        const ray = new THREE.Ray(nock, bow.getWorldDirection(new THREE.Vector3()));
        expect(ray.distanceToPoint(target)).toBeLessThan(0.001);
      }
    }
    adi.rideCarpet(0, 0, 0.24, 'throw', 1);
    expect(adi.handPosition(new THREE.Vector3()).distanceTo(throwingHand)).toBeLessThan(0.001);
    adi.dispose();
  });

  it('takes a whole-body rig pose from outside and hands it back to the walk', () => {
    const traveler = new Traveler();
    const rig = {
      lean: 0.3, headX: 0.1, armX: [-1.1, -1.2], armY: [0.1, -0.1], armZ: [-0.14, 0.14], forearm: [-0.9, -0.8],
      legX: [-1.2, -0.4], legZ: [-0.08, 0.08], knee: [1.6, 0.7],
    } as const;
    traveler.setRig(rig);
    for (let frame = 0; frame < 30; frame++) traveler.update(1 / 60, 1, false, frame / 60);
    const [legLeft, legRight] = traveler.pose.legs;
    const [kneeLeft, kneeRight] = traveler.pose.knees;
    expect(legLeft).toBeCloseTo(-1.2, 6);
    expect(legRight).toBeCloseTo(-0.4, 6);
    expect(kneeLeft).toBeCloseTo(1.6, 6);
    expect(kneeRight).toBeCloseTo(0.7, 6);
    expect(traveler.pose.lean).toBeCloseTo(0.3);
    traveler.setRig(null);
    for (let frame = 0; frame < 30; frame++) traveler.update(1 / 60, 1, false, frame / 60);
    expect(traveler.pose.legs[0]).not.toBeCloseTo(-1.2, 1);
    traveler.dispose();
  });

  it('keeps articulated limbs finite during walking, jogging and climbing', () => {
    const traveler = new Traveler();
    for (let frame = 0; frame < 240; frame++) {
      traveler.update(1 / 60, frame < 180 ? 1 : 0, frame > 90, frame / 60, frame < 50 ? 1 : -0.2);
    }
    traveler.group.updateMatrixWorld(true);
    traveler.group.traverse(item => {
      expect(item.matrixWorld.elements.every(Number.isFinite)).toBe(true);
    });
    traveler.dispose();
  });

  it.each([false, true])('plants alternating shoes without sliding or cycling through a wall (running: %s)', running => {
    const adi = new Traveler();
    adi.group.rotation.y = 0;
    const feet = ['AnkleLeft', 'AnkleRight'].map(name => adi.group.getObjectByName(name)!);
    const sole = new THREE.Box3();
    const ankle = new THREE.Vector3();
    const stride = running ? 0.065 : 0.035;
    const contacts: number[] = [];
    const planted: (number | null)[] = [null, null];
    for (let i = 0; i < 150; i++) {
      adi.group.position.z += stride;
      adi.update(1 / 120, 1, running, i / 120, 0, stride);
      if (i < 70) continue;
      adi.group.updateMatrixWorld(true);
      feet.forEach((foot, index) => {
        const floor = sole.setFromObject(foot, true).min.y;
        expect(floor).toBeGreaterThan(-0.002);
        if (floor > 0.003) { planted[index] = null; return; }
        const z = foot.getWorldPosition(ankle).z;
        if (planted[index] === null) {
          planted[index] = z;
          contacts.push(index);
        }
        expect(Math.abs(z - planted[index]!)).toBeLessThan(0.005);
      });
    }
    expect(contacts.slice(0, 2).sort()).toEqual([0, 1]);
    const last = adi.stepPhase;
    adi.update(1 / 60, 1, running, 1.3, 0, 0);
    for (let i = 0; i < 45; i++) adi.update(1 / 60, 0, running, 1.4 + i / 60, 0, 0);
    expect(adi.stepPhase).toBe(last);
    expect(adi.pose.stride).toBeLessThan(0.001);
    adi.dispose();
  });

  it('distinguishes jumping, straddling an animal, and sitting on a boat bench', () => {
    const traveler = new Traveler();
    traveler.setAirborne(true, 4);
    traveler.update(0.1, 1, false, 0);
    expect(traveler.pose.airborne).toBe(1);
    expect(traveler.pose.knees[0]).toBeGreaterThan(0.7);
    traveler.setAirborne(false);
    traveler.setSaddle(1);
    traveler.update(0.1, 0, false, 0);
    expect(traveler.pose.legSplay[0]).toBeLessThan(-0.5);
    expect(traveler.pose.legSplay[1]).toBeGreaterThan(0.5);
    expect(traveler.pose.seated).toBe(0);
    traveler.setSaddle(0);
    traveler.setSeated(1);
    traveler.update(0.1, 0, false, 0);
    expect(traveler.pose.legSplay).toEqual([-0, 0]);
    expect(traveler.pose.legs[0]).toBeCloseTo(-Math.PI / 2 + 0.04);
    expect(() => traveler.setSaddle(NaN)).toThrow(/finite/);
    traveler.dispose();
  });

  it('throws overarm, climbs hand over hand and takes the wheel, keeping the free arm walking', () => {
    const traveler = new Traveler();
    const sequences = [['bottle', 'windup'], ['windup', 'throw'], ['ropeA', 'ropeB'], ['ropeB', 'helm'], ['lookUp', 'lookUp']] as const;
    for (const [from, to] of sequences) {
      for (let i = 0; i <= 10; i++) {
        traveler.setAction(from, to, i / 10, 1);
        traveler.update(1 / 60, 0.5, false, i / 60);
      }
    }
    traveler.group.updateMatrixWorld(true);
    traveler.group.traverse(item => expect(item.matrixWorld.elements.every(Number.isFinite)).toBe(true));
    // The bottle only claims the right arm; the left keeps swinging with the stride.
    const swings: number[] = [];
    for (let frame = 0; frame < 60; frame++) {
      traveler.setAction('bottle', 'bottle', 1, 1);
      traveler.update(1 / 60, 1, false, frame / 60);
      swings.push(traveler.pose.arms[0]);
    }
    expect(Math.max(...swings) - Math.min(...swings)).toBeGreaterThan(0.3);
    expect(traveler.pose.arms[1]).toBeCloseTo(-1.3, 2);
    const bottle = new THREE.Group();
    traveler.setProp(bottle);
    expect(bottle.parent?.name).toBe('ForearmRight');
    traveler.setProp(null);
    expect(bottle.parent).toBeNull();
    traveler.dispose();
  });

  it('reaches over a stall counter and closes the hand on the cup without passing through the top', () => {
    const traveler = new Traveler();
    const hand = new THREE.Vector3();
    const counterTop = CHAI_STALL.top + 0.002 - FOOT_OFFSET;
    // GhatWorld.stall(): the top slab runs out to x + 1.105, in front of both hand-off points.
    const slabFront = 1.105;
    const reach = (mix: number, weight: number) => {
      // Settled, as it is in play where the blend moves a little each frame.
      for (let frame = 0; frame < 30; frame++) {
        traveler.setAction('hold', 'offer', mix, weight);
        traveler.update(1 / 60, 0, false, 0);
      }
      traveler.group.worldToLocal(traveler.handPosition(hand));
      return { forward: hand.z, side: hand.x, above: hand.y - counterTop };
    };
    const grip = reach(1, 1);
    expect(grip.forward).toBeCloseTo(STALL_REACH, 2);
    expect(grip.side).toBeCloseTo(STALL_HAND_OFFSET, 2);
    expect(grip.above).toBeCloseTo(CUP_GRIP, 2);
    for (const handOff of [CHAI_STALL.counter, CHAI_STALL.plate]) {
      const edge = STALL_REACH - (slabFront - handOff.x);
      for (let i = 0; i <= 20; i++) {
        // Raising the hand while the order is finished, then reaching out and down onto it.
        for (const at of [reach(0, i / 20), reach(i / 20, 1)]) {
          if (at.forward > edge) expect(at.above).toBeGreaterThan(0.02);
        }
      }
    }
    traveler.dispose();
  });
});
