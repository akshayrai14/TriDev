export interface BoatAudioState {
  kind: 'rowing' | 'motor' | 'car' | 'rickshaw' | null;
  throttle: number;
  speed: number;
  stroke: number;
  impact: number;
  steer?: number;
  fall?: number;
  /** Present at a sailing helm, even when the sail is slack or underwater. */
  canvas?: number;
  submerged?: boolean;
}

export type EffectKind =
  | 'splash' | 'dive' | 'step' | 'stroke' | 'kick' | 'gasp' | 'thump' | 'rung' | 'diamond'
  | 'pour' | 'sip' | 'crunch' | 'clay' | 'groan' | 'snort' | 'hooves' | 'damru' | 'damruRoll'
  | 'rugWake' | 'rugLift' | 'flightWind' | 'chapterChange'
  | 'clink' | 'whoosh' | 'plop' | 'rumble' | 'surge' | 'creak' | 'sail' | 'bell' | 'homeBell' | 'ring' | 'stand' | 'pass' | 'horn'
  | 'steel' | 'bowDraw' | 'loose' | 'lash' | 'sweep' | 'roar' | 'snarl' | 'smash' | 'rail' | 'door' | 'handbrake' | 'macaque' | 'temple' | 'foot' | 'run'
  | 'starter' | 'splinter' | 'market' | 'gravel' | 'herd' | 'armJump' | 'wreck' | 'birds' | 'waves' | 'distantBell';

/** Shortest repeat for each effect, so rapid events never pile into noise. */
const EFFECT_GAP: Record<EffectKind, number> = {
  splash: 0.12, dive: 0.3, step: 0.07, stroke: 0.08, kick: 0.08, gasp: 0.6, thump: 0.1, rung: 0.12, diamond: 0.09,
  pour: 0.8, sip: 0.35, crunch: 0.25, clay: 0.3, groan: 1.2, snort: 0.8, hooves: 0.16,
  clink: 0.3, whoosh: 0.3, plop: 0.3, rumble: 1.4, surge: 0.9, creak: 0.8, sail: 0.6, bell: 2, ring: 0.45, stand: 0.2,
  pass: 0.5, horn: 2.5, homeBell: 0.34, damru: 0.08, damruRoll: 0.55,
  rugWake: 1.2, rugLift: 1, flightWind: 0.32, chapterChange: 0.45,
  steel: 0.12, bowDraw: 0.25, loose: 0.25, lash: 0.25, sweep: 0.25, roar: 1.2, snarl: 0.55, smash: 0.18, rail: 0.15,
  door: 0.3, starter: 0.7, handbrake: 0.45, macaque: 0.75, temple: 2.4,
  foot: 0.17, run: 0.12, splinter: 0.45, market: 1.8, gravel: 0.24, herd: 0.22, armJump: 0.2, wreck: 0.7,
  birds: 3.9, waves: 1.1, distantBell: 17.1,
};

/** Where story music and other long voices play: through the ambient switch, so turning sound off silences them too. */
export interface AudioBus {
  context: AudioContext;
  destination: AudioNode;
}

const unit = (value: number) => Math.min(1, Math.max(0, value));
const UP_SHIFT = [12, 22, 33, 45];
const WATER_BED = 0.15;

export const DAMRU_TAPS = [0, 0.19, 0.55];

/** One twist of the wrist. Render the two beads and their rebounds into one
 * sample so a slow graphics frame can't swallow the softer drum head. */
function damruStroke(context: AudioContext, noise: Float32Array) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * 0.43), rate);
  const pcm = buffer.getChannelData(0);
  for (const [delay, hz, strength] of [[0, 263, 1], [0.062, 373, 0.89], [0.132, 278, 0.54], [0.161, 401, 0.23]]) {
    const start = Math.round(delay * rate);
    for (let i = start; i < pcm.length; i++) {
      const t = (i - start) / rate;
      const phase = Math.PI * 2 * hz * (t + 0.004 * (1 - Math.exp(-92 * t)));
      const skin = Math.sin(phase) * Math.exp(-22 * t)
        + (0.66 * Math.sin(1.59 * phase) + 0.47 * Math.sin(2.14 * phase)) * Math.exp(-35 * t)
        + (0.32 * Math.sin(2.65 * phase) + 0.27 * Math.sin(3.61 * phase)) * Math.exp(-62 * t);
      const bead = (noise[i] - 0.54 * noise[i + 1]) * Math.exp(-197 * t) + 0.57 * Math.sin(phase * 6.41) * Math.exp(-120 * t);
      pcm[i] += strength * (skin * Math.min(1, t * 1250) + bead) * 0.54;
    }
  }
  for (let i = 0; i < pcm.length; i++) pcm[i] = Math.tanh(pcm[i]);
  return buffer;
}
const FIRING_HZ_PER_MPS = [13.5, 7.7, 5.35, 4, 3.2];

interface NoiseBand {
  filter: BiquadFilterNode;
  volume: GainNode;
}

/** Only one vehicle can be under the player. Reuse its three noise bands for tyres or water. */
class VehicleVoice {
  private readonly motor: GainNode;
  private readonly exhaust: BiquadFilterNode;
  private readonly crank: OscillatorNode;
  private readonly whine: OscillatorNode;
  private readonly gears: GainNode;
  private readonly skid: OscillatorNode;
  private readonly squeal: GainNode;
  private readonly noise: AudioBufferSourceNode;
  private readonly body: NoiseBand;
  private readonly wind: NoiseBand;
  private readonly friction: NoiseBand;
  private readonly side: StereoPannerNode;
  private gear = 0;
  private shiftedAt = -Infinity;
  private readonly targets = new Map<AudioParam, number>();
  engineLevel = 0;
  rowingLevel = 0;

  constructor(private readonly context: AudioContext, destination: AudioNode, noise: AudioBuffer) {
    this.motor = context.createGain();
    this.motor.gain.value = 0;
    this.motor.connect(destination);
    this.exhaust = context.createBiquadFilter();
    this.exhaust.type = 'lowpass';
    this.exhaust.connect(this.motor);

    // Unequal firings on successive half turns, with a quieter, slightly detuned gearbox above.
    this.crank = context.createOscillator();
    const partials = new Float32Array([0, 0.29, 1, 0.14, 0.58, 0.1, 0.36, 0.13, 0.27, 0, 0.18, 0.1, 0.16]);
    this.crank.setPeriodicWave(context.createPeriodicWave(new Float32Array(partials.length), partials));
    const block = context.createGain();
    block.gain.value = 0.27;
    this.crank.frequency.value = 18;
    this.crank.connect(block).connect(this.exhaust);
    this.whine = context.createOscillator();
    this.whine.type = 'triangle';
    this.whine.frequency.value = 73;
    const gears = this.gears = context.createGain();
    gears.gain.value = 0.04;
    this.whine.connect(gears).connect(this.exhaust);

    this.noise = context.createBufferSource();
    this.noise.buffer = noise;
    this.noise.loop = true;
    const intake = context.createGain();
    intake.gain.value = 0.16;
    this.noise.connect(intake).connect(this.exhaust);
    this.side = context.createStereoPanner();
    this.side.connect(destination);
    this.skid = context.createOscillator();
    this.squeal = context.createGain();
    this.squeal.gain.value = 0;
    this.skid.type = 'triangle';
    this.skid.connect(this.squeal).connect(this.side);
    this.body = this.band('lowpass', destination);
    this.wind = this.band('bandpass', destination);
    this.friction = this.band('bandpass', this.side);
    this.crank.start();
    this.whine.start();
    this.skid.start();
    this.noise.start();
  }

