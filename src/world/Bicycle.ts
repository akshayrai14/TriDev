import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BIKE, pedalSpindle, steeringAxis } from './bikeMath';
import { PUSH_CRANK } from './bikeRideMath';

/**
 * An Indian roadster built from the same numbers the rider's body is solved against: black enamel with gold lining,
 * a full chain case, rod brakes, a sprung leather saddle, a carrier, a bell and a lamp. One kit of geometry and one
 * material serve the bicycle being ridden and every bicycle parked in the lanes. Each vertex carries its own colour,
 * roughness and metalness, so chrome, rubber, leather and enamel all draw in a single program.
 */

interface Coat { readonly color: THREE.Color; readonly roughness: number; readonly metalness: number }
const coat = (hex: string, roughness: number, metalness: number): Coat => ({ color: new THREE.Color(hex), roughness, metalness });
const ENAMEL = coat('#0d0d0e', 0.26, 0.04);
const LINING = coat('#c9a14a', 0.34, 0.75);
const CHROME = coat('#d6d8d8', 0.15, 0.95);
const STEEL = coat('#8f9395', 0.36, 0.85);
const RUBBER = coat('#171514', 0.9, 0);
const LEATHER = coat('#5e3620', 0.55, 0);
const REFLECTOR = coat('#b52a1b', 0.2, 0.05);
const GLASS = coat('#f1ead3', 0.08, 0.1);

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const UNIT = new THREE.Vector3(1, 1, 1);
const tempA = new THREE.Vector3();
const tempB = new THREE.Vector3();
const tempQ = new THREE.Quaternion();
const tempM = new THREE.Matrix4();
const tempE = new THREE.Euler();
const spindle = { x: 0, y: 0, z: 0 };

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const R = BIKE.wheelRadius;
const REAR = v(0, R, BIKE.rearZ);
const FRONT = v(0, R, BIKE.frontZ);
const BB = v(0, BIKE.bottomBracketY, 0);
const HEAD = v(BIKE.headAxis.x, BIKE.headAxis.y, BIKE.headAxis.z);
const AXIS = (() => {
  const axis = steeringAxis();
  return v(axis.x, axis.y, axis.z);
})();
/** Square to the steering axis, pointing forward: the face of the head tube. */
const HEAD_FACE = v(0, -AXIS.z, AXIS.y);
/** The seat tube's line, from the bottom bracket up and back to its lug. */
const SEAT_LINE = v(0, 0.465, -0.165).normalize();
/** Where the bell's lever pivots, beside the bell on the left of the bars. */
const BELL_PIVOT = v(0.19, 1.063, 0.364);
/** How far the stand swings up and back to fold under the carrier. */
const STAND_FOLD = 2.5;
const BELL_TIME = 0.32;

/** A point on the steering axis at a height. */
const onAxis = (y: number) => v(HEAD.x, y, HEAD.z + (y - HEAD.y) / AXIS.y * AXIS.z);
/** A point on the seat tube's line, `t` metres up it from the bottom bracket. */
const onSeat = (t: number) => BB.clone().addScaledVector(SEAT_LINE, t);

/** How the bicycle stands when parked; a parked one is drawn in exactly this pose, so taking it hides no jump. */
export interface BicyclePose {
  wheel: number;
  crank: number;
  steer: number;
  /** The lean, positive toward +x (the rider's left). */
  roll: number;
  /** 0 with the stand down, 1 folded up under the carrier. */
  stand: number;
  /** Each pedal's pitch so it lies flush under its sole; null leaves both level. */
  pedals: readonly [number, number] | null;
}

/** Its cranks rest where a rider leaves them on stopping, the right pedal forward and up, so none turn at the swap. */
export const PARKED_POSE: Readonly<BicyclePose> = { wheel: 0, crank: PUSH_CRANK, steer: 0.22, roll: 0, stand: 0, pedals: null };

/** Colours a part and gives it the attributes every part shares, so they merge into one draw. */
function paint(geometry: THREE.BufferGeometry, surface: Coat): THREE.BufferGeometry {
  geometry.deleteAttribute('uv');
  const count = geometry.getAttribute('position').count;
  if (!geometry.index) {
    const index = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
    for (let i = 0; i < count; i++) index[i] = i;
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
  }
  const color = new Uint8Array(count * 3);
  const finish = new Uint8Array(count * 2);
  const r = Math.round(surface.color.r * 255);
  const g = Math.round(surface.color.g * 255);
  const b = Math.round(surface.color.b * 255);
  const rough = Math.round(surface.roughness * 255);
  const metal = Math.round(surface.metalness * 255);
  for (let i = 0; i < count; i++) {
    color[i * 3] = r;
    color[i * 3 + 1] = g;
    color[i * 3 + 2] = b;
    finish[i * 2] = rough;
    finish[i * 2 + 1] = metal;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3, true));
  geometry.setAttribute('aFinish', new THREE.BufferAttribute(finish, 2, true));
  return geometry;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const geometry = mergeGeometries(parts, false);
  parts.forEach(part => part.dispose());
  if (!geometry) throw new Error('Unable to assemble the bicycle.');
  geometry.computeBoundingSphere();
  return geometry;
}

