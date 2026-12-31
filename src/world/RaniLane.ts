import * as THREE from 'three';
import { GeometryBatch, surfaceNoise } from './geometry';
import type { WorldAssets } from './geometry';
import { groundAt, shoreX } from './ghatMath';
import { BLADE, LANE_Z } from './relics';
import { createRiverSword } from './RiverSword';

const { PI, sin, cos } = Math;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const bank = shoreX(LANE_Z), bladeX = BLADE.x - bank, bladeZ = BLADE.z - LANE_Z;
const grip = 0.745, seat = 0.76, tailLinks = 14;
const coats = ['#f3ddc2', '#ffe2b4', '#d8c7b5', '#ffefdb', '#dac1aa'].map(c => new THREE.Color(c));

// X is measured from the bank. The first family shares the two continuous
// copings at the mouth; farther in, leave the stair flight at 49–55 clear.
type Crossing = [x: number, side: number, span: number, south: number, north: number,
  size: number, duration: number, cue?: number, returnCue?: number];
const crossings: Crossing[] = [
  [-40.51, 1, 1.11, 0.44, 0.58, 1.1, 0.74, 0.49],
  [-41.35, 1, 1.11, 0.44, 0.58, 0.76, 0.64, 1.31, 3.58],
  [-39.93, -1, 1.11, 0.44, 0.58, 1.01, 0.77, 2.24],
  [-44.85, -1, 1.15, 0.25, 0.67, 0.93, 0.72],
  [-47.39, 1, 1.13, 0.51, 0.08, 0.74, 0.68],
  [-55.86, -1, 1.02, 0.36, 0.46, 1.04, 0.74],
  [-59.78, 1, 1.05, 0.69, 0.22, 0.86, 0.77],
  [-64.12, -1, 1.14, 0.09, 0.49, 1, 0.69],
  [-72.43, 1, 1.14, 0.34, 0.67, 0.81, 0.67],
  [-75.26, -1, 1.11, 0.39, 0.16, 1.13, 0.71],
  [-80.47, 1, 1.06, 0.72, 0.28, 0.96, 0.76],
  [-86.43, -1, 0.98, 0.21, 0.55, 0.8, 0.72],
  [-89.23, 1, 0.98, 0.48, 0.12, 1, 0.74],
  [-93.78, -1, 1.13, 0.61, 0.33, 0.9, 0.68],
];

// Cross sections run from rump to neck (+Z), with a lighter ventral coat.
type Section = [z: number, top: number, bottom: number, width: number, color: string];
function pelt(b: GeometryBatch, rows: Section[], underside: string, sides = 16) {
  const pos: number[] = [], colors: number[] = [], faces: number[] = [];
  const belly = new THREE.Color(underside);
  for (const [z, top, bottom, width, color] of rows) {
    const start = pos.length / 3, back = new THREE.Color(color);
    for (let i = 0; i < sides; i++) {
      const a = i * 2 * PI / sides, h = sin(a);
      pos.push(width * cos(a), lerp(bottom, top, 0.5 + h * 0.5), z);
      const tint = back.clone().lerp(belly, smoothstep(-h, 0.05, 0.9));
      tint.multiplyScalar(0.96 + 0.065 * sin(i * 8.4 + z * 29)).toArray(colors, colors.length);
      if (start) {
        const p = start + i, q = start + (i + 1) % sides;
        faces.push(p - sides, q - sides, p, p, q - sides, q);
      }
    }
  }
  const skin = new THREE.BufferGeometry();
  skin.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  skin.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  skin.setIndex(faces);
  skin.computeVertexNormals();
  b.add(skin, b.assets.baker.resolve(b.assets.material('#ffffff'))!, 0, 0, 0);
  skin.dispose();
}

function furMaterial() {
  const fur = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 });
  fur.onBeforeCompile = shader => {
    const varying = 'varying vec2 vCoat;\n';
    shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vCoat = position.xz + position.y * vec2(0.81, 0.32);`);
    shader.fragmentShader = varying + surfaceNoise + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float clump = weatherNoise(vCoat * vec2(89., 37.));
      float hair = weatherNoise(vCoat * vec2(525., 102.) + 1.5 * clump);
      float closeUp = 1.0 - smoothstep(0.001, 0.007, length(fwidth(vCoat)));
      diffuseColor.rgb *= 1.0 + 0.26 * (clump - 0.5) + 0.52 * closeUp * (hair - 0.5);`);
  };
  return fur;
}

