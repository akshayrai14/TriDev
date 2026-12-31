import * as THREE from 'three';
import { ColorBaker, mergeRigidMeshes } from './geometry';
import type { MaterialMaps } from './geometry';

const UPPER_ARM = 0.32;
const FOREARM = 0.31;
const down = new THREE.Vector3(0, -1, 0);
const shaftAxis = new THREE.Vector3(0, 0, 1);

export interface OarGrip { position: THREE.Vector3; direction: THREE.Vector3 }

export function rowingMotion(phase: number, effort: number): { sweep: number; dip: number } {
  return {
    sweep: Math.sin(phase) * 0.34 * effort + 0.04 * (1 - effort),
    dip: -0.05 - Math.max(0, Math.cos(phase)) * 0.31 * effort,
  };
}

export function armElbow(shoulder: THREE.Vector3, wrist: THREE.Vector3, side: number): THREE.Vector3 {
  const direction = wrist.clone().sub(shoulder);
  const distance = Math.max(0.0001, direction.length());
  direction.multiplyScalar(1 / distance);
  const reach = Math.min(UPPER_ARM + FOREARM - 0.0001, distance);
  const along = (UPPER_ARM ** 2 - FOREARM ** 2 + reach ** 2) / (2 * reach);
  const bend = new THREE.Vector3(side * 0.6, -1, -0.12);
  bend.addScaledVector(direction, -bend.dot(direction)).normalize();
  const height = Math.sqrt(Math.max(0, UPPER_ARM ** 2 - along ** 2));
  return shoulder.clone().addScaledVector(direction, along).addScaledVector(bend, height);
}

const CLOTH = ['#e3dcc7', '#ede4cf', '#ece4d1', '#eee5cf'];

export class BoatmanLibrary {
  private geometries = new Set<THREE.BufferGeometry>();
  private materials = new Set<THREE.Material>();
  private textures = new Set<THREE.Texture>();
  private colors = new Map<string, THREE.MeshStandardMaterial>();
  private baker = new ColorBaker(this.materials);
  private sphere = new THREE.SphereGeometry(1, 18, 12);
  private box = new THREE.BoxGeometry(1, 1, 1);
  private template: THREE.Group;
  private lowTemplate: THREE.Group;
  private scarfMaterial: THREE.MeshStandardMaterial | null = null;

  constructor() {
    this.geometries.add(this.sphere);
    this.geometries.add(this.box);
    this.template = this.createPerson();
    this.lowTemplate = this.createDistantPerson();
  }

  create(name: string): Boatman {
    return new Boatman(name, this.template.clone(true), this.lowTemplate.clone(true));
  }

  applyCloth(cotton: MaterialMaps, scarf: MaterialMaps): void {
    const cloth = [...CLOTH.map(color => this.colors.get(color)), ...this.baker.materials]
      .filter((material): material is THREE.MeshStandardMaterial => material?.userData.bakeClass === 'cloth');
    for (const material of cloth) {
      material.map = cotton.color;
      if (cotton.normal) {
        material.normalMap = cotton.normal;
        material.normalScale.set(0.35, 0.35);
      } else {
        material.bumpMap = cotton.height;
        material.bumpScale = 0.0018;
      }
      material.roughness = 0.92;
      material.envMapIntensity = 0.85;
      material.needsUpdate = true;
    }
    if (this.scarfMaterial) {
      this.scarfMaterial.map = scarf.color;
      this.scarfMaterial.bumpMap = scarf.height;
      this.scarfMaterial.bumpScale = 0.0015;
      this.scarfMaterial.roughness = 0.9;
      for (const texture of [scarf.color, scarf.height]) texture.repeat.set(1.2, 5);
      this.scarfMaterial.needsUpdate = true;
    }
  }

  createDistant(name: string): THREE.Group {
    const group = this.lowTemplate.clone(true);
    group.name = `${name} - seated and waiting`;
    return group;
  }

