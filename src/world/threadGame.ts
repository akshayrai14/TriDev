import { getGhat, ghats } from '../data/ghats';
import type { Ghat, GhatId } from '../data/ghats';
import { ghatAt, ghatCenter, GHAT_LENGTH, groundAt, ROUTE_LENGTH, shoreX, spawnAt } from './ghatMath';
import { FOOTPATH_CENTER, RING_ROAD } from './edgeMath';
import { seededRandom } from './math';
import { availableCostume, MISSIONS } from './missions';
import type { Mission, Vehicle } from './missions';
import type { OutfitId } from './Traveler';
import type { RoadVehicle } from './roadMath';
import { BRIDGE, CHAPTER_ONE_END, diamondCourse, legAt, navikGate, RING_RISE } from './navik';
import { errandAt, LANE_Z, relicAt, RELICS } from './relics';
import type { Bottle, Errand, Relic, RoadInventory } from './relics';

export type Sky = 'dawn' | 'evening';
export type Mode = 'story' | 'sprint' | 'drive' | 'navik';
export type Power = RoadVehicle | 'ship' | 'carpet';
export const POWERS = {
  car: { count: 1, name: 'Kite car', key: '1' },
  ship: { count: 3, name: 'Pirate ship', key: '2' },
  carpet: { count: 6, name: 'Flying carpet', key: '3' },
  rickshaw: { count: 6, name: 'Auto-rickshaw', key: '4' },
} as const;

export function powerNamesAt(count: number): string {
  return Object.values(POWERS).filter(item => item.count === count).map(item => item.name).join(' + ');
}

export const SPRINT_LENGTH = 7;
const ROAD_REACH = 2.2;
// Keep the three mourning frontages out of play. Jalasen's piece is in the city, not on the sacred steps.
export const THREAD_GHATS = ghats.filter(g => !g.quiet || g.id === 'jalasen');
const sprints = ghats.filter((_, i) => i + SPRINT_LENGTH <= ghats.length &&
  ghats.slice(i, i + SPRINT_LENGTH).every(g => !g.quiet));

export interface Thread {
  id: GhatId;
  x: number;
  y: number;
  z: number;
  sky: Sky;
  site: 'Ganga' | 'promenade' | 'river steps' | 'upper steps' | 'Ring Road' | 'Malviya Bridge' | 'gali' | 'sky' | 'Assi Nala';
}

export interface Gate extends Thread {
  bundle?: number;
  vehicle: Vehicle;
  step: number;
  total: number;
  halfWidth: number;
}

const carLane = (RING_ROAD.carriageFrom + RING_ROAD.medianFrom) / 2;

function drivingGates(piece: Thread, index: number): Gate[] {
  const { x, z } = piece;
  const gate = (vehicle: Vehicle, step: number, halfWidth: number, gx = x, gz = z): Gate => ({
    ...piece, x: gx, z: gz, vehicle, step, halfWidth, total: vehicle === 'bike' ? 1 : 3,
  });
  if (index === 0) return [gate('boat', 1, 5, x, z - 72), gate('boat', 2, 5, x + 4, z - 36), gate('boat', 3, 5)];
  if (index === 1) return [1, 2, 3].map(step => {
    const gz = z - (3 - step) * 74;
    return gate('car', step, 2.45, shoreX(gz) + carLane + (step === 2 ? -1 : 1), gz);
  });
  if (index === 2) return [gate('bike', 1, 2.6)];
  return [gate('ship', index - 2, 11)];
}

const gateDepth = (gate: Gate) => gate.vehicle === 'ship' ? 5 : 2.6;

export function atGate(gate: Gate, x: number, z: number): boolean {
  if (gate.site === 'Malviya Bridge') return Math.abs(x - gate.x) <= 2.6 && Math.abs(z - gate.z) <= gate.halfWidth;
  return Math.abs(x - gate.x) <= gate.halfWidth && Math.abs(z - gate.z) <= gateDepth(gate);
}

