import * as THREE from 'three';
import type { EffectKind } from './audio';
import type { Solid } from './ghatMath';
import type { Landmarks } from './Landmarks';
import { FOOT_OFFSET, supportHeight } from './landMath';
import type { StingerId } from './music';
import {
  forkLift, limbHeading, limbLength, limbPoint, MONKEY_BEAT, MONKEY_CLIMB, monkeyBeatStart, monkeyClimbPoint, monkeyClimbTime,
  PEEPAL_CLIMB, PEEPAL_FORK,
} from './peepalMath';
import type { MonkeyClimbPoint, PeepalPoint } from './peepalMath';
import type { StoryKey, StoryPanel } from './story';
import { HAND_REACH, HIP_HEIGHT, inWaterBounds, riverBed } from './swimMath';
import type { Traveler } from './Traveler';
import { WATER_LEVEL } from './waterMath';

/** The high places a traveller can climb and jump from: the Assi peepal's great limb and the Raj Ghat bridge. */
export type PerchSite = 'peepal' | 'bridge';
export type PerchStage = 'approach' | 'up' | 'perched' | 'down' | 'windup' | 'flight';
/** Space takes a quick jump; T takes the leap, the slow-motion story dive. */
export type PerchJump = 'hop' | 'leap';

/** Falling at least this far onto anything but deep water is fatal, in metres. */
export const FATAL_DROP = 4.6;
/** Water at least this deep takes a jump from any height. */
export const SAFE_DEPTH = 1.2;

export const PERCH = {
  /** How near the trunk, or the foot of the ladder, E starts a climb. */
  treeReach: 2.9,
  ladderReach: 1.3,
  /** Walking pace to the foot of a climb. */
  walkUp: 2.1,
  /** How much quicker than the climb up the langur's way back down the trunk plays. */
  treeDownPace: 1.5,
  limbWalk: 1.3,
  /** Out to here along the limb, E still turns back and climbs down. */
  limbReturn: 1.1,
  /** How near the thin tip a walker can go. */
  limbEnd: 0.3,
  ladderUp: 2.2,
  ladderDown: 2.9,
  /** Seconds to step through the railing gap at the top of the ladder. */
  stepThrough: 0.8,
  footwayWalk: 3.0,
  footwayRun: 5.4,
  hopWindup: 0.3,
  railWindup: 0.6,
  leapWindup: 0.85,
  railLeapWindup: 1.05,
  /** Real seconds the view and the slow motion stay with the splash. */
  afterglow: 3.4,
  /** The story leap's slowest pace, at the take-off. */
  slow: 0.3,
} as const;

const GRAVITY = 9.81;
/** The swimmer takes over this far above the surface, so the splash comes from the swim. */
const HANDOFF = 0.3;
const RUNG = 0.3;
/** The top of the langur's spring onto the bark, where the climb slows for a breath. */
const SPRING_APEX = monkeyBeatStart(MONKEY_BEAT.spring) + MONKEY_CLIMB.spring * 0.55;
/** A high dive turns over until the body is well past horizontal when the hands go in. */
const DIVE_TURN = 2.75;
/** A story dive twists once round its long axis between these shares of the fall, square again well before the water. */
const DIVE_TWIST = { from: 0.12, to: 0.66 } as const;
const LONG_AXIS = new THREE.Vector3(0, 1, 0);
const JUMPS: Record<PerchSite, Record<PerchJump, { push: number; rise: number }>> = {
  peepal: { hop: { push: 3.2, rise: 3.2 }, leap: { push: 3.6, rise: 3.0 } },
  bridge: { hop: { push: 2.4, rise: 2.6 }, leap: { push: 2.8, rise: 2.9 } },
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const turnToward = (from: number, to: number, amount: number) => from + wrap(to - from) * amount;
const dampAngle = (from: number, to: number, rate: number, dt: number) => turnToward(from, to, 1 - Math.exp(-rate * dt));

export type FallEnd = 'air' | 'water' | 'ground' | 'shallows';

/** A body falling from a perch: the hips on a ballistic arc, turning head-first on a dive. */
export class PerchFall {
  x = 0;
  /** Hip height. */
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0;
  pitch = 0;
  spin = 0;
  entry: 'dive' | 'jump' = 'jump';
  /** The highest the soles have been on this fall. */
  peak = 0;
  /** Where the body came to rest, for a fall that ends on something solid or on the river bed. */
  floor = 0;
  /** Story seconds since take-off. */
  time = 0;
  /** How long the fall should take to reach the river, from its launch. */
  private flight = 1;
  private lastLow = 0;

  launch(x: number, feet: number, z: number, yaw: number, vx: number, vy: number, vz: number, entry: 'dive' | 'jump', pitch = 0): void {
    if (![x, feet, z, yaw, vx, vy, vz, pitch].every(Number.isFinite)) throw new Error('A fall needs a finite start and velocity.');
    this.x = x;
    this.y = feet + HIP_HEIGHT * Math.cos(pitch);
    this.z = z;
    this.vx = vx;
    this.vy = vy;
    this.vz = vz;
    this.yaw = yaw;
    this.pitch = pitch;
    this.entry = entry;
    this.time = 0;
    this.peak = this.floor = this.lastLow = feet;
    const flight = (vy + Math.sqrt(vy * vy + 2 * GRAVITY * Math.max(0.2, this.y - WATER_LEVEL))) / GRAVITY;
    this.flight = Math.max(0.35, flight);
    this.spin = entry === 'dive' ? (DIVE_TURN - pitch) / this.flight : 0.1;
  }

  /** Turn about the body's own long axis: a dive spins once round in the air as it turns head first. */
  get twist(): number {
    return this.entry === 'dive' ? Math.PI * 2 * smooth(DIVE_TWIST.from, DIVE_TWIST.to, this.time / this.flight) : 0;
  }

  get feet(): number {
    return this.y - HIP_HEIGHT * Math.cos(this.pitch);
  }

  /** The lowest part of the body: the soles, or the hands once a dive has turned over. */
  get lead(): number {
    const up = Math.cos(this.pitch);
    const feet = this.y - HIP_HEIGHT * up;
    return this.entry === 'dive' ? Math.min(feet, this.y + HAND_REACH * up) : feet;
  }

  /** Falls for `dt` story seconds; stops at the water, or on whatever the body strikes first. */
  step(dt: number, solids: (x: number, z: number) => readonly Solid[]): FallEnd {
    if (!Number.isFinite(dt) || dt < 0) throw new Error('A fall needs finite time.');
    const steps = Math.max(1, Math.ceil(dt * 120));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.time += h;
      this.vy -= GRAVITY * h;
      this.x += this.vx * h;
      this.y += this.vy * h;
      this.z += this.vz * h;
      this.pitch += this.spin * h;
      this.peak = Math.max(this.peak, this.feet);
      const low = this.lead;
      if (this.vy < 0) {
        if (inWaterBounds(this.x, this.z)) {
          if (low <= WATER_LEVEL + HANDOFF) {
            const bed = riverBed(this.x, this.z);
            if (WATER_LEVEL - bed >= SAFE_DEPTH || this.peak - bed < FATAL_DROP) return 'water';
            this.floor = bed;
            return 'shallows';
          }
        } else {
          const floor = supportHeight(this.x, this.z, this.lastLow, solids(this.x, this.z));
          if (low <= floor) {
            this.floor = floor;
            return 'ground';
          }
        }
      }
      this.lastLow = low;
    }
    return 'air';
  }
}

