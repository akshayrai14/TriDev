import * as THREE from 'three';
import type { EffectKind } from './audio';
import { Bicycle, BikeKit, PARKED_POSE, ParkedBicycles } from './Bicycle';
import type { BicyclePose } from './Bicycle';
import { BIKE, BikeBody, createRiderPose, riderPose, soleAngle } from './bikeMath';
import type { BikeInput, RiderState } from './bikeMath';
import {
  DISMOUNT, MOUNT, MOUNT_STAND, mountable, parkedBoxes, PUSH_CRANK, RideTrack, ROLL_OFF, SEAT_ROLL,
  standingPose, STEP_OFF, swingPose, walkUpTime, WheelDrop, wheelGround,
} from './bikeRideMath';
import type { RideStop, RideWorld, SwingRoll } from './bikeRideMath';
import type { BikeSpot } from './bikeStands';
import { blocksBody, insideSolid, PLAYER_RADIUS, STEP_UP } from './ghatMath';
import type { Solid } from './ghatMath';
import { CHARACTER_HEIGHT, FOOT_OFFSET, isDryLand, supportHeight } from './landMath';
import type { StoryKey, StoryOffer, StoryPanel } from './story';
import type { Traveler } from './Traveler';

/** Where a ride stands: walking up, taking the bars, off the stand, a leg over, riding, and getting off again. */
export type BikeStage = 'none' | 'walk' | 'grab' | 'lift' | 'swing' | 'settle' | 'ride' | 'unswing' | 'stand' | 'release';

export interface BikeHost {
  readonly scene: THREE.Scene;
  readonly traveler: Traveler;
  /** Fills `out` with the bicycle spots within `range` of `z` along the river, and returns it. */
  spots(z: number, range: number, out: BikeSpot[]): BikeSpot[];
  /** The solids near a point, as the world keeps them; read-only. */
  solids(x: number, z: number): readonly Solid[];
  /** Compiles an object's shaders before its first frame on screen. */
  prewarm(object: THREE.Object3D): void;
  /** Sets the traveller down on foot; `y` is the body's height, the feet plus the foot offset. */
  stand(x: number, y: number, z: number, yaw: number): void;
  message(key: string, text: string): void;
  sound(kind: EffectKind, strength?: number): void;
  /** The world clock, for breathing. */
  time(): number;
}

interface Place { x: number; y: number; z: number; yaw: number }
interface Slot extends Place { key: number; distance: number }
/** Where the bicycle is between its tyres, for the moves that roll it off its stand and back onto it. */
interface Roll { x: number; z: number; yaw: number; rear: number; front: number }

/** Parked bicycles drawn and solid at once, nearest first, and how near one must be to be either. */
const CAPACITY = 8;
const SHOW_RANGE = 45;
/** The kit is made when a bicycle is this near, and let go once none is within `SPOT_RANGE` for `RELEASE_AFTER` seconds. */
const BUILD_RANGE = 60;
const SPOT_RANGE = 200;
const RELEASE_AFTER = 10;
/** The parked list is looked over after this much walking, or this long, whichever is first. */
const REFRESH_MOVE = 3;
const REFRESH_TIME = 1;
/** How far his feet may be above or below a bicycle's wheels for him to get on it. */
const HEIGHT_GAP = 0.5;
/** A planted foot beside the bicycle, as riderPose puts it: out to the left and a little behind the bottom bracket. */
const FOOT_OUT = 0.3;
const FOOT_BACK = -0.08;
const PARKED_STEER = PARKED_POSE.steer;
/** Getting off is allowed below the first speed; coasting below the second he puts a foot down; the cranks rest below the third. */
const LEAVE_SPEED = 0.3;
const STOP_SPEED = 0.6;
const REST_SPEED = 1.2;
/** The walking pace he rolls it off its stand and back onto it at. */
const ROLL_PACE = 0.6;
/** Seconds for a foot to go down to the ground, or come back up to its pedal. */
const FOOT_TIME = 0.35;
/** The bicycle's lean toward him while he holds it standing, off its stand. */
const HELD_LEAN = 0.06;
/** A tyre landing this hard off a step, or bumped up this much, is heard. */
const THUMP_IMPACT = 1.3;
const THUMP_BUMP = 0.07;
/** How far out to his left he tries to step off, nearest first, clear of the bicycle's own boxes. */
const STEP_OUTS: readonly number[] = [STEP_OFF, 0.7, 0.8, 0.9, 1];
/** Seconds between telling him again why the bicycle will go no further. */
const NOTE_GAP = 6;