/** Navik sails and flies south. The original story sails the opposite way. */
export function missedNavikGate(gate: Gate | null, z: number): boolean {
  return !!gate?.bundle && (gate.vehicle === 'ship' || gate.vehicle === 'carpet') && z > gate.z + gateDepth(gate);
}

export function launchPoint(gate: Gate) {
  const { x, z, vehicle } = gate;
  if (gate.site === 'Malviya Bridge') return { x: BRIDGE.start, z, yaw: -Math.PI / 2 };
  if (vehicle === 'carpet') return { x, z: z - 24, yaw: 0 };
  if (vehicle === 'ship' && gate.bundle) return { x, z: z - (gate.step === 1 ? 38 : 53), yaw: 0 };
  if (vehicle === 'boat') return { x, z: z - 36, yaw: 0 };
  if (vehicle === 'car') {
    const from = gate.bundle ? Math.max(LANE_Z, z - 74) : z - 74;
    return { x: shoreX(from) + carLane, z: from, yaw: 0 };
  }
  if (vehicle === 'ship') return { x, z: z + (gate.step === 1 ? 64 : 27), yaw: Math.PI };
  const from = z + 40;
  const startX = shoreX(from) - 0.5;
  return { x: startX, z: from, yaw: Math.atan2(x - startX, z - from) };
}

export interface StorySave {
  seed: number;
  collected: readonly GhatId[];
  outfit?: OutfitId;
}

export interface ThreadView extends StorySave, RoadInventory {
  mode: Mode;
  relic: Relic;
  points: number;
  drive: RoadVehicle | null;
  broken: number;
  mission: Mission | null;
  gate: Gate | null;
  inGate: boolean;
  outfit: OutfitId;
  sky: Sky;
  seconds: number;
  target: Thread | null;
  total: number;
  course: readonly Thread[];
}

export type Entry = { mode: 'walk'; id: GhatId } | { mode: 'drive'; vehicle: RoadVehicle }
  | ({ mode: 'navik'; count: number; points?: number; outfit?: OutfitId; intro?: boolean; relic?: Relic } & RoadInventory)
  | { mode: 'story' | 'sprint'; seed: number; collected?: readonly GhatId[]; outfit?: OutfitId };

function piece(ghat: Ghat, index: number, sky: Sky, sprint: boolean, variant: number): Thread {
  const { id, appearance } = ghat;
  const z = ghatCenter(ghat) - 2.6;
  let offset = -0.5;
  let site: Thread['site'] = 'promenade';
  if (!sprint && index < 6) {
    const sky = index % 2 === 0 ? 'dawn' : 'evening';
    if (index === 1) return { id, sky, site: 'Ring Road', x: shoreX(z) + carLane + 1, z, y: RING_ROAD.surface };
    if (index === 2) {
      const x = shoreX(z) - 0.5;
      return { id, sky, site, x, z, y: groundAt(x, z) };
    }
    return { id, sky, site: 'Ganga', x: index === 0 ? 43 : 116, z, y: 0 };
  }
  if (!sprint && (ghat.quiet || index % 9 === 7)) {
    offset = FOOTPATH_CENTER;
    site = 'Ring Road';
  } else if (!sprint && index % 3 === 2) {
    offset = Math.max(appearance.walkTo + 1.5, 6.6);
    site = 'river steps';
  } else if (!sprint && index > 2 && index % 3 === 0) {
    offset = appearance.walkFrom - 1.2;
    site = 'upper steps';
  } else if (sprint && index > 0) {
    // This strip stays clear of landings, palms, parasols and stall counters at every ghat.
    offset = variant > 0.5 ? -0.5 : -1.4;
  }
  const x = shoreX(z) + offset;
  return { id, sky, site, x, z, y: groundAt(x, z) };
}

