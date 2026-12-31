import * as THREE from 'three';
import { AnimalRig } from './AnimalRig';
import { advanceAnimal, animalSolids, nearestAnimal, sandCamps } from './animalMath';
import type { AnimalBody, AnimalId, AnimalInput, AnimalKind } from './animalMath';
import { GeometryBatch, WorldAssets } from './geometry';
import type { Solid } from './ghatMath';
import { sandEdge, sandHeight } from './waterMath';
import { seededRandom } from './math';

export interface AnimalActor {
  body: AnimalBody; far: THREE.Group; rig: AnimalRig | null; variant: number;
  stepAside: number;
}
interface Camp { root: THREE.Group; z: number; solids: Solid[] }

export class AnimalFleet {
  readonly group = new THREE.Group();
  readonly actors: AnimalActor[] = [];
  landing: readonly Solid[] = [];
  private camps: Camp[] = [];
  private trails: Record<AnimalKind, THREE.InstancedMesh>;
  private trailIndex: Record<AnimalKind, number> = { horse: 0, camel: 0 };
  private trailTravel = 0;
  private dummy = new THREE.Object3D();

  constructor(private assets: WorldAssets) {
    this.group.name = 'Opposite-bank camps, horses and camels';
    const random = seededRandom(8451);
    const names = {
      horse: ['Badal', 'Bijli', 'Tara', 'Chandan', 'Sitara'],
      camel: ['Kesar', 'Moti', 'Sultan', 'Champa', 'Sona'],
    };
    for (const [index, { z }] of sandCamps.entries()) {
      this.camps.push(this.buildCamp(z, index));
      for (const kind of ['horse', 'camel'] as const) {
        const az = z + (kind === 'horse' ? 12 : -5) + (index ? (random() - 0.5) * 10 : 0);
        const body: AnimalBody = {
          id: `${kind}-${index}`, kind, name: names[kind][index % names[kind].length],
          x: sandEdge(az) + (kind === 'horse' ? 18 : 24) + (index ? random() * 4 : 0),
          z: az, yaw: kind === 'horse' ? Math.PI - 0.25 : -Math.PI + 0.30,
          speed: 0, phase: random() * Math.PI * 2, travelled: 0, blocked: false,
        };
        const far = this.silhouette(kind);
        this.group.add(far);
        this.actors.push({ body, far, rig: null, variant: index % 3, stepAside: 0 });
      }
    }
    const material = new THREE.MeshStandardMaterial({ color: '#897651', transparent: true, opacity: 0.30, depthWrite: false, roughness: 1 });
    assets.materials.add(material);
    this.trails = {
      horse: new THREE.InstancedMesh(assets.ring, material, 160),
      camel: new THREE.InstancedMesh(assets.sphere, material, 160),
    };
    for (const mesh of Object.values(this.trails)) {
      mesh.name = 'A finite trail of hoofprints in the sand';
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      this.group.add(mesh);
    }
  }

  private silhouette(kind: AnimalKind): THREE.Group {
    const camel = kind === 'camel';
    const group = new THREE.Group();
    const model = this.assets.sharedModel(`animal-far:${kind}`, () => {
      const batch = new GeometryBatch(this.assets);
      const coat = this.assets.material(camel ? '#b28f63' : '#7b5140');
      batch.ball(coat, 0, camel ? 1.85 : 1.4, 0, camel ? 0.55 : 0.43, 0.5, camel ? 1.25 : 1);
      if (camel) batch.ball(coat, 0, 2.36, 0.1, 0.40, 0.60, 0.5);
      batch.line(coat, new THREE.Vector3(0, camel ? 1.9 : 1.5, 0.7), new THREE.Vector3(0, camel ? 2.98 : 2.33, camel ? 1.9 : 1.1), camel ? 0.16 : 0.20);
      batch.ball(coat, 0, camel ? 3.0 : 2.37, camel ? 2.1 : 1.25, 0.17, 0.18, 0.34);
      for (const side of [-1, 1]) for (const end of [-1, 1]) batch.cylinder(coat, side * 0.30, camel ? 0.77 : 0.57, end * (camel ? 0.92 : 0.72), 0.07, camel ? 1.5 : 1.15);
      batch.box(this.assets.material('#a45141'), 0, camel ? 2.65 : 1.9, -0.35, 0.77, 0.09, 0.75);
      return batch.finish(new THREE.Group());
    });
    model.forEach(mesh => group.add(mesh.clone()));
    return group;
  }

