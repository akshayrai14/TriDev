import { getGhat, ghats, type GhatId } from '../data/ghats';
import { sandCamps } from './animalMath';
import { boatDocks } from './boatMath';
import { FOOTPATH_CENTER, RAJ_TRACK_Z } from './edgeMath';
import { allGaliPlans } from './galiMath';
import { CITY_EDGE, GHAT_LENGTH, ghatCenter, resolveWalk, sandEdge, shoreX, spawnAt, type Solid } from './ghatMath';
import { COUNTER, MANDIR } from './relics';
import { roadCenter } from './roadMath';

export interface Point { x: number; z: number }
export interface Destination extends Point { name: string; id?: GhatId; sand?: boolean }
export function ghatPin(id: GhatId): Destination {
  return { id, name: getGhat(id).name, ...spawnAt(id) };
}

export const citySites: Destination[] = [
  { x: COUNTER.x - 1, z: COUNTER.z, name: 'Brass Lantern pawn shop' },
  { x: MANDIR.x + 1.4, z: MANDIR.z, name: 'Mandir courtyard' },
  ...sandCamps.map(({ x, z }, i) => ({ x: x - 7, z, sand: true, name: `Horse & camel camp ${i + 1}` })),
];

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const at = (z: number, offset: number): Point => ({ x: shoreX(z) + offset, z });
const key = ({ x, z }: Point) => `${x.toFixed(2)},${z.toFixed(2)}`;
const southFirst = (a: Point, b: Point) => b.z - a.z;
const placeOnWalk = (z: number) => at(z, -0.7);

interface Junction extends Point { links: Map<Junction, number> }
type Segment = [Junction, Junction];

function clear(a: Point, b: Point, solids: readonly Solid[]) {
  const near = solids.filter(o => o.minX < Math.max(a.x, b.x) + 0.3 && o.maxX > Math.min(a.x, b.x) - 0.3
    && o.minZ < Math.max(a.z, b.z) + 0.3 && o.maxZ > Math.min(a.z, b.z) - 0.3);
  const end = resolveWalk(a.x, a.z, b.x - a.x, b.z - a.z, near);
  return distance(end, b) < 0.03;
}

function buildStreets() {
  const junctions = new Map<string, Junction>();
  const segments: Segment[] = [];
  const node = (p: Point) => {
    const id = key(p);
    let n = junctions.get(id);
    if (!n) {
      n = { x: p.x, z: p.z, links: new Map() };
      junctions.set(id, n);
    }
    return n;
  };
  function join(from: Point, to: Point) {
    const a = node(from), b = node(to);
    if (a === b || a.links.has(b)) return;
    const d = distance(a, b);
    a.links.set(b, d);
    b.links.set(a, d);
    segments.push([a, b]);
  }
  const promenade: Point[] = [], pavement: Point[] = [];
  const plans = allGaliPlans();
  for (const { ghat, lanes, solids } of plans) {
    const center = ghatCenter(ghats[ghat]);
    promenade.push(spawnAt(ghats[ghat].id));
    const nearby = [...solids, ...(plans[ghat - 1]?.solids ?? []), ...(plans[ghat + 1]?.solids ?? [])];
    for (const lane of lanes) {
      const a = { x: lane.x1, z: lane.z1 }, b = { x: lane.x2, z: lane.z2 };
      if (lane.kind === 'footpath') {
        pavement.push(a, b);
        continue;
      }
      if (Math.abs(a.z - RAJ_TRACK_Z) < 4 && [-48, -68, -88].some(x => Math.abs(a.x - x) < 2 || Math.abs(b.x - x) < 2)) continue;
      if (!clear(a, b, nearby)) continue;
      join(a, b);
      if (lane.kind !== 'mouth' || Math.abs(a.z - center) < 10) continue;
      // The direct line from a mouth to the river runs through the terrace houses.
      // Take the steps between two frontages, on this ghat's side of the boundary.
      const z = center + Math.sign(a.z - center) * (GHAT_LENGTH / 2 - 0.68);
      const corner = at(z, CITY_EDGE), walk = placeOnWalk(z);
      join(a, corner);
      join(corner, walk);
      promenade.push(walk);
    }
  }
  for (const site of citySites) if (!site.sand) {
    const stop = at(site.z, FOOTPATH_CENTER);
    pavement.push(stop);
    join(stop, site);
  }
  for (const path of [promenade, pavement]) {
    path.sort(southFirst);
    for (let i = 1; i < path.length; i++) join(path[i - 1], path[i]);
  }
  return { junctions, segments, pavement: pavement.map(node) };
}

