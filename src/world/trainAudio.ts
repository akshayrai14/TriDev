const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

interface Rolling {
  wheels: AudioBufferSourceNode;
  joints: AudioBufferSourceNode;
  rumble: BiquadFilterNode;
  metal: BiquadFilterNode;
  bridge: GainNode;
  strikes: GainNode;
  volume: GainNode;
}

export class TrainVoice {
  private readonly master: GainNode;
  private readonly input: BiquadFilterNode;
  private readonly send: GainNode;
  private readonly feedback: GainNode;
  private readonly sources = new Set<AudioScheduledSourceNode>();
  private rolling: Rolling | null = null;
  private noise: AudioBuffer | null = null;
  private clatter: AudioBuffer | null = null;
  private reed: PeriodicWave | null = null;
  private lastHorn = -Infinity;
  private level = 0;
  private bridge = 0;
  private tunnel = 0;
  private speed = 12.5;
  private disposed = false;

  constructor(private readonly context: AudioContext, destination: AudioNode) {
    this.master = context.createGain();
    this.master.gain.value = 0.76;
    this.master.connect(destination);
    this.input = context.createBiquadFilter();
    this.input.type = 'lowpass';
    this.input.frequency.value = 10000;
    this.input.connect(this.master);

    // Both the whistles and the wheels excite the tunnel. Each return loses more treble.
    this.send = context.createGain();
    this.send.gain.value = 0;
    const delay = context.createDelay(0.3);
    delay.delayTime.value = 0.147;
    const damp = context.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 1630;
    damp.Q.value = -3;
    this.feedback = context.createGain();
    this.feedback.gain.value = 0.41;
    this.input.connect(this.send).connect(delay).connect(damp).connect(this.master);
    damp.connect(this.feedback).connect(delay);
  }

  horn(strength = 1): void {
    if (this.disposed) return;
    if (!Number.isFinite(strength)) throw new Error('Horn strength must be finite.');
    const now = this.context.currentTime;
    const volume = clamp01(strength);
    if (!volume || now - this.lastHorn < 1.7) return;
    this.lastHorn = now;
    this.hornBlast(now, 0.83, volume);
    this.hornBlast(now + 1.06, 0.46, volume * 0.91);
  }

  setRumble(level: number, onBridge: number, tunnel = 0): void {
    if (this.disposed) return;
    if (![level, onBridge, tunnel].every(Number.isFinite)) throw new Error('Train rumble must be finite.');
    this.level = clamp01(level);
    this.bridge = clamp01(onBridge);
    if (this.tunnel !== clamp01(tunnel)) {
      this.tunnel = clamp01(tunnel);
      const now = this.context.currentTime;
      this.send.gain.setTargetAtTime(0.61 * this.tunnel, now, 0.09);
      this.input.frequency.setTargetAtTime(10000 - 6600 * this.tunnel, now, 0.1);
    }
    this.updateRolling();
  }