const RIDE_KEYS: readonly StoryKey[] = [
  { keys: ['W', 'A', 'D'], label: 'Pedal & steer' },
  { keys: ['Shift'], label: 'Pedal hard' },
  { keys: ['Space', 'S'], label: 'Brake' },
  { keys: ['R'], label: 'Bell' },
  { keys: ['E'], label: 'Get off' },
];
const NO_KEYS: readonly StoryKey[] = [];
const RIDE_OFFER: StoryOffer = { kind: 'bike', eyebrow: 'A BICYCLE ON ITS STAND', title: 'Ride the bicycle', key: 'E' };
const SIDE_OFFER: StoryOffer = { kind: 'bike', eyebrow: 'A BICYCLE ON ITS STAND', title: 'Get on from its left side', key: 'E' };
const IDLE: Readonly<BikeInput> = { pedal: 0, brake: 0, steer: 0, sprint: false };

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const clamp01 = (value: number) => clamp(value, 0, 1);
const smooth = (from: number, to: number, value: number) => {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const approach = (from: number, to: number, step: number) => from + clamp(to - from, -step, step);
const box = (): Solid => ({ minX: 0, maxX: 0, minZ: 0, maxZ: 0, minY: 0, maxY: 0 });
/** A point `left` metres to a bicycle's left and `along` metres ahead of its bottom bracket, on the ground plan. */
const frameX = (x: number, yaw: number, left: number, along: number) => x + Math.cos(yaw) * left + Math.sin(yaw) * along;
const frameZ = (z: number, yaw: number, left: number, along: number) => z - Math.sin(yaw) * left + Math.cos(yaw) * along;
/** The ground under the bottom bracket, between tyres on `rear` and `front`. */
const bracketGround = (rear: number, front: number) => rear + (front - rear) * (-BIKE.rearZ / BIKE.wheelbase);

/** A bicycle's spot by where it is, which outlives the ghat's geometry being let go and built again. */
export const spotKey = (spot: Readonly<BikeSpot>): number => Math.round(spot.z * 100) * 1e5 + Math.round(spot.x * 100) + 5e4;

/** The body's height standing at (x, z) having stepped off a bicycle on `ground`, or null if he cannot stand there. */
function footing(x: number, z: number, ground: number, solids: readonly Solid[], others: readonly Solid[]): number | null {
  if (!isDryLand(x, z)) return null;
  const body = supportHeight(x, z, ground + FOOT_OFFSET, solids);
  const feet = body - FOOT_OFFSET;
  if (Math.abs(feet - ground) > STEP_UP) return null;
  for (const solid of solids) if (blocksBody(solid, feet, CHARACTER_HEIGHT) && insideSolid(x, z, solid, PLAYER_RADIUS)) return null;
  for (const solid of others) if (blocksBody(solid, feet, CHARACTER_HEIGHT) && insideSolid(x, z, solid, PLAYER_RADIUS)) return null;
  return body;
}

/**
 * The three bicycles of the riverfront. Black roadsters stand on their stands on the promenades by the Assi peepal,
 * below Chet Singh's fort and at the foot of the Raj Ghat bridge; walk up on one's left and E
 * takes the bars, rolls it forward off its stand and swings a leg over the carrier. W pedals, A and D steer, Shift
 * pushes harder, S or Space brakes (held at a stop, his feet paddle it backwards), R rings the bell, and E brakes to a
 * stop, swings the leg back over and pulls it up onto its stand wherever the ground is level; it stays where it was
 * left. One kit of geometry and one material serve the ridden bicycle and every parked one, which are a single
 * instanced draw and solid to walk into; the kit is let go when no ghat with a bicycle is near.
 */
export class BikeRide {
  private stage: BikeStage = 'none';
  private clock = 0;
  private elapsed = 0;
  private kit: BikeKit | null = null;
  private parked: ParkedBicycles | null = null;
  private ridden: Bicycle | null = null;
  private readonly body = new BikeBody();
  private readonly track = new RideTrack();
  private readonly rearWheel = new WheelDrop();
  private readonly frontWheel = new WheelDrop();
  private readonly pose = createRiderPose();
  private readonly swing: SwingRoll = { bike: 0, rider: 0 };
  private readonly rider: RiderState = { crank: PUSH_CRANK, steer: 0, effort: 0, footDown: 1, footSide: 1, roll: SEAT_ROLL, footGround: 0 };
  private readonly pedalPitch: [number, number] = [0, 0];
  private readonly look: BicyclePose = { ...PARKED_POSE };
  private readonly control: BikeInput = { pedal: 0, brake: 0, steer: 0, sprint: false, handbrake: false };
  /** Bicycles left somewhere other than their stand, by `spotKey`; each stays where it was left. */
  private readonly moved = new Map<number, Place>();
  private readonly slots: Slot[] = [];
  private used = 0;
  private readonly boxes: [Solid, Solid, Solid][] = [];
  private readonly ownBoxes: [Solid, Solid, Solid] = [box(), box(), box()];
  private readonly blockerList: Solid[] = [];
  private readonly traffic: Solid[] = [];
  private version = 0;
  private readonly shown = new Float64Array(CAPACITY * 4);
  private shownCount = -1;
  private readonly found: BikeSpot[] = [];
  private refreshX = Infinity;
  private refreshZ = Infinity;
  private sinceRefresh = 0;
  private dirty = true;
  private nearest = Infinity;
  private idle = 0;
  /** The bicycle being ridden, and where it stood before, to put it back if the ride is cut short. */
  private key: number | null = null;
  private readonly home: Place = { x: 0, y: 0, z: 0, yaw: 0 };
  private homeMoved = false;
  /** The ridden bicycle as drawn: the ground under its bottom bracket, its heading and its pitch. */
  private bx = 0;
  private by = 0;
  private bz = 0;
  private byaw = 0;
  private bpitch = 0;
  private readonly from = new THREE.Vector3();
  private readonly fromTurn = new THREE.Quaternion();
  private walkTime = 0;
  private readonly rollFrom: Roll = { x: 0, z: 0, yaw: 0, rear: 0, front: 0 };
  private readonly rollTo: Roll = { x: 0, z: 0, yaw: 0, rear: 0, front: 0 };
  private readonly saved: Roll = { x: 0, z: 0, yaw: 0, rear: 0, front: 0 };
  private rolled = 0;
  private wheelFrom = 0;
  private footGround = 0;
  private footDown = 1;
  private effort = 0;
  private lean = 0;
  private leaving = false;
  private stepOut = STEP_OFF;
  private standBody = 0;
  private startCrank = PUSH_CRANK;
  private startSteer = 0;
  private cues = 0;
  private noteAt = -Infinity;
  private hinted = false;
  private readonly world: RideWorld;
  private readonly qBike = new THREE.Quaternion();
  private readonly qRoll = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly at = new THREE.Vector3();
  private readonly origin = new THREE.Vector3();
  private readonly considerMoved = (place: Place, key: number) => {
    if (key !== this.key) this.consider(key, place);
  };

  constructor(private readonly host: BikeHost) {
    for (let i = 0; i < CAPACITY; i++) {
      this.slots.push({ key: 0, x: 0, y: 0, z: 0, yaw: 0, distance: 0 });
      this.boxes.push([box(), box(), box()]);
    }
    this.world = {
      solids: (x, z) => this.host.solids(x, z),
      others: () => this.blockerList,
    };
  }

  get active(): boolean {
    return this.stage !== 'none';
  }

  /** On the saddle with the bicycle his to ride. */
  get riding(): boolean {
    return this.stage === 'ride';
  }

  /** Walking up to a bicycle and getting on it, while the ride's controls wait. */
  get mounting(): boolean {
    return this.stage === 'walk' || this.stage === 'grab' || this.stage === 'lift' || this.stage === 'swing' || this.stage === 'settle';
  }

  /** The way the bicycle points, so the camera can turn with it. */
  get heading(): number {
    return this.track.yaw;
  }

  /** Forward speed in m/s; negative paddling backwards. */
  get speed(): number {
    return this.stage === 'ride' ? this.body.speed : 0;
  }

  /** The parked bicycles near the traveller as boxes, for walking into; read-only, changed only with `blockerVersion`. */
  get blockers(): readonly Solid[] {
    return this.blockerList;
  }

  /** Other walkers must also avoid both ends of a moving bicycle. */
  get footprints(): readonly Solid[] {
    if (!this.active) return this.blockerList;
    parkedBoxes(this.bx, this.by, this.bz, this.byaw, this.ownBoxes);
    this.traffic.length = 0;
    this.traffic.push(...this.ownBoxes, ...this.blockerList);
    return this.traffic;
  }

  get blockerVersion(): number {
    return this.version;
  }

  get debug() {
    const t = this.track;
    return {
      stage: this.stage, clock: this.clock, built: this.kit !== null, parked: this.used, nearest: this.nearest,
      moved: this.moved.size, leaving: this.leaving, footDown: this.footDown, lean: this.lean, effort: this.effort,
      speed: this.body.speed, steer: this.body.steer, crank: this.body.crank, x: t.x, z: t.z, yaw: t.yaw,
      rear: t.rear, front: t.front, ground: t.ground, stopped: t.stopped, blockers: this.blockerList.length,
      version: this.version, triangles: this.kit?.triangles ?? 0, visible: this.ridden?.group.visible ?? false,
      drawn: { x: this.bx, y: this.by, z: this.bz, yaw: this.byaw, pitch: this.bpitch },
      spots: this.slots.slice(0, this.used).map(({ x, y, z, yaw, distance }) => ({ x, y, z, yaw, distance })),
    };
  }

  /** Keeps the parked bicycles near the traveller drawn and solid, and the kit made while any are near. Call every frame. */
  tick(dt: number): void {
    this.elapsed += dt;
    this.sinceRefresh += dt;
    const p = this.host.traveler.group.position;
    if (this.dirty || this.sinceRefresh >= REFRESH_TIME || Math.hypot(p.x - this.refreshX, p.z - this.refreshZ) > REFRESH_MOVE) this.refresh();
    if (!this.kit && this.nearest < BUILD_RANGE) this.build();
    if (this.kit && this.stage === 'none' && this.nearest > SPOT_RANGE) {
      this.idle += dt;
      if (this.idle > RELEASE_AFTER) this.release();
    } else {
      this.idle = 0;
    }
    this.ridden?.update(dt);
  }

  /** What E would do with a bicycle from where the traveller stands. */
  offer(onFoot: boolean): StoryOffer | null {
    if (!onFoot || this.stage !== 'none') return null;
    if (this.reachable()) return RIDE_OFFER;
    return this.wrongSide() ? SIDE_OFFER : null;
  }

  /** E: gets on the bicycle beside him, or, riding, stops and gets off. True when a bicycle used the key. */
  interact(onFoot: boolean): boolean {
    if (this.stage === 'ride') {
      this.leaving = true;
      return true;
    }
    if (this.stage !== 'none') return true;
    if (!onFoot) return false;
    const slot = this.reachable();
    if (slot) {
      this.begin(slot);
      return true;
    }
    if (this.wrongSide()) {
      this.host.message('bike-side', 'A bicycle is got on from its left. Walk round to its other side.');
      return true;
    }
    return false;
  }

  /** R: rings the bell. True when there was a bell to ring. */
  ring(): boolean {
    if (this.stage !== 'ride' && this.stage !== 'settle') return false;
    this.ridden?.ring();
    this.host.sound('ring', 0.8);
    return true;
  }

  /** Plays out getting on, riding and getting off. Call every frame while `active`, instead of walking. */
  update(dt: number, input: Readonly<BikeInput>): void {
    if (this.stage === 'none') return;
    this.clock += dt;
    switch (this.stage) {
      case 'walk': this.walkUp(dt); break;
      case 'grab': this.grab(dt); break;
      case 'lift': this.lift(dt); break;
      case 'swing': this.swingOver(dt); break;
      case 'settle':
        this.ride(dt, IDLE);
        if (this.clock >= MOUNT.settle) {
          this.next('ride');
          if (!this.hinted) this.host.message('bike-ride', 'Ring the bell as you ride. Stop on level ground to get off.');
          this.hinted = true;
        }
        break;
      case 'ride': this.ride(dt, input); break;
      case 'unswing': this.swingBack(dt); break;
      case 'stand': this.standUp(dt); break;
      case 'release': this.letGo(dt); break;
    }
  }

  /** The story panel while a bicycle is being got on, ridden or got off. */
  status(): StoryPanel | null {
    if (this.stage === 'none') return null;
    const eyebrow = 'A BICYCLE BY THE RIVER';
    if (this.mounting && this.stage !== 'settle') {
      return { kind: 'bike', eyebrow, title: 'Getting on', status: 'Off its stand and a leg over the carrier.', keys: NO_KEYS };
    }
    if (this.stage === 'unswing' || this.stage === 'stand' || this.stage === 'release') {
      return { kind: 'bike', eyebrow, title: 'Getting off', status: 'Back up on its stand.', keys: NO_KEYS };
    }
    const kmh = Math.round(Math.abs(this.body.speed) * 3.6);
    const title = this.leaving ? 'Stopping to get off' : this.body.speed < -0.05 ? 'Backing up' : kmh < 1 ? 'Ready to ride' : 'Riding';
    return { kind: 'bike', eyebrow, title, status: `${kmh} km/h`, keys: RIDE_KEYS };
  }

  /** Puts the bicycle down at once, as when the traveller is sent to another ghat: where it is if it can stand there, else back. */
  cancel(): void {
    if (this.stage === 'none') return;
    const key = this.key;
    if (key !== null) {
      const t = this.track;
      const away = Math.hypot(t.x - this.home.x, t.z - this.home.z) > 0.05;
      if (away && t.level) this.park(key, t.x, t.ground, t.z, t.yaw);
      else if (this.homeMoved) this.park(key, this.home.x, this.home.y, this.home.z, this.home.yaw);
      else this.moved.delete(key);
    }
    this.host.traveler.setRig(null);
    if (this.ridden) this.ridden.group.visible = false;
    this.key = null;
    this.stage = 'none';
    this.leaving = false;
    this.dirty = true;
  }

  dispose(): void {
    this.cancel();
    this.release();
  }

  private next(stage: BikeStage): void {
    this.stage = stage;
    this.clock = 0;
    const t = this.track;
    if (stage === 'lift') {
      this.save(this.rollFrom);
      this.wheelFrom = this.look.wheel;
      // Rolled forward off its stand, as far as the lane allows.
      t.move(ROLL_OFF, t.yaw, ROLL_PACE, this.world);
      this.save(this.rollTo);
      this.rolled = Math.hypot(this.rollTo.x - this.rollFrom.x, this.rollTo.z - this.rollFrom.z);
    } else if (stage === 'swing') {
      this.footGround = this.groundUnderFoot(t.x, t.z, t.yaw, t.ground);
    } else if (stage === 'settle') {
      this.body.reset(t.x, t.z, t.yaw);
      this.body.crank = PUSH_CRANK;
      this.body.restCrank = PUSH_CRANK;
      this.body.wheel = this.look.wheel;
      this.rearWheel.reset(t.rear);
      this.frontWheel.reset(t.front);
      this.footDown = 1;
      this.effort = 0;
      this.leaving = false;
    } else if (stage === 'stand') {
      this.save(this.rollFrom);
      this.wheelFrom = this.look.wheel;
      this.restore(this.rollTo);
      this.rolled = -Math.hypot(this.rollTo.x - this.rollFrom.x, this.rollTo.z - this.rollFrom.z);
    }
  }

  /** Rewa lends Adi a bicycle, separate from the ones parked around town. */
  startRide(x: number, y: number, z: number, yaw: number): void {
    this.cancel();
    this.refresh();
    if (!this.kit) this.build();
    this.track.reset(x, y, z, yaw, this.world);
    this.setLook(PARKED_POSE);
    this.next('settle');
    this.next('ride');
    this.ridden!.group.visible = true;
    this.ride(0, IDLE);
  }

  private begin(slot: Slot): void {
    const traveler = this.host.traveler;
    const player = traveler.group;
    this.key = slot.key;
    this.homeMoved = this.moved.has(slot.key);
    this.home.x = slot.x;
    this.home.y = slot.y;
    this.home.z = slot.z;
    this.home.yaw = slot.yaw;
    const t = this.track;
    t.reset(slot.x, slot.y, slot.z, slot.yaw, this.world);
    this.setLook(PARKED_POSE);
    this.lean = 0;
    this.footDown = 1;
    this.effort = 0;
    this.leaving = false;
    this.cues = 0;
    this.drawBike(t.x, t.rear, t.front, t.z, t.yaw);
    if (this.ridden) this.ridden.group.visible = true;
    // Out of the parked draw on the same frame the ridden one takes its place.
    this.refresh();
    this.from.copy(player.position);
    this.fromTurn.copy(player.quaternion);
    const sx = frameX(t.x, t.yaw, MOUNT_STAND.x, MOUNT_STAND.z);
    const sz = frameZ(t.z, t.yaw, MOUNT_STAND.x, MOUNT_STAND.z);
    this.walkTime = walkUpTime(Math.hypot(sx - player.position.x, sz - player.position.z));
    traveler.clearAction();
    traveler.setAirborne(false);
    traveler.setRig(null);
    this.stage = 'walk';
    this.clock = 0;
  }

  /** The last steps to the saddle's side, turning to face the way it points. */
  private walkUp(dt: number): void {
    const traveler = this.host.traveler;
    const player = traveler.group;
    const k = smooth(0, this.walkTime, this.clock);
    this.frame(0);
    this.at.set(MOUNT_STAND.x, MOUNT_STAND.y, MOUNT_STAND.z).applyQuaternion(this.qBike).add(this.bikeOrigin());
    player.position.lerpVectors(this.from, this.at, k);
    player.quaternion.slerpQuaternions(this.fromTurn, this.qBike, k);
    traveler.update(dt, this.clock < this.walkTime ? 1 : 0, false, this.host.time());
    if (this.clock >= this.walkTime) this.next('grab');
  }

  /** Both hands to the grips, straightening the bars. */
  private grab(dt: number): void {
    const u = this.clock / MOUNT.grab;
    const steer = lerp(PARKED_STEER, 0, smooth(0.25, 1, u));
    this.look.steer = steer;
    standingPose(steer, 0, 0, 0, 0, this.pose);
    this.ridden?.pose(this.look);
    this.pose3(0, smooth(0, 0.7, u), dt, 0);
    if (u >= 1) this.next('lift');
  }

  /** Rolled forward off its stand, leant a little toward him, his feet shuffling after it. */
  private lift(dt: number): void {
    const u = this.clock / MOUNT.lift;
    const k = smooth(0, 1, u);
    this.drawRolled(k);
    const look = this.look;
    look.stand = smooth(0.15, 0.75, u);
    look.steer = 0;
    this.lean = HELD_LEAN * k;
    look.roll = this.lean;
    look.wheel = this.wheelFrom + this.rolled * k / BIKE.wheelRadius;
    if (u >= 0.5 && !(this.cues & 1)) {
      this.cues |= 1;
      this.host.sound('stand', 0.8);
    }
    standingPose(0, this.lean, this.rolled * k, smooth(0.3, 0.65, u), smooth(0.55, 0.95, u), this.pose);
    this.ridden?.pose(look);
    this.pose3(0, 1, dt, 0);
    if (u >= 1) this.next('swing');
  }

  /** The right leg up behind him, over the carrier, and down onto its pedal. */
  private swingOver(dt: number): void {
    const u = this.clock / MOUNT.swing;
    swingPose(Math.min(1, u), PUSH_CRANK, 0, this.footGround, this.pose, this.swing);
    const look = this.look;
    look.crank = PUSH_CRANK;
    look.steer = 0;
    look.roll = this.swing.bike;
    look.stand = 1;
    this.pedalPitch[0] = soleAngle(this.pose, 0) * smooth(0.85, 1, u);
    this.pedalPitch[1] = 0;
    look.pedals = this.pedalPitch;
    this.lean = this.swing.bike;
    this.ridden?.pose(look);
    this.pose3(this.swing.rider, 1, dt, 0);
    if (u >= 1) this.next('settle');
  }

  /** A frame on the saddle: the ride's physics, the tyres on the ground, the body on the bicycle. */
  private ride(dt: number, input: Readonly<BikeInput>): void {
    const body = this.body;
    const track = this.track;
    const control = this.control;
    control.pedal = this.leaving ? 0 : input.pedal;
    // Stopping to get off brakes to a stop and no further: held at a stop, the brake would paddle it backwards.
    control.brake = this.leaving ? body.speed > 0.05 ? 1 : 0 : input.brake;
    control.steer = input.steer;
    control.sprint = !this.leaving && input.sprint;
    control.handbrake = input.handbrake === true;
    body.restCrank = Math.abs(body.speed) < REST_SPEED ? PUSH_CRANK : null;
    body.step(dt, control, track.slope);
    const before = body.speed;
    const pace = track.move(body.speed * dt, body.yaw, body.speed, this.world);
    track.hit?.impact?.(track.x, track.z, track.impactSpeed);
    body.yaw = track.yaw;
    body.commit(track.x - body.x, track.z - body.z, dt);
    if (body.speed > 0) body.speed = Math.min(body.speed, Math.max(0, pace));
    else if (body.speed < 0) body.speed = Math.max(body.speed, Math.min(0, pace));
    if (body.bumped) this.host.sound('thump', clamp01(Math.abs(before) / 5));
    this.note(track.stopped, control.pedal > 0.02 || control.brake > 0.5);
    const impact = Math.max(this.rearWheel.follow(track.rear, body.speed, dt), this.frontWheel.follow(track.front, body.speed, dt));
    if (impact > THUMP_IMPACT) this.host.sound('thump', clamp01(impact / 4));
    else if (track.bump > THUMP_BUMP) this.host.sound('thump', clamp01(track.bump * 3));
    const v = body.speed;
    const stopped = this.leaving || v < -0.05 || (v < STOP_SPEED && control.pedal < 0.02);
    this.footDown = approach(this.footDown, stopped ? 1 : 0, dt / FOOT_TIME);
    this.effort += (control.pedal * (control.sprint ? 1 : 0.45) - this.effort) * (1 - Math.exp(-4 * dt));
    this.lean = lerp(body.lean, SEAT_ROLL, this.footDown);
    this.drawBike(track.x, this.rearWheel.y, this.frontWheel.y, track.z, track.yaw);
    if (this.footDown > 0) this.footGround = this.groundUnderFoot(this.bx, this.bz, this.byaw, this.by);
    const rider = this.rider;
    rider.crank = body.crank;
    rider.steer = body.steer;
    rider.effort = this.effort;
    rider.footDown = this.footDown;
    rider.roll = this.lean;
    rider.footGround = this.footGround;
    riderPose(rider, this.pose);
    const look = this.look;
    look.wheel = body.wheel;
    look.crank = body.crank;
    look.steer = body.steer;
    look.roll = this.lean;
    look.stand = 1;
    this.pedalPitch[0] = soleAngle(this.pose, 0);
    this.pedalPitch[1] = lerp(soleAngle(this.pose, 1), 0, this.footDown);
    look.pedals = this.pedalPitch;
    this.ridden?.pose(look);
    this.pose3(this.lean, 1, dt, 0);
    if (this.leaving && Math.abs(body.speed) < LEAVE_SPEED && this.footDown >= 1) this.tryToGetOff();
  }

  /** Says once in a while why the bicycle will go no further, when he keeps trying. */
  private note(stop: RideStop | null, trying: boolean): void {
    if (!stop || stop === 'wall' || !trying || Math.abs(this.body.speed) > 0.5 || this.elapsed - this.noteAt < NOTE_GAP) return;
    this.noteAt = this.elapsed;
    if (stop === 'steps') this.host.message('bike-steps', 'Too many steps to ride up here. Find another way or get off.');
    else this.host.message('bike-edge', 'The ground drops away here. Turn back or get off.');
  }

  /** Stopped with a foot down: off, if the bicycle can stand here and there is room to step off beside it. */
  private tryToGetOff(): void {
    const track = this.track;
    if (!track.level) {
      this.leaving = false;
      this.host.message('bike-level', 'The stand needs level ground. Ride on a little and try again.');
      return;
    }
    // Pulled back up onto its stand, as far as there is room behind it, if it is still level there.
    this.save(this.saved);
    track.move(-ROLL_OFF, track.yaw, -ROLL_PACE, this.world);
    if (!track.level) this.restore(this.saved);
    this.save(this.rollTo);
    this.restore(this.saved);
    const to = this.rollTo;
    const ground = bracketGround(to.rear, to.front);
    parkedBoxes(to.x, ground, to.z, to.yaw, this.ownBoxes);
    const solids = this.host.solids(to.x, to.z);
    let out = -1;
    for (let i = 0; i < STEP_OUTS.length && out < 0; i++) {
      const left = STEP_OUTS[i];
      const x = frameX(to.x, to.yaw, left, MOUNT_STAND.z);
      const z = frameZ(to.z, to.yaw, left, MOUNT_STAND.z);
      if (this.insideOwn(x, z)) continue;
      const body = footing(x, z, ground, solids, this.blockerList);
      if (body === null) continue;
      out = left;
      this.standBody = body;
    }
    if (out < 0) {
      this.leaving = false;
      this.host.message('bike-room', 'No room to step off on the left here. Ride on a little and try again.');
      return;
    }
    this.stepOut = out;
    this.startCrank = this.body.crank;
    this.startSteer = this.body.steer;
    this.body.speed = 0;
    this.next('unswing');
  }

  /** The right leg back over the carrier, the bars straightening and the pedals coming round to rest. */
  private swingBack(dt: number): void {
    const u = this.clock / DISMOUNT.swing;
    const crank = this.startCrank + wrap(PUSH_CRANK - this.startCrank) * smooth(0, 0.6, u);
    const steer = lerp(this.startSteer, 0, smooth(0, 0.6, u));
    swingPose(Math.max(0, 1 - u), crank, steer, this.footGround, this.pose, this.swing);
    const look = this.look;
    look.crank = crank;
    look.steer = steer;
    look.roll = this.swing.bike;
    look.stand = 1;
    this.pedalPitch[0] = soleAngle(this.pose, 0) * (1 - smooth(0, 0.15, u));
    this.pedalPitch[1] = 0;
    look.pedals = this.pedalPitch;
    this.lean = this.swing.bike;
    this.ridden?.pose(look);
    this.pose3(this.swing.rider, 1, dt, 0);
    if (u >= 1) this.next('stand');
  }

  /** Pulled back and up onto its stand with a clack, the bars left turned the way it was found. */
  private standUp(dt: number): void {
    const u = this.clock / DISMOUNT.stand;
    const k = smooth(0.1, 0.8, u);
    this.drawRolled(k);
    const look = this.look;
    look.stand = 1 - smooth(0.2, 0.75, u);
    look.crank = PUSH_CRANK;
    look.pedals = null;
    look.wheel = this.wheelFrom + this.rolled * k / BIKE.wheelRadius;
    this.lean = HELD_LEAN * (1 - smooth(0.3, 1, u));
    look.roll = this.lean;
    look.steer = PARKED_STEER * smooth(0.35, 1, u);
    if (u >= 0.6 && !(this.cues & 2)) {
      this.cues |= 2;
      this.host.sound('stand', 0.9);
    }
    standingPose(look.steer, this.lean, this.rolled * k, smooth(0.25, 0.6, u), smooth(0.5, 0.9, u), this.pose);
    this.ridden?.pose(look);
    this.pose3(0, 1, dt, 0);
    if (u >= 1) this.next('release');
  }

  /** Hands off the bars and a step out to the left, and he is on foot again. */
  private letGo(dt: number): void {
    const u = this.clock / DISMOUNT.release;
    const k = smooth(0, 1, u);
    const t = this.track;
    const rise = (this.standBody - FOOT_OFFSET - t.ground) * k;
    this.pose3(0, 1 - smooth(0, 0.7, u), dt, u < 0.85 ? 0.7 : 0, lerp(MOUNT_STAND.x, this.stepOut, k), rise);
    if (u < 1) return;
    if (this.key !== null) this.park(this.key, t.x, t.ground, t.z, t.yaw);
    const x = frameX(t.x, t.yaw, this.stepOut, MOUNT_STAND.z);
    const z = frameZ(t.z, t.yaw, this.stepOut, MOUNT_STAND.z);
    this.host.traveler.setRig(null);
    if (this.ridden) this.ridden.group.visible = false;
    this.key = null;
    this.stage = 'none';
    this.leaving = false;
    // Back in the parked draw on the same frame the ridden one is hidden.
    this.refresh();
    this.host.stand(x, this.standBody, z, t.yaw);
  }

  /**
   * Places the traveller in the bicycle's frame, rolled `roll` about its ground line, holding the rig's pose at
   * `weight`; `moving` walks his legs. His root is the pose's, or `left` of the bicycle and `rise` up to step off it.
   */
  private pose3(roll: number, weight: number, dt: number, moving: number, left?: number, rise = 0): void {
    const traveler = this.host.traveler;
    const player = traveler.group;
    const pose = this.pose;
    this.frame(roll);
    player.quaternion.multiplyQuaternions(this.qBike, this.qRoll);
    if (left === undefined) player.position.set(pose.rootX, pose.rootY, pose.rootZ);
    else player.position.set(left, MOUNT_STAND.y + rise, MOUNT_STAND.z);
    player.position.applyQuaternion(player.quaternion).add(this.bikeOrigin());
    traveler.setRig(weight > 0 ? pose : null, weight);
    traveler.update(dt, moving, false, this.host.time());
  }

  /** The bicycle's turn and pitch into `qBike`, and a roll about its ground line into `qRoll`. */
  private frame(roll: number): void {
    this.qBike.setFromEuler(this.euler.set(-this.bpitch, this.byaw, 0, 'YXZ'));
    this.qRoll.setFromAxisAngle(Z_AXIS, -roll);
  }

  private bikeOrigin(): THREE.Vector3 {
    return this.origin.set(this.bx, this.by, this.bz);
  }

  /** Stands the drawn bicycle with its tyres on `rear` and `front`, its bottom bracket over (x, z). */
  private drawBike(x: number, rear: number, front: number, z: number, yaw: number): void {
    this.bx = x;
    this.bz = z;
    this.byaw = yaw;
    this.by = bracketGround(rear, front);
    this.bpitch = Math.atan2(front - rear, BIKE.wheelbase);
    this.ridden?.place(this.bx, this.by, this.bz, yaw, this.bpitch);
  }

  /** The bicycle `k` of the way from where a roll off or onto its stand starts to where it ends. */
  private drawRolled(k: number): void {
    const a = this.rollFrom;
    const b = this.rollTo;
    this.drawBike(lerp(a.x, b.x, k), lerp(a.rear, b.rear, k), lerp(a.front, b.front, k), lerp(a.z, b.z, k), a.yaw + wrap(b.yaw - a.yaw) * k);
  }

  /** How far the ground under a planted left foot is above the ground under the bottom bracket, as far as a leg reaches. */
  private groundUnderFoot(x: number, z: number, yaw: number, base: number): number {
    const fx = frameX(x, yaw, FOOT_OUT, FOOT_BACK);
    const fz = frameZ(z, yaw, FOOT_OUT, FOOT_BACK);
    return clamp(wheelGround(fx, fz, base, this.host.solids(fx, fz)) - base, -0.2, 0.2);
  }

  private insideOwn(x: number, z: number): boolean {
    for (const part of this.ownBoxes) if (insideSolid(x, z, part, PLAYER_RADIUS)) return true;
    return false;
  }

  private save(out: Roll): void {
    const t = this.track;
    out.x = t.x;
    out.z = t.z;
    out.yaw = t.yaw;
    out.rear = t.rear;
    out.front = t.front;
  }

  private restore(from: Readonly<Roll>): void {
    const t = this.track;
    t.x = from.x;
    t.z = from.z;
    t.yaw = from.yaw;
    t.rear = from.rear;
    t.front = from.front;
    t.bump = 0;
    t.stopped = null;
  }

  private setLook(pose: Readonly<BicyclePose>): void {
    const look = this.look;
    look.wheel = pose.wheel;
    look.crank = pose.crank;
    look.steer = pose.steer;
    look.roll = pose.roll;
    look.stand = pose.stand;
    look.pedals = pose.pedals;
    this.ridden?.pose(look);
  }

  private park(key: number, x: number, y: number, z: number, yaw: number): void {
    const place = this.moved.get(key);
    if (!place) {
      this.moved.set(key, { x, y, z, yaw });
      return;
    }
    place.x = x;
    place.y = y;
    place.z = z;
    place.yaw = yaw;
  }

  /** The parked bicycle he could get on from where he stands: beside it on its left, at its level. */
  private reachable(): Slot | null {
    if (!this.kit) return null;
    const p = this.host.traveler.group.position;
    const feet = p.y - FOOT_OFFSET;
    let best: Slot | null = null;
    let gap = Infinity;
    for (let i = 0; i < this.used; i++) {
      const slot = this.slots[i];
      if (Math.abs(feet - slot.y) > HEIGHT_GAP || !mountable(p.x, p.z, slot.x, slot.z, slot.yaw)) continue;
      const next = Math.hypot(
        frameX(slot.x, slot.yaw, MOUNT_STAND.x, MOUNT_STAND.z) - p.x,
        frameZ(slot.z, slot.yaw, MOUNT_STAND.x, MOUNT_STAND.z) - p.z,
      );
      if (next < gap) {
        best = slot;
        gap = next;
      }
    }
    return best;
  }

  /** Whether he stands beside a parked bicycle on its right, the side nobody gets on from. */
  private wrongSide(): boolean {
    if (!this.kit) return false;
    const p = this.host.traveler.group.position;
    const feet = p.y - FOOT_OFFSET;
    for (let i = 0; i < this.used; i++) {
      const slot = this.slots[i];
      if (Math.abs(feet - slot.y) > HEIGHT_GAP) continue;
      const s = Math.sin(slot.yaw);
      const c = Math.cos(slot.yaw);
      const dx = p.x - slot.x;
      const dz = p.z - slot.z;
      const along = dx * s + dz * c;
      const left = dx * c - dz * s;
      if (left < -0.15 && Math.abs(along) < 1.3 && Math.hypot(-left - MOUNT_STAND.x, along - MOUNT_STAND.z) < 1.3) return true;
    }
    return false;
  }

  /** Picks the parked bicycles nearest the traveller, draws them and makes them solid; the ridden one is left out. */
  private refresh(): void {
    const p = this.host.traveler.group.position;
    this.refreshX = p.x;
    this.refreshZ = p.z;
    this.sinceRefresh = 0;
    this.dirty = false;
    this.used = 0;
    this.nearest = Infinity;
    const spots = this.host.spots(p.z, SPOT_RANGE, this.found);
    for (let i = 0; i < spots.length; i++) {
      const key = spotKey(spots[i]);
      if (key !== this.key && !this.moved.has(key)) this.consider(key, spots[i]);
    }
    this.found.length = 0;
    this.moved.forEach(this.considerMoved);
    const list = this.blockerList;
    list.length = 0;
    let changed = this.used !== this.shownCount;
    for (let i = 0; i < this.used; i++) {
      const slot = this.slots[i];
      const three = this.boxes[i];
      parkedBoxes(slot.x, slot.y, slot.z, slot.yaw, three);
      list.push(three[0], three[1], three[2]);
      const k = i * 4;
      if (this.shown[k] !== slot.x || this.shown[k + 1] !== slot.y || this.shown[k + 2] !== slot.z || this.shown[k + 3] !== slot.yaw) changed = true;
      this.shown[k] = slot.x;
      this.shown[k + 1] = slot.y;
      this.shown[k + 2] = slot.z;
      this.shown[k + 3] = slot.yaw;
    }
    this.shownCount = this.used;
    if (!changed) return;
    this.version++;
    this.draw();
  }

  /** Keeps a bicycle if it is among the nearest to where the list was last looked over, in order of distance. */
  private consider(key: number, place: Readonly<Place>): void {
    const distance = Math.hypot(place.x - this.refreshX, place.z - this.refreshZ);
    if (distance < this.nearest) this.nearest = distance;
    if (distance > SHOW_RANGE) return;
    let index = this.used;
    while (index > 0 && this.slots[index - 1].distance > distance) index--;
    if (index >= CAPACITY) return;
    const last = Math.min(this.used, CAPACITY - 1);
    const slot = this.slots[last];
    for (let i = last; i > index; i--) this.slots[i] = this.slots[i - 1];
    this.slots[index] = slot;
    slot.key = key;
    slot.x = place.x;
    slot.y = place.y;
    slot.z = place.z;
    slot.yaw = place.yaw;
    slot.distance = distance;
    if (this.used < CAPACITY) this.used++;
  }

  private draw(): void {
    const parked = this.parked;
    if (!parked) return;
    parked.clear();
    for (let i = 0; i < this.used; i++) {
      const slot = this.slots[i];
      parked.add(slot.x, slot.y, slot.z, slot.yaw);
    }
    parked.commit();
  }

  private build(): void {
    const kit = new BikeKit();
    const parked = new ParkedBicycles(kit, CAPACITY);
    const ridden = new Bicycle(kit);
    ridden.group.visible = false;
    this.host.scene.add(parked.mesh, ridden.group);
    this.kit = kit;
    this.parked = parked;
    this.ridden = ridden;
    this.draw();
    // Both of the bicycle's draws, instanced and single, are compiled before either is first seen.
    this.host.prewarm(parked.mesh);
    this.host.prewarm(ridden.group);
  }

  private release(): void {
    this.ridden?.dispose();
    this.parked?.dispose();
    this.kit?.dispose();
    this.ridden = null;
    this.parked = null;
    this.kit = null;
    this.idle = 0;
  }
}
