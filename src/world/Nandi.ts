import * as THREE from 'three';
import { GeometryBatch, surfaceNoise } from './geometry';
import type { WorldAssets } from './geometry';
import { BRIDGE, bridgeBend, SHOULDERS, SPAN } from './navik';
import type { CarMotion } from './roadMath';

const herd = [[0, 0, 1.08], [1.7, 2.45, 1], [2.3, -2.5, 1.02], [4.6, 1, 0.93],
  [5.8, -1.29, 1.06], [7.2, 3.18, 0.98], [8, -3.25, 0.91]];

const { cos, sin, PI } = Math;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const coats = ['#fffefa', '#ada196', '#dadfe1', '#ab8063', '#f6e7d2', '#756f6c', '#ded4c2'];
type Section = [x: number, top: number, bottom: number, breadth: number, color: string];

function coatMaterial() {
  const coat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.87 });
  coat.onBeforeCompile = shader => {
    // Body-local markings stay on the moving hide. Vary their origin with
    // each animal's coat colour, not its place in the instanced batch.
    const varying = 'varying vec3 vHide;\n';
    shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vHide.xy = position.xy + vec2(0.77, -0.46) * position.z;
      vHide.z = smoothstep(0.023, 0.12, color.g);
      #ifdef USE_INSTANCING_COLOR
        vHide.xy += 7.2 * instanceColor.rb;
      #endif`);
    shader.fragmentShader = varying + surfaceNoise + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        float dapple = weatherNoise(vHide.xy * 3.7) * 0.67 + weatherNoise(vHide.xy * 14.0) * 0.33;
        float hair = weatherNoise(vHide.xy * vec2(62.0, 185.0)) - 0.5;
        hair *= 1.0 - smoothstep(0.003, 0.013, length(fwidth(vHide.xy)));
        diffuseColor.rgb *= 1.0 + vHide.z * (0.39 * hair - 0.39 + 0.48 * smoothstep(0.21, 0.65, dapple));`)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(0.38, roughnessFactor, vHide.z);`);
  };
  return coat;
}

