import { THREAD_GHATS } from '../world/threadGame';
import type { StorySave } from '../world/threadGame';
import { availableCostume } from '../world/missions';
import { CHAPTER_ONE_END } from '../world/navik';
import { isGhatId } from '../data/ghats';
import type { OutfitId } from '../world/Traveler';
import { BOTTLES, RELICS, relicAt } from '../world/relics';
import type { Bottle, Relic, RoadInventory } from '../world/relics';

export const NAVIK_KEY = 'banaras-navik-v1';
export interface NavikSave extends RoadInventory { count: number; points: number; outfit?: OutfitId; relic: Relic }

export function advancesNavik(previous: NavikSave, next: NavikSave, lost?: Bottle): boolean {
  if (lost) return lost !== 'Black Pearl' && previous.relic === 'cargo' && previous.bottle === lost
    && next.count === CHAPTER_ONE_END && next.relic === 'sword'
    && (previous.roadPoints === undefined || previous.roadPoints === next.points);
  if (next.count !== previous.count) return next.count > previous.count;
  if (next.relic !== previous.relic) return RELICS.indexOf(next.relic) > RELICS.indexOf(previous.relic);
  return next.points >= previous.points;
}

export function readNavik(raw: string | null): NavikSave {
  if (!raw) return { count: 0, points: 0, relic: 'none' };
  const save = JSON.parse(raw);
  let { count, points, relic } = save;
  if (!Number.isInteger(count) || count < 0 || count > THREAD_GHATS.length ||
    !Number.isInteger(points) || points < count * 100 || points > count * 150 || points % 50 !== 0) {
    throw new Error('Invalid diamond checkpoint');
  }
  // The original single-diamond route stored no inventory. Map the saved
  // leg to its new start/nearest gate without losing points or a victory.
  if (relic === undefined && count > 0 && count < 80) {
    const old = count;
    count = old < 9 ? 10 + Math.floor((old - 1) * 10 / 8)
      : old < 18 ? 20 + Math.floor((old - 9) * 10 / 9)
        : old < 27 ? 30 : old < 54 ? 40 + Math.floor((old - 27) / 9) * 10
          : 70 + Math.floor((old - 54) * 10 / 26);
    points += 100 * (count - old);
    if (count === 30) relic = 'sword';
  }
  const progress = relicAt(count, relic);
  // Older checkpoints also saved the automatic Scholar / Kite racer changes as if picked by the player.
  const oldDefault = count < CHAPTER_ONE_END ? 'traveler' : 'racer';
  const outfit = !save.wardrobe && progress !== 'helm' && save.outfit === oldDefault
    ? 'street' : availableCostume(save.outfit, count, progress);
  const bottle = progress === 'bottle' || progress === 'cargo'
    ? BOTTLES.includes(save.bottle) ? save.bottle : 'Black Pearl' : undefined;
  const base = save.roadPoints;
  const earned = count - CHAPTER_ONE_END;
  const roadPoints = earned >= 0 && (bottle || progress === 'sword' || progress === 'parked')
    && Number.isInteger(base) && base % 50 === 0 && base >= CHAPTER_ONE_END * 100 && base <= CHAPTER_ONE_END * 150
    && points - base >= earned * 100 && points - base <= earned * 150 ? base : undefined;
  return { count, points, outfit, relic: progress, bottle, roadPoints };
}

export const THREAD_KEY = 'banaras-thread-home-v1';
export interface ThreadRecord {
  story: StorySave | null;
  best: number | null;
  road?: Partial<Record<'car' | 'rickshaw', number>>;
}

export function readThreads(raw: string | null): ThreadRecord {
  if (!raw) return { story: null, best: null };
  const { story, best, road } = JSON.parse(raw);
  if (best !== null && (!Number.isFinite(best) || best <= 0)) throw new Error('Invalid sprint time');
  const times: ThreadRecord = { story: null, best };
  for (const kind of ['car', 'rickshaw'] as const) {
    if (Number.isFinite(road?.[kind]) && road[kind] > 0) (times.road ??= {})[kind] = road[kind];
  }
  if (story === null) return times;
  if (!Number.isSafeInteger(story.seed) || story.seed < 0 || !Array.isArray(story.collected)
    || !story.collected.every((id: unknown) => isGhatId(id) && THREAD_GHATS.some(ghat => ghat.id === id))) {
    throw new Error('Invalid story checkpoint');
  }
  const collected = [...new Set<string>(story.collected)].filter(isGhatId);
  const outfit = availableCostume(story.outfit, collected.length);
  return { ...times, story: { seed: story.seed, collected, ...(outfit && { outfit }) } };
}