/** A round bar between two points, optionally tapering toward `to`. */
function rod(from: THREE.Vector3, to: THREE.Vector3, radius: number, surface: Coat, segments = 10, open = false, radiusTo = radius): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(radiusTo, radius, from.distanceTo(to), segments, 1, open);
  tempQ.setFromUnitVectors(Y_AXIS, tempA.subVectors(to, from).normalize());
  tempM.compose(tempB.addVectors(from, to).multiplyScalar(0.5), tempQ, UNIT);
  return paint(geometry.applyMatrix4(tempM), surface);
}

function block(x: number, y: number, z: number, sx: number, sy: number, sz: number, surface: Coat, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(sx, sy, sz);
  tempQ.setFromEuler(tempE.set(rx, ry, rz));
  tempM.compose(tempA.set(x, y, z), tempQ, UNIT);
  return paint(geometry.applyMatrix4(tempM), surface);
}

/** A torus round `normal` through `centre`. */
function hoop(centre: THREE.Vector3, radius: number, tube: number, surface: Coat, radial: number, tubular: number, normal = Z_AXIS): THREE.BufferGeometry {
  const geometry = new THREE.TorusGeometry(radius, tube, radial, tubular);
  tempQ.setFromUnitVectors(Z_AXIS, normal);
  tempM.compose(centre, tempQ, UNIT);
  return paint(geometry.applyMatrix4(tempM), surface);
}

/** A tube along a curve, optionally tapering along it. */
function tube(curve: THREE.Curve<THREE.Vector3>, segments: number, radius: number, surface: Coat, radial = 6, closed = false, radiusTo = radius): THREE.BufferGeometry {
  const geometry = new THREE.TubeGeometry(curve, segments, radius, radial, closed);
  if (radiusTo !== radius) {
    const position = geometry.getAttribute('position');
    const centre = new THREE.Vector3();
    for (let i = 0; i <= segments; i++) {
      curve.getPointAt(i / segments, centre);
      const scale = 1 + (radiusTo / radius - 1) * i / segments;
      for (let j = 0; j <= radial; j++) {
        const k = i * (radial + 1) + j;
        tempA.fromBufferAttribute(position, k).sub(centre).multiplyScalar(scale).add(centre);
        position.setXYZ(k, tempA.x, tempA.y, tempA.z);
      }
    }
  }
  return paint(geometry, surface);
}

class Helix extends THREE.Curve<THREE.Vector3> {
  private readonly base: THREE.Vector3;
  private readonly rise: number;
  private readonly radius: number;
  private readonly turns: number;

  constructor(base: THREE.Vector3, rise: number, radius: number, turns: number) {
    super();
    this.base = base;
    this.rise = rise;
    this.radius = radius;
    this.turns = turns;
  }

  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const angle = t * this.turns * Math.PI * 2;
    return target.set(this.base.x + Math.cos(angle) * this.radius, this.base.y + this.rise * t, this.base.z + Math.sin(angle) * this.radius);
  }
}

/**
 * A mudguard's sheet round a wheel's hub, from angle `from` to `to` (0 straight ahead, PI/2 straight up), with its
 * edges rolled in toward the tyre and a thin underside, so it reads as pressed steel from any side.
 */
function mudguard(hub: THREE.Vector3, radius: number, width: number, from: number, to: number, segments: number): THREE.BufferGeometry {
  const across = 4;
  const rows = segments + 1;
  const cols = across + 1;
  const positions: number[] = [];
  for (let layer = 0; layer < 2; layer++) {
    const inset = layer === 0 ? 0 : 0.0022;
    for (let i = 0; i < rows; i++) {
      const theta = from + (to - from) * i / segments;
      for (let j = 0; j < cols; j++) {
        const u = -1 + 2 * j / across;
        const reach = radius - inset - 0.011 * u * u;
        positions.push(hub.x + u * width / 2, hub.y + Math.sin(theta) * reach, hub.z + Math.cos(theta) * reach);
      }
    }
  }
  const at = (layer: number, i: number, j: number) => layer * rows * cols + i * cols + j;
  const index: number[] = [];
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < across; j++) {
      index.push(at(0, i, j), at(0, i, j + 1), at(0, i + 1, j), at(0, i, j + 1), at(0, i + 1, j + 1), at(0, i + 1, j));
      index.push(at(1, i, j), at(1, i + 1, j), at(1, i, j + 1), at(1, i, j + 1), at(1, i + 1, j), at(1, i + 1, j + 1));
    }
    const [a0, a1, b0, b1] = [at(0, i, 0), at(0, i + 1, 0), at(1, i, 0), at(1, i + 1, 0)];
    index.push(a0, a1, b0, a1, b1, b0);
    const [c0, c1, d0, d1] = [at(0, i, across), at(0, i + 1, across), at(1, i, across), at(1, i + 1, across)];
    index.push(c0, d0, c1, c1, d0, d1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return paint(geometry, ENAMEL);
}