  createHead(style: 'male' | 'female' | 'child' = 'male'): THREE.Group {
    const head = this.template.getObjectByName('head');
    if (!(head instanceof THREE.Group)) throw new Error('The human head template is missing.');
    const copy = head.clone(true);
    copy.position.set(0, 0, 0);
    const moustache = copy.getObjectByName('moustache');
    if (moustache) moustache.visible = style === 'male';
    if (style === 'female') this.ball(copy, '#39382f', 0, 0.155, -0.14, 0.081, 0.073, 0.068);
    return copy;
  }

  private material(color: string, roughness = 0.8): THREE.MeshStandardMaterial {
    const cached = this.colors.get(color);
    if (cached) return cached;
    const material = new THREE.MeshStandardMaterial({ color, roughness });
    // Colour-only materials are baked into the vertices when the rig is merged.
    material.userData.palette = true;
    if (CLOTH.includes(color)) material.userData.bakeClass = 'cloth';
    this.colors.set(color, material);
    this.materials.add(material);
    return material;
  }

  private mesh(
    parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material,
    x: number, y: number, z: number, sx = 1, sy = sx, sz = sx,
  ): THREE.Mesh {
    this.geometries.add(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private ball(parent: THREE.Object3D, color: string, x: number, y: number, z: number, sx: number, sy = sx, sz = sx): THREE.Mesh {
    return this.mesh(parent, this.sphere, this.material(color, color === '#a97855' ? 0.65 : 0.82), x, y, z, sx, sy, sz);
  }

  private capsule(parent: THREE.Object3D, color: string, x: number, y: number, z: number, radius: number, length: number): THREE.Mesh {
    return this.mesh(parent, new THREE.CapsuleGeometry(radius, length, 5, 14), this.material(color), x, y, z);
  }

  private part(parent: THREE.Object3D, name: string, x = 0, y = 0, z = 0): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    group.position.set(x, y, z);
    parent.add(group);
    return group;
  }

  private thread(parent: THREE.Object3D, color: string, points: THREE.Vector3[], radius: number): void {
    const geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 10, radius, 6, false);
    this.mesh(parent, geometry, this.material(color), 0, 0, 0);
  }

