import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import type { RiverAudio } from '../world/audio';
import type { Playback } from '../world/screenplay';

const VOICE_KEY = 'banaras-voice-off';

type ClipCache = Map<string, { controller: AbortController; buffer: Promise<AudioBuffer | null> }>;

function cue(cache: ClipCache, audio: AudioContext, clip: string, next?: string) {
  for (const [id, line] of cache) {
    if (id === clip || id === next) continue;
    line.controller.abort();
    cache.delete(id);
  }
  for (const id of [clip, next]) {
    if (!id || cache.has(id)) continue;
    const controller = new AbortController();
    const buffer = fetch(import.meta.env.BASE_URL + 'voices/' + id + '.mp3', { signal: controller.signal })
      .then(async response => response.ok ? audio.decodeAudioData(await response.arrayBuffer()) : null)
      .catch(() => null);
    cache.set(id, { controller, buffer });
  }
  return cache.get(clip)!.buffer;
}

export function useVoice(gameAudio: RiverAudio) {
  const [muted, setMuted] = useState(() => {
    try { return localStorage.getItem(VOICE_KEY) === '1'; } catch { return false; }
  });
  const [context, setContext] = useState<AudioContext | null>(null);
  const cache = useRef<ClipCache>(new Map()).current;

  // Unlock in the user's click, not after the first clip finishes downloading.
  function connect() {
    if (!window.AudioContext) return;
    try {
      const bus = context ?? new AudioContext();
      if (!context) setContext(bus);
      if (bus.state !== 'running') void bus.resume().catch(() => {});
      return bus;
    } catch { /* Captions and progression also work without audio. */ }
  }

  function toggle() {
    if (muted) connect();
    setMuted(!muted);
    try { localStorage.setItem(VOICE_KEY, muted ? '0' : '1'); } catch { /* Session only. */ }
  }

  useEffect(() => () => {
    if (!context) return;
    for (const item of cache.values()) item.controller.abort();
    cache.clear();
    void context.close();
  }, [context, cache]);
  function start(first?: string) {
    const bus = !muted && connect();
    if (bus && first) void cue(cache, bus, first);
  }
  return { audio: muted ? null : context, cache, muted, toggle, start, gameAudio };
}

export type Voice = ReturnType<typeof useVoice>;

export function VoiceButton({ voice }: { voice: Voice }) {
  const Icon = voice.muted ? MicOff : Mic;
  const label = voice.muted ? 'Enable dialogue' : 'Mute dialogue';
  return <button className="dialogue-toggle" aria-label={label} title={label} onClick={voice.toggle}><Icon size={18} /></button>;
}

/** Keep a slow, blocked or missing clip from ever holding a player in the film. */
export function useLine({ audio, cache, gameAudio }: Voice, clip: string | null, onEnd?: () => void, caption = '', paused = false,
  next?: string, shotDuration?: number) {
  const [take, setTake] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const done = useRef(onEnd);
  done.current = onEnd;
  const playback = useMemo<Playback & { spoken: number }>(() => ({
    seconds: 0, spoken: 0, level: 0, progress: 0, sample() {},
  }), [clip, take, shotDuration]);
  useLayoutEffect(() => {
    if (!speaking) return;
    gameAudio.setDialogueActive(true);
    return () => gameAudio.setDialogueActive(false);
  }, [gameAudio, speaking]);
  useLayoutEffect(() => {
    setSpeaking(false);
    if ((!clip && !shotDuration) || paused) return;
    const duration = shotDuration ?? Math.max(3.6, caption.split(' ').length * 0.39 + 1);
    let source: AudioBufferSourceNode | undefined;
    let timer: number | undefined;
    let finished = false;
    // The camera may already have moved while the first buffer decoded.
    // Resuming from its clock would skip that much dialogue on every pause.
    const offset = playback.spoken;
    let anchor = playback.seconds;
    let progress = playback.progress;
    let remaining = duration * (1 - progress);
    let started = performance.now() / 1000;
    playback.sample = () => {
      const elapsed = Math.max(0, (source && audio ? audio.currentTime : performance.now() / 1000) - started);
      const buffer = source?.buffer;
      playback.seconds = anchor + elapsed;
      if (buffer || !audio) playback.spoken = offset + elapsed;
      playback.progress = progress + (1 - progress) * Math.min(1, elapsed / Math.max(0.001, remaining));
      if (!clip) return;
      if (!buffer) {
        const time = playback.seconds;
        playback.level = elapsed < remaining - 0.3 ? Math.abs(Math.sin(time * 13) * Math.cos(time * 5.7)) * 0.7 : 0;
        return;
      }
      // Read the syllable being played, including the offset after resume. No
      // second audio graph or per-frame React updates are needed for lip sync.
      const samples = buffer.getChannelData(0);
      const start = Math.max(0, Math.floor((offset + elapsed - 0.032) * buffer.sampleRate));
      const end = Math.min(samples.length, start + Math.floor(0.064 * buffer.sampleRate));
      let power = 0;
      for (let i = start; i < end; i += 8) power += samples[i] ** 2;
      playback.level = Math.min(1, Math.max(0, Math.sqrt(power * 8 / Math.max(1, end - start)) * 6 - 0.07));
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      playback.sample();
      playback.sample = () => {};
      playback.level = 0;
      window.clearTimeout(timer);
      setSpeaking(false);
      done.current?.();
    };
    if (caption || shotDuration) timer = window.setTimeout(finish, remaining * 1000);
    if (audio && clip) void cue(cache, audio, clip, next).then(buffer => {
      if (!buffer || finished || audio.state !== 'running') return;
      // Switch clocks at the last presented pose, never rewind the camera
      // when a late decode arrives or start a voice over the next shot.
      if (caption && playback.seconds - offset > 0.65) return;
      if (offset >= buffer.duration) return finish();
      anchor = playback.seconds;
      progress = playback.progress;
      remaining = buffer.duration - offset;
      source = audio.createBufferSource();
      source.buffer = buffer;
      source.connect(audio.destination);
      source.onended = finish;
      started = audio.currentTime;
      source.start(0, offset);
      setSpeaking(true);
      window.clearTimeout(timer);
      if (caption) timer = window.setTimeout(finish, remaining * 1000 + 1200);
    });
    return () => {
      playback.sample();
      playback.sample = () => {};
      finished = true;
      window.clearTimeout(timer);
      if (source) source.onended = null;
      source?.stop();
      source?.disconnect();
    };
  }, [audio, cache, clip, next, playback, caption, paused, shotDuration]);
  return { speaking, playback, replay: () => setTake(value => value + 1) };
}
