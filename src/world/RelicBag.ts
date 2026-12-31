import * as THREE from 'three';
import { createShipInBottle } from './Galleon';
import { GeometryBatch, type WorldAssets } from './geometry';
import { createRiverSword } from './RiverSword';
import type { Bottle } from './relics';
import type { Traveler } from './Traveler';

const { lerp, smoothstep } = THREE.MathUtils;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// Keep vertices across the flat leather as well as the rolled edges so the middle can bow out.
function panel(w: number, h: number, d: number, radius: number) {
  const shape = new THREE.BoxGeometry(2, 2, 2, 12, 12, 6);
  const { position, normal } = shape.attributes;
  const core = v(w / 2 - radius, h / 2 - radius, d / 2 - radius);
  const point = new THREE.Vector3(), edge = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    edge.copy(point).clampScalar(-2 / 3, 2 / 3);
    point.sub(edge).normalize();
    normal.setXYZ(i, point.x, point.y, point.z);
    edge.multiplyScalar(1.5).multiply(core).addScaledVector(point, radius);
    position.setXYZ(i, edge.x, edge.y, edge.z);
  }
  return shape;
}

// Bend the stitched trim, zip and buckles with the leather, leaving the shoulder side fixed.
function shapeLoad(mesh: THREE.Mesh, flap: boolean) {
  const geometry = mesh.geometry;
  const loaded = geometry.attributes.position.clone();
  for (let i = 0; i < loaded.count; i++) {
    const x = loaded.getX(i), y = loaded.getY(i), z = loaded.getZ(i);
    const front = flap ? 1 : smoothstep(-z, 0.01, 0.14);
    const bow = front * (1 - (x / 0.18) ** 2);
    loaded.setXYZ(i, x, y - 0.014 * bow, z - (flap ? 0.036 : 0.027) * bow);
  }
  const full = new THREE.BufferGeometry().setAttribute('position', loaded).setIndex(geometry.index);
  full.computeVertexNormals();
  geometry.morphAttributes.position = [loaded];
  geometry.morphAttributes.normal = [full.attributes.normal];
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  mesh.updateMorphTargets();
}

/** The straps stay on the shoulders; the gusset expands away from Adi's back. */
export class RelicBag {
  readonly group = new THREE.Group();
  private readonly pouch = new THREE.Group();
  private readonly flap = new THREE.Group();
  private readonly sheath = new THREE.Group();
  private readonly sword;
  private readonly leather;
  private glass?: ReturnType<typeof createShipInBottle>;
  private readonly hand = new THREE.Vector3();
  pickup?: 'sword' | 'bottle';
  elapsed = 0;

