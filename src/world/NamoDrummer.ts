import * as THREE from 'three';
import { GeometryBatch, type WorldAssets } from './geometry';
import { groundAt } from './ghatMath';
import { LANDING } from './navik';
import { DAMRU_TAPS } from './audio';
import { RIVER_PRELUDE, type Scene } from './screenplay';
import { hairCap, hairLock, StoryFace } from './StoryFace';

/** The same three strokes across the cut, then echoed by the cattle. */
export function drumTime({ shot, clip }: Scene, progress: number) {
  if (shot === 'panorama') {
    const t = RIVER_PRELUDE * progress;
    return t - (t < 2.25 ? 0.26 : t < 4.8 ? 3.2 : 5.48);
  }
  if (shot === 'approach' || shot === 'helm') return 4.8 * (progress - 0.52);
  if (clip === 'navik-step') return 4.8 * progress - 3.88;
  if (clip === 'navik-drum') return 4.2 * progress - 0.23;
  if (clip === 'navik-kite') return 4.08 * progress - 1.34;
  return -1;
}

export class NamoDrummer {
  readonly group = new THREE.Group();
  readonly eyes = new THREE.Vector3();
  private readonly face = new StoryFace('Drummer');
  private readonly head = new THREE.Group();
  private readonly wrist = new THREE.Group();
  private readonly beaters = new THREE.Group();
  private readonly arm = new THREE.Group();
  private readonly fabric: THREE.MeshStandardMaterial;

