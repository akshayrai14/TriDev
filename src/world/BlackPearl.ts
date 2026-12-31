import * as THREE from 'three';
import type { EffectKind } from './audio';
import type { BoatFleet } from './BoatFleet';
import { boatSpeed, createBoatBody } from './boatMath';
import type { BoatBody } from './boatMath';
import { createLoom, createShipInBottle, Galleon, halfBeam, HULL_BOW, HULL_STERN, hullHalfWidth, PEARL_ID, sheerLine } from './Galleon';
import type { WorldAssets } from './geometry';
import {
  crossed, findRiseSpot, openWater, planThrow, RISE, risePose, riseShotWeight, riseTimeScale, SINK_TIME, sinkPose, SUNK_DEPTH, throwPoint,
} from './pearlMath';
import type { RiseSpot, ShipLift, ThrowPlan } from './pearlMath';
import type { Bottle } from './relics';
import type { SplashKind, Splashes } from './Splashes';
import type { Traveler } from './Traveler';
import { WATER_LEVEL } from './waterMath';

export type PearlPhase = 'none' | 'held' | 'windup' | 'flight' | 'float' | 'sinking' | 'sunk' | 'rising' | 'afloat' | 'recalling';

/** What the Black Pearl borrows from the game around her. */
export interface PearlHost {
  readonly scene: THREE.Scene;
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly traveler: Traveler;
  readonly splashes: Splashes;
  assets(): WorldAssets | null;
  fleet(): BoatFleet | null;
  /** Builds an object's shaders ahead of its first frame. */
  prewarm(object: THREE.Object3D): void;
  sound(kind: EffectKind, strength: number): void;
  message(text: string): void;
}

