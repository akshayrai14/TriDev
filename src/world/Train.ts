import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { weatherIron, type WorldAssets } from './geometry';
import { carX, TRAIN } from './trainMath';
import { BRIDGE, FREIGHT, freightPose } from './navik';
import type { TrainState } from './trainMath';

type Part = { geometry: THREE.BufferGeometry; color: THREE.Color };

const CAR_COUNT = TRAIN.coaches + 1;
const WHITE = new THREE.Color('#ffffff');
const ORANGE = new THREE.Color('#b64b25');
const CREAM = new THREE.Color('#ead7a8');
const BLUE = new THREE.Color('#286da8');
const ROOF = new THREE.Color('#3f4448');
const DARK = new THREE.Color('#101316');
const METAL = new THREE.Color('#202225');
const SKIN = new THREE.Color('#5d3726');
const HEADLIGHT = new THREE.Color('#ffd37a');
const matrix = new THREE.Matrix4();

function paint(geometry: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const count = geometry.getAttribute('position').count;
  const data = new Uint8Array(count * 4);
  const r = Math.round(color.r * 255);
  const g = Math.round(color.g * 255);
  const b = Math.round(color.b * 255);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = 255;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 4, true));
  return geometry;
}

function box(parts: Part[], color: THREE.Color, x: number, y: number, z: number, sx: number, sy: number, sz: number): void {
  const geometry = new THREE.BoxGeometry(sx, sy, sz);
  geometry.translate(x, y, z);
  parts.push({ geometry, color });
}

function cylinder(
  parts: Part[], color: THREE.Color, x: number, y: number, z: number,
  rx: number, ry: number, rz: number, radius: number, length: number, radial = 10,
): void {
  const geometry = new THREE.CylinderGeometry(radius, radius, length, radial, 1);
  geometry.rotateX(rx);
  geometry.rotateY(ry);
  geometry.rotateZ(rz);
  geometry.translate(x, y, z);
  parts.push({ geometry, color });
}

function mergeParts(parts: Part[]): THREE.BufferGeometry {
  const geometries = parts.map(part => paint(part.geometry, part.color));
  const merged = mergeGeometries(geometries, false);
  parts.forEach(part => part.geometry.dispose());
  merged.computeBoundingSphere();
  return merged;
}

function createCoachBody(): THREE.BufferGeometry {
  const parts: Part[] = [];
  box(parts, BLUE, 0, 2.0, 0, TRAIN.coachLength, 3.05, TRAIN.coachWidth);
  box(parts, CREAM, 0, 2.45, TRAIN.coachWidth * 0.5 + 0.035, TRAIN.coachLength - 1.8, 0.18, 0.05);
  box(parts, CREAM, 0, 2.45, -TRAIN.coachWidth * 0.5 - 0.035, TRAIN.coachLength - 1.8, 0.18, 0.05);
  cylinder(parts, ROOF, 0, 3.58, 0, 0, 0, Math.PI / 2, TRAIN.coachWidth * 0.53, TRAIN.coachLength, 14);
  for (let i = 0; i < 9; i++) box(parts, ROOF, -8 + i * 2, 4.22, 0, 0.36, 0.2, 0.48);
  for (const x of [-9.4, 9.4]) {
    box(parts, BLUE, x, 1.85, TRAIN.coachWidth * 0.5 + 0.04, 1.0, 2.0, 0.08);
    box(parts, BLUE, x, 1.85, -TRAIN.coachWidth * 0.5 - 0.04, 1.0, 2.0, 0.08);
  }
  return mergeParts(parts);
}