function body(b: GeometryBatch) {
  pelt(b, [
    [-0.106, 0.01, 0, 0.004, '#7e503b'], [-0.087, 0.07, -0.067, 0.072, '#9d653f'],
    [-0.033, 0.11, -0.12, 0.111, '#be8553'], [0.04, 0.127, -0.129, 0.124, '#ac794b'],
    [0.119, 0.13, -0.123, 0.114, '#99683e'], [0.183, 0.132, -0.126, 0.115, '#966441'],
    [0.254, 0.136, -0.109, 0.12, '#aa8157'], [0.31, 0.136, -0.072, 0.101, '#b98f61'],
    [0.354, 0.123, -0.02, 0.077, '#c09b6e'], [0.383, 0.09, 0.041, 0.025, '#c6a171'],
  ], '#efdbb6', 22);
}

function face(b: GeometryBatch, young: boolean) {
  const a = b.assets;
  const skin = a.material(young ? '#e6a083' : '#d78669'), lip = a.material('#86483e');
  const beard = a.material('#e4c494'), hair = a.material(young ? '#714832' : '#8c603d');
  pelt(b, [
    [-0.11, 0.02, 0, 0.006, '#a4754a'], [-0.089, 0.069, -0.05, 0.068, '#b08355'],
    [-0.05, 0.1, -0.083, 0.096, '#a4764b'], [0.003, 0.111, -0.098, 0.109, '#a97749'],
    [0.052, 0.096, -0.1, 0.098, '#bc8e5a'], [0.085, 0.065, -0.08, 0.075, '#dfb47e'],
    [0.1, 0.022, -0.048, 0.05, '#e4bb86'],
  ], '#f4dcb2', 22);
  pelt(b, [
    [0.057, 0.084, -0.091, 0.074, '#eab186'], [0.086, 0.071, -0.1, 0.079, '#df8a6a'],
    [0.103, 0.042, -0.102, 0.067, '#eea080'], [0.116, 0.01, -0.099, 0.047, '#d98062'],
    [0.139, -0.032, -0.09, 0.043, '#e5a484'], [0.154, -0.049, -0.082, 0.033, '#d89171'],
    [0.159, -0.06, -0.075, 0.01, '#d88e74'],
  ], '#f1c3a5');
  for (const s of [-1, 1]) {
    b.add(a.sphere, skin, s * 0.109, -0.003, -0.008, 0.038, 0.046, 0.021, s * 0.72);
    b.add(a.sphere, lip, s * 0.118, -0.004, 0.005, 0.025, 0.032, 0.012, s * 0.72);
    b.add(a.sphere, skin, s * 0.12, -0.01, 0.012, 0.01, 0.017, 0.008, s * 0.72);
    b.add(a.sphere, beard, s * 0.078, -0.037, 0.057, 0.034, 0.066, 0.036, 0, 0.32, -s * 0.28);
    for (let j = 0; j < 6; j++) {
      b.add(a.cone, j % 2 ? beard : a.material('#cda470'), s * (0.096 - 0.006 * j), -0.038 - 0.009 * j,
        0.043 + j * 0.008, 0.01, 0.062, 0.01, 0, -2.74, s * (0.2 + 0.08 * j));
    }
    b.add(a.sphere, a.material('#975a43'), s * 0.036, 0.008, 0.101, 0.028, 0.022, 0.012, s * 0.25);
    b.add(a.sphere, hair, s * 0.035, 0.034, 0.101, 0.041, young ? 0.007 : 0.011, 0.012, s * 0.25, 0, -s * 0.1);
    b.ball(a.material('#e79d82'), s * 0.013, -0.039, 0.139, 0.014, 0.012, 0.012);
    b.add(a.sphere, a.material('#512c26'), s * 0.011, -0.043, 0.15, 0.005, 0.0034, 0.003, 0, 0, -s * 0.34);
    b.line(lip, new THREE.Vector3(0, -0.072, 0.159), new THREE.Vector3(s * 0.033, -0.074, 0.15), 0.002);
    b.line(lip, new THREE.Vector3(s * 0.033, -0.074, 0.15), new THREE.Vector3(s * 0.042, -0.07, 0.136), 0.0018);
  }
  for (let j = -5; j <= 5; j++) {
    b.add(a.cone, j % 2 ? hair : a.material('#b58457'), j * 0.012, 0.103 - 0.00075 * j * j,
      0.016, 0.012, young ? 0.062 : 0.044, 0.018, 0, -0.91, -j * 0.075);
  }
}

