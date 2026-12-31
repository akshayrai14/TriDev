import * as THREE from 'three';
import { clothPanel, ColorBaker, mergeRigidMeshes, upperSleeve, type MaterialMaps } from './geometry';
import { combHair, hairCap, hairLock, HairWind, neckProfile, StoryFace } from './StoryFace';
import { createRiderPose, RIDER_PALM, solveArm } from './bikeMath';

type Point = [number, number, number];
const { lerp, smoothstep } = THREE.MathUtils;

const IVORY = '#fffcf7', CHARCOAL = '#393944', BERRY = '#ba2c5a';
const PALM_FORWARD = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

// The kurta's yoke, berry side insets and narrow Banarasi diamond border
// share one surface, so the weave follows the folds without floating trim.
function kurta() {
  const band = Array.from({ length: 9 }, (_, j) => [0.171 + j * 0.0004, 0.342 + j * 0.003]);
  // Continue the shoulder over the neck rather than intersecting two shells.
  // The last two columns control the depth and shade of the turned edge.
  const collar = [[0.09, 0.466, 0.82], [0.087, 0.469, 0.85, 0.8], [0.085, 0.471, 0.87],
    [0.076, 0.478, 0.91], [0.07, 0.488, 0.95], [0.067, 0.498, 0.975], [0.067, 0.507, 0.98],
    [0.068, 0.516, 0.98], [0.068, 0.519, 0.98, 0.8], [0.069, 0.521, 0.98], [0.068, 0.524, 0.98],
    [0.065, 0.526, 0.98], [0.056, 0.526, 0.97, 0.8], [0.048, 0.516, 0.97, 0.56]];
  const rows = [[0.18, -0.069], [0.181, -0.054], [0.177, -0.041], [0.173, 0.014],
    [0.164, 0.063], [0.151, 0.11], [0.146, 0.144], [0.15, 0.159], [0.146, 0.17],
    [0.148, 0.192], [0.154, 0.23], [0.166, 0.303], [0.171, 0.34], ...band,
    [0.174, 0.368], [0.175, 0.386], [0.175, 0.398], [0.171, 0.411], [0.164, 0.424],
    [0.149, 0.437], [0.128, 0.448], [0.111, 0.456], ...collar];
  const hem = (y: number, z: number) => y
    + (0.012 - z * 0.095) * smoothstep(y, 0.23, 0.34) * (1 - smoothstep(y, 0.368, 0.46))
    - 0.18 * Math.max(0, z) * smoothstep(y, 0.478, 0.524);
  const cloth = clothPanel(rows.map(([r, y]) => new THREE.Vector2(r, y)), 128, -Math.PI);
  const { position } = cloth.attributes;
  const ivory = new THREE.Color(IVORY), charcoal = new THREE.Color(CHARCOAL), berry = new THREE.Color(BERRY);
  const zari = new THREE.Color('#f3da9b'), plum = new THREE.Color('#79324e');
  const thread = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const pull = Math.sin(43 * x + 19 * y + 8 * z) * smoothstep(Math.abs(x), 0.052, 0.14)
      * (1 - smoothstep(Math.abs(y - 0.13), 0.04, 0.21));
    const [, , depth = 0.721, tone = 1] = rows[i % rows.length];
    position.setXYZ(i, x + 0.0025 * pull, hem(y, z) + 0.014 * pull, z * depth);
    const inset = Math.abs(z + 0.028 * Math.sin(12 * y)) < 0.014;
    let color = y > 0.367 ? ivory : inset ? berry : charcoal;
    if (y > 0.341 && y < 0.367) {
      const weft = Math.abs(Math.floor(i / rows.length) % 8 - 4);
      const warp = Math.abs(Math.round((y - 0.354) / 0.003));
      color = warp === 4 || weft + warp === 3 ? zari : plum;
    }
    thread.setXYZ(i, tone * color.r, tone * color.g, tone * color.b);
  }
  cloth.setAttribute('color', thread);
  cloth.computeVertexNormals();

  // The placket and its pearl buttons follow every row of the same contour.
  const front = ([r, y, depth = 0.721]: number[], x: number) => {
    const z = Math.sqrt(r * r - x * x);
    return [hem(y, z), z * depth];
  };
  const seam = rows.filter(([, y]) => y >= 0.366 && y <= 0.524).reverse();
  const fold = [[-0.01, -0.001, 0.77], [-0.008, 0.001, 0.72], [-0.006, 0.0023, 1],
    [0.012, 0.0023, 1], [0.014, 0.0015, 0.8], [0.016, 0.003, 1],
    [0.019, 0.003, 1], [0.021, 0.001, 0.76], [0.022, -0.001, 1]];
  const placket = new THREE.PlaneGeometry(1, 1, fold.length - 1, seam.length - 1);
  const edge = new THREE.BufferAttribute(new Float32Array(placket.attributes.position.count * 3), 3);
  seam.forEach((row, j) => fold.forEach(([x, lift, tone], k) => {
    const i = j * fold.length + k, [y, z] = front(row, x);
    const color = k === 5 || k === 6 ? berry : ivory;
    const end = j === 0 || j === seam.length - 1;
    placket.attributes.position.setXYZ(i, x, y, z + (end ? -0.0005 : lift));
    placket.attributes.uv.setXY(i, x / 0.22, y / 0.22);
    edge.setXYZ(i, tone * color.r, tone * color.g, tone * color.b);
  }));
  placket.setAttribute('color', edge);
  placket.computeVertexNormals();
  const buttons = [0.411, 0.448, 0.498].map(height => {
    const i = rows.findIndex(([, y]) => y === height);
    const [y, z] = front(rows[i], 0.005);
    const [ay, az] = front(rows[i - 1], 0.005), [by, bz] = front(rows[i + 1], 0.005);
    return { y, z: z + 0.002, pitch: Math.atan2(bz - az, by - ay) };
  });
  return { cloth, placket, buttons };
}

