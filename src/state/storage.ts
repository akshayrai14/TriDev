import { isFlowerId, isSpeciesId } from '../data/catalog';
import type { PlantedFlower, SpeciesId } from '../data/catalog';
import { MAX_PLANTED } from '../world/math';

export interface SavedGarden {
  discovered: SpeciesId[];
  planted: PlantedFlower[];
}
const KEY = 'verdant-garden-v1';

export function parseGarden(raw: string | null): SavedGarden {
  if (raw === null) return { discovered: [], planted: [] };
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object') throw new Error('The saved garden is not a valid object.');
  const record = value as Record<string, unknown>;
  if (record.version !== 1 || !Array.isArray(record.discovered) || !Array.isArray(record.planted)) {
    throw new Error('The saved garden has an unsupported format.');
  }
  if (!record.discovered.every(isSpeciesId) || record.planted.length > MAX_PLANTED) {
    throw new Error('The saved garden contains unknown species or too many plants.');
  }
  const planted: PlantedFlower[] = [];
  const ids = new Set<string>();
  for (const entry of record.planted) {
    if (!entry || typeof entry !== 'object') throw new Error('A saved plant is invalid.');
    const p = entry as Record<string, unknown>;
    if (typeof p.id !== 'string' || p.id.length > 80 || ids.has(p.id) || !isFlowerId(p.species)
      || typeof p.x !== 'number' || typeof p.z !== 'number'
      || !Number.isFinite(p.x) || !Number.isFinite(p.z) || Math.abs(p.x) > 94 || Math.abs(p.z) > 94) {
      throw new Error('A saved plant has invalid coordinates or an unknown species.');
    }
    ids.add(p.id);
    planted.push({ id: p.id, species: p.species, x: p.x, z: p.z });
  }
  return { discovered: [...new Set(record.discovered)], planted };
}

export function loadGarden(): SavedGarden {
  return parseGarden(localStorage.getItem(KEY));
}

export function saveGarden(garden: SavedGarden): void {
  localStorage.setItem(KEY, JSON.stringify({ version: 1, ...garden }));
}
