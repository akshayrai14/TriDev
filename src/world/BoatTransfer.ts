import * as THREE from 'three';
import { DECK_WALK_Y, PASSENGER_SEAT } from './boatMath';
import type { BoatAccess, HireBoatKind } from './boatMath';
import { landHeight, resolveLandWalk } from './landMath';
import type { Solid } from './ghatMath';

interface TransferNode { point: THREE.Vector3; aboard: boolean }
export interface TransferPose {
  position: THREE.Vector3;
  heading: number;
  seated: number;
  walking: boolean;
  stage: 'walking' | 'sitting' | 'standing';
  finished: boolean;
}
const WALK_SPEED = 1.65;
const SEAT_SECONDS = 0.72;

export function shoreWalkPath(from: THREE.Vector3, to: THREE.Vector3, solids: readonly Solid[]): THREE.Vector3[] | null {
  const candidates = [
    [from, to],
    [from, new THREE.Vector3(to.x, landHeight(to.x, from.z) + 0.016, from.z), to],
    [from, new THREE.Vector3(from.x, landHeight(from.x, to.z) + 0.016, to.z), to],
  ];
  return candidates.find(points => points.slice(1).every((point, i) => {
    const previous = points[i];
    const resolved = resolveLandWalk(previous.x, previous.z, point.x - previous.x, point.z - previous.z, solids);
    return Math.hypot(resolved.x - point.x, resolved.z - point.z) < 0.04;
  })) ?? null;
}

export class BoatTransfer {
  readonly duration: number;
  readonly shoreEnd: THREE.Vector3;
  private nodes: TransferNode[];
  private lengths: number[];
  private walkingSeconds: number;
  private seat = PASSENGER_SEAT.clone();
  private stand: THREE.Vector3;

  constructor(
    readonly boarding: boolean, kind: HireBoatKind, access: BoatAccess,
    shorePath: readonly THREE.Vector3[], boatMatrix: THREE.Matrix4, atWheel = false,
  ) {
    if (shorePath.length < 2) throw new Error('A boat transfer needs a clear path on shore.');
    if (kind === 'motor' && !atWheel) this.seat.z *= -1;
    this.stand = this.seat.clone().setY(DECK_WALK_Y);
    const deck = [
      access.entry.clone(),
      new THREE.Vector3(access.entry.x, DECK_WALK_Y, this.seat.z),
      this.stand.clone(),
    ].map(point => ({ point, aboard: true }));
    const shore = shorePath.map(point => ({ point: point.clone(), aboard: false }));
    this.nodes = boarding ? [...shore, ...deck] : [...deck.reverse(), ...shore];
    this.shoreEnd = (boarding ? shorePath[0] : shorePath[shorePath.length - 1]).clone();
    this.lengths = this.nodes.slice(1).map((node, i) =>
      this.worldPoint(this.nodes[i], boatMatrix).distanceTo(this.worldPoint(node, boatMatrix)));
    this.walkingSeconds = this.lengths.reduce((sum, length) => sum + length, 0) / WALK_SPEED;
    this.duration = this.walkingSeconds + SEAT_SECONDS;
  }

  private worldPoint(node: TransferNode, matrix: THREE.Matrix4): THREE.Vector3 {
    return node.aboard ? node.point.clone().applyMatrix4(matrix) : node.point.clone();
  }

  sample(elapsed: number, matrix: THREE.Matrix4): TransferPose {
    if (!Number.isFinite(elapsed)) throw new Error('Boat transfer time must be finite.');
    const time = THREE.MathUtils.clamp(elapsed, 0, this.duration);
    const sitting = this.boarding && time >= this.walkingSeconds;
    const standing = !this.boarding && time < SEAT_SECONDS;
    const forward = new THREE.Vector3(0, 0, 1).transformDirection(matrix);
    const boatHeading = Math.atan2(forward.x, forward.z);
    if (sitting || standing) {
      const progress = THREE.MathUtils.smoothstep((sitting ? time - this.walkingSeconds : time) / SEAT_SECONDS, 0, 1);
      const seated = sitting ? progress : 1 - progress;
      return {
        position: this.stand.clone().lerp(this.seat, seated).applyMatrix4(matrix),
        heading: boatHeading, seated, walking: false, stage: sitting ? 'sitting' : 'standing',
        finished: time >= this.duration,
      };
    }
    let distance = (this.boarding ? time : time - SEAT_SECONDS) * WALK_SPEED;
    let segment = 0;
    while (segment < this.lengths.length - 1 && distance > this.lengths[segment]) distance -= this.lengths[segment++];
    const a = this.nodes[segment];
    const b = this.nodes[segment + 1];
    const start = this.worldPoint(a, matrix);
    const end = this.worldPoint(b, matrix);
    const progress = THREE.MathUtils.clamp(distance / Math.max(0.001, this.lengths[segment]), 0, 1);
    const position = start.clone().lerp(end, progress);
    if (!a.aboard && !b.aboard) position.y = landHeight(position.x, position.z) + 0.016;
    return {
      position, heading: Math.atan2(end.x - start.x, end.z - start.z), seated: 0,
      walking: time < this.duration, stage: 'walking', finished: time >= this.duration,
    };
  }
}