function eyes(b: GeometryBatch) {
  const a = b.assets;
  for (const s of [-1, 1]) {
    b.add(a.sphere, a.material('#291811'), s * 0.036, 0, 0, 0.02, 0.012, 0.008, s * 0.22);
    b.ball(a.material('#965321'), s * 0.035, 0, 0.004, 0.011, 0.011, 0.007);
    b.ball(a.material('#180f0d'), s * 0.035, 0.001, 0.01, 0.0076, 0.0084, 0.004);
    b.ball(a.material('#fffbe7'), s * 0.035 - 0.003, 0.005, 0.013, 0.0027);
  }
}

function paw(b: GeometryBatch, side: number) {
  const a = b.assets, palm = a.material('#85543f'), fingers = a.material('#643a31');
  b.ball(palm, 0, 0, 0.022, 0.027, 0.017, 0.037);
  b.add(a.sphere, fingers, -side * 0.027, -0.002, 0.035, 0.008, 0.008, 0.022, -side * 0.39);
  for (let i = 0; i < 4; i++) {
    const n = i - 1.5, length = 0.028 - Math.abs(n) * 0.004;
    b.add(a.sphere, fingers, n * 0.012, -0.004, 0.035 + length, 0.0064, 0.008, length, n * 0.08, 0.24);
    b.ball(palm, n * 0.014, -0.011, 0.033 + length * 2, 0.0057, 0.007, 0.008);
  }
}

function ledge(b: GeometryBatch, x: number, z: number, height: number, length: number, timber = false) {
  const a = b.assets, lip = a.material(timber ? '#a56739' : '#c9ab85', timber ? 'wood' : 'stone');
  const base = a.material(timber ? '#714126' : '#967357', timber ? 'wood' : 'stone');
  b.box(base, x, height * 0.5 - 0.038, z, length - 0.07, height - 0.045, 0.49);
  const n = Math.ceil(length / 0.83);
  for (let i = 0; i < n; i++) {
    const cx = x + length * ((i + 0.5) / n - 0.5);
    b.box(lip, cx, height - 0.035, z, length / n - 0.005, 0.07, 0.58);
    if (height < 0.18) continue;
    const front = z - Math.sign(z) * 0.25;
    if (timber) {
      for (const side of [-1, 1]) b.box(lip, cx + side * length / n * 0.41, height / 2, front, 0.061, height, 0.048);
      b.box(lip, cx, height * 0.46, front, length / n * 0.88, 0.054, 0.038, 0, 0.43);
    } else {
      b.box(a.material('#70533d', 'stone'), cx, height - 0.092, z, length / n - 0.018, 0.034, 0.52);
      for (let j = 0; j < 9; j++) {
        b.add(a.pebble, a.material(j % 3 ? '#9e805a' : '#737047', 'stone'), cx + (j - 4) * length / n * 0.092,
          0.046 + 0.018 * sin(12 * cx + j), front, 0.063, 0.026 + 0.014 * cos(j * 4), 0.012);
      }
    }
  }
}