// Paint the roots into the shared hair mesh, preserving each lock's wind UVs.
function bob(add: (shape: THREE.BufferGeometry) => void) {
  const root = new THREE.Color('#6e4835'), honey = new THREE.Color('#f2c57f');
  const champagne = new THREE.Color('#ffe3ad'), pearl = new THREE.Color('#fff2d0'), low = new THREE.Color('#bc874e');
  const dye = new THREE.Color();
  const paint = (shape: THREE.BufferGeometry, tone: THREE.Color) => {
    const { position, uv } = shape.attributes;
    const color = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const split = Math.abs(x - 0.038 - 0.15 * z);
      const roots = (1 - smoothstep(split, 0.003, 0.066)) * smoothstep(y, 0.098, 0.183);
      const tip = smoothstep(-uv.getY(i), 0.52, 1);
      dye.copy(tone).lerp(pearl, tip * 0.32).lerp(root, roots).multiplyScalar(0.76 + 0.24 * smoothstep(y, -0.13, 0.1));
      color.setXYZ(i, dye.r, dye.g, dye.b);
    }
    shape.setAttribute('color', color);
    add(shape);
  };
  const { sin, cos, PI } = Math;
  paint(hairCap().scale(1.035, 1.01, 1.03).translate(0, 0.003, -0.005), low);
  for (let i = 0; i < 19; i++) {
    const a = (i / 18 - 0.5) * 2.79;
    const x = 0.154 * sin(a), z = -0.174 * cos(a);
    const fall = -0.132 + 0.024 * sin(a) + 0.006 * sin(1.8 * i);
    paint(hairLock(0.025 + 0.002 * sin(i),
      [0.035, 0.176, -0.044], [x * 0.62, 0.182, z * 0.64], [x, 0.095, z - 0.005],
      [x * 1.05, 0.016, z - 0.014], [x, -0.064, z - 0.008],
      [x * 0.87, fall + 0.019, z * 0.87], [x * 0.7, fall, z * 0.7]),
    i % 4 === 0 ? low : i % 3 ? honey : champagne);
  }
  // Short behind the near ear, with the other side sweeping across the
  // forehead and turning back under the jaw rather than down the chest.
  for (const s of [-1, 1]) for (let i = 0; i < 11; i++) {
    const u = i / 10;
    const part = 0.055 - 0.03 * u;
    const depth = 0.115 - 0.203 * u;
    const lift = sin(PI * u), wave = 0.003 * sin(i * 1.63 + s);
    const h = 0.132 + 0.069 * lift + wave;
    const start: Point = [part, h - 0.017, depth - 0.028];
    const width = 0.022 + wave;
    const lock = s > 0 ? hairLock(width, start,
      [part + 0.016, h + 0.022, depth], [0.104, h - 0.002, depth + 0.003],
      [0.143 + wave, 0.073 + 0.054 * lift, 0.063 - 0.165 * u],
      [0.157, 0.038 + 0.024 * lift, 0.012 - 0.137 * u], [0.147, -0.021, -0.042 - 0.093 * u],
      [0.119 - 0.041 * u, -0.094 + wave, -0.058 - 0.077 * u])
      : hairLock(width, start,
        [part - 0.018, h + 0.032, depth + 0.012], [-0.018, h + 0.027, depth + 0.032],
        [-0.087, h - 0.012, depth + 0.023], [-0.143, 0.057 + 0.076 * lift, depth - 0.014],
        [-0.164 + wave, -0.021 + 0.03 * u, 0.074 - 0.181 * u],
        [-0.142 + wave, -0.106, 0.082 - 0.198 * u], [-0.123, -0.153 + wave, 0.054 - 0.171 * u],
        [-0.096 + wave, -0.169 + 0.034 * u, 0.022 - 0.14 * u]);
    paint(lock, i % 3 === 1 ? honey : champagne);
  }
  for (let i = 0; i < 5; i++) {
    const u = i / 4, flick = 0.005 * sin(i * 1.82);
    paint(hairLock(i % 2 ? 0.006 : 0.011,
      [0.051, 0.127, 0.092], [0.018, 0.151 + flick, 0.137], [-0.048, 0.102 + 0.038 * u, 0.145],
      [-0.112, 0.065 + flick, 0.122], [-0.135 - 0.021 * u, -0.018, 0.078],
      [-0.108 - 0.02 * u, -0.092, 0.086 + flick], [-0.104, -0.121 - 0.023 * u, 0.088],
      [-0.112 + flick, -0.144 - 0.024 * u, 0.049]), i % 2 ? pearl : champagne);
  }
}