export function weaveCourse(mode: Mode, seed: number): Thread[] {
  if (mode === 'navik') return diamondCourse(THREAD_GHATS);
  if (mode === 'drive') return [21, 17, 13, 9, 5, 1].map(index => {
    const z = ghatCenter(ghats[index]);
    return { id: ghats[index].id, x: shoreX(z) + carLane, z, y: RING_ROAD.surface, sky: 'dawn', site: 'Ring Road' };
  });
  const sprint = mode === 'sprint';
  const start = sprints[seed % sprints.length].index;
  const route = sprint ? ghats.slice(start, start + SPRINT_LENGTH) : THREAD_GHATS;
  const random = seededRandom(seed + 713);
  let sky: Sky = 'dawn';
  return route.map((ghat, i) => {
    if (i === 1 || (i > 1 && random() < 0.64)) sky = sky === 'dawn' ? 'evening' : 'dawn';
    return piece(ghat, i, sky, sprint, random());
  });
}

export function approach(thread: Thread) {
  if (thread.site === 'Ring Road') {
    const z = thread.z + 7;
    const x = shoreX(z) + FOOTPATH_CENTER;
    return { x, y: groundAt(x, z), z };
  }

  return spawnAt(thread.id);
}

export function needsGate(x: number, z: number, thread: Thread): boolean {
  if (Math.abs(thread.z - z) > 2 * GHAT_LENGTH) return true;
  const local = x - shoreX(z);
  if (thread.site === 'Ring Road') return local > -90;
  return local < -25;
}

/** The two skies share a map. Being at the right place is only half the puzzle. */
export class ThreadGame {
  readonly course: readonly Thread[];
  readonly mode: Mode;
  readonly drive: RoadVehicle | null;
  broken = 0;
  readonly seed: number;
  private remaining = new Map<GhatId, Thread>();
  private gathered: readonly GhatId[];
  private gates: Gate[];
  private costume: OutfitId = 'traveler';
  private progress: Relic = 'none';
  private roadPoints?: number;
  private cargo?: Bottle;
  sky: Sky = 'dawn';
  seconds = 0;
  points = 0;

  constructor(entry: Exclude<Entry, { mode: 'walk' }>) {
    this.mode = entry.mode;
    this.drive = entry.mode === 'drive' ? entry.vehicle : null;
    this.seed = 'seed' in entry ? entry.seed : 0;
    this.course = weaveCourse(this.mode, this.seed);
    for (const thread of this.course) this.remaining.set(thread.id, thread);
    this.gathered = entry.mode === 'story' ? (entry.collected ?? []).filter(id => this.remaining.delete(id)) : [];
    this.gates = this.drive ? this.course.map((piece, index) => ({
      ...piece, vehicle: 'car', step: index + 1, total: this.course.length, halfWidth: 3.5,
    })) : this.mode === 'story' ? this.course.slice(0, 6).flatMap((piece, index) =>
      this.remaining.has(piece.id) ? drivingGates(piece, index) : []) : [];
    if (entry.mode === 'navik') {
      if (!Number.isInteger(entry.count) || entry.count < 0 || entry.count >= this.course.length) throw new Error('Invalid diamond checkpoint');
      this.gathered = this.course.slice(0, entry.count).map(piece => piece.id);
      this.progress = relicAt(entry.count, entry.relic);
      this.points = entry.points ?? entry.count * 100;
      if (this.progress === 'bottle' || this.progress === 'cargo') this.cargo = entry.bottle ?? 'Black Pearl';
      if (entry.count >= CHAPTER_ONE_END && (this.progress === 'sword' || this.progress === 'parked' || this.cargo)) {
        // Legacy saves only have a total. Keep the most Chapter 1 points that total can account for.
        this.roadPoints = entry.roadPoints ?? Math.min(CHAPTER_ONE_END * 150, this.points - (entry.count - CHAPTER_ONE_END) * 100);
      }
      for (const id of this.gathered) this.remaining.delete(id);
      this.enterLeg();
    }
    if ((entry.mode === 'story' || entry.mode === 'navik') && entry.outfit) this.equip(entry.outfit);
  }