function alcove(b: GeometryBatch) {
  const a = b.assets, stone = a.material('#a97550', 'stone'), sand = a.material('#d2ad78', 'stone');
  const brass = a.material('#c8954e'), dark = a.material('#3d2921', 'wood');
  b.box(stone, -0.22, 0.21, 0.044, 1.68, 0.42, 0.56);
  b.box(sand, -0.22, 0.43, 0.044, 1.76, 0.09, 0.64);
  b.box(stone, -0.66, 0.59, 0.03, 0.71, 0.24, 0.52);
  b.box(sand, -0.66, seat - 0.036, 0.03, 0.77, 0.072, 0.58);
  b.add(a.arch(0.96, 1.46, true), sand, 0.08, 0.46, 0.39, 1, 1, 1, PI);
  b.add(a.arch(0.79, 1.37, false), a.material('#23504e', 'wood'), 0.08, 0.46, 0.36, 1, 1, 1, PI);
  for (let i = 0; i <= 14; i++) {
    const angle = i * PI / 14;
    b.add(a.pebble, brass, 0.08 + 0.416 * cos(angle), 1.44 + 0.416 * sin(angle), 0.217, 0.021, 0.021, 0.009);
  }
  b.box(dark, 0.01, 0.51, 0, 0.31, 0.075, 0.18);
  b.box(dark, 0.01, 0.58, 0, 0.126, 0.078, 0.117);
  b.box(brass, 0.01, 0.613, 0, 0.138, 0.014, 0.123);
  for (const s of [-1, 1]) {
    b.box(brass, 0.01 + s * 0.112, 0.552, 0, 0.054, 0.032, 0.18);
    const x = s < 0 ? -0.18 : 0.48;
    b.ball(a.material('#923e24'), x, 0.504, -0.15, 0.076, 0.034, 0.068);
    b.ball(brass, x, 0.532, -0.15, 0.061, 0.006, 0.053);
    b.add(a.sphere, a.material('#ffb329', 'plain', true), x, 0.567, -0.174, 0.016, 0.038, 0.014, 0, 0, s * 0.15);
    b.ball(a.material('#fff3af', 'plain', true), x, 0.555, -0.181, 0.012, 0.022, 0.011);
  }
  for (let i = 0; i < 45; i++) {
    const x = 0.12 + 0.43 * sin(5.3 * i), z = -0.124 + 0.12 * cos(3.9 * i);
    b.add(a.pebble, a.material(i % 4 ? '#ffac21' : '#c43d2d'), x, 0.482, z, 0.016, 0.007, 0.01, i);
  }
}

export class RaniLane {
  readonly group = new THREE.Group();
  private readonly relic = new THREE.Group();
  private readonly cap = new THREE.Group();
  private readonly fur = furMaterial();
  private readonly disc = new THREE.CircleGeometry(1, 20);
  private readonly shade = new THREE.MeshBasicMaterial({ color: '#200f09', vertexColors: true, transparent: true, depthWrite: false });
  private readonly instances: THREE.InstancedMesh[] = [];
  private readonly trunks;
  private readonly faces;
  private readonly eyes;
  private readonly limbs;
  private readonly paws;
  private readonly tails;
  private readonly shadows;
  private readonly cord;
  private readonly root = new THREE.Object3D();
  private readonly joint = new THREE.Object3D();
  private readonly matrix = new THREE.Matrix4();
  private readonly skull = new THREE.Matrix4();
  private readonly knot = new THREE.Vector3(-0.11, 0.09, -0.008);
  private readonly fingers = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly launches = crossings.map(() => Infinity);
  private previousTime = -1;
  private previousX = 0;
  private previousShot?: string;

