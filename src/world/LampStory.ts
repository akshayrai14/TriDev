import * as THREE from 'three';
import type { EffectKind } from './audio';
import {
  burstFlash, CARPET, CarpetBody, carpetFly, carpetLift, carpetUnroll, RUB, rubStroke, rubTimeScale, smokeRate, swirlAmount,
} from './carpetMath';
import type { CarpetFlight, CarpetInput } from './carpetMath';
import { edgeFloor, edgeGround, inEdgeLands } from './edgeMath';
import type { GaliLampSpot } from './galiMath';
import type { MaterialMaps } from './geometry';
import { insideSolid, ROUTE_LENGTH, shoreX } from './ghatMath';
import type { Solid } from './ghatMath';
import { FOOT_OFFSET, isDryLand, landHeight, SAND_INLAND_LIMIT } from './landMath';
import type { Magic } from './Magic';
import { CARPET_DECK, MagicCarpet, OilLamp } from './MagicCarpet';
import type { StingerId } from './music';
import type { StoryKey, StoryOffer, StoryPanel } from './story';
import { riverBed } from './swimMath';
import { CHANGE, changeGlow, changeLift, changeSpin } from './Transformation';
import type { Traveler } from './Traveler';
import { sandEdge, WATER_LEVEL } from './waterMath';

/** Where the lamp story stands: in its niche, in the hand, being rubbed, or up on the carpet. */
export type LampStage = 'niche' | 'take' | 'held' | 'return' | 'rub' | 'flight' | 'landing' | 'dismount';

export interface LampHost {
  readonly scene: THREE.Scene;
  readonly traveler: Traveler;
  carpetMaps(): MaterialMaps;
  /** The shared particle pool, made on first use. */
  magic(): Magic;
  /** The niche in the lanes where the lamp waits, once the lanes exist. */
  spot(): GaliLampSpot | null;
  /** The solids near a point, as the world keeps them; read-only. */
  solids(x: number, z: number): readonly Solid[];
  /** Compiles an object's shaders before its first frame on screen. */
  prewarm(object: THREE.Object3D): void;
  /** Sets the traveller down on foot; `y` is the body's height, the feet plus the foot offset. */
  stand(x: number, y: number, z: number, yaw: number): void;
  /** Changes him back into his travelling clothes, in the light. */
  home(): void;
  message(key: string, text: string): void;
  sound(kind: EffectKind, strength?: number): void;
  sting(id: StingerId, strength?: number): void;
  /** The world clock, for breathing and cloth. */
  time(): number;
}

const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);
const ACROSS = new THREE.Vector3(1, 0, 0);
const TURQUOISE = '#48c9d0';
const GOLD = '#ffd98a';
/** The lamp's handle ring above its foot, which is the holder's origin. */
const HANDLE = 0.093;
/** The carpet's half length and width. */
const HALF_LENGTH = 1.15;
const HALF_WIDTH = 0.75;
/** The rolled-up bundle's centre in the carpet's frame, before it opens. */
const ROLL = new THREE.Vector3(0, 0.305, -1.15);
/** How high the carpet waits over the ground. */
const HOVER = 0.3;
/** The carpet's centre ahead of where the lamp is rubbed; its rider stands a little behind the middle. */
const CARPET_AHEAD = 2.75;
const RIDER_BACK = 0.25;
const RIDER_AT = CARPET_AHEAD - RIDER_BACK;
/** The change of costume starts so that its swap lands on the flash of the burst. */
const CHANGE_AT = RUB.burst - CHANGE.swap;
const CHANGE_DONE = CHANGE_AT + CHANGE.end;
/** The carpet eases forward over the last of the lift, reaching cruising speed as the flight begins. */
const LAUNCH = 0.6;
const TAKE = 0.95;
const PUT_BACK = 0.8;
/** Taking the lamp: the last step to the niche, then the hand closes on it. */
const SLIDE = 0.35;
const REACHED = 0.6;
/** Putting it back: the hand opens, and the lamp is in its niche. */
const LET_GO = 0.2;
const LET_GO_DONE = 0.55;
/** A summoned lamp grows to full size in the hand over this long. */
const APPEAR = 0.5;
/** Where a prop sits in the right hand, in the forearm's frame. */
const GRIP = new THREE.Vector3(0, -0.222, 0.03);
const DISMOUNT = 3.3;
const NEAR = 1.1;
const BUILD_RANGE = 60;
const DROP_RANGE = 150;
const LAND_BRAKE = 3.2;
const LAND_POINTS: readonly (readonly [number, number])[] = [[0, 0], [1.1, 0], [-1.1, 0], [0, 0.7], [0, -0.7]];
const STEP_OFF: readonly (readonly [number, number])[] = [[1.65, 0], [0, 1.25], [0, -1.25], [-1.65, 0]];
/** The peaks of the three strokes of the rub, and how quickly the free hand comes to the lamp. */
const STROKES = [0, 1, 2].map((k) => RUB.rub + (RUB.glint - RUB.rub) * (k + 0.5) / 3);
const RUB_IN = 0.15;

type Offset = readonly [number, number, number];
/**
 * Camera offsets for each beat of the rub, ahead, right and up of where it happens, best first. The last few of each
 * suit a narrow lane: down the clear stretch the carpet needs ahead, close behind, or craned high above the walls.
 */
const LAMP_SHOTS: readonly Offset[] = [[1.3, 0.8, 1.5], [1.3, -0.8, 1.5], [1.5, 0, 1.55], [0.9, 1.1, 1.3], [0.9, -1.1, 1.3], [1.2, 0.4, 1.45], [1.2, -0.4, 1.45]];
const WIDE_SHOTS: readonly Offset[] = [
  [-2.6, 1.5, 1.9], [-2.6, -1.5, 1.9], [-3.2, 0, 2.3], [-1.6, 2.2, 1.6], [-1.6, -2.2, 1.6], [1.2, 2.4, 1.7], [1.2, -2.4, 1.7],
  [3.9, 0.3, 1.9], [3.9, -0.3, 1.9], [-1.9, 0.25, 2.1], [-1.9, -0.25, 2.1], [-0.9, 0, 5.2],
];
/** The change is watched in a slow orbit: where it starts round from his face, its radius, its sweep and its height. */
const ORBITS: readonly (readonly [number, number, number, number])[] = [
  [0.55, 3.1, 0.85, 1.35], [-0.55, 3.1, -0.85, 1.35], [1.1, 3.1, 0.85, 1.35], [-1.1, 3.1, -0.85, 1.35],
  [0.25, 3.1, 0.85, 1.35], [-0.25, 3.1, -0.85, 1.35], [1.9, 3.1, 0.85, 1.35], [-1.9, 3.1, -0.85, 1.35],
  [0.1, 2.9, 0.22, 1.45], [-0.1, 2.9, -0.22, 1.45], [0.2, 1.3, 0.7, 4.6], [-0.2, 1.3, -0.7, 4.6],
];
const UNROLL_SHOTS: readonly Offset[] = [
  [2.9, 3, 1.7], [2.9, -3, 1.7], [-1.8, 1.3, 2], [-1.8, -1.3, 2], [6.2, 0.6, 2.2], [6.2, -0.6, 2.2], [-2.6, 0, 2.6],
  [-1.5, 0.25, 2.2], [-1.5, -0.25, 2.2], [4.05, 0.3, 1.9], [4.05, -0.3, 1.9], [0.6, 0, 6.2],
];
const LIFT_SHOTS: readonly Offset[] = [
  [-1.6, 1.8, 1], [-1.6, -1.8, 1], [-2.4, 0, 1.2], [4.8, 1.6, 1], [4.8, -1.6, 1], [0.6, 2.4, 0.9], [0.6, -2.4, 0.9],
  [-1.7, 0.3, 1.1], [-1.7, -0.3, 1.1], [-0.4, 0, 3.4],
];
/** Everything within this of the rub that could stand between the camera and the figure. */
const FILM_REACH = 12;
/** About where the spout is, ahead and up of his feet, as the smoke starts; and his face, which the tumbling roll must not hide. */
const SPOUT_AHEAD = 0.45;
const SPOUT_UP = 1.12;
const FACE_UP = 1.55;
const ROLL_SAMPLES = 8;
const SEGMENTS: readonly (readonly [number, number])[] = [[0, RUB.smoke], [RUB.smoke, CHANGE_AT], [CHANGE_AT, CHANGE_DONE], [CHANGE_DONE, RUB.lift], [RUB.lift, RUB.flight]];

