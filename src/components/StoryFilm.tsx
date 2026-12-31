import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, FastForward, Home, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useLine, VoiceButton } from './Dialogue';
import type { Voice } from './Dialogue';
import type { GhatEngine } from '../world/GhatEngine';
import type { Scene, Shot } from '../world/screenplay';

function Insert({ shot }: { shot: Shot }) {
  if (shot === 'pattern') return <div className="loom-shot">
    <div>{Array.from({ length: 81 }, (_, i) => <i key={i} style={{ animationDelay: (i % 9 + Math.floor(i / 9)) * 0.09 + 's' }} />)}</div>
  </div>;
  if (shot === 'pact') return <div className="exit-rule"><small>EXIT PROTOCOL</small><strong>One player only.</strong></div>;
  return null;
}

export default function StoryFilm({ engine, scenes, title, voice, finish, cinematic, menu, sound, audioBusy, toggleSound }: {
  engine: GhatEngine; scenes: readonly Scene[]; title?: string; voice: Voice; finish: (skipped: boolean) => void;
  cinematic: boolean; menu?: () => void;
  sound: boolean; audioBusy: boolean; toggleSound: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const scene = scenes[index];
  const light = useRef<HTMLDivElement>(null);
  const takeoff = scene.shot === 'takeoff';
  const throughSun = takeoff || scenes[index - 1]?.shot === 'takeoff';
  const [waitingForBoat, setWaitingForBoat] = useState(scene.shot === 'panorama');
  const last = index === scenes.length - 1;
  function advance() {
    if (last) finish(false);
    else { setPaused(false); setIndex(index + 1); }
  }
  const { speaking, replay, playback } = useLine(voice, scene.clip, scene.shot === 'invite' ? undefined : advance,
    scene.line, paused || waitingForBoat, scenes[index + 1]?.clip, scene.duration);
  useLayoutEffect(() => {
    engine.setFilm(scene, playback);
  }, [engine, scene, playback]);
  useLayoutEffect(() => {
    const veil = light.current;
    if (!veil || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Hide the jump along the river at the exact moment the rug crosses the moon.
    let frame: number;
    function sample() {
      const t = Math.max(0, 1 - (takeoff ? 1 - playback.progress : playback.progress) / 0.085);
      veil!.style.opacity = String(t * t * (3 - 2 * t));
      if (!paused && (takeoff || t > 0)) frame = requestAnimationFrame(sample);
    }
    sample();
    return () => cancelAnimationFrame(frame);
  }, [playback, paused, takeoff]);
  useLayoutEffect(() => {
    if (!waitingForBoat) return;
    // Start the flight clock only after the launch and both faces have drawn.
    const frame = requestAnimationFrame(() => setWaitingForBoat(false));
    return () => cancelAnimationFrame(frame);
  }, [waitingForBoat]);
  useLayoutEffect(() => () => engine.setFilm(null), [engine]);
  useEffect(() => { engine.pauseFilm(paused); }, [engine, paused, scene]);
  useEffect(() => {
    const onHide = () => { if (document.hidden) setPaused(true); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);

  useEffect(() => {
    if (!cinematic) return;
    const key = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code === 'Escape') setPaused(value => !value);
      else if (event.code === 'KeyM') voice.toggle();
      else if (event.code === 'KeyR') { setPaused(false); replay(); }
      else if (event.target instanceof HTMLButtonElement && event.target.matches(':focus-visible')) return;
      else if (event.code === 'Space') setPaused(value => !value);
      else if (event.key === 'Enter') finish(true);
      else return;
      event.preventDefault();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [cinematic, voice, finish, replay]);

  if (cinematic) return <div className={'navik-film' + (paused ? ' paused' : '')}>
    {throughSun && <div className="sun-cut" ref={light} aria-hidden="true" />}
    {scene.shot === 'wheel' && <div className="helm-time">Naya Ghat <span>The next morning</span></div>}
    {scene.shot === 'keeper' && <div className="helm-time">Kaka Baba <span>Outside the Brass Lantern</span></div>}
    <div className="transport">
      {menu && <button aria-label="Main menu" onClick={menu}><Home size={16} /></button>}
      <button aria-label={sound ? 'Mute game sound' : 'Enable game sound'} aria-pressed={sound}
        title="Music and effects" onClick={toggleSound} disabled={audioBusy}>
        {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
      </button>
      <VoiceButton voice={voice} />
      {paused && <button aria-label="Replay line" title="Replay line (R)" onClick={() => { setPaused(false); replay(); }}>
        <RotateCcw size={16} /></button>}
      <button aria-label={paused ? 'Resume film' : 'Pause film'} onClick={() => setPaused(!paused)}>
        {paused ? <Play size={16} /> : <Pause size={16} />}<kbd>Space</kbd>
      </button>
      <button aria-label="Skip film" className="skip-story" onClick={() => finish(true)}>Skip <kbd>Enter</kbd></button>
    </div>
    {scene.line && <div className="film-caption" aria-live="polite" aria-atomic="true">
      <p aria-label={(scene.speaker === 'B2' ? 'Bittu' : scene.speaker) + ': ' + scene.line}>{scene.line}</p>
    </div>}
  </div>;

  return <div className={'opening' + (paused ? ' paused' : '')}>
    <div key={scene.clip} className={'film-shot shot-' + scene.shot} aria-hidden="true"><Insert shot={scene.shot} /></div>
    <div className="film-tools">
      <VoiceButton voice={voice} />
      <button aria-label={paused ? 'Resume film' : 'Pause film'} onClick={() => setPaused(!paused)}>
        {paused ? <Play size={17} /> : <Pause size={17} />}
      </button>
      <button className="skip-story" onClick={() => finish(true)}>Skip film <FastForward size={15} /></button>
    </div>
    <div className={'scene-stamp' + (title ? ' chapter-title' : '')} key={index}>
      <strong>{scene.time ?? (scene.shot === 'establish' ? title : scene.shot === 'route' ? 'The route' : 'B2')}</strong>
      <span>{scene.where}</span>
    </div>
    <div className="subtitles">
      <div aria-live="polite" aria-atomic="true">
        <b className={scene.speaker === 'B2' ? 'radio-name' : ''}>{scene.speaker === 'B2' ? 'B2 · Bittu' : scene.speaker}
          {speaking && <i className="voice-meter" aria-hidden="true" />}</b>
        <p>{scene.line}</p>
      </div>
      <div className="film-actions">
        <button aria-label="Replay line" onClick={() => { setPaused(false); replay(); }}><RotateCcw size={17} /></button>
        <button className="launch" onClick={advance}>{scene.action ?? 'Next'} <ArrowRight size={17} /></button>
      </div>
    </div>
    <div className="scene-track" aria-hidden="true">{scenes.map((s, i) => <i key={s.clip} className={index >= i ? 'lit' : ''} />)}</div>
  </div>;
}