let streets: ReturnType<typeof buildStreets> | undefined;
export function cityStreets() {
  return streets ??= buildStreets();
}

function dockNear(z: number) {
  return boatDocks.reduce((a, b) => Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a);
}

function project(p: Point, a: Point, b: Point): Point {
  const x = b.x - a.x, z = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.z - a.z) * z) / (x * x + z * z)));
  return { x: a.x + x * t, z: a.z + z * t };
}

/** Price the streets once, backwards from the destination. A wrong turn then
 * only changes the segment the player joins, not the rest of the search. */
function walkingTree(goal: Point) {
  const { junctions, segments, pavement } = cityStreets();
  const end = junctions.get(key(goal))!;
  const cost = new Map([[end, 0]]);
  const next = new Map<Junction, Junction>();
  const pending = new Set([end]);
  for (const n of pending) {
    pending.delete(n);
    for (const [other, length] of n.links) {
      const d = cost.get(n)! + length;
      if (d >= (cost.get(other) ?? Infinity)) continue;
      cost.set(other, d);
      next.set(other, n);
      pending.add(other);
    }
  }
  const parking = pavement.reduce((a, b) => cost.get(a)! < cost.get(b)! ? a : b);
  function walk(start: Point, solids: readonly Solid[]) {
    // At a storefront, aim through the open entrance instead of back at a pavement junction.
    if (distance(start, goal) < 5 && clear(start, goal, solids)) return [goal];
    let closest = Infinity, remaining = Infinity;
    let join: Point | undefined, first: Junction | undefined;
    for (const [a, b] of segments) {
      if (Math.abs(start.z - a.z) > GHAT_LENGTH * 1.5 || !cost.has(a)) continue;
      const p = project(start, a, b);
      const approach = distance(start, p);
      if (approach > closest + 0.01) continue;
      const left = cost.get(a)! + distance(p, a), right = cost.get(b)! + distance(p, b);
      if (approach >= closest - 0.01 && Math.min(left, right) >= remaining) continue;
      if (approach > 0.2 && !clear(start, p, solids)) continue;
      closest = approach;
      remaining = Math.min(left, right);
      first = left < right ? a : b;
      join = p;
    }
    const path: Point[] = join && first && closest > 0.2 && !clear(start, first, solids) ? [join] : [];
    for (let n = first; n; n = next.get(n)) path.push({ x: n.x, z: n.z });
    return path;
  }
  return { parking, walk };
}

export interface Directions {
  path: Point[];
  distance: number;
  turn: number;
  instruction: string;
  arrived: boolean;
}

interface Origin extends Point {
  heading: number;
  region: 'ghats' | 'river' | 'sand';
  car?: { direction: number; speed: number } | null;
  boat?: boolean;
  landing?: 'ghats' | 'sand' | null;
  ship?: boolean;
  flying?: boolean;
  returnBoat?: Point | null;
}

function alongBank(from: number, to: number, x: (z: number) => number) {
  const steps = Math.ceil(Math.abs(to - from) / GHAT_LENGTH);
  return Array.from({ length: steps }, (_, i) => {
    const z = from + (to - from) * (i + 1) / steps;
    return { x: x(z), z };
  });
}