const HELD_KEYS: readonly StoryKey[] = [{ keys: ['T'], label: 'Rub the lamp' }];
const HELD_NEAR_KEYS: readonly StoryKey[] = [...HELD_KEYS, { keys: ['E'], label: 'Put it back' }];
const FLIGHT_KEYS: readonly StoryKey[] = [
  { keys: ['W', 'S'], label: 'Faster / slower' },
  { keys: ['←', '→'], label: 'Turn' },
  { keys: ['↑', '↓'], label: 'Climb / descend' },
  { keys: ['E'], label: 'Land' },
];
const NO_KEYS: readonly StoryKey[] = [];

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const ramp = (from: number, to: number, value: number) => clamp01((value - from) / (to - from));
const smooth = (from: number, to: number, value: number) => {
  const t = ramp(from, to, value);
  return t * t * (3 - 2 * t);
};
const smoother = (from: number, to: number, value: number) => {
  const t = ramp(from, to, value);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const angleDelta = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
/** The river's surface or the ground under (x, z), out over the Ring Road, the forest floor and the streams too. */
const groundUnder = (x: number, z: number) => Math.max(inEdgeLands(x, z) ? edgeGround(x, z) : riverBed(x, z), WATER_LEVEL);

/**
 * The lamp in the lanes. It glints in a wall niche; E takes it, T rubs it. The world slows almost
 * to a stop as turquoise smoke pours from the spout, the traveller turns into a prince of the lanes
 * inside the flash, and a rolled carpet tumbles out of the smoke, opens in the air and waits for
 * him. He steps aboard and it lifts him over the rooftops. E over flat ground or a flat roof sets
 * it down; it rolls itself up and slips back into the lamp. The carpet is made when the lamp is
 * first taken and everything is let go when the traveller is far from the niche.
 */
export class LampStory {
  private stage: LampStage = 'niche';
  private clock = 0;
  private cloth = 0;
  private twinkle = 0;
  private cues = 0;
  private posing = false;
  /** How far a summoned lamp has grown in the hand, 0..1. */
  private appear = 1;
  private site: GaliLampSpot | null = null;
  private lamp: OilLamp | null = null;
  private holder: THREE.Group | null = null;
  private carpet: MagicCarpet | null = null;
  private readonly body = new CarpetBody();
  private readonly fly: CarpetFlight = { x: 0, y: 0, z: 0, spin: 0 };
  // The niche, and the spot in the lane where a hand reaches it.
  private readonly nicheAt = new THREE.Vector3();
  private readonly nicheTurn = new THREE.Quaternion();
  private readonly stand = new THREE.Vector3();
  private standYaw = 0;
  // Stepping up to the niche, and letting go of the lamp there.
  private readonly from = new THREE.Vector3();
  private fromYaw = 0;
  private readonly dropAt = new THREE.Vector3();
  private readonly dropTurn = new THREE.Quaternion();
  // The rub: where, which way, and how high the carpet waits and rises.
  private readonly start = new THREE.Vector3();
  private rubYaw = 0;
  private startYaw = 0;
  private fx = 0;
  private fz = 1;
  private hoverY = 0;
  private liftY = 0;
  private readonly spoutStart = new THREE.Vector3();
  private readonly carpetAt = new THREE.Vector3();
  private smokeDue = 0;
  private swirlDue = 0;
  private trailDue = 0;
  // The flight and the landing.
  private altitude = 0;
  private readonly landAt = new THREE.Vector3();
  private readonly stepFrom = new THREE.Vector3();
  private readonly stepTo = new THREE.Vector3();
  private stepYaw = 0;
  private faceYaw = 0;
  /** How far along the step off the carpet its edge is passed, 0..1. */
  private edgeAt = 0.5;
  // The camera through the rub.
  private segment = -1;
  private shotPick = 0;
  private cutCount = 0;
  // Scratch space, so no frame allocates.
  private readonly gripAt = new THREE.Vector3();
  private readonly gripTurn = new THREE.Quaternion();
  private readonly handAt = new THREE.Vector3();
  private readonly handTurn = new THREE.Quaternion();
  private readonly lampAt = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private readonly lens = new THREE.Vector3();
  private readonly v1 = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();
  private readonly v3 = new THREE.Vector3();
  private readonly q1 = new THREE.Quaternion();
  private readonly q2 = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly ray = new THREE.Ray();
  private readonly box = new THREE.Box3();
  private readonly hitAt = new THREE.Vector3();
  private readonly flyPlan: CarpetFlight = { x: 0, y: 0, z: 0, spin: 0 };
  private readonly rollA = new THREE.Vector3();
  private readonly rollB = new THREE.Vector3();
  /** The walls and roofs around the rub, gathered once as it starts, that the camera must see past. */
  private readonly film: Solid[] = [];

  /** The carpet's floor for the flight: the river, the ground, or anything built up within reach of its edges. */
  private readonly floor = (x: number, z: number) => this.floorAt(x, z, 0.75);
  /** The carpet flies over the lanes, the ghats, the river and the sands, and out over the road, the forest and the streams. */
  private readonly inBounds = (x: number, z: number) => z > -ROUTE_LENGTH - 60 && z < 60
    && x > shoreX(z) - 170 && x < sandEdge(z) + SAND_INLAND_LIMIT - 5;

  constructor(private readonly host: LampHost) {}

  get phase(): LampStage {
    return this.stage;
  }

  /** The lamp is in hand, or on its way into or out of it. */
  get holding(): boolean {
    return this.stage === 'take' || this.stage === 'held' || this.stage === 'return';
  }

  /** From the first rub until he steps off again, the story has the body. */
  get riding(): boolean {
    return this.stage === 'rub' || this.stage === 'flight' || this.stage === 'landing' || this.stage === 'dismount';
  }

  get flying(): boolean {
    return this.stage === 'flight' || this.stage === 'landing';
  }

  /** Moments that play out on their own while the controls wait. */
  get cutscene(): boolean {
    return this.stage === 'take' || this.stage === 'return' || this.stage === 'rub' || this.stage === 'landing' || this.stage === 'dismount';
  }

  /** The rub is told like a film, so the HUD steps aside. */
  get cinematic(): boolean {
    return this.stage === 'rub';
  }

  get timeScale(): number {
    return this.stage === 'rub' ? rubTimeScale(this.clock) : 1;
  }

  /** The carpet's theme plays from the first rub until the lamp is back in hand. */
  get scoring(): boolean {
    return this.riding;
  }

  /** Counts the rub's camera cuts, so the engine can jump the camera instead of swinging it. */
  get cut(): number {
    return this.cutCount;
  }

  /** Which way the story faces: the rub's heading, then the carpet's. */
  get heading(): number {
    return this.stage === 'rub' ? this.rubYaw : this.body.yaw;
  }

  get speed(): number {
    return this.flying ? this.body.speed : 0;
  }

  /** A slow push in on the lamp as it is rubbed, released as the smoke pours out. */
  get zoom(): number {
    if (this.stage !== 'rub') return 1;
    const t = this.clock;
    return 1 - 0.22 * smooth(0.1, 1.2, t) * (1 - smooth(RUB.smoke, RUB.swirl, t));
  }

  get debug() {
    const b = this.body;
    return {
      stage: this.stage, clock: this.clock, built: this.lamp !== null, carpet: this.carpet !== null,
      near: this.lamp !== null && this.near(), rubYaw: this.rubYaw, hoverY: this.hoverY, liftY: this.liftY,
      segment: this.segment, pick: this.shotPick, cut: this.cutCount, altitude: this.altitude,
      outfit: this.host.traveler.outfit, held: this.holder !== null && this.host.traveler.propHeld === this.holder,
      body: { x: b.x, y: b.y, z: b.z, yaw: b.yaw, speed: b.speed, bank: b.bank, pitch: b.pitch },
      stand: { x: this.stand.x, z: this.stand.z, yaw: this.standYaw },
    };
  }

  /** Stepping up to the niche: the legs walk while the body is slid into place. */
  get stepping(): boolean {
    return (this.stage === 'take' || this.stage === 'return') && this.clock < SLIDE
      && Math.hypot(this.from.x - this.stand.x, this.from.z - this.stand.z) > 0.15;
  }

  /** Keeps the lamp made while the traveller is near its niche, and lets it go when far. Call every frame. */
  tick(dt: number): void {
    if (!this.site) this.site = this.host.spot();
    const site = this.site;
    if (!site) return;
    if (this.stage === 'niche') {
      const p = this.host.traveler.group.position;
      const far = Math.hypot(p.x - site.x, p.z - site.z);
      if (!this.lamp && far < BUILD_RANGE) this.build(site);
      else if (this.lamp && far > DROP_RANGE) this.release();
    }
    const lamp = this.lamp;
    if (!lamp) return;
    this.twinkle += dt;
    if (this.appear < 1) {
      this.appear = Math.min(1, this.appear + dt / APPEAR);
      const k = this.appear;
      // A little past full size, then settling, as if it had just landed in the palm.
      lamp.group.scale.setScalar(Math.max(0.05, 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2));
    }
    if (this.stage === 'niche' || this.stage === 'take') {
      const s = Math.sin(this.twinkle * 1.9);
      lamp.setGlint(0.18 + 0.5 * s * s * s * s);
    } else if (this.stage === 'held' || this.stage === 'return') {
      lamp.setGlint(0.1);
    }
  }

  /** E: takes the lamp from its niche, puts it back, or brings the carpet down. True when the lamp story used the key. */
  interact(handsFree: boolean): boolean {
    switch (this.stage) {
      case 'flight':
        this.land();
        return true;
      case 'niche':
        if (!this.lamp || !this.near()) return false;
        if (!handsFree) {
          this.host.message('lamp-hands', 'Your hands are full - put down what you are carrying first.');
          return true;
        }
        this.take();
        return true;
      case 'held':
        if (!this.near()) return false;
        this.putBack();
        return true;
      default:
        return true;
    }
  }

  /** On foot: advances taking and putting back, and holds the arm that carries the lamp. Call before the traveller moves. */
  pose(dt: number, changing: boolean): void {
    const traveler = this.host.traveler;
    if (this.stage === 'take' || this.stage === 'return') {
      this.clock += dt;
      if (this.stage === 'take' && this.clock >= TAKE) {
        this.stage = 'held';
        this.host.message('lamp-held', 'An old brass lamp, warm to the touch. Rub it in the open or return it to its niche.');
      } else if (this.stage === 'return' && this.clock >= PUT_BACK) {
        this.stage = 'niche';
        this.unpose();
        return;
      }
    }
    if (changing) return;
    const t = this.clock;
    switch (this.stage) {
      case 'held':
        if (this.holder && traveler.propHeld !== this.holder) {
          this.stow();
          return;
        }
        traveler.setAction('carry', 'carry', 0, 1);
        break;
      case 'take':
        if (t < REACHED) traveler.setAction('offer', 'offer', 0, ramp(0, 0.25, t));
        else traveler.setAction('offer', 'carry', ramp(REACHED, TAKE, t), 1);
        break;
      case 'return':
        if (t < LET_GO_DONE) traveler.setAction('carry', 'offer', ramp(0, LET_GO, t), 1);
        else traveler.setAction('offer', 'offer', 0, 1 - ramp(LET_GO_DONE, PUT_BACK, t));
        break;
      default:
        this.unpose();
        return;
    }
    this.posing = true;
  }

  /** On foot, after the traveller has moved: keeps the lamp level in the hand, and carries it between hand and niche. */
  place(): void {
    const holder = this.holder;
    if (!holder) return;
    const t = this.clock;
    if (this.stage === 'held') {
      this.levelInHand();
    } else if (this.stage === 'take') {
      this.slide(t);
      if (t < REACHED) {
        this.reachHand();
        const k = smooth(0.25, REACHED, t);
        holder.position.lerpVectors(this.nicheAt, this.handAt, k);
        holder.position.y += 0.12 * Math.sin(Math.PI * k);
        holder.quaternion.slerpQuaternions(this.nicheTurn, this.handTurn, k);
      } else {
        if (this.host.traveler.propHeld !== holder) {
          this.host.traveler.setProp(holder);
          this.host.sound('clink', 0.35);
        }
        this.levelInHand();
      }
    } else if (this.stage === 'return') {
      this.slide(t);
      if (t < LET_GO) {
        this.levelInHand();
        return;
      }
      if (this.host.traveler.propHeld === holder) {
        this.levelInHand();
        holder.getWorldPosition(this.dropAt);
        holder.getWorldQuaternion(this.dropTurn);
        this.host.traveler.setProp(null);
        this.host.scene.add(holder);
      }
      const k = smooth(LET_GO, LET_GO_DONE, t);
      holder.position.lerpVectors(this.dropAt, this.nicheAt, k);
      holder.position.y += 0.12 * Math.sin(Math.PI * k);
      holder.quaternion.slerpQuaternions(this.dropTurn, this.nicheTurn, k);
      if (k >= 1 && !(this.cues & 1)) {
        this.cues |= 1;
        this.host.sound('clink', 0.3);
        this.host.message('lamp-back', 'You set the lamp back in its niche.');
      }
    }
  }

  /** The lamp slips back to its niche in a puff of smoke, as when he swims, rides, or turns into someone else. */
  stow(): void {
    if (!this.holding) return;
    if (this.lamp) {
      this.host.traveler.handPosition(this.v1);
      this.host.magic().smoke(this.v1, UP, 14, TURQUOISE);
    }
    this.toNiche();
    this.stage = 'niche';
    this.unpose();
    this.host.message('lamp-stow', 'The lamp vanishes from your hand in a puff of smoke. It will be back in its niche.');
  }

  /** Puts everything back at once, as when the traveller is sent to another ghat. */
  cancel(): void {
    if (this.carpet && this.carpet.group.parent !== this.host.scene) {
      this.host.scene.add(this.carpet.group);
      this.carpet.lightThreads(0);
      this.carpet.setVisible(false);
    }
    if (this.stage === 'niche') return;
    this.toNiche();
    this.carpet?.setVisible(false);
    this.host.traveler.setGlow(0);
    this.unpose();
    this.film.length = 0;
    this.stage = 'niche';
  }

  dispose(): void {
    this.cancel();
    this.release();
  }

  private build(site: GaliLampSpot): void {
    const lamp = new OilLamp();
    const holder = new THREE.Group();
    holder.name = 'Brass lamp in a lane niche';
    lamp.group.position.y = HANDLE;
    holder.add(lamp.group);
    this.lamp = lamp;
    this.holder = holder;
    // Out of the niche into the lane, and along the wall.
    const nx = Math.sin(site.yaw);
    const nz = Math.cos(site.yaw);
    this.nicheAt.set(site.x - nx * 0.02 - nz * 0.1, site.y + 0.01, site.z - nz * 0.02 + nx * 0.1);
    this.nicheTurn.setFromAxisAngle(UP, site.yaw + Math.PI / 2);
    this.stand.set(site.x + nx * 0.9, 0, site.z + nz * 0.9);
    this.stand.y = landHeight(this.stand.x, this.stand.z);
    this.standYaw = site.yaw + Math.PI;
    holder.position.copy(this.nicheAt);
    holder.quaternion.copy(this.nicheTurn);
    this.host.scene.add(holder);
    this.host.prewarm(holder);
    this.host.traveler.prepare('prince');
    this.host.prewarm(this.host.traveler.group);
  }

  private release(): void {
    this.lamp?.dispose();
    this.holder?.removeFromParent();
    this.carpet?.dispose();
    this.lamp = null;
    this.holder = null;
    this.carpet = null;
  }

  private near(): boolean {
    const p = this.host.traveler.group.position;
    return Math.hypot(p.x - this.stand.x, p.z - this.stand.z) < NEAR
      && Math.abs(p.y - FOOT_OFFSET - this.stand.y) < 0.6;
  }

  private take(): void {
    this.from.copy(this.host.traveler.group.position);
    this.fromYaw = this.facingYaw();
    this.stage = 'take';
    this.clock = 0;
    this.cues = 0;
    this.makeCarpet();
  }

  /** The carpet is made, hidden, the first time the lamp comes to hand, so the rub never waits on it. */
  private makeCarpet(): void {
    if (this.carpet) return;
    const carpet = new MagicCarpet(this.host.carpetMaps());
    carpet.setVisible(false);
    this.host.scene.add(carpet.group);
    this.host.prewarm(carpet.group);
    this.carpet = carpet;
  }

  /** The very same cloth will fly. Keep its fringe flat and dark under the wheel. */
  layOnDeck(frame: THREE.Object3D): MagicCarpet {
    this.makeCarpet();
    const rug = this.carpet!;
    frame.add(rug.group);
    rug.group.position.set(0, 5.018, -7.8);
    rug.group.rotation.set(0, Math.PI / 2, 0);
    rug.group.scale.set(0.91, 1, 1);
    rug.update(0, 1, 0, 0, 0);
    rug.setVisible(true);
    return rug;
  }

  /** Resume an airborne checkpoint without replaying the lamp ritual. */
  launch(x: number, y: number, z: number, yaw: number): void {
    this.makeCarpet();
    this.carpet!.setVisible(true);
    this.body.reset(x, y, z, yaw);
    this.stage = 'flight';
    this.trailDue = this.cloth = 0;
    this.placeFlying(0, 0);
  }

  flyIn(startZ: number, progress: number): void {
    this.body.z = startZ - (1 - progress) * 26;
    this.cloth = progress * 3.8;
    this.placeFlying(0, this.body.hoverBob(this.cloth));
  }

  private putBack(): void {
    this.from.copy(this.host.traveler.group.position);
    this.fromYaw = this.facingYaw();
    this.stage = 'return';
    this.clock = 0;
    this.cues = 0;
  }

  /** Steps the last of the way to the niche and turns to face it. */
  private slide(t: number): void {
    const k = smooth(0, SLIDE, t);
    const player = this.host.traveler.group;
    player.position.x = lerp(this.from.x, this.stand.x, k);
    player.position.z = lerp(this.from.z, this.stand.z, k);
    player.quaternion.setFromAxisAngle(UP, this.fromYaw + angleDelta(this.fromYaw, this.standYaw) * k);
  }

  /** The hand's grip, and where the lamp sits in the world when it hangs level from it, spout ahead. */
  private reachHand(): void {
    this.host.traveler.grip(this.gripAt, this.gripTurn);
    this.handTurn.setFromAxisAngle(UP, this.facingYaw());
    this.handAt.copy(this.gripAt);
    this.handAt.y -= HANDLE;
    this.lampAt.copy(this.gripAt);
  }

  /** Holds the lamp level by its handle, whatever the forearm does; the holder must be in the hand. */
  private levelInHand(): void {
    const holder = this.holder;
    if (!holder) return;
    this.reachHand();
    this.q1.copy(this.gripTurn).invert().multiply(this.handTurn);
    holder.quaternion.copy(this.q1);
    holder.position.set(0, HANDLE, 0).applyQuaternion(this.q1).negate().add(GRIP);
  }

  private toNiche(): void {
    const holder = this.holder;
    if (!holder) return;
    const traveler = this.host.traveler;
    if (traveler.propHeld === holder) traveler.setProp(null);
    this.host.scene.add(holder);
    holder.position.copy(this.nicheAt);
    holder.quaternion.copy(this.nicheTurn);
    holder.visible = true;
  }

  private unpose(): void {
    if (!this.posing) return;
    this.posing = false;
    this.host.traveler.clearAction();
  }

  private facingYaw(): number {
    this.v3.set(0, 0, 1).applyQuaternion(this.host.traveler.group.quaternion);
    return Math.atan2(this.v3.x, this.v3.z);
  }

  /**
   * "aladin" and Enter: wherever he stands, the lamp leaves its niche and comes to his hand in a puff of turquoise
   * smoke, and he rubs it there and then. Where there is no room for the carpet it stays in hand, to be rubbed with T
   * somewhere more open. True when the rub began; the hands must be free and the feet on the ground.
   */
  summon(lookYaw: number): boolean {
    if (this.stage === 'niche') {
      if (!this.site) this.site = this.host.spot();
      if (!this.site) return false;
      if (!this.lamp) this.build(this.site);
      const holder = this.holder;
      const lamp = this.lamp;
      if (!holder || !lamp) return false;
      this.makeCarpet();
      const magic = this.host.magic();
      magic.smoke(this.nicheAt, UP, 8, TURQUOISE);
      holder.visible = true;
      this.host.traveler.setProp(holder);
      this.stage = 'held';
      this.clock = 0;
      this.cues = 0;
      this.posing = true;
      this.host.traveler.setAction('carry', 'carry', 0, 1);
      this.levelInHand();
      // It grows out of the hand from its handle as the smoke clears.
      this.appear = 0;
      lamp.group.scale.setScalar(0.05);
      this.host.traveler.handPosition(this.v1);
      magic.smoke(this.v1, UP, 18, TURQUOISE);
      magic.burst(this.v1, 10, GOLD);
      this.host.sound('clink', 0.5);
    }
    return this.stage === 'held' && this.rub(lookYaw);
  }

  /**
   * T with the lamp in hand: rubs it, if there is open sky and a clear, level stretch ahead for the carpet. Of the ways
   * that have room, the one nearest where the camera looks that can also be filmed without a wall in the way wins.
   */
  rub(lookYaw: number): boolean {
    if (this.stage !== 'held' || !this.holder || !this.carpet) return false;
    const p = this.host.traveler.group.position;
    const feet = p.y - FOOT_OFFSET;
    this.start.set(p.x, feet, p.z);
    this.gatherFilm(p.x, p.z);
    let bestYaw = NaN;
    let bestRoom = -1;
    // The way the camera looks first, then turning a little further each side until somewhere is clear.
    for (let i = 0; i < 24 && bestRoom < 0.98; i++) {
      const turn = i % 2 === 1 ? (i + 1) / 2 : -i / 2;
      const yaw = lookYaw + turn * TAU / 24;
      if (!this.plan(p.x, p.z, feet, yaw)) continue;
      this.rubYaw = yaw;
      const room = this.filmRoom();
      if (room > bestRoom) {
        bestRoom = room;
        bestYaw = yaw;
      }
    }
    if (Number.isNaN(bestYaw)) {
      this.film.length = 0;
      this.host.message('lamp-room', 'The lamp wants open sky and a clear, level stretch of ground ahead. Try a wider lane, a ghat or a flat roof.');
      return false;
    }
    this.plan(p.x, p.z, feet, bestYaw);
    this.rubYaw = Math.atan2(Math.sin(bestYaw), Math.cos(bestYaw));
    this.startYaw = this.facingYaw();
    this.stage = 'rub';
    this.clock = 0;
    this.cues = 0;
    this.smokeDue = this.swirlDue = this.trailDue = 0;
    this.segment = -1;
    this.posing = true;
    this.host.traveler.setAirborne(false);
    return true;
  }

  private gatherFilm(x: number, z: number): void {
    this.film.length = 0;
    for (const solid of this.host.solids(x, z)) {
      const dx = Math.max(solid.minX - x, 0, x - solid.maxX);
      const dz = Math.max(solid.minZ - z, 0, z - solid.maxZ);
      if (dx * dx + dz * dz < FILM_REACH * FILM_REACH) this.film.push(solid);
    }
  }

  /** How well the rub could be filmed facing the planned way: the worst of the smoke, the change and the unrolling. */
  private filmRoom(): number {
    let room = 1;
    for (let segment = 1; segment <= 3 && room > 0; segment++) room = Math.min(room, this.pickShot(segment));
    return room;
  }

  /** While the story has the body: the rub, the flight, the landing and stepping off. `dt` is unslowed time. */
  update(dt: number, input: CarpetInput): void {
    switch (this.stage) {
      case 'rub':
        this.updateRub(dt);
        break;
      case 'flight':
        this.updateFlight(dt, input);
        break;
      case 'landing':
        this.updateLanding(dt);
        break;
      case 'dismount':
        this.updateDismount(dt);
        break;
      default:
        break;
    }
  }

  /** Room for the carpet `yaw`-wards: level footing all along the walk to it and under it, and nothing overhead. */
  private plan(x: number, z: number, feet: number, yaw: number): boolean {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    let lo = feet;
    let hi = feet;
    for (let i = 0; i <= 8; i++) {
      const d = 0.5 + 0.45 * i;
      for (let side = -1; side <= 1; side++) {
        if (side !== 0 && i < 3) continue;
        const sx = x + fx * d - fz * 0.55 * side;
        const sz = z + fz * d + fx * 0.55 * side;
        const ground = this.footing(sx, sz, feet, side === 0 ? 0.3 : 0.2);
        if (!Number.isFinite(ground)) return false;
        lo = Math.min(lo, ground);
        hi = Math.max(hi, ground);
        if (hi - lo > 0.35) return false;
      }
    }
    const cx = x + fx * CARPET_AHEAD;
    const cz = z + fz * CARPET_AHEAD;
    if (!this.inBounds(cx, cz)) return false;
    // The carpet rises clear of the rooftops around before it flies.
    let roofs = hi + 4.5;
    for (const solid of this.host.solids(cx, cz)) {
      const dx = Math.max(solid.minX - cx, 0, cx - solid.maxX);
      const dz = Math.max(solid.minZ - cz, 0, cz - solid.maxZ);
      if (dx * dx + dz * dz < 100) roofs = Math.max(roofs, solid.maxY + 1.4);
    }
    this.fx = fx;
    this.fz = fz;
    this.hoverY = hi + HOVER;
    this.liftY = Math.min(CARPET.ceiling - 1, Math.max(this.hoverY + 1.5, roofs));
    return true;
  }

  /** The standing height at (x, z): the ground, or a low step or roof; NaN over water, or where anything stands taller. */
  private footing(x: number, z: number, feet: number, radius: number): number {
    if (!isDryLand(x, z, radius)) return NaN;
    let ground = landHeight(x, z);
    for (const solid of this.host.solids(x, z)) {
      if (!insideSolid(x, z, solid, radius)) continue;
      if (solid.maxY > feet + 0.3) return NaN;
      ground = Math.max(ground, solid.maxY);
    }
    return ground;
  }

  private once(bit: number, at: number, t: number): boolean {
    if (t < at || (this.cues & bit) !== 0) return false;
    this.cues |= bit;
    return true;
  }

  /** The carpet's height through the rub, before its bob. */
  private carpetHeight(t: number): number {
    return this.hoverY + (this.liftY - this.hoverY) * carpetLift(t) / 4.5;
  }

  /** Over the last of the lift the carpet eases forward, reaching cruising speed as the flight begins. */
  private launchAt(t: number): number {
    const q = clamp01((t - (RUB.flight - LAUNCH)) / LAUNCH);
    return CARPET.cruise * LAUNCH * q * q / 2;
  }

  private updateRub(dt: number): void {
    const traveler = this.host.traveler;
    const lamp = this.lamp;
    const carpet = this.carpet;
    const holder = this.holder;
    if (!lamp || !carpet || !holder) {
      this.cancel();
      return;
    }
    const magic = this.host.magic();
    // The world all but stops; the story itself slows only a little, so the moment stretches without dragging.
    const s = dt * Math.pow(rubTimeScale(this.clock), 0.3);
    const t = (this.clock += s);
    // The cloth moves on story time, which never stalls its shape updates the way the slowed world would.
    this.cloth += s;
    const u = t - CHANGE_AT;
    const P = this.start;
    const fx = this.fx;
    const fz = this.fz;

    for (let k = 0; k < 3; k++) if (this.once(1 << k, STROKES[k], t)) this.host.sound('sail', k === 0 ? 0.12 : 0.25);
    if (this.once(8, RUB.glint, t)) this.host.sting('rub');
    if (this.once(16, RUB.smoke, t)) {
      this.host.sound('whoosh', 0.8);
      lamp.spout(this.spoutStart);
    }
    if (this.once(32, RUB.burst, t)) {
      traveler.setOutfit('prince');
      this.v1.set(P.x, P.y + changeLift(u), P.z);
      magic.burst(this.v1, 80, GOLD);
      this.host.sting('transform');
      this.host.sound('whoosh', 1);
    }
    if (this.once(64, RUB.unroll, t)) this.host.sound('sail', 0.6);
    if (this.once(256, RUB.lift, t)) this.host.sound('whoosh', 0.9);

    // Two hands on the lamp, three strokes; then it is held out to the smoke, the arms open for the change, and he walks aboard.
    if (t < RUB_IN) traveler.setAction('carry', 'rubA', ramp(0, RUB_IN, t), 1);
    else if (t < RUB.glint) traveler.setAction('rubA', 'rubB', rubStroke(t) * ramp(RUB_IN, RUB_IN + 0.15, t), 1);
    else if (u < 0) traveler.setAction('rubA', 'offer', ramp(RUB.glint, RUB.glint + 0.35, t), 1);
    else if (u < 0.4) traveler.setAction('offer', 'balance', ramp(0, 0.4, u), 1);
    else if (u < 1.25) traveler.setAction('balance', 'swan', ramp(0.4, 0.85, u), 1);
    else if (u < CHANGE.end) traveler.setAction('swan', 'carry', ramp(1.25, CHANGE.end, u), 1);
    else if (t < 6) traveler.setAction('carry', 'carry', 0, 1);
    else traveler.setAction('carry', 'surf', ramp(6, 6.6, t), 1);

    const launch = this.launchAt(t);
    const bob = this.body.hoverBob(this.cloth) * smooth(RUB.unroll, RUB.unroll + 0.75, t);
    const carpetY = this.carpetHeight(t) + bob;
    this.carpetAt.set(P.x + fx * (CARPET_AHEAD + launch), carpetY, P.z + fz * (CARPET_AHEAD + launch));

    const along = RIDER_AT * smooth(RUB.step, RUB.aboard, t);
    const walking = t >= RUB.step && t < RUB.aboard;
    let y = P.y + FOOT_OFFSET + changeLift(u);
    if (along > 0) {
      const ground = this.footing(P.x + fx * along, P.z + fz * along, P.y, 0.2);
      const k = smooth(1.35, 1.75, along);
      y = lerp((Number.isFinite(ground) ? ground : P.y) + FOOT_OFFSET, carpetY + CARPET_DECK + FOOT_OFFSET, k) + 0.08 * Math.sin(Math.PI * k);
    }
    const player = traveler.group;
    player.position.set(P.x + fx * (along + launch), y, P.z + fz * (along + launch));
    const face = this.startYaw + angleDelta(this.startYaw, this.rubYaw) * smooth(0, 0.5, t) + changeSpin(u);
    player.quaternion.setFromAxisAngle(UP, face);
    traveler.setGlow(Math.max(changeGlow(u), 0.6 * burstFlash(t)));
    traveler.update(s, walking ? 1 : 0, false, this.host.time());

    if (t < RUB.aboard) {
      this.levelInHand();
    } else if (this.once(128, RUB.aboard, t)) {
      // The lamp goes somewhere safe for the flight, in a puff of its own smoke.
      this.v1.copy(this.gripAt);
      this.v1.y -= 0.7;
      magic.burst(this.v1, 24, TURQUOISE);
      traveler.setProp(null);
      holder.visible = false;
      this.host.sound('clink', 0.5);
    }
    lamp.setGlint((0.25 + 0.75 * ramp(0, RUB.glint, t)) * (1 - ramp(RUB.burst, RUB.burst + 0.8, t)));

    const rate = smokeRate(t);
    if (rate > 0) {
      this.smokeDue += rate * s;
      const n = Math.floor(this.smokeDue);
      if (n > 0) {
        this.smokeDue -= n;
        lamp.spout(this.v1);
        magic.smoke(this.v1, this.v2.set(fx, 0.6, fz), n, TURQUOISE);
      }
    }
    const swirl = swirlAmount(t);
    if (swirl > 0) {
      this.swirlDue += 140 * swirl * s;
      const n = Math.floor(this.swirlDue);
      if (n > 0) {
        this.swirlDue -= n;
        magic.swirl(this.v1.copy(P), 0.75, 1.9, n, TURQUOISE);
      }
    }

    // The rolled carpet tumbles out of the smoke, lands in the air ahead and opens.
    const g = carpet.group;
    if (t < RUB.smoke) {
      carpet.setVisible(false);
    } else if (t < RUB.unroll) {
      carpet.setVisible(true);
      carpetFly(t, this.fly);
      const k = smoother(RUB.smoke, RUB.unroll, t);
      this.v2.set(P.x + fx * (CARPET_AHEAD + ROLL.z), this.hoverY + ROLL.y, P.z + fz * (CARPET_AHEAD + ROLL.z));
      this.v1.lerpVectors(this.spoutStart, this.v2, k);
      this.v1.x -= fz * this.fly.x;
      this.v1.y += 0.9 * Math.sin(Math.PI * k);
      this.v1.z += fx * this.fly.x;
      const size = lerp(0.03, 1, smooth(RUB.smoke, RUB.smoke + 1.1, t));
      this.q1.setFromAxisAngle(UP, this.rubYaw).multiply(this.q2.setFromAxisAngle(ACROSS, this.fly.spin));
      g.quaternion.copy(this.q1);
      g.scale.setScalar(size);
      g.position.copy(this.v1).sub(this.v2.copy(ROLL).multiplyScalar(size).applyQuaternion(this.q1));
      carpet.update(this.cloth, 0, 0, 0);
    } else {
      carpet.setVisible(true);
      g.scale.setScalar(1);
      g.position.copy(this.carpetAt);
      g.quaternion.setFromAxisAngle(UP, this.rubYaw);
      carpet.update(this.cloth, carpetUnroll(t), CARPET.cruise * clamp01((t - (RUB.flight - LAUNCH)) / LAUNCH), 0);
    }

    const segment = t < RUB.smoke ? 0 : t < CHANGE_AT ? 1 : t < CHANGE_DONE ? 2 : t < RUB.lift ? 3 : 4;
    if (segment !== this.segment) {
      this.segment = segment;
      this.pickShot(segment);
      this.cutCount++;
    }
    if (t >= RUB.flight) this.takeOff(bob);
  }

  private takeOff(bob: number): void {
    this.body.reset(this.carpetAt.x, this.carpetAt.y - bob, this.carpetAt.z, this.rubYaw);
    this.stage = 'flight';
    this.film.length = 0;
    this.host.traveler.setGlow(0);
    this.host.message('lamp-flight', 'The carpet is yours to steer. Slow down over a clearing or a flat roof to land.');
  }

  /** The rub is filmed in cuts: the lamp up close, the smoke, a slow orbit of the change, the carpet opening, the lift. */
  shot(position: THREE.Vector3, target: THREE.Vector3): number {
    if (this.stage !== 'rub' || this.segment < 0) return 0;
    this.frame(this.segment, this.shotPick, this.clock, position, target);
    return this.segment === 4 ? 1 - smooth(RUB.flight - LAUNCH, RUB.flight, this.clock) : 1;
  }

  /** Chooses the first way of filming a beat that keeps a clear line to the figure from its start to its end; returns how clear. */
  private pickShot(segment: number): number {
    const count = segment === 0 ? LAMP_SHOTS.length : segment === 1 ? WIDE_SHOTS.length
      : segment === 2 ? ORBITS.length : segment === 3 ? UNROLL_SHOTS.length : LIFT_SHOTS.length;
    const [from, to] = SEGMENTS[segment];
    let best = 0;
    let bestScore = -1;
    for (let pick = 0; pick < count; pick++) {
      let score = 1;
      for (let k = 0; k < 3; k++) {
        this.frame(segment, pick, lerp(from, to, k / 2), this.lens, this.aim);
        score = Math.min(score, this.clearance(this.lens, this.aim));
      }
      if (segment === 1 && score > bestScore) score = Math.min(score, this.rollClear(pick, from, to));
      if (score > bestScore) {
        best = pick;
        bestScore = score;
      }
      if (score >= 0.98) break;
    }
    this.shotPick = best;
    return bestScore;
  }

  /** Where the camera stands and looks for one way of filming a beat of the rub, at story time `t`. */
  private frame(segment: number, pick: number, t: number, position: THREE.Vector3, target: THREE.Vector3): void {
    const P = this.start;
    const fx = this.fx;
    const fz = this.fz;
    let ahead = 0;
    let right = 0;
    let up = 0;
    switch (segment) {
      case 0: {
        const [a, r, h] = LAMP_SHOTS[pick];
        const push = 1 - 0.12 * smooth(0, RUB.smoke, t);
        ahead = a * push;
        right = r * push;
        up = h;
        target.set(P.x + fx * 0.3, P.y + 1.12, P.z + fz * 0.3).lerp(this.lampAt, 0.55);
        break;
      }
      case 1: {
        const [a, r, h] = WIDE_SHOTS[pick];
        // A slow push in towards the smoke, from whichever side of it the camera stands.
        ahead = a + (a < 1.5 ? 0.35 : -0.35) * smooth(RUB.smoke, CHANGE_AT, t);
        right = r;
        up = h;
        target.set(P.x + fx * 1.5, P.y + 1.3, P.z + fz * 1.5);
        break;
      }
      case 2: {
        const lift = changeLift(t - CHANGE_AT);
        const [start, radius, sweep, height] = ORBITS[pick];
        const angle = this.rubYaw + start + sweep * smooth(CHANGE_AT, CHANGE_DONE, t);
        position.set(P.x + Math.sin(angle) * radius, P.y + height + lift, P.z + Math.cos(angle) * radius);
        target.set(P.x, P.y + 1.05 + lift * 0.5, P.z);
        return;
      }
      case 3: {
        const [a, r, h] = UNROLL_SHOTS[pick];
        ahead = a;
        right = r;
        up = h + (this.hoverY - P.y) * 0.5;
        target.set(P.x + fx * 1.8, this.hoverY + 0.75, P.z + fz * 1.8);
        break;
      }
      default: {
        const [a, r, h] = LIFT_SHOTS[pick];
        const height = this.carpetHeight(t);
        const carpet = CARPET_AHEAD + this.launchAt(t);
        ahead = a;
        right = r;
        up = h + Math.min(3, (height - this.hoverY) * 0.3);
        target.set(P.x + fx * carpet, height + 1, P.z + fz * carpet);
        break;
      }
    }
    // Right of a heading is (-cos, sin) of its yaw: (-fz, fx).
    position.set(P.x + fx * ahead - fz * right, P.y + up, P.z + fz * ahead + fx * right);
  }

  /** How well a way of filming the smoke keeps his face in view past the rolled carpet tumbling out of it, 0.4..1. */
  private rollClear(pick: number, from: number, to: number): number {
    let hidden = 0;
    for (let k = 0; k < ROLL_SAMPLES; k++) {
      const t = lerp(from, to, (k + 0.5) / ROLL_SAMPLES);
      this.frame(1, pick, t, this.lens, this.aim);
      if (this.rollHides(this.lens, t)) hidden++;
    }
    return 1 - 0.6 * hidden / ROLL_SAMPLES;
  }

  /** Whether the rolled carpet, on its way out of the smoke at story time `t`, passes between `camera` and his face. */
  private rollHides(camera: THREE.Vector3, t: number): boolean {
    if (t <= RUB.smoke || t >= RUB.unroll) return false;
    const P = this.start;
    const fx = this.fx;
    const fz = this.fz;
    // As the rub itself flies it: from the spout to its place ahead, arcing up, swaying side to side and growing.
    const k = smoother(RUB.smoke, RUB.unroll, t);
    const size = lerp(0.03, 1, smooth(RUB.smoke, RUB.smoke + 1.1, t));
    const side = carpetFly(t, this.flyPlan).x;
    const ahead = lerp(SPOUT_AHEAD, CARPET_AHEAD + ROLL.z, k);
    const x = P.x + fx * ahead - fz * side;
    const z = P.z + fz * ahead + fx * side;
    const y = lerp(P.y + SPOUT_UP, this.hoverY + ROLL.y, k) + 0.9 * Math.sin(Math.PI * k);
    // The roll lies across the way ahead.
    const half = HALF_WIDTH * size;
    this.rollA.set(x - fz * half, y, z + fx * half);
    this.rollB.set(x + fz * half, y, z - fx * half);
    this.ray.origin.set(P.x, P.y + FACE_UP, P.z);
    const reach = this.ray.origin.distanceTo(camera);
    if (reach < 0.01) return false;
    this.ray.direction.subVectors(camera, this.ray.origin).divideScalar(reach);
    const gap = this.ray.distanceSqToSegment(this.rollA, this.rollB, this.hitAt);
    if (this.hitAt.distanceTo(this.ray.origin) > reach) return false;
    const radius = (ROLL.y + 0.15) * size;
    return gap < radius * radius;
  }

  /** How much of the line from the figure to the camera is clear of walls, 0..1; a camera in the ground or the river scores low. */
  private clearance(camera: THREE.Vector3, target: THREE.Vector3): number {
    const length = camera.distanceTo(target);
    if (length < 0.01) return 0;
    this.ray.origin.copy(target);
    this.ray.direction.subVectors(camera, target).divideScalar(length);
    let clear = length;
    for (const solid of this.film) {
      this.box.min.set(solid.minX - 0.15, solid.minY - 0.15, solid.minZ - 0.15);
      this.box.max.set(solid.maxX + 0.15, solid.maxY + 0.15, solid.maxZ + 0.15);
      if (this.box.containsPoint(target)) continue;
      if (this.ray.intersectBox(this.box, this.hitAt)) clear = Math.min(clear, this.hitAt.distanceTo(target));
    }
    const floor = groundUnder(camera.x, camera.z);
    return clear / length * (camera.y < floor + 0.3 ? 0.3 : 1);
  }

  /** The story panel while the lamp is in hand or the carpet is out. */
  status(): StoryPanel | null {
    switch (this.stage) {
      case 'held':
        return {
          kind: 'lamp', eyebrow: 'THE BRASS LAMP', title: 'An old lamp from the lanes',
          status: 'Warm to the touch, and humming faintly.', keys: this.near() ? HELD_NEAR_KEYS : HELD_KEYS,
        };
      case 'rub': {
        const t = this.clock;
        const title = t < RUB.smoke ? 'Rubbing the lamp' : t < RUB.burst ? 'Smoke pours from the spout'
          : t < RUB.unrolled ? 'A carpet opens in the air' : t < RUB.lift ? 'Stepping aboard' : 'Rising over the lanes';
        return { kind: 'lamp', eyebrow: 'THE BRASS LAMP', title, status: '', keys: NO_KEYS };
      }
      case 'flight':
      case 'landing': {
        const cue = this.stage === 'landing' ? '' : this.canLand() ? ' · Clear to land' : ' · Find flat ground';
        return {
          kind: 'carpet', eyebrow: 'FLYING CARPET', title: this.stage === 'landing' ? 'Coming in to land' : 'Over Banaras',
          status: `${Math.round(this.body.speed)} m/s · ${Math.max(0, Math.round(this.altitude))} m up${cue}`,
          keys: this.stage === 'flight' ? FLIGHT_KEYS : NO_KEYS,
        };
      }
      case 'dismount':
        return { kind: 'carpet', eyebrow: 'FLYING CARPET', title: 'Back into the lamp', status: 'The carpet rolls itself up.', keys: NO_KEYS };
      default:
        return null;
    }
  }

  /** What E would do with the lamp from where the traveller stands. */
  offer(onFoot: boolean): StoryOffer | null {
    if (!onFoot || !this.lamp || !this.near()) return null;
    if (this.stage === 'niche') return { kind: 'lamp', eyebrow: 'SOMETHING GLINTS IN A WALL NICHE', title: 'Take the old brass lamp', key: 'E' };
    if (this.stage === 'held') return { kind: 'lamp', eyebrow: 'THE LAMP\u2019S NICHE', title: 'Put the lamp back', key: 'E' };
    return null;
  }

  private updateFlight(dt: number, input: CarpetInput): void {
    this.cloth += dt;
    this.body.step(dt, input, this.floor, this.inBounds);
    this.altitude = this.body.y - this.floorAt(this.body.x, this.body.z, 0.75);
    this.placeFlying(dt, this.body.hoverBob(this.cloth));
  }

  /** The highest thing under the carpet: the river's surface, the ground, the treetops, or a roof or wall within `radius`. */
  private floorAt(x: number, z: number, radius: number): number {
    let floor = inEdgeLands(x, z) ? Math.max(edgeFloor(x, z), WATER_LEVEL) : groundUnder(x, z);
    for (const solid of this.host.solids(x, z)) {
      if (solid.maxY > floor && insideSolid(x, z, solid, radius)) floor = solid.maxY;
    }
    return floor;
  }

  /** The carpet where its body is, banked into its turns, and the rider standing on it like a surfer. */
  private placeFlying(dt: number, bob: number): void {
    const carpet = this.carpet;
    if (!carpet) return;
    const b = this.body;
    const g = carpet.group;
    g.quaternion.setFromEuler(this.euler.set(-b.pitch, b.yaw, -b.bank, 'YXZ'));
    g.position.set(b.x, b.y + bob, b.z);
    g.scale.setScalar(1);
    carpet.update(this.cloth, 1, b.speed, b.bank);
    const traveler = this.host.traveler;
    const player = traveler.group;
    player.position.set(0, CARPET_DECK + FOOT_OFFSET, -RIDER_BACK).applyQuaternion(g.quaternion).add(g.position);
    player.quaternion.copy(g.quaternion);
    traveler.rideCarpet(dt, this.host.time(), b.bank);
    // Gold threads glitter off the trailing edge.
    this.trailDue += 18 * dt * b.speed / CARPET.cruise;
    const n = Math.floor(this.trailDue);
    if (n > 0) {
      this.trailDue -= n;
      this.host.magic().trail(this.v1.set(0, 0, -1.2).applyQuaternion(g.quaternion).add(g.position), n, GOLD);
    }
  }

  /** E in flight: sets the carpet down just ahead, on open ground or a flat roof. */
  private land(): void {
    if (this.canLand(this.landAt)) {
      this.stage = 'landing';
      this.host.sound('sail', 0.4);
      return;
    }
    this.host.message('lamp-land', 'Slow down and try landing over open ground or a flat roof.');
  }

  /** Check the whole footprint at the projected stop, both for the pilot's cue and on touchdown. */
  private canLand(stop?: THREE.Vector3): boolean {
    const b = this.body;
    const reach = b.speed / LAND_BRAKE;
    const fx = Math.sin(b.yaw);
    const fz = Math.cos(b.yaw);
    const x = b.x + fx * reach;
    const z = b.z + fz * reach;
    if (!this.inBounds(x, z)) return false;
    let lo = Infinity;
    let hi = -Infinity;
    for (const [along, side] of LAND_POINTS) {
      const px = x + fx * along - fz * side;
      const pz = z + fz * along + fx * side;
      if (!isDryLand(px, pz, 0.2)) return false;
      let top = landHeight(px, pz);
      for (const solid of this.host.solids(px, pz)) if (insideSolid(px, pz, solid, 0.2)) top = Math.max(top, solid.maxY);
      lo = Math.min(lo, top);
      hi = Math.max(hi, top);
      if (hi - lo > 0.3) return false;
    }
    stop?.set(x, hi, z);
    return true;
  }

  /** Braking to a stop over the landing place, then sinking to hover just above it. */
  private updateLanding(dt: number): void {
    this.cloth += dt;
    const b = this.body;
    b.speed *= Math.exp(-LAND_BRAKE * dt);
    if (b.speed < 0.05) b.speed = 0;
    b.bank *= Math.exp(-5 * dt);
    b.pitch *= Math.exp(-5 * dt);
    b.climbRate = 0;
    const nx = b.x + Math.sin(b.yaw) * b.speed * dt;
    const nz = b.z + Math.cos(b.yaw) * b.speed * dt;
    if (this.inBounds(nx, nz)) {
      b.x = nx;
      b.z = nz;
    } else {
      b.speed = 0;
    }
    let away = Math.hypot(b.x - this.landAt.x, b.z - this.landAt.z);
    // Stopped short of the place chosen: come down on whatever is below instead.
    if (b.speed === 0 && away > 1.2) {
      this.landAt.set(b.x, this.floorAt(b.x, b.z, 0.45), b.z);
      away = 0;
    }
    const target = (away > 1.2 ? Math.max(this.landAt.y, this.floorAt(b.x, b.z, 0.8)) : this.landAt.y) + HOVER;
    const gap = b.y - target;
    if (gap > 0) b.y -= Math.min(gap, (gap > 6 ? 6 : gap > 1.5 ? 4 : Math.max(0.4, gap * 2.6)) * dt);
    else b.y += Math.min(-gap, Math.max(2, -gap * 6) * dt);
    this.altitude = b.y - this.landAt.y;
    this.placeFlying(dt, b.hoverBob(this.cloth));
    if (b.speed === 0 && Math.abs(b.y - target) < 0.005) this.beginDismount();
  }

  /** Down: he steps off the front or a side, whichever is level with where the carpet settled. */
  private beginDismount(): void {
    const b = this.body;
    // The carpet stops bobbing so the step off it is clean.
    b.y += b.hoverBob(this.cloth);
    b.speed = b.bank = b.pitch = 0;
    this.placeFlying(0, 0);
    this.stepFrom.copy(this.host.traveler.group.position);
    const fx = Math.sin(b.yaw);
    const fz = Math.cos(b.yaw);
    let stepAlong = 0;
    let stepSide = 0;
    this.stepTo.set(b.x, this.landAt.y, b.z);
    for (const [along, side] of STEP_OFF) {
      const px = b.x + fx * along - fz * side;
      const pz = b.z + fz * along + fx * side;
      const ground = this.footing(px, pz, this.landAt.y, 0.25);
      if (Number.isFinite(ground) && Math.abs(ground - this.landAt.y) <= 0.3) {
        this.stepTo.set(px, ground, pz);
        stepAlong = along;
        stepSide = side;
        break;
      }
    }
    // Where on the way he passes the carpet's edge, in its own frame: he starts a little behind its middle.
    const fromAlong = -RIDER_BACK;
    const exitAlong = stepAlong > fromAlong ? (HALF_LENGTH - fromAlong) / (stepAlong - fromAlong)
      : stepAlong < fromAlong ? (-HALF_LENGTH - fromAlong) / (stepAlong - fromAlong) : Infinity;
    const exitSide = stepSide !== 0 ? HALF_WIDTH / Math.abs(stepSide) : Infinity;
    this.edgeAt = Math.min(1, exitAlong, exitSide);
    if (this.edgeAt >= 1) this.edgeAt = 0.5;
    const dx = this.stepTo.x - this.stepFrom.x;
    const dz = this.stepTo.z - this.stepFrom.z;
    this.stepYaw = Math.hypot(dx, dz) > 0.1 ? Math.atan2(dx, dz) : b.yaw;
    this.faceYaw = Math.atan2(b.x - this.stepTo.x, b.z - this.stepTo.z);
    this.stage = 'dismount';
    this.clock = 0;
    this.cues = 0;
    this.smokeDue = 0;
  }

  /** Off the carpet, the lamp back in hand; the carpet rolls itself up and flies into the spout. */
  private updateDismount(dt: number): void {
    const t = (this.clock += dt);
    this.cloth += dt;
    const traveler = this.host.traveler;
    const player = traveler.group;
    const b = this.body;
    const k = smooth(0.4, 1.4, t);
    const drop = smooth(this.edgeAt - 0.06, Math.min(1, this.edgeAt + 0.18), k);
    player.position.set(
      lerp(this.stepFrom.x, this.stepTo.x, k),
      lerp(this.stepFrom.y, this.stepTo.y + FOOT_OFFSET, drop) + 0.1 * Math.sin(Math.PI * drop),
      lerp(this.stepFrom.z, this.stepTo.z, k),
    );
    const yaw = t < 1.4 ? b.yaw + angleDelta(b.yaw, this.stepYaw) * smooth(0.4, 0.6, t)
      : this.stepYaw + angleDelta(this.stepYaw, this.faceYaw) * smooth(1.4, 1.7, t);
    player.quaternion.setFromAxisAngle(UP, yaw);
    if (t < 1.7) traveler.setAction('surf', 'surf', 0, 1 - ramp(0, 0.4, t));
    else traveler.setAction('carry', 'carry', 0, smooth(1.7, 1.95, t));
    if (this.holder && this.once(1, 1.7, t)) {
      this.holder.visible = true;
      traveler.setProp(this.holder);
    }
    traveler.update(dt, t >= 0.4 && t < 1.4 ? 1 : 0, false, this.host.time());
    if (t >= 1.7) {
      this.levelInHand();
      if (this.once(2, 1.7, t)) {
        this.v1.copy(this.gripAt);
        this.v1.y -= 0.7;
        this.host.magic().burst(this.v1, 16, GOLD);
        this.host.sound('clink', 0.4);
      }
    }
    this.lamp?.setGlint(0.1 + 0.6 * Math.sin(Math.PI * smooth(2.4, DISMOUNT, t)));

    const carpet = this.carpet;
    if (carpet) {
      const g = carpet.group;
      this.q1.setFromAxisAngle(UP, b.yaw);
      if (t < 2.6) {
        g.position.set(b.x, b.y, b.z);
        g.quaternion.copy(this.q1);
        g.scale.setScalar(1);
        carpet.update(this.cloth, 1 - smoother(1.7, 2.6, t), 0, 0);
      } else if (this.lamp) {
        // The rolled bundle arcs into the spout, turning over and shrinking to nothing.
        const f = smooth(2.6, DISMOUNT, t);
        this.v1.copy(ROLL).applyQuaternion(this.q1);
        this.v1.x += b.x;
        this.v1.y += b.y;
        this.v1.z += b.z;
        this.lamp.spout(this.v2);
        this.v3.lerpVectors(this.v1, this.v2, f);
        this.v3.y += 0.45 * Math.sin(Math.PI * f);
        const size = lerp(1, 0.03, f);
        this.q1.multiply(this.q2.setFromAxisAngle(ACROSS, -3 * Math.PI * f));
        g.quaternion.copy(this.q1);
        g.scale.setScalar(size);
        g.position.copy(this.v3).sub(this.v1.copy(ROLL).multiplyScalar(size).applyQuaternion(this.q1));
        carpet.update(this.cloth, 0, 0, 0);
        this.smokeDue += 40 * dt;
        const n = Math.floor(this.smokeDue);
        if (n > 0) {
          this.smokeDue -= n;
          this.host.magic().smoke(this.v3, this.v1.subVectors(this.v2, this.v3), n, TURQUOISE);
        }
      }
    }

    if (t < DISMOUNT) return;
    if (carpet) {
      carpet.setVisible(false);
      carpet.group.scale.setScalar(1);
    }
    this.host.sound('clink', 0.5);
    this.stage = 'held';
    this.host.stand(this.stepTo.x, this.stepTo.y + FOOT_OFFSET, this.stepTo.z, this.faceYaw);
    this.host.home();
    this.host.message('lamp-home', 'The carpet rolls itself up and slips back into the lamp.');
  }
}