export interface PerchInput {
  /** World-space direction the keys ask for, at most unit length. */
  x: number;
  z: number;
  running: boolean;
}

export interface PerchHost {
  readonly traveler: Traveler;
  readonly landmarks: Landmarks;
  solids(x: number, z: number): readonly Solid[];
  /** Whether a moored or passing boat lies at this spot on the river. */
  boatAt(x: number, z: number): boolean;
  /** Hands the falling body to the swimmer just above the surface. */
  splashInto(fall: PerchFall): void;
  /** A fall ended on something solid, or on a river bed too shallow for the height. */
  touchDown(fall: PerchFall, wet: boolean): void;
  /** The climb is over and the traveller stands here on foot. */
  stand(x: number, feet: number, z: number, yaw: number): void;
  message(key: string, text: string): void;
  sound(kind: EffectKind, strength?: number): void;
  sting(id: StingerId, strength?: number): void;
  /** A slow clock for idle sway. */
  time(): number;
}

const TITLES: Record<PerchSite, string> = { peepal: 'The Assi peepal', bridge: 'Malviya Bridge, Raj Ghat' };

/**
 * Climbing up high and jumping into the Ganga. At Assi the traveller climbs the old peepal and walks
 * out along the limb that reaches over the river; at Raj Ghat a service ladder leads up to the
 * bridge's footway. Space jumps; T takes the leap, a slow-motion swan dive. Anything but deep water
 * below a high jump is fatal, and the engine takes over from there.
 */
export class Perch {
  readonly fall = new PerchFall();
  private place: PerchSite | null = null;
  private phase: PerchStage = 'approach';
  /** Story seconds in the current stage, or in its current step. */
  private clock = 0;
  private part = 0;
  /** Distance along the limb on the peepal; x along the footway on the bridge. */
  private along = 0;
  private yaw = 0;
  private turnFrom = 0;
  private jumpYaw = 0;
  private jumpKind: PerchJump = 'hop';
  private walking = false;
  private beat = 0;
  /** Where the langur climb has got to, in its own story seconds, on the way up or back down. */
  private climbClock = 0;
  private flightTime = 1;
  private afterglow = -1;
  private cutCount = 0;
  private waterShot = false;
  private shotSide = 1;
  private readonly probe = new PerchFall();
  private readonly path = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private readonly entryPoint = new THREE.Vector3();
  private readonly waterCam = new THREE.Vector3();
  private readonly shotLook = new THREE.Vector3();
  private readonly climbAt: MonkeyClimbPoint = {
    x: 0, y: 0, z: 0, pitch: 0, roll: 0, yaw: 0, from: 'crouch', to: 'crouch', mix: 0, weight: 0, mirror: false, beat: 0, k: 0,
  };
  private readonly limbAt: PeepalPoint = { x: 0, y: 0, z: 0 };
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly twistTurn = new THREE.Quaternion();
  private readonly offset = new THREE.Vector3();
  private readonly solidsAt = (x: number, z: number) => this.host.solids(x, z);

  constructor(private readonly host: PerchHost) {}

  get active(): boolean {
    return this.place !== null;
  }

  get site(): PerchSite | null {
    return this.place;
  }

  get stage(): PerchStage | null {
    return this.place ? this.phase : null;
  }

  /** The langur climb up the peepal, and its way back down the trunk, play as a story with their own camera. */
  get climbing(): boolean {
    if (this.place !== 'peepal') return false;
    return this.phase === 'approach' || this.phase === 'up' || (this.phase === 'down' && this.part >= 2);
  }

  /** The climb and the leap play themselves: the keys wait until the traveller is up the tree, or in the water. */
  get cutscene(): boolean {
    return this.leapShot || this.climbing;
  }

