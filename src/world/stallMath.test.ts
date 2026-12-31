import { describe, expect, it } from 'vitest';
import { CHAI_STALL, pourWindow, serveMotion, SET_OUT_AT, SnackSession, STALL_OFFERS, stallMenu, stallVendor, TAKEN_AT, TOSSED_AT } from './stallMath';
import type { ServeMotion, SnackEvent, SnackPose, StallItem } from './stallMath';

const step = 1 / 60;
const foods: StallItem[] = ['samosa', 'jalebi', 'kachori', 'biscuit'];

/** Arrives at the counter and plays the order out, standing still whenever `still` allows. */
function run(session: SnackSession, still: (time: number) => boolean = () => true, limit = 90) {
  const events: { event: SnackEvent; time: number }[] = [];
  let time = 0;
  session.arrive();
  while (session.phase !== 'done' && time < limit) {
    for (const event of session.advance(step, still(time))) events.push({ event, time });
    time += step;
  }
  return events;
}

/** How strongly each named pose is expressed, so hand-offs between pose pairs can be compared. */
function blend(pose: SnackPose): Map<string, number> {
  const weights = new Map<string, number>();
  weights.set(pose.from, (weights.get(pose.from) ?? 0) + pose.weight * (1 - pose.mix));
  weights.set(pose.to, (weights.get(pose.to) ?? 0) + pose.weight * pose.mix);
  return weights;
}

function jump(a: Map<string, number>, b: Map<string, number>): number {
  let total = 0;
  for (const key of new Set([...a.keys(), ...b.keys()])) total += Math.abs((a.get(key) ?? 0) - (b.get(key) ?? 0));
  return total;
}

describe('stall menus', () => {
  it('pours both chais at every stall and alternates the snacks', () => {
    for (let index = 0; index < 84; index++) {
      const menu = stallMenu(index);
      expect(menu).toContain('kulhad');
      expect(menu).toContain('masala');
      expect(new Set(menu).size).toBe(menu.length);
      expect(menu.every(item => STALL_OFFERS[item])).toBe(true);
    }
    expect(stallMenu(0)).not.toEqual(stallMenu(1));
    expect(stallMenu(2)).toEqual(stallMenu(0));
  });

  it('names a chaiwala for every ghat', () => {
    for (const index of [0, 1, 6, 7, 83, -1]) expect(stallVendor(index)).toMatch(/^[A-Z][a-z]+$/);
    expect(stallVendor(0)).toBe(stallVendor(7));
    expect(stallVendor(0)).not.toBe(stallVendor(1));
  });

  it('prices, portions and prepares everything sensibly', () => {
    for (const [item, offer] of Object.entries(STALL_OFFERS)) {
      expect(offer.item).toBe(item);
      expect(offer.price).toBeGreaterThan(0);
      expect(offer.portions).toBeGreaterThanOrEqual(2);
      expect(offer.prep).toBeGreaterThan(0.5);
    }
    expect(STALL_OFFERS.kulhad.drink && STALL_OFFERS.masala.drink).toBe(true);
    expect(foods.some(item => STALL_OFFERS[item].drink)).toBe(false);
  });
});

describe('SnackSession', () => {
  it('does nothing until the traveler reaches the counter', () => {
    const session = new SnackSession(STALL_OFFERS.kulhad);
    for (let i = 0; i < 600; i++) expect(session.advance(step, true)).toEqual([]);
    expect(session.phase).toBe('walk');
    expect(session.scripted).toBe(true);
    expect(session.held).toBe(false);
    expect(session.pose.weight).toBe(0);
  });

  it('pours, hands over, sips each portion and dashes the empty kulhad', () => {
    for (const item of ['kulhad', 'masala'] as StallItem[]) {
      const offer = STALL_OFFERS[item];
      const session = new SnackSession(offer);
      const events = run(session);
      expect(events.map(entry => entry.event)).toEqual([
        'served', 'taken', ...Array<SnackEvent>(offer.portions).fill('portion'), 'finished', 'tossed', 'done',
      ]);
      expect(events[0].time).toBeCloseTo(offer.prep, 1);
      expect(events[1].time - events[0].time).toBeCloseTo(TAKEN_AT, 1);
      expect(session.taken).toBe(offer.portions);
      expect(session.phase).toBe('done');
    }
  });

  it('finishes food without throwing anything', () => {
    for (const item of foods) {
      const session = new SnackSession(STALL_OFFERS[item]);
      const names = run(session).map(entry => entry.event);
      expect(names).not.toContain('tossed');
      expect(names.filter(name => name === 'portion')).toHaveLength(STALL_OFFERS[item].portions);
      expect(names.slice(-2)).toEqual(['finished', 'done']);
    }
  });

  it('frees the traveler once it is in hand', () => {
    const session = new SnackSession(STALL_OFFERS.samosa);
    session.arrive();
    while (session.phase !== 'enjoy') {
      expect(session.scripted).toBe(true);
      session.advance(step, true);
    }
    expect(session.scripted).toBe(false);
    expect(session.held).toBe(true);
  });

  it('only sips or bites while standing still', () => {
    const session = new SnackSession(STALL_OFFERS.masala);
    session.arrive();
    while (session.phase !== 'enjoy') session.advance(step, true);
    for (let i = 0; i < 600; i++) expect(session.advance(step, false)).toEqual([]);
    // Pausing for under a second between steps is not enough to raise the cup.
    for (let i = 0; i < 600; i++) expect(session.advance(step, Math.floor(i / 30) % 2 === 0)).toEqual([]);
    expect(session.taken).toBe(0);
    expect(session.sipping).toBe(false);
    const events: SnackEvent[] = [];
    for (let i = 0; i < 120; i++) events.push(...session.advance(step, true));
    expect(events).toEqual(['portion']);
  });

  it('lets a sip that has started finish even if the traveler walks on', () => {
    const session = new SnackSession(STALL_OFFERS.kulhad);
    session.arrive();
    while (session.phase !== 'enjoy') session.advance(step, true);
    while (!session.sipping) session.advance(step, true);
    const events: SnackEvent[] = [];
    for (let i = 0; i < 120; i++) events.push(...session.advance(step, false));
    expect(events).toEqual(['portion']);
    expect(session.sipping).toBe(false);
  });

  it('drains the cup smoothly and keeps the arm moving without snapping', () => {
    for (const item of ['kulhad', ...foods] as StallItem[]) {
      const session = new SnackSession(STALL_OFFERS[item]);
      session.arrive();
      let consumed = session.consumed;
      let pose = blend(session.pose);
      let time = 0;
      while (session.phase !== 'done' && time < 90) {
        const events = session.advance(step, true);
        time += step;
        const next = session.pose;
        expect(next.weight).toBeGreaterThanOrEqual(0);
        expect(next.weight).toBeLessThanOrEqual(1);
        expect(next.mix).toBeGreaterThanOrEqual(0);
        expect(next.mix).toBeLessThanOrEqual(1);
        const now = blend(next);
        expect(jump(pose, now)).toBeLessThan(0.12);
        pose = now;
        expect(session.consumed).toBeGreaterThanOrEqual(consumed - 1e-9);
        expect(session.consumed - consumed).toBeLessThan(0.05);
        consumed = session.consumed;
        if (events.includes('taken')) expect(session.held).toBe(true);
        if (events.includes('tossed')) expect(session.held).toBe(false);
      }
      expect(session.phase).toBe('done');
      expect(consumed).toBe(1);
      expect(session.pose.weight).toBe(0);
    }
  });

  it('lets go of the kulhad partway through the throw', () => {
    const session = new SnackSession(STALL_OFFERS.kulhad);
    const events = run(session);
    const finished = events.find(entry => entry.event === 'finished')!.time;
    const tossed = events.find(entry => entry.event === 'tossed')!.time;
    expect(tossed - finished).toBeCloseTo(TOSSED_AT, 1);
  });

  it('rejects impossible time steps', () => {
    const session = new SnackSession(STALL_OFFERS.biscuit);
    expect(() => session.advance(-step, true)).toThrow();
    expect(() => session.advance(Number.NaN, true)).toThrow();
  });
});

