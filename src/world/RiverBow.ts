import * as THREE from 'three';
import { GeometryBatch, type WorldAssets } from './geometry';
import { ARROW_CONTACT, ARROW_RELEASE } from './shadowFight';
import type { Traveler } from './Traveler';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const REST = new THREE.Vector3(0.03, 0.056, -0.22);
const SPAN = 0.79, SHAFT = 0.86;
const Z = new THREE.Vector3(0, 0, 1);

function gilt(assets: WorldAssets, color: string) {
  const metal = new THREE.MeshStandardMaterial({ color, metalness: 0.57, roughness: 0.26, envMapIntensity: 1.45 });
  metal.userData.palette = true;
  assets.materials.add(metal);
  return metal;
}

/** Cut a broadside silhouette in the bow's Z (forward), Y (up) plane. */
function cut(points: number[][], thickness: number) {
  const outline = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  return new THREE.ExtrudeGeometry(outline, { depth: thickness, bevelEnabled: false })
    .translate(0, 0, -thickness / 2).rotateY(-Math.PI / 2);
}

/** The grip stays rigid. Progressively turn the horn, including all of its
 * carving and bindings, about the foot of the limb. */
function flex(point: THREE.Vector3) {
  const h = point.y - REST.y, side = Math.sign(h);
  const angle = -side * 0.21 * smoothstep(Math.abs(h), 0.15, SPAN);
  const y = h - side * 0.15, z = point.z - 0.025;
  point.y += (Math.cos(angle) - 1) * y - Math.sin(angle) * z;
  point.z += (Math.cos(angle) - 1) * z + Math.sin(angle) * y;
  return point;
}

const bent = flex(new THREE.Vector3(REST.x, REST.y + SPAN, REST.z));
const inward = REST.y + SPAN - bent.y, back = REST.z - bent.z;