function createCoachDark(): THREE.BufferGeometry {
  const parts: Part[] = [];
  for (const side of [-1, 1]) {
    const z = side * (TRAIN.coachWidth * 0.5 + 0.055);
    for (let i = 0; i < 11; i++) {
      const x = -8.1 + i * 1.62;
      box(parts, DARK, x, 2.55, z, 0.92, 0.62, 0.06);
      for (const bar of [-0.22, 0, 0.22]) box(parts, CREAM, x + bar, 2.55, z + side * 0.018, 0.035, 0.68, 0.035);
      if (i % 4 === 1) box(parts, CREAM, x + 0.2, 2.88, z + side * 0.02, 0.46, 0.06, 0.035);
    }
    for (const x of [-9.4, 9.4]) {
      box(parts, DARK, x, 1.9, z, 0.54, 1.35, 0.06);
      box(parts, CREAM, x + 0.38, 2.0, z + side * 0.025, 0.06, 1.5, 0.04);
    }
    for (const x of [-10.95, 10.95]) box(parts, DARK, x, 2.05, z, 0.22, 2.5, 0.11);
  }
  return mergeParts(parts);
}

function createCoachSilhouettes(): THREE.BufferGeometry {
  const parts: Part[] = [];
  for (const side of [-1, 1]) {
    const z = side * (TRAIN.coachWidth * 0.5 + 0.09);
    for (const i of [1, 3, 6, 8]) {
      const x = -8.1 + i * 1.62;
      cylinder(parts, SKIN, x - 0.1, 2.54, z, Math.PI / 2, 0, 0, 0.16, 0.06, 8);
      box(parts, DARK, x - 0.1, 2.22, z, 0.35, 0.38, 0.06);
    }
    const doorX = side > 0 ? 9.4 : -9.4;
    cylinder(parts, SKIN, doorX, 2.2, z, Math.PI / 2, 0, 0, 0.14, 0.08, 8);
    box(parts, DARK, doorX, 1.56, z, 0.34, 0.85, 0.08);
    box(parts, CREAM, doorX + 0.32, 1.72, z + side * 0.035, 0.05, 0.95, 0.035);
  }
  return mergeParts(parts);
}

function createCoachUnderframe(): THREE.BufferGeometry {
  const parts: Part[] = [];
  box(parts, METAL, 0, 0.66, 0, TRAIN.coachLength - 1.8, 0.34, 1.8);
  for (const x of [-7.0, 7.0]) {
    box(parts, METAL, x, 0.58, 0, 2.6, 0.45, 1.95);
    for (const wx of [-0.62, 0.62]) for (const z of [-1.22, 1.22]) cylinder(parts, METAL, x + wx, 0.36, z, Math.PI / 2, 0, 0, 0.36, 0.16);
    for (const z of [-1.0, 1.0]) box(parts, METAL, x, 0.86, z, 1.4, 0.12, 0.14);
  }
  for (const x of [-10.95, 10.95]) box(parts, METAL, x, 0.88, 0, 0.5, 0.42, 0.8);
  return mergeParts(parts);
}

function createLocoBody(): THREE.BufferGeometry {
  const parts: Part[] = [];
  box(parts, ORANGE, 0, 1.75, 0, TRAIN.locoLength, 2.55, TRAIN.locoWidth);
  box(parts, CREAM, 0, 2.3, TRAIN.locoWidth * 0.5 + 0.04, TRAIN.locoLength - 1.2, 0.28, 0.06);
  box(parts, CREAM, 0, 2.3, -TRAIN.locoWidth * 0.5 - 0.04, TRAIN.locoLength - 1.2, 0.28, 0.06);
  box(parts, ROOF, -1.8, 3.25, 0, 13.5, 0.52, TRAIN.locoWidth * 0.92);
  box(parts, ORANGE, 5.95, 3.05, 0, 3.0, 2.1, TRAIN.locoWidth * 0.96);
  box(parts, ORANGE, 8.55, 2.18, 0, 1.7, 1.45, TRAIN.locoWidth * 0.9);
  for (const x of [-3.5, -1.0, 1.6]) {
    box(parts, DARK, x, 2.95, TRAIN.locoWidth * 0.5 + 0.05, 1.2, 0.44, 0.06);
    box(parts, DARK, x, 2.95, -TRAIN.locoWidth * 0.5 - 0.05, 1.2, 0.44, 0.06);
  }
  box(parts, DARK, 7.15, 3.4, TRAIN.locoWidth * 0.5 + 0.05, 0.82, 0.58, 0.06);
  box(parts, DARK, 7.15, 3.4, -TRAIN.locoWidth * 0.5 - 0.05, 0.82, 0.58, 0.06);
  box(parts, DARK, 8.0, 3.35, 0, 0.06, 0.55, 1.22);
  for (const x of [-4.2, -2.6, 0.8]) cylinder(parts, ROOF, x, 3.7, 0, 0, 0, 0, 0.42, 0.18, 12);
  cylinder(parts, METAL, -5.5, 3.78, 0.55, 0, 0, 0, 0.16, 0.55, 10);
  for (const side of [-1, 1]) {
    box(parts, CREAM, -0.5, 1.5, side * 1.78, 15.8, 0.08, 0.08);
    for (let i = 0; i < 8; i++) box(parts, CREAM, -7.3 + i * 1.9, 1.18, side * 1.78, 0.06, 0.58, 0.06);
  }
  return mergeParts(parts);
}

