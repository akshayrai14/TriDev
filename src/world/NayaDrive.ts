import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { BoatAudioState, EffectKind } from './audio';
import { FOOT_OFFSET } from './landMath';
import { groundAt, shoreX } from './ghatMath';
import { CAST, SHOP } from './relics';
import { roadCenter } from './roadMath';
import type { Splashes } from './Splashes';
import { REAR_MIRROR, type StreetCar } from './StreetCar';
import type { Traveler } from './Traveler';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const stopZ = CAST.z - 2.05;
const stopX = shoreX(stopZ) + 0.1;
const floor = groundAt(stopX, stopZ);
const angle = 1.96;
const pullAt = 0.07, cabinAt = 0.55, pedalsAt = 0.775, leverAt = 0.888, biteAt = 0.075;
const tireAt = 0.14, overheadAt = 0.33, stopAt = 0.56, doorAt = 0.585;
const departSeconds = 5.51, driftSeconds = 3.55;
const markAt = 0.097, markSteps = 96;
export const GHAT_KITE = {
  minX: stopX - 2.12, maxX: stopX + 2.12, minY: floor, maxY: floor + 1.51,
  minZ: stopZ - 1.6, maxZ: stopZ + 1.6,
};
export const STEP_OUT = { x: stopX + 0.52, z: CAST.z, y: floor + FOOT_OFFSET };

// Integrate a cosine speed ramp: 0.56x through the tyre shot, back to pace
// above the car. Both endpoints stay on the voice track, even on a seek.
function turnAt(u: number) {
  const approach = 11.6;
  const t = Math.min(1, u / stopAt);
  const cycle = 2 * Math.PI;
  const lead = 0.46, depth = 0.44;
  const phase = t * cycle + lead;
  const roll = t + depth * (Math.sin(phase) - Math.sin(lead)) / cycle;
  const distance = approach * (1 - (1 - roll) ** 2);
  const slide = smoothstep(roll, 0.14, 1);
  const slip = Math.sin(Math.PI * Math.max(0, (roll - 0.12) / 0.88));
  return {
    x: stopX - 1.08 * (1 - slide), z: stopZ - approach + distance,
    heading: angle * slide + 0.19 * Math.sin(Math.PI * slide),
    speed: 2 * approach * (1 - roll) * (1 + depth * Math.cos(phase)) / (stopAt * driftSeconds),
    slide, slip, distance,
  };
}

const biteDistance = turnAt(biteAt).distance;
const releaseDistance = turnAt(0.39).distance;
const topSpeed = 2 * 93 / ((1 - pullAt) * departSeconds);
const approachBrake = topSpeed - turnAt(0).speed;
const gas = (u: number) => 0.72 * smoothstep(u, pullAt, 0.15) * (1 - smoothstep(u, pedalsAt, 0.803));
function scrubAfter(metres: number) {
  return metres > 0 ? metres ** 2 / (metres + 0.55) : 0;
}

