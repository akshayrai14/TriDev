import * as THREE from 'three';
import { tentacleBand, tentacleRibs as spokes, type AssiTentacles } from './AssiTentacles';
import { FOOT_OFFSET } from './landMath';
import { CARPET_DECK, type MagicCarpet } from './MagicCarpet';
import { MOUTH } from './navik';
import { WATER_IMPACT } from './shadowFight';
import type { Traveler } from './Traveler';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const origin = new THREE.Vector3(MOUTH.x, 0, MOUTH.z);
const forward = new THREE.Vector3(0, 0, 1);
const home = 15, water = home + 4.2, altitude = 1.02, pivot = 0.81;
const hook = 0.135, lift = 0.225, release = 0.47, catchAt = 0.805;
const stem = 64, coil = 48;

function tentacle(material: THREE.MeshStandardMaterial) {
  const geometry = new THREE.BufferGeometry();
  const colors = [], faces = [];
  for (let i = 0; i <= stem + coil; i++) {
    const band = tentacleBand(i);
    for (let j = 0; j < spokes.length; j++) {
      const { color } = spokes[j];
      const a = i * spokes.length + j, b = i * spokes.length + (j + 1) % spokes.length;
      colors.push(color.r * band, color.g * band, color.b * band);
      if (i) faces.push(a - spokes.length, b - spokes.length, a, a, b - spokes.length, b);
    }
  }
  for (const key of ['position', 'normal']) {
    geometry.setAttribute(key, new THREE.BufferAttribute(new Float32Array(colors.length), 3).setUsage(THREE.DynamicDrawUsage));
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(faces);
  geometry.setDrawRange(0, 0);
  return new THREE.Mesh(geometry, material);
}

/** A single continuous tentacle. The first part bends between the beast and the
 * rider; the last turn and a half are wound in the rider's moving frame. */
export class AssiThrow {
  readonly group = new THREE.Group();
  readonly landing = new THREE.Vector3(MOUTH.x + water, 0, MOUTH.z);
  private readonly coilMesh: THREE.Mesh;
  private readonly cups: THREE.InstancedMesh;
  private readonly spline = new THREE.CatmullRomCurve3(Array.from({ length: 8 }, () => new THREE.Vector3()));
  private readonly spine = Array.from({ length: stem + coil + 1 }, () => new THREE.Vector3());
  private readonly center = new THREE.Vector3();
  private readonly waist = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly along = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly tangent = new THREE.Vector3();
  private readonly edge = new THREE.Vector3();
  private readonly belly = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly cup = new THREE.Object3D();
  private readonly tilt = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly shot = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private failed = false;
  private actor?: Traveler;

  constructor(fan: AssiTentacles) {
    this.group.name = 'Assi / rage grab';
    this.coilMesh = tentacle(fan.wet);
    this.coilMesh.name = 'Assi / gripping tentacle';
    this.cups = new THREE.InstancedMesh(fan.cups.geometry, fan.cups.material, stem + coil);
    this.cups.count = 0;
    this.cups.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cups.frustumCulled = false;
    this.coilMesh.frustumCulled = false;
    this.group.add(this.coilMesh, this.cups);
  }

  private grip(player: THREE.Group, p: number, lane: number, hoist: number, load: number) {
    const wrap = smoothstep(p, hook, lift) * (1 - smoothstep(p, 0.424, release));
    const reach = smoothstep(p, 0.006, hook) * (1 - smoothstep(p, release + 0.012, 0.69));
    const tip = stem * reach + coil * wrap;
    const end = Math.ceil(tip);
    const { coilMesh, cups, spine, waist, up, along, side } = this;
    coilMesh.visible = cups.visible = end > 1;
    if (!coilMesh.visible) {
      coilMesh.geometry.setDrawRange(0, 0);
      cups.count = 0;
      return;
    }

    // Read the posed waist, including the dropped hips and the struggle, before
    // tracing the hook. After release let the tip whip past, not follow Adi.
    const torso = player.getObjectByName('Torso')!;
    torso.updateWorldMatrix(true, false);
    const loose = smoothstep(p, release, 0.54);
    waist.setFromMatrixPosition(torso.matrixWorld).sub(origin).lerp(this.target.set(13.8, 5.6, lane - 1.7), loose);
    up.setFromMatrixColumn(torso.matrixWorld, 1).normalize().lerp(THREE.Object3D.DEFAULT_UP, loose).normalize();
    along.set(1, 0, lane / home).projectOnPlane(up).normalize();
    side.crossVectors(along, up);
    for (let i = 0; i <= coil; i++) {
      const t = i / coil, angle = t * Math.PI * 3;
      const radius = 0.285 - 0.055 * t + 0.24 * (1 - wrap);
      spine[stem + i].copy(waist).addScaledVector(up, -0.065 + 0.441 * t)
        .addScaledVector(along, radius * Math.sin(angle)).addScaledVector(side, -radius * Math.cos(angle));
    }
    const knots = this.spline.points;
    knots[0].set(-0.38, 0.73, -0.75);
    knots[1].set(0.17 * waist.x, 0.49 + hoist, waist.z * 0.17 - 1.54);
    knots[2].set(0.34 * waist.x, 2.05 + 3.15 * hoist, waist.z * 0.34 - 2.72);
    knots[3].set(0.54 * waist.x, 3.78 + 3.34 * hoist - 0.89 * load + loose, waist.z * 0.54 - 2.12);
    knots[4].set(0.7 * waist.x, 2.42 + 1.92 * hoist + loose, waist.z * 0.7 - 1.43);
    knots[7].copy(spine[stem]);
    knots[6].copy(knots[7]).addScaledVector(along, -0.81).addScaledVector(up, -0.11);
    knots[5].copy(knots[7]).addScaledVector(along, -2.35).addScaledVector(up, -0.44 - 0.56 * load).addScaledVector(side, -0.41);
    for (let i = 0; i < stem; i++) this.spline.getPoint(i / stem, spine[i]);
    spine[end].lerp(spine[end - 1], end - tip);

    const position = coilMesh.geometry.getAttribute('position'), normal = coilMesh.geometry.getAttribute('normal');
    const { tangent, edge, belly, normal: n, cup } = this;
    let index = 0;
    for (let i = 0; i <= end; i++) {
      const at = spine[i], t = Math.min(1, i / stem);
      tangent.subVectors(spine[Math.min(end, i + 1)], spine[Math.max(0, i - 1)]);
      const spacing = tangent.length();
      tangent.normalize();
      const turn = smoothstep(t, 0.68, 1);
      edge.copy(THREE.Object3D.DEFAULT_UP).lerp(up, turn).cross(tangent).normalize();
      belly.crossVectors(tangent, edge);
      // Roll the double row of suckers to the outside of the coil.
      const roll = (1 - turn) * (Math.PI + 0.28 + 0.32 * Math.sin(7 * t));
      const cos = Math.cos(roll), sin = Math.sin(roll);
      const r = (0.142 + 1.04 * (1 - t) ** 0.93 - 0.073 * Math.max(0, i - stem) / coil)
        * smoothstep(tip - i, 0, 5 + 5 * (1 - reach));
      for (let j = 0; j < spokes.length; j++) {
        const { cos: c, sin: s, ridge } = spokes[j];
        n.copy(edge).multiplyScalar(c * cos - s * sin).addScaledVector(belly, s * cos + c * sin);
        const v = i * spokes.length + j, size = r * ridge;
        position.setXYZ(v, at.x + size * n.x, at.y + size * n.y, at.z + size * n.z);
        normal.setXYZ(v, n.x, n.y, n.z);
      }
      const interval = i < 32 || i >= stem ? 3 : 2;
      if (!i || i === end || i % interval) continue;
      const size = Math.min(r * 0.336, spacing * interval * 0.22);
      for (let row = -1; row <= 1; row += 2) {
        const a = roll + row * 0.39;
        n.copy(edge).multiplyScalar(Math.cos(a)).addScaledVector(belly, Math.sin(a));
        cup.position.copy(at).addScaledVector(n, r * 0.976);
        cup.quaternion.setFromUnitVectors(forward, n);
        cup.scale.setScalar(size);
        cup.updateMatrix();
        cups.setMatrixAt(index++, cup.matrix);
      }
    }
    coilMesh.geometry.setDrawRange(0, end * spokes.length * 6);
    cups.count = index;
    position.needsUpdate = normal.needsUpdate = cups.instanceMatrix.needsUpdate = true;
  }

  pose(adi: Traveler, carpet: MagicCarpet, p: number, lane: number, time: number, dead: boolean, still: boolean): void {
    this.actor = adi;
    this.failed = dead && p >= WATER_IMPACT;
    this.landing.z = MOUTH.z + lane;
    const { center, failed } = this;
    const force = still ? 0.64 : 1;
    const hoist = smoothstep(p, lift, 0.354), load = smoothstep(p, 0.31, 0.411);
    const flick = clamp((p - 0.411) / (release - 0.411), 0, 1);
    const sling = flick * flick * (1.75 - 0.75 * flick);
    const u = clamp((p - release) / (WATER_IMPACT - release), 0, 1);
    // Slow through the apex, then regain speed into the water. Rotate about
    // the hips so the feet don't become a fixed pivot while he is airborne.
    const air = still ? u : u + 0.85 * u * (1 - u) * (0.6 - 1.5 * u);
    const tumble = still ? 0.35 : 1;
    const hitY = pivot * Math.cos(0.9 * tumble);
    const surface = smoothstep(p, WATER_IMPACT + 0.03, catchAt);
    const rescue = failed ? 0 : smoothstep(p, catchAt, 0.939);
    const back = failed ? 0 : smoothstep(p, 0.836, 1);
    const arc = still ? 0 : Math.sin(Math.PI * back);
    center.set(lerp(home + force * (-2.15 * hoist - 2.04 * load + 1.57 * sling), water, air),
      lerp(altitude + pivot + force * (3.83 * hoist - 0.88 * load + 0.65 * sling), hitY, air) + 13.4 * force * air * (1 - air),
      lane - (still ? 0 : hoist * (1 - smoothstep(p, 0.401, release)) + 0.32 * Math.sin(Math.PI * air)));
    if (p >= WATER_IMPACT) {
      const dip = smoothstep(p, WATER_IMPACT, WATER_IMPACT + 0.033);
      const bob = lerp(lerp(hitY, -0.41, dip), failed ? 0.23 : 0.13, surface);
      center.set(lerp(water, home, back), lerp(bob, altitude + pivot, rescue) + 0.44 * arc, lane + 0.41 * arc);
    }
    const swing = smoothstep(p, lift, 0.31) * (1 - smoothstep(p, 0.4, release));
    const turn = smoothstep(p, lift, 0.306) * (1 - smoothstep(p, 0.59, WATER_IMPACT));
    const bank = 0.17 * arc;
    const pitch = tumble * (0.27 * swing - 1.19 * smoothstep(p, 0.424, 0.575) + 0.29 * smoothstep(p, 0.6, WATER_IMPACT))
      * (1 - smoothstep(p, WATER_IMPACT, catchAt)) - 0.13 * arc;
    const player = adi.group;
    player.visible = true;
    player.quaternion.setFromEuler(this.tilt.set(pitch, -Math.PI / 2 + 0.74 * tumble * turn,
      tumble * (0.31 * Math.sin(Math.PI * air) - 0.17 * swing) - bank));
    player.position.set(0, -pivot, 0).applyQuaternion(player.quaternion).add(center).add(origin);

    if (p < catchAt || failed) {
      if (p < lift) adi.setAction('ropeA', 'surf', (lift - p) / (lift - 0.12), 1);
      else if (p < 0.414) adi.setAction('ropeA', 'ropeB', (p - lift) / (0.414 - lift), 1);
      else if (p < WATER_IMPACT) adi.setAction('ropeB', 'swan', (p - 0.414) / 0.13, 1);
      else if (p < catchAt) adi.setAction('swan', 'crouch', (p - WATER_IMPACT) / (catchAt - WATER_IMPACT), 1);
      else adi.setAction('crouch', 'slump', (p - catchAt) / 0.15, 1);
      adi.update(0, 0, false, time);
    } else adi.rideCarpet(0, time, bank, 'crouch', 1 - smoothstep(p, 0.851, 0.982));
    const alarm = smoothstep(p, hook, lift) * (1 - smoothstep(p, WATER_IMPACT, 0.77));
    const eyes = smoothstep(p, 0.697, WATER_IMPACT) * (failed ? 1 : 1 - smoothstep(p, 0.765, 0.827));
    adi.speak(0, 0.42 * alarm, alarm > 0.02 || failed, true, eyes);
    this.grip(player, p, lane, force * hoist, load);

    const rug = carpet.group, deck = CARPET_DECK + FOOT_OFFSET;
    const drift = smoothstep(p, lift, 0.455);
    const catchUp = failed ? 0 : smoothstep(p, WATER_IMPACT, catchAt);
    const dive = still ? 0 : Math.sin(Math.PI * catchUp);
    const list = still ? 0 : 0.32 * Math.sin(Math.PI * drift) - 0.42 * dive;
    if (p <= lift || (!failed && p >= catchAt)) {
      rug.quaternion.copy(player.quaternion);
      rug.position.set(0, -deck, 0).applyQuaternion(player.quaternion).add(player.position);
    } else {
      rug.position.set(lerp(home + 1.73 * drift, water, catchUp),
        lerp(altitude - 0.51 * drift, 0.13 - pivot, catchUp) + 0.27 * dive - deck,
        lane - force * 1.46 * drift * (1 - catchUp)).add(origin);
      rug.quaternion.setFromEuler(this.tilt.set(0.29 * dive, -Math.PI / 2 + list, list));
    }
    carpet.lightThreads(failed ? 0 : catchUp * (1 - smoothstep(p, 0.88, 0.97)) * force);
    carpet.update(time, 1, 3 + 10 * (dive + arc), bank + list);
  }

  frame(camera: THREE.PerspectiveCamera, aim: THREE.Vector3, p: number, lane: number, still: boolean): void {
    const blend = smoothstep(p, 0.028, 0.202) * (this.failed ? 1 : 1 - smoothstep(p, 0.824, 1));
    if (!blend) return;
    const { shot, target, center } = this;
    const aspect = camera.aspect;
    if (still) {
      const fit = Math.max(1, 0.75 / aspect);
      shot.set(16 + 7 * fit, 4.1, lane + 5.45 * fit);
      target.set(16, 2.38, lane);
    } else {
      const wide = smoothstep(aspect, 0.41, 1.61);
      const reveal = smoothstep(p, lift, 0.386);
      const track = smoothstep(p, 0.39, 0.55);
      const splash = smoothstep(p, 0.62, 0.786);
      const kick = smoothstep(p, WATER_IMPACT - 0.012, WATER_IMPACT + 0.005)
        * (1 - smoothstep(p, WATER_IMPACT + 0.005, 0.766));
      // Start tight on the wrap, open over the shoulder to reveal the
      // keeper, then track broadside so the backward flight reads in profile.
      const radial = Math.atan2(center.z, center.x);
      const angle = lerp(radial + lerp(1.27, 0.35 + 0.41 * wide, reveal), 1.39, track) - 0.23 * splash;
      const distance = (3.18 + 2.17 * reveal + 0.87 * track - 2.64 * splash - 0.22 * kick) * Math.max(1, 0.64 / aspect);
      const lead = (15.7 - center.x) * (0.17 + 0.39 * wide) * track * (1 - splash);
      const inset = (0.34 + 1.75 * reveal) * (1 - track);
      shot.set(center.x + distance * Math.cos(angle) + lead,
        lerp(center.y - 0.44 - 0.68 * reveal, 4.63 - 3.46 * smoothstep(p, 0.55, 0.744), track) - 0.24 * kick,
        center.z + distance * Math.sin(angle));
      target.set(center.x - Math.cos(radial) * inset + lead - 0.49 * splash,
        lerp(center.y + 0.13 + 0.24 * reveal, Math.max(0.5, center.y * 0.8 + 0.08), track),
        center.z - Math.sin(radial) * inset);
    }
    // Move the old look-at point along its ray to Adi's depth before the
    // crossfade, otherwise the distant target pulls him off a narrow screen.
    aim.lerp(camera.position, (MOUTH.x + center.x - aim.x) / (camera.position.x - aim.x));
    camera.position.lerp(shot.add(origin), blend);
    aim.lerp(target.add(origin), blend);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.actor?.speak(0, 0, false, true);
    this.actor = undefined;
    this.coilMesh.geometry.dispose();
    this.cups.dispose();
  }
}