  private band(type: BiquadFilterType, output: AudioNode): NoiseBand {
    const filter = this.context.createBiquadFilter();
    filter.type = type;
    const volume = this.context.createGain();
    volume.gain.value = 0;
    this.noise.connect(filter).connect(volume).connect(output);
    return { filter, volume };
  }

  private glide(param: AudioParam, target: number, decay = 0.05): void {
    const last = this.targets.get(param);
    if (last !== undefined && Math.abs(last - target) <= Math.abs(target) * 0.004) return;
    this.targets.set(param, target);
    param.setTargetAtTime(target, this.context.currentTime, decay);
  }

  private mix(band: NoiseBand, frequency: number, q: number, level: number): void {
    this.glide(band.filter.frequency, frequency);
    this.glide(band.filter.Q, q);
    this.glide(band.volume.gain, level, level ? 0.035 : 0.02);
  }

  update(state: BoatAudioState): void {
    const now = this.context.currentTime;
    const speed = Math.min(80, Math.abs(state.speed));
    const load = unit(Math.abs(state.throttle));
    const steer = Math.max(-1, Math.min(1, state.steer ?? 0));
    const gust = 0.86 + 0.09 * Math.sin(now * 3.7) + 0.05 * Math.sin(now * 8.9);
    const fall = unit(state.fall ?? 0);
    let firing: number;
    if (state.kind === 'car' || state.kind === 'rickshaw') {
      const car = state.kind === 'car';
      const pace = unit(speed / (car ? 55 : 19));
      const grip = fall ? 0 : unit(speed / 9);
      const slip = grip * unit(state.stroke);
      const scrub = grip * Math.abs(steer) * (0.35 + 0.65 * pace);
      const gear = this.gear;
      while (this.gear < UP_SHIFT.length && speed > UP_SHIFT[this.gear]) this.gear++;
      while (this.gear && speed < UP_SHIFT[this.gear - 1] - 2.2) this.gear--;
      if (car && gear !== this.gear && this.engineLevel) this.shiftedAt = now;
      const torque = 1 - 0.42 * Math.max(0, 1 - (now - this.shiftedAt) / 0.16);
      firing = fall ? 26 : car
        ? Math.max(32 + 35 * load, speed * FIRING_HZ_PER_MPS[this.gear] + 16 * load + 11 * slip)
        : 57 + pace * 80 + 32 * load;
      this.engineLevel = fall ? 0 : torque * (0.16 + 0.49 * load + 0.21 * pace);
      this.rowingLevel = 0;
      const chatter = Math.sin(now * 33 + 1.4 * Math.sin(now * 17));
      this.glide(this.gears.gain, 0.078 + 0.078 * load + 0.05 * pace);
      this.glide(this.skid.frequency, 630 + 290 * pace + 230 * slip + 64 * chatter);
      this.glide(this.squeal.gain, (0.125 + 0.026 * chatter) * slip ** 1.45, 0.032);
      const buffeting = fall * (0.7 + 0.3 * Math.sin(15 * now + Math.sin(now * 7)));
      const shift = unit(1 - (now - this.shiftedAt) / 0.19);
      this.mix(this.body, 250 + 220 * pace + 410 * fall + 970 * shift, 0.9, 0.26 * pace + 0.42 * buffeting + 0.23 * shift);
      this.mix(this.wind, 710 + 780 * pace + 1300 * fall, 0.72, gust * (0.18 * pace ** 2 + 0.38 * fall));
      this.mix(this.friction, 760 + 570 * pace + 450 * slip + 110 * Math.sin(now * 33),
        1.2 + 12 * slip, 0.34 * scrub + 0.82 * slip);
      this.glide(this.side.pan, steer * 0.48);
    } else {
      this.glide(this.gears.gain, 0.075);
      this.glide(this.squeal.gain, 0);
      const rowing = state.kind === 'rowing';
      const underwater = !!state.submerged;
      const fill = underwater ? 0 : unit(state.canvas ?? 0);
      const pace = unit(speed / (rowing ? 3 : state.kind === 'motor' ? 11 : 5.8));
      const stroke = rowing ? load * Math.max(0, Math.cos(state.stroke)) ** 3 : 0;
      const swell = 0.68 + 0.19 * Math.sin(now * 4.1) + 0.13 * Math.sin(now * 7.3 + 1);
      const flap = fill * (0.5 + 0.5 * Math.sin(now * 28 + 1.9 * Math.sin(now * 6))) ** 3;
      firing = 37 + load * 34 + pace * 42;
      this.engineLevel = state.kind === 'motor' ? load * 0.72 : 0;
      this.rowingLevel = WATER_BED * (0.32 * pace * swell + 0.4 * stroke);
      this.mix(this.body, underwater ? 175 : 410 + 480 * swell, 1.1, this.rowingLevel + 0.15 * fill + (underwater ? 0.24 * WATER_BED : 0));
      this.mix(this.wind, 1100 + pace * 1100, 0.78, underwater ? 0 : gust * (0.13 * pace * WATER_BED + 0.19 * fill));
      this.mix(this.friction, underwater ? 210 : 390 + 720 * swell + 700 * stroke, 1.2,
        0.47 * flap + WATER_BED * (underwater ? 0.055 * pace : 0.19 * pace * swell + 0.2 * stroke));
      this.glide(this.side.pan, 0.29 * Math.sin(now * 2.3) + 0.19 * steer);
    }
    const inertia = fall ? 0.19 : 0.068;
    this.glide(this.crank.frequency, firing * 0.5 * (1 + 0.008 * Math.sin(now * 24)), inertia);
    this.glide(this.whine.frequency, firing * 2.023, inertia);
    this.glide(this.exhaust.frequency, 210 + 2.5 * firing + 540 * load);
    this.glide(this.motor.gain, this.engineLevel, fall ? 0.21 : 0.043);
  }

  stop(immediate = false): void {
    const now = this.context.currentTime;
    for (const node of [this.motor, this.squeal, this.body.volume, this.wind.volume, this.friction.volume]) {
      node.gain.setTargetAtTime(0, now, 0.012);
    }
    for (const source of [this.crank, this.whine, this.skid, this.noise]) {
      source.stop(now + (immediate ? 0 : 0.08));
      if (immediate) source.disconnect();
    }
  }
}

