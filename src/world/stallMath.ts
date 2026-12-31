import type { HeldItem, TravelerPose } from './Traveler';

/** Everything a riverside chai stall sells is something the traveler can hold. */
export type StallItem = HeldItem;

export interface StallOffer {
  item: StallItem;
  name: string;
  price: number;
  note: string;
  /** What the chaiwala does while you wait, finishing "Raju ..." */
  serve: string;
  drink: boolean;
  /** Sips or bites to finish it. */
  portions: number;
  /** Seconds at the counter before it is handed over. */
  prep: number;
}

const smooth = (value: number) => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

export const STALL_OFFERS: Readonly<Record<StallItem, StallOffer>> = {
  kulhad: {
    item: 'kulhad', name: 'Kulhad chai', price: 10, drink: true, portions: 4, prep: 3.6,
    note: 'Ginger and cardamom in a clay cup', serve: 'pours it from a height to froth it',
  },
  masala: {
    item: 'masala', name: 'Masala chai', price: 15, drink: true, portions: 5, prep: 4.2,
    note: 'Stronger, with clove and black pepper', serve: 'crushes in the spices, then pours from a height',
  },
  samosa: {
    item: 'samosa', name: 'Samosa', price: 15, drink: false, portions: 3, prep: 1.5,
    note: 'Hot from the kadhai: potato and peas', serve: 'lifts one hot from the kadhai onto a leaf plate',
  },
  jalebi: {
    item: 'jalebi', name: 'Jalebi', price: 20, drink: false, portions: 3, prep: 1.5,
    note: 'Crisp spirals dripping with syrup', serve: 'fishes a spiral out of the syrup onto a leaf plate',
  },
  kachori: {
    item: 'kachori', name: 'Kachori', price: 15, drink: false, portions: 3, prep: 1.5,
    note: 'Flaky pastry filled with spiced lentils', serve: 'sets a hot kachori on a leaf plate',
  },
  biscuit: {
    item: 'biscuit', name: 'Nankhatai', price: 5, drink: false, portions: 2, prep: 1.3,
    note: 'A crumbly, buttery biscuit', serve: 'takes one out of the glass jar',
  },
};

/**
 * A chai stall's counter, in metres from the foot of the stall: +x runs out
 * towards the river and the customer, +z along the ghat.
 */
export const CHAI_STALL = {
  /** The top of the counter. */
  top: 1.01,
  /** The charcoal stove, at the chaiwala's right hand; the kettle sits on it between pours. */
  stove: { x: 0.55, z: -0.5 },
  /** In front of the stove, where a kulhad is filled and taken from. */
  counter: { x: 0.95, z: -0.5 },
  /** Where a snack is set down on its leaf plate, within his reach. */
  plate: { x: 1.0, z: -0.1 },
  /** He sits cross-legged on a cushion at the front of the counter, facing the customer. */
  seat: { x: 0.5, z: 0.12 },
} as const;

/** Food is set down on the counter this long after it is ordered. */
export const SET_OUT_AT = 0.6;

/**
 * Where the traveler's right hand closes in the `offer` pose, measured from his feet
 * while he faces the counter: this far in front, this far to his right, and this
 * far above the counter top, holding a cup by its lower half. He stands here so the
 * hand arrives on the cup instead of the cup flying to the hand.
 */
export const STALL_REACH = 0.498;
export const STALL_HAND_OFFSET = 0.228;
export const CUP_GRIP = 0.03;

/** When the stream of chai runs, in seconds after the order. */
export function pourWindow(prep: number): { start: number; end: number } {
  return { start: 1, end: Math.max(1.6, prep - 0.95) };
}

/** The chaiwala's right hand through one order, each part 0..1 unless noted. */
export interface ServeMotion {
  /** From his knee to the kettle's handle. */
  reach: number;
  /** The kettle from the stove up to pouring height. */
  lift: number;
  /** The kettle tipped to pour. */
  tilt: number;
  /** Raising and lowering the kettle mid-pour to stretch the stream, -1..1. */
  pull: number;
  flowing: boolean;
  /** Leaning over to set a plate down. */
  offer: number;
}

