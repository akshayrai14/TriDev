import * as THREE from 'three';
import type { EffectKind } from './audio';
import type { Magic } from './Magic';
import type { StingerId } from './music';
import type { OutfitId, Traveler } from './Traveler';

/** The colour of a change: sea-green for the captain, lamp turquoise for the prince, warm white for coming home. */
export type ChangeStyle = 'sea' | 'lamp' | 'home';

/** The beats of a change, in story seconds: the light gathers, the figure turns in it, and the new one steps out. */
export const CHANGE = {
  gather: 0.45,
  swap: 0.85,
  settle: 1.25,
  end: 1.6,
} as const;

const TINTS: Record<ChangeStyle, { smoke: string; spark: string }> = {
  sea: { smoke: '#3fa89a', spark: '#ffd98a' },
  lamp: { smoke: '#48c9d0', spark: '#ffd98a' },
  home: { smoke: '#fff1d6', spark: '#ffe3a3' },
};

const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (from: number, to: number, value: number) => {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const smoother = (from: number, to: number, value: number) => {
  const t = clamp01((value - from) / (to - from));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const finite = (t: number) => {
  if (!Number.isFinite(t)) throw new Error('Change time must be finite.');
  return t;
};
const playing = (t: number) => finite(t) > 0 && t < CHANGE.end;

/** The world's pace through a change: it slows as the light gathers and eases back as the figure settles. */
export function changeTimeScale(t: number): number {
  if (!playing(t)) return 1;
  return 1 - 0.55 * smooth(0.05, CHANGE.gather, t) * (1 - smooth(CHANGE.settle, CHANGE.end, t));
}

/** How brightly the figure glows, 0..1: full at the swap, so the costume changes inside the flash. */
export function changeGlow(t: number): number {
  if (!playing(t)) return 0;
  return t < CHANGE.swap ? smooth(0.1, CHANGE.swap, t) : 1 - smooth(CHANGE.swap + 0.05, CHANGE.end - 0.1, t);
}

/** Metres the figure floats off the ground while it turns. */
export function changeLift(t: number): number {
  if (!playing(t)) return 0;
  return 0.3 * smooth(0.15, CHANGE.swap - 0.1, t) * (1 - smooth(CHANGE.settle - 0.15, CHANGE.end, t));
}

/** How far the figure has turned: one whole turn, quickest through the swap, ending facing the way it began. */
export function changeSpin(t: number): number {
  if (finite(t) <= 0) return 0;
  return TAU * smoother(0.2, CHANGE.settle + 0.1, t);
}

/** How much of the view the close orbit takes. */
export function changeShot(t: number): number {
  if (!playing(t)) return 0;
  return smooth(0, 0.3, t) * (1 - smooth(CHANGE.settle, CHANGE.end, t));
}

/** The lens closes in a little on the figure. */
export function changeZoom(t: number): number {
  if (!playing(t)) return 1;
  return 1 - 0.16 * smooth(0.05, 0.6, t) * (1 - smooth(CHANGE.settle - 0.1, CHANGE.end, t));
}

/** Swirling motes to release per story second. */
export function changeSwirlRate(t: number): number {
  if (!playing(t) || t > CHANGE.swap + 0.15) return 0;
  return 150 * smooth(0, 0.3, t);
}

export interface ChangeHost {
  readonly traveler: Traveler;
  readonly camera: THREE.Camera;
  /** The shared particle pool, made on first use. */
  magic(): Magic;
  sting(id: StingerId, strength?: number): void;
  sound(kind: EffectKind, strength?: number): void;
}

/**
 * One figure, many characters: a short slow-motion change in a swirl of light, the costume swapped
 * at the brightest moment so it is never seen to pop. The world slows while it plays.
 */
export class Transformation {
  private time = -1;
  private to: OutfitId = 'traveler';
  private style: ChangeStyle = 'home';
  private swapped = true;
  private then: (() => void) | null = null;
  private yaw = 0;
  private orbit = 0;
  private motes = 0;
  private posing = false;
  private readonly center = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();

  constructor(private readonly host: ChangeHost) {}

  get active(): boolean {
    return this.time >= 0;
  }

  /** While it plays the figure stands in the light: no walking, jumping or interacting. */
  get cutscene(): boolean {
    return this.active;
  }

  get timeScale(): number {
    return this.active ? changeTimeScale(this.time) : 1;
  }

  get zoom(): number {
    return this.active ? changeZoom(this.time) : 1;
  }

  /** Who the figure is turning into, while a change plays. */
  get becoming(): OutfitId | null {
    return this.active ? this.to : null;
  }

  get debug() {
    return { time: this.time, to: this.to, style: this.style, swapped: this.swapped, scale: this.timeScale, outfit: this.host.traveler.outfit };
  }

  /**
   * Starts a change into `to`; `then` runs once the figure has settled. A figure already dressed that
   * way runs `then` at once. Returns false while another change is still playing.
   */
  begin(to: OutfitId, style: ChangeStyle, then?: () => void): boolean {
    if (this.active) return false;
    const { traveler, camera } = this.host;
    if (to === traveler.outfit) {
      then?.();
      return true;
    }
    this.to = to;
    this.style = style;
    this.then = then ?? null;
    this.swapped = false;
    this.time = 0;
    this.motes = 0;
    const player = traveler.group;
    this.forward.set(0, 0, 1).applyQuaternion(player.quaternion);
    this.yaw = Math.atan2(this.forward.x, this.forward.z);
    this.orbit = Math.atan2(camera.position.x - player.position.x, camera.position.z - player.position.z);
    this.host.sting('transform');
    this.host.sound('whoosh', 0.7);
    return true;
  }

  /** Changes at once, without the show, as when travelling to another ghat. A change in progress is dropped. */
  snap(to: OutfitId): void {
    this.stop();
    this.host.traveler.setOutfit(to);
  }

  /** Advances by story seconds, which already carry the slow motion. */
  update(dt: number): void {
    if (!this.active) return;
    if (!Number.isFinite(dt) || dt < 0) throw new Error('A change needs finite time.');
    this.time += dt;
    const t = this.time;
    const { traveler } = this.host;
    const tint = TINTS[this.style];
    traveler.setGlow(changeGlow(t));
    this.centre();
    this.motes += changeSwirlRate(t) * dt;
    const count = Math.floor(this.motes);
    if (count > 0) {
      this.motes -= count;
      this.host.magic().swirl(this.center, 0.75, 1.9, count, tint.smoke);
    }
    if (!this.swapped && t >= CHANGE.swap) {
      this.swapped = true;
      traveler.setOutfit(this.to);
      this.host.magic().burst(this.center, 80, tint.spark);
      this.host.sound('whoosh', 1);
    }
    if (t >= CHANGE.end) {
      const then = this.then;
      this.stop();
      then?.();
    }
  }

  /** Arms open to the light and the head lifts. Call on foot, before the traveler is updated. */
  pose(): void {
    if (!this.active) {
      this.clearPose();
      return;
    }
    const t = this.time;
    const open = smooth(0.05, 0.4, t) * (1 - smooth(CHANGE.settle - 0.1, CHANGE.end, t));
    this.host.traveler.setAction('balance', 'swan', smooth(0.3, CHANGE.swap, t), open);
    this.posing = true;
  }

  /** Lifts and turns the figure once the walk has placed it for the frame. */
  place(): void {
    if (!this.active) return;
    const player = this.host.traveler.group;
    player.position.y += changeLift(this.time);
    this.turn.setFromAxisAngle(UP, this.yaw + changeSpin(this.time));
    player.quaternion.copy(this.turn);
  }

  /** A slow close orbit around the figure, from where the camera already was. Returns the shot's weight. */
  shot(player: THREE.Vector3, position: THREE.Vector3, target: THREE.Vector3): number {
    if (!this.active) return 0;
    const t = this.time;
    const angle = this.orbit + 0.85 * smooth(0, CHANGE.end, t);
    const lift = changeLift(t);
    position.set(player.x + Math.sin(angle) * 3.1, player.y + 1.35, player.z + Math.cos(angle) * 3.1);
    target.set(player.x, player.y + 1.05 + lift * 0.5, player.z);
    return changeShot(t);
  }

  dispose(): void {
    this.stop();
  }

  private stop(): void {
    if (!this.active) return;
    if (!this.swapped) this.host.traveler.setOutfit(this.to);
    this.swapped = true;
    this.time = -1;
    this.then = null;
    this.host.traveler.setGlow(0);
    this.clearPose();
  }

  private centre(): void {
    const p = this.host.traveler.group.position;
    this.center.set(p.x, p.y, p.z);
  }

  private clearPose(): void {
    if (!this.posing) return;
    this.host.traveler.clearAction();
    this.posing = false;
  }
}