export class RiverAudio {
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private paused = true;
  private dialogueActive = false;
  private master: GainNode | null = null;
  private wind: AudioBufferSourceNode | null = null;
  private vehicle: GainNode | null = null;
  private drive: VehicleVoice | null = null;
  private boatEnabled = true;
  private lastImpact = 0;
  private lastHitAt = -Infinity;
  private effects: GainNode | null = null;
  private readonly sides: StereoPannerNode[] = [];
  private noise: AudioBuffer | null = null;
  private drum: AudioBuffer | null = null;
  private effectsOn = false;
  private music: GainNode | null = null;
  private readonly lastEffect = new Map<EffectKind, number>();
  private readonly transients = new Set<AudioScheduledSourceNode>();
  private steps = 0;
  private gallops = 0;
  private enableRequest = 0;
  private disposed = false;

  private get mixLevel(): number {
    // The limiter restores the factor of three. Dialogue plays on a separate context.
    return this.paused ? 0 : (this.dialogueActive ? 0.65 : 1) / 3;
  }

  private initialize(): AudioContext {
    if (!this.context) {
      const context = new AudioContext();
      this.context = context;
      // Preserve unity gain for the usual mix; bend only coincident peaks (score + vehicle + hits).
      const mix = this.output = context.createGain();
      mix.gain.value = this.mixLevel;
      const limiter = context.createWaveShaper();
      const curve = new Float32Array(1025);
      for (let i = 0; i < curve.length; i++) {
        const x = 3 * (i / 512 - 1);
        curve[i] = Math.abs(x) < 0.6 ? x : Math.sign(x) * (0.6 + 0.34 * Math.tanh((Math.abs(x) - 0.6) / 0.34));
      }
      limiter.curve = curve;
      mix.connect(limiter).connect(context.destination);
      this.master = context.createGain();
      this.master.gain.value = 0;
      this.master.connect(mix);
      const buffer = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
      const samples = buffer.getChannelData(0);
      let previous = 0;
      for (let i = 0; i < samples.length; i++) {
        previous = (previous + (Math.random() * 2 - 1) * 0.018) / 1.018;
        samples[i] = previous * (0.6 + Math.sin(i / context.sampleRate * Math.PI) * 0.12);
      }
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 780;
      this.wind = context.createBufferSource();
      this.wind.buffer = buffer;
      this.wind.loop = true;
      this.wind.connect(filter);
      filter.connect(this.master);
      this.wind.start();
      this.vehicle = context.createGain();
      this.vehicle.gain.value = this.boatEnabled ? 1 : 0;
      this.vehicle.connect(mix);
      this.noise = context.createBuffer(1, context.sampleRate * 3, context.sampleRate);
      const white = this.noise.getChannelData(0);
      for (let i = 0; i < white.length; i++) white[i] = Math.random() * 2 - 1;
      this.effects = context.createGain();
      this.effects.gain.value = 0;
      this.effects.connect(mix);
      for (const pan of [-0.32, 0.32]) {
        const side = context.createStereoPanner();
        side.pan.value = pan;
        side.connect(this.effects);
        this.sides.push(side);
      }
      this.music = context.createGain();
      this.music.gain.value = 0;
      this.music.connect(mix);
    }
    return this.context;
  }

  /** The music bus while sound is on; null while it is off, so nothing is made that could not be heard. */
  storyBus(): AudioBus | null {
    const context = this.context;
    if (!context || !this.music || !this.effectsOn || this.paused || context.state !== 'running') return null;
    return { context, destination: this.music };
  }