  get leg() { return this.mode === 'navik' ? legAt(this.count, this.progress) : undefined; }
  get relic() { return this.progress; }
  get bottle() { return this.cargo; }
  get errand() { return this.mode === 'navik' ? errandAt(this.count, this.progress) : null; }

  finishErrand(action: Exclude<Errand, 'swim'>, bottle?: Bottle): boolean {
    if (this.errand !== action) return false;
    if (action === 'shop') {
      if (!bottle) return false;
      this.cargo = bottle;
    }
    if (action === 'throw') {
      if (this.cargo !== 'Black Pearl') return false;
      this.cargo = undefined;
      this.roadPoints = undefined;
    }
    this.progress = RELICS[RELICS.indexOf(this.progress) + 1];
    if (action === 'board' || action === 'return') this.enterLeg();
    return true;
  }

  loseBottle(): Bottle | undefined {
    if (this.errand !== 'throw' || !this.cargo || this.cargo === 'Black Pearl' || this.roadPoints === undefined) return;
    const lost = this.cargo;
    this.cargo = undefined;
    this.points = this.roadPoints;
    this.progress = 'sword';
    this.gathered = this.gathered.slice(0, CHAPTER_ONE_END);
    this.remaining.clear();
    for (const piece of this.course.slice(CHAPTER_ONE_END)) this.remaining.set(piece.id, piece);
    this.enterLeg();
    return lost;
  }

  reachShip(distance: number): Thread | null {
    if (this.errand !== 'swim' || !(distance >= 0 && distance <= 13)) return null;
    return this.gather(this.next!, true, 10);
  }

  private enterLeg() {
    this.costume = this.leg!.outfit;
    this.sky = this.next!.sky;
    const gate = navikGate(this.next!, this.count);
    this.gates = gate ? [gate] : [];
  }

  get complete(): boolean { return !this.remaining.size; }
  get next(): Thread | undefined { return this.remaining.values().next().value; }
  get count(): number { return this.gathered.length; }
  get outfit(): OutfitId { return this.costume; }
  get gate(): Gate | null {
    return this.errand ? null : this.gates[0] ?? null;
  }

  get mission(): Mission | null {
    if (this.mode !== 'story' || this.complete) return null;
    const index = this.course.indexOf(this.next!);
    return MISSIONS.find(mission => index < mission.end) ?? null;
  }

  equip(id: OutfitId): boolean {
    if (this.mode !== 'story' && this.mode !== 'navik'
      || !availableCostume(id, this.count, this.mode === 'navik' ? this.progress : undefined)) return false;
    this.costume = id;
    return true;
  }

  unlocked(power: Power): boolean {
    if (this.mode === 'navik') return power === 'ship' ? this.progress === 'helm' : this.count >= ({ car: 10, carpet: 70, rickshaw: 20 })[power];
    return this.mode === 'story' && this.count >= POWERS[power].count;
  }

  at(id: GhatId): Thread | undefined {
    return this.remaining.get(id);
  }

  nearest(x: number, z: number, driving?: -1 | 1): Thread | null {
    if (this.gate) return this.gate;
    if (this.mode === 'navik') return this.next ?? null;
    if (driving) {
      let road: Thread | null = null;
      let best = Infinity;
      for (const thread of this.remaining.values()) {
        if (thread.site !== 'Ring Road') continue;
        const ahead = (thread.z - z) * driving;
        // Favour the current carriageway; only recommend a turn when nothing remains ahead.
        const distance = Math.abs(ahead) + (ahead < -ROAD_REACH ? ROUTE_LENGTH : 0);
        if (distance < best) {
          road = thread;
          best = distance;
        }
      }
      if (road) return road;
    }
    const mission = this.mission;
    const here = ghatAt(z).id;
    let nearest: Thread | null = null;
    let distance = Infinity;
    for (let i = mission?.start ?? 0; i < (mission?.end ?? this.course.length); i++) {
      const thread = this.course[i];
      if (!this.remaining.has(thread.id)) continue;
      if (thread.id === here) return thread;
      const d = (x - thread.x) ** 2 + (z - thread.z) ** 2;
      if (d < distance) { nearest = thread; distance = d; }
    }
    return nearest;
  }