  /** The leap and the moments after its splash, while its music plays and the camera tells it. */
  get leaping(): boolean {
    return this.leapShot || this.afterglow >= 0;
  }

  /** The lens is placed by hand: no pulling in to clear walls. */
  get closeUp(): boolean {
    return this.leaping || this.climbing;
  }

  get airborne(): boolean {
    return this.place !== null && this.phase === 'flight';
  }

  /** Changes whenever the leap cuts to a new camera, so the view jumps instead of sweeping. */
  get cut(): number {
    return this.cutCount;
  }

  get onBridge(): boolean {
    return this.place === 'bridge';
  }

  /**
   * The world's pace: it slows at the top of the langur's spring onto the trunk; on a leap it slows as the leaper
   * springs, quickens through the fall and slows again for the splash.
   */
  get timeScale(): number {
    if (this.afterglow >= 0) return 0.25 + 0.75 * smooth(0.45, 1.9, this.afterglow);
    if (this.place === 'peepal' && this.phase === 'up') return 1 - 0.55 * Math.exp(-(((this.clock - SPRING_APEX) / 0.25) ** 2));
    if (!this.leapShot) return 1;
    if (this.phase === 'windup') return 1 - (1 - PERCH.slow) * smooth(0, this.windupTime(), this.clock);
    const p = this.fall.time / this.flightTime;
    return PERCH.slow + 0.3 * smooth(0.2, 0.5, p) - 0.35 * smooth(0.72, 0.95, p);
  }

  private get leapShot(): boolean {
    return this.place !== null && this.jumpKind === 'leap' && (this.phase === 'windup' || this.phase === 'flight');
  }

  get debug() {
    return {
      site: this.place, stage: this.stage, along: this.along, yaw: this.yaw, jump: this.jumpKind,
      clock: this.clock, part: this.part, afterglow: this.afterglow, scale: this.timeScale,
      fall: this.airborne ? { x: this.fall.x, y: this.fall.y, z: this.fall.z, vy: this.fall.vy, pitch: this.fall.pitch, peak: this.fall.peak } : null,
    };
  }

  /** The climb a traveller standing here could start with E. */
  near(x: number, feet: number, z: number): PerchSite | null {
    const { landmarks } = this.host;
    const origin = landmarks.peepalOrigin;
    if (landmarks.peepal && Math.hypot(x - origin.x, z - origin.z) <= PERCH.treeReach && Math.abs(feet - origin.y) < 1.2) return 'peepal';
    const bridge = landmarks.bridge;
    if (Math.hypot(x - bridge.ladderX, z - bridge.ladderZ) <= PERCH.ladderReach && Math.abs(feet - bridge.ladderFootY) < 1.2) return 'bridge';
    return null;
  }

  /** E at the foot of a climb: walk over to it and start up. */
  climb(site: PerchSite): boolean {
    if (this.place) return false;
    const player = this.host.traveler.group;
    this.forwardYaw(player.quaternion);
    this.place = site;
    this.jumpKind = 'hop';
    this.walking = false;
    this.afterglow = -1;
    this.enter('approach');
    const [from, via, to] = this.path;
    from.copy(player.position);
    if (site === 'peepal') {
      const origin = this.host.landmarks.peepalOrigin;
      to.set(origin.x + PEEPAL_CLIMB.start.x, origin.y + PEEPAL_CLIMB.start.y + FOOT_OFFSET, origin.z + PEEPAL_CLIMB.start.z);
      // From the river side the walk goes around the trunk, not through it.
      if (from.x - origin.x > -1.2) via.set(origin.x - 0.3, to.y, origin.z + (from.z >= origin.z ? 2 : -2));
      else via.lerpVectors(from, to, 0.5);
      this.turnFrom = Math.PI / 2;
      this.cutCount++;
    } else {
      const bridge = this.host.landmarks.bridge;
      to.set(bridge.ladderX, bridge.ladderFootY + FOOT_OFFSET, bridge.ladderZ);
      via.lerpVectors(from, to, 0.5);
      this.turnFrom = Math.PI;
    }
    this.host.traveler.setAirborne(false);
    return true;
  }

  /** E while up high: climb down from near the trunk or the ladder. */
  interact(): boolean {
    if (!this.place) return false;
    if (this.phase !== 'perched') return true;
    if (this.place === 'peepal') {
      if (this.along <= PERCH.limbReturn) this.enter('down');
      else this.host.message('perch-down', 'Walk back along the branch to the trunk to climb down, or leap into deep water.');
    } else if (Math.abs(this.along - this.host.landmarks.bridge.ladderX) <= 1.6) {
      this.enter('down');
    } else {
      this.host.message('perch-down', 'The ladder down is at the first pier, above the ghat steps. You can also leap into deep water.');
    }
    return true;
  }

  /** Space while up high: a quick jump, feet first. */
  space(): boolean {
    if (!this.place) return false;
    if (this.phase === 'perched') this.startJump('hop');
    return true;
  }

  /** T while up high: the leap, if deep water waits below. */
  leap(): boolean {
    if (!this.place) return false;
    if (this.phase !== 'perched') return true;
    const yaw = this.place === 'peepal' ? limbHeading(this.along) : this.outwardYaw();
    const probe = this.probe;
    this.takeoff('leap', yaw, probe);
    const end = this.simulate(probe);
    if (end !== 'water' || WATER_LEVEL - riverBed(probe.x, probe.z) < SAFE_DEPTH) {
      this.host.message('perch-shallow', this.place === 'peepal'
        ? 'From here you would land on the steps. Walk further out along the branch, over the river.'
        : 'There is no deep water below here. Walk further out along the bridge, over the river.');
      return true;
    }
    if (this.host.boatAt(probe.x, probe.z)) {
      this.host.message('perch-boat', 'A boat is right below. Wait for it to pass, or move along a little.');
      return true;
    }
    this.entryPoint.set(probe.x, WATER_LEVEL, probe.z);
    this.flightTime = Math.max(0.3, probe.time);
    this.startJump('leap');
    return true;
  }

