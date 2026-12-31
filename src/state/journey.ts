import { isGhatId } from '../data/ghats';
import type { GhatId } from '../data/ghats';

export const JOURNEY_KEY = 'banaras-ghat-walk-v1';
export interface Journey { visited: GhatId[]; lastGhat: GhatId }

export function parseJourney(raw: string | null): Journey {
  if (raw === null) return { visited: [], lastGhat: 'assi' };
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object') throw new Error('The saved walk is not an object.');
  const record = value as Record<string, unknown>;
  if (record.version !== 1 || !Array.isArray(record.visited)
    || !record.visited.every(isGhatId) || !isGhatId(record.lastGhat)) {
    throw new Error('The saved walk has an unsupported format or unknown ghats.');
  }
  return { visited: [...new Set(record.visited)], lastGhat: record.lastGhat };
}

export function loadJourney(): Journey {
  return parseJourney(localStorage.getItem(JOURNEY_KEY));
}

export function saveJourney(journey: Journey): void {
  localStorage.setItem(JOURNEY_KEY, JSON.stringify({ version: 1, ...journey }));
}
