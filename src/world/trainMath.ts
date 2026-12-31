import { seededRandom } from './math';

export const TRAIN = {
  locoLength: 19.0,
  locoHeight: 4.1,
  locoWidth: 3.15,
  coaches: 9,
  coachLength: 21.5,
  coachWidth: 3.25,
  coachHeight: 4.0,
  gap: 0.9,
  cruiseSpeed: 12.5,
  acceleration: 0.3,
  braking: 0.5,
  bridgeStart: -3,
  bridgeEnd: 227,
  railTopY: 13.65,
} as const;

/** Shared by the lower deck, the service walk and collision checks under the curved road. */
export const RAJ_BRIDGE = {
  ghat: 'raj',
  track: -11,
  deckBottom: 12.55,
  deckTop: 13.45,
  deckHalf: 3.25,
  girderBottom: 11.5,
  girderOffset: 2.41,
  footway: -6.9,
  footwayHalf: 0.75,
  footwayTop: 13.1,
  railing: 1.05,
  ladderX: 3,
  ladderFace: -6.5,
  walkFrom: -2.4,
  walkTo: 224,
  gapFrom: 2.4,
  gapTo: 3.6,
  west: -700,
  east: 900,
} as const;

export type TrainEvent = 'depart' | 'horn' | 'bridge' | 'clear' | 'arrive';

export interface TrainState {
  running: boolean;
  front: number;
  direction: 1 | -1;
  speed: number;
  wait: number;
}

export interface TrainRumble {
  level: number;
  onBridge: number;
}

const FIRST_WAIT_MIN = 25;
const FIRST_WAIT_SPAN = 20;
const WAIT_MIN = 70;
const WAIT_SPAN = 80;
const HURRY_MIN = 6;
const HURRY_SPAN = 4;
const HORN_LEAD = 8;
const MID_BRIDGE = (TRAIN.bridgeStart + TRAIN.bridgeEnd) * 0.5;
const rumble = { level: 0, onBridge: 0 };

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

export function trainLength(): number {
  return TRAIN.locoLength + TRAIN.coaches * TRAIN.coachLength + TRAIN.gap * TRAIN.coaches;
}

export function carCenter(index: number): number {
  if (!Number.isInteger(index) || index < 0 || index > TRAIN.coaches) throw new Error('Car index must name a train car.');
  if (index === 0) return TRAIN.locoLength * 0.5;
  return TRAIN.locoLength + TRAIN.gap + (index - 1) * (TRAIN.coachLength + TRAIN.gap) + TRAIN.coachLength * 0.5;
}

export function carX(state: TrainState, index: number): number {
  if (!Number.isFinite(state.front) || !Number.isFinite(state.speed)) throw new Error('Train state must be finite.');
  return state.front - state.direction * carCenter(index);
}

/** A tiny deterministic dispatcher for occasional Raj Ghat bridge trains. */
export class TrainSchedule {
  readonly state: TrainState;
  private readonly random: () => number;
  private readonly length = trainLength();
  private runSpeed: number = TRAIN.cruiseSpeed;
  private hornApproachX = TRAIN.bridgeStart - TRAIN.cruiseSpeed * HORN_LEAD;
  private nextDirection: 1 | -1 = 1;
  private previousFront = 0;
  private approachHorn = false;
  private middleHorn = false;
  private bridgeEntered = false;
  private bridgeCleared = false;

  constructor(seed: number, private readonly fromX = -420, private readonly toX = 480) {
    if (![seed, fromX, toX].every(Number.isFinite) || fromX >= toX) throw new Error('Train bounds must be finite and ordered.');
    this.random = seededRandom(seed);
    this.state = {
      running: false,
      front: fromX - this.length,
      direction: 1,
      speed: 0,
      wait: FIRST_WAIT_MIN + this.random() * FIRST_WAIT_SPAN,
    };
  }

