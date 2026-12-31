import { describe, expect, it } from 'vitest';
import { THEMES, midiFrequency, themeEvents } from './music';

const expectBars = (theme: keyof typeof THEMES, bars: number, eighths: number) => {
  const score = THEMES[theme];
  expect(score.bars).toBe(bars);
  for (const track of score.tracks) {
    expect(track.bars).toHaveLength(bars);
    for (const bar of track.bars) {
      expect(bar.reduce((sum, step) => sum + step.duration, 0)).toBe(eighths);
    }
  }
};

const expectValidEvents = (events: ReturnType<typeof themeEvents>, from: number, to: number) => {
  let previous = -Infinity;
  for (const event of events) {
    expect(event.time).toBeGreaterThanOrEqual(from);
    expect(event.time).toBeLessThan(to);
    expect(event.time).toBeGreaterThanOrEqual(previous);
    expect(event.midi).toBeGreaterThanOrEqual(24);
    expect(event.midi).toBeLessThanOrEqual(108);
    expect(Number.isFinite(event.duration)).toBe(true);
    expect(event.duration).toBeGreaterThan(0);
    expect(event.velocity).toBeGreaterThan(0);
    expect(event.velocity).toBeLessThanOrEqual(1);
    previous = event.time;
  }
};

describe('written scores', () => {
  it('locks both swung vehicle grooves to the downbeat at the loop seam', () => {
    for (const id of ['drive', 'weaver'] as const) {
      expectBars(id, 8, 8);
      const { loopSeconds, eighth } = THEMES[id];
      const start = loopSeconds! * 2;
      const hit = themeEvents(id, start - eighth, start + eighth);
      expectValidEvents(hit, start - eighth, start + eighth);
      expect(hit.filter(n => n.time === start).map(n => n.voice)).toEqual(expect.arrayContaining(['808', 'kick', 'hats']));
    }
  });

  it('keeps percussion in sync through the city and combat loop boundaries', () => {
    for (const theme of ['navik', 'tide'] as const) {
      expectBars(theme, theme === 'navik' ? 8 : 4, 8);
      const loop = THEMES[theme].loopSeconds!;
      const events = themeEvents(theme, loop, loop + 0.1);
      expectValidEvents(events, loop, loop + 0.1);
      expect(events.some(event => event.voice === (theme === 'navik' ? 'pearl-drums' : 'heartbeat'))).toBe(true);
    }
  });

  it('keeps pearl bars in 6/8 across the 16-bar loop', () => {
    expectBars('pearl', 16, 6);
  });

  it('keeps carpet bars in 4/4 across the 8-bar loop', () => {
    expectBars('carpet', 8, 8);
  });

  it('keeps the climb bars in 4/4 across its quick 4-bar loop', () => {
    expectBars('climb', 4, 8);
    expect(THEMES.climb.loopSeconds).toBeCloseTo(5.12, 6);
  });
});

describe('theme event windows', () => {
  it('resolves dawn before the first line, then leaves a finite, percussion-free boat underscore', () => {
    expectBars('dawn', 7, 8);
    const opening = themeEvents('dawn', 0, 6.8);
    const tail = themeEvents('dawn', 6.8, 22.4);
    expectValidEvents(opening, 0, 6.8);
    expectValidEvents(tail, 6.8, 22.4);
    const lead = opening.filter(event => event.voice === 'bansuri');
    expect(lead.some(event => event.time < 1 && event.glideFrom !== undefined)).toBe(true);
    const resolution = lead[lead.length - 1];
    expect(resolution.midi % 12).toBe(2);
    expect(resolution.time + resolution.duration).toBeLessThan(6.8);
    expect(new Set(opening.map(event => event.voice))).toEqual(new Set(['bansuri', 'tanpura', 'strings']));
    expect(new Set(tail.map(event => event.voice))).toEqual(new Set(['tanpura', 'strings']));
    expect(themeEvents('dawn', 22.4, 45)).toEqual([]);
  });

  it('returns sorted valid events inside ordinary windows', () => {
    expectValidEvents(themeEvents('pearl', 0, 4), 0, 4);
    expectValidEvents(themeEvents('carpet', 2, 9), 2, 9);
    expectValidEvents(themeEvents('climb', 4.5, 11), 4.5, 11);
  });

  it('wraps looping themes across the loop boundary', () => {
    const events = themeEvents('pearl', 33.8, 35.2);
    expectValidEvents(events, 33.8, 35.2);
    expect(events.some(event => event.time >= 33.8 && event.time < 34.56)).toBe(true);
    expect(events.some(event => event.time >= 34.56 && event.time < 35.2)).toBe(true);
    expect(events.find(event => event.voice === 'fiddle' && event.midi === 62)?.time).toBeCloseTo(34.56, 6);
  });

  it('has leap events before 9 seconds and keeps holding afterwards', () => {
    const rise = themeEvents('leap', 0, 9);
    const hold = themeEvents('leap', 9, 18);
    expectValidEvents(rise, 0, 9);
    expectValidEvents(hold, 9, 18);
    expect(rise.length).toBeGreaterThan(0);
    expect(hold.filter(event => event.voice === 'leap-hold').length).toBeGreaterThan(4);
  });

  it('rejects invalid windows', () => {
    expect(() => themeEvents('pearl', Number.NaN, 1)).toThrow();
    expect(() => themeEvents('pearl', 2, 1)).toThrow();
  });
});

describe('midi frequency', () => {
  it('maps A4 to 440 Hz and doubles by octave', () => {
    expect(midiFrequency(69)).toBe(440);
    expect(midiFrequency(81)).toBe(880);
    expect(midiFrequency(57)).toBe(220);
  });
});
