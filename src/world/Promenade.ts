import * as THREE from 'three';
import { GeometryBatch } from './geometry';
import type { WorldAssets } from './geometry';
import { blocksBody, insideSolid, PLAYER_RADIUS, RIVER_EDGE, shoreX } from './ghatMath';
import type { Solid } from './ghatMath';
import { isDryLand, landHeight, landRegion } from './landMath';
import { seededRandom } from './math';

/** A short home beat and an evasive step, both constrained by the same scenery as the player. */
export class Passerby {
  readonly solid: Solid;
  readonly onSand: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  stride = 0;
  pace = 0;
  alert = 0;
  private wait = 0;
  private goalX: number;
  private goalZ: number;
  private readonly random: () => number;
  private readonly radius: number;
  private readonly height: number;

  constructor(private homeX: number, private homeZ: number, yaw: number, readonly dog: boolean, seed: number) {
    this.random = seededRandom(seed);
    this.x = this.goalX = homeX;
    this.z = this.goalZ = homeZ;
    this.onSand = landRegion(homeX, homeZ) === 'sand';
    this.y = landHeight(homeX, homeZ);
    this.yaw = yaw;
    this.radius = dog ? 0.41 : 0.24;
    this.height = dog ? 0.74 : 1.68;
    this.solid = {
      minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0,
      impact: (x, z, speed) => this.yieldTo(x, z, speed),
    };
    this.bounds();
    this.wait = this.random() * 0.65;
    if (this.onSand) {
      this.goalX += Math.sin(yaw) * 1.25;
      this.goalZ += Math.cos(yaw) * 1.25;
    }
  }

  private bounds(): void {
    const box = this.solid;
    box.minX = this.x - this.radius;
    box.maxX = this.x + this.radius;
    box.minZ = this.z - this.radius;
    box.maxZ = this.z + this.radius;
    box.minY = this.y;
    box.maxY = this.y + this.height;
  }

  private yieldTo(x: number, z: number, speed: number): void {
    if (this.alert > 0.45) return;
    const dx = this.x - x, dz = this.z - z;
    const side = this.random() < 0.5 ? -1 : 1;
    const distance = (this.dog ? 1.6 : 0.85) + Math.min(1, speed / 8) * 0.65;
    const angle = Math.atan2(dx, dz) + side * 0.88;
    this.goalX = this.x + Math.sin(angle) * distance;
    this.goalZ = this.z + Math.cos(angle) * distance;
    this.wait = 0.09;
    this.alert = 1.35;
  }

  advance(dt: number, player: THREE.Vector3, solids: readonly Solid[], bikes: readonly Solid[]): void {
    if (dt <= 0) return;
    this.alert = Math.max(0, this.alert - dt);
    this.wait = Math.max(0, this.wait - dt);
    const dx = this.goalX - this.x, dz = this.goalZ - this.z;
    const gap = Math.hypot(dx, dz);
    let moved = 0;
    if (!this.wait && gap < 0.05) {
      this.goalX = this.homeX + (this.random() - 0.5) * (this.dog ? 1.2 : 0.8);
      this.goalZ = this.homeZ + (this.random() - 0.5) * (this.dog ? 6 : 1.5);
      this.wait = this.random() * (this.dog ? 1.2 : 3);
    } else if (!this.wait) {
      const stride = Math.min(gap, dt * (this.alert ? this.dog ? 3.25 : 1.75 : this.dog ? 1.05 : 0.58));
      const heading = Math.atan2(dx, dz);
      for (const turn of [0, 0.86, -0.86, 1.57, -1.57]) {
        const yaw = heading + turn;
        const x = this.x + Math.sin(yaw) * stride, z = this.z + Math.cos(yaw) * stride;
        const y = landHeight(x, z);
        if (Math.abs(y - this.y) > 0.21 || Math.abs(z - this.homeZ) > 3.8 || Math.abs(x - this.homeX) > 2.5) continue;
        const local = x - shoreX(z);
        if (this.onSand ? !isDryLand(x, z, this.radius) : local < 0.46 || local > RIVER_EDGE - 0.8) continue;
        const radius = this.radius + PLAYER_RADIUS;
        if (Math.abs(player.y - y) < 1.7 && Math.abs(x - player.x) < radius && Math.abs(z - player.z) < radius
          && Math.hypot(x - player.x, z - player.z) <= Math.hypot(this.x - player.x, this.z - player.z)) continue;
        const blocks = (s: Solid) => s !== this.solid && insideSolid(x, z, s, this.radius) && blocksBody(s, y, this.height);
        if (solids.some(blocks) || bikes.some(blocks)) continue;
        this.x = x;
        this.y = y;
        this.z = z;
        this.bounds();
        const angle = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
        this.yaw += angle * (1 - Math.exp(-dt * (this.alert ? 16 : 9)));
        moved = stride;
        break;
      }
      if (!moved) {
        this.goalX = this.x;
        this.goalZ = this.z;
      }
    }
    this.stride += moved * (this.dog ? 7.6 : 5.3);
    this.pace = THREE.MathUtils.damp(this.pace, Math.min(1, moved / dt), 14, dt);
  }
}

