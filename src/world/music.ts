export type ThemeId = 'dawn' | 'pearl' | 'carpet' | 'leap' | 'climb' | 'navik' | 'tide' | 'drive' | 'weaver';
export type StingerId = 'transform' | 'rub' | 'splashdown' | 'fall' | 'respawn';
export type Voice = string;
export interface ThemeEvent { time: number; duration: number; voice: Voice; midi: number; velocity: number; glideFrom?: number }

type ScoreNote = string | readonly string[] | null;
interface ScoreStep { note: ScoreNote; duration: number; velocity?: number; glideFrom?: string }
interface ScoreTrack { voice: Voice; bars: readonly (readonly ScoreStep[])[] }

export interface ThemeScore {
  /** Seconds per eighth note. */
  eighth: number;
  /** Eighth notes in each bar. */
  eighthsPerBar: number;
  /** Number of bars in the written loop or timeline. */
  bars: number;
  /** Loop length in seconds, or null for a one-shot timeline. */
  loopSeconds: number | null;
  /** Written score, with rests represented by null notes. */
  tracks: readonly ScoreTrack[];
  /** Flattened note events in theme seconds. */
  events: readonly ThemeEvent[];
}

const PEARL_EIGHTH = 0.36;
const CARPET_EIGHTH = 0.357;
const CLIMB_EIGHTH = 0.16;
const LOOKAHEAD_SECONDS = 0.3;
const SCHEDULE_INTERVAL_MS = 80;
const MAX_LIVE_NOTES = 48;

const NOTE_BASE: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};