  constructor(private readonly assets: WorldAssets) {
    const { x, z } = LANDING;
    const root = this.group;
    root.name = 'The damru player';
    const stepZ = z - 2.91;
    root.position.set(x - 3.36, groundAt(x - 3.36, stepZ), stepZ);
    root.rotation.y = 0.74;
    const body = new GeometryBatch(assets);
    const skin = assets.material('#9b5837'), hair = assets.material('#241714'), sandal = assets.material('#503629');
    const ivory = assets.material('#ddc399'), vermilion = assets.material('#973a23');
    const knot = assets.material('#422416'), brass = assets.material('#d09b4c'), cream = assets.material('#ebcfa0');
    const orange = assets.material('#e47216'), yellow = assets.material('#eda32a');
    const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const linen = assets.materialMaps('linen');
    this.fabric = new THREE.MeshStandardMaterial({ map: linen.color, bumpMap: linen.height,
      bumpScale: 0.0015, vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
    const profile = new THREE.SplineCurve([[0.185, 0.29], [0.18, 0.36], [0.169, 0.49], [0.142, 0.658],
      [0.127, 0.72], [0.146, 0.839], [0.16, 0.961], [0.13, 1.002], [0.052, 1.027]]
      .map(([r, h]) => new THREE.Vector2(r, h)));
    const drape = new THREE.LatheGeometry(profile.getSpacedPoints(96), 112);
    const p = drape.attributes.position;
    const dyes = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
    const colour = new THREE.Color(), saffron = new THREE.Color('#cb732c'), umber = new THREE.Color('#311e15');
    // The stripes run across the folds, not on separate hoops above the cloth.
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i)), h = p.getY(i);
      const pleat = Math.sin(a * 14 + h * 3) + 0.44 * Math.sin(27 * a - h * 6);
      const fold = 1 + (1.25 - h) * 0.062 * pleat;
      const warp = 4 * Math.sin(3 * a - 8 * h) + Math.sin(9 * a + 31 * h);
      const stripe = Math.sin(113 * h + warp) + 0.43 * Math.cos(7 * a + 47 * h);
      colour.copy(saffron).lerp(umber, THREE.MathUtils.smoothstep(stripe, 0.12, 0.71));
      if (h < 0.306 || Math.abs(h - 0.329) < 0.005) colour.set('#b2361b');
      colour.multiplyScalar(0.84 + 0.22 * pleat + 0.09 * Math.sin(5 * a - 13 * h));
      dyes.setXYZ(i, colour.r, colour.g, colour.b);
      p.setXYZ(i, p.getX(i) * fold, h + Math.sin(a * 3) * 0.026 * (1 - h), p.getZ(i) * fold * 0.76);
    }
    drape.setAttribute('color', dyes);
    drape.computeVertexNormals();
    body.add(drape, this.fabric, 0, 0, 0);
    for (const side of [-1, 1]) {
      const leg = side * 0.092;
      body.add(assets.sphere, skin, leg, 0.25, 0, 0.044, 0.206, 0.05);
      body.cylinder(skin, leg, 0.133, 0, 0.03, 0.155);
      body.ball(skin, leg, 0.045, 0.024, 0.047, 0.037, 0.095);
      body.ball(sandal, leg, 0.017, 0.026, 0.053, 0.017, 0.101);
      body.ball(sandal, leg, 0.059, 0.064, 0.05, 0.024, 0.019);
      body.cylinder(brass, leg, 0.102, 0, 0.033, 0.012);
      const elbow = point(side * (side > 0 ? 0.21 : 0.272), 0.785, 0.037);
      const shoulder = point(side * 0.14, 0.961, 0);
      body.line(skin, shoulder, elbow, 0.035);
      body.ball(skin, elbow.x, elbow.y, elbow.z, 0.036);
      body.ball(ivory, shoulder.x, shoulder.y, 0, 0.058, 0.053, 0.06);
      const sleeve = (t: number) => shoulder.clone().lerp(elbow, t);
      body.line(ivory, shoulder, sleeve(0.53), 0.057);
      body.line(vermilion, sleeve(0.44), sleeve(0.48), 0.058);
      body.line(brass, sleeve(0.49), sleeve(0.52), 0.058);
      if (side === 1) {
        const hand = point(0.185, 0.6, 0.087);
        body.line(skin, elbow, hand, 0.03);
        body.line(vermilion, elbow.clone().lerp(hand, 0.88), elbow.clone().lerp(hand, 0.96), 0.032);
        body.ball(skin, 0.18, 0.578, 0.089, 0.024, 0.043, 0.031);
        for (let k = 0; k < 4; k++) body.ball(skin, 0.175, 0.541, 0.068 + 0.014 * k, 0.01, 0.031 - 0.003 * Math.abs(1 - k), 0.008);
        body.ball(skin, 0.171, 0.568, 0.118, 0.011, 0.029, 0.012);
      } else this.arm.position.copy(elbow);
    }
    body.add(assets.cylinder, vermilion, 0, 0.69, 0, 0.154, 0.05, 0.118);
    body.add(assets.cylinder, brass, 0, 0.675, 0, 0.155, 0.006, 0.119);
    const neck = new THREE.LatheGeometry([[0.084, 0.993], [0.049, 1.038], [0.042, 1.077], [0.054, 1.13]]
      .map(([r, h]) => new THREE.Vector2(r, h)), 16);
    body.add(neck, skin, 0, 0, 0);
    neck.dispose();
    const flower = (batch: GeometryBatch, x: number, y: number, z: number, phase: number) => {
      batch.ball(orange, x, y, z, 0.019);
      for (let k = 0; k < 9; k++) {
        const a = phase + k * 2.4;
        batch.add(assets.sphere, k % 4 ? orange : yellow, x + 0.015 * Math.cos(a),
          y + 0.014 * Math.sin(a), z + 0.011 * Math.sin(2 * a), 0.008, 0.014, 0.009, a, phase, -a);
      }
    };
    for (let i = 0; i < 31; i++) {
      const a = i * 2 * Math.PI / 31;
      body.ball(i % 7 ? knot : brass, 0.073 * Math.cos(a), 1.024 - 0.012 * Math.sin(a), 0.069 * Math.sin(a), 0.009);
      body.ball(knot, 0.06 * Math.cos(a), 1.039 - 0.007 * Math.cos(a + 1), 0.059 * Math.sin(a), 0.008);
    }
    for (let loop = 0; loop < 4; loop++) {
      const petals = loop === 3;
      const count = petals ? 23 : 23 + loop * 8;
      for (let j = 0; j <= count; j++) {
        const a = j / count * Math.PI;
        const u = Math.cos(a) * (0.098 + loop * 0.018);
        const y = 1.006 - (0.071 + loop * 0.057) * Math.sin(a) + 0.016 * Math.sin(2 * a + loop);
        const v = 0.022 + Math.sqrt(Math.max(0, 0.16 ** 2 - u ** 2)) * 0.72 + loop * 0.003;
        if (petals) flower(body, u, y, v, j);
        else {
          body.add(assets.sphere, j % 9 ? knot : brass, u, y, v, 0.0095, 0.011, 0.01, j, a);
          if (j === Math.floor(count / 2)) {
            body.add(assets.ring, brass, u, y - 0.023, v, 0.014);
            body.ball(vermilion, u, y - 0.023, v, 0.01);
          }
        }
      }
    }
    body.finish(root);
    drape.dispose();
    this.head.position.set(0, 1.164, 0.009);
    root.add(this.head, this.arm);
    this.head.getWorldPosition(this.eyes);
    this.face.mesh.scale.multiplyScalar(0.868);
    this.head.add(this.face.mesh);
    const hairdo = new GeometryBatch(assets);
    const cap = hairCap();
    hairdo.add(cap, hair, 0, 0, 0, 0.728, 0.704, 0.731);
    cap.dispose();
    hairdo.ball(hair, 0.016, 0.184, -0.029, 0.062, 0.091, 0.068);
    for (let j = 0; j < 28; j++) {
      const a = j * 2.4;
      const lock = hairLock(0.005 + 0.004 * Math.sin(a) ** 2,
        [0.074 * Math.cos(a), 0.106, 0.078 * Math.sin(a) - 0.019],
        [0.014 + 0.062 * Math.cos(a + 0.6), 0.183, 0.07 * Math.sin(a + 0.6) - 0.028],
        [0.02 + 0.042 * Math.cos(a + 1), 0.25 + 0.011 * Math.cos(a), 0.05 * Math.sin(a + 1) - 0.024],
        [0, 0.268, -0.023]);
      hairdo.add(lock, j % 6 ? hair : knot, 0, 0, 0);
      lock.dispose();
    }
    for (const s of [-1, 1]) {
      hairdo.ball(skin, s * 0.095, -0.018, -0.005, 0.015, 0.029, 0.02);
      hairdo.ball(brass, s * 0.098, -0.046, 0.003, 0.007);
    }
    for (let j = 0; j < 17; j++) {
      const a = 2 * Math.PI * j / 17;
      const dx = 0.012 + 0.073 * Math.sin(a), dy = 0.154 + 0.009 * Math.sin(a * 3), dz = -0.022 + 0.074 * Math.cos(a);
      flower(hairdo, dx, dy, dz, j);
    }
    hairdo.finish(this.head);
    this.arm.add(this.wrist);
    this.wrist.position.set(0, 0.203, 0);
    const forearm = new GeometryBatch(assets);
    const taper = new THREE.CylinderGeometry(0.024, 0.036, 0.19, 16);
    forearm.add(taper, skin, 0, 0.092, 0);
    forearm.cylinder(vermilion, 0, 0.151, 0, 0.028, 0.018);
    forearm.cylinder(brass, 0, 0.164, 0, 0.028, 0.005);
    forearm.finish(this.arm);
    taper.dispose();
    const drum = new GeometryBatch(assets);
    const cords = new GeometryBatch(assets);
    this.beaters.position.set(0, 0.048, 0.028);
    this.wrist.add(this.beaters);
    drum.ball(skin, 0, 0, 0, 0.035, 0.046, 0.029);
    const shell = new THREE.CylinderGeometry(0.061, 0.025, 0.083, 22);
    const head = new THREE.CylinderGeometry(1, 1, 1, 32);
    for (const sign of [-1, 1]) {
      drum.add(shell, vermilion, 0, 0.048, 0.028 + sign * 0.041, 1, 1, 1, 0, sign * Math.PI / 2);
      for (const [z, r, ink] of [[0.079, 0.066, knot], [0.085, 0.065, brass], [0.088, 0.059, cream], [0.089, 0.053, ivory]] as const)
        drum.add(head, ink, 0, 0.048, 0.028 + sign * z, r, 0.008, r, 0, Math.PI / 2);
      for (let n = 0; n < 10; n++) {
        const a = n * Math.PI / 5;
        drum.line(cream, point(0.064 * Math.sin(a), 0.048 + 0.064 * Math.cos(a), 0.028 + sign * 0.079),
          point(0.027 * Math.sin(a + 0.25), 0.048 + 0.027 * Math.cos(a + 0.25), 0.028), 0.0018);
        drum.ball(knot, 0.062 * Math.sin(a), 0.048 + 0.062 * Math.cos(a), 0.028 + sign * 0.088, 0.0026);
      }
      const rim = point(sign * 0.072, 0.009, sign * 0.091);
      const pellet = point(sign * 0.033, 0.006, sign * 0.103);
      cords.line(knot, point(0, 0, 0), rim, 0.0026);
      cords.line(knot, rim, pellet, 0.0026);
      cords.ball(knot, pellet.x, pellet.y, pellet.z, 0.011);
      cords.ball(brass, pellet.x, pellet.y, pellet.z + sign * 0.008, 0.005);
    }
    for (let i = 0; i < 4; i++) drum.ball(skin, -0.018, 0.025, 0.011 + i * 0.011, 0.017, 0.027, 0.006);
    drum.ball(skin, 0.021, 0.022, 0.037, 0.018, 0.027, 0.012);
    drum.finish(this.wrist);
    cords.finish(this.beaters);
    head.dispose();
    shell.dispose();
  }

  pose(clock: number, phrase: number, still: boolean) {
    let beat = 0;
    for (const tap of DAMRU_TAPS) beat += Math.exp(-(((phrase - tap) / 0.067) ** 2));
    const movement = still ? 0 : Math.min(1, beat);
    const lift = THREE.MathUtils.smoothstep(phrase, -0.7, -0.03) * (1 - THREE.MathUtils.smoothstep(phrase, 0.84, 2.3));
    this.arm.rotation.set(1.31 - lift * 0.98, 0.1, 0.36 + movement * 0.135);
    this.wrist.rotation.set(0.42 - 0.65 * lift, -0.36 + movement * 1.37, -0.35);
    // The cords trail the twist, wrapping over opposite rims at each stroke.
    this.beaters.rotation.y = (1 - movement) * (1.14 + (still ? 0 : 0.12 * Math.sin(clock * 5)));
    this.head.rotation.set(0.033 + movement * 0.074, -0.103 + lift * 0.153, 0.025 - lift * 0.052);
    this.face.draw(clock + 0.49, 0, lift * 0.36, false);
  }

  dispose() {
    this.face.dispose();
    this.fabric.dispose();
    this.assets.disposeBatches(this.group);
  }
}