const CRUISER_ID = 'alaknanda';
const UP = new THREE.Vector3(0, 1, 0);
const ALONG_NECK = new THREE.Vector3(0, 0, 1);
const RELEASE_AT = 0.42;
const FOLLOW_THROUGH = 1.05;
const FLOAT_TIME = 1.3;
const BOTTLE_SINK = 2.2;
const LOST_BEAT = 2.9;
/** The field of view, as a fraction of the usual, that keeps a bottle out on the river in sight. */
const BOTTLE_ZOOM = 0.55;
/** The close-up on the bottle once it is down: just past it, low over the water, looking back at the ghats. */
const CLOSE_ZOOM = 0.8;
const CLOSE_BACK = 2.4;
const CLOSE_SIDE = 1;
const CLOSE_HEIGHT = 0.5;
/** Story seconds for her shadow to glide out from where the bottle went down to where she comes up. */
const GLIDE_TIME = RISE.masts - 0.1;
const SHIP_LENGTH = 31;
const SHIP_BEAM = 8.6;
/** She goes back to the riverbed once the captain is this far from her. */
const FORGET_DISTANCE = 600;
const YARDS = [[8.4, 15.0, 16.2], [8.4, 22.3, 12.2], [8.4, 26.3, 8.2], [-0.6, 17.0, 18.2], [-0.6, 24.8, 13.2], [-0.6, 29.3, 9.0]] as const;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (from: number, to: number, value: number) => {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

interface Breaker { x: number; y: number; z: number; strength: number; kind: SplashKind; pours: number }

/** Mastheads, yardarms and the rail, in her own frame; each throws up the river as it breaks the surface, and the yards and rail stream water after. */
const BREAKERS: readonly Breaker[] = (() => {
  const list: Breaker[] = [];
  for (const [z, top] of [[-0.6, 31.6], [8.4, 28.6], [-9, 22.2]] as const) list.push({ x: 0, y: top, z, strength: 0.5, kind: 'breach', pours: 0 });
  for (const [z, y, length] of YARDS) {
    for (const k of [-0.45, 0, 0.45]) list.push({ x: k * length, y, z: z + 0.45, strength: 0.3, kind: 'breach', pours: 1.1 });
  }
  for (const z of [-13.5, -9, -4, 1, 6, 11, 14]) {
    for (const side of [-1, 1]) list.push({ x: side * hullHalfWidth(z, sheerLine(z)), y: sheerLine(z), z, strength: 0.85, kind: 'breach', pours: 1.8 });
  }
  return list;
})();

/**
 * The Black Pearl: a ship in a bottle that is thrown into the Ganga, sinks, and
 * comes back up from the riverbed as a full-size galleon, in slow motion.
 * Everything she needs is built when the bottle is thrown and freed again when
 * she is sent back down, so she costs nothing while she is not on the river.
 */
export class BlackPearl {
  private state: PearlPhase = 'none';
  /** Seconds into the current phase; story seconds while she rises. */
  private time = 0;
  private throwTime = -1;
  private heading = 0;
  private navik = false;
  private bottle: ReturnType<typeof createShipInBottle> | null = null;
  private galleon: Galleon | null = null;
  private body: BoatBody | null = null;
  private loom: ReturnType<typeof createLoom> | null = null;
  private plan: ThrowPlan | null = null;
  private spot: RiseSpot | null = null;
  private readonly lift: ShipLift = { y: -SUNK_DEPTH, pitch: 0, roll: 0 };
  private readonly last: ShipLift = { y: -SUNK_DEPTH, pitch: 0, roll: 0 };
  private readonly fired = new Uint8Array(BREAKERS.length);
  private readonly pouring: { index: number; until: number }[] = [];
  private emitClock = 0;
  private bubbleClock = 0;
  private cascades = 0;
  private cruiserHidden = false;
  private posing = false;
  private cuts = 0;
  private readonly point = new THREE.Vector3();
  private readonly seen = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly facing = new THREE.Quaternion();
  private readonly frustum = new THREE.Frustum();
  private readonly viewProjection = new THREE.Matrix4();
  private readonly sphere = new THREE.Sphere();

  constructor(private readonly host: PearlHost) {}

  get phase(): PearlPhase {
    return this.state;
  }

  get holding(): boolean {
    return this.state === 'held';
  }

  /** While the throw and the rise play out the captain stands and watches. */
  get cutscene(): boolean {
    return this.state === 'windup' || this.state === 'flight' || this.closeUp
      || this.throwTime >= 0 && this.throwTime < FOLLOW_THROUGH
      || this.state === 'rising' && (this.time < 1.4 || riseShotWeight(this.time) > 0.3);
  }

  /** Counts the camera's hard cuts, to the bottle on the water and back to the shore; the view jumps rather than swings. */
  get cut(): number {
    return this.cuts;
  }

  /** The camera is out over the river on the bottle, nowhere near the captain. */
  get closeUp(): boolean {
    return this.state === 'float' || this.state === 'sinking' || this.state === 'sunk';
  }

  get lostFade(): number {
    return this.state === 'sunk' ? smooth(LOST_BEAT - 1, LOST_BEAT, this.time) : 0;
  }

  /** How far the lens closes in: long on the bottle out on the water, opening out again as she rises. */
  get zoom(): number {
    switch (this.state) {
      case 'flight': return 1 - (1 - BOTTLE_ZOOM) * smooth(0.15, 0.8, this.time);
      case 'float':
      case 'sinking':
      case 'sunk': return this.navik ? 0.59 : CLOSE_ZOOM;
      case 'rising': return BOTTLE_ZOOM + (1 - BOTTLE_ZOOM) * smooth(0.3, 1.8, this.time);
      default: return 1;
    }
  }

  /** The world's pace this frame: slow motion while she breaks the surface. */
  get timeScale(): number {
    return this.state === 'rising' ? riseTimeScale(this.time) : 1;
  }

  /** Her model once she is on the river, to find her ladders and deck in her own frame. */
  get frame(): THREE.Object3D | null {
    return this.body && this.galleon ? this.galleon.group : null;
  }

  get afloat(): boolean {
    return this.state === 'afloat';
  }

  get debug() {
    const body = this.body;
    return {
      phase: this.state, time: this.time, scale: this.timeScale, cutscene: this.cutscene,
      spot: this.spot ? { ...this.spot } : null, lift: { ...this.lift },
      ship: body ? { x: body.x, z: body.z, yaw: body.yaw, speed: boatSpeed(body), anchored: body.anchored } : null,
      bottle: this.bottle ? this.bottle.group.position.toArray() : null, miniature: this.bottle?.kind,
      cruiserHidden: this.cruiserHidden, pouring: this.pouring.length,
      gpu: { geometries: this.host.renderer.info.memory.geometries, textures: this.host.renderer.info.memory.textures },
    };
  }

  /** "pearl", typed and entered: the bottle comes out; again, it is put away, or she is sent back down. */
  command(handsFree: boolean, aboard: boolean, kind: Bottle = 'Black Pearl'): void {
    const host = this.host;
    switch (this.state) {
      case 'none':
        if (!handsFree) {
          host.message('Stand on the steps or the sand with your hands free to take out the bottle.');
          return;
        }
        this.bottle = createShipInBottle(kind);
        this.time = 0;
        host.traveler.setProp(this.bottle.group);
        // The hand socket follows the forearm, pointing down towards the fingers.
        this.bottle.group.rotateZ(Math.PI);
        this.state = 'held';
        host.sound('clink', 0.9);
        host.message('A pirate ship, small enough to hold, corked in a bottle. Throw her into the open river.');
        return;
      case 'held':
        this.stow();
        host.message('The captain tucks the bottle back inside his coat.');
        return;
      case 'afloat':
        if (aboard) host.message('Climb down her ladder or dive off before sending her back to the riverbed.');
        else this.recall();
        return;
      case 'recalling':
        host.message('She is already going down.');
        return;
      default:
        host.message('Watch the river - she is coming.');
    }
  }

  /** Puts the bottle away if it is in hand, as when the captain wades in, boards or mounts. */
  stow(): void {
    if (this.state !== 'held') return;
    this.dropBottle();
    this.state = 'none';
    this.clearPose();
  }

  /** T: an overarm throw along `heading`, if it will land in deep water and she has room to come up. */
  throwBottle(heading: number, ready: boolean, course?: RiseSpot): boolean {
    if (this.state !== 'held' || !this.bottle) return false;
    const host = this.host;
    const fleet = host.fleet();
    const assets = host.assets();
    if (!fleet || !assets) return false;
    if (!ready) {
      host.message('Plant your feet on the steps or the sand, then throw.');
      return true;
    }
    const player = host.traveler.group.position;
    const plan = planThrow(player.x + Math.sin(heading) * 0.3, player.y + 2.05, player.z + Math.cos(heading) * 0.3, heading);
    if (!openWater(plan.landX, plan.landZ, 1.2)) {
      host.message('Face the open river - the bottle has to land in deep water.');
      return true;
    }
    const physics = fleet.physics;
    const rises = this.bottle.kind === 'Black Pearl';
    const spot = rises ? findRiseSpot(course?.x ?? plan.landX, course?.z ?? plan.landZ,
      (x, z, yaw) => (!course || z <= course.z + 9 && Math.abs(x - course.x) < 10)
        && physics.hullClear(x, z, yaw, SHIP_LENGTH, SHIP_BEAM, 5) && Math.hypot(x - player.x, z - player.z) > 18,
      SHIP_LENGTH, SHIP_BEAM, 1.3, course?.yaw) : null;
    if (rises && !spot) {
      host.message('The river here is too shallow or too busy for her to come up. Try from another ghat, facing open water.');
      return true;
    }
    this.plan = plan;
    this.spot = spot;
    this.heading = heading;
    this.state = 'windup';
    this.time = 0;
    this.throwTime = 0;
    this.fired.fill(0);
    this.pouring.length = 0;
    // She is built while the arm draws back, and her materials are readied on the GPU during the throw.
    this.navik = !!course;
    if (rises) {
      this.galleon = new Galleon(assets, this.navik);
      host.prewarm(this.galleon.group);
    }
    return true;
  }

  /** Restore an existing ship at a checkpoint without replaying the breach. */
  launch(x: number, z: number, yaw: number, navik = false): void {
    const fleet = this.host.fleet();
    const assets = this.host.assets();
    if (!fleet || !assets) throw new Error('The river is not ready.');
    this.dismiss();
    this.navik = navik;
    this.hideCruiser(true);
    this.body = createBoatBody(PEARL_ID, 'galleon', x, z, yaw);
    this.galleon = new Galleon(assets, navik);
    fleet.addShip(this.body, this.galleon.group);
    fleet.setAfloat(PEARL_ID, true);
    this.state = 'afloat';
    this.time = 0;
  }

  /** Sends her back down to the riverbed. */
  recall(): void {
    const body = this.body;
    if (this.state !== 'afloat' || !body) return;
    this.host.fleet()?.setAfloat(PEARL_ID, false);
    body.anchored = true;
    body.vx = body.vz = body.omega = 0;
    this.state = 'recalling';
    this.time = 0;
    this.host.sound('creak', 1.2);
    this.host.sound('rumble', 1);
    this.host.message('She settles by the bow and slides back down to the riverbed, until you call her again.');
  }

  /** Takes everything away at once, as when the captain travels to another ghat. */
  dismiss(): void {
    this.dropBottle();
    this.removeShip();
    this.restoreCruiser(true);
    this.clearPose();
    this.state = 'none';
    this.plan = this.spot = null;
    this.throwTime = -1;
  }

  /** Advances the throw, the rise and the recall by `dt` real seconds. `helm` is true while the captain sails her. */
  update(dt: number, helm: boolean): void {
    switch (this.state) {
      case 'held':
        this.time += dt;
        this.bottle?.rock(this.time);
        break;
      case 'sunk': this.time += dt; break;
      case 'windup': this.updateWindup(dt); break;
      case 'flight': this.updateFlight(dt); break;
      case 'float':
      case 'sinking': this.updateBottle(dt); break;
      case 'rising': this.updateRise(dt); break;
      case 'afloat': this.updateAfloat(dt, helm); break;
      case 'recalling': this.updateRecall(dt); break;
      default: this.restoreCruiser(false); break;
    }
    if (this.state === 'windup' || this.state === 'flight' || this.state === 'float' || this.state === 'sinking') this.hideCruiser(false);
    if (this.throwTime >= 0) {
      this.throwTime += dt;
      if (this.throwTime > FOLLOW_THROUGH + 0.1) this.throwTime = -1;
    }
  }

  /** Poses the captain for the bottle, the throw and watching her rise. Call on foot, before the traveler is updated. */
  pose(dt: number): void {
    const traveler = this.host.traveler;
    const t = this.throwTime;
    if (this.state === 'held') {
      traveler.setAction('bottle', 'bottle', 1, 1);
      this.posing = true;
    } else if (t >= 0 && t < FOLLOW_THROUGH) {
      if (t < 0.3) traveler.setAction('bottle', 'windup', smooth(0, 0.3, t), 1);
      else if (t < RELEASE_AT) traveler.setAction('windup', 'throw', smooth(0.3, RELEASE_AT, t), 1);
      else traveler.setAction('throw', 'throw', 1, 1 - smooth(0.7, FOLLOW_THROUGH, t));
      this.posing = true;
      this.facing.setFromAxisAngle(UP, this.heading);
      traveler.group.quaternion.slerp(this.facing, 1 - Math.exp(-14 * dt));
    } else if (this.state === 'rising' && this.spot) {
      const weight = riseShotWeight(this.time);
      traveler.setAction('lookUp', 'lookUp', 1, weight);
      this.posing = true;
      const p = traveler.group.position;
      this.facing.setFromAxisAngle(UP, Math.atan2(this.spot.x - p.x, this.spot.z - p.z));
      traveler.group.quaternion.slerp(this.facing, 1 - Math.exp(-3 * dt * weight));
    } else this.clearPose();
  }

  /**
   * The throw and the rise as a film would cut it: over the captain's shoulder as the bottle flies, a close-up
   * of it bobbing and going down with the captain on the ghat behind it, then back to the shoulder for the
   * shadow gliding out and her masts coming up. Fills `position` and `target`, and returns how much of the
   * view it should take.
   */
  shot(player: THREE.Vector3, position: THREE.Vector3, target: THREE.Vector3): number {
    const plan = this.plan;
    if (!plan) return 0;
    if (this.state === 'flight') {
      const at = this.bottle?.group.position;
      if (!at) return 0;
      this.watch(player, at.x, Math.max(at.y, WATER_LEVEL), at.z, 0, 0, position, target);
      return smooth(0.05, 0.5, this.time);
    }
    if (this.closeUp) {
      const surface = this.host.fleet()?.physics.waves.height(plan.landX, plan.landZ) ?? WATER_LEVEL;
      const dx = player.x - plan.landX;
      const dz = player.z - plan.landZ;
      const distance = Math.max(1, Math.hypot(dx, dz));
      const ux = dx / distance;
      const uz = dz / distance;
      // Easing in a touch and tilting down after the bottle as it goes under.
      const down = this.state === 'sunk' ? 1 : this.state === 'sinking' ? smooth(0, BOTTLE_SINK, this.time) : 0;
      if (this.navik) {
        // Broadside to the cork; linger on the spreading rings when nothing surfaces.
        const pull = smooth(0.74, BOTTLE_SINK + LOST_BEAT,
          this.state === 'sunk' ? BOTTLE_SINK + this.time : this.state === 'sinking' ? this.time : 0);
        const side = (1.12 - 0.22 * down + 1.4 * pull) * Math.max(1, 0.8 / this.host.camera.aspect);
        const back = 0.46 + 4.2 * pull;
        position.set(plan.landX - ux * back + uz * side, surface + 0.43 + 0.44 * pull, plan.landZ - uz * back - ux * side);
        target.set(plan.landX, surface + 0.087 - down * 0.069 + 0.46 * pull, plan.landZ);
        return 1;
      }
      const back = CLOSE_BACK - 0.5 * down;
      position.set(plan.landX - ux * back + uz * CLOSE_SIDE, surface + CLOSE_HEIGHT - 0.1 * down, plan.landZ - uz * back - ux * CLOSE_SIDE);
      target.set(plan.landX + ux * 3, surface + 0.3 - 0.35 * down, plan.landZ + uz * 3);
      return 1;
    }
    if (this.state !== 'rising' || !this.spot) return 0;
    const t = this.time;
    const glide = smooth(0, GLIDE_TIME, t);
    const up = smooth(RISE.masts, RISE.peak + 0.6, t);
    this.watch(player, THREE.MathUtils.lerp(plan.landX, this.spot.x, glide), WATER_LEVEL + smooth(0.2, 1.2, t) + 12 * up,
      THREE.MathUtils.lerp(plan.landZ, this.spot.z, glide), glide, up, position, target);
    if (this.navik) {
      const sweep = smooth(0.28, RISE.breach, t);
      const pull = smooth(RISE.breach, RISE.settled, t);
      const orbit = 0.28 - 0.65 * pull;
      const distance = (45 + 3 * pull) * Math.max(1, 1.16 / this.host.camera.aspect);
      target.y += 3.2 * up * sweep;
      position.x += (this.spot.x - distance * Math.cos(orbit) - position.x) * sweep;
      position.z += (this.spot.z + distance * Math.sin(orbit) - position.z) * sweep;
      position.y += (1.02 + 4.7 * pull - position.y) * sweep;
    }
    return Math.max(riseShotWeight(t), 1 - smooth(0.4, 1.4, t));
  }

  /**
   * Over the captain's shoulder toward `x, y, z`. As `close` goes to 1 the lens pushes in low behind him, so she
   * towers over him and it stays clear of the trees on the ghat behind.
   */
  private watch(player: THREE.Vector3, x: number, y: number, z: number, near: number, close: number, position: THREE.Vector3, target: THREE.Vector3): void {
    const dx = x - player.x;
    const dz = z - player.z;
    const distance = Math.max(1, Math.hypot(dx, dz));
    const ux = dx / distance;
    const uz = dz / distance;
    target.set(x - ux * 2 * near, y, z - uz * 2 * near);
    const back = 5.2 - 2.2 * close;
    const side = 1.7 - 0.25 * close;
    position.set(player.x - ux * back + uz * side, player.y + 1.7 - 0.35 * close, player.z - uz * back - ux * side);
  }

  dispose(): void {
    this.dismiss();
  }

  private clearPose(): void {
    if (!this.posing) return;
    this.host.traveler.clearAction();
    this.posing = false;
  }

  private dropBottle(): void {
    if (!this.bottle) return;
    if (this.host.traveler.propHeld === this.bottle.group) this.host.traveler.setProp(null);
    this.bottle.dispose();
    this.bottle = null;
  }

  private updateWindup(dt: number): void {
    this.time += dt;
    const bottle = this.bottle;
    if (this.time < RELEASE_AT || !bottle) return;
    // Let go: the bottle leaves the hand from wherever the hand is, along the planned line.
    const group = bottle.group;
    group.getWorldPosition(this.point);
    group.getWorldQuaternion(this.turn);
    this.host.traveler.setProp(null);
    this.host.scene.add(group);
    group.position.copy(this.point);
    group.quaternion.copy(this.turn);
    this.plan = planThrow(this.point.x, this.point.y, this.point.z, this.heading);
    this.axis.set(Math.cos(this.heading), 0, -Math.sin(this.heading));
    this.state = 'flight';
    this.time = 0;
    this.host.sound('whoosh', 0.8);
  }

  private updateFlight(dt: number): void {
    const plan = this.plan;
    const bottle = this.bottle;
    if (!plan || !bottle) return;
    this.time = Math.min(this.time + dt, plan.time);
    throwPoint(plan, this.time, bottle.group.position);
    bottle.group.quaternion.premultiply(this.turn.setFromAxisAngle(this.axis, 9 * dt));
    if (this.time < plan.time) return;
    const waves = this.host.fleet()?.physics.waves;
    const surface = waves?.height(plan.landX, plan.landZ) ?? WATER_LEVEL;
    bottle.group.position.y = surface;
    this.host.splashes.emit('plop', plan.landX, surface, plan.landZ, 1);
    waves?.addWake(plan.landX, plan.landZ, 0.02);
    this.host.sound('plop', 1);
    // Lying on the water, neck toward where it was thrown.
    this.facing.setFromAxisAngle(UP, this.heading - Math.PI / 2);
    this.state = 'float';
    this.time = 0;
    this.cuts++;
  }

  /** Bobbing on the surface for a moment, then filling and going down neck-up in a stream of bubbles. */
  private updateBottle(dt: number): void {
    const plan = this.plan;
    const bottle = this.bottle;
    if (!plan || !bottle) return;
    this.time += dt;
    const surface = this.host.fleet()?.physics.waves.height(plan.landX, plan.landZ) ?? WATER_LEVEL;
    const group = bottle.group;
    if (this.state === 'float') {
      group.position.set(plan.landX, surface + (this.navik ? 0.031 : -0.025) + Math.sin(this.time * 7) * 0.008, plan.landZ);
      group.quaternion.slerp(this.facing, 1 - Math.exp(-7 * dt));
      if (this.time >= FLOAT_TIME) {
        this.state = 'sinking';
        this.time = 0;
        this.bubbleClock = 0;
      }
      return;
    }
    const k = Math.min(1, this.time / BOTTLE_SINK);
    group.position.set(plan.landX, surface + (this.navik ? 0.031 : -0.025) - 0.8 * k * k, plan.landZ);
    group.quaternion.copy(this.facing).multiply(this.turn.setFromAxisAngle(ALONG_NECK, 1.25 * smooth(0, 0.6, this.time)));
    this.bubbleClock -= dt;
    if (this.bubbleClock <= 0) {
      this.bubbleClock = 0.1;
      this.host.splashes.emit('bubbles', plan.landX + Math.sin(this.heading) * 0.2, surface, plan.landZ + Math.cos(this.heading) * 0.2, 0.55);
    }
    if (this.time < BOTTLE_SINK) return;
    this.dropBottle();
    if (this.spot) this.beginRise();
    else {
      this.state = 'sunk';
      this.time = 0;
      this.host.sound('temple', 0.36);
    }
  }

  private beginRise(): void {
    const spot = this.spot;
    if (!spot) return;
    this.state = 'rising';
    this.time = 0;
    this.cuts++;
    this.emitClock = 0;
    this.cascades = 0;
    this.lift.y = this.last.y = -SUNK_DEPTH;
    this.lift.pitch = this.lift.roll = 0;
    this.loom = createLoom();
    this.loom.mesh.scale.set(SHIP_BEAM * 1.6, 1, SHIP_LENGTH * 1.15);
    this.loom.mesh.rotation.y = spot.yaw;
    this.host.scene.add(this.loom.mesh);
    this.host.sound('rumble', 1);
    this.host.message('Something vast is stirring under the Ganga...');
  }

  private updateRise(dt: number): void {
    const host = this.host;
    const fleet = host.fleet();
    const spot = this.spot;
    const galleon = this.galleon;
    if (!fleet || !spot || !galleon) return;
    const step = dt * riseTimeScale(this.time);
    const before = this.time;
    this.time += step;
    const t = this.time;
    const waves = fleet.physics.waves;
    const surface = waves.height(spot.x, spot.z);
    if (this.loom) {
      // Her shadow glides out under the water from where the bottle went down, growing as she nears the light.
      const plan = this.plan;
      const glide = smooth(0, GLIDE_TIME, t);
      const x = plan ? THREE.MathUtils.lerp(plan.landX, spot.x, glide) : spot.x;
      const z = plan ? THREE.MathUtils.lerp(plan.landZ, spot.z, glide) : spot.z;
      const grow = 0.3 + 0.7 * glide;
      this.loom.mesh.position.set(x, waves.height(x, z) + 0.03, z);
      this.loom.mesh.scale.set(SHIP_BEAM * 1.6 * grow, 1, SHIP_LENGTH * 1.15 * grow);
      this.loom.mesh.material.opacity = 0.62 * smooth(0, 0.7, t) * (1 - smooth(RISE.breach - 0.2, RISE.breach + 0.5, t));
      this.bubbleClock -= step;
      if (glide < 1 && this.bubbleClock <= 0) {
        this.bubbleClock = 0.07;
        host.splashes.emit('bubbles', x + (Math.random() - 0.5) * 2 * grow, waves.height(x, z), z + (Math.random() - 0.5) * 5 * grow, 0.9);
      }
    }
    // She joins the river's boats still far below, just before her mastheads reach the light.
    if (!this.body && t >= RISE.masts - 0.3) {
      this.body = createBoatBody(PEARL_ID, 'galleon', spot.x, spot.z, spot.yaw);
      this.body.anchored = true;
      fleet.addShip(this.body, galleon.group).lift = this.lift;
    }
    this.last.y = this.lift.y;
    this.last.pitch = this.lift.pitch;
    this.last.roll = this.lift.roll;
    risePose(t, this.lift);
    if (this.body) {
      this.breakSurface(t, surface);
      if (crossed(before, t, RISE.breach)) {
        fleet.setAfloat(PEARL_ID, true);
        galleon.setWet(1);
        host.sound('surge', 1.2);
        host.sound('creak', 1);
        this.wakes(0.09);
      }
      if (crossed(before, t, RISE.peak - 0.2)) host.sound('creak', 1.1);
      if (crossed(before, t, RISE.slam)) this.slam(surface);
      if (crossed(before, t, RISE.slam + 1.2)) host.sound('sail', 1);
    }
    this.churn(step, t, surface);
    this.pour(step, t, surface);
    this.hideCruiser(t >= RISE.slam);
    galleon.update(step, waves.time, 0, 0, true, false);
    if (t >= RISE.settled) this.settle();
  }

  private settle(): void {
    this.state = 'afloat';
    this.time = 0;
    this.lift.y = this.lift.pitch = this.lift.roll = 0;
    this.loom?.dispose();
    this.loom = null;
    this.pouring.length = 0;
    this.hideCruiser(true);
    this.host.sound('bell', 1);
    if (!this.navik) this.host.message('The ship rides at anchor. Swim to the rope ladder halfway along the hull to climb aboard.');
  }

  private updateAfloat(dt: number, helm: boolean): void {
    const body = this.body;
    const galleon = this.galleon;
    const fleet = this.host.fleet();
    if (!body || !galleon || !fleet) return;
    if (helm) body.anchored = false;
    else if (!body.anchored) {
      // Nobody at the helm: she loses way, then lets go her anchor.
      body.throttle = body.steer = 0;
      if (boatSpeed(body) < 0.25) body.anchored = true;
    }
    const camera = this.host.camera.position;
    if (body.submerged && galleon.wetness < 1) galleon.setWet(1);
    galleon.update(dt, fleet.physics.waves.time, boatSpeed(body), body.steer,
      Math.hypot(body.x - camera.x, body.z - camera.z) < 260, !body.submerged, body.sail);
    const player = this.host.traveler.group.position;
    if (!helm && !this.navik && Math.hypot(body.x - player.x, body.z - player.z) > FORGET_DISTANCE) {
      this.removeShip();
      this.state = 'none';
      this.host.message('Far behind you, the ship slips back under the Ganga.');
    }
  }

  private updateRecall(dt: number): void {
    const fleet = this.host.fleet();
    const body = this.body;
    if (!fleet || !body || !this.galleon) return;
    this.time += dt;
    this.last.y = this.lift.y;
    sinkPose(this.time, this.lift);
    const surface = fleet.physics.waves.height(body.x, body.z);
    // The river boils over her as she goes.
    this.emitClock -= dt;
    if (this.emitClock <= 0 && this.time < SINK_TIME - 0.6) {
      this.emitClock = 0.16;
      const along = (Math.random() - 0.5) * SHIP_LENGTH * 0.8;
      const across = (Math.random() - 0.5) * SHIP_BEAM;
      const at = this.place(across, 0, along, this.lift, this.point);
      this.host.splashes.emit(Math.random() < 0.5 ? 'churn' : 'bubbles', at.x, surface, at.z, 0.5 + 0.5 * smooth(0, 3, this.time));
    }
    if (crossed(this.last.y, this.lift.y, -4)) {
      this.host.sound('surge', 0.9);
      this.wakes(0.06);
    }
    const camera = this.host.camera.position;
    this.galleon.update(dt, fleet.physics.waves.time, 0, 0, Math.hypot(body.x - camera.x, body.z - camera.z) < 260, false);
    if (this.time < SINK_TIME) return;
    this.removeShip();
    this.state = 'none';
  }

  /** Each masthead, yard and length of rail throws up water the moment it breaks the surface. */
  private breakSurface(t: number, surface: number): void {
    for (let i = 0; i < BREAKERS.length; i++) {
      if (this.fired[i]) continue;
      const breaker = BREAKERS[i];
      const now = this.place(breaker.x, breaker.y, breaker.z, this.lift, this.point).y;
      const was = this.place(breaker.x, breaker.y, breaker.z, this.last, this.seen).y;
      if (!(was < surface && now >= surface)) continue;
      this.fired[i] = 1;
      this.host.splashes.emit(breaker.kind, this.point.x, surface, this.point.z, breaker.strength);
      if (breaker.pours > 0) this.pouring.push({ index: i, until: t + breaker.pours });
      if (breaker.x === 0) this.host.sound('surge', 0.55);
    }
  }

  /** Water streaming off the yards and the rail as they come up out of the river. */
  private pour(step: number, t: number, surface: number): void {
    for (let i = this.pouring.length - 1; i >= 0; i--) {
      const stream = this.pouring[i];
      if (t > stream.until) {
        this.pouring.splice(i, 1);
        continue;
      }
      if (Math.random() > step * 22) continue;
      const breaker = BREAKERS[stream.index];
      const at = this.place(breaker.x + (Math.random() - 0.5) * 2.4, breaker.y - 0.2, breaker.z + (Math.random() - 0.5) * 0.8, this.lift, this.point);
      if (at.y > surface + 0.2) this.cascade(at, Math.sign(breaker.x), 0.9);
    }
    if (t < RISE.slam) return;
    // Once she is down, the river pours off her rail, out of her gunports and down from her yards.
    const fade = 1 - smooth(RISE.slam, RISE.settled - 0.5, t);
    this.cascades += step * 48 * fade;
    while (this.cascades >= 1) {
      this.cascades--;
      if (Math.random() < 0.3) {
        const [z, y, length] = YARDS[Math.floor(Math.random() * YARDS.length)];
        this.cascade(this.place((Math.random() - 0.5) * length * 0.9, y - 0.35, z + 0.45, this.lift, this.point), 0, 0.5 + 0.3 * fade);
        continue;
      }
      const z = HULL_STERN + 1 + Math.random() * (HULL_BOW - HULL_STERN - 3);
      const side = Math.random() < 0.5 ? -1 : 1;
      const y = Math.random() < 0.55 ? sheerLine(z) : Math.random() < 0.6 ? 2.1 : 1.35;
      this.cascade(this.place(side * (hullHalfWidth(z, y) + 0.06), y, z, this.lift, this.point), side, 0.35 + 0.75 * fade);
    }
  }

  private cascade(at: THREE.Vector3, side: number, strength: number): void {
    const yaw = this.body?.yaw ?? 0;
    this.host.splashes.emit('cascade', at.x, at.y, at.z, strength, Math.cos(yaw) * side, -Math.sin(yaw) * side);
  }

  /** The river boiling over her as she comes up, harder as she nears the surface. */
  private churn(step: number, t: number, surface: number): void {
    if (t > RISE.breach + 0.6) return;
    this.emitClock -= step;
    if (this.emitClock > 0) return;
    const build = smooth(0, RISE.breach, t);
    this.emitClock = 0.2 - 0.12 * build;
    const spot = this.spot!;
    const along = (Math.random() - 0.5) * SHIP_LENGTH * 0.9;
    const across = (Math.random() - 0.5) * SHIP_BEAM * 0.9;
    const c = Math.cos(spot.yaw);
    const s = Math.sin(spot.yaw);
    const x = spot.x + across * c + along * s;
    const z = spot.z - across * s + along * c;
    this.host.splashes.emit('churn', x, surface, z, 0.3 + 0.9 * build);
    if (Math.random() < 0.6) this.host.splashes.emit('bubbles', x + (Math.random() - 0.5) * 4, surface, z + (Math.random() - 0.5) * 6, 0.8);
    this.host.sound('rumble', 0.5 + 0.6 * build);
  }

  /** The hull crashing back down throws sheets of water out along both sides. */
  private slam(surface: number): void {
    const body = this.body!;
    for (const z of [-10, -3, 4, 11]) {
      for (const side of [-1, 1]) {
        const at = this.place(side * (halfBeam(z) + 0.6), 0, z, this.lift, this.point);
        this.host.splashes.emit('slam', at.x, surface, at.z, 1.3, Math.cos(body.yaw) * side, -Math.sin(body.yaw) * side);
      }
    }
    this.host.sound('surge', 1.5);
    this.host.sound('creak', 1.2);
    this.wakes(0.09);
  }

  private wakes(amount: number): void {
    const body = this.body;
    const waves = this.host.fleet()?.physics.waves;
    if (!body || !waves) return;
    for (const z of [-12, 0, 12]) waves.addWake(body.x + Math.sin(body.yaw) * z, body.z + Math.cos(body.yaw) * z, amount);
  }

  /** A point in her frame to the world as she lies at `lift`: roll, then pitch, then heading, as the fleet poses her. */
  private place(x: number, y: number, z: number, lift: ShipLift, out: THREE.Vector3): THREE.Vector3 {
    const body = this.body ?? this.spot;
    if (!body) return out.set(x, y, z);
    const cr = Math.cos(lift.roll);
    const sr = Math.sin(lift.roll);
    const cp = Math.cos(lift.pitch);
    const sp = Math.sin(lift.pitch);
    const xr = x * cr - y * sr;
    const yr = x * sr + y * cr;
    const yp = yr * cp - z * sp;
    const zp = yr * sp + z * cp;
    const cy = Math.cos(body.yaw);
    const sy = Math.sin(body.yaw);
    return out.set(body.x + xr * cy + zp * sy, WATER_LEVEL + lift.y + yp, body.z - xr * sy + zp * cy);
  }

  /** The Alaknanda gives the river over to her: withdrawn out of sight, or at the latest as she crashes down. */
  private hideCruiser(force: boolean): void {
    if (this.cruiserHidden) return;
    const fleet = this.host.fleet();
    const cruiser = fleet?.actors.get(CRUISER_ID);
    if (!fleet || !cruiser) return;
    if (!force && cruiser.group.visible && this.inView(cruiser.body.x, 3, cruiser.body.z, 16)) return;
    fleet.setHidden(CRUISER_ID, true);
    this.cruiserHidden = true;
  }

  /** The Alaknanda returns once the Pearl has gone, out of sight unless `force`d. */
  private restoreCruiser(force: boolean): void {
    if (!this.cruiserHidden) return;
    const fleet = this.host.fleet();
    const cruiser = fleet?.actors.get(CRUISER_ID);
    if (fleet && cruiser && !force) {
      const player = this.host.traveler.group.position;
      if (Math.hypot(cruiser.body.x - player.x, cruiser.body.z - player.z) < 400 && this.inView(cruiser.body.x, 3, cruiser.body.z, 16)) return;
    }
    this.cruiserHidden = false;
    if (fleet && cruiser) fleet.setHidden(CRUISER_ID, false);
  }

  private inView(x: number, y: number, z: number, radius: number): boolean {
    const camera = this.host.camera;
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.viewProjection);
    return this.frustum.intersectsSphere(this.sphere.set(this.seen.set(x, y, z), radius));
  }

  private removeShip(): void {
    const fleet = this.host.fleet();
    if (this.body && fleet?.actors.has(PEARL_ID)) fleet.removeShip(PEARL_ID);
    this.body = null;
    this.galleon?.dispose();
    this.galleon = null;
    this.loom?.dispose();
    this.loom = null;
    this.pouring.length = 0;
  }
}