// Bend the cross sections through each knuckle. The finger still pivots as
// one piece at the palm so the same pad touches the moving wheel.
function finger(side: number, length: number) {
  const rows = [[0, -length - 0.02, 0.016, 0.69], [0.0055, -length - 0.017, 0.0135, 0.69],
    [0.0077, -length - 0.013, 0.01, 0.69], [0.0083, -length - 0.008, 0.006, 0.65],
    [0.0078, -length - 0.003, 0.0028, 0.5], [0.0086, -length, 0.0015, 0.28],
    [0.0088, -length * 0.54, 0, 0.06], [0.009, -0.004, 0, 0], [0.0094, 0.005, 0, 0],
    [0.006, 0.011, 0, 0], [0, 0.014, 0, 0]];
  const digit = new THREE.LatheGeometry(rows.map(([r, y]) => new THREE.Vector2(r, y)), 10);
  const p = digit.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [, y, offset, curl] = rows[i % rows.length], x = p.getX(i);
    p.setX(i, Math.cos(curl) * x - side * offset);
    p.setY(i, y - side * Math.sin(curl) * x);
  }
  digit.computeVertexNormals();
  return digit;
}

/** The root is the hip, so B2 can leave the bench and stand on the landing. */
export class B2 {
  readonly group = new THREE.Group();
  private readonly face = new StoryFace('B2', 'illustrated');
  private readonly shoulders = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly drops = new THREE.Group();
  private readonly wind = new HairWind();
  private readonly legs = [new THREE.Group(), new THREE.Group()];
  private readonly knees = [new THREE.Group(), new THREE.Group()];
  private readonly feet = [new THREE.Group(), new THREE.Group()];
  private readonly arms = [new THREE.Group(), new THREE.Group()];
  private readonly elbows = [new THREE.Group(), new THREE.Group()];
  private readonly hands = [new THREE.Group(), new THREE.Group()];
  private readonly fingers = [new THREE.Group(), new THREE.Group()];
  private readonly poseIK = createRiderPose();
  private readonly grip = new THREE.Vector3();
  private readonly aligned = new THREE.Quaternion();
  private readonly wheelRotation = new THREE.Quaternion();
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();