  private gamcha(): THREE.MeshStandardMaterial {
    const size = 64;
    const pixels = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const red = x % 16 < 4 || y % 16 < 4;
      const dark = x % 16 < 2 && y % 16 < 2;
      const thread = (x + y) % 2 ? 0.96 : 1;
      const color = dark ? [129, 63, 43] : red ? [181, 100, 73] : [226, 209, 167];
      const index = (y * size + x) * 4;
      pixels[index] = color[0] * thread;
      pixels[index + 1] = color[1] * thread;
      pixels[index + 2] = color[2] * thread;
      pixels[index + 3] = 255;
    }
    const texture = new THREE.DataTexture(pixels, size, size);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1.2, 5);
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    this.textures.add(texture);
    const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 1, side: THREE.DoubleSide });
    this.scarfMaterial = material;
    this.materials.add(material);
    return material;
  }

  private createPerson(): THREE.Group {
    const root = new THREE.Group();
    root.name = 'Seated boatman - detailed human rig';
    const torso = this.part(root, 'torso');
    const skin = '#a97855';
    const skinShade = '#8c624b';
    const linen = '#e3dcc7';
    const seam = '#c7bea5';
    const hair = '#39382f';
    const trousers = '#69777b';
    const shirt = new THREE.LatheGeometry([
      new THREE.Vector2(0.18, -0.04), new THREE.Vector2(0.20, 0.06),
      new THREE.Vector2(0.208, 0.25), new THREE.Vector2(0.236, 0.43),
      new THREE.Vector2(0.224, 0.50), new THREE.Vector2(0.12, 0.56),
      new THREE.Vector2(0.073, 0.585),
    ], 28);
    this.mesh(torso, shirt, this.material(linen), 0, 0, 0, 1, 1, 0.76);
    this.capsule(torso, skin, 0, 0.615, 0.01, 0.066, 0.075);
    this.mesh(torso, this.box, this.material('#ece4d1'), 0, 0.36, 0.17, 0.025, 0.34, 0.018);
    for (let i = 0; i < 4; i++) this.ball(torso, '#8b8775', 0, 0.23 + i * 0.085, 0.182, 0.008, 0.009, 0.004);
    for (const side of [-1, 1]) {
      const collar = this.mesh(torso, this.box, this.material('#eee5cf'), side * 0.077, 0.541, 0.104, 0.105, 0.075, 0.022);
      collar.rotation.z = side * 0.5;
      collar.rotation.x = -0.25;
      this.part(torso, side < 0 ? 'left-shoulder' : 'right-shoulder', side * 0.235, 0.485, 0.013);
      for (let i = 0; i < 4; i++) {
        this.thread(torso, seam, [
          new THREE.Vector3(side * 0.05, 0.14 + i * 0.065, 0.155),
          new THREE.Vector3(side * 0.12, 0.125 + i * 0.064, 0.148),
          new THREE.Vector3(side * 0.165, 0.13 + i * 0.063, 0.105),
        ], 0.003);
      }
    }

    const scarfPath = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.153, 0.16, -0.145), new THREE.Vector3(-0.17, 0.49, -0.13),
      new THREE.Vector3(-0.175, 0.559, 0), new THREE.Vector3(-0.168, 0.45, 0.151),
      new THREE.Vector3(-0.142, 0.035, 0.164),
    ]);
    const scarf = new THREE.PlaneGeometry(0.14, 1, 4, 28);
    const scarfPositions = scarf.attributes.position;
    for (let i = 0; i < scarfPositions.count; i++) {
      const across = scarfPositions.getX(i);
      const t = 0.5 - scarfPositions.getY(i);
      const point = scarfPath.getPoint(t);
      scarfPositions.setXYZ(i, point.x + across, point.y, point.z + Math.sin(across * 75 + t * 16) * 0.008);
    }
    scarf.computeVertexNormals();
    this.mesh(torso, scarf, this.gamcha(), 0, 0, 0);
    for (let i = 0; i < 6; i++) this.thread(torso, '#b98667', [
      new THREE.Vector3(-0.20 + i * 0.023, 0.035, 0.168),
      new THREE.Vector3(-0.20 + i * 0.023, 0.005, 0.169),
    ], 0.003);

    const head = this.part(torso, 'head', 0, 0.665, 0);
    const moustache = this.part(head, 'moustache');
    const face = new THREE.SphereGeometry(1, 32, 22);
    const vertices = face.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      const y = vertices.getY(i);
      if (y < -0.25) vertices.setX(i, vertices.getX(i) * (0.97 + y * 0.16));
    }
    face.computeVertexNormals();
    this.mesh(head, face, this.material(skin, 0.65), 0, 0.159, 0.015, 0.129, 0.169, 0.116);
    this.ball(head, skin, 0, 0.057, 0.035, 0.087, 0.058, 0.078);
    this.ball(head, skinShade, 0, 0.104, 0.032, 0.089, 0.016, 0.066);
    this.ball(head, skin, 0, 0.096, 0.055, 0.085, 0.026, 0.059);
    this.mesh(head, new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, 1.14),
      this.material(hair), 0, 0.169, 0.006, 0.133, 0.175, 0.122);
    this.ball(head, hair, 0, 0.177, -0.058, 0.127, 0.11, 0.067);
    for (const side of [-1, 1]) {
      this.ball(head, skin, side * 0.129, 0.139, 0.007, 0.022, 0.039, 0.022);
      this.ball(head, skinShade, side * 0.139, 0.139, 0.020, 0.012, 0.024, 0.009);
      this.ball(head, skin, side * 0.137, 0.112, 0.022, 0.012, 0.014, 0.011);
      this.ball(head, hair, side * 0.110, 0.194, -0.001, 0.026, 0.052, 0.067);
      const eye = this.part(head, side < 0 ? 'left-eye' : 'right-eye', side * 0.044, 0.181, 0.122);
      this.ball(eye, '#d8d4bd', 0, 0, 0, 0.024, 0.010, 0.009);
      this.ball(eye, '#594a34', 0, -0.001, 0.007, 0.008, 0.008, 0.004);
      this.ball(eye, '#292e27', 0, -0.001, 0.010, 0.0038, 0.0052, 0.002);
      this.ball(eye, '#f0ead3', -0.002, 0.002, 0.0115, 0.0019);
      this.thread(head, skinShade, [
        new THREE.Vector3(side * 0.044 - 0.025, 0.181, 0.122),
        new THREE.Vector3(side * 0.044, 0.194, 0.130),
        new THREE.Vector3(side * 0.044 + 0.025, 0.181, 0.122),
      ], 0.0025);
      this.thread(head, hair, [
        new THREE.Vector3(side * 0.044 - 0.025, 0.208, 0.118),
        new THREE.Vector3(side * 0.044, 0.214, 0.127),
        new THREE.Vector3(side * 0.044 + 0.022, 0.205, 0.120),
      ], 0.0042);
      this.thread(head, '#615a47', [
        new THREE.Vector3(side * 0.121, 0.182, 0.001),
        new THREE.Vector3(side * 0.124, 0.212, 0.010),
      ], 0.003);
      this.thread(moustache, hair, [
        new THREE.Vector3(side * 0.003, 0.114, 0.129),
        new THREE.Vector3(side * 0.018, 0.110, 0.126),
        new THREE.Vector3(side * 0.032, 0.106, 0.117),
      ], 0.006);
    }
    this.ball(head, skin, 0, 0.159, 0.128, 0.015, 0.034, 0.016);
    this.ball(head, skin, 0, 0.133, 0.145, 0.022, 0.016, 0.019);
    for (const side of [-1, 1]) {
      this.ball(head, skinShade, side * 0.015, 0.122, 0.147, 0.006, 0.004, 0.005);
    }
    this.ball(head, '#956853', 0, 0.091, 0.118, 0.033, 0.006, 0.008);
    this.ball(head, '#b98566', 0, 0.084, 0.118, 0.029, 0.006, 0.009);

    for (const side of [-1, 1]) {
      const prefix = side < 0 ? 'left' : 'right';
      const upper = this.part(root, `${prefix}-upper-arm`);
      this.capsule(upper, skin, 0, -UPPER_ARM / 2, 0, 0.061, UPPER_ARM - 0.122);
      this.capsule(upper, linen, 0, -0.093, 0, 0.078, 0.105);
      this.capsule(upper, '#ede4cf', 0, -0.19, 0, 0.074, 0.025);
      this.ball(upper, skin, 0, -UPPER_ARM, 0, 0.058, 0.062, 0.058);
      const forearm = this.part(root, `${prefix}-forearm`);
      this.capsule(forearm, skin, 0, -FOREARM / 2, 0, 0.047, FOREARM - 0.094);
      this.ball(forearm, skinShade, 0, -0.02, 0.025, 0.038, 0.032, 0.013);
      const hand = this.part(root, `${prefix}-hand`);
      this.ball(hand, skin, 0, 0.029, 0, 0.037, 0.022, 0.057);
      for (let i = 0; i < 4; i++) {
        const z = -0.036 + i * 0.024;
        this.thread(hand, skin, [
          new THREE.Vector3(0.018, 0.038, z), new THREE.Vector3(0.04, 0.014, z),
          new THREE.Vector3(0.028, -0.014, z), new THREE.Vector3(0.002, -0.017, z),
        ], 0.008);
        this.ball(hand, '#bea17d', 0.003, -0.017, z, 0.008, 0.0025, 0.006);
      }
      this.thread(hand, skin, [
        new THREE.Vector3(-0.028, 0.029, -0.035), new THREE.Vector3(-0.039, 0.007, -0.015),
        new THREE.Vector3(-0.025, -0.012, 0.004),
      ], 0.011);
      if (side < 0) this.mesh(hand, new THREE.TorusGeometry(0.04, 0.004, 5, 16), this.material('#614b35'), 0, 0.025, -0.058);

      const thigh = this.part(root, `${prefix}-thigh`, side * 0.12, 0, 0);
      thigh.rotation.x = -Math.PI / 2 + 0.025;
      this.capsule(thigh, trousers, 0, -0.18, 0, 0.105, 0.22);
      this.ball(thigh, trousers, 0, -0.405, 0, 0.091, 0.11, 0.092);
      const calf = this.part(thigh, `${prefix}-calf`, 0, -0.405, 0);
      calf.rotation.x = Math.PI / 2 - 0.025;
      this.capsule(calf, trousers, 0, -0.173, 0, 0.069, 0.21);
      this.capsule(calf, '#83908f', 0, -0.30, 0, 0.071, 0.03);
      this.capsule(calf, skin, 0, -0.356, 0.012, 0.045, 0.052);
      this.ball(calf, skin, 0, -0.403, 0.067, 0.071, 0.039, 0.13);
      this.mesh(calf, this.box, this.material('#63513b'), 0, -0.434, 0.062, 0.14, 0.025, 0.26);
      this.mesh(calf, this.box, this.material('#887253'), 0, -0.387, 0.087, 0.14, 0.025, 0.073);
      for (let toe = 0; toe < 4; toe++) this.ball(calf, skin, -0.045 + toe * 0.03, -0.403, 0.167, 0.016, 0.017, 0.031);
    }
    mergeRigidMeshes(root, this.geometries, this.baker);
    return root;
  }

  private createDistantPerson(): THREE.Group {
    const root = new THREE.Group();
    this.ball(root, '#e3dcc7', 0, 0.30, 0, 0.22, 0.30, 0.165);
    this.capsule(root, '#a97855', 0, 0.624, 0.012, 0.066, 0.114);
    this.ball(root, '#e3dcc7', 0, 0.51, 0, 0.24, 0.093, 0.126);
    this.ball(root, '#a97855', 0, 0.83, 0.04, 0.125, 0.17, 0.12);
    this.ball(root, '#39382f', 0, 0.925, 0.02, 0.126, 0.07, 0.11);
    this.mesh(root, this.box, this.material('#b78360'), -0.14, 0.31, 0.162, 0.12, 0.53, 0.022);
    for (const side of [-1, 1]) {
      const thigh = this.capsule(root, '#69777b', side * 0.12, -0.01, 0.19, 0.09, 0.22);
      thigh.rotation.x = Math.PI / 2;
      this.capsule(root, '#69777b', side * 0.12, -0.19, 0.40, 0.067, 0.25);
      this.ball(root, '#63513b', side * 0.12, -0.425, 0.47, 0.075, 0.04, 0.12);
      const upper = this.capsule(root, '#e3dcc7', side * 0.245, 0.365, 0.06, 0.067, 0.17);
      upper.rotation.x = -0.5;
      const forearm = this.capsule(root, '#a97855', side * 0.24, 0.23, 0.24, 0.045, 0.20);
      forearm.rotation.x = -1.15;
    }
    mergeRigidMeshes(root, this.geometries, this.baker);
    return root;
  }

  dispose(): void {
    this.geometries.forEach(geometry => geometry.dispose());
    this.materials.forEach(material => material.dispose());
    this.textures.forEach(texture => texture.dispose());
  }
}