function guide(from: Origin, points: Point[], action: string, arrived: boolean): Directions {
  const path: Point[] = [{ x: from.x, z: from.z }];
  let total = 0, straight = 0, angle = 0;
  for (const p of points) {
    const last = path[path.length - 1];
    const d = distance(last, p);
    if (d < 0.8 && p !== points[points.length - 1]) continue;
    const course = Math.atan2(p.x - last.x, last.z - p.z);
    if (!total) angle = course;
    if (straight === total && Math.cos(course - angle) > 0.94) straight += d;
    path.push({ x: p.x, z: p.z });
    total += d;
  }
  const turn = angle + from.heading - Math.PI;
  const direction = Math.cos(turn) < -0.76 ? 'Turn back' : Math.cos(turn) > 0.91 ? 'Straight'
    : Math.sin(turn) > 0 ? 'Right' : 'Left';
  const instruction = arrived ? 'You are here' : action || `${direction} for ${Math.ceil(straight)} m`;
  return { path, distance: Math.round(total), turn, instruction, arrived };
}

export class CityRoute {
  private readonly tree: ReturnType<typeof walkingTree>;
  private readonly dock;

  constructor(readonly destination: Destination) {
    this.dock = dockNear(destination.z);
    this.tree = walkingTree(destination.sand ? spawnAt(this.dock.ghat) : destination);
  }

  directions(from: Origin, solids: readonly Solid[] = []): Directions {
    const { destination, dock, tree } = this;
    const { x, z, car } = from;
    const near = distance(from, destination) <= (destination.id || destination.sand ? 2.1 : 0.75);
    if (from.flying) return guide(from, [destination], near ? 'E · Land' : 'Fly toward the marker', false);
    if (near && !car && from.region !== 'river') return guide(from, [destination], '', true);
    const beach = { x: sandEdge(destination.z) + 3, z: destination.z };
    const crossing = destination.sand ? [beach, destination] : [dock.landing, spawnAt(dock.ghat)];
    if (from.region === 'river') {
      const landing = crossing[0];
      const d = distance(from, landing);
      const channel = Math.abs(z - landing.z) > 90 ? [{ x: Math.max(52, Math.min(115, x)), z: landing.z }] : [];
      const path = [...channel, ...crossing, ...(destination.sand ? [] : tree.walk(spawnAt(dock.ghat), []))];
      const action = from.ship && d < 32 ? 'E · Climb down and swim'
        : from.boat && d < 15 && from.landing === (destination.sand ? 'sand' : 'ghats') ? 'E · Step ashore'
        : from.boat && d < 8 ? 'Slow down near the bank'
        : from.boat || from.ship ? 'Steer to the landing' : 'Swim to shore';
      return guide(from, path, action, false);
    }
    if (from.region === 'sand') {
      if (destination.sand) {
        const coast = Math.abs(z - destination.z) < 5 ? [] : alongBank(z, destination.z, t => sandEdge(t) + 11);
        return guide(from, [...coast, destination], '', false);
      }
      const bank = from.returnBoat ?? { x: sandEdge(z) + 2, z };
      const approach = [...alongBank(z, bank.z, t => sandEdge(t) + 11), bank];
      return guide(from, [...approach, ...crossing, ...tree.walk(spawnAt(dock.ghat), [])],
        from.returnBoat ? 'Return to your boat' : 'Enter the river to swim', false);
    }
    const path: Point[] = [];
    let action = '';
    if (car) {
      const to = tree.parking.z, dz = to - z;
      const heading = dz < 0 ? 'north' : 'south';
      const stop = Math.max(4, car.speed ** 2 / 40 + 2);
      action = Math.abs(dz) <= stop ? Math.abs(car.speed) > 3 ? 'Space · Brake to park' : 'E · Park here'
        : dz * car.direction < 0 ? `R · Turn ${heading}` : `Drive ${heading} for ${Math.round(Math.abs(dz))} m`;
      path.push(...alongBank(z, to, t => shoreX(t) + roadCenter(dz)), ...tree.walk(tree.parking, []));
    } else if (!destination.sand || x < shoreX(z) - 0.9 || Math.abs(z - dock.landing.z) > 5) {
      const walk = tree.walk({ x, z }, solids);
      if (!walk.length) return guide(from, [], 'Return to the nearest open lane', false);
      path.push(...walk);
    }
    if (destination.sand) {
      if (!car && distance(from, dock.landing) < 3) action = 'E · Board or swim across';
      path.push(dock.landing, ...crossing);
    }
    return guide(from, path, action, false);
  }
}