  private buildCamp(z: number, index: number): Camp {
    const root = new THREE.Group();
    root.name = `Sandbank shade and water camp ${index + 1}`;
    const x = sandCamps[index].x;
    const y = sandHeight(x, z);
    root.position.set(x, y, z);
    this.group.add(root);
    const batch = new GeometryBatch(this.assets);
    const timber = this.assets.material('#856446', 'wood');
    const canvas = this.assets.material(index % 2 ? '#a87956' : '#e1c993');
    const trim = this.assets.material('#986955');
    const brass = this.assets.material('#b29a66');
    const straw = this.assets.material('#bda574');
    const water = this.assets.material('#658a85');
    const solids: Solid[] = [];
    const solid = (cx: number, cz: number, width: number, depth: number, height: number, bottom = 0) => {
      solids.push({ minX: x + cx - width / 2, maxX: x + cx + width / 2,
        minZ: z + cz - depth / 2, maxZ: z + cz + depth / 2, minY: y + bottom, maxY: y + height });
    };
    for (const side of [-1, 1]) for (const end of [-1, 1]) {
      batch.cylinder(timber, side * 2, 1.35, end * 1.6, 0.055, 2.7);
      solid(side * 2, end * 1.6, 0.13, 0.13, 2.7);
      batch.line(trim, new THREE.Vector3(side * 2, 2.68, end * 1.6), new THREE.Vector3(side * 2.75, 0.03, end * 2.25), 0.012);
      batch.cylinder(timber, side * 2.75, 0.12, end * 2.25, 0.035, 0.24);
    }
    batch.add(this.assets.roof, canvas, 0, 2.81, 0, 3.05, 0.75, 2.50, Math.PI / 4);
    batch.box(trim, -2.08, 2.53, 0, 0.10, 0.22, 3.7);
    solid(0, 0, 4.4, 3.7, 3.25, 2.45);
    batch.box(this.assets.material('#906854'), 0, 0.025, 0, 3.5, 0.05, 2.6);
    batch.box(this.assets.material('#d8bb83'), 0, 0.059, 0, 3.15, 0.018, 2.3);
    batch.box(timber, 0, 0.48, -0.9, 2.6, 0.11, 0.63);
    for (const side of [-1, 1]) batch.box(timber, side * 1.1, 0.24, -0.9, 0.09, 0.48, 0.5);
    solid(0, -0.9, 2.6, 0.65, 0.54);
    for (let i = 0; i < 3; i++) {
      batch.box(straw, 3.6 + i % 2 * 0.95, 0.30 + Math.floor(i / 2) * 0.55, -1.5, 0.85, 0.55, 1.0);
      for (const side of [-1, 1]) batch.box(trim, 3.6 + i % 2 * 0.95, 0.30 + Math.floor(i / 2) * 0.55, -1.5 + side * 0.28, 0.89, 0.59, 0.019);
    }
    solid(4.08, -1.5, 1.85, 1.0, 1.15);
    const tx = -4.8;
    const tz = 2.8;
    batch.box(timber, tx, 0.12, tz, 0.95, 0.20, 2.5);
    for (const side of [-1, 1]) {
      batch.box(timber, tx + side * 0.48, 0.38, tz, 0.09, 0.43, 2.5);
      batch.box(timber, tx, 0.38, tz + side * 1.22, 0.94, 0.43, 0.08);
    }
    batch.box(water, tx, 0.40, tz, 0.89, 0.018, 2.35);
    solid(tx, tz, 1.04, 2.6, 0.62);
    for (let i = 0; i < 2; i++) {
      batch.ball(this.assets.material('#9f6c48'), 2.9, 0.34, 1.8 + i * 0.6, 0.22, 0.33, 0.22);
      batch.cylinder(brass, 2.9, 0.65, 1.8 + i * 0.6, 0.07, 0.06);
      solid(2.9, 1.8 + i * 0.6, 0.44, 0.44, 0.7);
    }
    batch.cylinder(timber, -5.0, 1.0, -3.2, 0.045, 2.0);
    batch.sign(99, -5.05, 1.53, -3.2, 2.4, 0.55, -Math.PI / 2);
    solid(-5.0, -3.2, 0.14, 0.14, 1.95);
    batch.finish(root);
    return { root, z, solids };
  }