  update(dt: number): TrainEvent | null {
    if (!Number.isFinite(dt) || dt < 0) throw new Error('Train update time must be finite and positive.');
    if (!this.state.running) {
      this.state.wait = Math.max(0, this.state.wait - dt);
      if (this.state.wait > 0) return null;
      this.depart();
      return 'depart';
    }

    this.previousFront = this.state.front;
    this.state.front += this.state.direction * this.runSpeed * dt;
    this.state.speed = this.runSpeed;

    const direction = this.state.direction;
    if (!this.approachHorn && this.crossed(this.hornApproachX)) {
      this.approachHorn = true;
      return 'horn';
    }
    if (!this.bridgeEntered && this.crossed(direction > 0 ? TRAIN.bridgeStart : TRAIN.bridgeEnd)) {
      this.bridgeEntered = true;
      return 'bridge';
    }
    if (!this.middleHorn && this.crossed(MID_BRIDGE)) {
      this.middleHorn = true;
      return 'horn';
    }
    if (!this.bridgeCleared && (direction > 0 ? this.tail() > TRAIN.bridgeEnd : this.tail() < TRAIN.bridgeStart)) {
      this.bridgeCleared = true;
      return 'clear';
    }
    if (direction > 0 ? this.tail() > this.toX : this.tail() < this.fromX) {
      this.arrive();
      return 'arrive';
    }
    return null;
  }

  hurry(): void {
    if (this.state.running) return;
    const hurried = HURRY_MIN + this.random() * HURRY_SPAN;
    this.state.wait = Math.min(this.state.wait, hurried);
  }

  private depart(): void {
    const direction = this.nextDirection;
    this.state.running = true;
    this.state.direction = direction;
    this.state.front = direction > 0 ? this.fromX - this.length : this.toX + this.length;
    this.previousFront = this.state.front;
    this.runSpeed = TRAIN.cruiseSpeed * (0.9 + this.random() * 0.2);
    this.state.speed = this.runSpeed;
    this.state.wait = 0;
    this.hornApproachX = direction > 0 ? TRAIN.bridgeStart - this.runSpeed * HORN_LEAD : TRAIN.bridgeEnd + this.runSpeed * HORN_LEAD;
    this.approachHorn = false;
    this.middleHorn = false;
    this.bridgeEntered = false;
    this.bridgeCleared = false;
    this.nextDirection = direction > 0 ? -1 : 1;
  }

  private arrive(): void {
    this.state.running = false;
    this.state.speed = 0;
    this.state.wait = WAIT_MIN + this.random() * WAIT_SPAN;
  }

  private crossed(x: number): boolean {
    return this.state.direction > 0
      ? this.previousFront < x && this.state.front >= x
      : this.previousFront > x && this.state.front <= x;
  }

  private tail(): number {
    return this.state.front - this.state.direction * this.length;
  }
}

export function rumbleAt(state: TrainState, x: number, y: number, z: number, trackZ: number): TrainRumble {
  if (![state.front, state.speed, x, y, z, trackZ].every(Number.isFinite)) throw new Error('Rumble positions must be finite.');
  if (!state.running) {
    rumble.level = 0;
    rumble.onBridge = 0;
    return rumble;
  }
  const length = trainLength();
  const tail = state.front - state.direction * length;
  const minX = Math.min(state.front, tail);
  const maxX = Math.max(state.front, tail);
  const nearX = x < minX ? minX : x > maxX ? maxX : x;
  const dx = x - nearX;
  const dz = z - trackZ;
  const dy = (y - TRAIN.railTopY) * 0.45;
  const distance = Math.hypot(dx, dy, dz);
  const speed = clamp01(state.speed / TRAIN.cruiseSpeed);
  const deckDistance = nearX < TRAIN.bridgeStart ? TRAIN.bridgeStart - nearX : nearX > TRAIN.bridgeEnd ? nearX - TRAIN.bridgeEnd : 0;
  const bridge = clamp01(1 - deckDistance / 35);
  rumble.onBridge = bridge;
  rumble.level = clamp01(speed * (0.85 + 0.35 * bridge) / (1 + (distance / 52) ** 2));
  return rumble;
}