export function serveMotion(t: number, offer: StallOffer, out: ServeMotion): ServeMotion {
  out.reach = out.lift = out.tilt = out.pull = out.offer = 0;
  out.flowing = false;
  if (!(t >= 0)) return out;
  if (!offer.drink) {
    out.offer = smooth((t - 0.1) / 0.45) * (1 - smooth((t - SET_OUT_AT - 0.2) / 0.45));
    return out;
  }
  const { start, end } = pourWindow(offer.prep);
  out.reach = smooth((t - 0.1) / 0.4) * (1 - smooth((t - end - 0.5) / 0.4));
  out.lift = smooth((t - 0.5) / 0.45) * (1 - smooth((t - end) / 0.45));
  out.tilt = smooth((t - 0.72) / 0.3) * (1 - smooth((t - end + 0.12) / 0.25));
  out.pull = Math.sin((t - start) * Math.PI * 1.6) * smooth((t - start) / 0.35) * smooth((end - t) / 0.35);
  out.flowing = t >= start && t < end;
  return out;
}

const VENDORS = ['Raju', 'Pappu', 'Shambhu', 'Guddu', 'Munna', 'Bablu', 'Chhotu'];

/** Every stall pours both chais; the snacks alternate so neighbouring stalls feel different. */
export function stallMenu(ghatIndex: number): StallItem[] {
  return ghatIndex % 2 ? ['kulhad', 'masala', 'kachori', 'jalebi'] : ['kulhad', 'masala', 'samosa', 'biscuit'];
}

export function stallVendor(ghatIndex: number): string {
  return VENDORS[(ghatIndex % VENDORS.length + VENDORS.length) % VENDORS.length];
}

export type SnackPhase = 'walk' | 'wait' | 'take' | 'enjoy' | 'toss' | 'done';
/** Moments the engine answers with sound, particles and a word from the stall. */
export type SnackEvent = 'served' | 'taken' | 'portion' | 'finished' | 'tossed' | 'done';

export interface SnackPose { from: TravelerPose; to: TravelerPose; mix: number; weight: number }

const TAKE_SECONDS = 0.95;
/** The hand closes on the cup this far into taking it. */
export const TAKEN_AT = 0.45;
const PORTION_SECONDS = 1.7;
/** The cup is at the lips, or the teeth close, this far into a sip or bite. */
const PORTION_AT = 0.8;
const TOSS_SECONDS = 1.3;
export const TOSSED_AT = 0.5;
const FIRST_REST = 0.6;
const REST = 2.1;

/**
 * One order at a stall: walk to the counter, wait while it is poured or
 * served, take it, then a sip or bite whenever you stand still. Chai ends by
 * dashing the empty kulhad on the ground, as it is meant to be.
 */
export class SnackSession {
  phase: SnackPhase = 'walk';
  /** Sips or bites finished. */
  taken = 0;
  private clock = 0;
  private rest = 0;
  /** Seconds into the current sip or bite; -1 between them. */
  private action = -1;
  private readonly current: SnackPose = { from: 'offer', to: 'hold', mix: 0, weight: 0 };

  constructor(readonly offer: StallOffer) {}

  /** Seconds spent in the current phase. */
  get elapsed(): number {
    return this.clock;
  }

  /** Walking up, waiting and taking it play out on their own; after that you are free to wander. */
  get scripted(): boolean {
    return this.phase === 'walk' || this.phase === 'wait' || this.phase === 'take';
  }

  get held(): boolean {
    return this.phase === 'enjoy' || this.phase === 'toss' && this.clock < TOSSED_AT || this.phase === 'take' && this.clock >= TAKEN_AT;
  }

  get sipping(): boolean {
    return this.action >= 0;
  }

  /** Reached the counter (or gave up on reaching it); the order is placed. */
  arrive(): void {
    if (this.phase === 'walk') this.enter('wait');
  }