  /** Drops everything at once, as when travelling to another ghat. */
  cancel(): void {
    const was = this.place !== null;
    this.place = null;
    this.afterglow = -1;
    this.walking = false;
    if (was) this.host.traveler.clearAction();
  }

  /** Advances the leap's afterglow by real seconds; call every frame. */
  tick(realDt: number): void {
    if (!Number.isFinite(realDt) || realDt < 0) throw new Error('A perch tick needs finite time.');
    if (this.afterglow < 0) return;
    this.afterglow += realDt;
    if (this.afterglow > PERCH.afterglow) this.afterglow = -1;
  }

  /** Drives the traveller through the current stage, in story seconds. */
  update(dt: number, input: PerchInput): void {
    if (!this.place) return;
    if (!Number.isFinite(dt) || dt < 0) throw new Error('A perch update needs finite time.');
    this.clock += dt;
    switch (this.phase) {
      case 'approach': this.approach(dt); break;
      case 'up': if (this.place === 'peepal') this.treeUp(dt); else this.ladderUp(dt); break;
      case 'perched': if (this.place === 'peepal') this.onLimb(dt, input); else this.onFootway(dt, input); break;
      case 'down': if (this.place === 'peepal') this.treeDown(dt); else this.ladderDown(dt); break;
      case 'windup': this.windup(dt); break;
      case 'flight': this.flight(dt); break;
    }
  }

  /** The leap's camera: beside the spring, alongside the fall, then low on the water for the splash. Returns its weight. */
  shot(player: THREE.Vector3, position: THREE.Vector3, target: THREE.Vector3): number {
    const fx = Math.sin(this.jumpYaw);
    const fz = Math.cos(this.jumpYaw);
    const sx = fz * this.shotSide;
    const sz = -fx * this.shotSide;
    if (this.afterglow >= 0) {
      position.copy(this.waterCam);
      target.set(player.x, Math.max(player.y + 0.5, WATER_LEVEL + 0.35), player.z);
      return 1 - smooth(1.5, 2.6, this.afterglow);
    }
    if (this.climbing) return this.climbShot(player, position, target);
    if (!this.cutscene) return 0;
    if (this.phase === 'windup') {
      position.set(player.x + sx * 3.3 + fx * 2.4, player.y + 0.45, player.z + sz * 3.3 + fz * 2.4);
      target.set(player.x, player.y + 1.25, player.z);
      return smooth(0, 0.45, this.clock);
    }
    const fall = this.fall;
    if (this.waterShot) {
      position.copy(this.waterCam);
      target.set(fall.x, Math.max(fall.y, WATER_LEVEL + 0.5), fall.z);
      return 1;
    }
    position.set(fall.x + sx * 4.4 - fx * 1.4, fall.y + 0.7, fall.z + sz * 4.4 - fz * 1.4);
    target.set(fall.x + fx * 0.6, fall.y - 0.2, fall.z + fz * 0.6);
    return 1;
  }

  /** What the HUD shows while up high. */
  status(): StoryPanel | null {
    const site = this.place;
    if (!site) return null;
    const keys: StoryKey[] = [];
    let status: string;
    if (this.phase === 'approach' || this.phase === 'up') {
      status = site === 'bridge' ? 'Up the service ladder, rung by rung'
        : this.phase === 'approach' || this.beat === MONKEY_BEAT.eye ? 'Sizing up the old peepal'
          : this.beat < MONKEY_BEAT.squat ? 'Up the trunk like a langur' : 'A langur\'s-eye view of the Ganga';
    } else if (this.phase === 'down') {
      status = this.climbing ? 'Down the trunk like a langur' : 'Climbing down';
    } else if (this.phase === 'windup' || this.phase === 'flight') {
      status = this.jumpKind === 'leap' ? 'The leap' : 'Jump!';
    } else {
      const probe = this.probe;
      this.takeoff('hop', site === 'peepal' ? this.yaw : this.outwardYaw(), probe);
      const deep = this.simulate(probe) === 'water' && WATER_LEVEL - riverBed(probe.x, probe.z) >= SAFE_DEPTH;
      status = deep ? 'Deep water below - jump!'
        : site === 'peepal' ? 'Only stone below - walk further out over the river' : 'No deep water below - walk out over the river';
      keys.push(site === 'peepal' ? { keys: ['W', 'S'], label: 'Walk the branch' } : { keys: ['W', 'A', 'S', 'D'], label: 'Walk, Shift to run' },
        { keys: ['Space'], label: 'Jump' }, { keys: ['T'], label: 'Slow-motion leap' });
      const down = site === 'peepal' ? this.along <= PERCH.limbReturn : Math.abs(this.along - this.host.landmarks.bridge.ladderX) <= 1.6;
      if (down) keys.push({ keys: ['E'], label: 'Climb down' });
    }
    return {
      kind: site,
      eyebrow: site === 'peepal' ? 'HIGH ABOVE ASSI GHAT' : 'ON THE RAILWAY BRIDGE',
      title: TITLES[site],
      status,
      keys,
    };
  }

  dispose(): void {
    this.cancel();
  }

  // Stages.

