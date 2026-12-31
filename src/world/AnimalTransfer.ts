import * as THREE from 'three';
import type { AnimalKind, MountStage } from './animalMath';
import { landHeight } from './landMath';
import type { TravelerPose } from './Traveler';

const WALK_SPEED = 1.9;

/** Where the body is during a climb, somewhere between the sand beside the animal and the seat. */
type Anchor = 'ground' | 'stirrup' | 'knee' | 'up' | 'over' | 'seat';
/** A beat of the climb; `stage` names the movement that ends on this key. */
interface Key { at: number; anchor: Anchor; pose: TravelerPose; weight: number; saddle: number; face: number; stage: MountStage }

// A horse: foot in the stirrup, spring up, swing the far leg over the rump, settle.
const HORSE_MOUNT: readonly Key[] = [
  { at: 0, anchor: 'ground', pose: 'stirrup', weight: 0, saddle: 0, face: 0, stage: 'stirrup' },
  { at: 0.45, anchor: 'stirrup', pose: 'stirrup', weight: 1, saddle: 0, face: 0, stage: 'stirrup' },
  { at: 1.15, anchor: 'up', pose: 'spring', weight: 1, saddle: 0, face: 0.25, stage: 'spring' },
  { at: 1.7, anchor: 'over', pose: 'swingOver', weight: 1, saddle: 0.55, face: 0.85, stage: 'swing' },
  { at: 2.05, anchor: 'seat', pose: 'swingOver', weight: 0, saddle: 1, face: 1, stage: 'settle' },
];
// ...and down again: leg back over, stand in the stirrup, drop to the sand on bent knees.
const HORSE_DISMOUNT: readonly Key[] = [
  { at: 0, anchor: 'seat', pose: 'swingOver', weight: 0, saddle: 1, face: 1, stage: 'swing' },
  { at: 0.5, anchor: 'over', pose: 'swingOver', weight: 1, saddle: 0.5, face: 0.8, stage: 'swing' },
  { at: 1.0, anchor: 'up', pose: 'spring', weight: 1, saddle: 0, face: 0.2, stage: 'stirrup' },
  { at: 1.5, anchor: 'ground', pose: 'crouch', weight: 0.5, saddle: 0, face: 0, stage: 'land' },
  { at: 1.9, anchor: 'ground', pose: 'crouch', weight: 0, saddle: 0, face: 0, stage: 'land' },
];
// A couched camel: a knee up onto the folded foreleg, a leg over the saddle, sit.
const CAMEL_MOUNT: readonly Key[] = [
  { at: 0, anchor: 'ground', pose: 'stepOver', weight: 0, saddle: 0, face: 0, stage: 'step' },
  { at: 0.45, anchor: 'knee', pose: 'stepOver', weight: 0.65, saddle: 0, face: 0.1, stage: 'step' },
  { at: 1.15, anchor: 'over', pose: 'stepOver', weight: 1, saddle: 0.45, face: 0.8, stage: 'swing' },
  { at: 1.55, anchor: 'seat', pose: 'stepOver', weight: 0, saddle: 1, face: 1, stage: 'settle' },
];
const CAMEL_DISMOUNT: readonly Key[] = [
  { at: 0, anchor: 'seat', pose: 'stepOver', weight: 0, saddle: 1, face: 1, stage: 'swing' },
  { at: 0.45, anchor: 'over', pose: 'stepOver', weight: 1, saddle: 0.45, face: 0.75, stage: 'swing' },
  { at: 1.05, anchor: 'knee', pose: 'stepOver', weight: 0.6, saddle: 0, face: 0.1, stage: 'step' },
  { at: 1.4, anchor: 'ground', pose: 'stepOver', weight: 0, saddle: 0, face: 0, stage: 'land' },
];

export interface AnimalTransferPose {
  position: THREE.Vector3;
  /** 0 standing, 1 seated astride. */
  saddle: number;
  walking: boolean;
  finished: boolean;
  climbing: boolean;
  /** The body blends from `pose` to `poseTo` by `mix`, at `weight`. */
  pose: TravelerPose;
  poseTo: TravelerPose;
  mix: number;
  weight: number;
  /** 0 faces the saddle from the side, 1 faces where the animal faces. */
  face: number;
  stage: MountStage;
  /** Where the climb meets the sand. */
  ground: THREE.Vector3;
}