function createLocoUnderframe(): THREE.BufferGeometry {
  const parts: Part[] = [];
  box(parts, METAL, 0, 0.68, 0, 17.8, 0.48, 2.0);
  for (const x of [-5.8, 5.7]) {
    box(parts, METAL, x, 0.58, 0, 3.7, 0.5, 2.05);
    for (const wx of [-1.1, 0, 1.1]) for (const z of [-1.27, 1.27]) cylinder(parts, METAL, x + wx, 0.38, z, Math.PI / 2, 0, 0, 0.39, 0.18);
  }
  for (const x of [-9.8, 9.8]) box(parts, METAL, x, 0.8, 0, 0.55, 0.36, 0.78);
  return mergeParts(parts);
}

function createHeadlights(): THREE.BufferGeometry {
  const parts: Part[] = [];
  box(parts, HEADLIGHT, 9.45, 2.35, -0.36, 0.06, 0.24, 0.24);
  box(parts, HEADLIGHT, 9.45, 2.35, 0.36, 0.06, 0.24, 0.24);
  box(parts, HEADLIGHT, 9.56, 2.35, 0, 0.08, 1.4, 2.0);
  return mergeParts(parts);
}

function createCarrier() {
  const parts: Part[] = [];
  const { length, width } = FREIGHT;
  const top = FREIGHT.roof - TRAIN.railTopY;
  const oxide = new THREE.Color('#904631'), primer = new THREE.Color('#64382d');
  const deck = new THREE.Color('#887e6f'), steel = new THREE.Color('#aba596');
  const yellow = new THREE.Color('#d29937');
  box(parts, METAL, 0, 0.84, 0, length, 0.45, 3.32);
  // Two covered bays under one unbroken load deck. Recess the welds
  // and wear strips so the plates finish at the tyre contact height.
  box(parts, METAL, 0, top - 0.14, 0, length, 0.2, width);
  for (let x = -length / 2 + 0.5; x < length / 2; x++) {
    box(parts, deck, x, top - 0.02, 0, 0.982, 0.04, 3.61);
    for (const side of [-1, 1]) {
      box(parts, ROOF, x, top - 0.02, side * 2.12, 0.98, 0.04, 0.57);
      box(parts, steel, x, top - 0.017, side * 1.71, 0.044, 0.04, 0.12);
      if (Math.abs(x) > 0.6) box(parts, primer, x, 2.38, side * 1.73, 0.102, 2.51, 0.1);
    }
  }
  for (const side of [-1, 1]) {
    const bay = side * length / 4, end = side * (length / 2 - 0.12);
    box(parts, oxide, bay, 2.37, 0, length / 2 - 0.4, 2.63, 3.42);
    box(parts, primer, end, 2.38, 0, 0.18, 2.47, 3.52);
    for (const s of [-1, 1]) {
      box(parts, oxide, end + side * 0.08, 2.38, s * 0.82, 0.06, 2.24, 1.57);
      box(parts, steel, end + side * 0.15, 2.39, s * 0.45, 0.08, 2.34, 0.057);
      box(parts, yellow, end + side * 0.2, 2.13, s * 0.67, 0.07, 0.065, 0.49);
      for (const h of [1.49, 2.34, 3.27]) box(parts, ROOF, end + side * 0.13, h, s * 1.52, 0.07, 0.135, 0.34);
      const door = s * 1.81;
      box(parts, primer, bay, 2.31, door, 3.81, 2.47, 0.13);
      for (const d of [-1, 1]) {
        box(parts, oxide, bay + 0.92 * d, 2.31, door + s * 0.08, 1.77, 2.28, 0.08);
        box(parts, steel, bay + 0.32 * d, 2.31, door + s * 0.14, 0.046, 2.31, 0.045);
        box(parts, ROOF, bay + 1.67 * d, 2.31, door + s * 0.14, 0.088, 2.33, 0.045);
      }
      box(parts, yellow, bay, 2.08, door + s * 0.18, 0.96, 0.072, 0.06);
      box(parts, CREAM, bay - 4.03, 2.78, s * 1.79, 1.52, 0.48, 0.048);
      for (let i = 0; i < 3; i++) box(parts, primer, bay - 4.13, 2.63 + i * 0.14, s * 1.821, 1.02 + i * 0.14, 0.056, 0.021);
      box(parts, primer, bay, 1.23, s * 1.79, length / 2 - 0.25, 0.26, 0.1);
      box(parts, yellow, bay, 1.27, s * 1.857, length / 2 - 0.25, 0.065, 0.048);
    }
    for (let x = 1 - length / 2; x < length / 2; x += 2) {
      box(parts, METAL, x, top - 0.31, side * 2.03, 0.14, 0.19, 1.04);
      box(parts, DARK, x - 0.5, top - 0.09, side * (width / 2 - 0.09), 1, 0.18, 0.18);
      box(parts, yellow, x + 0.5, top - 0.09, side * (width / 2 - 0.09), 1, 0.18, 0.18);
    }
    for (const x of [-15.6, -5, 5, 15.6]) {
      box(parts, DARK, x, 0.55, side * 1.19, 2.69, 0.42, 0.25);
      for (const dx of [-0.85, 0.85]) {
        cylinder(parts, METAL, x + dx, 0.42, side * 0.91, Math.PI / 2, 0, 0, 0.42, 0.5);
        cylinder(parts, ROOF, x + dx, 0.42, side * 1.33, Math.PI / 2, 0, 0, 0.155, 0.1);
      }
    }
    box(parts, METAL, side * (length / 2 + 0.34), 0.88, 0, 0.72, 0.34, 0.6);
  }
  return mergeParts(parts);
}

