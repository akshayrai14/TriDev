import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { B2 } from './B2';

describe('Bittu at the helm', () => {
  let bittu: B2, boat: THREE.Group, wheel: THREE.Group, palms: THREE.Object3D[];

  beforeEach(() => {
    const context = {
      setTransform() {}, fillRect() {}, beginPath() {}, ellipse() {}, fill() {}, stroke() {},
      save() {}, restore() {}, scale() {}, translate() {}, rotate() {}, clip() {},
      createRadialGradient: () => ({ addColorStop() {} }),
    };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    vi.stubGlobal('Path2D', class {});
    bittu = new B2({ color: new THREE.Texture(), height: new THREE.Texture() });
    palms = ['left', 'right'].map(side => bittu.group.getObjectByName(`Bittu ${side} palm`)!);
    boat = new THREE.Group();
    boat.position.set(13, 1, -28);
    boat.rotation.set(0.12, -1.4, -0.08);
    wheel = new THREE.Group();
    wheel.position.set(0, 0.86, -0.99);
    bittu.group.position.set(0, 0.55, -1.42);
    boat.add(wheel, bittu.group);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    bittu.dispose();
  });

  it('wraps both sides of the turning rim without the wheel passing through a palm', () => {
    for (const angle of [-0.55, 0, 0.55]) {
      wheel.rotation.z = angle;
      bittu.pilot(2 + angle, 0.5, wheel, false, 0, 4);
      boat.updateMatrixWorld(true);
      for (const hand of palms) {
        const p = wheel.worldToLocal(hand.getWorldPosition(new THREE.Vector3()));
        expect(Math.abs(p.y)).toBeLessThan(0.002);
        let near = Infinity, far = Infinity;
        hand.traverse(part => {
          if (!(part instanceof THREE.Mesh)) return;
          const toWheel = wheel.matrixWorld.clone().invert().multiply(part.matrixWorld);
          const vertices = part.geometry.attributes.position;
          for (let i = 0; i < vertices.count; i++) {
            p.fromBufferAttribute(vertices, i).applyMatrix4(toWheel);
            const gap = Math.hypot(Math.hypot(p.x, p.y) - 0.205, p.z) - 0.016;
            if (p.z < 0) near = Math.min(near, gap);
            else far = Math.min(far, gap);
          }
        });
        expect(Math.min(near, far)).toBeGreaterThan(-0.004);
        expect(Math.max(near, far)).toBeLessThan(0.003);
      }
    }
  });

  it('restores the open hand for the key even when seeking straight from a turn', () => {
    const handoff = () => {
      bittu.faceToFace(3, 0.3, new THREE.Vector3(12, 2, -29), false, 1, 0);
      boat.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(palms[0], true);
    };
    const expected = handoff();
    wheel.rotation.z = 0.53;
    bittu.pilot(1, 0, wheel, true, 0, 1);
    expect(handoff()).toEqual(expected);
    expect(expected.containsPoint(bittu.openPalm(new THREE.Vector3()))).toBe(true);
  });
});
