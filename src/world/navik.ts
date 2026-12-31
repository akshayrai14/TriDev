import { getGhat } from '../data/ghats';
import type { Ghat } from '../data/ghats';
import { ASSI_STREAM, RAJ_TRACK_Z, RING_ROAD, STREAM_MOUTH } from './edgeMath';
import { ghatCenter, groundAt, RIVER_EDGE, shoreX } from './ghatMath';
import { TRAIN } from './trainMath';
import type { Gate, Thread } from './threadGame';
import type { Relic } from './relics';
import { LANE_Z, MOORING, SHOP } from './relics';

export const BRIDGE = {
  z: RAJ_TRACK_Z, surface: 19.25, halfWidth: 5.2,
  start: 648, portal: 592, finish: shoreX(RAJ_TRACK_Z) - 62,
  rollIn: 20, herdSpeed: 17, lead: 44,
};
export const SPAN = { west: 32, east: 158, runup: 43, speed: 33, assist: 180 / 3.6 };
export const FREIGHT = {
  start: 458, speed: 32, length: 36, width: 5.2, roof: TRAIN.railTopY + 3.86,
  get hitch() { return TRAIN.locoLength + TRAIN.gap + this.length / 2; },
};
export const FORK = {
  points: 78, separation: 15, prompt: 62, hold: 55, landing: SPAN.west - 10,
  floor: TRAIN.railTopY + 0.015, halfWidth: 3.25, flight: 1.68, settle: 0.52,
};

// Travelling west, the train curves right (north). The left line continues into Rajghat.
export function freightOffset(x: number) {
  const u = Math.min(1, Math.max(0, (FORK.points - x) / (FORK.points - SPAN.west)));
  return -FORK.separation * u * u * (3 - 2 * u);
}

/** Each rigid body spans its two outer bogies, not the tangent at its centre. */
export function freightPose(x: number, wheelbase = 31.2) {
  const front = freightOffset(x - wheelbase / 2), back = freightOffset(x + wheelbase / 2);
  return { offset: (front + back) / 2, yaw: Math.atan2(front - back, wheelbase) };
}

// Relative to the straight track below. Deck segments and tyre contacts
// sample the same bends, with room to straighten before the torn edge.
export function bridgeBend(x: number) {
  if (x <= 214 || x >= 534) return 0;
  const a = Math.sin((x - 214) * Math.PI / 160);
  return -7.4 * a * Math.abs(a);
}

export const SHOULDERS = [
  { west: 434, east: 466, side: -1 },
  { west: 280, east: 312, side: 1 },
] as const;
export const CRACK = { reach: 126, width: 4.65, drop: 24 };

export const WHIRLPOOL_GATES = [50, 60] as const;
export const MOUTH = { x: STREAM_MOUTH - 3, z: (ASSI_STREAM.from + ASSI_STREAM.to) / 2 };
export const RING_RISE = 3.8;
const landingZ = ghatCenter(getGhat('raj')) - 0.55;
export const LANDING = { x: shoreX(landingZ) + RIVER_EDGE, z: landingZ };
export const CHAPTER_ONE_END = 20;
export const LEGS = [
  { id: 'bridge', chapter: 1, title: 'The crossing', until: 10, outfit: 'street' },
  { id: 'lanes', chapter: 1, title: 'Through the gallis', until: CHAPTER_ONE_END, outfit: 'street' },
  { id: 'road', chapter: 2, title: 'The brass lantern', until: 30, outfit: 'street' },
  { id: 'ghats', chapter: 2, title: 'A sea in glass', until: 40, outfit: 'street' },
  { id: 'ship', chapter: 3, title: 'The Black Pearl', until: 70, outfit: 'captain' },
  { id: 'flight', chapter: 3, title: 'Sail the sky', until: 80, outfit: 'prince' },
  { id: 'shadow', chapter: 3, title: 'The last diamond', until: 81, outfit: 'prince' },
] as const;
export type Leg = typeof LEGS[number]['id'];
export const legAt = (count: number, relic?: Relic) => LEGS.find(leg => count < leg.until || count === leg.until && (
  leg.id === 'road' && (relic === 'sword' || relic === 'parked' || relic === 'bottle') ||
  leg.id === 'ghats' && relic === 'afloat'));

/** Each landmark still contributes one unique diamond. The crossing, ship approach
 * and three sailing gates each carry a whole string of ten. */
export function diamondCourse(ghats: readonly Ghat[]): Thread[] {
  const north = [...ghats].reverse();
  const raj = north.findIndex(ghat => ghat.id === 'raj');
  [north[0], north[raj]] = [north[raj], north[0]];
  return north.map(({ id }, index): Thread => {
    const leg = legAt(index)!.id;
    const z = leg === 'road' ? SHOP.z - 6 - (29 - index) * 15 : ghatCenter(getGhat(id));
    const bank = shoreX(z);
    if (leg === 'bridge') return { id, x: BRIDGE.finish, y: FORK.floor, z: BRIDGE.z, site: 'Malviya Bridge', sky: 'dawn' };
    if (leg === 'lanes') {
      const x = shoreX(LANE_Z) - 42 - (index - 10) * 6;
      return { id, x, y: groundAt(x, LANE_Z), z: LANE_Z, site: 'gali', sky: 'dawn' };
    }
    if (leg === 'road') return {
      id, x: bank + (RING_ROAD.carriageFrom + RING_ROAD.medianFrom) / 2, y: RING_ROAD.surface, z, site: 'Ring Road', sky: 'evening',
    };
    if (leg === 'ghats') return { id, x: MOORING.x - 12, y: 0, z: MOORING.z + 3.6, site: 'Ganga', sky: 'evening' };
    if (leg === 'ship') {
      const bank = Math.floor((index - 40) / 10);
      return { id, x: MOORING.x + [0, 7, -5][bank], y: 0, z: MOORING.z + [38, 122, 250][bank], site: 'Ganga', sky: 'evening' };
    }
    if (leg === 'flight') return {
      id, x: 26 + 6 * Math.sin((index - 70) * 0.43), y: 16 + 6 * Math.sin((index - 70) * 0.48), z, site: 'sky', sky: 'dawn',
    };
    return { id, ...MOUTH, y: 0, site: 'Assi Nala', sky: 'evening' };
  });
}

export function navikGate(piece: Thread, count: number): Gate | null {
  const leg = legAt(count)!;
  const vehicle = leg.id === 'ship' ? 'ship' : leg.id === 'flight' ? 'carpet'
    : leg.id === 'bridge' || leg.id === 'road' ? 'car' : null;
  if (!vehicle) return null;
  const from = LEGS[LEGS.indexOf(leg) - 1]?.until ?? 0;
  const halfWidth = vehicle === 'ship' ? 11 : vehicle === 'carpet' ? 7 : leg.id === 'bridge' ? FORK.halfWidth : 3.5;
  const bundle = leg.id === 'bridge' || leg.id === 'ship' ? 10 : 1;
  return { ...piece, vehicle, step: Math.floor((count - from) / bundle) + 1, total: (leg.until - from) / bundle, halfWidth, bundle };
}