/** The outline round two circles in the side view (z, y): the shape of a chain case over chainwheel and sprocket. */
function hull(front: THREE.Vector2, frontRadius: number, back: THREE.Vector2, backRadius: number, steps: number): THREE.Vector2[] {
  const heading = Math.atan2(back.y - front.y, back.x - front.x);
  const spread = Math.acos((frontRadius - backRadius) / front.distanceTo(back));
  const points: THREE.Vector2[] = [];
  const around = Math.PI * 2 - spread * 2;
  const frontSteps = Math.max(4, Math.ceil(steps * around / (Math.PI * 2)));
  const backSteps = Math.max(3, steps - frontSteps);
  for (let k = 0; k <= frontSteps; k++) {
    const angle = heading + spread + around * k / frontSteps;
    points.push(new THREE.Vector2(front.x + Math.cos(angle) * frontRadius, front.y + Math.sin(angle) * frontRadius));
  }
  for (let k = 0; k <= backSteps; k++) {
    const angle = heading - spread + spread * 2 * k / backSteps;
    points.push(new THREE.Vector2(back.x + Math.cos(angle) * backRadius, back.y + Math.sin(angle) * backRadius));
  }
  return points;
}

function wheelGeometry(): THREE.BufferGeometry {
  const centre = v(0, 0, 0);
  const parts = [
    // The tyre's crown is the rolling radius, so it meets the ground exactly.
    hoop(centre, R - 0.024, 0.024, RUBBER, 8, 44, X_AXIS),
    hoop(centre, 0.3, 0.0115, CHROME, 5, 40, X_AXIS),
    rod(v(-0.045, 0, 0), v(0.045, 0, 0), 0.019, CHROME, 12),
    rod(v(-0.032, 0, 0), v(-0.028, 0, 0), 0.031, CHROME, 16),
    rod(v(0.028, 0, 0), v(0.032, 0, 0), 0.031, CHROME, 16),
    rod(v(-0.084, 0, 0), v(0.084, 0, 0), 0.0055, STEEL, 8),
  ];
  // Thirty-six spokes laced three-cross: alternate flanges, alternately leading and trailing.
  for (let k = 0; k < 36; k++) {
    const side = k % 2 === 0 ? -1 : 1;
    const lead = Math.floor(k / 2) % 2 === 0 ? -1 : 1;
    const rim = k * Math.PI * 2 / 36;
    const hub = rim + lead * Math.PI / 3;
    parts.push(rod(
      v(side * 0.03, Math.sin(hub) * 0.027, Math.cos(hub) * 0.027),
      v(side * 0.004, Math.sin(rim) * 0.29, Math.cos(rim) * 0.29),
      0.0016, STEEL, 3, true,
    ));
  }
  return merge(parts);
}