const blend = (a: number, b: number, t: number) => t >= 1 ? b : a + (b - a) * t;

export class AnimalTransfer {
  readonly duration: number;
  readonly walkTime: number;
  readonly climbTime: number;
  private lengths: number[];
  private keys: readonly Key[];
  private ground: THREE.Vector3;
  private from = new THREE.Vector3();
  private to = new THREE.Vector3();

  constructor(readonly mounting: boolean, readonly path: readonly THREE.Vector3[], readonly kind: AnimalKind = 'horse') {
    if (path.length < 2) throw new Error('Mounting needs a clear path beside the saddle.');
    this.lengths = path.slice(1).map((point, index) => point.distanceTo(path[index]));
    this.walkTime = this.lengths.reduce((sum, length) => sum + length, 0) / WALK_SPEED;
    this.keys = kind === 'camel' ? mounting ? CAMEL_MOUNT : CAMEL_DISMOUNT : mounting ? HORSE_MOUNT : HORSE_DISMOUNT;
    this.climbTime = this.keys[this.keys.length - 1].at;
    this.duration = this.walkTime + this.climbTime;
    const side = path[mounting ? path.length - 1 : 0];
    this.ground = new THREE.Vector3(side.x, landHeight(side.x, side.z) + 0.016, side.z);
  }

  sample(elapsed: number, seat: THREE.Vector3): AnimalTransferPose {
    if (!Number.isFinite(elapsed)) throw new Error('Animal transfer time must be finite.');
    const time = THREE.MathUtils.clamp(elapsed, 0, this.duration);
    const finished = time >= this.duration;
    const climbing = this.mounting ? time >= this.walkTime : time < this.climbTime;
    if (climbing) {
      const t = this.mounting ? time - this.walkTime : time;
      const keys = this.keys;
      let k = 0;
      while (k < keys.length - 2 && t > keys[k + 1].at) k++;
      const a = keys[k];
      const b = keys[k + 1];
      const mix = THREE.MathUtils.clamp((t - a.at) / (b.at - a.at), 0, 1);
      const eased = mix >= 1 ? 1 : THREE.MathUtils.smoothstep(mix, 0, 1);
      this.anchor(a.anchor, seat, this.from);
      this.anchor(b.anchor, seat, this.to);
      const position = eased >= 1 ? this.to.clone() : this.from.clone().lerp(this.to, eased);
      return {
        position, saddle: blend(a.saddle, b.saddle, eased), walking: false, finished, climbing: true,
        pose: a.pose, poseTo: b.pose, mix, weight: blend(a.weight, b.weight, eased), face: blend(a.face, b.face, eased),
        stage: b.stage, ground: this.ground,
      };
    }
    let distance = (this.mounting ? time : time - this.climbTime) * WALK_SPEED;
    let segment = 0;
    while (segment < this.lengths.length - 1 && distance > this.lengths[segment]) distance -= this.lengths[segment++];
    const position = this.path[segment].clone().lerp(this.path[segment + 1], THREE.MathUtils.clamp(distance / Math.max(0.001, this.lengths[segment]), 0, 1));
    position.y = landHeight(position.x, position.z) + 0.016;
    return {
      position, saddle: 0, walking: !finished, finished, climbing: false, pose: 'hold', poseTo: 'hold', mix: 0, weight: 0,
      face: 0, stage: 'walk', ground: this.ground,
    };
  }

  private anchor(anchor: Anchor, seat: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const ground = this.ground;
    switch (anchor) {
      case 'ground': return out.copy(ground);
      case 'seat': return out.copy(seat);
      // Hovering over the saddle while a leg swings across.
      case 'over': return out.copy(seat).setY(seat.y + (this.kind === 'camel' ? 0.2 : 0.14));
      // One foot lifted into the stirrup; the body barely rises yet.
      case 'stirrup': return out.lerpVectors(ground, seat, 0.2).setY(ground.y + 0.04);
      // Standing tall in the stirrup beside the saddle.
      case 'up': return out.lerpVectors(ground, seat, 0.58).setY(seat.y + 0.22);
      // A knee up on a couched camel's folded foreleg.
      case 'knee': return out.lerpVectors(ground, seat, 0.4).setY(ground.y + Math.max(0.25, (seat.y - ground.y) * 0.45));
    }
  }
}