function makeMaterial(): THREE.MeshStandardMaterial {
  const paint = new THREE.MeshStandardMaterial({ color: WHITE, vertexColors: true, roughness: 0.63, metalness: 0.22 });
  paint.onBeforeCompile = weatherIron;
  return paint;
}

export class Train {
  readonly group = new THREE.Group();
  private readonly meshes: THREE.InstancedMesh[] = [];
  private carrier?: THREE.Mesh;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly position = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3(1, 1, 1);
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(_assets: WorldAssets) {
    this.group.name = 'Raj Ghat procedural passenger train';
    const body = this.ownMaterial(makeMaterial());
    const detail = this.ownMaterial(makeMaterial());
    const glow = this.ownMaterial(new THREE.MeshBasicMaterial({
      color: '#ffd37a', transparent: true, opacity: 0.42, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));

    this.addMesh(createLocoBody(), body, 1);
    this.addMesh(createLocoUnderframe(), detail, 1);
    this.addMesh(createHeadlights(), glow, 1);
    this.addMesh(createCoachBody(), body, TRAIN.coaches);
    this.addMesh(createCoachDark(), detail, TRAIN.coaches);
    this.addMesh(createCoachSilhouettes(), detail, TRAIN.coaches);
    this.addMesh(createCoachUnderframe(), detail, TRAIN.coaches);
    this.group.visible = false;
  }

  freight(x: number, time: number) {
    if (!this.carrier) {
      const geometry = createCarrier();
      this.geometries.push(geometry);
      this.carrier = new THREE.Mesh(geometry, this.meshes[0].material);
      this.carrier.castShadow = this.carrier.receiveShadow = true;
      this.group.add(this.carrier);
    }
    this.group.visible = this.carrier.visible = true;
    const wagon = freightPose(x);
    this.carrier.position.set(x, TRAIN.railTopY, BRIDGE.z + wagon.offset);
    this.carrier.rotation.y = wagon.yaw;
    const locoX = x - FREIGHT.hitch + TRAIN.locoLength / 2;
    const loco = freightPose(locoX, 11.5);
    for (let i = 0; i < this.meshes.length; i++) {
      this.meshes[i].visible = i < 3;
      if (i >= 3) continue;
      this.setInstance(this.meshes[i], 0, locoX,
        TRAIN.railTopY + 0.01 * Math.sin(time * 7), BRIDGE.z + loco.offset, Math.PI + loco.yaw, 0);
      this.meshes[i].instanceMatrix.needsUpdate = true;
    }
  }

  place(state: TrainState, railY: number, trackZ: number, time: number): void {
    if (![state.front, state.speed, railY, trackZ, time].every(Number.isFinite)) throw new Error('Train placement must be finite.');
    const tail = state.front - state.direction * (TRAIN.locoLength + TRAIN.coaches * TRAIN.coachLength + TRAIN.gap * TRAIN.coaches);
    if (!state.running || (state.front < -600 && tail < -600) || (state.front > 600 && tail > 600)) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    if (this.carrier?.visible) {
      this.carrier.visible = false;
      for (const mesh of this.meshes) mesh.visible = true;
    }
    const yaw = state.direction > 0 ? 0 : Math.PI;
    const locoX = carX(state, 0);
    const locoBounce = Math.sin(time * 4.1) * 0.01;
    const locoRoll = Math.sin(time * 2.7) * 0.01;
    for (let i = 0; i < 3; i++) this.setInstance(this.meshes[i], 0, locoX, railY + locoBounce, trackZ, yaw, locoRoll);
    for (let i = 1; i < CAR_COUNT; i++) {
      const phase = i * 1.73;
      const bounce = Math.sin(time * 4.4 + phase) * 0.01;
      const roll = Math.sin(time * 2.9 + phase) * 0.01;
      const x = carX(state, i);
      for (let m = 3; m < this.meshes.length; m++) this.setInstance(this.meshes[m], i - 1, x, railY + bounce, trackZ, yaw, roll);
    }
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.meshes.forEach(mesh => mesh.dispose());
    this.geometries.forEach(geometry => geometry.dispose());
    this.materials.forEach(material => material.dispose());
  }

  private addMesh(geometry: THREE.BufferGeometry, material: THREE.Material, count: number): void {
    this.geometries.push(geometry);
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.meshes.push(mesh);
    this.group.add(mesh);
  }

  private ownMaterial<T extends THREE.Material>(material: T): T {
    this.materials.push(material);
    return material;
  }

  private setInstance(mesh: THREE.InstancedMesh, index: number, x: number, y: number, z: number, yaw: number, roll: number): void {
    this.position.set(x, y, z);
    this.euler.set(roll, yaw, 0);
    this.quaternion.setFromEuler(this.euler);
    matrix.compose(this.position, this.quaternion, this.scale);
    mesh.setMatrixAt(index, matrix);
  }
}