function frameGeometry(): THREE.BufferGeometry {
  const topRear = onSeat((0.76 - BB.y) / SEAT_LINE.y);
  const topFront = onAxis(0.88);
  const downFront = onAxis(0.76);
  const stayTop = onSeat((0.735 - BB.y) / SEAT_LINE.y);
  const parts: THREE.BufferGeometry[] = [
    rod(BB, onSeat(0.49), 0.0145, ENAMEL, 12, true),
    rod(onSeat(0.465), onSeat(0.52), 0.0185, ENAMEL, 12),
    rod(onSeat(0.45), onSeat(0.532), 0.0115, CHROME, 10),
    rod(topRear, topFront, 0.014, ENAMEL, 12, true),
    rod(BB, downFront, 0.015, ENAMEL, 12, true),
    rod(onAxis(0.935), onAxis(0.735), 0.0175, ENAMEL, 12),
    rod(onAxis(0.935), onAxis(0.865), 0.0205, ENAMEL, 12),
    rod(onAxis(0.79), onAxis(0.735), 0.0205, ENAMEL, 12),
    rod(onAxis(0.935), onAxis(0.944), 0.021, CHROME, 12),
    rod(onAxis(0.727), onAxis(0.735), 0.021, CHROME, 12),
    rod(v(-0.034, BB.y, 0), v(0.034, BB.y, 0), 0.021, ENAMEL, 12),
    // Only the left chain stay shows; the drive side's runs inside the chain case.
    rod(v(0.03, BB.y, -0.018), v(0.057, R, BIKE.rearZ), 0.0095, ENAMEL, 8, true),
    rod(v(-0.057, R, BIKE.rearZ), v(-0.026, stayTop.y, stayTop.z), 0.0085, ENAMEL, 8, true),
    rod(v(0.057, R, BIKE.rearZ), v(0.026, stayTop.y, stayTop.z), 0.0085, ENAMEL, 8, true),
    rod(v(-0.034, stayTop.y, stayTop.z), v(0.034, stayTop.y, stayTop.z), 0.0045, CHROME, 8),
    block(-0.057, R, BIKE.rearZ, 0.006, 0.045, 0.055, ENAMEL),
    block(0.057, R, BIKE.rearZ, 0.006, 0.045, 0.055, ENAMEL),
    // A brass head badge on the face of the head tube.
    (() => {
      const at = onAxis(0.83).addScaledVector(HEAD_FACE, 0.0188);
      return block(at.x, at.y, at.z, 0.026, 0.045, 0.003, LINING, BIKE.headTubeAngle - Math.PI / 2);
    })(),
  ];
  // Gold lining rings where the tubes meet their lugs.
  const line = (from: THREE.Vector3, to: THREE.Vector3, t: number, radius: number) => {
    const at = from.clone().lerp(to, t);
    const step = tempB.subVectors(to, from).normalize().multiplyScalar(0.004);
    parts.push(rod(at, at.clone().add(step), radius + 0.0009, LINING, 12, true));
  };
  line(topRear, topFront, 0.07, 0.014);
  line(topRear, topFront, 0.9, 0.014);
  line(BB, downFront, 0.1, 0.015);
  line(BB, downFront, 0.92, 0.015);
  line(BB, onSeat(0.49), 0.14, 0.0145);
  line(BB, onSeat(0.49), 0.88, 0.0145);
  line(onAxis(0.935), onAxis(0.735), 0.39, 0.0175);
  line(onAxis(0.935), onAxis(0.735), 0.69, 0.0175);

  // Rear mudguard, its stays and its red reflector.
  parts.push(mudguard(REAR, 0.385, 0.064, 1.3, 3.45, 26));
  const guardStay = (theta: number) => v(0, R + Math.sin(theta) * 0.383, BIKE.rearZ + Math.cos(theta) * 0.383);
  for (const side of [-1, 1]) {
    const end = guardStay(2.85);
    parts.push(rod(v(side * 0.062, R, BIKE.rearZ), v(side * 0.033, end.y, end.z), 0.0035, CHROME, 6, true));
  }
  {
    const theta = 2.62;
    parts.push(block(0, R + Math.sin(theta) * 0.391, BIKE.rearZ + Math.cos(theta) * 0.391, 0.04, 0.055, 0.009, REFLECTOR, -theta));
  }

  // The carrier over the rear wheel.
  const rackY = 0.755;
  const rackFront = -0.345;
  const rackBack = -0.7;
  for (const side of [-1, 1]) {
    parts.push(rod(v(side * 0.075, rackY, rackFront), v(side * 0.075, rackY, rackBack), 0.0055, CHROME, 8));
    parts.push(rod(v(side * 0.075, rackY, -0.67), v(side * 0.064, R + 0.005, BIKE.rearZ - 0.005), 0.0045, CHROME, 6, true));
    parts.push(rod(v(side * 0.075, rackY - 0.003, rackFront - 0.005), v(side * 0.03, 0.6975, -0.188), 0.004, CHROME, 6, true));
  }
  parts.push(rod(v(-0.08, rackY, rackFront), v(0.08, rackY, rackFront), 0.0055, CHROME, 8));
  parts.push(rod(v(-0.08, rackY, rackBack), v(0.08, rackY, rackBack), 0.0055, CHROME, 8));
  for (const x of [-0.045, -0.015, 0.015, 0.045]) parts.push(rod(v(x, rackY, rackFront), v(x, rackY, rackBack), 0.0035, CHROME, 6, true));

  // The full chain case on the drive side (-x), black with a gold line round its face.
  {
    const chainwheel = new THREE.Vector2(BB.z, BB.y);
    const sprocket = new THREE.Vector2(BIKE.rearZ, R);
    const bevel = 0.004;
    const depth = 0.025;
    const inner = 0.033;
    const shape = new THREE.Shape(hull(chainwheel, 0.118, sprocket, 0.058, 40));
    const caseGeometry = new THREE.ExtrudeGeometry(shape, {
      depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 1, steps: 1,
    });
    caseGeometry.rotateY(-Math.PI / 2);
    caseGeometry.translate(-(inner + bevel), 0, 0);
    parts.push(paint(caseGeometry, ENAMEL));
    const face = -(inner + depth + bevel * 2) - 0.0008;
    const stripe = hull(chainwheel, 0.105, sprocket, 0.046, 40).map(p => v(face, p.y, p.x));
    parts.push(tube(new THREE.CatmullRomCurve3(stripe, true), 48, 0.0012, LINING, 3, true));
  }

  // The sprung leather saddle: a pear-shaped top on two coil springs and a pair of rails clipped to the post.
  {
    const half: [number, number][] = [
      [0.05, -0.37], [0.088, -0.356], [0.106, -0.332], [0.104, -0.302], [0.086, -0.268], [0.058, -0.232],
      [0.036, -0.195], [0.026, -0.155], [0.021, -0.125], [0.011, -0.107],
    ];
    const outline = new THREE.Shape();
    // Shape coordinates are (x, -z); extruded upward once turned.
    outline.moveTo(0, 0.374);
    outline.splineThru(half.map(([x, z]) => new THREE.Vector2(x, -z)).concat([new THREE.Vector2(0, 0.104)]));
    outline.splineThru(half.slice().reverse().map(([x, z]) => new THREE.Vector2(-x, -z)).concat([new THREE.Vector2(0, 0.374)]));
    const top = new THREE.ExtrudeGeometry(outline, {
      depth: 0.012, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 2, steps: 1,
    });
    top.rotateX(-Math.PI / 2);
    top.translate(0, BIKE.saddle.y - 0.02, 0);
    parts.push(paint(top, LEATHER));
    for (const side of [-1, 1]) {
      parts.push(tube(new Helix(v(side * 0.056, 0.762, -0.322), 0.03, 0.0125, 4), 24, 0.0026, CHROME, 3));
      parts.push(tube(new THREE.CatmullRomCurve3([
        v(side * 0.056, 0.762, -0.322), v(side * 0.04, 0.766, -0.26), v(side * 0.016, 0.774, -0.19),
        v(side * 0.008, 0.781, -0.15), v(0, 0.79, -0.118),
      ]), 10, 0.0038, CHROME, 4));
    }
    const clip = onSeat(0.532);
    parts.push(block(0, clip.y - 0.003, clip.z, 0.042, 0.016, 0.03, CHROME));
  }
  return merge(parts);
}