  constructor(private readonly assets: WorldAssets) {
    this.group.name = 'Sakka Gali · macaques and the red thread';
    this.group.position.set(bank, groundAt(BLADE.x, BLADE.z), LANE_Z);
    const props = new GeometryBatch(assets);
    for (const [i, [x, , span, south, north, , , cue]] of crossings.entries()) {
      if (cue && i !== 0) continue;
      for (const s of [-1, 1]) ledge(props, cue ? -40.63 : x, s * (span + 0.055), s > 0 ? south : north,
        cue ? 2.42 : 1.02 + 0.17 * cos(i), !cue && (i + s) % 3 === 0);
    }
    props.finish(this.group);
    const shrine = new THREE.Group();
    shrine.position.set(bladeX, 0, bladeZ);
    this.group.add(shrine);
    alcove(props);
    props.finish(shrine);
    this.relic.position.y = grip;
    this.relic.rotation.z = 0.08;
    this.relic.add(createRiverSword(assets));
    shrine.add(this.relic);
    const red = assets.material('#77182c'), piping = assets.material('#aa3d42');
    this.cap.name = 'Rani / borrowed cap';
    this.cap.visible = false;
    this.group.add(this.cap);
    const crown = new THREE.SphereGeometry(1, 32, 16, 0, 2 * PI, 0, PI / 2);
    props.add(crown, red, 0, -0.143, 0, 0.158, 0.152, 0.165);
    crown.dispose();
    props.add(assets.cylinder, red, 0, -0.139, 0, 0.158, 0.017, 0.165);
    props.add(assets.ring, piping, 0, -0.134, 0, 0.157, 0.162, 0.037, 0, PI / 2);
    for (let j = 0; j < 6; j++) {
      const panel = (a: number) => new THREE.Vector3(0.158 * sin(a) * cos(j * PI / 3),
        0.153 * cos(a) - 0.143, 0.165 * sin(a) * sin(j * PI / 3));
      for (let k = 0; k < 8; k++) props.line(piping, panel(k * PI / 16), panel((k + 1) * PI / 16), 0.002);
    }
    props.ball(red, 0, -0.145, 0.159, 0.147, 0.011, 0.118);
    props.ball(piping, 0, 0.01, 0, 0.012, 0.006, 0.012);
    props.box(assets.material('#f9dca2'), 0, -0.087, 0.153, 0.04, 0.04, 0.009, 0, PI / 4);
    props.finish(this.cap);
    // Carry the talwar's existing knot on the short quillon into lane space.
    this.relic.updateMatrix();
    this.knot.applyMatrix4(this.relic.matrix).add(shrine.position);

    const count = crossings.length + 1;
    const instances = (geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number) => {
      const mesh = new THREE.InstancedMesh(geometry, material, capacity);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = material === this.fur;
      mesh.count = 0;
      this.group.add(mesh);
      this.instances.push(mesh);
      return mesh;
    };
    const part = (name: string, perMonkey: number, build: (batch: GeometryBatch) => void) => {
      const [source] = assets.sharedModel(`rani:macaque:${name}`, () => {
        const b = new GeometryBatch(assets);
        build(b);
        return b.finish(new THREE.Group());
      });
      const mesh = instances(source.geometry, this.fur, perMonkey * count);
      mesh.name = name;
      return mesh;
    };
    this.trunks = part('Back and breast', 1, body);
    this.faces = [false, true].map(young => part(young ? 'Juvenile' : 'Adult', 1, b => face(b, young)));
    this.eyes = part('Eyes', 1, eyes);
    this.limbs = part('Arms and legs', 8, b => pelt(b, [
      [-0.043, 0.002, -0.002, 0.002, '#95633e'], [-0.025, 0.04, -0.039, 0.037, '#a47549'],
      [0.008, 0.056, -0.052, 0.05, '#bb8855'], [0.07, 0.055, -0.045, 0.046, '#af7b4d'],
      [0.146, 0.036, -0.034, 0.03, '#95613b'], [0.194, 0.03, -0.03, 0.03, '#89573c'],
      [0.217, 0.003, -0.003, 0.003, '#77513a'],
    ], '#cba476', 12));
    this.paws = [-1, 1].map(s => part(s < 0 ? 'Left digits' : 'Right digits', 2, b => paw(b, s)));
    this.tails = part('Tail', tailLinks, b => pelt(b, [
      [-0.007, 0.014, -0.014, 0.014, '#93643e'], [0, 0.023, -0.023, 0.023, '#a17149'],
      [0.04, 0.022, -0.022, 0.022, '#95603f'], [0.046, 0.011, -0.011, 0.011, '#94613f'],
    ], '#cc9e69', 9));
    const colors = new Float32Array(this.disc.attributes.position.count * 4).fill(1);
    for (let i = 3; i < colors.length; i += 4) colors[i] = i === 3 ? 0.59 : 0;
    this.disc.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    this.shadows = instances(this.disc, this.shade, count * 5);
    this.cord = instances(assets.cylinder, assets.material('#ed1734', 'plain', true), 22);
    this.cord.name = 'The loose strand of red cotton';
  }

  private stamp(mesh: THREE.InstancedMesh, x: number, y: number, z: number, pitch = 0, yaw = 0,
    sx = 1, sy = sx, sz = sx, parent = this.root.matrix) {
    this.joint.position.set(x, y, z);
    this.joint.rotation.set(pitch, yaw, 0, 'YXZ');
    this.joint.scale.set(sx, sy, sz);
    this.joint.updateMatrix();
    this.matrix.multiplyMatrices(parent, this.joint.matrix);
    mesh.setMatrixAt(mesh.count++, this.matrix);
  }

