import * as THREE from 'three';
import { RING_ROAD, roadYaw } from './edgeMath';
import { ROUTE_LENGTH, shoreX } from './ghatMath';
import { hitBlock, roadCenter } from './roadMath';
import type { CarMotion, RoadBlock } from './roadMath';
import type { WorldAssets } from './geometry';

interface Barricade extends RoadBlock {
  age: number;
  impulse: number;
}

const paint = [new THREE.Color('#9d572b'), new THREE.Color('#fc5918'), new THREE.Color('#fff4cf')];

/** One instanced batch for intact timber and the same planks in flight. */
export class RoadWorks {
  private readonly batch: THREE.InstancedMesh;
  private readonly pose = new THREE.Object3D();
  private readonly blocks: Barricade[] = [];
  private direction: 1 | -1 = 1;
  broken = 0;

  constructor(assets: WorldAssets, parent: THREE.Group) {
    this.batch = new THREE.InstancedMesh(assets.box, assets.material('#ffffff'), 96);
    this.batch.frustumCulled = false;
    this.batch.castShadow = true;
    this.batch.count = 0;
    this.batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parent.add(this.batch);
  }

  clear(): void {
    this.blocks.length = this.broken = this.batch.count = 0;
  }

  place(car: CarMotion, slalom?: readonly { z: number }[]): void {
    this.direction = car.direction;
    const add = (z: number, side: number) => {
      if (Math.abs(z - car.z) > 9) this.blocks.push({ z, offset: (slalom ? 2.04 : 3.26) * side,
        width: slalom ? 2.84 : 0.44, broken: false, age: 0, impulse: 0 });
    };
    if (slalom) slalom.forEach(({ z }, i) => add(z, i % 2 ? -1 : 1));
    else for (let z = -68, side = 1; z > -ROUTE_LENGTH; z -= 107, side *= -1) add(z, side);
  }

  step(car: CarMotion, dt: number): boolean {
    let crash = false;
    for (const block of this.blocks) {
      if (block.broken) block.age += dt;
      else if (hitBlock(car, block)) {
        block.impulse = Math.sign(car.speed) * Math.min(14, Math.abs(car.speed) * 0.45);
        this.broken++;
        crash = true;
      }
    }
    return crash;
  }

  draw(playerZ: number): void {
    if (!this.blocks.length) return;
    const p = this.pose;
    let index = 0;
    for (const block of this.blocks) {
      if (block.age > 2.2 || Math.abs(block.z - playerZ) > 210) continue;
      const t = block.age;
      const x = shoreX(block.z) + roadCenter(this.direction) + block.offset;
      const yaw = roadYaw(block.z, 1);
      const span = block.width;
      const wide = span > 1;
      const pieces = wide ? 5 : 1;
      const size = Math.max(0, Math.min(1, (2.2 - t) * 2.5));
      for (let i = -2; i < pieces * 2; i++) {
        const post = i < 0;
        const initial = post ? 0.46 : i < pieces ? 0.78 : 0.42;
        const dx = span * (post ? (i === -2 ? -0.39 : 0.39) : ((i % pieces + 0.5) / pieces - 0.5));
        const v = 2.6 + Math.sin(i * 8);
        const flight = Math.min(t, (v + Math.sqrt(v * v + 19.62 * initial)) / 9.81);
        const y = initial + v * flight - 4.905 * flight * flight;
        const along = this.direction * block.impulse * flight * (0.8 + 0.26 * Math.cos(i * 3));
        p.position.set(x + dx + Math.sin(i * 11.42) * flight, RING_ROAD.surface + Math.max(0.075, y),
          block.z + (post ? 0 : -0.11 * this.direction) - Math.sin(yaw) * dx + along);
        p.rotation.set(flight * (5 + i), yaw + flight * (i % 3 - 1) * 3, flight * (i % 2 ? 4 : -5));
        p.scale.set(post ? 0.1 : span / pieces, post ? 0.92 : 0.19, post ? 0.18 : 0.075).multiplyScalar(size);
        p.updateMatrix();
        this.batch.setMatrixAt(index, p.matrix);
        this.batch.setColorAt(index++, paint[post ? 0 : 1 + i % 2]);
      }
    }
    this.batch.count = index;
    this.batch.instanceMatrix.needsUpdate = true;
    if (this.batch.instanceColor) this.batch.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.batch.removeFromParent();
    this.batch.dispose();
  }
}