/** Everything that turns with the bars, about the head tube's axis: built in the bicycle's frame and moved to the axis. */
function frontGeometry(): THREE.BufferGeometry {
  const crown = onAxis(0.72);
  const parts: THREE.BufferGeometry[] = [
    rod(v(-0.05, crown.y, crown.z), v(0.05, crown.y, crown.z), 0.015, ENAMEL, 12),
    rod(onAxis(0.944), onAxis(0.968), 0.0195, CHROME, 12),
  ];
  // Fork blades, raked forward to the dropouts and tapering as they go.
  const top = onAxis(0.715);
  for (const side of [-1, 1]) {
    parts.push(tube(new THREE.CubicBezierCurve3(
      v(side * 0.042, top.y, top.z), v(side * 0.047, 0.53, 0.55), v(side * 0.051, 0.41, 0.655), v(side * 0.052, R, BIKE.frontZ),
    ), 14, 0.0125, ENAMEL, 8, false, 0.0075));
    parts.push(block(side * 0.052, R, BIKE.frontZ, 0.006, 0.04, 0.045, ENAMEL));
  }
  // The quill stem and the swept-back roadster bar.
  const bend = onAxis(1.03);
  const clamp = v(0, 1.05, 0.37);
  parts.push(rod(onAxis(0.95), bend, 0.012, CHROME, 10));
  parts.push(rod(bend, clamp, 0.012, CHROME, 10));
  parts.push(paint(new THREE.SphereGeometry(0.012, 10, 6).translate(bend.x, bend.y, bend.z), CHROME));
  parts.push(rod(v(-0.022, clamp.y, clamp.z), v(0.022, clamp.y, clamp.z), 0.0165, CHROME, 12));
  const barHalf: [number, number, number][] = [
    [0.293, 1.0722, 0.175], [0.245, 1.068, 0.285], [0.225, 1.052, 0.318], [0.17, 1.045, 0.355], [0.1, 1.048, 0.368],
  ];
  const bar = [
    ...barHalf.map(([x, y, z]) => v(-x, y, z)),
    v(0, 1.05, 0.37),
    ...barHalf.slice().reverse().map(([x, y, z]) => v(x, y, z)),
  ];
  parts.push(tube(new THREE.CatmullRomCurve3(bar, false, 'centripetal'), 44, 0.011, CHROME, 6));
  for (const side of [-1, 1]) {
    // Rubber grips, whose middles are where the rider's hands are solved to.
    const inner = v(side * 0.245, 1.068, 0.285);
    const outer = v(side * 0.29, 1.072, 0.18);
    const along = tempA.subVectors(outer, inner).normalize().clone();
    parts.push(rod(inner.clone().addScaledVector(along, -0.003), outer.clone().addScaledVector(along, 0.003), 0.0165, RUBBER, 12));
    parts.push(rod(outer.clone().addScaledVector(along, 0.002), outer.clone().addScaledVector(along, 0.008), 0.0195, RUBBER, 12));
    // Rod-brake levers under the grips.
    parts.push(rod(v(side * 0.212, 1.04, 0.332), v(side * 0.268, 1.04, 0.212), 0.0045, CHROME, 6));
    parts.push(block(side * 0.207, 1.047, 0.338, 0.018, 0.02, 0.022, CHROME));
  }
  parts.push(rod(v(-0.212, 1.036, 0.332), v(-0.035, 1.022, 0.372), 0.003, STEEL, 5));
  parts.push(rod(v(-0.035, 1.022, 0.372), v(-0.03, 0.745, 0.49), 0.003, STEEL, 5));

  // Front mudguard with its stays and the bracket under the crown.
  parts.push(mudguard(FRONT, 0.385, 0.064, -0.2, 2.25, 26));
  const stayEnd = v(0, R + Math.sin(0.3) * 0.383, BIKE.frontZ + Math.cos(0.3) * 0.383);
  for (const side of [-1, 1]) parts.push(rod(v(side * 0.058, R, BIKE.frontZ), v(side * 0.033, stayEnd.y, stayEnd.z), 0.0035, CHROME, 6, true));
  parts.push(rod(v(0, crown.y - 0.013, crown.z + 0.005), v(0, R + Math.sin(2.15) * 0.383, BIKE.frontZ + Math.cos(2.15) * 0.383), 0.005, ENAMEL, 6));

  // A chrome headlamp on a bracket from the crown.
  const lampY = 0.79;
  parts.push(rod(v(0, lampY, 0.495), v(0, lampY, 0.56), 0.034, CHROME, 16));
  parts.push(paint(new THREE.CircleGeometry(0.03, 16).translate(0, lampY, 0.5605), GLASS));
  parts.push(hoop(v(0, lampY, 0.5605), 0.032, 0.0035, CHROME, 5, 18));
  parts.push(rod(v(0, crown.y + 0.012, crown.z + 0.008), v(0, lampY - 0.022, 0.505), 0.005, CHROME, 6));

  // The bell, on the left of the bars within reach of the thumb.
  const bell = v(0.165, 1.0595, 0.372);
  parts.push(paint(new THREE.SphereGeometry(0.028, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1).translate(bell.x, bell.y, bell.z), CHROME));
  parts.push(rod(v(bell.x, bell.y - 0.004, bell.z), v(bell.x, bell.y, bell.z), 0.0285, CHROME, 14));
  parts.push(rod(v(bell.x, bell.y - 0.004, bell.z), v(0.165, 1.045, 0.357), 0.005, CHROME, 6));

  const geometry = merge(parts);
  geometry.translate(-HEAD.x, -HEAD.y, -HEAD.z);
  return geometry;
}