  setSpeed(speed: number): void {
    if (this.disposed) return;
    if (!Number.isFinite(speed) || speed < 0) throw new Error('Train speed must be finite and positive.');
    if (this.speed === speed) return;
    this.speed = speed;
    this.updateRolling();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const source of this.sources) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    this.sources.clear();
    this.rolling = null;
    this.noise = this.clatter = this.reed = null;
    this.input.disconnect();
    this.feedback.disconnect();
    this.send.disconnect();
    this.master.disconnect();
  }

  private play(source: AudioScheduledSourceNode, at: number, duration?: number): void {
    this.sources.add(source);
    source.onended = () => {
      source.onended = null;
      source.disconnect();
      this.sources.delete(source);
    };
    source.start(at);
    if (duration !== undefined) source.stop(at + duration);
  }

  private updateRolling(): void {
    const now = this.context.currentTime;
    if (this.level <= 0.0001 || this.speed === 0) {
      if (this.rolling) {
        this.rolling.volume.gain.setTargetAtTime(0, now, 0.024);
        this.rolling.wheels.stop(now + 0.15);
        this.rolling.joints.stop(now + 0.15);
        this.rolling = null;
      }
      return;
    }
    const roll = this.rolling ??= this.startRolling();
    const pace = clamp01(this.speed / 36);
    const pressure = clamp01(this.speed / 10);
    roll.volume.gain.setTargetAtTime(this.level * pressure * (0.67 + 0.33 * pace), now, 0.066);
    roll.wheels.playbackRate.setTargetAtTime(0.65 + 0.87 * pace, now, 0.075);
    roll.rumble.frequency.setTargetAtTime(102 + 129 * pace, now, 0.065);
    roll.metal.frequency.setTargetAtTime(370 + 450 * pace, now, 0.065);
    roll.bridge.gain.setTargetAtTime(0.29 + 0.54 * this.bridge, now, 0.051);
    roll.strikes.gain.setTargetAtTime(0.35 + 0.25 * this.bridge, now, 0.048);
    roll.joints.playbackRate.setTargetAtTime(Math.min(2.9, this.speed / 12.5), now, 0.068);
  }

  private startRolling(): Rolling {
    const context = this.context;
    const wheels = context.createBufferSource();
    wheels.buffer = this.noise ??= this.createNoise();
    wheels.loop = true;
    const joints = context.createBufferSource();
    joints.buffer = this.clatter ??= this.createClatter();
    joints.loop = true;
    const rumble = context.createBiquadFilter();
    rumble.type = 'lowpass';
    rumble.Q.value = 1.8;
    const body = context.createGain();
    body.gain.value = 0.52;
    const metal = context.createBiquadFilter();
    metal.type = 'bandpass';
    metal.Q.value = 2.4;
    const bridge = context.createGain();
    const strikes = context.createGain();
    const volume = context.createGain();
    volume.gain.value = 0;
    wheels.connect(rumble).connect(body).connect(volume);
    wheels.connect(metal).connect(bridge).connect(volume);
    joints.connect(strikes).connect(volume);
    volume.connect(this.input);
    this.play(wheels, context.currentTime);
    this.play(joints, context.currentTime);
    return { wheels, joints, rumble, metal, bridge, strikes, volume };
  }

  private hornBlast(at: number, length: number, level: number): void {
    const context = this.context;
    if (!this.reed) {
      const partials = new Float32Array([0, 1, 0.83, 0.57, 0.32, 0.26, 0.14, 0.09, 0.05]);
      this.reed = context.createPeriodicWave(new Float32Array(partials.length), partials);
    }
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(630, at);
    filter.frequency.exponentialRampToValueAtTime(1450 + 1250 * level, at + 0.095);
    filter.frequency.exponentialRampToValueAtTime(950, at + length + 0.09);
    const pressure = context.createGain();
    pressure.gain.setValueAtTime(0, at);
    pressure.gain.linearRampToValueAtTime(level, at + 0.059);
    pressure.gain.linearRampToValueAtTime(level * 0.83, at + length);
    pressure.gain.exponentialRampToValueAtTime(0.0001, at + length + 0.18);
    filter.connect(pressure).connect(this.input);
    for (const [hz, volume, lag] of [[246, 0.21, 0], [310, 0.17, 0.012], [371, 0.145, 0.023], [496, 0.08, 0.031]]) {
      const tone = context.createOscillator();
      tone.setPeriodicWave(this.reed);
      tone.frequency.setValueAtTime(hz * 0.948, at + lag);
      tone.frequency.exponentialRampToValueAtTime(hz * 1.008, at + 0.103);
      tone.frequency.linearRampToValueAtTime(hz, at + length);
      tone.frequency.exponentialRampToValueAtTime(hz * 0.924, at + length + 0.126);
      const gain = context.createGain();
      gain.gain.value = volume;
      tone.connect(gain).connect(filter);
      this.play(tone, at + lag, length + 0.19);
    }
    const air = context.createBufferSource();
    air.buffer = this.noise ??= this.createNoise();
    const hiss = context.createBiquadFilter();
    hiss.type = 'bandpass';
    hiss.frequency.value = 1320;
    const valve = context.createGain();
    valve.gain.setValueAtTime(0.55, at);
    valve.gain.exponentialRampToValueAtTime(0.16, at + 0.16);
    valve.gain.linearRampToValueAtTime(0.32, at + length);
    air.connect(hiss).connect(valve).connect(pressure);
    this.play(air, at, length + 0.19);
  }

  /** Bake pairs of axle strikes once. Playback speed advances their phase even across frame stalls. */
  private createClatter(): AudioBuffer {
    const rate = this.context.sampleRate;
    const buffer = this.context.createBuffer(1, Math.round(3.6 * rate), rate);
    const samples = buffer.getChannelData(0);
    const accents = [1, 0.68, 0.78, 0.54, 0.91, 0.63, 0.86, 0.57];
    for (let axle = 0; axle < 2; axle++) {
      const hit = new Float32Array(Math.round(0.207 * rate));
      for (let i = 0; i < hit.length; i++) {
        const t = i / rate;
        const phase = 2 * Math.PI * t * (axle ? 1.085 : 1);
        const rim = 0.22 * Math.sin(phase * 612) + 0.12 * Math.sin(phase * 1537);
        const tick = (Math.random() - 0.5) * Math.exp(-206 * t);
        hit[i] = Math.min(1, t * 1800) * (tick + rim * Math.exp(-52 * t) + 0.43 * Math.sin(phase * 96) * Math.exp(-33 * t));
      }
      for (const [index, accent] of accents.entries()) {
        const at = 0.013 + index * 0.45 - (index % 2) * 0.061 + axle * (0.115 + 0.014 * accent);
        const offset = Math.round(at * rate);
        const weight = accent * (axle ? 0.78 : 1);
        for (let i = 0; i < hit.length; i++) samples[offset + i] += hit[i] * weight;
      }
    }
    return buffer;
  }

  private createNoise(): AudioBuffer {
    const rate = this.context.sampleRate;
    const buffer = this.context.createBuffer(1, rate * 3, rate);
    const samples = buffer.getChannelData(0);
    const smoothing = 1 - Math.exp(-2 * Math.PI * 184 / rate);
    let body = 0;
    for (let i = 0; i < samples.length; i++) {
      const white = Math.random() * 2 - 1;
      body += smoothing * (white - body);
      samples[i] = 3.4 * body + 0.35 * white;
    }
    return buffer;
  }
}
