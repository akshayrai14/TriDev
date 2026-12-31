import type { GardenStation, SpeciesId } from '../data/catalog';

export const WORLD_LIMIT = 100;
export const PATH_HALF_WIDTH = 3.15;
export const MAX_PLANTED = 60;
export const PLAYER_START_Z = 54;

export function pathCenter(z: number): number {
  return Math.sin(z * 0.032) * 8 + Math.sin(z * 0.073) * 1.8;
}

export function groundHeight(x: number, z: number): number {
  return Math.sin(x * 0.043) * Math.cos(z * 0.036) * 0.75
    + Math.sin(z * 0.068 + x * 0.021) * 0.3;
}

export function seededRandom(seed: number): () => number {
  let value = seed;
  return () => {
    value += 0x6d2b79f5;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const stations: readonly GardenStation[] = [
  { id: 'rose-border', species: 'rose', x: pathCenter(43) + 7.0, z: 43, radius: 3.3, count: 29, label: 'The rose border' },
  { id: 'orchid-grove', species: 'orchid', x: pathCenter(40) - 7.1, z: 40, radius: 3.1, count: 25, label: 'Orchid grove' },
  { id: 'sunflower-meadow', species: 'sunflower', x: pathCenter(24) + 8.0, z: 24, radius: 4.8, count: 48, label: 'A pocket of sunshine' },
  { id: 'desert-corner', species: 'adenium', x: pathCenter(21) - 6.9, z: 21, radius: 3.3, count: 20, label: 'The desert corner' },
  { id: 'blue-border', species: 'hydrangea', x: pathCenter(4) + 7.2, z: 4, radius: 3.9, count: 22, label: 'The blue border' },
  { id: 'lavender-walk', species: 'lavender', x: pathCenter(0) - 8.0, z: 0, radius: 5.0, count: 65, label: 'Lavender walk' },
  { id: 'tropical-turn', species: 'strelitzia', x: pathCenter(-18) + 7.6, z: -18, radius: 3.7, count: 25, label: 'The tropical turn' },
  { id: 'daisy-meadow', species: 'daisy', x: pathCenter(-23) - 8.0, z: -23, radius: 4.8, count: 74, label: 'The wildflower meadow' },
  { id: 'birch-clearing', species: 'birch', x: -7.5, z: 46, radius: 2.0, count: 1, label: 'Silver birch clearing' },
  { id: 'maple-shade', species: 'maple', x: 13, z: -10, radius: 2.5, count: 1, label: 'Under the maple' },
  { id: 'willow-water', species: 'willow', x: -19.5, z: -41, radius: 3, count: 1, label: 'The willow pond' },
];

export interface Collider { x: number; z: number; radius: number }

export function resolveMovement(
  x: number, z: number, dx: number, dz: number, colliders: readonly Collider[],
): { x: number; z: number } {
  let nx = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, x + dx));
  let nz = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, z + dz));
  for (const c of colliders) {
    const cx = nx - c.x;
    const cz = nz - c.z;
    const d = Math.hypot(cx, cz);
    const min = c.radius + 0.3;
    if (d < min) {
      if (d < 0.0001) {
        nx = c.x + min;
      } else {
        nx = c.x + cx / d * min;
        nz = c.z + cz / d * min;
      }
    }
  }
  return { x: nx, z: nz };
}

export function normaliseMovement(x: number, z: number): { x: number; z: number } {
  const length = Math.hypot(x, z);
  return length > 1 ? { x: x / length, z: z / length } : { x, z };
}

export function nearestStation(
  x: number, z: number, collection: readonly GardenStation[] = stations,
): { station: GardenStation; distance: number } | null {
  let nearest: { station: GardenStation; distance: number } | null = null;
  for (const station of collection) {
    const distance = Math.max(0, Math.hypot(x - station.x, z - station.z) - station.radius);
    if (!nearest || distance < nearest.distance) nearest = { station, distance };
  }
  return nearest;
}

export function stationForSpecies(id: SpeciesId): GardenStation | undefined {
  return stations.find(station => station.species === id);
}

export function isInPond(x: number, z: number): boolean {
  return ((x + 33) / 12) ** 2 + ((z + 44) / 17) ** 2 < 1.1;
}

export function plantingError(x: number, z: number, colliders: readonly Collider[]): string | null {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 'Choose a patch of ground inside the garden.';
  if (Math.abs(x) > 94 || Math.abs(z) > 94) return 'Plant a little closer to the garden.';
  if (Math.abs(x - pathCenter(z)) < PATH_HALF_WIDTH + 0.7) return 'Keep the walking trail clear. Try the grass beside it.';
  if (isInPond(x, z)) return 'These flowers need soil, not water. Try the bank.';
  if (colliders.some(c => Math.hypot(x - c.x, z - c.z) < c.radius + 1)) return 'Give this tree or structure a little more room.';
  return null;
}