  /** How much of the tea or food is gone, 0..1, easing down through each sip or bite. */
  get consumed(): number {
    const portions = this.offer.portions;
    if (this.action < 0) return Math.min(1, this.taken / portions);
    const before = this.action < PORTION_AT ? this.taken : this.taken - 1;
    return Math.min(1, (before + smooth((this.action - PORTION_AT + 0.3) / 0.6)) / portions);
  }

  advance(dt: number, still: boolean): SnackEvent[] {
    if (!Number.isFinite(dt) || dt < 0) throw new Error('Snack time must be finite.');
    const events: SnackEvent[] = [];
    const before = this.clock;
    this.clock += dt;
    switch (this.phase) {
      case 'walk':
        break;
      case 'wait':
        if (this.clock >= this.offer.prep) {
          events.push('served');
          this.enter('take');
        }
        break;
      case 'take':
        if (before < TAKEN_AT && this.clock >= TAKEN_AT) events.push('taken');
        if (this.clock >= TAKE_SECONDS) this.enter('enjoy');
        break;
      case 'enjoy':
        if (this.action >= 0) {
          const was = this.action;
          this.action += dt;
          if (was < PORTION_AT && this.action >= PORTION_AT) {
            this.taken++;
            events.push('portion');
          }
          if (this.action >= PORTION_SECONDS) {
            this.action = -1;
            this.rest = 0;
            if (this.taken >= this.offer.portions) {
              events.push('finished');
              if (this.offer.drink) this.enter('toss');
              else {
                this.enter('done');
                events.push('done');
              }
            }
          }
        } else if (still) {
          this.rest += dt;
          if (this.rest >= (this.taken ? REST : FIRST_REST)) this.action = 0;
        } else this.rest = 0;
        break;
      case 'toss':
        if (before < TOSSED_AT && this.clock >= TOSSED_AT) events.push('tossed');
        if (this.clock >= TOSS_SECONDS) {
          this.enter('done');
          events.push('done');
        }
        break;
      case 'done':
        break;
    }
    return events;
  }

  /**
   * The right arm: out across the counter, back in holding it, up to the lips
   * for each sip or bite, and finally a flick down to throw the empty cup.
   */
  get pose(): SnackPose {
    const pose = this.current;
    pose.from = 'hold';
    pose.to = 'hold';
    pose.mix = 0;
    pose.weight = 1;
    switch (this.phase) {
      case 'walk':
      case 'done':
        pose.weight = 0;
        break;
      case 'wait':
        // The hand comes up, ready to take it, as it is finished.
        pose.from = 'hold';
        pose.to = 'offer';
        pose.weight = smooth((this.clock - this.offer.prep + 0.5) / 0.5);
        break;
      case 'take':
        // Out over the counter and down onto the cup, then back in holding it.
        if (this.clock < TAKEN_AT) {
          pose.from = 'hold';
          pose.to = 'offer';
          pose.mix = smooth(this.clock / TAKEN_AT);
        } else {
          pose.from = 'offer';
          pose.mix = smooth((this.clock - TAKEN_AT) / (TAKE_SECONDS - TAKEN_AT));
        }
        break;
      case 'enjoy':
        if (this.action >= 0) {
          pose.to = this.offer.drink ? 'sip' : 'bite';
          pose.mix = Math.min(smooth(this.action / 0.55), smooth((PORTION_SECONDS - this.action) / 0.6));
          // Food has no cup to throw: after the last bite the empty hand drops back to the side.
          if (!this.offer.drink && this.taken >= this.offer.portions) {
            pose.weight = 1 - smooth((this.action - PORTION_AT - 0.1) / (PORTION_SECONDS - PORTION_AT - 0.1));
          }
        }
        break;
      case 'toss':
        pose.to = 'toss';
        pose.mix = smooth(this.clock / TOSSED_AT);
        pose.weight = 1 - smooth((this.clock - TOSSED_AT - 0.15) / (TOSS_SECONDS - TOSSED_AT - 0.15));
        break;
    }
    return pose;
  }

  private enter(phase: SnackPhase): void {
    this.phase = phase;
    this.clock = 0;
    this.action = -1;
    this.rest = 0;
  }
}