  constructor(private readonly assets: WorldAssets, hasSword: boolean, bottle?: Bottle) {
    this.group.name = 'Adi / river satchel';
    this.pouch.position.set(0, 0.196, -0.137);
    this.group.add(this.pouch, this.flap, this.sheath);
    const b = new GeometryBatch(assets);
    const hide = assets.material('#784129'), trim = assets.material('#402019'), brass = assets.material('#e9b666');
    const stitch = assets.material('#cd9061'), red = assets.material('#8f2626');
    const pad = (mat: THREE.Material, y: number, z: number, w: number, h: number, d: number, r: number) => {
      const shape = panel(w, h, d, r);
      b.add(shape, mat, 0, y, z);
      shape.dispose();
    };
    for (const side of [-1, 1]) {
      const points = [[0.118, 0.32, -0.213], [0.14, 0.438, -0.113], [0.132, 0.486, 0.026],
        [0.132, 0.417, 0.128], [0.151, 0.269, 0.097], [0.165, 0.15, 0.02], [0.119, 0.074, -0.183]];
      const strap = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, y, z]) => v(side * x, y, z))), 36, 0.008, 8);
      const pos = strap.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const j = Math.floor(i / 9) * 9;
        const x = (pos.getX(j) + pos.getX(j + 4)) / 2;
        pos.setX(i, x + 2.45 * (pos.getX(i) - x));
      }
      strap.computeVertexNormals();
      b.add(strap, trim, 0, 0, 0);
      strap.dispose();
      b.box(brass, side * 0.141, 0.359, 0.135, 0.041, 0.025, 0.008);
      b.box(trim, side * 0.141, 0.359, 0.14, 0.032, 0.016, 0.006);
    }
    b.finish(this.group);
    pad(trim, 0, -0.078, 0.346, 0.382, 0.16, 0.059);
    pad(hide, 0, -0.093, 0.339, 0.373, 0.164, 0.053);
    pad(trim, -0.076, -0.172, 0.274, 0.152, 0.054, 0.027);
    pad(hide, -0.075, -0.184, 0.261, 0.141, 0.043, 0.02);
    const zip = new THREE.BoxGeometry(0.233, 0.006, 0.004, 12);
    b.add(zip, brass, 0, -0.028, -0.207);
    zip.dispose();
    b.box(brass, -0.09, -0.041, -0.211, 0.01, 0.03, 0.006, 0, -0.27);
    b.box(red, 0, -0.087, -0.207, 0.052, 0.052, 0.004, 0, Math.PI / 4);
    b.box(brass, 0, -0.087, -0.211, 0.034, 0.034, 0.004, 0, Math.PI / 4);
    for (const s of [-1, 1]) {
      b.box(trim, s * 0.141, 0.025, -0.161, 0.026, 0.196, 0.013);
      for (let i = 0; i < 10; i++) b.box(stitch, s * 0.141, 0.017 * i - 0.045, -0.17, 0.003, 0.008, 0.002);
    }
    this.leather = b.finish(this.pouch);
    pad(trim, -0.081, 0, 0.34, 0.165, 0.052, 0.024);
    pad(hide, -0.078, -0.011, 0.331, 0.152, 0.047, 0.022);
    for (let i = -11; i <= 11; i++) b.box(stitch, i * 0.013, -0.134, -0.035, 0.008, 0.002, 0.003);
    for (const s of [-1, 1]) {
      b.box(trim, s * 0.102, -0.112, -0.037, 0.03, 0.16, 0.01);
      b.box(brass, s * 0.102, -0.151, -0.045, 0.044, 0.032, 0.008);
      b.box(trim, s * 0.102, -0.151, -0.05, 0.032, 0.019, 0.005);
      b.ball(brass, s * 0.102, -0.151, -0.054, 0.005);
    }
    this.leather.push(...b.finish(this.flap));
    for (const mesh of this.leather) shapeLoad(mesh, mesh.parent === this.flap);

    this.sword = createRiverSword(assets, true);
    this.sword.scale.setScalar(0.91);
    this.sheath.scale.set(0.89, 0.91, 0.91);
    this.group.add(this.sword);
    // Follow the talwar's curved point, leaving the knuckle guard and its red thread exposed.
    const at = (t: number) => v(0.19 * t ** 3, 0.105 + 1.045 * t, 0);
    for (let i = 1; i <= 24; i++) {
      const a = at((i - 1) / 24), c = at(i / 24);
      const radius = (0.047 + i * 0.00048) * (1 - 0.47 * smoothstep(i, 20, 25));
      b.add(assets.cylinder, i === 1 || i === 2 || i === 17 || i > 22 ? brass : trim,
        (a.x + c.x) / 2, (a.y + c.y) / 2, 0, radius, a.distanceTo(c) + 0.007, 0.019, 0, 0, -Math.atan2(c.x - a.x, c.y - a.y));
    }
    b.finish(this.sheath);
    this.sword.visible = hasSword;
    if (bottle) this.store(bottle);
    this.place();
  }

  get duration() { return this.pickup === 'sword' ? 2.54 : 2.48; }

  get turn() { return this.pickup === 'bottle' ? smoothstep(this.elapsed, 1.21, this.duration - 0.16) : 0; }

  private store(kind?: Bottle) {
    this.glass?.dispose();
    this.glass = kind ? createShipInBottle(kind) : undefined;
    if (this.glass) this.group.add(this.glass.group);
  }

  take(bottle?: Bottle) {
    this.pickup = bottle ? 'bottle' : 'sword';
    this.elapsed = 0;
    this.sword.visible = true;
    if (bottle) this.store(bottle);
  }

  unpack() {
    this.store();
    this.place();
  }

  pose(adi: Traveler, dt: number) {
    const t = this.elapsed += dt;
    if (t >= this.duration) {
      this.pickup = undefined;
      adi.clearAction();
      this.place();
      return;
    }
    const weight = smoothstep(t, 0, 0.25) * (1 - smoothstep(t, 0.89, 1.39));
    if (this.pickup === 'sword' && t > 1.39) {
      adi.setAction('lookUp', 'lookUp', 1, 0.74 * smoothstep(t, 1.39, 1.68) * (1 - smoothstep(t, 1.98, 2.47)));
    } else adi.setAction('offer', 'stow', smoothstep(t, 0.22, 0.83), weight, this.pickup === 'bottle');
  }

  place(adi?: Traveler) {
    const t = this.elapsed, slide = smoothstep(t, 0.61, 1.1);
    const bounce = this.pickup ? Math.sin(Math.PI * smoothstep(t, 0.77, 1.32)) : 0;
    const blade = this.pickup === 'sword' ? slide : Number(this.sword.visible);
    const glass = this.pickup === 'bottle' ? slide : Number(!!this.glass);
    const load = 0.57 * blade + 0.43 * glass;
    const depth = 0.68 + 0.63 * load + bounce * 0.105;
    for (const mesh of this.leather) mesh.morphTargetInfluences![0] = load;
    this.pouch.scale.set(1 + 0.12 * load, 1 + 0.057 * load, depth);
    this.flap.scale.x = 1 + 0.078 * load;
    this.flap.position.set(0, 0.366 + 0.036 * load, -0.135 - 0.171 * depth);
    this.flap.rotation.x = this.pickup ? 0.57 * smoothstep(t, 0.16, 0.54) * (1 - smoothstep(t, 0.88, 1.32)) : 0;
    this.sword.position.set(0.14, 0.563 - 0.012 * bounce, -0.222 - 0.047 * load);
    this.sword.rotation.set(0, Math.PI, -Math.PI - 0.59, 'ZYX');
    this.sheath.visible = this.sword.visible;
    if (this.glass) {
      this.glass.group.position.set(-0.122, 0.32 - 0.012 * bounce, -0.286);
      this.glass.group.rotation.set(2.96, 0.16, 1.94, 'ZXY');
    }
    if (this.pickup && adi && slide < 1) {
      const item = this.glass?.group ?? this.sword;
      this.group.worldToLocal(adi.handPosition(this.hand, this.glass ? 'left' : 'right'));
      const reach = smoothstep(t, 0.32, 0.99);
      const swing = Math.sin(Math.PI * reach);
      item.position.lerp(this.hand, 1 - reach);
      item.position.x += (this.glass ? -0.115 : 0.17) * swing;
      item.position.y += 0.089 * swing;
      item.position.z -= 0.095 * swing;
      if (this.glass) {
        item.rotation.z = lerp(2.86, 1.94, reach);
        item.position.y += 0.14 * (1 - slide) * reach;
      } else {
        item.rotation.z = lerp(-0.46, -Math.PI - 0.59, reach);
        item.position.y += 0.12 * (1 - slide) * reach;
      }
    }
    this.sheath.position.copy(this.sword.position);
    this.sheath.quaternion.copy(this.sword.quaternion);
  }

  dispose() {
    this.glass?.dispose();
    this.assets.disposeBatches(this.group);
  }
}