  get(id: AnimalId): AnimalActor {
    const actor = this.actors.find(actor => actor.body.id === id);
    if (!actor) throw new Error(`Unknown sandbank animal: ${id}`);
    return actor;
  }

  near(position: { x: number; y: number; z: number }) {
    return nearestAnimal(position, this.actors.map(actor => actor.body));
  }

  solidsNear(z: number, except: AnimalId | null = null): Solid[] {
    return [
      ...this.landing.filter(s => z > s.minZ - 8 && z < s.maxZ + 8),
      ...this.camps.filter(camp => Math.abs(camp.z - z) < 45).flatMap(camp => camp.solids),
      ...this.actors.filter(actor => actor.body.id !== except && Math.abs(actor.body.z - z) < 35).flatMap(actor => {
        const { body } = actor;
        const boxes = animalSolids(body);
        const yieldTo = (x: number, z: number, speed: number) => {
          if (actor.stepAside || speed < 0.3) return;
          const ahead = (x - body.x) * Math.sin(body.yaw) + (z - body.z) * Math.cos(body.yaw);
          actor.stepAside = ahead > 0 ? -0.55 : 0.55;
        };
        for (const box of boxes) box.impact = yieldTo;
        return boxes;
      }),
    ];
  }

  ensure(actor: AnimalActor): AnimalRig {
    if (!actor.rig) {
      actor.rig = new AnimalRig(actor.body, this.assets, actor.variant);
      this.group.add(actor.rig.group);
    }
    return actor.rig;
  }

  update(dt: number, time: number, player: THREE.Vector3, controlled: AnimalId | null, input: AnimalInput, kneeling: boolean): void {
    const active = controlled ? this.get(controlled) : null;
    if (active) {
      active.stepAside = 0;
      advanceAnimal(active.body, input, dt, this.solidsNear(active.body.z, active.body.id));
    }
    for (const camp of this.camps) camp.root.visible = camp.root.position.distanceTo(player) < 290;
    for (const actor of this.actors) {
      const { body, far } = actor;
      if (actor !== active && dt && (actor.stepAside || body.speed)) {
        const direction = Math.sign(actor.stepAside);
        advanceAnimal(body, { forward: direction > 0 ? 0.28 : direction * 0.72, steer: 0, running: false, brake: !direction },
          dt, this.solidsNear(body.z, body.id));
        actor.stepAside = direction * Math.max(0, Math.abs(actor.stepAside) - dt);
      }
      const distance = Math.hypot(body.x - player.x, body.z - player.z);
      far.position.set(body.x, sandHeight(body.x, body.z) + 0.025, body.z);
      far.rotation.y = body.yaw;
      far.visible = distance >= 72 && distance < 285 && actor !== active;
      if (distance < 72 || actor === active) {
        const rig = this.ensure(actor);
        rig.group.visible = true;
        rig.update(dt, time, actor === active, actor === active && kneeling, player);
      } else if (actor.rig) {
        actor.rig.group.visible = false;
        if (distance > 140) {
          this.assets.disposeBatches(actor.rig.group);
          actor.rig = null;
        }
      }
    }
    if (active?.rig && active.body.travelled - this.trailTravel > 0.62) {
      this.trailTravel = active.body.travelled;
      const kind = active.body.kind;
      for (const foot of active.rig.footPositions().filter(foot => foot.planted)) {
        this.dummy.position.set(foot.x, sandHeight(foot.x, foot.z) + 0.025, foot.z);
        this.dummy.rotation.set(kind === 'horse' ? -Math.PI / 2 : 0, 0, kind === 'horse' ? active.body.yaw : 0);
        this.dummy.scale.set(kind === 'horse' ? 0.095 : 0.13, kind === 'horse' ? 0.12 : 0.009, kind === 'horse' ? 0.028 : 0.18);
        this.dummy.updateMatrix();
        const trail = this.trails[kind];
        trail.setMatrixAt(this.trailIndex[kind]++ % trail.instanceMatrix.count, this.dummy.matrix);
        trail.count = Math.min(trail.instanceMatrix.count, this.trailIndex[kind]);
      }
      this.trails[kind].instanceMatrix.needsUpdate = true;
    }
    if (!active) this.trailTravel = 0;
  }

  get debug() {
    return this.actors.map(actor => ({ ...actor.body, detailed: !!actor.rig, pose: actor.rig?.debug ?? null }));
  }

  dispose(): void {
    Object.values(this.trails).forEach(mesh => mesh.dispose());
    this.group.removeFromParent();
  }
}