function recurve(assets: WorldAssets) {
  const batch = new GeometryBatch(assets);
  const wood = assets.material('#381821'), red = assets.material('#e2182e');
  const gold = gilt(assets, '#ffd680'), bronze = gilt(assets, '#b6602b');
  const river = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 3.2, 2.7) });
  assets.materials.add(river);
  batch.cylinder(wood, 0, 0.025, 0, 0.021, 0.25);
  for (let i = -5; i <= 8; i++) batch.cylinder(i % 3 ? red : gold, 0, i * 0.016, 0, 0.022, 0.01, 0.23);
  for (const y of [-0.094, 0.141]) batch.cylinder(gold, 0, y, 0, 0.029, 0.014);
  batch.box(gold, 0.023, 0.041, 0, 0.039, 0.008, 0.038);
  batch.ball(red, 0.024, -0.104, 0.014, 0.021);

  const leaf = cut([[-0.235, 0.786], [-0.259, 0.852], [-0.23, 0.904], [-0.131, 0.972],
    [-0.162, 0.91], [-0.143, 0.861], [-0.19, 0.842], [-0.205, 0.786]], 0.025);
  const vein = cut([[-0.228, 0.813], [-0.231, 0.871], [-0.153, 0.951], [-0.194, 0.876], [-0.18, 0.868]], 0.028);
  const nick = cut([[0.77, -0.019], [-0.64, 0], [0.77, 0.019], [0.18, 0]], 1);
  for (const side of [-1, 1]) {
    // Width, height, sweep. The two sharp bevels catch light separately from the dark belly.
    const curve = new THREE.CatmullRomCurve3([
      [0.023, side > 0 ? 0.077 : 0.139, 0], [0.039, 0.175, 0.037], [0.043, 0.23, 0.056],
      [0.031, 0.343, 0.043], [0.023, 0.462, -0.024], [0.016, 0.623, -0.154],
      [0.014, 0.73, -0.214], [0.018, SPAN, REST.z], [0.012, 0.851, -0.178],
    ].map(row => new THREE.Vector3().fromArray(row)));
    const rows = Array.from({ length: 65 }, (_, i) => {
      const p = curve.getPointAt(i / 64), t = curve.getTangentAt(i / 64);
      return { x: REST.x * smoothstep(p.y, 0.15, 0.52), y: REST.y + side * p.y, z: p.z,
        height: 0.009 + 0.245 * p.x, width: p.x, pitch: side * Math.atan2(t.z, t.y) };
    });
    const section = [[-1, -0.6], [-0.61, -1], [0.61, -1], [1, -0.6], [1, 0.59],
      [0.54, 1], [-0.54, 1], [-1, 0.59], [-1, -0.6]];
    for (const [band, finish] of [gold, bronze, gold, wood, bronze, gold, bronze, wood].entries()) {
      const positions = [], indices = [];
      for (const row of rows) {
        const { x, y, z, height, width, pitch } = row;
        for (const [u, v] of [section[band], section[band + 1]]) {
          positions.push(x + u * height, y - Math.sin(pitch) * v * width, z + Math.cos(pitch) * v * width);
        }
        const j = positions.length / 3 - 4;
        if (j < 0) continue;
        if (side > 0) indices.push(j, j + 2, j + 1, j + 1, j + 2, j + 3);
        else indices.push(j, j + 1, j + 2, j + 1, j + 3, j + 2);
      }
      const strip = new THREE.BufferGeometry();
      strip.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      strip.setIndex(indices);
      strip.computeVertexNormals();
      batch.add(strip, finish, 0, 0, 0);
      strip.dispose();
    }
    for (const i of [24, 45, 54]) {
      for (let j = -2; j <= 2; j++) {
        const { x, y, z, height, width, pitch } = rows[i + j];
        batch.add(assets.cylinder, Math.abs(j) === 2 ? gold : red, x, y, z, height + 0.003, 0.014, width + 0.003, 0, pitch);
      }
    }
    for (const i of [9, 14, 19]) {
      const { x, y, z, height, width, pitch } = rows[i];
      if (side > 0) {
        batch.add(nick, bronze, x, y, z, 2 * height + 0.002, 1.3, width * 1.17, 0, pitch);
        batch.add(nick, river, x, y, z, 2 * height + 0.004, 1, width, 0, pitch);
      } else batch.ball(gold, x, y, z, height + 0.01, 0.014, 0.012);
    }
    for (const [plate, finish] of [[leaf, gold], [vein, red]] as const) {
      batch.add(plate, finish, REST.x, REST.y, 0, 1, 1, 1, 0, 0, side > 0 ? 0 : Math.PI);
    }
    batch.ball(gold, REST.x, REST.y + side * SPAN, REST.z, 0.022);
  }
  leaf.dispose();
  vein.dispose();
  nick.dispose();
  const meshes = batch.finish(new THREE.Group());
  const point = new THREE.Vector3();
  for (const mesh of meshes) {
    mesh.name = mesh.material === river ? 'River bow / three burning notches' : 'River bow / carved limbs';
    const geometry = mesh.geometry;
    const drawn = new THREE.BufferGeometry();
    const positions = geometry.attributes.position.clone();
    for (let i = 0; i < positions.count; i++) {
      flex(point.fromBufferAttribute(positions, i));
      positions.setXYZ(i, point.x, point.y, point.z);
    }
    drawn.setAttribute('position', positions);
    drawn.setIndex(geometry.index);
    drawn.computeVertexNormals();
    geometry.morphAttributes.position = [positions];
    geometry.morphAttributes.normal = [drawn.attributes.normal];
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    mesh.updateMorphTargets();
  }
  return meshes;
}

function feathers(batch: GeometryBatch, x: number, y: number, z: number, pitch = 0, fan = 0) {
  const feather = cut([[0.034, 0.006], [0.017, 0.043], [0.062, 0.043], [0.073, 0.033],
    [0.07, 0.042], [0.11, 0.035], [0.118, 0.023], [0.117, 0.032], [0.175, 0.007]], 0.005);
  for (let i = 0; i < 4; i++) {
    const material = batch.assets.material(i % 2 ? '#ffce6f' : '#df1e36');
    batch.add(feather, material, x, y, z, 1, 1, 1, fan, pitch, i * Math.PI / 2);
  }
  feather.dispose();
}

