import * as THREE from 'three';
import { GeometryBatch, WorldAssets } from './geometry';
import { animalSpecs, legAngles, legStride } from './animalMath';
import type { AnimalBody } from './animalMath';
import { sandHeight } from './waterMath';

interface Leg { hip: THREE.Group; knee: THREE.Group; hoof: THREE.Group; lift: number; stride: number; target: THREE.Vector3 }

/** How far each end of a couched camel sinks, in metres. */
const COUCH_DROP = 1.18;
const COUCH_OMEGA = 5;

export class AnimalRig {
  readonly group = new THREE.Group();
  readonly torso = new THREE.Group();
  private head = new THREE.Group();
  private tail = new THREE.Group();
  private eyes: THREE.Group[] = [];
  private legs: Leg[] = [];
  private reins: THREE.Mesh[][] = [];
  private kneel = 0;
  private front = 0;
  private hind = 0;
  private frontRate = 0;
  private hindRate = 0;
  private pull = 0;
  private pullTarget = 0;
  private attention = 0;
  private reinStart = new THREE.Vector3();
  private reinEnd = new THREE.Vector3();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private direction = new THREE.Vector3();
  private saddle = new THREE.Vector3();
  private foot = new THREE.Vector3();

  constructor(readonly body: AnimalBody, assets: WorldAssets, variant: number) {
    const camel = body.kind === 'camel';
    const specs = animalSpecs[body.kind];
    const coatColor = (camel ? ['#be9463', '#cead7d', '#a47b50'] : ['#875542', '#b6b2a2', '#473f38'])[variant % 3];
    const coat = assets.material(coatColor);
    const muzzle = assets.material(camel ? '#9d7f5d' : '#68544b');
    const hair = assets.material(camel ? '#8c693f' : variant % 3 === 1 ? '#727368' : '#332d29');
    const leather = assets.material('#694d37', 'wood');
    const cloth = assets.material(camel ? '#a04e43' : '#3e7775');
    const linen = assets.materialMaps('linen');
    cloth.map = linen.color;
    cloth.bumpMap = linen.height;
    cloth.bumpScale = 0.003;
    const trim = assets.material('#dfbb76');
    const hoof = assets.material(camel ? '#8d7054' : '#393735');
    const black = assets.material('#26251f');
    const white = assets.material('#e7e2cb');
    const prefix = `animal:${body.kind}:${variant % 3}`;
    const part = (parent: THREE.Group, key: string, build: (batch: GeometryBatch) => void) => {
      const meshes = assets.sharedModel(`${prefix}:${key}`, () => {
        const batch = new GeometryBatch(assets);
        build(batch);
        return batch.finish(new THREE.Group());
      });
      for (const mesh of meshes) parent.add(mesh.clone());
    };
    const curve = (batch: GeometryBatch, points: number[][], radius: number, material: THREE.Material) => {
      const geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1], p[2]))), 18, radius, 8, false);
      batch.add(geometry, material, 0, 0, 0);
      geometry.dispose();
    };
    this.group.name = `${body.name} - a saddled ${body.kind}`;
    this.group.add(this.torso);
    this.torso.name = 'Breathing body, fitted blanket and saddle';
    part(this.torso, 'body', batch => {
      batch.ball(coat, 0, 0, 0, camel ? 0.54 : 0.43, camel ? 0.53 : 0.46, camel ? 1.2 : 1.0);
      for (const z of [-1, 1]) {
        batch.ball(coat, 0, -0.07, z * specs.shoulderZ, camel ? 0.45 : 0.40, 0.42, 0.4);
        for (const side of [-1, 1]) batch.ball(coat, side * specs.width, -0.21, z * specs.shoulderZ, 0.20, 0.30, 0.29);
      }
      if (camel) {
        const hump = new THREE.LatheGeometry([
          new THREE.Vector2(0.49, 0), new THREE.Vector2(0.46, 0.23),
          new THREE.Vector2(0.31, 0.58), new THREE.Vector2(0.15, 0.76), new THREE.Vector2(0, 0.81),
        ], 20);
        batch.add(hump, coat, 0, 0.35, 0.12, 1, 1, 1.32);
        hump.dispose();
        curve(batch, [[0, 0.08, 0.94], [0, 0.42, 1.14], [0, 0.83, 1.38], [0, 1.13, 1.9]], 0.18, coat);
        batch.ball(coat, 0, 0.11, 0.94, 0.32, 0.38, 0.34);
        for (let i = 0; i < 10; i++) batch.ball(hair, 0, 0.1 + i * 0.065, 1.16 + i * 0.06, 0.11, 0.075, 0.10);
      } else {
        batch.add(assets.sphere, coat, 0, 0.45, 0.84, 0.25, 0.65, 0.32, 0, 0.38);
        for (let i = 0; i < 15; i++) {
          batch.add(assets.cone, hair, 0, 0.34 + i * 0.055, 0.44 + i * 0.028,
            0.066, 0.15 + i * 0.001, 0.052, 0, -0.25);
        }
        if (variant % 3 === 1) {
          for (let i = 0; i < 12; i++) for (const side of [-1, 1]) {
            batch.ball(white, side * 0.412, Math.sin(i * 1.7) * 0.16, -0.7 + i * 0.12, 0.013, 0.07, 0.085);
          }
        }
      }
      const seatY = specs.saddleY - specs.bodyY;
      batch.ball(cloth, 0, seatY - 0.09, specs.saddleZ, camel ? 0.50 : 0.44, 0.105, 0.59);
      batch.ball(leather, 0, seatY - 0.005, specs.saddleZ, 0.32, 0.105, 0.42);
      for (const end of [-1, 1]) {
        batch.ball(leather, 0, seatY + 0.05, specs.saddleZ + end * 0.34, 0.34, 0.12, 0.09);
      }
      batch.cylinder(leather, 0, seatY + 0.15, specs.saddleZ + 0.34, 0.04, 0.18);
      batch.ball(trim, 0, seatY + 0.24, specs.saddleZ + 0.34, 0.066, 0.026, 0.045);
      for (const side of [-1, 1]) {
        const x = side * (camel ? 0.48 : 0.41);
        batch.box(cloth, x, seatY - 0.33, specs.saddleZ, 0.045, 0.55, 0.96, 0, side * 0.09);
        batch.box(trim, x + side * 0.025, seatY - 0.55, specs.saddleZ, 0.013, 0.038, 0.94);
        for (const z of [-1, 1]) batch.box(trim, x + side * 0.026, seatY - 0.33, specs.saddleZ + z * 0.44, 0.014, 0.51, 0.028);
        for (let i = -2; i <= 2; i++) {
          batch.add(assets.box, trim, x + side * 0.03, seatY - 0.33, specs.saddleZ + i * 0.16, 0.01, 0.10, 0.10, Math.PI / 4, 0, Math.PI / 4);
          batch.line(trim, new THREE.Vector3(x, seatY - 0.59, specs.saddleZ + i * 0.18),
            new THREE.Vector3(x + side * 0.015, seatY - 0.71, specs.saddleZ + i * 0.18), 0.008);
          batch.ball(cloth, x, seatY - 0.72, specs.saddleZ + i * 0.18, 0.024, 0.038, 0.024);
        }
        batch.line(leather, new THREE.Vector3(side * 0.27, seatY + 0.02, specs.saddleZ),
          new THREE.Vector3(side * 0.51, seatY - 0.49, specs.saddleZ + 0.13), 0.025);
        batch.add(assets.ring, trim, side * 0.51, seatY - 0.54, specs.saddleZ + 0.14, 0.10, 0.14, 0.1, 0, 0, Math.PI / 2);
        batch.box(leather, side * 0.51, seatY - 0.67, specs.saddleZ + 0.14, 0.13, 0.018, 0.15);
      }
      batch.add(assets.ring, leather, 0, -0.025, specs.saddleZ + 0.15, camel ? 0.56 : 0.45, 0.5, 0.6);
    });
    this.torso.add(this.head);
    this.head.name = 'Articulated head, muzzle, bridle and ears';
    this.head.position.set(0, camel ? 1.16 : 0.99, camel ? 1.91 : 1.08);
    this.head.rotation.x = camel ? 0.06 : 0.42;
    part(this.head, 'head', batch => {
      batch.ball(coat, 0, 0, 0.12, camel ? 0.18 : 0.155, 0.19, camel ? 0.32 : 0.31);
      batch.ball(muzzle, 0, -0.07, 0.38, 0.15, 0.105, 0.17);
      batch.ball(coat, 0, -0.15, 0.23, 0.125, 0.085, 0.19);
      batch.line(black, new THREE.Vector3(-0.115, -0.115, 0.46), new THREE.Vector3(0.115, -0.115, 0.46), 0.006);
      if (!camel && variant % 3 !== 2) batch.ball(white, 0, 0.075, 0.255, 0.035, 0.11, 0.105);
      for (const side of [-1, 1]) {
        batch.add(assets.sphere, coat, side * 0.13, 0.24, -0.02, camel ? 0.077 : 0.048, camel ? 0.12 : 0.18, 0.055, 0, -0.12, -side * 0.23);
        batch.add(assets.sphere, muzzle, side * 0.132, 0.253, 0.027, 0.024, camel ? 0.07 : 0.11, 0.013, 0, -0.12, -side * 0.23);
        batch.ball(black, side * 0.108, -0.015, 0.46, 0.033, 0.021, 0.018);
        batch.line(leather, new THREE.Vector3(side * 0.16, 0.11, -0.10), new THREE.Vector3(side * 0.15, -0.1, 0.37), 0.015);
        batch.add(assets.ring, trim, side * 0.155, -0.07, 0.36, 0.043, 0.043, 0.043, Math.PI / 2);
        if (camel) {
          for (let i = 0; i < 4; i++) batch.line(black,
            new THREE.Vector3(side * 0.17, 0.08 + i * 0.006, 0.075),
            new THREE.Vector3(side * 0.205, 0.12 + i * 0.004, 0.075 + i * 0.012), 0.003);
        }
      }
      batch.add(assets.ring, leather, 0, -0.03, 0.36, 0.156, 0.121, 0.25);
      batch.add(assets.ring, leather, 0, 0.05, -0.08, 0.166, 0.162, 0.23);
      batch.ball(trim, 0, 0.04, 0.485, 0.027, 0.035, 0.009);
    });
    for (const side of [-1, 1]) {
      const eye = new THREE.Group();
      this.head.add(eye);
      eye.position.set(side * 0.15, 0.05, 0.045);
      part(eye, `eye:${side}`, batch => {
        batch.ball(black, 0, 0, 0, 0.019, 0.029, 0.036);
        batch.ball(white, side * 0.018, 0.008, 0.008, 0.0045, 0.006, 0.006);
      });
      this.eyes.push(eye);
    }
    this.torso.add(this.tail);
    this.tail.name = 'Swishing tail';
    this.tail.position.set(0, 0.16, camel ? -1.15 : -0.96);
    part(this.tail, 'tail', batch => {
      curve(batch, [[0, 0, 0], [0, -0.17, -0.14], [0.05, -0.54, -0.25], [0.10, -0.88, -0.23]],
        camel ? 0.038 : 0.063, camel ? coat : hair);
      batch.ball(hair, 0.10, -0.81, -0.24, camel ? 0.095 : 0.13, 0.22, 0.09);
      if (!camel) for (let i = 0; i < 5; i++) curve(batch,
        [[0, -0.21, -0.10], [i * 0.024 - 0.06, -0.75, -0.20], [i * 0.022 - 0.02, -1.07, -0.26]], 0.014, hair);
    });
    for (let index = 0; index < 4; index++) {
      const side = index % 2 ? 1 : -1;
      const front = index < 2;
      const hip = new THREE.Group();
      hip.name = `${front ? 'Front' : 'Hind'} ${side < 0 ? 'left' : 'right'} articulated leg`;
      hip.position.set(side * specs.width, specs.hipY, (front ? 1 : -1) * specs.shoulderZ);
      this.group.add(hip);
      part(hip, front ? 'foreleg' : 'hindleg', batch => {
        batch.ball(coat, 0, -0.14, 0, 0.135, 0.28, front ? 0.15 : 0.19);
        batch.cylinder(coat, 0, -specs.upperLeg * 0.63, 0, camel ? 0.065 : 0.058, specs.upperLeg * 0.6);
        batch.ball(coat, 0, -specs.upperLeg, 0, 0.087, 0.095, 0.086);
      });
      const knee = new THREE.Group();
      knee.position.y = -specs.upperLeg;
      hip.add(knee);
      part(knee, 'shin', batch => {
        batch.cylinder(coat, 0, -specs.lowerLeg * 0.46, 0, camel ? 0.05 : 0.043, specs.lowerLeg * 0.9);
        batch.ball(muzzle, 0, -specs.lowerLeg * 0.85, 0, 0.055, 0.07, 0.055);
        if (!camel && variant % 3 !== 2) batch.cylinder(white, 0, -specs.lowerLeg * 0.77, 0, 0.048, 0.16);
      });
      const foot = new THREE.Group();
      knee.add(foot);
      foot.position.y = -specs.lowerLeg;
      part(foot, 'foot', batch => {
        batch.ball(hoof, 0, 0.04, 0.045, camel ? 0.12 : 0.085, camel ? 0.045 : 0.085, camel ? 0.18 : 0.13);
        if (camel) {
          for (const toe of [-1, 1]) batch.ball(muzzle, toe * 0.044, 0.041, 0.177, 0.033, 0.025, 0.049);
          batch.line(black, new THREE.Vector3(0, 0.068, 0.10), new THREE.Vector3(0, 0.05, 0.20), 0.006);
        } else batch.add(assets.ring, hoof, 0, 0.005, 0.06, 0.073, 0.012, 0.103, 0, Math.PI / 2);
      });
      this.legs.push({ hip, knee, hoof: foot, lift: 0, stride: 0, target: new THREE.Vector3() });
    }
    for (const side of [-1, 1]) {
      const segments: THREE.Mesh[] = [];
      for (let i = 0; i < 9; i++) {
        const segment = new THREE.Mesh(assets.cylinder, leather);
        segment.name = side < 0 ? 'Left rein' : 'Right rein';
        this.group.add(segment);
        segments.push(segment);
      }
      this.reins.push(segments);
    }
    this.update(0, 0, false, false);
  }

  update(dt: number, time: number, ridden: boolean, kneeling: boolean, player?: THREE.Vector3): void {
    const body = this.body;
    const specs = animalSpecs[body.kind];
    const camel = body.kind === 'camel';
    if (camel) this.couch(dt, kneeling);
    const frontDrop = this.front * COUCH_DROP;
    const hindDrop = this.hind * COUCH_DROP;
    const pitch = Math.atan2(frontDrop - hindDrop, 2 * specs.shoulderZ);
    this.kneel = hindDrop + (frontDrop - hindDrop) * (specs.saddleZ + specs.shoulderZ) / (2 * specs.shoulderZ);
    this.pull = THREE.MathUtils.damp(this.pull, this.pullTarget, 6, dt);
    const move = Math.min(1, Math.abs(body.speed) / 2);
    const bob = Math.sin(body.phase * 2) * move * (camel ? 0.035 : 0.045);
    this.group.position.set(body.x, sandHeight(body.x, body.z) + 0.025, body.z);
    this.group.rotation.y = body.yaw;
    this.torso.position.y = specs.bodyY - (frontDrop + hindDrop) / 2 + bob + Math.sin(time * 1.6) * 0.006;
    this.torso.rotation.x = pitch;
    this.torso.rotation.z = Math.sin(body.phase) * move * (camel ? 0.027 : 0.012) - this.pull * 0.05;
    const idle = !ridden && Math.sin(time * 0.17 + body.z) > 0.93;
    const near = !ridden && player && this.group.position.distanceToSquared(player) < 12;
    const side = near ? (player.x - body.x) * Math.cos(body.yaw) - (player.z - body.z) * Math.sin(body.yaw) : 0;
    this.attention = THREE.MathUtils.damp(this.attention, THREE.MathUtils.clamp(side * 0.46, -0.55, 0.55), 5, dt);
    this.head.rotation.x = (camel ? 0.06 : 0.42) + Math.sin(time * 0.65 + body.z) * 0.035 + (idle ? 0.26 : 0) - pitch * 0.75;
    this.head.rotation.y = this.attention + Math.sin(time * 0.32 + body.z) * (ridden ? 0.045 : 0.14);
    this.tail.rotation.z = Math.sin(time * 1.9 + body.z) * 0.16;
    this.tail.rotation.x = Math.sin(time * 0.7) * 0.08;
    const blink = Math.sin(time * 0.75 + body.z) > 0.997 ? 0.12 : 1;
    this.eyes.forEach(eye => { eye.scale.y = blink; });
    for (let index = 0; index < this.legs.length; index++) {
      const leg = this.legs[index];
      const stride = legStride(body.kind, body.phase, index, body.speed);
      const front = index < 2;
      // Folding legs tuck under the body: forelegs kneel with the cannons folded back, hind legs fold hocks-out.
      const fold = front ? this.front : this.hind;
      const strideZ = stride.z * (1 - fold) + (front ? -0.62 * Math.sin(Math.PI * fold) - 0.06 * fold : 0.35 * Math.sin(Math.PI * fold) + 0.06 * fold);
      leg.lift = stride.lift * (1 - fold);
      leg.stride = strideZ;
      leg.hip.position.y = specs.hipY - (front ? frontDrop : hindDrop) + bob;
      const lx = leg.hip.position.x;
      const lz = leg.hip.position.z + strideZ;
      const x = body.x + Math.cos(body.yaw) * lx + Math.sin(body.yaw) * lz;
      const z = body.z - Math.sin(body.yaw) * lx + Math.cos(body.yaw) * lz;
      leg.target.set(x, sandHeight(x, z) + leg.lift + (camel ? 0.008 : 0.045), z);
      // Settle the body so downhill, planted feet can actually reach the sand.
      const reach = specs.upperLeg + specs.lowerLeg - 0.01;
      const down = Math.sqrt(Math.max(0.01, reach * reach - strideZ * strideZ));
      this.group.position.y = Math.min(this.group.position.y, leg.target.y + down - leg.hip.position.y);
    }
    for (let index = 0; index < this.legs.length; index++) {
      const leg = this.legs[index];
      const down = this.group.position.y + leg.hip.position.y - leg.target.y;
      const angles = legAngles(down, leg.stride, specs.upperLeg, specs.lowerLeg, index < 2 ? 1 : -1);
      leg.hip.rotation.x = angles.hip;
      leg.knee.rotation.x = angles.knee;
      leg.hoof.rotation.x = -angles.hip - angles.knee;
    }
    this.group.updateMatrixWorld(true);
    for (let side = 0; side < 2; side++) {
      const sign = side ? 1 : -1;
      this.reinStart.set(sign * 0.16, -0.07, 0.36);
      this.head.localToWorld(this.reinStart);
      this.group.worldToLocal(this.reinStart);
      this.reinEnd.set(sign * 0.16, specs.saddleY - this.kneel + bob + (ridden ? 0.30 : -0.06),
        specs.saddleZ + (ridden ? 0.43 : 0.12));
      const sample = (t: number, point: THREE.Vector3) => {
        point.copy(this.reinStart).lerp(this.reinEnd, t);
        point.y -= Math.sin(t * Math.PI) * (ridden ? 0.12 : 0.44);
      };
      this.reins[side].forEach((segment, i) => {
        sample(i / 9, this.a);
        sample((i + 1) / 9, this.b);
        this.direction.subVectors(this.b, this.a);
        segment.position.copy(this.a).add(this.b).multiplyScalar(0.5);
        segment.scale.set(0.0075, this.direction.length(), 0.0075);
        segment.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, this.direction.normalize());
      });
    }
  }

  saddlePose(target: THREE.Vector3, hips = false): THREE.Vector3 {
    const specs = animalSpecs[this.body.kind];
    this.saddle.set(0, specs.saddleY - specs.bodyY - (hips ? 0 : 0.82), specs.saddleZ);
    this.torso.updateWorldMatrix(true, false);
    return target.copy(this.saddle).applyMatrix4(this.torso.matrixWorld);
  }

  /** The rider's weight hanging in one stirrup rolls the saddle toward that side (signed, -1..1). */
  setRiderPull(amount: number): void {
    if (!Number.isFinite(amount)) throw new Error('The rider pull must be finite.');
    this.pullTarget = THREE.MathUtils.clamp(amount, -1, 1);
  }

  /** Nose-down pitch of the body, radians; a camel lurches through it as it kneels and rises. */
  get pitch(): number {
    return this.torso.rotation.x;
  }

  /** Horses never kneel; a camel is couched once both ends are folded all the way down. */
  get couched(): boolean {
    return this.body.kind !== 'camel' || this.front > 0.94 && this.hind > 0.94;
  }

  get standing(): boolean {
    return this.front < 0.03 && this.hind < 0.03;
  }

  /**
   * Camels fold onto their front knees, sink the hindquarters, then settle the chest. They rise the
   * other way round - hindquarters first, then the forelegs - which is the famous lurch forward and back.
   */
  private couch(dt: number, down: boolean): void {
    const steps = Math.max(1, Math.ceil(dt * 60));
    const h = dt / steps;
    const k = COUCH_OMEGA * COUCH_OMEGA;
    for (let i = 0; i < steps; i++) {
      const hindGoal = down && (this.front >= 0.45 || this.hind > 0.3) ? 1 : 0;
      const frontGoal = down ? this.hind >= 0.8 ? 1 : 0.55 : this.hind < 0.25 ? 0 : Math.min(this.front, 0.55);
      this.frontRate += (k * (frontGoal - this.front) - 2 * COUCH_OMEGA * this.frontRate) * h;
      this.hindRate += (k * (hindGoal - this.hind) - 2 * COUCH_OMEGA * this.hindRate) * h;
      this.front = THREE.MathUtils.clamp(this.front + this.frontRate * h, 0, 1);
      this.hind = THREE.MathUtils.clamp(this.hind + this.hindRate * h, 0, 1);
    }
  }

  nativeModel(): THREE.Group {
    this.torso.name = 'AnimalTorso';
    this.head.name = 'AnimalHead';
    this.tail.name = 'AnimalTail';
    this.legs.forEach((leg, index) => {
      leg.hip.name = `Hip${index}`;
      leg.knee.name = `Knee${index}`;
      leg.hoof.name = `Hoof${index}`;
    });
    this.eyes.forEach((eye, index) => { eye.name = `Eye${index}`; });
    this.reins.forEach((segments, side) => segments.forEach((segment, index) => { segment.name = `Rein${side}_${index}`; }));
    const model = this.group.clone(true);
    model.name = this.body.kind;
    model.position.set(0, 0, 0);
    model.rotation.set(0, 0, 0);
    return model;
  }

  footPositions(): { x: number; y: number; z: number; planted: boolean }[] {
    return this.legs.map(leg => {
      leg.hoof.getWorldPosition(this.foot);
      return { x: this.foot.x, y: this.foot.y, z: this.foot.z, planted: leg.lift < 0.035 };
    });
  }

  get debug() {
    return {
      id: this.body.id, head: this.head.rotation.toArray().slice(0, 3), kneel: this.kneel,
      feet: this.footPositions(), legs: this.legs.map(leg => ({ hip: leg.hip.rotation.x, knee: leg.knee.rotation.x, lift: leg.lift })),
      saddle: this.saddlePose(new THREE.Vector3()).toArray(),
    };
  }
}
