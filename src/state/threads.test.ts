import { expect, it } from 'vitest';
import { advancesNavik, readNavik, readThreads } from './threads';
import { ThreadGame } from '../world/threadGame';

it('restores Navik checkpoints without unlocking the sky early or restarting a victory', () => {
  const save = readNavik(JSON.stringify({ count: 42, points: 4850, outfit: 'prince' }));
  const run = new ThreadGame({ mode: 'navik', ...save });
  expect(run.outfit).toBe('captain');
  expect(run.count).toBe(50);
  expect(run.points).toBe(5650);
  expect(run.gate).toMatchObject({ vehicle: 'ship', step: 2 });
  expect(readNavik('{"count":54,"points":8100}')).toMatchObject({ count: 70, points: 9700, relic: 'helm' });
  const won = readNavik('{"count":81,"points":8900}');
  expect(() => new ThreadGame({ mode: 'navik', ...won })).toThrow();
  for (const invalid of [{ count: -1, points: 0 }, { count: 0.5, points: 50 }, { count: 82, points: 8200 },
    { count: 5, points: 850 }, { count: 2, points: 275 }, { count: 51, points: 0 }]) {
    expect(() => readNavik(JSON.stringify(invalid))).toThrow();
  }
});

it('keeps the later action at a tied diamond count, including a ship waiting for its captain', () => {
  const save = (count: number, relic?: string) => readNavik(JSON.stringify({ count, relic, points: count * 100 }));
  const resume = (count: number, relic?: string) => new ThreadGame({ mode: 'navik', ...save(count, relic) });
  expect(resume(15, 'helm').errand).toBe('sword');
  expect(resume(15, 'sword').errand).toBeNull();
  expect(resume(9).relic).toBe('sword');
  expect(resume(30, 'sword').errand).toBe('park');
  expect(resume(30, 'parked').errand).toBe('shop');
  expect(resume(30, 'bottle').errand).toBe('return');
  expect(resume(30, 'cargo').errand).toBe('throw');
  expect(resume(30, 'afloat').errand).toBe('swim');
  expect(resume(40, 'afloat').errand).toBe('board');
  expect(resume(40, 'helm').gate?.vehicle).toBe('ship');
  expect(resume(27).gate?.vehicle).toBe('ship');
  expect(advancesNavik(save(30, 'cargo'), save(30, 'afloat'))).toBe(true);
  expect(advancesNavik(save(30, 'afloat'), { ...save(30, 'cargo'), points: 4000 })).toBe(false);
  expect(advancesNavik(save(81), save(80))).toBe(false);
});

it('upgrades the old pre-helm defaults without overriding wardrobe choices or changing the boarding checkpoint', () => {
  const resume = (count: number, relic: string, outfit: string, wardrobe?: number) => new ThreadGame({
    mode: 'navik', ...readNavik(JSON.stringify({ count, points: count * 150, relic, outfit, wardrobe })),
  });
  expect(resume(10, 'none', 'traveler').outfit).toBe('street');
  expect(resume(30, 'cargo', 'racer').outfit).toBe('street');
  expect(resume(30, 'cargo', 'weaver').outfit).toBe('weaver');
  expect(resume(30, 'cargo', 'racer', 2).outfit).toBe('racer');
  const aboard = resume(40, 'afloat', 'racer');
  expect(aboard.outfit).toBe('street');
  expect(aboard.finishErrand('board')).toBe(true);
  expect(aboard.outfit).toBe('captain');
  expect(resume(40, 'helm', 'street').outfit).toBe('captain');
  expect(resume(70, 'helm', 'street').outfit).toBe('prince');
});