function quiver(assets: WorldAssets) {
  const batch = new GeometryBatch(assets);
  const leather = assets.material('#502623'), red = assets.material('#bd1c31'), gold = gilt(assets, '#edac4e');
  const sleeve = new THREE.CylinderGeometry(0.086, 0.061, 0.53, 16);
  batch.add(sleeve, leather, 0, 0, 0);
  sleeve.dispose();
  batch.cylinder(red, 0, 0.206, 0, 0.087, 0.064);
  for (const y of [-0.26, -0.205, 0.171, 0.235, 0.26]) batch.cylinder(gold, 0, y, 0, 0.078 + 0.05 * y, 0.015);
  batch.box(gold, 0, 0, -0.071, 0.077, 0.077, 0.013, 0, Math.PI / 4);
  batch.box(red, 0, 0, -0.078, 0.049, 0.049, 0.006, 0, Math.PI / 4);
  batch.cylinder(assets.material('#1c1015'), 0, 0.269, 0, 0.079, 0.003);
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.071, y = 0.652 - 0.029 * Math.abs(i) + 0.036 * (i % 2), z = i % 2 ? 0.028 : -0.026;
    const fan = Math.atan2(x - i * 0.019, y - 0.21);
    batch.line(gold, new THREE.Vector3(i * 0.019, 0.21, z), new THREE.Vector3(x, y, z), 0.007);
    feathers(batch, x, y, z, Math.PI / 2, -fan);
  }
  return batch.finish(new THREE.Group());
}

function arrow(assets: WorldAssets) {
  const batch = new GeometryBatch(assets);
  const gold = gilt(assets, '#ffa629');
  const light = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.8, 2.65, 1.08) });
  assets.materials.add(light);
  batch.add(assets.cylinder, light, 0, 0, 0.37, 0.011, 0.74, 0.011, 0, Math.PI / 2);
  for (const z of [0.012, 0.173, 0.194, 0.693, 0.719]) {
    batch.add(assets.cylinder, gold, 0, 0, z, 0.016, 0.019, 0.016, 0, Math.PI / 2);
  }
  feathers(batch, 0, 0, 0);
  const point = cut([[0.735, 0], [0.698, 0.055], [0.771, 0.039], [SHAFT, 0],
    [0.771, -0.039], [0.698, -0.055]], 0.019);
  for (const angle of [0, Math.PI / 2]) batch.add(point, gold, 0, 0, 0, 1, 1, 1, 0, 0, angle);
  point.dispose();
  const crystal = new THREE.OctahedronGeometry(1);
  batch.add(crystal, light, 0, 0, SHAFT - 0.086, 0.023, 0.029, 0.086);
  crystal.dispose();
  return batch.finish(new THREE.Group(), false);
}