  constructor(linen: MaterialMaps) {
    this.group.name = 'B2 / The weaver’s daughter';
    const chest = this.shoulders;
    const head = this.head;
    this.group.add(chest, ...this.legs);
    chest.add(head);
    head.scale.set(0.778, 0.787, 0.801);
    head.position.set(0, 0.655, 0.022);
    head.add(this.drops);
    this.drops.position.set(0, -0.069, 0.018);
    const skin = '#d99067', dark = '#292a36';
    const silver = '#dce7ee', oxide = '#77818a', pearl = '#fff9e6';
    const parts = new Set<THREE.BufferGeometry>();
    const palette = new Map<string, THREE.MeshStandardMaterial>();
    const material = (ink: string) => {
      if (!palette.has(ink)) {
        const paint = new THREE.MeshStandardMaterial({ color: ink, roughness: 0.72 });
        if (ink === IVORY || ink === dark || ink === BERRY) {
          paint.map = linen.color;
          paint.bumpMap = linen.height;
          paint.bumpScale = 0.0015;
          paint.roughness = 0.91;
        } else if (ink === silver || ink === oxide || ink === pearl) {
          paint.roughness = 0.31;
          paint.metalness = 0.54;
          paint.envMapIntensity = 1.55;
        }
        paint.userData.palette = true;
        palette.set(ink, paint);
      }
      return palette.get(ink)!;
    };
    const mesh = (group: THREE.Group, shape: THREE.BufferGeometry, color: string | THREE.Material, position: Point) => {
      const piece = new THREE.Mesh(shape, typeof color === 'string' ? material(color) : color);
      parts.add(shape);
      piece.position.set(...position);
      group.add(piece);
      return piece;
    };
    const sphere = new THREE.SphereGeometry(1, 20, 14);
    const round = (group: THREE.Group, color: string, at: Point, size: Point) => {
      const item = mesh(group, sphere, color, at);
      item.scale.set(...size);
      return item;
    };
    const cord = (group: THREE.Group, color: string, r: number, ...points: Point[]) =>
      mesh(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))),
        points.length * 4, r, 8, false), color, [0, 0, 0]);
    const blonde = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.77 });
    this.materials.add(blonde);
    combHair(blonde, this.wind);
    bob(shape => mesh(head, shape, blonde, [0, 0, 0]));
    const bead = new THREE.SphereGeometry(1, 9, 6);
    const throat = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.86, vertexColors: true });
    this.materials.add(throat);
    for (const s of [-1, 1]) {
      mesh(head, StoryFace.ear(s), throat, [s * 0.13, -0.04, 0.001]).scale.set(0.023, 0.042, 0.022);
      const x = s * 0.14;
      const gem = (ink: string, dx: number, y: number, z: number, r: number) =>
        mesh(this.drops, bead, ink, [x + dx, y, z]).scale.set(r, r, r * 0.78);
      gem(silver, 0, 0, 0, 0.009);
      gem(oxide, 0, 0, 0.006, 0.005);
      gem(pearl, 0, 0, 0.01, 0.003);
      for (const scale of [1, 0.71]) {
        const path = [[0, -0.006], [-0.008, -0.026], [-0.018, -0.052], [-0.013, -0.066],
          [0, -0.071], [0.013, -0.066], [0.018, -0.052], [0.008, -0.026]];
        const lace = path.map(([dx, y]) => new THREE.Vector3(x + dx * scale, y * scale, -s * dx * 0.33));
        mesh(this.drops, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lace, true), 32,
          scale * 0.0024, 6, true), silver, [0, 0, 0]);
      }
      mesh(this.drops, new THREE.OctahedronGeometry(1), silver, [x, -0.025, 0]).scale.set(0.005, 0.02, 0.005);
      for (const k of [-1, 0, 1]) gem(pearl, 0.011 * k, -0.075 + 0.005 * k ** 2, -s * k * 0.0036, 0.0036);
    }
    mesh(chest, neckProfile(), throat, [0, 0, 0]).scale.z = 0.92;
    const brocade = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84,
      map: linen.color, bumpMap: linen.height, bumpScale: 0.0014 });
    this.materials.add(brocade);
    const { cloth, placket, buttons } = kurta();
    mesh(chest, cloth, brocade, [0, 0, 0]);
    mesh(chest, placket, brocade, [0, 0, 0]);
    const button = new THREE.LatheGeometry([[0.005, -0.001], [0.006, 0], [0.006, 0.002],
      [0.005, 0.003], [0.004, 0.0024], [0.002, 0.003], [0, 0.0032]]
      .map(([r, y]) => new THREE.Vector2(r, y)), 16);
    for (const { y, z, pitch } of buttons) {
      mesh(chest, button, silver, [0.005, y, z]).rotation.x = Math.PI / 2 + pitch;
    }
    round(this.group, dark, [0, -0.02, 0], [0.161, 0.102, 0.109]);
    const fabric = (bone: THREE.Group, rows: number[][], depth: number) => {
      mesh(bone, clothPanel(rows.map(([r, y]) => new THREE.Vector2(r, y)), 24), dark, [0, 0, 0]).scale.z = depth;
    };
    const palm = new THREE.LatheGeometry([[0, -0.038], [0.012, -0.035], [0.018, -0.027],
      [0.021, -0.016], [0.023, 0.002], [0.022, 0.018], [0.021, 0.031], [0.022, 0.045],
      [0.016, 0.05], [0, 0.052]].map(([r, y]) => new THREE.Vector2(r, y)), 20);
    const pad = palm.attributes.position;
    for (let i = 0; i < pad.count; i++) {
      pad.setZ(i, pad.getZ(i) * (1.72 - 0.57 * smoothstep(pad.getY(i), -0.015, 0.031)));
    }
    palm.computeVertexNormals();
    const thumb = new THREE.LatheGeometry([[0, -0.028], [0.007, -0.026], [0.01, -0.022],
      [0.011, -0.013], [0.013, 0], [0.014, 0.011], [0.012, 0.022], [0, 0.028]]
      .map(([r, y]) => new THREE.Vector2(r, y)), 14).scale(1, 1, 0.92);
    const binding = clothPanel([[0.026, -0.174], [0.034, -0.179], [0.038, -0.178], [0.039, -0.175],
      [0.042, -0.151], [0.043, -0.147], [0.042, -0.144], [0.034, -0.143]]
      .map(([r, y]) => new THREE.Vector2(r, y)), 24);
    const braid = new THREE.TorusGeometry(0.0398, 0.002, 6, 24).rotateX(Math.PI / 2);
    for (const s of [-1, 1]) {
      cord(chest, BERRY, 0.003, [s * 0.086, 0.025, 0.109], [s * 0.108, 0.075, 0.089],
        [s * 0.117, 0.11, 0.071], [s * 0.12, 0.14, 0.063]);
      round(chest, silver, [s * 0.12, 0.14, 0.064], [0.005, 0.006, 0.004]);
      const i = s < 0 ? 0 : 1;
      const thigh = this.legs[i], knee = this.knees[i], foot = this.feet[i];
      thigh.position.x = s * 0.089;
      thigh.add(knee);
      knee.position.y = -0.39;
      knee.add(foot);
      foot.position.y = -0.36;
      fabric(thigh, [[0.043, -0.414], [0.056, -0.37], [0.054, -0.332], [0.059, -0.311],
        [0.055, -0.298], [0.069, -0.194], [0.081, -0.091], [0.081, -0.027], [0.07, 0.03], [0, 0.069]], 1.14);
      round(knee, dark, [0, -0.005, 0], [0.057, 0.062, 0.061]);
      fabric(knee, [[0.041, -0.365], [0.047, -0.327], [0.05, -0.314], [0.043, -0.299],
        [0.045, -0.256], [0.058, -0.149], [0.06, -0.095], [0.054, -0.034], [0.051, 0.006]], 1.11);
      round(foot, '#492d27', [0, -0.02, 0.036], [0.064, 0.056, 0.126]);
      round(foot, '#d29a65', [0, -0.064, 0.037], [0.065, 0.016, 0.129]);
      round(foot, CHARCOAL, [0, -0.006, 0.084], [0.06, 0.024, 0.016]);
      const arm = this.arms[i], elbow = this.elbows[i];
      arm.position.set(s * 0.2, 0.42, 0);
      elbow.position.y = -0.27;
      chest.add(arm);
      arm.add(elbow);
      mesh(arm, upperSleeve(s, [[0.036, -0.293], [0.046, -0.26], [0.051, -0.221], [0.047, -0.207],
        [0.052, -0.196], [0.055, -0.141], [0.057, -0.104], [0.059, -0.064], [0.062, -0.021],
        [0.06, 0.004], [0.048, 0.022], [0.025, 0.031], [0, 0.034]]), IVORY, [0, 0, 0]).scale.z = 1.04;
      const cuff = [[0.033, -0.177], [0.037, -0.142], [0.044, -0.13], [0.04, -0.116],
        [0.046, -0.069], [0.048, -0.033], [0.044, -0.02], [0.047, -0.012], [0.038, 0.025], [0, 0.042]];
      mesh(elbow, clothPanel(cuff.map(([r, y]) => new THREE.Vector2(r, y)), 18),
        IVORY, [0, 0, 0]).scale.z = 1.07;
      mesh(elbow, binding, BERRY, [0, 0, 0]);
      mesh(elbow, braid, silver, [0, -0.168, 0]);
      const hand = this.hands[i], fingers = this.fingers[i];
      elbow.add(hand);
      hand.add(fingers);
      hand.name = s < 0 ? 'Bittu left palm' : 'Bittu right palm';
      hand.position.copy(RIDER_PALM);
      fingers.position.set(-s * 0.004, -0.032, 0);
      mesh(hand, palm, skin, [0, 0, 0]);
      for (let k = 0; k < 4; k++) {
        const z = -0.026 + 0.017 * k;
        const len = 0.026 - 0.0025 * (k - 1.6) ** 2;
        mesh(fingers, finger(s, len), skin, [0, 0, z]);
      }
      mesh(hand, thumb, skin, [-s * 0.025, 0.019, 0.023]).rotation.set(-0.57, 0, -s * 0.89);
    }
    mergeRigidMeshes(this.group, this.geometries, new ColorBaker(this.materials));
    head.add(this.face.mesh);
    parts.forEach(g => g.dispose());
    palette.forEach(m => m.dispose());
  }

  pose(t: number, voice: number, emotion: 'wake' | 'talk' | 'listen', still: boolean, eyeContact = false) {
    const worry = emotion === 'wake';
    const talk = emotion !== 'listen';
    const motion = still ? 0 : 1;
    const glance = eyeContact ? 0 : motion * (talk ? Math.sin(t * 1.8) * 0.24 : Math.cos(t * 0.79) * 0.8);
    const refocus = eyeContact && !still ? 0.14 * Math.sin(t * 1.6) : 0;
    this.face.draw(t + 0.72, voice, glance + refocus, worry);
    this.drops.rotation.x = motion * (0.056 * Math.sin(t * 3.4) + 0.024 * Math.sin(t * 5.8));
    this.head.rotation.set(0.02 + motion * (Math.sin(t * 2.6) * 0.033 + (talk ? 0.018 * Math.sin(t * 5.7) : 0)),
      glance * 0.19, (worry ? 0.09 : -0.024) + motion * Math.cos(t * 1.57) * 0.035);
    this.shoulders.rotation.set((worry ? 0.12 : 0.025) + motion * Math.sin(t * 2.3) * 0.015, 0, 0);
    this.shoulders.position.set(0, motion * Math.sin(t * 2.46) * 0.004, 0);
    if (!eyeContact) this.wind.sample(t, still, 0, this.head.rotation.y);
    this.step(0, 0, 0);
    for (let i = 0; i < 2; i++) {
      const gesture = i === 0 && talk ? motion * Math.max(0, Math.sin(t * 1.46)) : 0;
      this.arms[i].rotation.set(-0.23 - 0.41 * gesture, 0, (i ? 1 : -1) * 0.12);
      this.elbows[i].rotation.x = -0.95 - 0.65 * gesture;
      this.hands[i].quaternion.identity();
      this.fingers[i].rotation.z = 0;
    }
  }

  private step(stand: number, distance: number, weight: number) {
    const phase = distance / 1.32;
    const turn = phase * Math.PI * 2;
    const dip = weight * (0.061 + 0.018 * Math.cos(2 * turn));
    for (let i = 0; i < 2; i++) {
      const u = (phase + 0.5 * i) % 1;
      const swing = Math.max(0, (u - 0.5) * 2);
      const lift = Math.sin(Math.PI * swing) * weight;
      // Match the planted foot's travel to the boards passing under the hip.
      const reach = (0.33 - Math.min(u, 0.5) * 1.32 + 0.66 * smoothstep(swing, 0, 1)) * weight;
      const down = 0.75 - dip - lift * 0.135;
      const bend = Math.acos(THREE.MathUtils.clamp((down ** 2 + reach ** 2 - 0.39 ** 2 - 0.36 ** 2) / (2 * 0.39 * 0.36), -1, 1));
      const thigh = -Math.atan2(reach, down) - Math.atan2(0.36 * Math.sin(bend), 0.39 + 0.36 * Math.cos(bend));
      this.legs[i].rotation.x = lerp(-1.55, thigh, stand);
      this.knees[i].rotation.x = lerp(1.69, bend, stand);
      this.feet[i].rotation.x = lerp(-0.14, -thigh - bend + lift * 0.28 * Math.cos(swing * Math.PI), stand);
    }
    return dip;
  }

  pilot(t: number, voice: number, wheel: THREE.Group, still: boolean, release: number, speed: number) {
    this.pose(t, voice, 'listen', still, true);
    const rise = smoothstep(release, 0.21, 1);
    this.step(rise, 0, 0);
    this.shoulders.position.y *= 1 - rise;
    this.shoulders.rotation.x = this.poseIK.lean = 0.105 + 0.25 * Math.sin(rise * Math.PI);
    this.head.rotation.x += lerp(-0.098, 0.12, rise);
    this.head.rotation.y = -0.21 * Math.sin(release * Math.PI);
    this.wind.sample(t, still, speed, this.head.rotation.y);
    this.poseIK.rootY = this.shoulders.position.y;
    this.poseIK.rootZ = 0;
    wheel.getWorldQuaternion(this.wheelRotation).multiply(PALM_FORWARD);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      const letGo = smoothstep(release, i * 0.12, 0.67 + i * 0.12);
      // Solve for the palm outside the 16 mm rim, not its centreline. The
      // thumb rests on the near side and the fingers curl over the far side.
      this.group.worldToLocal(wheel.localToWorld(this.grip.set(s * (0.205 + 0.036), 0, -0.014)));
      this.grip.y += 0.81;
      solveArm(this.poseIK, i, this.grip);
      this.arms[i].rotation.set(lerp(this.poseIK.armX[i], 0.11, letGo), this.poseIK.armY[i] * (1 - letGo),
        lerp(this.poseIK.armZ[i], s * 0.16, letGo));
      this.elbows[i].rotation.x = lerp(this.poseIK.forearm[i], -0.34, letGo);
      this.elbows[i].getWorldQuaternion(this.aligned).invert().multiply(this.wheelRotation);
      this.hands[i].quaternion.slerp(this.aligned, 1 - letGo);
      this.fingers[i].rotation.z = -s * 1.19 * (1 - letGo);
    }
  }

  walk(t: number, voice: number, distance: number, weight: number, still: boolean) {
    this.pose(t, voice, 'talk', still, true);
    const turn = distance * Math.PI * 2 / 1.32;
    const sway = Math.sin(turn) * weight;
    const swing = Math.cos(turn - 0.23) * weight;
    this.group.position.y -= this.step(1, distance, weight);
    this.shoulders.rotation.set(0.079 + 0.027 * weight, -0.128 * swing, -0.049 * sway);
    this.head.rotation.set(0.14 * weight, 0.11 * swing, 0.034 * sway);
    this.wind.sample(t, still, weight * 2.2, sway * 0.4);
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      this.arms[i].rotation.set(0.1 - side * swing * 0.34, 0, side * (0.15 + 0.21 * weight));
      this.elbows[i].rotation.x = -0.32 - side * swing * 0.14;
    }
  }

  faceToFace(t: number, voice: number, eyes: THREE.Vector3, still: boolean, gesture: number, glance: number) {
    this.pose(t, voice, 'talk', still, true);
    this.step(1, 0, 0);
    const shift = still ? 0 : Math.sin(t * 1.42);
    this.shoulders.position.x = 0.017 * shift;
    this.shoulders.rotation.set(0.055 + gesture * 0.037 + shift * 0.012, 0.075 - gesture * 0.12, -0.034 * shift);
    this.head.lookAt(eyes);
    const nod = still ? 0 : Math.sin(t * 3.4) * 0.019 + 0.058 * Math.max(0, Math.sin(t * 2.19)) ** 6;
    this.head.rotateX(0.245 * glance + nod);
    this.head.rotateZ(-0.026 + 0.043 * shift);
    this.wind.sample(t, still, 0, this.head.rotation.y + nod * 3);
    this.arms[1].rotation.set(0.038 - 0.04 * shift, 0, 0.125);
    this.elbows[1].rotation.x = -0.25;
    this.arms[0].rotation.set(0.055 - 0.59 * gesture, 0.41 * gesture, -0.13 - 0.1 * gesture);
    this.elbows[0].rotation.x = -0.32 - 1.04 * gesture;
  }

  eyes(out: THREE.Vector3) {
    return this.head.getWorldPosition(out);
  }

  openPalm(out: THREE.Vector3) {
    return this.elbows[0].localToWorld(out.set(0, -0.224, 0.023));
  }

  dispose() {
    this.group.removeFromParent();
    this.face.dispose();
    this.geometries.forEach(g => g.dispose());
    this.materials.forEach(m => m.dispose());
  }
}