  private monkey(id: number, size: number, time: number, side: number, age: number, duration: number,
    floor: number, tug?: number) {
    const phase = time * 1.65 + id * 4.1, u = clamp(age / duration, 0, 1);
    const after = age - duration, flight = sin(PI * u);
    const gather = smoothstep(age, -0.39, -0.13), relax = smoothstep(after, 0.11, 0.53);
    const push = smoothstep(age, -0.13, 0.028) * (1 - smoothstep(after, -0.04, 0.11));
    const sit = (1 - gather + relax) * (id % 3 === 0 && tug === undefined ? 0.34 : 1);
    const hip = 0.19 - 0.047 * sit + 0.115 * push - 0.043 * (gather - relax) * (1 - push) + 0.005 * sin(phase);
    const spine = 0.25 + 0.72 * sit + push * (0.19 - u * 0.75) + 0.017 * cos(phase);
    const neck = 0.346, pivot = -0.119, young = size < 0.91;
    const yaw = this.root.rotation.y;
    this.root.scale.setScalar(size);
    this.root.updateMatrix();
    this.stamp(this.trunks, 0, hip, pivot, -spine);
    const glance = (0.47 + 0.18 * sin(phase * 0.58)) * (1 - push);
    const turn = tug === undefined ? (PI / 2 - yaw) * glance + 0.13 * cos(phase)
      : 0.15 + 0.74 * smoothstep(sin(phase * 0.64), 0.22, 0.92) - 0.27 * tug;
    const nod = tug === undefined ? -0.09 + 0.12 * sin(phase * 0.69) + 0.22 * push * (2 * u - 1)
      : 0.21 + 0.18 * tug - turn * 0.31;
    const head = (young ? 1.14 : 1) + 0.036 * cos(id * 2.8);
    this.stamp(this.faces[+young], 0, hip + neck * sin(spine) + 0.078 * cos(spine),
      pivot + neck * cos(spine) - 0.078 * sin(spine), nod, turn, head, head, head * (young ? 0.92 : 1));
    this.skull.copy(this.matrix);
    const blink = 1 - 0.93 * smoothstep(sin(phase * 1.16), 0.993, 1);
    this.stamp(this.eyes, 0, 0.008, 0.112, 0, 0, 1, blink, 1, this.skull);

    const carrying = id === crossings.length && this.cap.visible;
    const ground = (floor - this.root.position.y + 0.005) / size;
    this.stamp(this.shadows, 0, ground, 0, -PI / 2, 0, 0.225 + flight * 0.08, 0.346, 1);
    for (let k = 0; k < 4; k++) {
      const fore = k < 2, s = k % 2 ? 1 : -1, pulling = k === 1 && tug !== undefined;
      const x = s * (fore ? 0.087 : 0.103);
      const y = hip + (fore ? 0.262 * sin(spine) : 0);
      const z = pivot + (fore ? 0.262 * cos(spine) : 0);
      const reach = smoothstep(age, fore ? -0.105 : 0, 0.15) * (1 - smoothstep(after, fore ? -0.21 : -0.13, 0));
      const stride = fore ? 0.33 - 0.06 * u : -0.33 + 0.24 * u;
      const grasp = carrying && fore;
      const wrist = pulling ? 0.344 + 0.046 * tug : grasp ? lerp(-0.016, y - 0.17, reach)
        : lerp(carrying ? -0.027 : 0.022, y - 0.133 + s * 0.051, reach);
      const toe = pulling ? 0.395 - 0.115 * tug
        : grasp ? lerp(0.043, z + 0.19, reach)
        : lerp((fore ? 0.216 - sit * 0.05 : -0.092 + sit * 0.087) + s * 0.017, z + stride + s * 0.029, reach);
      // The cap travels between the two palms. At rest its crown is exactly at the landing point.
      if (grasp && k === 0) this.cap.position.set(0, wrist + 0.016, toe - 0.043).applyMatrix4(this.root.matrix);
      // The paired bones meet at the perpendicular bisector. Elbows trail;
      // knees fold the other way, keeping the fingers planted in compression.
      const dy = wrist - y, dz = toe - z, distance = Math.hypot(dy, dz);
      const bend = (fore ? -1 : 1) * Math.sqrt(Math.max(0, 0.197 ** 2 - distance ** 2 / 4)) / distance;
      const my = y + dy / 2 + dz * bend, mz = z + dz / 2 - dy * bend;
      const length = Math.max(1, distance / 0.394);
      this.stamp(this.limbs, x, y, z, Math.atan2(y - my, mz - z), 0, fore ? 0.91 : 1.19, fore ? 1 : 1.34, length);
      this.stamp(this.limbs, x, my, mz, Math.atan2(my - wrist, toe - mz), 0, 0.72, 0.78, length);
      this.stamp(this.paws[k % 2], x, wrist, toe, pulling ? -0.5 : reach * (fore ? 0.52 : 1.93),
        s * 0.14, 1, 1, fore ? 1 : 1.32);
      if (pulling) this.fingers.set(0, -0.008, 0.063).applyMatrix4(this.matrix);
      else if (wrist - ground < 0.05) this.stamp(this.shadows, x, ground, toe + 0.037, -PI / 2, 0, 0.058, 0.096, 1);
    }

    let tx = 0, ty = hip - 0.076 * sin(spine) + 0.039 * cos(spine), tz = pivot - 0.085;
    const trail = smoothstep(u, 0.03, 0.31) * (1 - smoothstep(u, 0.67, 1));
    for (let j = 0; j < tailLinks; j++) {
      const v = j / tailLinks, wave = sin(phase * 1.41 - 4 * v);
      const curl = side * (2 * smoothstep(u, 0.43, 0.61) - 1) * (0.08 + v * (1.82 + wave * 0.34));
      const heading = 1.5 * PI + lerp(curl, side * PI / 2 + wave * 0.17, trail) - yaw;
      const tilt = lerp(0.28 - 0.76 * sin(PI * v) + wave * 0.17, -0.67 * sin(2 * PI * u - 4 * v), trail);
      const angle = tilt < 0 ? tilt * smoothstep(ty, 0.025, 0.076) : tilt;
      const r = 1 - 0.68 * v ** 1.4;
      this.stamp(this.tails, tx, ty, tz, -angle, heading, r, r, 1);
      tx += 0.04 * sin(heading) * cos(angle);
      ty += 0.04 * sin(angle);
      tz += 0.04 * cos(heading) * cos(angle);
    }
    for (const mesh of [this.trunks, this.limbs, this.tails, this.faces[+young]]) {
      const n = mesh === this.limbs ? 8 : mesh === this.tails ? tailLinks : 1;
      for (let j = mesh.count - n; j < mesh.count; j++) mesh.setColorAt(j, coats[id % coats.length]);
    }
  }