const THREAD_ROWS = 20;
function prayerThread() {
  const geometry = new THREE.BufferGeometry();
  const colors = [], indices = [];
  for (let end = 0; end < 2; end++) {
    for (let i = 0; i <= THREAD_ROWS; i++) {
      const j = colors.length / 3;
      const band = i === THREAD_ROWS - 2 || i === THREAD_ROWS - 3;
      colors.push(0.81, 0.006, 0.023, 1.2, band ? 0.68 : 0.034, band ? 0.16 : 0.056);
      if (i) indices.push(j - 2, j - 1, j, j - 1, j + 1, j);
    }
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(colors.length), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  const ends = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  ends.position.set(0.024, -0.104, 0.014);
  ends.frustumCulled = false;
  return ends;
}

function trail() {
  const geometry = new THREE.CylinderGeometry(1, 0, 1, 10, 12, true).translate(0, -0.5, 0).rotateX(Math.PI / 2);
  const position = geometry.attributes.position;
  const colors = [];
  for (let i = 0; i < position.count; i++) {
    const t = 1 + position.getZ(i);
    colors.push(0.13 + 2.4 * t ** 5, 1.4, 2.7 - 2.3 * t ** 3, t * t);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    transparent: true, vertexColors: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
}

/** A little light even at the graphics setting with bloom turned off. */
function glint() {
  const pixels = new Uint8Array(32 * 32 * 4).fill(255);
  for (let i = 0; i < 1024; i++) {
    const radius = Math.hypot(i % 32 - 15.5, Math.floor(i / 32) - 15.5) / 16;
    pixels[4 * i + 3] = Math.round(255 * Math.max(0, 1 - radius) ** 3);
  }
  const map = new THREE.DataTexture(pixels, 32, 32);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const light = new THREE.Sprite(new THREE.SpriteMaterial({
    map, color: new THREE.Color(2.9, 1.5, 0.38), depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  light.position.z = SHAFT - 0.076;
  return light;
}

/** One rider, one bow and one arrow. The shaft leaves the rider's frame on
 * release, so a dodge cannot tow a loose arrow sideways across the river. */
export class RiverBow {
  readonly grip = new THREE.Vector3();
  readonly nock = new THREE.Vector3();
  readonly tip = new THREE.Vector3();
  private readonly bow = new THREE.Group();
  private readonly quiver = new THREE.Group();
  private readonly arrow = new THREE.Group();
  private readonly limbs: THREE.Mesh[] = [];
  private readonly strings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[];
  private readonly thread = prayerThread();
  private readonly light = glint();
  private readonly tail = trail();
  private readonly launch = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly delta = new THREE.Vector3();
  private readonly seat = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private previous = -1;

  constructor(scene: THREE.Scene, assets: WorldAssets, private readonly adi: Traveler) {
    this.bow.name = 'River bow';
    this.quiver.name = 'River bow / quiver';
    this.arrow.name = 'River bow / arrow';
    this.thread.name = 'River bow / red prayer thread';
    for (const mesh of assets.sharedModel('river-recurve', () => recurve(assets))) this.limbs.push(mesh.clone());
    for (const mesh of assets.sharedModel('river-quiver', () => quiver(assets))) this.quiver.add(mesh.clone());
    for (const mesh of assets.sharedModel('river-arrow', () => arrow(assets))) this.arrow.add(mesh.clone());
    this.quiver.position.set(0.018, 0.264, -0.162);
    this.quiver.rotation.set(-0.13, 0, -0.49);
    const string = new THREE.Mesh(assets.cylinder, new THREE.MeshBasicMaterial());
    string.name = 'River bow / string';
    this.strings = [string, string.clone()];
    this.bow.add(...this.limbs, ...this.strings, this.thread);
    this.adi.takeBow(this.bow, this.quiver);
    this.arrow.add(this.light, this.tail);
    this.arrow.visible = false;
    scene.add(this.arrow);
  }

  get visible() { return this.bow.visible; }

  setVisible(value: boolean): void {
    if (this.visible === value) return;
    // The sword reveal also raycasts individual meshes, not just visible roots.
    for (const part of [this.bow, this.quiver, this.arrow]) part.traverse(node => { node.visible = value; });
    if (!value) {
      this.previous = -1;
    }
  }

  pose(time: number, bank: number, shot: number, hurt: number, fall: number, target: THREE.Vector3, still: boolean): void {
    if (!this.visible) return;
    const clock = still ? 0 : time;
    const lift = smoothstep(shot, 0, 0.29) * (1 - smoothstep(shot, 0.69, 0.96));
    const draw = smoothstep(shot, 0.065, ARROW_RELEASE - 0.06) * (1 - smoothstep(shot, 0.7, 0.93));
    const follow = smoothstep(shot, ARROW_RELEASE, ARROW_RELEASE + 0.12) * (1 - smoothstep(shot, 0.73, 0.93));
    const length = this.adi.bowPose(clock, bank, this.bow, REST, target, lift, draw, follow, hurt * (1 - 0.7 * draw), fall);
    this.bow.localToWorld(this.nock.copy(REST).setZ(-length));
    this.grip.setFromMatrixPosition(this.bow.matrixWorld);
    this.bow.getWorldQuaternion(this.arrow.quaternion);
    this.axis.copy(Z).applyQuaternion(this.arrow.quaternion);
    if (shot <= ARROW_RELEASE || this.previous < ARROW_RELEASE || shot < this.previous) this.launch.copy(this.nock);
    this.previous = shot;

    const rearm = 0.93;
    const loose = shot > ARROW_RELEASE && shot < rearm;
    const flight = clamp((shot - ARROW_RELEASE) / (ARROW_CONTACT - ARROW_RELEASE), 0, 1);
    const life = 1 - smoothstep(fall, 0, 0.29);
    const size = life * (loose ? 1 - smoothstep(shot, ARROW_CONTACT + 0.025, rearm) : shot >= rearm ? smoothstep(shot, rearm, 1) : 1);
    let travel = 0;
    if (loose) {
      const distance = this.delta.subVectors(target, this.launch).length();
      const span = Math.max(0, distance - SHAFT);
      const progress = flight * (0.45 + 0.55 * smoothstep(flight, 0, 0.15));
      travel = span * progress;
      this.delta.normalize();
      this.tip.copy(target).addScaledVector(this.delta, travel - span);
      // A shallow rise, with zero slope both at the bow and at the moving diamond.
      const arc = still ? 0 : Math.min(0.32, span * 0.024);
      this.tip.y += 16 * arc * (progress * (1 - progress)) ** 2;
      this.delta.y += 32 * arc * progress * (1 - progress) * (1 - 2 * progress) / Math.max(span, 0.001);
      this.delta.normalize();
      this.arrow.quaternion.premultiply(this.turn.setFromUnitVectors(this.axis, this.delta));
      this.nock.copy(this.tip).addScaledVector(this.delta, -SHAFT * size);
    } else this.tip.copy(this.nock).addScaledVector(this.axis, SHAFT * size);
    this.arrow.position.copy(this.nock);
    const width = size * (loose ? 1 + 0.92 * flight : 1);
    this.arrow.scale.set(width, width, size);
    this.arrow.visible = this.adi.group.visible && size > 0.001;
    this.light.scale.setScalar((still ? 0.21 : 0.28) + 0.16 * draw);
    this.tail.visible = loose && travel > 0;
    this.tail.scale.set(0.058, 0.058, Math.min(travel, still ? 0.85 : 3.9));
    this.tail.material.opacity = (still ? 0.38 : 0.83) * (1 - smoothstep(shot, ARROW_CONTACT, rearm));

    const stretch = Math.max(0, length + REST.z - travel);
    const elapsed = Math.max(0, shot - ARROW_RELEASE - 0.017);
    const ring = still ? 0 : Math.sin(elapsed * 110) * Math.exp(-elapsed * 24);
    if (stretch > 0) this.bow.worldToLocal(this.seat.copy(this.nock));
    else this.seat.copy(REST).z += 0.034 * ring;
    this.bend(stretch, ring);
    this.flutter(clock, follow);
  }

  private bend(stretch: number, ring: number) {
    // Solve (span - inward*f)^2 + (stretch - back*f)^2 = span^2
    // so the tips bend in rather than stretching a supposedly taut string.
    const k = SPAN * inward + stretch * back;
    const f = stretch ** 2 / (k + Math.sqrt(Math.max(0, k ** 2 - (inward ** 2 + back ** 2) * stretch ** 2))) - 0.09 * ring;
    for (const limb of this.limbs) limb.morphTargetInfluences![0] = f;
    this.strings[0].material.color.setRGB(1.8 + f, 1.09 + f, 0.48 + f);
    for (let i = 0; i < 2; i++) {
      const string = this.strings[i];
      const tip = this.delta.set(REST.x, REST.y + (i ? -1 : 1) * (SPAN - inward * f), REST.z - back * f);
      string.position.lerpVectors(tip, this.seat, 0.5);
      tip.sub(this.seat);
      string.scale.set(0.004, tip.length(), 0.004);
      string.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, tip.normalize());
    }
  }

  private flutter(time: number, follow: number) {
    const position = this.thread.geometry.attributes.position;
    let j = 0;
    for (let end = 0; end < 2; end++) {
      for (let i = 0; i <= THREAD_ROWS; i++) {
        const t = i / THREAD_ROWS, wave = Math.sin(7 * time - 9 * t + end * 2);
        const x = (0.086 + 0.032 * wave) * t;
        const y = t * (-0.21 + 0.048 * wave + 0.054 * end + 0.065 * follow);
        const z = -t * (0.373 - 0.093 * end);
        const w = lerp(0.017, 0.006, t);
        position.setXYZ(j++, x, y + w, z - w);
        position.setXYZ(j++, x + 0.008, y - w, z + w);
      }
    }
    position.needsUpdate = true;
  }

  dispose(): void {
    this.setVisible(false);
    this.bow.removeFromParent();
    this.quiver.removeFromParent();
    this.arrow.removeFromParent();
    this.strings[0].material.dispose();
    this.thread.geometry.dispose();
    this.thread.material.dispose();
    this.tail.geometry.dispose();
    this.tail.material.dispose();
    this.light.material.map?.dispose();
    this.light.material.dispose();
  }
}