// A single skin follows the ribs, tuck and haunches. Bake the changes of coat
// and the shadow under the brisket into the same batch as the tack.
function hide(batch: GeometryBatch, rows: Section[], sides = 16, turn = 0, z = 0) {
  const pos: number[] = [], tint: number[] = [], faces: number[] = [];
  for (const [x, top, bottom, breadth, coat] of rows) {
    const start = pos.length / 3;
    const color = new THREE.Color(coat);
    for (let i = 0; i < sides; i++) {
      const angle = 2 * PI * i / sides, h = cos(angle);
      const y = lerp(bottom, top, 0.5 + h * 0.5);
      const flank = sin(angle) * breadth * (1 - 0.17 * h ** 2);
      const value = (0.99 - 0.48 * smoothstep(-h, 0.3, 1)) * (1 + 0.042 * cos(35 * x + 12 * flank));
      pos.push(x, y, flank);
      tint.push(color.r * value, color.g * value, color.b * value);
      if (!start) continue;
      const a = start + i, b = start + (i + 1) % sides;
      faces.push(a - sides, b - sides, a, a, b - sides, b);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  batch.add(shape, batch.assets.baker.resolve(batch.assets.material('#ffffff'))!, 0, 0, z, 1, 1, 1, 0, 0, turn);
  shape.dispose();
}

function sweep(batch: GeometryBatch, path: [number, number, number, number, string][], steps = 16) {
  const curve = new THREE.CatmullRomCurve3(path.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const tube = new THREE.TubeGeometry(curve, steps, 1, 9);
  const p = tube.attributes.position, tones = new Float32Array(p.count * 3);
  const point = new THREE.Vector3(), normal = new THREE.Vector3();
  for (let j = 0; j <= steps; j++) {
    const u = j / steps, k = curve.getUtoTmapping(u, 0) * (path.length - 1);
    const i = Math.min(path.length - 2, Math.floor(k));
    const r = lerp(path[i][3], path[i + 1][3], k - i);
    const color = new THREE.Color(path[i][4]).lerp(new THREE.Color(path[i + 1][4]), k - i);
    curve.getPointAt(u, point);
    for (let n = j * 10; n < j * 10 + 10; n++) {
      normal.fromBufferAttribute(tube.attributes.normal, n).multiplyScalar(r).add(point);
      p.setXYZ(n, normal.x, normal.y, normal.z);
      color.toArray(tones, n * 3);
    }
  }
  tube.setAttribute('color', new THREE.BufferAttribute(tones, 3));
  batch.add(tube, batch.assets.baker.resolve(batch.assets.material('#ffffff'))!, 0, 0, 0);
  tube.dispose();
}

function bull(batch: GeometryBatch) {
  const a = batch.assets;
  hide(batch, [
    [-1.33, 1.54, 1.5, 0.001, '#756f66'], [-1.25, 1.63, 1.28, 0.17, '#898075'],
    [-1.13, 1.68, 1.04, 0.222, '#83786e'], [-0.98, 1.696, 0.893, 0.272, '#7c766f'],
    [-0.91, 1.714, 0.842, 0.303, '#898278'], [-0.88, 1.724, 0.82, 0.301, '#6c655e'],
    [-0.84, 1.751, 0.774, 0.34, '#7c766e'], [-0.8, 1.791, 0.761, 0.346, '#655f59'],
    [-0.75, 1.855, 0.717, 0.391, '#726b64'], [-0.68, 1.905, 0.702, 0.409, '#83796e'],
    [-0.6, 1.929, 0.698, 0.416, '#938a7f'], [-0.52, 1.909, 0.69, 0.387, '#948e86'],
    [-0.4, 1.825, 0.68, 0.376, '#b5b0a7'], [-0.3, 1.704, 0.674, 0.396, '#d2cdc3'],
    [-0.2, 1.651, 0.676, 0.426, '#dbd7cf'], [0.01, 1.606, 0.699, 0.436, '#e2ddd4'],
    [0.23, 1.598, 0.736, 0.409, '#ddd8cf'], [0.44, 1.619, 0.828, 0.35, '#cec6bc'],
    [0.56, 1.668, 0.842, 0.364, '#c3bbb0'], [0.706, 1.703, 0.81, 0.395, '#afa99f'],
    [0.832, 1.679, 0.811, 0.401, '#a4a099'], [0.97, 1.59, 0.879, 0.316, '#908981'],
    [1.044, 1.48, 1.028, 0.22, '#857e73'], [1.09, 1.332, 1.307, 0.001, '#6d665d'],
  ], 24);
  hide(batch, [
    [-1.38, 1.3, 1.28, 0.001, '#927d67'], [-1.27, 1.4, 1.073, 0.044, '#b7aa9b'],
    [-1.17, 1.39, 0.888, 0.059, '#b2a596'], [-1.095, 1.34, 0.816, 0.079, '#91846e'],
    [-1.03, 1.29, 0.774, 0.059, '#cabbab'], [-0.98, 1.24, 0.732, 0.084, '#b09e88'],
    [-0.94, 1.16, 0.694, 0.09, '#887768'], [-0.874, 1.07, 0.642, 0.073, '#b9aa93'],
    [-0.789, 0.986, 0.621, 0.082, '#c4b49e'], [-0.643, 0.865, 0.693, 0.025, '#b6a591'],
  ], 10);
  for (const s of [-1, 1]) {
    sweep(batch, [[-0.947, 1.719, 0, 0.025, '#6c3020'], [-0.992, 1.582, 0.218 * s, 0.024, '#a34021'],
      [-1.056, 1.349, 0.277 * s, 0.022, '#672d24'], [-1.159, 1.084, 0.209 * s, 0.022, '#b74729'],
      [-1.242, 0.912, 0.098 * s, 0.02, '#752e21'], [-1.252, 0.892, 0, 0.022, '#633d25']]);
    for (const y of [1.04, 1.19, 1.32])
      batch.ball(a.material('#ad803f'), -1.167 + (y - 1.04) * 0.39, y, s * (0.19 + (y - 1.04) * 0.29), 0.028);
  }
  const bell = new THREE.LatheGeometry([[0.008, 0], [0.056, 0.003], [0.059, 0.012], [0.031, 0.082], [0.018, 0.098], [0, 0.1]]
    .map(([r, y]) => new THREE.Vector2(r, y)), 12);
  batch.add(bell, a.material('#c29850'), -1.25, 0.789, 0);
  batch.ball(a.material('#765532'), -1.25, 0.784, 0, 0.018);
  bell.dispose();
}

function face(batch: GeometryBatch) {
  const a = batch.assets, black = a.material('#1d1816');
  hide(batch, [
    [-0.713, -0.259, -0.264, 0.001, '#372f2c'], [-0.691, -0.204, -0.335, 0.102, '#494340'],
    [-0.667, -0.188, -0.339, 0.128, '#47413e'], [-0.643, -0.177, -0.358, 0.137, '#504943'],
    [-0.599, -0.159, -0.373, 0.135, '#514a42'], [-0.574, -0.146, -0.38, 0.122, '#ac9984'],
    [-0.528, -0.09, -0.374, 0.119, '#dfd5c5'],
    [-0.471, -0.006, -0.339, 0.13, '#d6cdbf'], [-0.408, 0.086, -0.297, 0.155, '#ccc7bd'],
    [-0.359, 0.178, -0.267, 0.189, '#b4ada2'], [-0.304, 0.229, -0.25, 0.215, '#b7b3aa'],
    [-0.222, 0.251, -0.223, 0.234, '#bdb8ae'], [-0.153, 0.236, -0.196, 0.22, '#9b958a'],
    [-0.062, 0.194, -0.171, 0.194, '#81796c'], [0.046, 0.148, -0.105, 0.134, '#776f64'],
    [0.085, 0.027, 0.02, 0.001, '#746859'],
  ], 20);
  for (const s of [-1, 1]) {
    batch.add(a.sphere, black, -0.68, -0.256, s * 0.081, 0.019, 0.024, 0.039, s * 0.48, s * 0.38);
    sweep(batch, [[-0.69, -0.263, s * 0.042, 0.002, '#352e29'], [-0.693, -0.232, s * 0.071, 0.008, '#776960'],
      [-0.668, -0.233, s * 0.111, 0.009, '#63554a'], [-0.647, -0.268, s * 0.125, 0.003, '#483d37']], 9);
    batch.add(a.sphere, a.material('#91867a'), -0.336, 0.043, s * 0.178, 0.082, 0.048, 0.035, -s * 0.45, 0, 0.17);
    batch.add(a.sphere, black, -0.356, 0.043, s * 0.201, 0.036, 0.02, 0.016, -s * 0.57, 0, 0.08);
    batch.ball(a.material('#eee1bf'), -0.373, 0.05, s * 0.207, 0.0036);
    sweep(batch, [[-0.408, 0.04, s * 0.15, 0.005, '#645345'], [-0.359, 0.072, s * 0.201, 0.018, '#726456'],
      [-0.274, 0.079, s * 0.218, 0.019, '#b2a698'], [-0.2, 0.051, s * 0.227, 0.002, '#ada499']], 10);
    sweep(batch, [[-0.4, 0.025, s * 0.159, 0.003, '#78685d'], [-0.354, 0.021, s * 0.201, 0.009, '#67574e'],
      [-0.318, 0.036, s * 0.219, 0.006, '#79695e'], [-0.257, 0.053, s * 0.223, 0.001, '#c0b6a8']], 9);
    sweep(batch, [[-0.69, -0.326, 0, 0.005, '#1c1613'], [-0.659, -0.331, s * 0.086, 0.006, '#231b18'],
      [-0.606, -0.33, s * 0.122, 0.005, '#382c25'], [-0.522, -0.293, s * 0.096, 0.001, '#574032']], 9);
  }
  sweep(batch, [[-0.372, 0.15, 0, 0.008, '#9f3e20'], [-0.391, 0.111, 0, 0.012, '#bd4f25'],
    [-0.408, 0.081, 0, 0.011, '#b04d21'], [-0.44, 0.042, 0, 0.001, '#8a321e']], 9);
}

function horns(batch: GeometryBatch) {
  for (const s of [-1, 1]) {
    sweep(batch, [[0, 0, s * 0.13, 0.088, '#706861'], [0.018, 0.058, s * 0.215, 0.083, '#71695e'],
      [0.03, 0.08, s * 0.253, 0.076, '#968875'], [0.037, 0.092, s * 0.278, 0.078, '#726556'],
      [0.048, 0.125, s * 0.356, 0.066, '#b6a88f'], [0.066, 0.194, s * 0.459, 0.055, '#c1b59c'],
      [0.057, 0.291, s * 0.51, 0.045, '#8c8073'], [0.016, 0.408, s * 0.51, 0.032, '#4d453e'],
      [-0.053, 0.519, s * 0.473, 0.019, '#393432'], [-0.127, 0.61, s * 0.398, 0.002, '#231e1d']], 28);
  }
}

function dustMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  g.addColorStop(0, '#fff');
  g.addColorStop(0.6, '#ffffff44');
  g.addColorStop(1, '#ffffff00');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/** The herd, joints and dust all run off the car clock, including slow motion. */
export class Nandi {
  readonly group = new THREE.Group();
  private readonly parts: THREE.InstancedMesh[] = [];
  private readonly map = dustMap();
  private readonly quad = new THREE.PlaneGeometry();
  private readonly dust = new THREE.InstancedMesh(this.quad, new THREE.MeshBasicMaterial({
    color: '#e7b273', transparent: true, opacity: 0.4, depthWrite: false, map: this.map,
  }), 105);
  private readonly shadow = new THREE.InstancedMesh(this.quad, new THREE.MeshBasicMaterial({
    color: '#241910', transparent: true, opacity: 0.82, depthWrite: false, map: this.map,
  }), herd.length * 5);
  private readonly body;
  private readonly heads;
  private readonly horns;
  private readonly ears;
  private readonly tails;
  private readonly thighs;
  private readonly shins;
  private readonly hooves;
  private readonly base = new THREE.Object3D();
  private readonly joint = new THREE.Object3D();
  private readonly calf = new THREE.Object3D();
  private readonly matrix = new THREE.Matrix4();
  private readonly skull = new THREE.Matrix4();

  constructor(a: WorldAssets) {
    // Keep the coat shader with the shared geometry across the film cut and retries.
    let coat: THREE.MeshStandardMaterial | undefined;
    const part = (id: string, count: number, build: (b: GeometryBatch) => void) => {
      const meshes = a.sharedModel('nandi:' + id, () => {
        const batch = new GeometryBatch(a);
        build(batch);
        const parts = batch.finish(new THREE.Group());
        if (!coat) {
          coat = coatMaterial();
          a.materials.add(coat);
        }
        for (const mesh of parts) mesh.material = coat;
        return parts;
      });
      return meshes.map(source => {
        const inst = new THREE.InstancedMesh(source.geometry, source.material, count);
        inst.castShadow = inst.receiveShadow = true;
        for (let i = 0; i < count; i++) inst.setColorAt(i, new THREE.Color(coats[Math.floor(i * herd.length / count)]));
        this.parts.push(inst);
        return inst;
      });
    };
    this.body = part('coat', herd.length, bull);
    this.heads = part('head', herd.length, face);
    this.horns = part('horns', herd.length, horns);
    this.ears = part('ear', herd.length * 2, batch => {
      hide(batch, [[0, 0.031, -0.036, 0.021, '#75675e'], [0.085, 0.065, -0.081, 0.041, '#948779'],
        [0.174, 0.048, -0.108, 0.038, '#928374'], [0.268, -0.002, -0.113, 0.022, '#66554c'],
        [0.322, -0.077, -0.078, 0.001, '#3f3532']], 10);
      for (const s of [-1, 1]) hide(batch, [[0.036, 0, -0.004, 0.001, '#513d37'],
        [0.116, 0.026, -0.041, 0.013, '#62453d'], [0.186, 0.018, -0.071, 0.009, '#975e50'],
        [0.252, -0.048, -0.052, 0.001, '#594039']], 8, 0, s * 0.035);
    });
    this.tails = part('tail', herd.length, batch => {
      sweep(batch, [[0, 0, 0, 0.048, '#90877c'], [0.157, -0.163, 0, 0.031, '#807469'],
        [0.192, -0.51, 0.022, 0.018, '#73675a'], [0.229, -0.805, 0.044, 0.019, '#595046'],
        [0.243, -0.972, 0.047, 0.052, '#382f29'], [0.277, -1.106, 0.029, 0.035, '#28221f'],
        [0.316, -1.191, 0.012, 0.001, '#201c19']]);
    });
    this.thighs = [true, false].map(front => part(front ? 'forearm' : 'haunch', herd.length * 2, batch => {
      const coat = front ? '#867e75' : '#ada599';
      const width = front ? 0.174 : 0.188;
      hide(batch, [[-0.361, 0, 0, 0.001, coat], [-0.27, 0.14, -0.14, width * 0.66, coat],
        [-0.132, 0.204, -0.198, width * 0.84, coat], [-0.041, 0.231, -0.222, width, coat],
        [0.048, 0.224, -0.234, width * 1.04, coat], [0.11, 0.21, -0.234, width, coat],
        [0.242, 0.151, -0.193, width * 0.82, '#c4b9ab'], [0.349, 0.102, -0.117, 0.099, '#cfc7bb'],
        [0.484, 0.066, -0.077, 0.066, '#cfc7bb'], [0.553, 0.082, -0.07, 0.074, '#afa59a'],
        [0.603, 0.06, -0.057, 0.05, '#aea498'], [0.62, 0, 0, 0.002, '#998d84']], 14, -PI / 2);
    }));
    this.shins = part('shin', herd.length * 4, batch => {
      hide(batch, [[-0.056, 0, 0, 0.002, '#968d82'], [0, 0.074, -0.07, 0.071, '#ada498'],
        [0.104, 0.052, -0.047, 0.046, '#ded6c7'], [0.265, 0.044, -0.044, 0.04, '#e1d8ca'],
        [0.366, 0.052, -0.051, 0.052, '#ccc0ae'], [0.422, 0.063, -0.056, 0.052, '#a2998c'],
        [0.481, 0.026, -0.069, 0.047, '#908477'], [0.524, 0.014, -0.066, 0.052, '#675c51']], 12, -PI / 2);
    });
    this.hooves = part('hoof', herd.length * 4, batch => {
      for (const s of [-1, 1]) hide(batch, [[-0.021, 0.017, -0.052, 0.018, '#7f7061'],
        [0.016, 0.047, -0.081, 0.039, '#615548'], [0.045, 0.058, -0.116, 0.043, '#433930'],
        [0.088, 0.059, -0.146, 0.042, '#38312d'], [0.104, 0.054, -0.15, 0.038, '#26231f'],
        [0.107, 0.01, -0.08, 0.001, '#231e1c']], 14, -PI / 2, s * 0.041);
    });
    this.parts.push(this.dust, this.shadow);
    for (const mesh of this.parts) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
    }
  }

  draw(car: CarMotion, camera: THREE.Camera, clock: number) {
    const { base, joint, calf, matrix, skull } = this;
    const time = car.crossingTime + 8;
    const stop = car.jump === 'caught' || car.jump === 'wreck' ? smoothstep(car.jumpTime, 0, 0.36) : 0;
    const running = (1 - stop) * smoothstep(car.herdX, SPAN.east + 6, SPAN.east + 16);
    this.group.visible = car.x > SPAN.east - 40;
    if (!this.group.visible) return;
    this.dust.visible = running > 0;
    // The approach crane passes through the plume behind all seven animals.
    this.dust.material.opacity = 0.4 - 0.32 * smoothstep(camera.position.x - car.herdX, -3, 6);
    for (let i = 0; i < herd.length; i++) {
      const [trail, lane, scale] = herd[i];
      const phase = time * (19.8 - scale) + i * 2.1;
      const breathe = clock * (1.71 + i * 0.052) + i * 4.2;
      const x = car.herdX + trail;
      let z = BRIDGE.z + bridgeBend(x) + lane + 0.17 * running * sin(phase * 0.16);
      for (const p of SHOULDERS) {
        const avoid = 1 - THREE.MathUtils.smoothstep(Math.abs(x - (p.east + p.west) / 2), 17, 40);
        z -= p.side * avoid * (2.38 + lane * p.side * 0.53);
      }
      const hip = 1.122 + 0.007 * cos(breathe) - running * (0.032 + 0.038 * cos(2 * phase - 0.65));
      const pitch = 0.076 * cos(phase - 0.31) * running;
      const y = BRIDGE.surface + hip * scale;
      base.position.set(x, y, z);
      base.rotation.set(0, Math.atan((bridgeBend(x - 1) - bridgeBend(x + 1)) / 2), pitch);
      base.scale.setScalar(scale);
      base.updateMatrix();
      joint.position.set(0, -1.122, 0);
      joint.rotation.set(0, 0, 0);
      joint.updateMatrix();
      matrix.multiplyMatrices(base.matrix, joint.matrix);
      for (const mesh of this.body) mesh.setMatrixAt(i, matrix);
      joint.position.set(-1.119, 0.326, 0);
      joint.rotation.set(0.039 * sin(breathe), 0.069 * sin(breathe * 0.66),
        0.08 - 0.076 * sin(breathe - 0.37) + running * (0.109 + 0.094 * sin(phase - 0.33)));
      joint.scale.set(1 + 0.068 * sin(i * 3.7), 0.95 + 0.085 * cos(i * 2.23), 0.97 + 0.125 * sin(i * 1.51));
      joint.updateMatrix();
      skull.multiplyMatrices(base.matrix, joint.matrix);
      for (const mesh of this.heads) mesh.setMatrixAt(i, skull);
      // Change horn height, sweep and spread around the poll, not the muzzle.
      joint.position.set(-0.177, 0.127, 0);
      joint.rotation.set(0.043 * sin(i * 2.8), 0, -0.17 + 0.32 * sin(i * 4.2));
      joint.scale.set(1, 0.64 + 0.22 * cos(i * 2.19), 0.79 + 0.13 * cos(i * 3.91));
      joint.updateMatrix();
      matrix.multiplyMatrices(skull, joint.matrix);
      for (const mesh of this.horns) mesh.setMatrixAt(i, matrix);
      joint.scale.setScalar(1);
      for (let n = 0; n < 2; n++) {
        const s = n ? 1 : -1;
        joint.position.set(-0.149, 0.041, 0.185 * s);
        joint.rotation.set(0, -s * (1.36 + 0.095 * sin(breathe + n)),
          -0.24 + 0.086 * sin(breathe * 0.68 + n) + 0.31 * Math.max(0, sin(breathe + 1.6 * n)) ** 18
          + 0.17 * running * sin(phase - 0.66));
        joint.updateMatrix();
        matrix.multiplyMatrices(skull, joint.matrix);
        for (const mesh of this.ears) mesh.setMatrixAt(i * 2 + n, matrix);
      }
      joint.position.set(0.917, 0.501, 0);
      joint.rotation.set(0.29 * sin(breathe + 1.7) + 0.14 * sin(phase) * running, 0, 0.57 * running);
      joint.updateMatrix();
      matrix.multiplyMatrices(base.matrix, joint.matrix);
      for (const mesh of this.tails) mesh.setMatrixAt(i, matrix);
      for (let k = 0; k < 4; k++) {
        const front = k < 2;
        const u = ((phase + (front ? 0 : 2.77) + k % 2 * 0.98) / (2 * PI)) % 1;
        const swing = clamp((u - 0.24) / 0.76, 0, 1);
        const lift = sin(PI * swing) * running;
        const dx = (front ? -0.67 : 0.716) + 0.048 * running * cos(u * 2 * PI);
        // The hoof travels back under the shoulder in stance, then folds
        // and reaches forward. Solve the carpus and hock in opposite senses.
        const reach = (front ? -0.076 : 0.032) + 0.043 * sin(k + i * 2.46) +
          1.04 * running * (Math.min(u / 0.24, 1) - 0.5 - smoothstep(swing, 0, 1));
        const down = hip + dx * sin(pitch) - 0.107 - lift * (front ? 0.294 : 0.23);
        const length = Math.hypot(reach, down);
        const upper = 0.562, lower = 0.493;
        const bend = (front ? 1 : -1) * Math.acos(clamp((length ** 2 - upper ** 2 - lower ** 2) / (2 * upper * lower), -1, 1));
        const shoulder = Math.atan2(reach, down) - Math.atan2(lower * sin(bend), upper + lower * cos(bend));
        joint.position.set(dx, 0, k % 2 ? 0.223 : -0.223);
        joint.rotation.set(0, 0, shoulder - pitch);
        joint.updateMatrix();
        matrix.multiplyMatrices(base.matrix, joint.matrix);
        for (const mesh of this.thighs[front ? 0 : 1]) mesh.setMatrixAt(i * 2 + k % 2, matrix);
        calf.position.set(0, -upper, 0);
        calf.rotation.set(0, 0, bend);
        const stretch = Math.max(1, (length - upper) / lower);
        calf.scale.set(1, stretch, 1);
        calf.updateMatrix();
        matrix.multiply(calf.matrix);
        for (const mesh of this.shins) mesh.setMatrixAt(i * 4 + k, matrix);
        calf.position.set(0, -lower, 0);
        calf.rotation.z = lift * 0.86 - shoulder - bend;
        calf.scale.set(1, 1 / stretch, 1);
        calf.updateMatrix();
        matrix.multiply(calf.matrix);
        for (const mesh of this.hooves) mesh.setMatrixAt(i * 4 + k, matrix);
        const contact = scale * (1 - smoothstep(lift, 0, 0.66));
        calf.position.setFromMatrixPosition(matrix);
        calf.position.y = BRIDGE.surface + 0.022;
        calf.rotation.set(-PI / 2, 0, 0);
        calf.scale.set(0.54 * contact, 0.39 * contact, 1);
        calf.updateMatrix();
        this.shadow.setMatrixAt(herd.length + i * 4 + k, calf.matrix);
      }
      calf.position.set(x, BRIDGE.surface + 0.036, z);
      calf.rotation.set(-Math.PI / 2, 0, 0);
      calf.scale.set(4.14 * scale, 1.84 * scale, 1);
      calf.updateMatrix();
      this.shadow.setMatrixAt(i, calf.matrix);
      if (!running) continue;
      calf.quaternion.copy(camera.quaternion);
      for (let k = 0; k < 15; k++) {
        const j = i * 15 + k;
        const u = (j * 0.618 + time * 1.4) % 1;
        calf.position.set(x + 0.4 + u * 11, BRIDGE.surface + 0.24 + u * (1.3 + j % 4 * 0.6), z + Math.cos(j * 3.3) * (0.5 + u));
        calf.scale.setScalar((1.6 + (j % 6) * 0.65) * Math.sin(Math.PI * u));
        calf.updateMatrix();
        this.dust.setMatrixAt(j, calf.matrix);
      }
    }
    for (const mesh of this.parts) mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.group.removeFromParent();
    for (const mesh of this.parts) mesh.dispose();
    this.dust.material.dispose();
    this.shadow.material.dispose();
    this.map.dispose();
    this.quad.dispose();
  }
}