  collect(x: number, y: number, z: number, vehicle?: Vehicle | 'rickshaw', bell = false): Thread | null {
    const gate = this.gate;
    if (this.leg?.id === 'shadow' || this.errand) return null;
    const thread = this.mode === 'navik' ? this.next : this.at(gate?.id ?? ghatAt(z).id);
    if (!thread || thread.sky !== this.sky) return null;
    if (gate) {
      if (vehicle !== (this.drive ?? gate.vehicle) || (vehicle === 'bike' && !bell)) return null;
      if ((vehicle === 'carpet' && Math.hypot((x - gate.x) / gate.halfWidth, (y - gate.y) / RING_RISE) > 1)
        || (gate.site === 'Malviya Bridge' && Math.abs(y - gate.y) > 1)) return null;
      // Course gates span the entire southbound road. Score on crossing, after bumper contact.
      if (this.drive ? z < gate.z || Math.abs(x - gate.x) > gate.halfWidth : !atGate(gate, x, z)) return null;
      this.gates.shift();
      if (this.gate?.id === gate.id) return null;
    } else if (vehicle) {
      if (vehicle !== 'car' && vehicle !== 'rickshaw') return null;
      if (thread.site !== 'Ring Road' || Math.abs(thread.z - z) > ROAD_REACH) return null;
    } else if (Math.abs(y - thread.y) > 1.2 || Math.hypot(thread.x - x, thread.z - z) > 1.85) return null;
    const error = thread.site === 'Malviya Bridge' || thread.site === 'gali' ? Math.abs(z - thread.z)
      : Math.hypot(x - thread.x, vehicle === 'carpet' ? y - thread.y : 0);
    return this.gather(thread, error < (gate ? gate.halfWidth * 0.32 : 0.6), gate?.bundle);
  }

  defeatShadow(): Thread | null {
    if (this.leg?.id !== 'shadow' || this.progress !== 'helm') return null;
    this.sky = 'dawn';
    return this.gather(this.next!);
  }

  private gather(thread: Thread, centered = false, bundle = 1): Thread {
    const before = this.leg;
    const pieces = bundle === 1 ? [thread] : this.course.slice(this.count, this.count + bundle - this.count % bundle);
    if (before) this.points += (centered ? 150 : 100) * pieces.length;
    for (const piece of pieces) this.remaining.delete(piece.id);
    this.gathered = [...this.gathered, ...pieces.map(piece => piece.id)];
    if (before && this.next) {
      if (this.count === CHAPTER_ONE_END) this.roadPoints = this.points;
      if (before !== this.leg) this.enterLeg();
      else {
        const gate = navikGate(this.next, this.count);
        if (gate) this.gates = [gate];
      }
    }
    return thread;
  }

  view(x: number, z: number, driving?: -1 | 1): ThreadView {
    return {
      mode: this.mode, relic: this.progress, bottle: this.cargo, roadPoints: this.roadPoints,
      points: this.points, mission: this.mission, gate: this.gate, outfit: this.costume, seed: this.seed,
      inGate: !!this.gate && atGate(this.gate, x, z),
      sky: this.sky, seconds: this.seconds + this.broken * 2, target: this.nearest(x, z, driving),
      drive: this.drive, broken: this.broken,
      total: this.course.length, collected: this.gathered, course: this.course,
    };
  }
}

export function timeLabel(seconds: number): string {
  const tenths = Math.floor(seconds * 10);
  return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10;
}

export function threadName(thread: Thread): string {
  return getGhat(thread.id).name + ' / ' + thread.site;
}