  // Let existing sounds decay while paused instead of resuming halfway through a horn or impact.
  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (this.output) this.output.gain.setTargetAtTime(this.mixLevel, this.output.context.currentTime, 0.018);
  }

  setDialogueActive(active: boolean): void {
    if (this.dialogueActive === active) return;
    this.dialogueActive = active;
    if (!this.paused && this.output) {
      this.output.gain.setTargetAtTime(this.mixLevel, this.output.context.currentTime, active ? 0.025 : 0.2);
    }
  }

  /** A mobile browser can interrupt a running context during a call or tab switch. */
  resume(): void {
    const context = this.context;
    if (context && context.state !== 'running' && context.state !== 'closed') void context.resume().catch(() => {});
  }

  async enable(): Promise<void> {
    if (this.disposed) return;
    if (this.effectsOn) { this.resume(); return; }
    const request = ++this.enableRequest;
    const context = this.initialize();
    await context.resume();
    if (this.disposed || request !== this.enableRequest) return;
    this.master?.gain.setTargetAtTime(0.15, context.currentTime, 0.08);
    this.effectsOn = true;
    this.effects?.gain.setTargetAtTime(0.9, context.currentTime, 0.05);
    this.music?.gain.setTargetAtTime(0.8, context.currentTime, 0.1);
  }

  setBoatSoundEnabled(enabled: boolean): void {
    this.boatEnabled = enabled;
    if (this.context) this.vehicle?.gain.setTargetAtTime(enabled ? 1 : 0, this.context.currentTime, 0.015);
    if (!enabled) {
      this.drive?.stop();
      this.drive = null;
    }
  }

  setBoatState(state: BoatAudioState): void {
    const context = this.context;
    if (!context || !this.vehicle || !this.noise || context.state !== 'running') return;
    const active = this.boatEnabled && this.effectsOn && !this.paused;
    if (active && (state.kind !== null || state.canvas !== undefined)) {
      this.drive ??= new VehicleVoice(context, this.vehicle, this.noise);
      this.drive.update(state);
    } else if (this.drive) {
      this.drive.stop();
      this.drive = null;
    }
    const now = context.currentTime;
    if (active && state.impact > 0.12 && this.lastImpact < 0.10 && now - this.lastHitAt > 0.16) {
      this.lastHitAt = now;
      const hit = unit(state.impact);
      this.tone(now, 'sine', 155, 42, 0.22 * hit, 0.32, this.vehicle);
      this.hiss(now, 'lowpass', 1500, 0.9, 0.32 * hit, 0.002, 0.16, 0, 380, this.vehicle);
      this.tone(now + 0.078, 'triangle', 110, 62, 0.081 * hit, 0.17, this.vehicle);
    }
    this.lastImpact = state.impact;
  }

  get debug(): { running: boolean; engineLevel: number; rowingLevel: number } {
    return { running: this.context?.state === 'running',
      engineLevel: this.drive?.engineLevel ?? 0, rowingLevel: this.drive?.rowingLevel ?? 0 };
  }

  /** A short synthesised sound for something the traveller does; silent while ambient sound is off. */
  effect(kind: EffectKind, strength = 1): void {
    const context = this.context;
    if (!context || !this.effects || !this.noise || !this.effectsOn || this.paused || context.state !== 'running' || strength <= 0) return;
    const now = context.currentTime;
    if (now - (this.lastEffect.get(kind) ?? -Infinity) < EFFECT_GAP[kind]) return;
    this.lastEffect.set(kind, now);
    const mix = kind === 'waves' || kind === 'surge' ? WATER_BED
      : kind === 'splash' || kind === 'dive' || kind === 'stroke' || kind === 'kick' ? 0.35 : 1;
    const s = mix * Math.max(0.01, Math.min(1.5, Number.isFinite(strength) ? strength : 1));
    switch (kind) {
      case 'birds':
        this.chirp(s);
        break;
      case 'waves': {
        const pitch = 0.87 + Math.random() * 0.26;
        this.hiss(now, 'lowpass', 520 * pitch, 0.8, 0.255 * s, 0.52, 1.52, 0.23, 1280);
        this.hiss(now + 0.24, 'bandpass', 2150 * pitch, 0.84, 0.154 * s, 0.41, 1.41, 0.08, 600, this.sides[0]);
        this.hiss(now + 0.72, 'bandpass', 980 * pitch, 0.72, 0.135 * s, 0.38, 1.4, 0.16, 3100, this.sides[1]);
        for (let i = 0; i < 7; i++) {
          const at = now + 0.36 + i * 0.17 + Math.random() * 0.11;
          const hz = 360 + 780 * Math.random();
          this.tone(at, 'sine', hz, hz * 1.42, 0.031 * s, 0.086, this.sides[i % 2], 0.003);
          this.hiss(at, 'highpass', 2200, 0.9, 0.068 * s, 0.011, 0.15, 0, 1300, this.sides[i % 2]);
        }
        break;
      }
      case 'distantBell':
        this.bell();
        break;
      case 'splash':
        this.hiss(now, 'lowpass', 900 + 1500 * s, 0.7, 0.26 * s, 0.004, 0.22 + 0.5 * s);
        this.tone(now, 'sine', 120, 45, 0.16 * s, 0.24);
        break;
      case 'dive':
        this.hiss(now, 'highpass', 1500, 0.7, 0.16 * s, 0.003, 0.3);
        this.tone(now + 0.02, 'sine', 260, 70, 0.14 * s, 0.2);
        break;
      case 'step':
        this.hiss(now, 'lowpass', 1300, 0.9, 0.08 * s, 0.003, 0.1 + 0.1 * s);
        break;
      case 'stroke':
        this.hiss(now, 'bandpass', 1500, 1.1, 0.18 * s, 0.012, 0.24, 0, 560);
        break;
      case 'kick':
        this.hiss(now, 'lowpass', 850, 0.8, 0.06 * s, 0.006, 0.15);
        break;
      case 'gasp':
        this.hiss(now, 'bandpass', 1900, 2.2, 0.05, 0.08, 0.26);
        break;
      case 'thump':
        this.tone(now, 'sine', 140, 48, 0.18 * s, 0.16);
        break;
      case 'rung':
        this.hiss(now, 'bandpass', 2050, 1.4, 0.22 * s, 0.003, 0.13, 0, 860);
        this.tone(now, 'triangle', 316, 155, 0.11 * s, 0.11);
        this.tone(now + 0.024, 'sine', 156, 118, 0.072 * s, 0.14);
        break;
      case 'diamond':
        this.ring(now, 1175, 0.101 * s, 0.27);
        this.tone(now + 0.059, 'sine', 1760, 1760, 0.084 * s, 0.42);
        if (s > 1) this.ring(now + 0.14, 2349, 0.067, 0.65);
        break;
      case 'foot':
      case 'run': {
        const running = kind === 'run';
        const side = this.sides[this.steps++ % 2];
        const heel = 155 + 45 * Math.random();
        const toe = now + (running ? 0.036 : 0.079);
        this.tone(now, 'sine', heel, running ? 57 : 81, (running ? 0.135 : 0.076) * s, 0.16, side);
        this.hiss(now, 'lowpass', heel * 9, 0.8, (running ? 0.22 : 0.15) * s, 0.002, 0.086, 0, 760, side);
        this.hiss(toe, 'bandpass', 2360, 1.1, 0.12 * s, 0.007, running ? 0.09 : 0.15, 0, 1450, side);
        if (running) {
          this.hiss(toe + 0.03, 'bandpass', 1150, 0.7, 0.064 * s, 0.044, 0.15, 0, 3150, side);
          if (this.steps % 4 === 0) this.hiss(now, 'bandpass', 1440, 1.8, 0.099 * s, 0.067, 0.26, 0.04, 770);
        }
        break;
      }
      case 'steel':
        this.hiss(now, 'bandpass', 1200, 4.5, 0.32 * s, 0.02, 0.125, 0.065, 4800);
        this.hiss(now + 0.031, 'highpass', 3100, 0.8, 0.095 * s, 0.001, 0.092);
        this.ring(now + 0.03, 1210 + 90 * Math.random(), 0.077 * s, 0.87);
        this.tone(now + 0.03, 'triangle', 240, 88, 0.106 * s, 0.18);
        break;
      case 'bowDraw':
        this.hiss(now, 'bandpass', 1160, 3.6, 0.13 * s, 0.24, 0.18, 0, 2670);
        for (const delay of [0, 0.082, 0.15, 0.21, 0.255]) {
          this.tone(now + delay, 'triangle', 180 + delay * 390, 290 + delay * 520, 0.066 * s, 0.108);
        }
        break;
      case 'loose':
        this.hiss(now, 'highpass', 1850, 1.1, 0.27 * s, 0.001, 0.11);
        this.tone(now, 'triangle', 423, 123, 0.19 * s, 0.32, this.effects, 0.002);
        this.tone(now, 'sine', 821, 347, 0.096 * s, 0.24, this.effects, 0.002);
        this.hiss(now + 0.02, 'bandpass', 4170, 2.4, 0.24 * s, 0.056, 0.29, 0, 710, this.sides[0]);
        this.hiss(now + 0.07, 'bandpass', 2970, 3, 0.16 * s, 0.065, 0.21, 0, 460, this.sides[1]);
        break;
      case 'lash':
        this.hiss(now, 'bandpass', 580, 1.3, 0.42 * s, 0.145, 0.14, 0, 4200);
        this.tone(now + 0.04, 'triangle', 376, 68, 0.17 * s, 0.25, this.effects, 0.125);
        this.hiss(now + 0.174, 'highpass', 2350, 0.85, 0.25 * s, 0.003, 0.092, 0, 830);
        break;
      case 'sweep':
        this.hiss(now, 'bandpass', 290, 0.9, 0.46 * s, 0.16, 0.25, 0.04, 1660);
        this.hiss(now + 0.09, 'lowpass', 1700, 1.1, 0.24 * s, 0.12, 0.23, 0, 290);
        this.tone(now + 0.055, 'triangle', 132, 46, 0.19 * s, 0.42, this.effects, 0.14);
        break;
      case 'smash':
        this.tone(now, 'sine', 168, 37, 0.33 * s, 0.53);
        this.hiss(now, 'lowpass', 3400, 1.3, 0.46 * s, 0.001, 0.35, 0.022, 270);
        this.ring(now + 0.006, 527, 0.083 * s, 0.73);
        this.tone(now + 0.049, 'sine', 79, 35, 0.19 * s, 0.88);
        this.hiss(now + 0.074, 'bandpass', 1300, 0.85, 0.18 * s, 0.037, 0.46, 0, 470);
        break;
      case 'rail':
        this.hiss(now, 'bandpass', 3070, 1.8, 0.32 * s, 0.002, 0.134, 0, 830);
        this.ring(now, 394, 0.11 * s, 0.85);
        this.tone(now + 0.007, 'sine', 165, 68, 0.17 * s, 0.25);
        this.ring(now + 0.082, 840, 0.048 * s, 0.29);
        break;
      case 'door':
        this.hiss(now, 'highpass', 2100, 0.8, 0.087 * s, 0.001, 0.046);
        this.tone(now + 0.023, 'sine', 154, 61, 0.21 * s, 0.29);
        this.hiss(now + 0.021, 'lowpass', 680, 1.5, 0.41 * s, 0.002, 0.24, 0, 260);
        this.tone(now + 0.072, 'triangle', 580, 311, 0.076 * s, 0.087);
        this.hiss(now + 0.078, 'bandpass', 2910, 1.4, 0.144 * s, 0.001, 0.065);
        break;
      case 'starter':
        this.hiss(now, 'bandpass', 1650, 1.2, 0.28 * s, 0.002, 0.075, 0, 490);
        for (const delay of [0, 0.12, 0.215, 0.29]) {
          const crank = 89 + 86 * delay;
          this.tone(now + delay, 'triangle', crank, 175, 0.19 * s, 0.17, this.effects, 0.027);
          this.tone(now + delay, 'triangle', crank * 5, 830, 0.089 * s, 0.15, this.effects, 0.018);
          this.hiss(now + delay, 'lowpass', 420, 1.9, 0.31 * s, 0.024, 0.095, 0, 1170);
        }
        this.call(now + 0.32, 77, 182, 61, 0.215 * s, 0.72, 1100);
        break;
      case 'handbrake':
        // Ratchet teeth slow as the cable tightens, then the pawl locks against the lever.
        this.hiss(now, 'bandpass', 610, 1.2, 0.19 * s, 0.021, 0.14, 0.096, 1650);
        for (const delay of [0.023, 0.064, 0.11, 0.166]) {
          this.hiss(now + delay, 'bandpass', 3150, 1.6, 0.26 * s, 0.001, 0.046, 0, 1320);
          this.tone(now + delay, 'triangle', 1110 + delay * 950, 530, 0.072 * s, 0.052, this.effects, 0.001);
        }
        this.hiss(now + 0.234, 'lowpass', 3300, 1.6, 0.35 * s, 0.001, 0.095, 0, 520);
        this.tone(now + 0.237, 'triangle', 246, 95, 0.15 * s, 0.138, this.effects, 0.003);
        break;
      case 'gravel':
        this.hiss(now, 'lowpass', 840, 1, 0.24 * s, 0.034, 0.29, 0.23, 510);
        this.hiss(now, 'bandpass', 2200, 1.2, 0.151 * s, 0.057, 0.28, 0.18, 1280);
        for (let i = 0; i < 5; i++) {
          this.hiss(now + i * 0.061 + Math.random() * 0.027, 'bandpass', 900 + 2100 * Math.random(),
            2.2, 0.18 * s, 0.002, 0.058, 0, 610, this.sides[i % 2]);
        }
        break;
      case 'armJump':
        this.hiss(now, 'bandpass', 2150, 1.3, 0.28 * s, 0.005, 0.1, 0, 710);
        this.tone(now, 'triangle', 718, 310, 0.12 * s, 0.093);
        this.tone(now + 0.064, 'sine', 203, 76, 0.2 * s, 0.17);
        this.hiss(now + 0.064, 'highpass', 1840, 0.9, 0.13 * s, 0.002, 0.051);
        break;
      case 'wreck':
        this.tone(now, 'sine', 124, 34, 0.31 * s, 0.71);
        this.hiss(now, 'lowpass', 2900, 1.1, 0.58 * s, 0.002, 0.49, 0.04, 310);
        this.hiss(now + 0.035, 'bandpass', 1580, 6, 0.41 * s, 0.045, 0.35, 0.11, 370);
        this.growl(now + 0.04, 247, 78, 0.09 * s, 0.43);
        for (let i = 0; i < 4; i++) {
          const at = now + 0.076 + 0.09 * i + 0.04 * Math.random();
          this.tone(at, 'triangle', 650 - i * 90, 128, 0.082 * s, 0.14, this.sides[i % 2]);
          this.hiss(at, 'highpass', 2600, 0.8, 0.115 * s / (1 + 0.46 * i), 0.001, 0.157);
        }
        break;
      case 'splinter':
        this.tone(now, 'sine', 113, 39, 0.26 * s, 0.58);
        this.growl(now, 164, 69, 0.116 * s, 0.69);
        this.hiss(now, 'lowpass', 1100, 1.1, 0.38 * s, 0.004, 0.83, 0.065, 320);
        for (let i = 0; i < 6; i++) {
          const at = now + 0.016 * i * i + Math.random() * 0.035;
          const pitch = 350 + Math.random() * 510;
          this.hiss(at, 'bandpass', pitch * 4, 1.4, 0.28 * s, 0.001, 0.097, 0, pitch, this.sides[i % 2]);
          this.tone(at, 'triangle', pitch, pitch * 0.37, 0.078 * s, 0.094, this.sides[i % 2]);
        }
        break;
      case 'damru':
        this.beat(now, s);
        break;
      case 'damruRoll':
        // The opening rhythm must survive frames longer than the gap between beads.
        DAMRU_TAPS.forEach((tap, i) => this.beat(now + tap, s * (i === 1 ? 0.72 : 1)));
        break;
      case 'chapterChange':
        // A softer pair of damru beads, resolving into the score's D.
        this.hiss(now, 'bandpass', 1820, 1.3, 0.12 * s, 0.003, 0.084, 0, 990);
        this.tone(now, 'sine', 336, 165, 0.145 * s, 0.22);
        this.tone(now + 0.038, 'triangle', 478, 266, 0.084 * s, 0.17, this.sides[1]);
        this.tone(now + 0.068, 'sine', 590, 587, 0.053 * s, 0.54, this.sides[0], 0.023);
        break;
      case 'rugWake':
        // The two low threads beat together, then the plucks cross from edge to edge.
        for (const hz of [216, 224]) this.tone(now, 'triangle', hz, 220, 0.088 * s, 0.91, this.effects, 0.135);
        this.hiss(now, 'bandpass', 420, 0.9, 0.17 * s, 0.11, 0.44, 0.08, 1200);
        for (const [i, hz] of [294, 440, 392, 587, 880].entries()) {
          const at = now + 0.18 + i * 0.135;
          const side = this.sides[i % 2];
          this.tone(at, 'triangle', hz * 1.008, hz, 0.13 * s, 0.8, side, 0.005);
          this.tone(at, 'sine', hz * 2.01, hz * 2, 0.037 * s, 0.38, side, 0.003);
        }
        for (let i = 0; i < 3; i++) {
          this.hiss(now + 0.72 + i * 0.063, 'bandpass', 2180 + i * 490, 1.1, 0.16 * s, 0.012, 0.15, 0, 1300, this.sides[i % 2]);
        }
        break;
      case 'rugLift':
        this.hiss(now, 'bandpass', 310, 0.77, 0.38 * s, 0.34, 0.51, 0.14, 3500);
        this.hiss(now + 0.07, 'bandpass', 1050, 1, 0.16 * s, 0.29, 0.42, 0.08, 5100, this.sides[1]);
        this.tone(now, 'triangle', 147, 587, 0.11 * s, 0.68, this.effects, 0.34);
        this.tone(now + 0.06, 'sine', 220, 880, 0.076 * s, 0.62, this.sides[0], 0.31);
        for (const [i, hz] of [587, 880, 1175].entries()) {
          this.tone(now + 0.36 + i * 0.075, 'sine', hz * 0.994, hz, (0.1 - i * 0.018) * s, 0.88, this.sides[i % 2], 0.031);
        }
        break;
      case 'flightWind': {
        // Carry each gust through the next 450 ms beat; let the cloth flap off the beat.
        const gust = 0.8 + 0.4 * Math.random();
        this.hiss(now, 'bandpass', (480 + 190 * s) * gust, 0.72, 0.21 * s, 0.17, 0.55, 0.31, 810 + 430 * s);
        this.hiss(now + 0.045, 'bandpass', (1360 + 690 * s) * gust, 0.93, 0.084 * s, 0.18, 0.56, 0.3, 1010);
        for (let i = 0; i < 2; i++) {
          const at = now + 0.02 + 0.21 * i + 0.12 * Math.random();
          this.hiss(at, 'bandpass', 680 + 480 * Math.random(), 1.1, (0.14 + 0.1 * Math.random()) * s,
            0.016, 0.21, 0.02, 280, this.sides[i]);
        }
        break;
      }
      case 'hooves':
        for (const delay of [0, 0.064, 0.105, 0.174]) {
          this.tone(now + delay, 'sine', 178 - delay * 285, 64, s * 0.138, 0.085);
          this.hiss(now + delay, 'bandpass', 940, 1.9, s * 0.105, 0.002, 0.052);
        }
        break;
      case 'herd': {
        // Separate feet across the stereo field; the less frequent huffs cross the stride.
        const beat = this.gallops++;
        const side = this.sides[beat % 2];
        this.hiss(now, 'lowpass', 330 + 280 * s, 0.8, 0.37 * s, 0.027, 0.34, 0.13, 260);
        this.tone(now, 'sine', 85, 42, 0.161 * s, 0.39);
        for (const [i, offset] of [0, 0.048, 0.105, 0.154, 0.246].entries()) {
          const at = now + offset + Math.random() * 0.022;
          const hoof = this.sides[(beat + i) % 2];
          const pitch = 127 + Math.random() * 89;
          this.tone(at, 'sine', pitch, 57, (i % 2 ? 0.081 : 0.14) * s, 0.139, hoof);
          this.hiss(at, 'bandpass', pitch * (5 + 3 * s), 1.4, 0.24 * s, 0.001, 0.075, 0, 560, hoof);
        }
        const bell = beat % 3 ? 861 : 651;
        this.ring(now + Math.random() * 0.17, bell + Math.random() * 60, 0.046 * s, 0.49, side);
        this.hiss(now + 0.093, 'bandpass', 1050, 1.2, 0.15 * s, 0.044, 0.28, 0.045, 560, side);
        if (beat % 3 === 0) this.snort(now + 0.032, 1.1 * s, side);
        if (beat % 8 === 1) {
          this.call(now, 92, 158, 72, 0.23 * s, 1.12, 890, side);
          this.call(now + 0.053, 179, 307, 132, 0.13 * s, 0.93, 1460, side);
        }
        break;
      }
      case 'pour':
        this.hiss(now, 'bandpass', 2600, 3, 0.045, 0.1, 0.5, 0.9);
        break;
      case 'sip':
        this.hiss(now, 'bandpass', 1200, 4, 0.05, 0.05, 0.22);
        break;
      case 'crunch':
        for (let i = 0; i < 4; i++) this.hiss(now + i * 0.06 + Math.random() * 0.02, 'highpass', 2400, 0.8, 0.06, 0.002, 0.04);
        break;
      case 'clay':
        this.tone(now, 'triangle', 1900, 1500, 0.07, 0.09);
        for (let i = 0; i < 4; i++) this.hiss(now + i * 0.03, 'highpass', 3000, 0.7, 0.07, 0.001, 0.05);
        this.tone(now, 'sine', 160, 60, 0.1, 0.12);
        break;
      case 'groan':
        this.growl(now, 105, 78, 0.1 * s, 1.0);
        break;
      case 'snort':
        this.snort(now, s, this.effects);
        break;
      case 'roar':
        this.call(now, 49, 91, 37, 0.235 * s, 1.42, 680);
        this.call(now + 0.04, 86, 146, 55, 0.124 * s, 1.19, 1140);
        this.hiss(now, 'bandpass', 1220, 1.3, 0.42 * s, 0.119, 0.78, 0.37, 310);
        this.tone(now + 0.079, 'sine', 71, 35, 0.18 * s, 1.08);
        this.hiss(now + 0.81, 'lowpass', 780, 1.2, 0.31 * s, 0.09, 0.68, 0, 240);
        break;
      case 'snarl':
        this.call(now, 73, 114, 48, 0.21 * s, 0.46, 770);
        this.call(now + 0.026, 135, 196, 96, 0.083 * s, 0.38, 1440);
        this.hiss(now, 'bandpass', 1420, 1.2, 0.21 * s, 0.051, 0.32, 0.027, 450);
        break;
      case 'macaque': {
        const root = 407 + Math.random() * 105;
        this.call(now, root, root * 1.93, root * 0.82, 0.105 * s, 0.21, 2580);
        this.hiss(now + 0.03, 'bandpass', 2450, 1.3, 0.11 * s, 0.017, 0.15, 0, 1340);
        this.call(now + 0.22, root * 1.16, root * 1.6, root * 0.69, 0.084 * s, 0.18, 2180);
        break;
      }
      case 'market':
        this.hiss(now, 'bandpass', 610, 1.1, 0.087 * s, 0.35, 0.91, 1.24, 420);
        this.hiss(now + 0.16, 'bandpass', 1520, 1.6, 0.04 * s, 0.34, 0.74, 1.17, 820);
        for (let i = 0; i < 4; i++) {
          const base = 133 + Math.random() * 94;
          this.call(now + i * 0.41 + Math.random() * 0.22, base, base * 1.18, base * 0.92,
            0.01 * s, 0.44 + Math.random() * 0.27, 640, this.sides[i % 2]);
        }
        this.ring(now + 0.23, 1610 + Math.random() * 170, 0.025 * s, 0.39, this.sides[0]);
        this.ring(now + 1.05 + 0.44 * Math.random(), 1110, 0.018 * s, 0.25, this.sides[1]);
        break;
      case 'clink':
        // Glass rings high and briefly; the cork thuds under it.
        this.tone(now, 'triangle', 2650, 2480, 0.05 * s, 0.22);
        this.tone(now + 0.004, 'sine', 3950, 3800, 0.025 * s, 0.14);
        this.tone(now, 'sine', 420, 260, 0.04 * s, 0.06);
        break;
      case 'whoosh':
        this.hiss(now, 'bandpass', 900, 0.8, 0.07 * s, 0.06, 0.24);
        this.hiss(now + 0.018, 'bandpass', 2750, 1.65, 0.17 * s, 0.045, 0.23, 0.026, 680);
        break;
      case 'plop':
        this.tone(now, 'sine', 820, 190, 0.16 * s, 0.13);
        this.hiss(now, 'lowpass', 1400, 0.8, 0.07 * s, 0.004, 0.18);
        break;
      case 'rumble':
        // Something enormous moving under the river.
        this.tone(now, 'sine', 46, 31, 0.3 * s, 2.6);
        this.hiss(now, 'lowpass', 220, 0.7, 0.14 * s, 0.7, 1.9, 0.6);
        this.tone(now, 'triangle', 184, 124, 0.107 * s, 1.85, this.effects, 0.22);
        this.hiss(now, 'bandpass', 590, 1.1, 0.18 * s, 0.42, 1.12, 0.32, 240);
        break;
      case 'surge':
        // Tons of water falling off a hull.
        this.hiss(now, 'lowpass', 520 + 380 * s, 0.6, 0.24 * s, 0.14, 2.2, 0.5);
        this.hiss(now + 0.05, 'bandpass', 1800, 0.7, 0.07 * s, 0.1, 1.6);
        this.hiss(now + 0.19, 'bandpass', 2360, 0.86, 0.15 * s, 0.13, 0.95, 0.2, 460, this.sides[0]);
        this.tone(now, 'sine', 70, 34, 0.24 * s, 1.1);
        break;
      case 'creak':
        this.growl(now, 196, 142, 0.094 * s, 0.7);
        this.tone(now + 0.062, 'triangle', 396, 272, 0.098 * s, 0.63, this.sides[1], 0.108);
        this.hiss(now + 0.18, 'bandpass', 1480, 4, 0.14 * s, 0.16, 0.25, 0, 760);
        break;
      case 'sail':
        this.hiss(now, 'bandpass', 380, 0.6, 0.28 * s, 0.015, 0.28);
        this.hiss(now + 0.16, 'bandpass', 330, 0.6, 0.17 * s, 0.015, 0.22);
        this.hiss(now + 0.036, 'bandpass', 1620, 0.82, 0.29 * s, 0.012, 0.24, 0.035, 530);
        this.tone(now + 0.023, 'triangle', 243, 83, 0.13 * s, 0.19);
        this.hiss(now + 0.19, 'highpass', 3300, 0.8, 0.135 * s, 0.009, 0.21, 0, 1700, this.sides[1]);
        break;
      case 'homeBell':
        this.tone(now, 'sine', 392, 389, 0.11 * s, 2.7);
        this.tone(now, 'sine', 785, 781, 0.086 * s, 1.9);
        this.tone(now, 'sine', 1072, 1066, 0.035 * s, 1.1);
        break;
      case 'temple':
        this.hiss(now, 'bandpass', 2400, 1.4, 0.17 * s, 0.004, 0.15, 0, 1020);
        this.tone(now, 'sine', 1321, 1317, 0.066 * s, 1.36, this.effects, 0.012);
        // Nearly coincident modes beat slowly under the brighter, inharmonic brass partials.
        for (const [hz, gain, duration] of [[220, 0.034, 5.7], [440, 0.045, 5.2], [441.4, 0.027, 4.7],
          [527, 0.021, 3.8], [659, 0.015, 3.1], [930, 0.019, 2.4], [1267, 0.009, 1.8]]) {
          this.tone(now, 'sine', hz * 1.002, hz, s * gain, duration, this.effects, 0.043);
        }
        this.tone(now + 0.23, 'sine', 441, 439, 0.016 * s, 4.3, this.sides[1], 0.105);
        break;
      case 'bell':
        this.tone(now, 'triangle', 880, 872, 0.09 * s, 1.8);
        this.tone(now, 'sine', 1762, 1750, 0.035 * s, 1.1);
        this.tone(now + 0.42, 'triangle', 880, 872, 0.07 * s, 1.6);
        break;
      case 'ring':
        // A bicycle bell: two quick strikes of a small steel dome.
        for (const at of [now, now + 0.15]) {
          this.tone(at, 'triangle', 2350, 2320, 0.05 * s, 0.5);
          this.tone(at, 'sine', 3720, 3690, 0.025 * s, 0.34);
          this.tone(at, 'sine', 5480, 5440, 0.01 * s, 0.2);
        }
        break;
      case 'stand':
        // A bicycle's steel stand kicked up or down: a short clack and the rattle of its spring.
        this.tone(now, 'triangle', 1250, 820, 0.05 * s, 0.07);
        this.hiss(now, 'highpass', 2800, 0.8, 0.05 * s, 0.001, 0.05);
        this.tone(now + 0.01, 'sine', 180, 120, 0.06 * s, 0.09);
        break;
      case 'pass':
        // Tyres and wind swelling as a vehicle draws level, then falling away behind it.
        this.hiss(now, 'bandpass', 760, 0.6, 0.09 * s, 0.32, 0.55);
        this.hiss(now + 0.22, 'bandpass', 470, 0.7, 0.07 * s, 0.2, 0.62);
        this.tone(now + 0.1, 'sine', 90, 55, 0.07 * s, 0.9);
        this.tone(now, 'triangle', 344, 172, 0.068 * s, 0.91, this.effects, 0.31);
        break;
      case 'horn':
        this.honk(now, 0.28, 0.035 * s);
        this.honk(now + 0.42, 0.34, 0.035 * s);
        break;
    }
  }

  private beat(at: number, strength: number): void {
    const context = this.context!;
    const drum = context.createBufferSource();
    drum.buffer = this.drum ??= damruStroke(context, this.noise!.getChannelData(0));
    drum.playbackRate.value = strength < 0.95 ? 1.09 : 0.98;
    const gain = context.createGain();
    gain.gain.value = 0.7 * strength;
    drum.connect(gain).connect(this.effects!);
    this.track(drum, gain);
    drum.start(at);
  }

  private ring(at: number, hz: number, level: number, length: number, output: AudioNode = this.effects!): void {
    this.tone(at, 'sine', hz * 1.012, hz, level, length, output, 0.003);
    this.tone(at, 'sine', hz * 1.48, hz * 1.46, level * 0.57, length * 0.74, output, 0.002);
    this.tone(at, 'sine', hz * 2.79, hz * 2.73, level * 0.31, length * 0.42, output, 0.002);
  }

  private snort(at: number, level: number, output: AudioNode): void {
    this.call(at, 72, 111, 58, 0.11 * level, 0.37, 480, output);
    this.hiss(at, 'bandpass', 920, 1.4, 0.34 * level, 0.011, 0.21, 0.051, 420, output);
    this.hiss(at + 0.19, 'bandpass', 1260, 1.2, 0.22 * level, 0.024, 0.23, 0, 530, output);
  }

  private track(source: AudioScheduledSourceNode, ...nodes: AudioNode[]): void {
    this.transients.add(source);
    source.onended = () => {
      source.onended = null;
      this.transients.delete(source);
      source.disconnect();
      for (const node of nodes) node.disconnect();
    };
  }

  private stopTransients(): void {
    for (const source of this.transients) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    this.transients.clear();
    this.lastEffect.clear();
  }

  /** A car horn: two reeds a third apart, held and then let go. */
  private honk(at: number, length: number, level: number): void {
    const context = this.context!;
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    filter.type = 'lowpass';
    filter.frequency.value = 1900;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + 0.015);
    gain.gain.setValueAtTime(level, at + length - 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    filter.connect(gain);
    gain.connect(this.effects!);
    const voices = [['sawtooth', 415], ['square', 523]] as const;
    for (const [type, frequency] of voices) {
      const oscillator = context.createOscillator();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      oscillator.connect(filter);
      this.track(oscillator, filter, gain);
      oscillator.start(at);
      oscillator.stop(at + length + 0.02);
    }
  }

  private hiss(at: number, type: BiquadFilterType, frequency: number, q: number, level: number,
    attack: number, decay: number, hold = 0, endFrequency = frequency, output: AudioNode = this.effects!): void {
    const context = this.context!;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    const length = attack + hold + decay;
    source.buffer = this.noise;
    source.loop = true;
    source.playbackRate.value = 0.9 + Math.random() * 0.2;
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, at);
    if (endFrequency !== frequency) filter.frequency.exponentialRampToValueAtTime(endFrequency, at + length);
    filter.Q.value = q;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + attack);
    if (hold) gain.gain.setValueAtTime(level, at + attack + hold);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(output);
    this.track(source, filter, gain);
    source.start(at, Math.random() * this.noise!.duration);
    source.stop(at + length + 0.05);
  }

  private tone(at: number, type: OscillatorType, from: number, to: number, level: number, decay: number,
    output: AudioNode = this.effects!, attack = 0.008): void {
    const context = this.context!;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, at);
    oscillator.frequency.exponentialRampToValueAtTime(to, at + decay);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    oscillator.connect(gain);
    gain.connect(output);
    this.track(oscillator, gain);
    oscillator.start(at);
    oscillator.stop(at + decay + 0.02);
  }

  private growl(at: number, from: number, to: number, level: number, length: number): void {
    this.call(at, from, from * 0.97, to, level, length, 620);
  }

  /** Pitch, glottal flutter and the mouth opening/closing move independently. */
  private call(at: number, from: number, peak: number, to: number, level: number, length: number,
    formant: number, output: AudioNode = this.effects!): void {
    const context = this.context!;
    const voice = context.createOscillator();
    const wobble = context.createOscillator();
    const depth = context.createGain();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    voice.type = 'sawtooth';
    voice.frequency.setValueAtTime(from, at);
    voice.frequency.exponentialRampToValueAtTime(peak, at + length * 0.24);
    voice.frequency.exponentialRampToValueAtTime(to, at + length);
    const flutter = length > 1 ? 32 : length < 0.4 ? 18 : 7;
    wobble.frequency.setValueAtTime(flutter + Math.random() * 4, at);
    wobble.frequency.linearRampToValueAtTime(flutter * 0.61, at + length);
    depth.gain.value = peak * (length > 1 ? 0.21 : 0.056);
    wobble.connect(depth);
    depth.connect(voice.frequency);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(formant * 0.48, at);
    filter.frequency.exponentialRampToValueAtTime(formant, at + length * 0.33);
    filter.frequency.exponentialRampToValueAtTime(formant * 0.39, at + length);
    filter.Q.value = 4.2;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + length * 0.105);
    gain.gain.linearRampToValueAtTime(level * 0.76, at + length * 0.59);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    voice.connect(filter);
    filter.connect(gain);
    gain.connect(output);
    this.track(voice, filter, gain);
    this.track(wobble, depth);
    voice.start(at);
    wobble.start(at);
    voice.stop(at + length + 0.02);
    wobble.stop(at + length + 0.02);
  }

  private bell(): void {
    if (!this.context || !this.master || this.context.state !== 'running') return;
    for (const [ratio, volume] of [[1, 0.10], [2.76, 0.035], [5.4, 0.009]]) {
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      const at = this.context.currentTime + 0.3;
      oscillator.type = 'sine';
      oscillator.frequency.value = 392 * ratio;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(volume, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 3.6);
      oscillator.connect(gain);
      gain.connect(this.master);
      this.track(oscillator, gain);
      oscillator.start(at);
      oscillator.stop(at + 3.7);
    }
  }
  private chirp(strength: number): void {
    const now = this.context!.currentTime;
    const pitch = 0.91 + Math.random() * 0.18;
    for (const [i, delay] of [0, 0.18, 0.31, 0.79, 1.04].entries()) {
      const reply = i >= 3;
      const side = this.sides[Number(reply)];
      const hz = [1840, 2180, 1930, 2590, 2170][i] * pitch;
      const at = now + delay;
      const volume = strength * (reply ? 0.067 : 0.093);
      this.tone(at, 'sine', hz, hz * (reply ? 0.61 : 1.53), volume, reply ? 0.26 : 0.17, side, 0.044);
      this.tone(at + 0.029, 'sine', hz * 2.1, hz * (reply ? 1.27 : 2.8), volume * 0.26, 0.124, side, 0.018);
    }
  }

  async disable(): Promise<void> {
    this.enableRequest++;
    this.effectsOn = false;
    if (this.context) {
      this.master?.gain.setTargetAtTime(0, this.context.currentTime, 0.03);
      this.effects?.gain.setTargetAtTime(0, this.context.currentTime, 0.03);
      this.music?.gain.setTargetAtTime(0, this.context.currentTime, 0.05);
      this.drive?.stop(true);
      this.drive = null;
      this.stopTransients();
      this.lastEffect.clear();
      this.lastImpact = 0;
      this.lastHitAt = -Infinity;
      if (this.context.state !== 'closed') await this.context.suspend();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.effectsOn = false;
    this.stopTransients();
    this.wind?.stop();
    this.wind?.disconnect();
    this.drive?.stop(true);
    this.drive = null;
    this.vehicle?.disconnect();
    for (const side of this.sides) side.disconnect();
    this.sides.length = 0;
    this.effects?.disconnect();
    this.music?.disconnect();
    this.master?.disconnect();
    this.output?.disconnect();
    this.drum = null;
    if (this.context && this.context.state !== 'closed') {
      void this.context.close().catch(error => console.warn('River audio could not close cleanly:', error));
    }
    this.context = null;
    this.noise = null;
    this.wind = null;
    this.output = this.vehicle = this.master = this.music = this.effects = null;
  }
}