it.each(['Flying Dutchman', 'Interceptor'] as const)('carries the %s through reloads and only rewinds its own failed crossing', bottle => {
  const run = new ThreadGame({ mode: 'navik', count: 20, points: 2550 });
  for (const piece of run.course.slice(20, 30)) run.collect(piece.x, piece.y, piece.z, 'car');
  expect(run.finishErrand('park')).toBe(true);
  expect(run.finishErrand('shop', bottle)).toBe(true);
  const save = (game: ThreadGame) => readNavik(JSON.stringify({ ...game.view(0, 0), count: game.count }));
  const atShop = new ThreadGame({ mode: 'navik', ...save(run) });
  expect(atShop.bottle).toBe(bottle);
  expect(atShop.loseBottle()).toBeUndefined();
  expect(atShop.finishErrand('return')).toBe(true);
  const cargo = save(atShop);
  const atGhat = new ThreadGame({ mode: 'navik', ...cargo });
  expect(atGhat.bottle).toBe(bottle);
  expect(atGhat.finishErrand('throw')).toBe(false);
  expect(atGhat.reachShip(0)).toBeNull();
  const lost = atGhat.loseBottle();
  expect(lost).toBe(bottle);
  expect(atGhat.loseBottle()).toBeUndefined();
  const retry = save(atGhat);
  expect(retry).toMatchObject({ count: 20, points: 2550, relic: 'sword' });
  expect(retry.bottle).toBeUndefined();
  expect(advancesNavik(cargo, retry)).toBe(false);
  expect(advancesNavik(cargo, retry, lost)).toBe(true);
  expect(advancesNavik({ ...cargo, bottle: 'Black Pearl' }, retry, lost)).toBe(false);
  expect(advancesNavik({ count: 81, relic: 'helm', points: 12100 }, retry, lost)).toBe(false);
  expect(atGhat.gate).toMatchObject({ vehicle: 'car', step: 1 });
  expect(atGhat.next).toBe(atGhat.course[20]);
  const gate = atGhat.gate!;
  expect(atGhat.collect(gate.x, gate.y, gate.z, 'car')).toBeTruthy();
  expect(atGhat.points).toBe(2700);
});

it('keeps legacy bottles sail-worthy and discards stale cargo after the throw', () => {
  expect(readNavik('{"count":30,"points":4200,"relic":"cargo"}').bottle).toBe('Black Pearl');
  const afloat = readNavik('{"count":30,"points":4200,"relic":"afloat","bottle":"Interceptor","roadPoints":2750}');
  expect(afloat.bottle).toBeUndefined();
  expect(afloat.roadPoints).toBeUndefined();
});

it('preserves sprint records separately from deduplicated story progress', () => {
  const raw = JSON.stringify({ best: 33.8, story: { seed: 71, collected: ['assi', 'kedar', 'assi'] } });
  expect(readThreads(raw)).toEqual({ best: 33.8, story: { seed: 71, collected: ['assi', 'kedar'] } });
  expect(readThreads(JSON.stringify({ best: 32, story: null }))).toEqual({ best: 32, story: null });
});

it('keeps separate road records and ignores a damaged time without losing a story or sprint', () => {
  const saved = { story: { seed: 71, collected: ['assi'] }, best: 43, road: { car: 19.1, rickshaw: 37.8 } };
  expect(readThreads(JSON.stringify(saved))).toEqual(saved);
  saved.road.rickshaw = -1;
  expect(readThreads(JSON.stringify(saved))).toEqual({ ...saved, road: { car: 19.1 } });
});

it('restores chosen clothes without granting locked outfits or losing an old save', () => {
  const record = (outfit?: string) => readThreads(JSON.stringify({
    best: 15, story: { seed: 11, collected: ['assi', 'assi', 'assi'], outfit },
  })).story!;
  for (const invalid of ['captain', 'not-a-costume', undefined]) {
    expect(record(invalid)).toEqual({ seed: 11, collected: ['assi'] });
  }
  const game = new ThreadGame({ mode: 'story', ...record('racer') });
  expect(game.outfit).toBe('racer');
  expect(game.equip('prince')).toBe(false);
  expect(game.outfit).toBe('racer');
  expect(game.equip('weaver')).toBe(true);
  expect(game.view(0, 0)).toMatchObject({ outfit: 'weaver', collected: ['assi'] });
});

it.each([
  '{broken', '{}', '{"best":0,"story":null}', '{"best":null,"story":{"seed":-1,"collected":[]}}',
  '{"best":null,"story":{"seed":12,"collected":["manikarnika"]}}',
  '{"best":null,"story":{"seed":13,"collected":["unknown"]}}',
])('detects a damaged or unplayable thread checkpoint: %s', raw => {
  expect(() => readThreads(raw)).toThrow();
});
