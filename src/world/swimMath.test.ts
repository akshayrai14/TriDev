import { expect, it } from 'vitest';
import { RIVER_EDGE, shoreX } from './ghatMath';
import { riverBed, SwimBody, waterExit } from './swimMath';
import { WATER_LEVEL } from './waterMath';

const water = { time: 0, height: () => WATER_LEVEL };
const east = { x: 1, z: 0, fast: true };
const rest = { x: 0, z: 0, fast: false };

function swimmer() {
  const body = new SwimBody();
  body.floatAt(32, -210, Math.PI / 2, WATER_LEVEL);
  return body;
}

it('pulls promptly from rest, crawls faster than breaststroke and glides to a tread', () => {
  const crawl = swimmer(), breast = swimmer();
  crawl.step(0.3, east, water);
  expect(crawl.speed).toBeGreaterThan(1.1);
  crawl.step(4.7, east, water);
  breast.step(5, { ...east, fast: false }, water);
  expect(crawl.x - 32).toBeGreaterThan((breast.x - 32) * 1.35);
  const end = crawl.x;
  crawl.step(0.45, rest, water);
  expect(crawl.stroke).toBe('tread');
  expect(crawl.x - end).toBeGreaterThan(0.3);
  crawl.step(2, rest, water);
  expect(crawl.speed).toBeLessThan(0.3);
});

it('changes direction within a stroke and resurfaces after a short duck dive', () => {
  const body = swimmer();
  body.step(2, east, water);
  body.step(0.75, { x: 0, z: -1, fast: true }, water);
  expect(-body.vz).toBeGreaterThan(Math.abs(body.vx));
  expect(body.duckDive()).toBe(true);
  body.step(0.35, east, water);
  expect(body.submerged).toBe(true);
  body.step(3.5, rest, water);
  expect(body.stance).toBe('swimming');
  expect(body.submerged).toBe(false);
});

it('crosses the bathing shelf, swims and comes back up the steps at low frame rates', () => {
  const body = swimmer();
  const x = shoreX(body.z) + RIVER_EDGE;
  body.wadeAt(x, body.z, riverBed(x, body.z), Math.PI / 2);
  for (let i = 0; i < 75; i++) body.step(0.05, east, water);
  expect(body.stance).toBe('swimming');
  for (let i = 0; i < 165 && !waterExit(body.x, body.z); i++) body.step(0.05, { ...east, x: -1 }, water);
  expect(body.stance).toBe('wading');
  expect(waterExit(body.x, body.z)).toBe('ghats');
});