describe('the chaiwala serving an order', () => {
  const blank = (): ServeMotion => ({ reach: 0, lift: 0, tilt: 0, pull: 0, flowing: false, offer: 0 });
  const drinks = (Object.keys(STALL_OFFERS) as StallItem[]).filter(item => STALL_OFFERS[item].drink);

  it('only lifts the kettle while holding it, and only pours tipped up over the cup', () => {
    for (const item of drinks) {
      const offer = STALL_OFFERS[item];
      const { start, end } = pourWindow(offer.prep);
      expect(start).toBeLessThan(end);
      let poured = 0;
      for (let t = 0; t < offer.prep + 1; t += step) {
        const motion = serveMotion(t, offer, blank());
        if (motion.lift > 0) expect(motion.reach).toBeGreaterThan(0.995);
        if (motion.flowing) {
          poured += step;
          expect(motion.lift).toBeGreaterThan(0.99);
          expect(motion.tilt).toBeGreaterThan(0.5);
        }
        expect(Math.abs(motion.pull)).toBeLessThanOrEqual(1);
      }
      expect(poured).toBeCloseTo(end - start, 1);
    }
  });

  it('moves smoothly and has the kettle back on the stove before the cup is handed over', () => {
    for (const item of drinks) {
      const offer = STALL_OFFERS[item];
      let previous = serveMotion(0, offer, blank());
      for (let t = step; t < offer.prep + 1; t += step) {
        const motion = serveMotion(t, offer, blank());
        // Nothing jumps between frames: the fastest part, the tip of the kettle, moves at under 7 units a second.
        for (const part of ['reach', 'lift', 'tilt', 'pull'] as const) expect(Math.abs(motion[part] - previous[part])).toBeLessThan(0.12);
        previous = motion;
      }
      expect(serveMotion(offer.prep, offer, blank())).toMatchObject({ reach: 0, lift: 0, tilt: 0, flowing: false });
    }
  });

  it('sets food down on the plate and sits back before it is picked up', () => {
    for (const item of foods) {
      const offer = STALL_OFFERS[item];
      const peak = serveMotion(SET_OUT_AT, offer, blank());
      expect(peak.offer).toBeGreaterThan(0.99);
      expect(peak.reach).toBe(0);
      expect(serveMotion(offer.prep, offer, blank()).offer).toBe(0);
    }
    expect(serveMotion(-1, STALL_OFFERS.kulhad, blank())).toMatchObject({ reach: 0, lift: 0, offer: 0, flowing: false });
  });

  it('lays the counter out so both hands reach it and nothing overlaps the stove', () => {
    const { counter, plate, seat, stove } = CHAI_STALL;
    // The stall's slab runs to 1.105 m in front of its foot; the stove is 0.18 m across and a kulhad 0.058 m.
    for (const spot of [counter, plate]) {
      expect(spot.x + 0.1).toBeLessThanOrEqual(1.105);
      expect(Math.hypot(spot.x - stove.x, spot.z - stove.z)).toBeGreaterThan(0.18 + 0.1);
    }
    expect(Math.hypot(seat.x - stove.x, seat.z - stove.z)).toBeGreaterThan(0.18 + 0.3);
  });
});