export class Boatman {
  readonly group = new THREE.Group();
  private torso: THREE.Group;
  private head: THREE.Group;
  private eyes: THREE.Group[];
  private shoulders: THREE.Group[];
  private upperArms: THREE.Group[];
  private forearms: THREE.Group[];
  private hands: THREE.Group[];
  private shoulder = new THREE.Vector3();
  private wrist = new THREE.Vector3();
  private axis = new THREE.Vector3();
  private look = new THREE.Vector3();
  private reachError = 0;

  constructor(readonly name: string, private detailed: THREE.Group, private distant: THREE.Group) {
    this.group.name = `${name} - seated boatman`;
    this.group.add(detailed, distant);
    const part = (name: string) => {
      const item = detailed.getObjectByName(name);
      if (!(item instanceof THREE.Group)) throw new Error(`The boatman rig is missing ${name}.`);
      return item;
    };
    this.torso = part('torso');
    this.head = part('head');
    this.eyes = [part('left-eye'), part('right-eye')];
    this.shoulders = [part('left-shoulder'), part('right-shoulder')];
    this.upperArms = [part('left-upper-arm'), part('right-upper-arm')];
    this.forearms = [part('left-forearm'), part('right-forearm')];
    this.hands = [part('left-hand'), part('right-hand')];
    distant.visible = false;
  }