// Reveal the two contact paths by cursor, not by appending points per frame.
function skidMarks(kite: StreetCar) {
  const rear = [-1, 1].map(side => ({ hub: kite.rearWheel(side).position, last: new THREE.Vector3() }));
  const vertices: number[] = [], colors: number[] = [], triangles: number[] = [];
  const across = new THREE.Vector3();
  for (let i = 0; i <= markSteps; i++) {
    const { x, z, heading, slip } = turnAt(lerp(markAt, stopAt, i / markSteps));
    const c = Math.cos(heading), s = Math.sin(heading);
    for (const { hub, last } of rear) {
      const px = x + c * hub.x + s * hub.z;
      const pz = z - s * hub.x + c * hub.z;
      across.set(pz - last.z, 0, last.x - px).setLength(i ? 0.114 : 0);
      last.set(px, 0, pz);
      for (const edge of [-1, 0, 1]) {
        const v = vertices.length / 3;
        vertices.push(px + edge * across.x, floor + 0.005, pz + edge * across.z);
        colors.push(1, 1, 1, slip * (edge ? 0.32 : 1));
        const prev = v - rear.length * 3;
        if (i && edge > -1) triangles.push(prev - 1, prev, v - 1, v - 1, prev, v);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(triangles);
  const marks = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color: '#120f0d', vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  marks.visible = false;
  return marks;
}

/** The passing roadway and the ghat are two shots of the same car.
 * Position, wheel travel and the door are sampled from the voice cursor. */
export class NayaDrive {
  private readonly focus = new THREE.Vector3();
  private readonly marks: ReturnType<typeof skidMarks>;
  private readonly mirror = new Reflector(new THREE.PlaneGeometry(0.22, 0.058), {
    color: 0xafbbbf, textureWidth: 768, textureHeight: 432, multisample: 0,
  });
  private shot: 'depart' | 'drift' = 'depart';
  private u = 0;

  constructor(private readonly kite: StreetCar, private readonly adi: Traveler,
    private readonly spray: Splashes, private readonly sound: (kind: EffectKind, level: number) => void) {
    adi.setPack(false);
    this.marks = skidMarks(kite);
    spray.root.add(this.marks);
    this.mirror.visible = false;
    this.mirror.position.set(0, REAR_MIRROR.y, REAR_MIRROR.z);
    this.mirror.rotation.set(REAR_MIRROR.tilt, Math.PI, 0);
    kite.handbrake.parent?.add(this.mirror);
  }

  static park(kite: StreetCar) {
    kite.recover();
    kite.door.rotation.y = 0;
    kite.handbrake.rotation.x = 0;
    kite.z = stopZ;
    kite.pose(0);
    kite.group.position.set(stopX, floor, stopZ);
    kite.group.rotation.y = angle;
  }

  sample(shot: 'depart' | 'drift', progress: number, dt: number) {
    const { kite, adi } = this;
    const previous = this.shot === shot ? this.u : 0;
    const u = this.u = progress;
    this.shot = shot;
    const advancing = dt > 0 && u > previous && u - previous < 0.12;
    const crossed = (point: number) => advancing && previous < point && u >= point;
    const yard = shot === 'drift';
    const exit = yard ? smoothstep(u, 0.67, 0.94) : 0;
    const reach = yard ? 1 - smoothstep(u, 0.46, 0.55) : smoothstep(u, 0.904, 0.987);
    const pullBrake = yard ? smoothstep(u, 0.024, 0.116) - smoothstep(u, 0.36, 0.46) : 0;
    const pedal = yard ? smoothstep(u, 0.56, 0.67) - 1 : gas(u) - smoothstep(u, 0.803, leverAt);
    kite.handbrake.rotation.x = -0.96 * pullBrake;
    this.marks.visible = yard && u > markAt && u < 0.98;
    if (!yard) {
      const pull = Math.max(0, (u - pullAt) / (1 - pullAt));
      // Integrate the foot brake so speed matches the first frame at the ghat.
      const t = Math.max(0, (u - 0.84) / 0.16);
      const distance = 93 * pull ** 2 - approachBrake * 0.16 * departSeconds * t ** 3 * (1 - 0.5 * t);
      kite.z = SHOP.z + distance;
      kite.offset = 1.85 - 2.3 * smoothstep(pull, 0, 0.56);
      kite.speed = topSpeed * pull - approachBrake * smoothstep(t, 0, 1);
      kite.steer = -0.54 * Math.sin(Math.PI * smoothstep(pull, 0, 0.55));
      kite.pitch = -0.029 * Math.sin(Math.PI * pull);
      kite.yaw = 0.18 * kite.steer;
      kite.roll = 0.031 * kite.steer;
      kite.slip = 0;
      const braking = pedal < -0.38;
      kite.pose(0, braking, distance);
      if (crossed(0.012)) this.sound('starter', 0.92);
      if (crossed(0.9)) this.sound('homeBell', 0.49);
    } else {
      const { x, z, speed, heading, slide, slip, distance } = turnAt(u);
      kite.z = z;
      kite.speed = speed;
      kite.slip = slip;
      kite.steer = Math.sin(2 * Math.PI * slide) * 0.87;
      kite.pitch = 0.042 * kite.slip - 0.014 * Math.sin(Math.PI * smoothstep(u, 0.53, 0.67));
      kite.roll = 0.052 * kite.slip;
      // The front tyres keep rolling as the cable bites and releases on the rear axle.
      const scrub = scrubAfter(distance - biteDistance) - scrubAfter(distance - releaseDistance);
      kite.pose(0, pedal < -0.38 || u > biteAt && u < 0.74, distance, distance - 0.94 * scrub);
      kite.group.position.set(x, floor, z);
      kite.group.rotation.y = heading;
      const drawn = clamp((u - markAt) / (stopAt - markAt), 0, 1);
      this.marks.geometry.setDrawRange(0, 24 * Math.round(markSteps * drawn));
      this.marks.material.opacity = 0.92 * (1 - smoothstep(u, 0.73, 0.98));
      if (kite.handbrake.parent && crossed(0.05)) this.sound('handbrake', 1);
      if (crossed(0.078)) this.sound('homeBell', 0.72);
      if (crossed(0.16) || crossed(0.26) || crossed(0.36)) this.sound('gravel', 0.89 - u);
      if (crossed(0.59)) this.sound('door', 0.46);
      if (crossed(0.96)) this.sound('door', 0.84);
      if (advancing && u > markAt && u < 0.53 && Math.floor(u * 48) !== Math.floor(previous * 48)) {
        for (const side of [-1, 1]) {
          const wheel = kite.rearWheel(side);
          wheel.getWorldPosition(this.focus);
          const scatter = heading - side * 0.58;
          this.spray.emit('skid', this.focus.x, this.focus.y - wheel.position.y + 0.015, this.focus.z,
            0.76 * slip, -Math.sin(scatter), -Math.cos(scatter));
        }
      }
    }
    kite.door.rotation.y = yard ? 1.23 * (smoothstep(u, 0.57, 0.71) - smoothstep(u, 0.86, 0.97)) : 0;
    kite.seatDriver(adi, reach, pedal);
    if (exit > 0) {
      adi.setRig(null);
      adi.setSeated(1 - smoothstep(exit, 0.24, 0.98));
      adi.group.position.lerp(this.focus.set(STEP_OUT.x, STEP_OUT.y, STEP_OUT.z), exit);
      const pivot = Math.sin(exit * Math.PI);
      adi.group.rotation.set(0.17 * pivot, lerp(angle, Math.PI / 2, exit) - 1.36 * pivot, 0, 'YXZ');
    }
    adi.group.visible = true;
    adi.update(dt, 0, false, u * (yard ? driftSeconds : departSeconds));
    adi.gripHandbrake(reach, kite.handbrake.rotation.x);
  }

  audio(): BoatAudioState {
    const { speed, steer, slip } = this.kite;
    const departing = this.shot === 'depart';
    const running = departing ? this.u >= pullAt : this.u <= 0.64;
    return { kind: running ? 'car' : null, speed, steer,
      throttle: departing ? gas(this.u) : 0, stroke: slip, impact: 0 };
  }

  compose(lens: THREE.PerspectiveCamera, still: boolean, reflections = true) {
    const { kite, focus, u } = this;
    const wide = Math.max(1, 0.85 / lens.aspect);
    const { x, y, z } = kite.group.position;
    const road = this.shot === 'depart';
    const cabin = kite.handbrake.parent;
    this.mirror.visible = false;
    lens.fov = lens.aspect < 0.9 ? 60 : 47;
    if (!still && cabin && road && u >= cabinAt && u < pedalsAt) {
      this.mirror.visible = reflections;
      const push = smoothstep(u, cabinAt, pedalsAt);
      cabin.localToWorld(lens.position.set(0.085 - 0.042 * push, 1.232, -0.823 + 0.136 * push));
      cabin.localToWorld(focus.set(-0.121, 1.035 - 0.028 * push, 0.346));
      lens.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(0.51, 0.406 / lens.aspect)));
    } else if (!still && cabin && road && u >= pedalsAt && u < leverAt) {
      const pan = smoothstep(u, pedalsAt, leverAt);
      cabin.localToWorld(lens.position.set(-0.151 - 0.021 * pan, 0.67 - 0.015 * pan, 0.466 + 0.038 * pan));
      cabin.localToWorld(focus.set(-0.286 - 0.046 * pan, 0.436, 0.419));
      lens.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(0.57, 0.456 / lens.aspect)));
    } else if (!still && cabin && (road ? u >= leverAt : u < tireAt)) {
      // Keep the lens in the sprung cabin across the change of location.
      const brake = kite.handbrake;
      const time = road ? (u - 1) * departSeconds : u * driftSeconds;
      const push = smoothstep(time, (leverAt - 1) * departSeconds, tireAt * driftSeconds);
      cabin.localToWorld(lens.position.set(0.59 - 0.11 * push, 0.33 - 0.08 * push, 0.37 - 0.08 * push).add(brake.position));
      cabin.localToWorld(focus.set(-0.042 + 0.03 * push, 0.12 - 0.03 * Math.sin(push * Math.PI)
        - 0.024 * brake.rotation.x, 0.217 - 0.08 * push).add(brake.position));
      lens.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(0.48, 0.426 / lens.aspect)));
    } else if (road) {
      // Cut on acceleration, from ahead of the bumper to a travelling rear quarter.
      const pass = !still && u < 0.36;
      const side = pass ? -2.25 : 2.4;
      const back = (pass ? 7.6 - 3 * u : -8.6) * wide;
      lens.position.set(shoreX(z + back) + roadCenter(1) + side,
        y + (pass ? 1.04 + 1.5 * u : still ? 2.3 : 0.68 + 3 * smoothstep(u, 0.45, 1)), z + back);
      focus.set(x, y + 0.91, z + (pass ? -1.05 : 1.1));
    } else if (!still && u < overheadAt) {
      // Track the hub, not its spinning rim, and leave room behind for the scuff.
      const wheel = kite.rearWheel(1);
      const axle = wheel.parent!;
      const pan = smoothstep(u, tireAt - 0.03, overheadAt + 0.03);
      lens.fov = 60 - 9 * smoothstep(lens.aspect, 0.875, 1.14);
      axle.localToWorld(lens.position.set((1.14 - 0.07 * pan) * wide, -0.16 + 0.054 * pan,
        (0.35 - 1.07 * pan) * wide).add(wheel.position));
      axle.localToWorld(focus.set(0.09, -0.1, -0.1 - 0.055 * pan).add(wheel.position));
    } else if (!still && u < doorAt) {
      // Hold a world bearing so the whole yaw and the two trailing arcs read from above.
      const lift = smoothstep(u, overheadAt, doorAt);
      focus.set(lerp(x, stopX, 0.4), y + 0.56, lerp(z, stopZ - 1.87, 0.5));
      lens.position.set(0.65, 6.96 + lift, -1.71).multiplyScalar(wide).add(focus);
    } else {
      const swing = still ? 0.5 : smoothstep(u, 0.05, 0.89);
      const dolly = still ? 0 : smoothstep(u, 0.63, 1);
      lens.position.set(x + (5.05 - 4.4 * swing) * wide, y + 1.28 + 1.22 * (1 - swing),
        z + (7 - 2.95 * dolly) * wide);
      focus.set(x, y + 0.76 + 0.41 * dolly, z + 1.36 * dolly);
    }
    lens.updateProjectionMatrix();
    lens.lookAt(focus);
  }

  finish() {
    this.mirror.removeFromParent();
    this.mirror.geometry.dispose();
    this.mirror.dispose();
    this.marks.removeFromParent();
    this.marks.geometry.dispose();
    this.marks.material.dispose();
    NayaDrive.park(this.kite);
    this.adi.gripHandbrake(0, 0);
    this.adi.setRig(null);
    this.adi.setSeated(0);
    this.adi.setPack(true);
  }
}