/** Both cranks, the spindle and the pedal axles, about the bottom bracket; pedal 0's crank points ahead at angle 0. */
function crankGeometry(): THREE.BufferGeometry {
  const L = BIKE.crankLength;
  const parts = [rod(v(-0.072, 0, 0), v(0.072, 0, 0), 0.009, STEEL, 10)];
  for (const [side, reach] of [[-1, L], [1, -L]] as const) {
    const x = side * 0.077;
    parts.push(
      block(x, 0, reach / 2, 0.011, 0.02, L, CHROME),
      rod(v(x - 0.0055, 0, 0), v(x + 0.0055, 0, 0), 0.013, CHROME, 12),
      rod(v(x - 0.0055, 0, reach), v(x + 0.0055, 0, reach), 0.011, CHROME, 12),
      rod(v(x, 0, reach), v(side * 0.178, 0, reach), 0.0055, STEEL, 8),
    );
  }
  return merge(parts);
}

/** A rubber-block pedal round its spindle; its tread is BIKE.pedalTread above it. */
function pedalGeometry(): THREE.BufferGeometry {
  const tread = BIKE.pedalTread;
  return merge([
    rod(v(-0.042, 0, 0), v(0.042, 0, 0), 0.0075, STEEL, 8),
    block(-0.044, 0.002, 0, 0.004, 0.03, 0.078, STEEL),
    block(0.044, 0.002, 0, 0.004, 0.03, 0.078, STEEL),
    block(0, tread - 0.011, 0.021, 0.084, 0.022, 0.026, RUBBER),
    block(0, tread - 0.011, -0.021, 0.084, 0.022, 0.026, RUBBER),
  ]);
}

/** The two-legged stand, hinged at the rear axle; down, its feet meet the ground. */
function standGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    parts.push(
      block(side * 0.079, 0, 0, 0.006, 0.032, 0.032, ENAMEL),
      rod(v(side * 0.079, -0.01, 0), v(side * 0.17, -(R - 0.011), -0.05), 0.0075, ENAMEL, 8, true),
      block(side * 0.171, -(R - 0.0045), -0.05, 0.034, 0.009, 0.046, RUBBER),
    );
  }
  return merge(parts);
}