  setDetailed(detailed: boolean): void {
    this.detailed.visible = detailed;
    this.distant.visible = !detailed;
  }

  update(time: number, phase: number, effort: number, grips: readonly OarGrip[], visitor: THREE.Vector3 | null): void {
    this.torso.rotation.x = 0.085 + effort * (0.05 + Math.sin(phase) * 0.065);
    this.torso.position.y = Math.sin(time * 1.6) * 0.003;
    this.group.updateMatrixWorld(true);
    if (visitor && effort < 0.1) {
      this.look.copy(visitor);
      this.group.worldToLocal(this.look);
      this.head.rotation.y = THREE.MathUtils.clamp(Math.atan2(this.look.x, this.look.z), -0.45, 0.45);
    } else this.head.rotation.y = Math.sin(time * 0.3) * 0.025;
    this.head.rotation.x = -this.torso.rotation.x * 0.5;
    const blinkAt = time % 5.2;
    const blink = blinkAt < 0.17 ? Math.sin(blinkAt / 0.17 * Math.PI) : 0;
    for (const eye of this.eyes) eye.scale.y = 1 - blink * 0.94;
    this.reachError = 0;
    for (let i = 0; i < 2; i++) {
      this.shoulders[i].getWorldPosition(this.shoulder);
      this.group.worldToLocal(this.shoulder);
      this.wrist.copy(grips[i].position);
      this.group.worldToLocal(this.wrist);
      const elbow = armElbow(this.shoulder, this.wrist, i === 0 ? -1 : 1);
      this.reachError = Math.max(this.reachError, Math.abs(this.wrist.distanceTo(elbow) - FOREARM));
      this.upperArms[i].position.copy(this.shoulder);
      this.upperArms[i].quaternion.setFromUnitVectors(down, this.axis.subVectors(elbow, this.shoulder).normalize());
      this.forearms[i].position.copy(elbow);
      this.forearms[i].quaternion.setFromUnitVectors(down, this.axis.subVectors(this.wrist, elbow).normalize());
      this.hands[i].position.copy(this.wrist);
      this.axis.copy(grips[i].position).add(grips[i].direction);
      this.group.worldToLocal(this.axis);
      this.axis.sub(this.wrist).normalize();
      this.hands[i].quaternion.setFromUnitVectors(shaftAxis, this.axis);
    }
    this.group.updateMatrixWorld(true);
  }

  get debug(): { seated: boolean; detailed: boolean; armReachError: number; head: number[]; hands: number[][] } {
    return {
      seated: true, detailed: this.detailed.visible, armReachError: this.reachError,
      head: this.head.getWorldPosition(new THREE.Vector3()).toArray(),
      hands: this.hands.map(hand => hand.getWorldPosition(new THREE.Vector3()).toArray()),
    };
  }
}