const noteMidi = (note: string) => {
  const match = /^([A-G](?:#|b)?)(-?\d+)$/.exec(note);
  if (!match) throw new Error(`Invalid note name: ${note}.`);
  return NOTE_BASE[match[1]] + (Number(match[2]) + 1) * 12;
};

const step = (note: ScoreNote, duration: number, velocity = 1): ScoreStep => ({ note, duration, velocity });
const slide = (glideFrom: string, note: string, duration: number, velocity = 1): ScoreStep => ({ glideFrom, note, duration, velocity });
const notes = (source: string) => source.split(' ').map(note => noteMidi(note));
const chord = (source: string) => source.split(' ');

const melody = (bars: readonly string[][]): readonly (readonly ScoreStep[])[] => bars.map(bar => bar.map(item => {
  const [note, duration] = item.split(':');
  return step(note === 'R' ? null : note, Number(duration));
}));

const barsFromPairs = (source: readonly string[]): readonly (readonly ScoreStep[])[] => source.map(bar => {
  const parts = bar.split(' ');
  return [step(parts[0], 3, 0.62), step(parts[1], 3, 0.52)];
});

const chordBars = (source: readonly string[][], eighths: number, velocity: number): readonly (readonly ScoreStep[])[] =>
  source.map(bar => [step(bar, eighths, velocity)]);

const repeatedBars = (count: number, factory: (bar: number) => readonly ScoreStep[]): readonly (readonly ScoreStep[])[] =>
  Array.from({ length: count }, (_, bar) => factory(bar));

const flattenEvents = (tracks: readonly ScoreTrack[], eighth: number, eighthsPerBar: number): ThemeEvent[] => {
  const events: ThemeEvent[] = [];
  for (const track of tracks) {
    for (let bar = 0; bar < track.bars.length; bar++) {
      let cursor = bar * eighthsPerBar * eighth;
      for (const part of track.bars[bar]) {
        if (part.note !== null) {
          const eventNotes = Array.isArray(part.note) ? part.note : [part.note];
          for (const note of eventNotes) {
            events.push({
              time: cursor,
              duration: part.duration * eighth,
              voice: track.voice,
              midi: noteMidi(note),
              velocity: part.velocity ?? 1,
              ...(part.glideFrom ? { glideFrom: noteMidi(part.glideFrom) } : {}),
            });
          }
        }
        cursor += part.duration * eighth;
      }
    }
  }
  return events.sort((a, b) => a.time - b.time || a.midi - b.midi);
};

// Two bars over the ghats: a pentatonic call, a rising answer and room for the first line at 6.8s.
const dawnTracks: readonly ScoreTrack[] = [
  { voice: 'bansuri', bars: [
    [step(null, 0.5), slide('F#4', 'A4', 2.25, 0.97), step('B4', 0.5, 0.81), step('A4', 0.75, 0.88),
      slide('A4', 'F#4', 1.25, 0.85), step(null, 0.5), step('A4', 1.5, 0.89), step('B4', 0.75, 0.94)],
    [slide('B4', 'D5', 2.25), step('E5', 0.5, 0.84), slide('E5', 'F#5', 1.25, 0.93),
      step('E5', 0.75, 0.85), step('B4', 0.75, 0.77), slide('B4', 'D5', 2.25, 0.92), step(null, 0.25)],
    ...repeatedBars(5, () => [step(null, 8)]),
  ] },
  { voice: 'tanpura', bars: [
    [step(null, 0.5), step('D3', 2.5, 0.82), step('A2', 2, 0.7), step('D3', 2, 0.73), step('D4', 1, 0.58)],
    [step(null, 1), step('D3', 2, 0.8), step('A2', 2.5, 0.69), step('D3', 2.5, 0.78)],
    [step(null, 3), step('A2', 2, 0.44), step('D3', 3, 0.46)],
    [step(null, 1), step('A3', 3, 0.42), step('D3', 4, 0.4)],
    [step(null, 2), step('D3', 3, 0.39), step('A2', 3, 0.35)],
    [step('D3', 4, 0.36), step('A2', 4, 0.32)],
    [step('D3', 8, 0.28)],
  ] },
  { voice: 'strings', bars: [
    [step(chord('D2 A2 F#3 D4'), 4, 0.32), step(chord('B2 F#3 A3 D4'), 4, 0.37)],
    [step(chord('G2 D3 B3 D4'), 4, 0.45), step(chord('A2 E3 A3'), 1.5, 0.35), step(chord('D2 A2 D3 F#3'), 2.5, 0.4)],
    [step(chord('D3 A3'), 8, 0.16)],
    [step(chord('B2 D3 F#3'), 8, 0.17)],
    [step(chord('G2 D3 A3'), 8, 0.15)],
    [step(chord('D3 A3 E4'), 8, 0.13)],
    [step(chord('D3 F#3 A3'), 8, 0.1)],
  ] },
];

const pearlMelody = melody([
  ['D4:3', 'A4:1', 'G4:1', 'F4:1'],
  ['E4:2', 'F4:1', 'G4:3'],
  ['F4:1', 'A4:1', 'C5:1', 'Bb4:2', 'G4:1'],
  ['A4:3', 'R:3'],
  ['F4:1', 'G4:1', 'A4:1', 'Bb4:2', 'A4:1'],
  ['G4:2', 'F4:1', 'E4:3'],
  ['D4:1', 'F4:1', 'A4:1', 'G4:1', 'E4:1', 'C4:1'],
  ['D4:6'],
  ['D5:3', 'C5:1', 'Bb4:1', 'A4:1'],
  ['Bb4:2', 'C5:1', 'D5:3'],
  ['F5:2', 'E5:1', 'D5:2', 'C5:1'],
  ['A4:6'],
  ['Bb4:1', 'C5:1', 'D5:1', 'E5:2', 'C5:1'],
  ['D5:2', 'Bb4:1', 'A4:3'],
  ['G4:1', 'Bb4:1', 'D5:1', 'C5:1', 'A4:1', 'E4:1'],
  ['D4:6'],
]);

const pearlDrums = repeatedBars(16, bar => {
  if (bar === 7 || bar === 15) {
    return Array.from({ length: 6 }, (_, i) => step(i % 3 === 0 ? 'C2' : 'D3', 1, 0.4 + i * 0.12));
  }
  return [step('C2', 2, 0.7), step('D3', 1, 0.55), step('C2', 2, 0.62), step('D3', 1, 0.5)];
});

const pearlTracks: readonly ScoreTrack[] = [
  { voice: 'fiddle', bars: pearlMelody },
  { voice: 'cello', bars: barsFromPairs(['D2 A2', 'C2 G2', 'F2 C3', 'A1 E2', 'Bb1 F2', 'C2 G2', 'A1 E2', 'D2 A1', 'Bb1 F2', 'G1 D2', 'D2 A2', 'A1 E2', 'Bb1 F2', 'G1 D2', 'A1 E2', 'D2 D2']) },
  { voice: 'strings', bars: chordBars([chord('D3 F3 A3'), chord('C3 E3 G3'), chord('F3 A3 C4'), chord('A2 C3 E3'), chord('Bb2 D3 F3'), chord('C3 E3 G3'), chord('A2 C#3 E3'), chord('D3 F3 A3'), chord('Bb2 D3 F3'), chord('G2 Bb2 D3'), chord('D3 F3 A3'), chord('A2 C#3 E3'), chord('Bb2 D3 F3'), chord('G2 Bb2 D3'), chord('A2 C#3 E3'), chord('D3 F3 A3')], 6, 0.24) },
  { voice: 'pearl-drums', bars: pearlDrums },
];

const carpetMelody = melody([
  ['A4:2', 'Bb4:1', 'A4:1', 'G4:2', 'F#4:2'],
  ['G4:1', 'A4:1', 'Bb4:2', 'A4:4'],
  ['D5:2', 'C#5:1', 'Bb4:1', 'A4:2', 'G4:2'],
  ['F#4:2', 'G4:1', 'Eb4:1', 'D4:4'],
  ['D4:1', 'Eb4:1', 'F#4:1', 'G4:1', 'A4:2', 'Bb4:2'],
  ['C#5:2', 'D5:2', 'Eb5:1', 'D5:1', 'C#5:2'],
  ['Bb4:2', 'A4:1', 'G4:1', 'F#4:2', 'Eb4:2'],
  ['D4:8'],
]);

const carpetTracks: readonly ScoreTrack[] = [
  { voice: 'flute', bars: carpetMelody },
  { voice: 'drone', bars: repeatedBars(8, () => [step('A2', 2, 0.42), step('D3', 2, 0.36), step('D3', 2, 0.34), step('D2', 2, 0.4)]) },
  { voice: 'tabla', bars: repeatedBars(8, () => [step('C2', 1, 0.7), step('B1', 1, 0.42), step('F4', 1, 0.48), step('C5', 1, 0.38), step('F4', 1, 0.46), step('D5', 1, 0.35), step('C2', 1, 0.62), step('F4', 1, 0.44)]) },
  { voice: 'strings', bars: chordBars([chord('D3 A3 D4'), chord('D3 A3 D4'), chord('D3 A3 D4'), chord('D3 A3 D4'), chord('D3 A3 D4'), chord('D3 A3 D4'), chord('D3 A3 D4'), chord('D3 A3 D4')], 8, 0.18) },
];

// The langur climb: a quick, bright arpeggio that keeps rising, over a tabla and a drone, in D mixolydian.
const climbMelody = melody([
  ['D4:1', 'F#4:1', 'A4:1', 'D5:1', 'C5:1', 'A4:1', 'G4:1', 'A4:1'],
  ['E4:1', 'G4:1', 'B4:1', 'E5:1', 'D5:1', 'B4:1', 'A4:2'],
  ['F#4:1', 'A4:1', 'D5:1', 'F#5:1', 'E5:1', 'D5:1', 'C5:1', 'A4:1'],
  ['G4:1', 'B4:1', 'D5:1', 'G5:1', 'F#5:1', 'E5:1', 'D5:2'],
]);

const climbTracks: readonly ScoreTrack[] = [
  { voice: 'pluck', bars: climbMelody },
  { voice: 'tabla', bars: repeatedBars(4, () => [step('C2', 1, 0.72), step('F4', 1, 0.45), step('D5', 1, 0.36), step('F4', 1, 0.42), step('C2', 1, 0.6), step('C2', 1, 0.5), step('F4', 1, 0.46), step('D5', 1, 0.4)]) },
  { voice: 'drone', bars: repeatedBars(4, () => [step(['D2', 'A2'], 8, 0.3)]) },
];

const leapEvents: readonly ThemeEvent[] = [
  ...notes('D2 A2').map(midi => ({ time: 0, duration: 9, voice: 'leap-pad', midi, velocity: 0.42 })),
  ...Array.from({ length: 9 }, (_, i) => [
    { time: i * 1.1, duration: 0.16, voice: 'heartbeat', midi: 36, velocity: 0.26 + i * 0.055 },
    { time: i * 1.1 + 0.18, duration: 0.14, voice: 'heartbeat', midi: 35, velocity: 0.18 + i * 0.045 },
  ]).flat(),
  ...notes('D6 A6 D7').map(midi => ({ time: 0, duration: 8, voice: 'shimmer', midi, velocity: 0.28 })),
  ...notes('D4 E4 A4').map(midi => ({ time: 3, duration: 5.5, voice: 'cluster', midi, velocity: 0.32 })),
  ...notes('D2 A2 D4 A4').map(midi => ({ time: 9, duration: 4, voice: 'leap-hold', midi, velocity: 0.18 })),
].sort((a, b) => a.time - b.time || a.midi - b.midi);

const score = (eighth: number, eighthsPerBar: number, bars: number, loopSeconds: number | null, tracks: readonly ScoreTrack[], events: readonly ThemeEvent[] = flattenEvents(tracks, eighth, eighthsPerBar)): ThemeScore =>
  ({ eighth, eighthsPerBar, bars, loopSeconds, tracks, events });

const riverBeat: readonly ScoreTrack[] = [
  { voice: 'pluck', bars: melody([
    ['D4:1', 'R:1', 'A4:1', 'C5:2', 'A4:1', 'F4:2'], ['G4:2', 'F4:1', 'D4:2', 'R:1', 'C4:2'],
    ['F4:1', 'R:1', 'C5:1', 'D5:2', 'C5:1', 'A4:2'], ['A4:3', 'G4:1', 'E4:2', 'R:2'],
    ['D4:1', 'F4:1', 'A4:1', 'C5:2', 'D5:1', 'F5:2'], ['G5:2', 'F5:1', 'D5:2', 'R:1', 'C5:2'],
    ['A4:1', 'G4:1', 'F4:1', 'D4:2', 'C4:1', 'E4:2'], ['D4:5', 'R:3'],
  ]) },
  { voice: 'cello', bars: ['D2', 'Bb1', 'F2', 'C2', 'D2', 'G2', 'A1', 'D2'].map(n =>
    [step(n, 3, 0.54), step(n, 1, 0.33), step(null, 1), step(n, 3, 0.46)]) },
  { voice: 'pearl-drums', bars: repeatedBars(8, i => [step('C2', 2, 0.93), step('D3', 1, 0.71), step('C2', 2, 0.8),
    step('C2', 1, 0.47), step('D3', 1, 0.8), step(i % 2 ? 'C2' : null, 1, 0.52)]) },
  { voice: 'tabla', bars: repeatedBars(8, i => [step(null, 1), step('F4', 2, 0.51), step('C5', 1, 0.34),
    step('B1', 1, 0.72), step(null, 1), step('F4', 1, 0.43), step(i === 7 ? 'D5' : 'C5', 1, 0.53)]) },
  { voice: 'shimmer', bars: repeatedBars(8, i => [step(i % 2 ? null : ['A5', 'D6'], 8, 0.32)]) },
];

/** Sixteenths in long/short pairs: each pair still takes exactly one eighth. */
function breakbeat(ship: boolean): ThemeScore {
  const eighth = 30 / (ship ? 86 : 104);
  const swing = ship ? 0.59375 : 0.546875;
  const kit = (voice: string, patterns: string[]): ScoreTrack => ({
    voice, bars: repeatedBars(8, bar => [...patterns[bar % patterns.length]].map((hit, i) =>
      step(hit === '.' ? null : 'C2', i % 2 ? 1 - swing : swing, hit === 'X' ? 1 : hit === 'x' ? 0.67 : 0.38))),
  });
  const bass = ship ? ['D1', 'D1', 'F1', 'C2', 'D1', 'A1', 'Bb1', 'A1']
    : ['F1', 'F1', 'Ab1', 'Eb1', 'F1', 'Db1', 'C2', 'Eb1'];
  const tracks: ScoreTrack[] = [
    kit('kick', ship ? ['X.....x...X..x..', 'X..x.....X....x.', 'X.....x...X.....', 'X..x...x..X..x.x']
      : ['X..x..X.X....x..', 'X.....X..X.X....', 'X..x..X.X..x..x.', 'X....x..X.x..x.x']),
    kit('snare', ['....X.......X...', '....X..o....X...', '....X.......X..o', '....X....o..X...']),
    kit('hats', ship ? ['x.Xox...x.Xox.x.', 'X.x.x.xoX...x.xx'] : ['X.xoX.x.X.xoX.xx', 'X.x.X.xoXoX.x.xx']),
    kit('open-hat', ['..............x.', '......x.........', '..........x.....', '..............x.']),
    { voice: '808', bars: bass.map((n, i) => ship
      ? [step(n, 2.75), step(null, 0.25), step(n, 1, 0.62), step(null, 1), step(bass[(i + 1) % 8], 2.5), step(null, 0.5)]
      : [step(n, 1.5), step(null, 1.5), step(n, 0.75, 0.8), step(null, 0.25), step(n, 2.25), step(null, 0.25),
        step(bass[(i + 1) % 8], 1.5, 0.73)]) },
    { voice: 'keys', bars: repeatedBars(8, i => {
      const color = ship ? ['F3 A3 E4', 'F3 G3 C4', 'G3 C4 E4', 'A3 D4 F4']
        : ['Ab3 C4 G4', 'G3 Bb3 F4', 'Ab3 Db4 Eb4', 'G3 C4 Eb4'];
      const delay = i % 2 ? 3.5 : 0.5;
      const length = ship ? 3.5 : i % 2 ? 0.75 : 1.5;
      return [step(null, delay), step(chord(color[i >> 1]), length, 0.68), step(null, 8 - delay - length)];
    }) },
  ];
  return score(eighth, 8, 8, eighth * 64, tracks);
}

const blackTide: readonly ScoreTrack[] = [
  { voice: 'heartbeat', bars: repeatedBars(4, () => [step('C2', 1, 1), step('B1', 3, 0.7), step('C2', 1, 0.9), step('B1', 3, 0.65)]) },
  { voice: 'strings', bars: chordBars([chord('D2 A2 D3'), chord('Eb2 A2 D3'), chord('G2 Bb2 D3'), chord('A1 E2 Db3')], 8, 0.58) },
  { voice: 'tabla', bars: repeatedBars(4, i => [step('C2', 3, 0.92), step('D5', 1, 0.38), step('C2', 2, 0.61),
    step('F4', 1, 0.68), step(i === 3 ? 'C2' : null, 1, 0.72)]) },
  { voice: 'shimmer', bars: repeatedBars(4, i => [step(null, 3), step(i % 2 ? 'Eb5' : 'D5', 5, 0.45)]) },
];

export const THEMES: Record<ThemeId, ThemeScore> = {
  dawn: score(0.4, 8, 7, null, dawnTracks),
  drive: breakbeat(false),
  weaver: breakbeat(true),
  navik: score(0.25, 8, 8, 16, riverBeat),
  tide: score(0.22, 8, 4, 7.04, blackTide),
  pearl: score(PEARL_EIGHTH, 6, 16, 16 * 6 * PEARL_EIGHTH, pearlTracks),
  carpet: score(CARPET_EIGHTH, 8, 8, 8 * 8 * CARPET_EIGHTH, carpetTracks),
  leap: score(1, 9, 1, null, [{ voice: 'leap-script', bars: [[step(['D2', 'A2'], 9, 0.4)]] }], leapEvents),
  climb: score(CLIMB_EIGHTH, 8, 4, 4 * 8 * CLIMB_EIGHTH, climbTracks),
};

/** Pure: every note of `theme` that starts in [from, to) seconds of theme time, sorted by time. */
export function themeEvents(theme: ThemeId, from: number, to: number): ThemeEvent[] {
  if (![from, to].every(Number.isFinite) || to < from) throw new Error('Theme windows need finite, ordered times.');
  const score = THEMES[theme];
  if (score.loopSeconds === null) return timelineWindow(theme, from, to);
  const events: ThemeEvent[] = [];
  const firstLoop = Math.floor(from / score.loopSeconds);
  const lastLoop = Math.floor((to - Number.EPSILON) / score.loopSeconds);
  for (let loop = firstLoop; loop <= lastLoop; loop++) {
    const offset = loop * score.loopSeconds;
    for (const event of score.events) {
      const time = offset + event.time;
      if (time >= from && time < to) events.push({ ...event, time });
    }
  }
  return events.sort((a, b) => a.time - b.time || a.midi - b.midi);
}

/** Frequency in hertz for a MIDI note number. */
export function midiFrequency(midi: number): number {
  if (!Number.isFinite(midi)) throw new Error('MIDI note must be finite.');
  return 440 * 2 ** ((midi - 69) / 12);
}

const timelineWindow = (theme: ThemeId, from: number, to: number) => {
  const events = THEMES[theme].events.filter(event => event.time >= from && event.time < to).map(event => ({ ...event }));
  if (theme !== 'leap') return events;
  const holdStart = 9;
  if (to > holdStart) {
    const first = Math.max(0, Math.floor((Math.max(from, holdStart) - holdStart) / 4));
    const last = Math.floor((to - holdStart - Number.EPSILON) / 4);
    for (let i = first; i <= last; i++) {
      const time = holdStart + i * 4;
      if (time >= from && time < to) {
        for (const midi of notes('D2 A2 D4 A4')) events.push({ time, duration: 4, voice: 'leap-hold', midi, velocity: 0.18 });
      }
    }
  }
  return events.sort((a, b) => a.time - b.time || a.midi - b.midi);
};

interface ActiveTheme {
  id: ThemeId;
  gain: GainNode;
  startContext: number;
  nextThemeTime: number;
  scheduling: boolean;
  disconnectAt: number;
}

/** Web Audio procedural score player for story themes and one-shot cues. */
export class StoryMusic {
  private readonly context: AudioContext;
  private readonly master: GainNode;
  private readonly compressor: DynamicsCompressorNode;
  private timer: ReturnType<typeof setInterval> | null = null;
  private active: ActiveTheme[] = [];
  private currentTheme: ThemeId | null = null;
  private ducked = false;
  private bansuriWave: PeriodicWave | null = null;
  private noise: AudioBuffer | null = null;
  private convolver: ConvolverNode | null = null;
  private reverbGain: GainNode | null = null;
  private liveNotes = 0;
  private readonly nodes = new Set<AudioNode>();
  private readonly sources = new Set<AudioScheduledSourceNode>();

  constructor(context: AudioContext, destination: AudioNode) {
    this.context = context;
    this.master = this.keep(context.createGain());
    this.compressor = this.keep(context.createDynamicsCompressor());
    this.master.gain.value = 0.5;
    this.compressor.threshold.value = -18;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 2.5;
    this.compressor.attack.value = 0.012;
    this.compressor.release.value = 0.18;
    this.master.connect(this.compressor).connect(destination);
  }

  /** Current theme, or null while silent/fading to silence. */
  get theme(): ThemeId | null {
    return this.currentTheme;
  }

  duck(narrating: boolean) {
    if (this.ducked === narrating) return;
    this.ducked = narrating;
    this.master.gain.setTargetAtTime(narrating ? 0.19 : 0.5, this.context.currentTime, 0.09);
  }

  /** Crossfades to a theme, or fades to silence with null; calling with the current theme does nothing. */
  play(theme: ThemeId | null, fadeSeconds = 1.5): void {
    if (!Number.isFinite(fadeSeconds) || fadeSeconds < 0) throw new Error('Fade seconds must be finite and positive.');
    if (theme === this.currentTheme) return;
    const now = this.context.currentTime;
    const fade = Math.max(0.01, fadeSeconds);
    for (const active of this.active) {
      active.scheduling = false;
      active.disconnectAt = Math.min(active.disconnectAt, now + fade + 0.05);
      active.gain.gain.cancelScheduledValues(now);
      active.gain.gain.setValueAtTime(active.gain.gain.value, now);
      active.gain.gain.linearRampToValueAtTime(0, now + fade);
    }
    this.currentTheme = theme;
    if (theme !== null) {
      const gain = this.keep(this.context.createGain());
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(1, now + fade);
      gain.connect(this.master);
      this.active.push({ id: theme, gain, startContext: now, nextThemeTime: 0, scheduling: true, disconnectAt: Infinity });
    }
    this.ensureTimer();
  }

  /** A one-shot cue over whatever is playing; strength 0..1 scales loudness. */
  sting(id: StingerId, strength = 1): void {
    if (!Number.isFinite(strength)) throw new Error('Stinger strength must be finite.');
    const gain = this.keep(this.context.createGain());
    const level = Math.min(1, Math.max(0, strength));
    gain.gain.value = level;
    gain.connect(this.master);
    const now = this.context.currentTime;
    if (id === 'transform') this.transform(now, gain);
    else if (id === 'rub') this.celesta(now, gain, 81, 0.6, 0.75);
    else if (id === 'splashdown') this.splashdown(now, gain);
    else if (id === 'fall') this.fall(now, gain);
    else this.respawn(now, gain);
    this.disconnectLater(gain, now + 3.4);
  }

  /** Stops scheduling and disconnects every node it made. */
  dispose(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        // Already stopped sources throw in some browsers.
      }
    }
    for (const node of this.nodes) node.disconnect();
    this.nodes.clear();
    this.sources.clear();
    this.active = [];
    this.currentTheme = null;
    this.liveNotes = 0;
  }

  private ensureTimer(): void {
    if (this.timer !== null) return;
    this.timer = setInterval(() => this.schedule(), SCHEDULE_INTERVAL_MS);
    this.schedule();
  }

  private schedule(): void {
    const now = this.context.currentTime;
    const horizon = now + LOOKAHEAD_SECONDS;
    for (const active of this.active) {
      if (!active.scheduling) continue;
      const from = active.nextThemeTime;
      const to = Math.max(from, horizon - active.startContext);
      for (const event of themeEvents(active.id, from, to)) this.playEvent(event, active.startContext + event.time, active.gain);
      active.nextThemeTime = to;
    }
    this.active = this.active.filter(active => {
      if (now < active.disconnectAt) return true;
      active.gain.disconnect();
      this.nodes.delete(active.gain);
      return false;
    });
    if (this.active.length === 0 && this.currentTheme === null) {
      if (this.timer !== null) clearInterval(this.timer);
      this.timer = null;
    }
  }

  private playEvent(event: ThemeEvent, at: number, target: AudioNode): void {
    if (this.liveNotes >= MAX_LIVE_NOTES) return;
    this.liveNotes++;
    this.disconnectLater(target, at + event.duration + 1, () => this.liveNotes--, false);
    if (event.voice === 'fiddle') this.filteredOsc(at, event.duration, event.midi, event.velocity * 0.16, 'sawtooth', 2400, target, true);
    else if (event.voice === 'cello') this.filteredOsc(at, event.duration, event.midi, event.velocity * 0.14, 'sawtooth', 500, target, false);
    else if (event.voice === 'strings' || event.voice === 'cluster' || event.voice === 'leap-pad' || event.voice === 'leap-hold') this.strings(at, event.duration, event.midi, event.velocity * 0.09, target);
    else if (event.voice === 'flute') this.flute(at, event.duration, event.midi, event.velocity * 0.13, target);
    else if (event.voice === 'bansuri') this.bansuri(at, event, target);
    else if (event.voice === 'tanpura') this.tanpura(at, event.midi, event.velocity * 0.13, target);
    else if (event.voice === 'pluck') this.pluck(at, event.duration, event.midi, event.velocity * 0.12, target);
    else if (event.voice === 'drone') this.drone(at, event.midi, event.velocity * 0.16, target);
    else if (event.voice === 'tabla') this.tabla(at, event.midi, event.velocity, target);
    else if (event.voice === 'pearl-drums') event.midi < 40 ? this.kick(at, event.velocity * 0.22, target) : this.slap(at, event.velocity * 0.12, target);
    else if (event.voice === 'heartbeat') this.kick(at, event.velocity * 0.16, target, 80, 38);
    else if (event.voice === 'kick') {
      this.kick(at, event.velocity * 0.43, target, 156, 42, 0.061);
      this.noiseHit(at, 0.026, event.velocity * 0.12, 2600, 'bandpass', target, 0);
    } else if (event.voice === 'snare') {
      this.kick(at, event.velocity * 0.155, target, 245, 161, 0.056);
      this.noiseHit(at, 0.115, event.velocity * 0.38, 1660, 'bandpass', target, 0.04);
      this.noiseHit(at + 0.014, 0.168, event.velocity * 0.108, 3600, 'highpass', target, 0.085);
    } else if (event.voice === 'hats' || event.voice === 'open-hat') {
      this.noiseHit(at, event.voice === 'hats' ? 0.047 : 0.22, event.velocity * 0.071, 7650, 'highpass', target, 0);
    } else if (event.voice === '808') {
      const f = midiFrequency(event.midi);
      const bass = this.source(this.context.createOscillator());
      const gain = this.keep(this.context.createGain());
      bass.frequency.setValueAtTime(f * 1.37, at);
      bass.frequency.exponentialRampToValueAtTime(f, at + 0.093);
      this.envelope(gain.gain, at, event.duration, 0.32 * event.velocity, 0.043, 0.21);
      bass.connect(gain).connect(target);
      bass.start(at);
      bass.stop(at + event.duration + 0.03);
      this.release([gain], at + event.duration + 0.05);
      this.simpleOsc(at, event.duration * 0.85, event.midi + 12, 0.091 * event.velocity, 'triangle', target, 0);
    } else if (event.voice === 'keys') {
      this.simpleOsc(at, event.duration, event.midi, event.velocity * 0.091, 'sine', target, 0.23);
      this.simpleOsc(at, 0.19, event.midi + 12, event.velocity * 0.024, 'triangle', target, 0.15);
    }
    else if (event.voice === 'shimmer') this.shimmer(at, event.duration, event.midi, event.velocity * 0.06, target);
  }

  private filteredOsc(at: number, duration: number, midi: number, level: number, type: OscillatorType, cutoff: number, target: AudioNode, vibrato: boolean): void {
    const osc = this.source(this.context.createOscillator());
    const filter = this.keep(this.context.createBiquadFilter());
    const amp = this.keep(this.context.createGain());
    osc.type = type;
    osc.frequency.setValueAtTime(midiFrequency(midi), at);
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    this.envelope(amp.gain, at, duration, level, 0.015, 0.18);
    osc.connect(filter).connect(amp);
    this.connectVoice(amp, target, 0.25, at + duration + 0.35);
    if (vibrato && duration > 0.55) this.vibrato(osc.frequency, midi, at + 0.15, at + duration, 5.5, 12);
    osc.start(at);
    osc.stop(at + duration + 0.25);
    this.release([filter, amp], at + duration + 0.35);
  }

  private strings(at: number, duration: number, midi: number, level: number, target: AudioNode): void {
    const amp = this.keep(this.context.createGain());
    const filter = this.keep(this.context.createBiquadFilter());
    filter.type = 'lowpass';
    filter.frequency.value = 1200;
    this.envelope(amp.gain, at, duration, level, 0.5, 0.8);
    filter.connect(amp);
    this.connectVoice(amp, target, 0.25, at + duration + 1.1);
    for (const detune of [-7, 0, 7]) {
      const osc = this.source(this.context.createOscillator());
      osc.type = 'sawtooth';
      osc.frequency.value = midiFrequency(midi);
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start(at);
      osc.stop(at + duration + 1);
    }
    this.release([filter, amp], at + duration + 1.1);
  }

  private flute(at: number, duration: number, midi: number, level: number, target: AudioNode): void {
    this.simpleOsc(at, duration, midi, level, 'sine', target, 0.25);
    this.simpleOsc(at, duration, midi, level * 0.22, 'triangle', target, 0.1);
    this.noiseHit(at, 0.05, level * 0.35, 2500, 'highpass', target, 0.05);
  }

  private bansuri(at: number, { duration, midi, glideFrom, velocity }: ThemeEvent, target: AudioNode): void {
    const osc = this.source(this.context.createOscillator());
    const amp = this.keep(this.context.createGain());
    const f = midiFrequency(midi);
    const level = velocity * 0.22;
    const end = at + duration;
    this.bansuriWave ??= this.context.createPeriodicWave(new Float32Array(6), new Float32Array([0, 1, 0.24, 0.11, 0.045, 0.022]));
    osc.setPeriodicWave(this.bansuriWave);

    // Bend into the note, then let the vibrato arrive with the breath rather than on the attack.
    const settle = at + Math.min(duration * 0.36, glideFrom === undefined ? 0.04 : 0.17);
    osc.frequency.setValueAtTime(midiFrequency(glideFrom ?? midi - 0.12), at);
    osc.frequency.exponentialRampToValueAtTime(f * 1.003, settle);
    osc.frequency.exponentialRampToValueAtTime(f, settle + 0.045);
    if (duration > 0.55) this.vibrato(osc.frequency, midi, at + 0.25, end, 4.8, 11);
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(level * 0.8, at + Math.min(0.045, duration * 0.2));
    amp.gain.linearRampToValueAtTime(level, at + duration * 0.42);
    amp.gain.linearRampToValueAtTime(level * 0.8, at + duration * 0.88);
    amp.gain.linearRampToValueAtTime(0, end + 0.07);
    osc.connect(amp);
    this.connectVoice(amp, target, 0.3, end + 0.12);
    osc.start(at);
    osc.stop(end + 0.08);
    this.release([amp], end + 0.12);
    this.noiseSweep(at, Math.min(0.85, duration), level * (glideFrom === undefined ? 0.34 : 0.58), f * 5.5, f * 3.2, target);
  }

  private tanpura(at: number, midi: number, level: number, target: AudioNode): void {
    const f = midiFrequency(midi);
    // Let the open string ring across subsequent plucks; its bright bridge harmonics die away first.
    for (const [ratio, strength, decay] of [[1, 0.78, 3.9], [2.002, 0.53, 3.5], [3.006, 0.37, 2.4], [5.01, 0.19, 1.5]]) {
      const osc = this.source(this.context.createOscillator());
      const amp = this.keep(this.context.createGain());
      const end = at + decay;
      osc.frequency.setValueAtTime(f * ratio * 1.006, at);
      osc.frequency.exponentialRampToValueAtTime(f * ratio, at + 0.12);
      amp.gain.setValueAtTime(0, at);
      amp.gain.linearRampToValueAtTime(level * strength, at + 0.012);
      amp.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(amp);
      this.connectVoice(amp, target, 0.25, end + 0.05);
      osc.start(at);
      osc.stop(end);
      this.release([amp], end + 0.05);
    }
  }

  /** A plucked string: bright and quick, with a faint octave above it. */
  private pluck(at: number, duration: number, midi: number, level: number, target: AudioNode): void {
    const length = Math.min(0.14, duration);
    this.simpleOsc(at, length, midi, level, 'triangle', target, 0.2);
    this.simpleOsc(at, length * 0.8, midi + 12, level * 0.25, 'sine', target, 0.2);
  }

  private drone(at: number, midi: number, level: number, target: AudioNode): void {
    this.filteredOsc(at, 3, midi, level, 'sawtooth', 1500, target, false);
  }

  private tabla(at: number, midi: number, velocity: number, target: AudioNode): void {
    if (midi === noteMidi('C2')) {
      this.kick(at, velocity * 0.12, target, 95, 70);
      this.simpleOsc(at, 0.15, noteMidi('C5'), velocity * 0.04, 'sine', target, 0.05);
    } else if (midi === noteMidi('B1')) this.kick(at, velocity * 0.08, target, 80, 64);
    else if (midi === noteMidi('F4')) this.simpleOsc(at, 0.12, noteMidi('F5'), velocity * 0.07, 'triangle', target, 0.04);
    else this.noiseHit(at, 0.04, velocity * 0.055, 3200, 'bandpass', target, 0.02);
  }

  private kick(at: number, level: number, target: AudioNode, from = 120, to = 45, sweep = 0.25): void {
    const osc = this.source(this.context.createOscillator());
    const amp = this.keep(this.context.createGain());
    osc.type = 'sine';
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + sweep);
    this.envelope(amp.gain, at, 0.25, level, 0.005, 0.24);
    osc.connect(amp).connect(target);
    osc.start(at);
    osc.stop(at + 0.3);
    this.release([amp], at + 0.35);
  }

  private slap(at: number, level: number, target: AudioNode): void {
    this.noiseHit(at, 0.08, level, 1800, 'bandpass', target, 0.04);
  }

  private shimmer(at: number, duration: number, midi: number, level: number, target: AudioNode): void {
    const osc = this.source(this.context.createOscillator());
    const amp = this.keep(this.context.createGain());
    osc.type = 'sine';
    const frequency = midiFrequency(midi);
    osc.frequency.setValueAtTime(frequency, at);
    osc.frequency.linearRampToValueAtTime(frequency * 9 / 8, at + Math.min(8, duration));
    this.envelope(amp.gain, at, duration, level, 1.5, 0.5);
    osc.connect(amp);
    this.connectVoice(amp, target, 0.35, at + duration + 0.7);
    osc.start(at);
    osc.stop(at + duration + 0.6);
    this.release([amp], at + duration + 0.7);
  }

  private simpleOsc(at: number, duration: number, midi: number, level: number, type: OscillatorType, target: AudioNode, wet: number): void {
    const osc = this.source(this.context.createOscillator());
    const amp = this.keep(this.context.createGain());
    osc.type = type;
    osc.frequency.value = midiFrequency(midi);
    this.envelope(amp.gain, at, duration, level, 0.02, Math.min(0.8, duration));
    osc.connect(amp);
    this.connectVoice(amp, target, wet, at + duration + 1);
    osc.start(at);
    osc.stop(at + duration + 0.9);
    this.release([amp], at + duration + 1);
  }

  private celesta(at: number, target: AudioNode, midi: number, duration: number, level: number): void {
    this.simpleOsc(at, duration, midi, level * 0.16, 'sine', target, 0.35);
    this.simpleOsc(at, duration * 0.75, midi + 24, level * 0.035, 'sine', target, 0.35);
  }

  private transform(at: number, target: AudioNode): void {
    for (const [i, midi] of notes('D5 F#5 A5 D6 F#6 A6 D7').entries()) this.celesta(at + i * 0.07, target, midi, 1.2, 1);
    this.noiseSweep(at, 1.2, 0.18, 400, 6000, target);
    for (const midi of notes('D4 F#4 A4 D5')) this.shimmer(at + 1.2, 1.3, midi, 0.08, target);
  }

  private splashdown(at: number, target: AudioNode): void {
    this.kick(at, 0.28, target, 70, 30);
    this.noiseHit(at, 2.5, 0.13, 650, 'lowpass', target, 0.12);
    for (const midi of notes('D3 F#3 A3 D4')) this.strings(at, 3, midi, 0.08, target);
  }

  private fall(at: number, target: AudioNode): void {
    for (const midi of notes('D2 Eb2')) this.strings(at, 2, midi, 0.11, target);
    this.kick(at + 0.05, 0.16, target, 85, 42);
  }

  private respawn(at: number, target: AudioNode): void {
    for (const [i, midi] of notes('D5 A5 D6').entries()) this.celesta(at + i * 0.15, target, midi, 0.9, 0.65);
  }

  private noiseHit(at: number, duration: number, level: number, frequency: number, type: BiquadFilterType, target: AudioNode, wet: number): void {
    const source = this.source(this.context.createBufferSource());
    const filter = this.keep(this.context.createBiquadFilter());
    const amp = this.keep(this.context.createGain());
    source.buffer = this.noiseBuffer();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = type === 'bandpass' ? 5 : 0.7;
    this.envelope(amp.gain, at, duration, level, 0.005, duration);
    source.connect(filter).connect(amp);
    this.connectVoice(amp, target, wet, at + duration + 0.15);
    source.start(at);
    source.stop(at + duration + 0.05);
    this.release([filter, amp], at + duration + 0.15);
  }

  private noiseSweep(at: number, duration: number, level: number, from: number, to: number, target: AudioNode): void {
    const source = this.source(this.context.createBufferSource());
    const filter = this.keep(this.context.createBiquadFilter());
    const amp = this.keep(this.context.createGain());
    source.buffer = this.noiseBuffer();
    filter.type = 'bandpass';
    filter.Q.value = 4;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + duration);
    this.envelope(amp.gain, at, duration, level, 0.03, 0.25);
    source.connect(filter).connect(amp);
    this.connectVoice(amp, target, 0.2, at + duration + 0.2);
    source.start(at);
    source.stop(at + duration + 0.1);
    this.release([filter, amp], at + duration + 0.2);
  }

  private vibrato(param: AudioParam, midi: number, start: number, stop: number, rate: number, cents: number): void {
    const lfo = this.source(this.context.createOscillator());
    const depth = this.keep(this.context.createGain());
    lfo.frequency.value = rate;
    depth.gain.value = midiFrequency(midi) * (2 ** (cents / 1200) - 1);
    lfo.connect(depth).connect(param);
    lfo.start(start);
    lfo.stop(stop);
    this.release([depth], stop + 0.05);
  }

  private envelope(param: AudioParam, at: number, duration: number, level: number, attack: number, release: number): void {
    const end = at + duration;
    param.cancelScheduledValues(at);
    param.setValueAtTime(0.0001, at);
    param.linearRampToValueAtTime(Math.max(0.0001, level), at + Math.min(attack, duration * 0.45));
    param.setValueAtTime(Math.max(0.0001, level), Math.max(at, end - Math.min(release, duration * 0.5)));
    param.exponentialRampToValueAtTime(0.0001, end + Math.min(release, 1));
  }

  private connectVoice(output: AudioNode, target: AudioNode, wet: number, cleanupAt: number): void {
    output.connect(target);
    if (wet <= 0) return;
    const send = this.keep(this.context.createGain());
    send.gain.value = wet;
    output.connect(send).connect(this.reverb()).connect(this.master);
    this.release([send], cleanupAt);
  }

  private reverb(): ConvolverNode {
    if (this.convolver !== null) return this.convolver;
    const convolver = this.keep(this.context.createConvolver());
    const rate = this.context.sampleRate;
    const length = Math.floor(rate * 2);
    const impulse = this.context.createBuffer(2, length, rate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2.4;
    }
    convolver.buffer = impulse;
    this.reverbGain = this.keep(this.context.createGain());
    this.reverbGain.gain.value = 0.25;
    convolver.connect(this.reverbGain);
    this.convolver = convolver;
    return convolver;
  }

  private noiseBuffer(): AudioBuffer {
    if (this.noise !== null) return this.noise;
    const rate = this.context.sampleRate;
    const buffer = this.context.createBuffer(1, rate, rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    return buffer;
  }

  private keep<T extends AudioNode>(node: T): T {
    this.nodes.add(node);
    return node;
  }

  private source<T extends AudioScheduledSourceNode>(node: T): T {
    this.sources.add(node);
    this.nodes.add(node);
    node.addEventListener('ended', () => {
      node.disconnect();
      this.sources.delete(node);
      this.nodes.delete(node);
    }, { once: true });
    return node;
  }

  private disconnectLater(node: AudioNode, at: number, after?: () => void, disconnect = true): void {
    setTimeout(() => {
      if (disconnect) {
        node.disconnect();
        this.nodes.delete(node);
      }
      if (after) after();
    }, Math.max(0, (at - this.context.currentTime) * 1000));
  }

  private release(nodes: readonly AudioNode[], at: number): void {
    setTimeout(() => {
      for (const node of nodes) {
        node.disconnect();
        this.nodes.delete(node);
      }
    }, Math.max(0, (at - this.context.currentTime) * 1000));
  }
}