  private thread(tug: number, time: number) {
    const end = this.fingers, { x, y, z } = this.knot;
    let px = x, py = y, pz = z;
    for (let i = 1; i <= 22; i++) {
      const t = Math.min(i / 15, 1), loose = Math.max(i - 15, 0) / 7;
      const slack = sin(PI * t) * (1 - 0.93 * tug);
      const nx = lerp(x, end.x, t) + loose * 0.032 * sin(time * 3 - loose * 4);
      const ny = lerp(y, end.y, t) - 0.127 * slack - 0.15 * loose;
      const nz = lerp(z, end.z, t) - 0.088 * slack - 0.043 * loose;
      this.joint.position.set((px + nx) / 2, (py + ny) / 2, (pz + nz) / 2);
      this.joint.scale.set(0.009, Math.hypot(nx - px, ny - py, nz - pz) + 0.003, 0.009);
      this.joint.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, this.direction.set(nx - px, ny - py, nz - pz).normalize());
      this.joint.updateMatrix();
      this.cord.setMatrixAt(this.cord.count++, this.joint.matrix);
      px = nx; py = ny; pz = nz;
    }
  }

  draw(time: number, player: THREE.Vector3, collected: boolean, shot: string | undefined, still: boolean,
    pickup?: number, crown?: THREE.Vector3): boolean {
    const intro = shot === 'establish', close = shot === 'blade';
    const dt = this.previousShot === shot && time >= this.previousTime ? time - this.previousTime : 0;
    const speed = dt > 0 ? clamp((this.previousX - player.x) / dt, 0, 8) : 0;
    if (this.previousShot !== shot || time < this.previousTime || still) this.launches.fill(Infinity);
    this.previousTime = time;
    this.previousX = player.x;
    this.previousShot = shot;
    const clock = still ? 0 : time, near = close ? bladeX : intro ? -38.25 : player.x - bank;
    let call = false;
    this.relic.visible = !collected;
    this.cap.visible = false;
    for (const mesh of this.instances) mesh.count = 0;
    for (const [i, [x, start, span, south, north, scale, duration, cue, again]] of crossings.entries()) {
      const gap = near - x;
      if (Math.abs(gap) > 16) {
        this.launches[i] = Infinity;
        continue;
      }
      let side = start, age = -1;
      if (cue) {
        const t = intro ? clock : 5;
        const back = again !== undefined && t > again - 0.58;
        if (back) side *= -1;
        age = t - (back ? again : cue);
      } else if (!shot && !still) {
        if (gap > 1.7 && gap < 2.92 + speed * (0.24 + duration / 2)
          && Math.abs(player.z - LANE_Z) < 2.3 && this.launches[i] === Infinity) this.launches[i] = time + 0.24;
        age = time - this.launches[i];
      }
      if (!still && (intro || !cue) && age >= 0 && age < dt && dt < 0.5) call = true;
      const u = clamp(age / duration, 0, 1), from = side > 0 ? south : north, to = side > 0 ? north : south;
      const lift = 4.905 * duration ** 2 * u * (1 - u);
      this.root.position.set(x + 0.095 * sin(PI * u), lerp(from, to, u) + lift, side * span * (1 - 2 * u));
      const aim = lerp(0.48, PI / 2, smoothstep(age, -0.33, 0.11));
      this.root.rotation.y = PI / 2 + side * lerp(aim, -0.48, smoothstep(age - duration, -0.21, 0.22));
      this.monkey(i, scale, clock, side, age, duration, u < 0.13 ? from : u > 0.87 ? to : 0.032);
    }
    if (pickup !== undefined && crown && pickup < 2.35) {
      const p = this.root.position;
      const jump = pickup - 0.19, away = pickup - 1.67;
      const up = clamp(jump / 0.6, 0, 1), off = clamp(away / 0.68, 0, 1);
      const arc = (still ? 0.16 : 0.36) * 4 * (up * (1 - up) + off * (1 - off));
      const landing = crown.sub(this.group.position);
      p.set(bladeX - 0.62, seat, bladeZ + 0.055).lerp(landing, up);
      p.x += off * 0.68;
      p.z += off * (1.55 - p.z);
      p.y += arc + 0.02 * up + 0.26 * off;
      this.root.rotation.y = 1.95 - 0.85 * smoothstep(up, 0.3, 1) - 0.74 * smoothstep(away, -0.22, 0.16);
      this.cap.visible = jump >= 0;
      this.cap.rotation.set(0.11 * (1 - up - off), -0.72 + off * 1.3, 0.1 * (1 - up + off));
      // Give the landing time to settle into a sit before the next crouch.
      const leaving = pickup > 1.28;
      this.monkey(crossings.length, 0.97, clock, 1, leaving ? away : jump, leaving ? 0.68 : 0.6, 0.032);
      if (jump >= 0 && jump < dt || away >= 0 && away < dt) call = true;
    } else if (!collected && Math.abs(near - bladeX) < 16) {
      const tug = still ? 0.6 : smoothstep(sin(3.58 * clock - 1.4), -0.65, 0.92);
      this.root.position.set(bladeX - 0.62, seat, bladeZ + 0.055);
      this.root.rotation.y = 1.95;
      this.monkey(crossings.length, 0.97, clock, 1, -1, 1, seat, tug);
      this.thread(tug, clock);
    }
    for (const mesh of this.instances) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    return call;
  }

  dispose() {
    for (const mesh of this.instances) mesh.dispose();
    this.shade.dispose();
    this.disc.dispose();
    this.fur.dispose();
    this.assets.disposeBatches(this.group);
  }
}