function leverGeometry(): THREE.BufferGeometry {
  return merge([
    rod(v(0, -0.004, 0), v(0, 0.004, 0), 0.0045, CHROME, 8),
    rod(v(0, 0, 0), v(0.03, 0.002, -0.022), 0.0028, CHROME, 6, true),
    block(0.034, 0.003, -0.025, 0.014, 0.005, 0.012, CHROME, 0, 0.6),
  ]);
}

function bikeMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ name: 'Bicycle', vertexColors: true, roughness: 0.5, metalness: 0.2 });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aFinish;\nvarying vec2 vFinish;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvFinish = aFinish;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFinish;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;');
  };
  material.customProgramCacheKey = () => 'bicycle-finish';
  return material;
}

/** The whole roadster in its parked pose, merged into one geometry for instancing. */
function parkedGeometry(kit: BikeKit): THREE.BufferGeometry {
  const turn = new THREE.Matrix4().makeRotationAxis(AXIS, PARKED_POSE.steer).setPosition(HEAD);
  const parts = [
    kit.frame.clone(),
    kit.wheel.clone().translate(REAR.x, REAR.y, REAR.z),
    kit.front.clone().applyMatrix4(turn),
    kit.wheel.clone().translate(FRONT.x - HEAD.x, FRONT.y - HEAD.y, FRONT.z - HEAD.z).applyMatrix4(turn),
    kit.lever.clone().translate(BELL_PIVOT.x - HEAD.x, BELL_PIVOT.y - HEAD.y, BELL_PIVOT.z - HEAD.z).applyMatrix4(turn),
    kit.crank.clone().rotateX(PARKED_POSE.crank).translate(BB.x, BB.y, BB.z),
    kit.stand.clone().translate(REAR.x, REAR.y, REAR.z),
  ];
  for (let i = 0; i < 2; i++) {
    const at = pedalSpindle(PARKED_POSE.crank, i, spindle);
    parts.push(kit.pedal.clone().translate(at.x, at.y, at.z));
  }
  return merge(parts);
}

/** The bicycle's geometry and material, built once and shared by the ridden bicycle and the parked ones. */
export class BikeKit {
  readonly material = bikeMaterial();
  readonly frame = frameGeometry();
  readonly wheel = wheelGeometry();
  readonly front = frontGeometry();
  readonly crank = crankGeometry();
  readonly pedal = pedalGeometry();
  readonly stand = standGeometry();
  readonly lever = leverGeometry();
  readonly parked: THREE.BufferGeometry;

  constructor() {
    this.parked = parkedGeometry(this);
  }

  /** Triangles in one whole bicycle. */
  get triangles(): number {
    const index = this.parked.index;
    return index ? index.count / 3 : this.parked.getAttribute('position').count / 3;
  }

  dispose(): void {
    for (const geometry of [this.frame, this.wheel, this.front, this.crank, this.pedal, this.stand, this.lever, this.parked]) geometry.dispose();
    this.material.dispose();
  }
}

/**
 * A bell lever drawn both ways a bicycle is drawn, singly and instanced, in the bicycle's material. Built ahead and
 * kept, it builds the bicycle's shaders before the first kit is, and holds them while kits come and go.
 */
export function bicycleSample(): THREE.Group {
  const geometry = leverGeometry();
  const material = bikeMaterial();
  const single = new THREE.Mesh(geometry, material);
  const instanced = new THREE.InstancedMesh(geometry, material, 1);
  single.castShadow = instanced.castShadow = true;
  const group = new THREE.Group();
  group.name = 'Bicycle shader sample';
  group.add(single, instanced);
  return group;
}

/**
 * The bicycle being ridden. `group` sits on the ground under the bottom bracket, turned to its heading and pitched
 * with the ground; `leanGroup` leans it; the rider's skeleton root follows `riderAnchor`.
 */
export class Bicycle {
  readonly group = new THREE.Group();
  readonly leanGroup = new THREE.Group();
  readonly riderAnchor = new THREE.Object3D();
  private readonly rearWheel: THREE.Mesh;
  private readonly frontWheel: THREE.Mesh;
  private readonly steering = new THREE.Group();
  private readonly crankGroup = new THREE.Group();
  private readonly pedals: THREE.InstancedMesh;
  private readonly standGroup = new THREE.Group();
  private readonly lever: THREE.Mesh;
  private bell = 0;