  private enter(stage: PerchStage): void {
    this.phase = stage;
    this.clock = 0;
    this.part = 0;
    this.beat = 0;
  }

  private approach(dt: number): void {
    const [a, b, c] = this.path;
    const ab = a.distanceTo(b);
    const total = Math.max(0.05, ab + b.distanceTo(c));
    const duration = Math.max(0.3, total / PERCH.walkUp);
    const k = smooth(0, 1, this.clock / duration);
    const d = k * total;
    const player = this.host.traveler.group;
    if (d <= ab) player.position.lerpVectors(a, b, ab > 1e-6 ? d / ab : 1);
    else player.position.lerpVectors(b, c, (d - ab) / Math.max(1e-6, total - ab));
    const from = d <= ab ? a : b;
    const to = d <= ab ? b : c;
    const heading = Math.hypot(to.x - from.x, to.z - from.z) > 0.05 ? Math.atan2(to.x - from.x, to.z - from.z) : this.turnFrom;
    this.yaw = dampAngle(this.yaw, k > 0.8 || total < 0.4 ? this.turnFrom : heading, 10, dt);
    this.orient(0, 0);
    const traveler = this.host.traveler;
    traveler.clearAction();
    traveler.update(dt, k < 0.97 ? 0.8 : 0, false, this.host.time());
    if (this.clock < duration) return;
    this.yaw = this.turnFrom;
    this.enter('up');
  }

  /** Up the trunk like a langur: a look up, a spring onto the bark, bounds up it, a haul over the rim and a squat at the fork. */
  private treeUp(dt: number): void {
    const traveler = this.host.traveler;
    const at = this.placeClimb(Math.min(monkeyClimbTime(), this.clock));
    traveler.setAction(at.from, at.to, at.mix, at.weight, at.mirror);
    traveler.update(dt, 0, false, this.host.time());
    if (at.beat !== this.beat) {
      this.beat = at.beat;
      this.climbBeat(at.beat);
    }
    if (this.clock < monkeyClimbTime()) return;
    this.along = 0;
    this.yaw = limbHeading(0);
    this.host.message('perch-up', 'Up in the old peepal. Walk out along the branch over deep water for a jump or a slow-motion leap.');
    this.enter('perched');
  }

  /** Each beat of the climb up lands with a sound, and the tree answers it. */
  private climbBeat(beat: number): void {
    const peepal = this.host.landmarks.peepal;
    if (beat === MONKEY_BEAT.spring) {
      this.host.sound('whoosh', 0.4);
      this.host.sound('bell', 0.3);
    } else if (beat === MONKEY_BEAT.squat) {
      this.host.sound('creak', 0.5);
      peepal?.shake(0.35);
    } else if (beat > MONKEY_BEAT.spring) {
      this.host.sound('thump', 0.18);
      peepal?.shake(0.18);
    }
  }

  private onLimb(dt: number, input: PerchInput): void {
    const heading = limbHeading(this.along);
    const push = input.x * Math.sin(heading) + input.z * Math.cos(heading);
    this.walking = false;
    if (Math.abs(push) > 0.2) {
      const next = clamp(this.along + Math.sign(push) * PERCH.limbWalk * Math.min(1, Math.abs(push)) * dt, 0, limbLength() - PERCH.limbEnd);
      this.walking = Math.abs(next - this.along) > 1e-5;
      this.along = next;
      this.yaw = dampAngle(this.yaw, push > 0 ? heading : heading + Math.PI, 7, dt);
    }
    this.placeOnLimb();
    const out = smooth(0, 4, this.along);
    this.orient(0, Math.sin(this.host.time() * 1.9) * (0.02 + 0.03 * out) * (this.walking ? 1.6 : 1));
    const traveler = this.host.traveler;
    traveler.setAction('balance', 'balance', 1, 0.4 + 0.6 * out);
    traveler.update(dt, this.walking ? 0.75 : 0, false, this.host.time());
    const foot = Math.floor(traveler.stepPhase / Math.PI);
    if (this.walking && foot !== this.beat) {
      this.beat = foot;
      this.host.sound('step', 0.16);
      this.host.landmarks.peepal?.shake(0.12);
    }
  }

  private treeDown(dt: number): void {
    const traveler = this.host.traveler;
    const time = this.host.time();
    if (this.part === 0) {
      // Back along the limb to the fork, then turn to face the trunk.
      this.along = Math.max(0, this.along - PERCH.limbWalk * dt);
      this.yaw = dampAngle(this.yaw, limbHeading(this.along) + Math.PI, 8, dt);
      this.placeOnLimb();
      this.orient(0, 0);
      traveler.setAction('balance', 'balance', 1, 0.5);
      traveler.update(dt, this.along > 0 ? 0.75 : 0, false, time);
      if (this.along <= 0) this.nextPart();
      return;
    }
    if (this.part === 1) {
      // Down onto the haunches at the fork, facing the river, the way the climb up arrived.
      this.yaw = dampAngle(this.yaw, Math.PI / 2, 9, dt);
      this.orient(0, 0);
      const k = smooth(0, 0.45, this.clock);
      this.placeOnLimb();
      traveler.group.position.y += forkLift(k, false);
      traveler.setAction('balance', 'monkeySquat', k, 0.5 + 0.5 * k);
      traveler.update(dt, 0, false, time);
      if (this.clock >= 0.45) {
        this.yaw = Math.PI / 2;
        this.nextPart();
        this.beat = MONKEY_BEAT.squat;
        this.cutCount++;
      }
      return;
    }
    if (this.part === 2) {
      // The climb up played backwards, and quicker: back over the rim and hop by hop down the bark.
      const t = Math.max(0, monkeyBeatStart(MONKEY_BEAT.squat) - this.clock * PERCH.treeDownPace);
      const at = this.placeClimb(t);
      traveler.setAction(at.from, at.to, at.mix, at.weight, at.mirror);
      traveler.update(dt, 0, false, time);
      if (at.beat !== this.beat) {
        this.beat = at.beat;
        this.host.sound('thump', 0.16);
        this.host.landmarks.peepal?.shake(0.14);
      }
      if (t <= 0) this.nextPart();
      return;
    }
    // A step back off the roots onto the platform.
    const origin = this.host.landmarks.peepalOrigin;
    const k = smooth(0, 0.35, this.clock);
    const player = traveler.group;
    player.position.set(origin.x + PEEPAL_CLIMB.start.x - 0.55 * k, origin.y + PEEPAL_CLIMB.start.y + FOOT_OFFSET, origin.z + PEEPAL_CLIMB.start.z);
    this.orient(0, 0);
    traveler.clearAction();
    traveler.update(dt, 0.4, false, time);
    if (this.clock >= 0.35) this.finish();
  }