export class GhatDog {
  readonly root = new THREE.Group();
  private head = new THREE.Group();
  private tail = new THREE.Group();
  private legs: THREE.Group[] = [];

  constructor(assets: WorldAssets, readonly body: Passerby) {
    const coat = assets.material('#ae693a'), chest = assets.material('#efd7ae');
    const dark = assets.material('#2c221f'), shade = assets.material('#814529');
    const part = (parent: THREE.Group, key: string, paint: (batch: GeometryBatch) => void) => {
      const meshes = assets.sharedModel('street-dog:' + key, () => {
        const batch = new GeometryBatch(assets);
        paint(batch);
        return batch.finish(new THREE.Group());
      });
      for (const mesh of meshes) parent.add(mesh.clone());
    };
    this.root.name = 'A street dog by the steps';
    part(this.root, 'body', b => {
      b.ball(coat, 0, 0.39, 0, 0.134, 0.141, 0.348);
      b.ball(chest, 0, 0.363, 0.186, 0.127, 0.157, 0.149);
      b.add(assets.sphere, coat, 0, 0.49, 0.235, 0.124, 0.193, 0.128, 0, 0.47);
      b.ball(shade, 0, 0.459, -0.067, 0.12, 0.085, 0.213);
    });
    this.head.position.set(0, 0.627, 0.33);
    this.tail.position.set(0, 0.442, -0.304);
    this.root.add(this.head, this.tail);
    part(this.head, 'head', b => {
      b.ball(coat, 0, 0, 0, 0.123, 0.125, 0.133);
      b.ball(chest, 0, -0.041, 0.105, 0.075, 0.063, 0.116);
      b.ball(dark, 0, -0.015, 0.207, 0.042, 0.031, 0.03);
      for (const side of [-1, 1]) {
        b.add(assets.cone, shade, side * 0.085, 0.111, -0.032, 0.064, 0.19, 0.052, 0, -0.14, -side * 0.24);
        b.ball(dark, side * 0.068, 0.028, 0.102, 0.018, 0.02, 0.015);
        b.ball(chest, side * 0.065, 0.035, 0.115, 0.005);
      }
    });
    part(this.tail, 'tail', b => {
      const a = new THREE.Vector3(0, 0.1, -0.175), c = new THREE.Vector3(0, 0.207, -0.185);
      b.line(coat, new THREE.Vector3(), a, 0.034);
      b.line(coat, a, c, 0.026);
      b.line(chest, c, new THREE.Vector3(0, 0.252, -0.12), 0.023);
    });
    for (const front of [1, -1]) for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.087, 0.383, front * 0.209);
      part(leg, 'leg' + front, b => {
        b.ball(coat, 0, -0.068, 0, 0.054, 0.137, front > 0 ? 0.056 : 0.081);
        b.line(coat, new THREE.Vector3(0, -0.13, 0), new THREE.Vector3(0, -0.29, -0.02), 0.035);
        b.cylinder(chest, 0, -0.319, -0.02, 0.03, 0.082);
        b.ball(chest, 0, -0.353, 0.006, 0.041, 0.033, 0.065);
      });
      this.root.add(leg);
      this.legs.push(leg);
    }
  }

  pose(time: number, center: number, player: THREE.Vector3): void {
    const { x, y, z, yaw, stride, pace, alert } = this.body;
    this.root.position.set(x, y + pace * Math.abs(Math.sin(stride)) * 0.015, z - center);
    this.root.rotation.y = yaw;
    const nearby = Math.hypot(x - player.x, z - player.z) < 4;
    const gaze = Math.atan2(player.x - x, player.z - z) - yaw;
    this.head.rotation.y = nearby ? Math.sin(gaze) * 0.62 : 0.17 * Math.sin(time * 1.46);
    this.head.rotation.x = alert ? -0.18 : (1 - pace) * (nearby ? -0.24 : 0.32 + Math.sin(time * 2.2) * 0.17);
    this.tail.rotation.y = Math.sin(time * (nearby ? 12 : 6)) * (nearby ? 0.78 : 0.37);
    for (let i = 0; i < this.legs.length; i++) {
      const beat = stride + (i === 1 || i === 2 ? Math.PI : 0);
      const leg = this.legs[i];
      leg.rotation.x = Math.sin(beat) * pace * (alert ? 0.63 : 0.38);
      leg.position.y = 0.383 * Math.cos(leg.rotation.x) + Math.max(0, Math.cos(beat)) * 0.063 * pace;
    }
  }
}