  constructor(kit: BikeKit) {
    const mesh = (geometry: THREE.BufferGeometry, name: string) => {
      const item = new THREE.Mesh(geometry, kit.material);
      item.name = name;
      item.castShadow = true;
      return item;
    };
    this.group.name = 'Bicycle';
    this.group.rotation.order = 'YXZ';
    this.leanGroup.name = 'Bicycle lean';
    this.group.add(this.leanGroup);
    this.rearWheel = mesh(kit.wheel, 'Bicycle rear wheel');
    this.rearWheel.position.copy(REAR);
    this.frontWheel = mesh(kit.wheel, 'Bicycle front wheel');
    this.frontWheel.position.subVectors(FRONT, HEAD);
    this.lever = mesh(kit.lever, 'Bicycle bell lever');
    this.lever.position.subVectors(BELL_PIVOT, HEAD);
    this.steering.name = 'Bicycle steering';
    this.steering.position.copy(HEAD);
    this.steering.add(mesh(kit.front, 'Bicycle bars and fork'), this.frontWheel, this.lever);
    this.crankGroup.position.copy(BB);
    this.crankGroup.add(mesh(kit.crank, 'Bicycle cranks'));
    this.pedals = new THREE.InstancedMesh(kit.pedal, kit.material, 2);
    this.pedals.name = 'Bicycle pedals';
    this.pedals.castShadow = true;
    // Two small pedals always within the bicycle's reach; their bounds would only go stale.
    this.pedals.frustumCulled = false;
    this.standGroup.position.copy(REAR);
    this.standGroup.add(mesh(kit.stand, 'Bicycle stand'));
    this.riderAnchor.name = 'Bicycle rider';
    this.riderAnchor.position.set(0, BIKE.riderRootY, BIKE.riderRootZ);
    this.leanGroup.add(mesh(kit.frame, 'Bicycle frame'), this.rearWheel, this.steering, this.crankGroup, this.pedals, this.standGroup, this.riderAnchor);
    this.pose(PARKED_POSE);
  }

  /** Stands the bicycle with the ground under its bottom bracket at (x, y, z), heading `yaw`, nose raised by `pitch`. */
  place(x: number, y: number, z: number, yaw: number, pitch = 0): void {
    if (![x, y, z, yaw, pitch].every(Number.isFinite)) throw new Error('A bicycle needs a finite place.');
    this.group.position.set(x, y, z);
    this.group.rotation.set(-pitch, yaw, 0, 'YXZ');
  }

  pose(pose: Readonly<BicyclePose>): void {
    const { wheel, crank, steer, roll, stand, pedals } = pose;
    if (![wheel, crank, steer, roll, stand].every(Number.isFinite) || (pedals && !pedals.every(Number.isFinite))) {
      throw new Error('A bicycle pose needs finite angles.');
    }
    this.leanGroup.rotation.z = -roll;
    this.rearWheel.rotation.x = wheel;
    this.frontWheel.rotation.x = wheel;
    this.steering.quaternion.setFromAxisAngle(AXIS, steer);
    this.crankGroup.rotation.x = crank;
    this.standGroup.rotation.x = STAND_FOLD * THREE.MathUtils.clamp(stand, 0, 1);
    for (let i = 0; i < 2; i++) {
      const at = pedalSpindle(crank, i, spindle);
      tempQ.setFromAxisAngle(X_AXIS, pedals ? pedals[i] : 0);
      tempM.compose(tempA.set(at.x, at.y, at.z), tempQ, UNIT);
      this.pedals.setMatrixAt(i, tempM);
    }
    this.pedals.instanceMatrix.needsUpdate = true;
  }

  /** Flicks the bell's lever. */
  ring(): void {
    this.bell = BELL_TIME;
  }

  update(dt: number): void {
    if (!Number.isFinite(dt) || dt < 0) throw new Error('A bicycle update needs finite time.');
    if (this.bell <= 0) return;
    this.bell = Math.max(0, this.bell - dt);
    const left = this.bell / BELL_TIME;
    this.lever.rotation.y = Math.sin((1 - left) * Math.PI * 6) * left * 0.6;
  }

  /** Leaves the scene; the kit's geometry and material stay for the parked bicycles. */
  dispose(): void {
    this.group.removeFromParent();
    this.pedals.dispose();
  }
}

/** The bicycles parked along the lanes near the traveller: one instanced draw for all of them. */
export class ParkedBicycles {
  readonly mesh: THREE.InstancedMesh;
  readonly capacity: number;
  private used = 0;

  constructor(kit: BikeKit, capacity = 8) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new Error('Parked bicycles need room for at least one.');
    this.capacity = capacity;
    this.mesh = new THREE.InstancedMesh(kit.parked, kit.material, capacity);
    this.mesh.name = 'Parked bicycles';
    this.mesh.castShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  get count(): number {
    return this.used;
  }

  /** Starts a new list; `add` each bicycle standing on its stand, then `commit`. */
  clear(): void {
    this.used = 0;
  }

  add(x: number, y: number, z: number, yaw: number): boolean {
    if (![x, y, z, yaw].every(Number.isFinite)) throw new Error('A parked bicycle needs a finite place.');
    if (this.used >= this.capacity) return false;
    tempQ.setFromAxisAngle(Y_AXIS, yaw);
    tempM.compose(tempA.set(x, y, z), tempQ, UNIT);
    this.mesh.setMatrixAt(this.used++, tempM);
    return true;
  }

  commit(): void {
    this.mesh.count = this.used;
    this.mesh.visible = this.used > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.used > 0) this.mesh.computeBoundingSphere();
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.dispose();
  }
}