  private ladderUp(dt: number): void {
    const bridge = this.host.landmarks.bridge;
    const traveler = this.host.traveler;
    const player = traveler.group;
    const foot = bridge.ladderFootY + FOOT_OFFSET;
    const top = bridge.footwayY - 0.32;
    if (this.part === 0) {
      const climbed = Math.min(top - foot, this.clock * PERCH.ladderUp);
      player.position.set(bridge.ladderX, foot + climbed, bridge.ladderZ);
      this.orient(-0.06, 0);
      const rung = climbed / RUNG;
      traveler.setAction('ropeA', 'ropeB', 0.5 - 0.5 * Math.cos(Math.PI * rung), smooth(0, 0.25, climbed));
      this.beatOn(Math.floor(rung / 2), 'clink', 0.12);
      traveler.update(dt, 0, false, this.host.time());
      if (climbed >= top - foot) {
        this.turnFrom = this.yaw;
        this.nextPart();
      }
      return;
    }
    // Out through the gap in the railing and onto the planks, turning to face along the bridge.
    const k = smooth(0, PERCH.stepThrough, this.clock);
    player.position.set(bridge.ladderX, top + (bridge.footwayY + FOOT_OFFSET - top) * smooth(0, 0.55, k),
      bridge.ladderZ + (bridge.footwayZ - bridge.ladderZ) * smooth(0.25, 1, k));
    this.yaw = turnToward(this.turnFrom, Math.PI / 2, smooth(0.3, 1, k));
    this.orient(0, 0);
    traveler.setAction('kneeUp', 'stepOver', k, 1 - smooth(0.75, 1, k));
    traveler.update(dt, 0, false, this.host.time());
    if (this.clock < PERCH.stepThrough) return;
    this.along = bridge.ladderX;
    this.yaw = Math.PI / 2;
    this.host.sound('step', 0.3);
    this.enter('perched');
  }

  private onFootway(dt: number, input: PerchInput): void {
    const bridge = this.host.landmarks.bridge;
    const push = input.x;
    const speed = input.running ? PERCH.footwayRun : PERCH.footwayWalk;
    this.walking = false;
    if (Math.abs(push) > 0.2) {
      const next = clamp(this.along + Math.sign(push) * speed * Math.min(1, Math.abs(push)) * dt, bridge.walkFrom, bridge.walkTo);
      this.walking = Math.abs(next - this.along) > 1e-5;
      this.along = next;
      this.yaw = dampAngle(this.yaw, push > 0 ? Math.PI / 2 : -Math.PI / 2, 9, dt);
    }
    const traveler = this.host.traveler;
    traveler.group.position.set(this.along, bridge.footwayY + FOOT_OFFSET, bridge.footwayZ);
    this.orient(0, 0);
    traveler.clearAction();
    traveler.update(dt, this.walking ? 1 : 0, this.walking && input.running, this.host.time());
    const foot = Math.floor(traveler.stepPhase / Math.PI);
    if (this.walking && foot !== this.beat) {
      this.beat = foot;
      this.host.sound('step', 0.22);
    }
  }

  private ladderDown(dt: number): void {
    const bridge = this.host.landmarks.bridge;
    const traveler = this.host.traveler;
    const player = traveler.group;
    const time = this.host.time();
    const foot = bridge.ladderFootY + FOOT_OFFSET;
    const top = bridge.footwayY - 0.32;
    if (this.part === 0) {
      // Along the planks to the gap above the ladder.
      const gap = bridge.ladderX - this.along;
      this.along += clamp(gap, -2.2 * dt, 2.2 * dt);
      if (Math.abs(gap) > 0.02) this.yaw = dampAngle(this.yaw, gap > 0 ? Math.PI / 2 : -Math.PI / 2, 9, dt);
      player.position.set(this.along, bridge.footwayY + FOOT_OFFSET, bridge.footwayZ);
      this.orient(0, 0);
      traveler.clearAction();
      traveler.update(dt, Math.abs(gap) > 0.02 ? 0.7 : 0, false, time);
      if (Math.abs(bridge.ladderX - this.along) <= 0.02) {
        this.turnFrom = this.yaw;
        this.nextPart();
      }
      return;
    }
    if (this.part === 1) {
      const k = smooth(0, 0.7, this.clock);
      player.position.set(bridge.ladderX, bridge.footwayY + FOOT_OFFSET + (top - bridge.footwayY - FOOT_OFFSET) * smooth(0.45, 1, k),
        bridge.footwayZ + (bridge.ladderZ - bridge.footwayZ) * smooth(0, 0.75, k));
      this.yaw = turnToward(this.turnFrom, Math.PI, smooth(0, 0.6, k));
      this.orient(0, 0);
      traveler.setAction('stepOver', 'kneeUp', k, smooth(0, 0.3, k));
      traveler.update(dt, 0, false, time);
      if (this.clock >= 0.7) {
        this.yaw = Math.PI;
        this.nextPart();
      }
      return;
    }
    if (this.part === 2) {
      const lowered = Math.min(top - foot, this.clock * PERCH.ladderDown);
      player.position.set(bridge.ladderX, top - lowered, bridge.ladderZ);
      this.orient(-0.06, 0);
      const rung = lowered / RUNG;
      traveler.setAction('ropeA', 'ropeB', 0.5 - 0.5 * Math.cos(Math.PI * rung), 1 - smooth(top - foot - 0.3, top - foot, lowered));
      this.beatOn(Math.floor(rung / 2), 'clink', 0.1);
      traveler.update(dt, 0, false, time);
      if (lowered >= top - foot) this.nextPart();
      return;
    }
    // Off the bottom rung and a step back from the pier.
    const k = smooth(0, 0.3, this.clock);
    player.position.set(bridge.ladderX, foot, bridge.ladderZ + 0.3 * k);
    this.orient(0, 0);
    traveler.clearAction();
    traveler.update(dt, 0.4, false, time);
    if (this.clock >= 0.3) this.finish();
  }

  private windup(dt: number): void {
    const traveler = this.host.traveler;
    const k = this.clock / this.windupTime();
    const leap = this.jumpKind === 'leap';
    if (this.place === 'peepal') {
      this.yaw = turnToward(this.turnFrom, this.jumpYaw, smooth(0, 0.5, k));
      this.placeOnLimb();
      this.orient(0, 0);
      if (leap) traveler.setAction('crouch', 'swan', smooth(0.45, 1, k), smooth(0, 0.35, k));
      else traveler.setAction('crouch', 'crouch', 1, smooth(0, 0.8, k));
    } else {
      // Up onto the railing's top bar, then the spring.
      const bridge = this.host.landmarks.bridge;
      const up = smooth(0, leap ? 0.55 : 0.7, k);
      this.yaw = turnToward(this.turnFrom, this.jumpYaw, smooth(0, 0.4, k));
      traveler.group.position.set(this.along, bridge.footwayY + FOOT_OFFSET + (bridge.railTop - bridge.footwayY) * up,
        bridge.footwayZ + (bridge.railZ - bridge.footwayZ) * up);
      this.orient(0, 0);
      if (up < 1) traveler.setAction('kneeUp', 'stepOver', up, 1);
      else if (leap) traveler.setAction('crouch', 'swan', smooth(0.7, 1, k), 1);
      else traveler.setAction('stepOver', 'crouch', smooth(0.7, 1, k), 1);
    }
    traveler.update(dt, 0, false, this.host.time());
    if (k < 1) return;
    this.takeoff(this.jumpKind, this.jumpYaw, this.fall);
    if (this.place === 'peepal') this.host.landmarks.peepal?.shake(1);
    this.host.sound('whoosh', leap ? 0.8 : 0.5);
    this.enter('flight');
  }

  private flight(dt: number): void {
    const fall = this.fall;
    const leap = this.jumpKind === 'leap';
    const end = fall.step(dt, this.solidsAt);
    const traveler = this.host.traveler;
    const player = traveler.group;
    this.euler.set(fall.pitch, fall.yaw, 0, 'YXZ');
    player.quaternion.setFromEuler(this.euler).multiply(this.twistTurn.setFromAxisAngle(LONG_AXIS, fall.twist));
    this.offset.set(0, HIP_HEIGHT, 0).applyQuaternion(player.quaternion);
    player.position.set(fall.x - this.offset.x, fall.y - this.offset.y, fall.z - this.offset.z);
    if (leap) traveler.setAction('swan', 'streamline', smooth(4, 0.8, fall.lead - WATER_LEVEL), 1);
    else traveler.setAction('crouch', 'pencil', Math.min(1, fall.time / 0.3), 1);
    traveler.update(dt, 0, false, this.host.time());
    if (leap && !this.waterShot && this.flightTime - fall.time < 0.42) {
      // Cut to the river: low on the water beside where the hands will go in.
      const fx = Math.sin(this.jumpYaw);
      const fz = Math.cos(this.jumpYaw);
      const e = this.entryPoint;
      this.waterCam.set(e.x + fz * this.shotSide * 5.4 - fx * 2.4, WATER_LEVEL + 0.5, e.z - fx * this.shotSide * 5.4 - fz * 2.4);
      this.waterShot = true;
      this.cutCount++;
    }
    if (end === 'air') return;
    this.place = null;
    this.walking = false;
    if (end === 'water') {
      this.host.splashInto(fall);
      if (leap) {
        this.host.sting('splashdown');
        this.afterglow = 0;
      }
      return;
    }
    this.afterglow = -1;
    this.host.touchDown(fall, end === 'shallows');
  }

  // Helpers.

  private startJump(kind: PerchJump): void {
    this.jumpKind = kind;
    this.turnFrom = this.yaw;
    this.jumpYaw = this.place === 'peepal' ? kind === 'leap' ? limbHeading(this.along) : this.yaw : this.outwardYaw();
    this.waterShot = false;
    // The camera watches from the side that keeps it over the river.
    this.shotSide = this.place === 'bridge' && this.along > 85 ? -1 : 1;
    this.enter('windup');
    if (kind === 'leap') this.host.sound('whoosh', 0.35);
  }

  /** Sets a fall leaving from where this jump takes off. */
  private takeoff(kind: PerchJump, yaw: number, out: PerchFall): void {
    const site = this.place ?? 'peepal';
    const { push, rise } = JUMPS[site][kind];
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    if (site === 'peepal') {
      const origin = this.host.landmarks.peepalOrigin;
      const at = limbPoint(this.along, this.limbAt);
      // The limb's walking line is the top of its bark.
      const feet = origin.y + at.y;
      out.launch(origin.x + at.x, feet, origin.z + at.z, yaw, fx * push, rise, fz * push, kind === 'leap' ? 'dive' : 'jump');
    } else {
      const bridge = this.host.landmarks.bridge;
      out.launch(this.along, bridge.railTop, bridge.railZ, yaw, fx * push, rise, fz * push, kind === 'leap' ? 'dive' : 'jump');
    }
  }

  /** Runs a fall to its end in coarse steps, leaving the probe where it ended. */
  private simulate(probe: PerchFall): FallEnd {
    let end: FallEnd = 'air';
    for (let i = 0; i < 480 && end === 'air'; i++) end = probe.step(1 / 60, this.solidsAt);
    return end;
  }

  private windupTime(): number {
    if (this.place === 'bridge') return this.jumpKind === 'leap' ? PERCH.railLeapWindup : PERCH.railWindup;
    return this.jumpKind === 'leap' ? PERCH.leapWindup : PERCH.hopWindup;
  }

  private outwardYaw(): number {
    return this.host.landmarks.bridge.outward > 0 ? 0 : Math.PI;
  }

  /** Puts the body where the langur climb has it `t` story seconds in, and returns the pose it holds there. */
  private placeClimb(t: number): MonkeyClimbPoint {
    const origin = this.host.landmarks.peepalOrigin;
    const at = monkeyClimbPoint(t, this.climbAt);
    this.climbClock = t;
    this.host.traveler.group.position.set(origin.x + at.x, origin.y + at.y + FOOT_OFFSET, origin.z + at.z);
    this.yaw = at.yaw;
    this.orient(at.pitch, at.roll);
    return at;
  }

  /**
   * The langur climb: side-on from the ghat for the spring and the first bounds, then swinging round behind his
   * shoulder - where the great boughs would hide the haul from the side - and in over it to the fork as he takes in
   * the river. Keyed to the climb's own clock, so the way down plays the same shot backwards.
   */
  private climbShot(player: THREE.Vector3, position: THREE.Vector3, target: THREE.Vector3): number {
    const origin = this.host.landmarks.peepalOrigin;
    const fork = PEEPAL_FORK;
    const forkTarget = this.shotLook.set(origin.x + fork.x + 3.4, origin.y + fork.y + 0.5, origin.z + fork.z + 0.4);
    if (this.phase === 'up' && this.clock >= monkeyBeatStart(MONKEY_BEAT.squat)) {
      position.set(origin.x + fork.x - 2.4, origin.y + fork.y + 1.3, origin.z + fork.z - 1.6);
      target.copy(forkTarget);
      return 1 - smooth(monkeyBeatStart(MONKEY_BEAT.rise), monkeyClimbTime(), this.clock);
    }
    const t = this.phase === 'approach' ? 0 : this.climbClock;
    const height = player.y - origin.y;
    const swing = smooth(monkeyBeatStart(MONKEY_BEAT.bound + 1), monkeyBeatStart(MONKEY_BEAT.haul) + 0.05, t);
    const dolly = smooth(monkeyBeatStart(MONKEY_BEAT.haul) + 0.55 * MONKEY_CLIMB.haul, monkeyBeatStart(MONKEY_BEAT.squat), t);
    const side = clamp(height + 0.6, 1, 5.4);
    position.set(
      origin.x + lerp(lerp(-3.3, -4.85, swing), fork.x - 2.4, dolly),
      origin.y + lerp(lerp(side, height + 1.3, swing), fork.y + 1.3, dolly),
      origin.z + lerp(lerp(-6.6, -2.8, swing), fork.z - 1.6, dolly),
    );
    target.set(player.x, player.y + 0.95, player.z).lerp(forkTarget, dolly);
    return 1;
  }

  private placeOnLimb(): void {
    const origin = this.host.landmarks.peepalOrigin;
    const at = limbPoint(this.along, this.limbAt);
    this.host.traveler.group.position.set(origin.x + at.x, origin.y + at.y + FOOT_OFFSET, origin.z + at.z);
  }

  private orient(pitch: number, roll: number): void {
    this.euler.set(pitch, this.yaw, roll, 'YXZ');
    this.host.traveler.group.quaternion.setFromEuler(this.euler);
  }

  private forwardYaw(quaternion: THREE.Quaternion): void {
    this.offset.set(0, 0, 1).applyQuaternion(quaternion);
    this.yaw = Math.atan2(this.offset.x, this.offset.z);
  }

  private beatOn(count: number, kind: EffectKind, strength: number): void {
    if (count === this.beat) return;
    this.beat = count;
    this.host.sound(kind, strength);
  }

  private nextPart(): void {
    this.part++;
    this.clock = 0;
    this.beat = 0;
  }

  private finish(): void {
    const player = this.host.traveler.group.position;
    const { x, y, z } = player;
    const yaw = this.yaw;
    this.place = null;
    this.walking = false;
    this.host.traveler.clearAction();
    this.host.stand(x, y, z, yaw);
  }
}
