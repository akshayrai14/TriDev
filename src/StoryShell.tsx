import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Car, Compass, Diamond, LockKeyhole, Moon, Play, RotateCcw, Sun, Timer, Waves } from 'lucide-react';
import { getGhat } from './data/ghats';
import type { GhatId } from './data/ghats';
import { loadJourney, saveJourney } from './state/journey';
import type { Journey } from './state/journey';
import { advancesNavik, NAVIK_KEY, readNavik, readThreads, THREAD_KEY } from './state/threads';
import type { NavikSave, ThreadRecord } from './state/threads';
import { CHAPTER_ONE_END, LEGS, legAt } from './world/navik';
import { TUNNEL_EXIT, type Bottle } from './world/relics';
import { NAMO, OPENING } from './world/screenplay';
import { POWERS, SPRINT_LENGTH, THREAD_GHATS, timeLabel } from './world/threadGame';
import type { Entry, ThreadView } from './world/threadGame';
import { Brocade } from './components/Brocade';
import { useVoice } from './components/Dialogue';
import { useTouchLayout } from './components/controls';
import { Moorings, Sunrise, TriDevTitle } from './components/Sunrise';
import { RiverAudio } from './world/audio';

const SOUND_KEY = 'banaras-navik-sound';

function readCampaign(): { save: NavikSave; blocked: boolean } {
  try { return { save: readNavik(localStorage.getItem(NAVIK_KEY)), blocked: false }; }
  catch { return { save: readNavik(null), blocked: true }; }
}

function readRecord(): { record: ThreadRecord; blocked: boolean } {
  try { return { record: readThreads(localStorage.getItem(THREAD_KEY)), blocked: false }; }
  catch { return { record: { story: null, best: null }, blocked: true }; }
}

function readWalk(): { journey: Journey; error: string | null } {
  try { return { journey: loadJourney(), error: null }; }
  catch {
    return {
      journey: { visited: [], lastGhat: 'assi' },
      error: 'Your saved walk could not be read. This visit will not overwrite it.',
    };
  }
}

function Rules() {
  const touch = useTouchLayout();
  return <div className="thread-rules">
    <span><Sun size={17} /> Gold is Adi’s dawn</span><span><Moon size={16} /> Blue is B2’s dusk</span>
    <p>Walk into a matching diamond. {touch ? 'Tap the sky to switch and the compass to face the next piece.'
      : <><b>Q</b> switches skies. <b>F</b> faces the next piece.</>}</p>
  </div>;
}

export default function StoryShell() {
  const touch = useTouchLayout();
  const [campaign] = useState(readCampaign);
  const [checkpoint, setCheckpoint] = useState(campaign.save);
  const [navikBlocked, setNavikBlocked] = useState(campaign.blocked);
  const continuing = checkpoint.count > 0 && checkpoint.count < THREAD_GHATS.length;
  const chapter = legAt(checkpoint.count, checkpoint.relic);
  const [initial] = useState(readRecord);
  const [record, setRecord] = useState(initial.record);
  const [unsaved, setUnsaved] = useState(initial.blocked);
  const [walkSave] = useState(readWalk);
  const [journey, setJourney] = useState(walkSave.journey);
  const [walkError, setWalkError] = useState(walkSave.error);
  const freeRoam = checkpoint.count >= CHAPTER_ONE_END;
  const walk = getGhat(journey.lastGhat);
  const [Game, setGame] = useState<typeof import('./App').default | null>(null);
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState('Opening TriDev');
  const [screen, setScreen] = useState<'home' | 'intro' | 'chapters' | 'sprint' | 'drive' | 'play' | 'result' | 'error'>('home');
  const [audio] = useState(() => new RiverAudio());
  const voice = useVoice(audio);
  const [sound, setSound] = useState(() => {
    try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch { return true; }
  });
  const [entry, setEntry] = useState<Entry | null>(null);
  const [result, setResult] = useState<ThreadView | null>(null);
  const [newBest, setNewBest] = useState(false);
  const [failure, setFailure] = useState('');
  const [hint, setHint] = useState(false);
  const seed = useRef(Math.floor(Math.random() * 1000000));
  const focus = useRef<HTMLElement>(null);
  const story = record.story;
  const resumable = story && story.collected.length < THREAD_GHATS.length;

  // Safari requires the game mixer, like the dialogue, to start inside the Play gesture.
  function startSound() {
    if (sound) void audio.enable().catch(() => setSound(false));
  }
  function rememberSound(enabled: boolean) {
    setSound(enabled);
    try { localStorage.setItem(SOUND_KEY, enabled ? 'on' : 'off'); } catch { /* Session only. */ }
  }
  useEffect(() => () => audio.dispose(), [audio]);
  useEffect(() => {
    if (!entry) {
      void audio.disable();
      return;
    }
    const resume = () => {
      if (sound) audio.resume();
      if (voice.audio && voice.audio.state !== 'running') void voice.audio.resume().catch(() => {});
    };
    document.addEventListener('pointerup', resume, true);
    document.addEventListener('keydown', resume, true);
    return () => {
      document.removeEventListener('pointerup', resume, true);
      document.removeEventListener('keydown', resume, true);
    };
  }, [entry, sound, voice.audio, audio]);

  // Leave a paint for the lettering and river before constructing WebGL.
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        import('./App').then(({ default: game }) => setGame(() => game)).catch(() => {
          setFailure('The game could not load. Check your connection and try again.');
          setScreen('error');
        });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  function visit(id: GhatId) {
    setJourney(current => current.lastGhat === id && current.visited.includes(id) ? current
      : { lastGhat: id, visited: [...new Set([...current.visited, id])] });
  }

  useEffect(() => {
    if (walkSave.error || journey === walkSave.journey) return;
    try {
      saveJourney(journey);
      setWalkError(null);
    } catch { setWalkError('Browser storage is unavailable. New visits are available in this tab only.'); }
  }, [journey, walkSave]);

  useEffect(() => {
    if (screen !== 'play' && screen !== 'intro') focus.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
      const menu = focus.current ?? document.querySelector<HTMLElement>('.navik-pause');
      if (menu && event.key.startsWith('Arrow') && !(event.target instanceof HTMLSelectElement)) {
        const choices = [...menu.querySelectorAll<HTMLElement>('button:enabled, select:enabled')];
        if (!choices.length) return;
        event.preventDefault();
        const index = choices.indexOf(document.activeElement as HTMLElement);
        const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
        choices[(index + step + choices.length) % choices.length].focus();
        return;
      }
      if (event.key === 'Escape' && (screen === 'sprint' || screen === 'drive' || screen === 'chapters')) setScreen('home');
      if (event.key === 'Escape' && screen === 'intro' && focus.current) home();
      if (event.key === 'Enter' && event.target === focus.current && !event.repeat) focus.current?.querySelector<HTMLButtonElement>('.launch')?.click();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [screen]);

  function save(next: ThreadRecord) {
    setRecord(next);
    if (initial.blocked) return;
    try {
      localStorage.setItem(THREAD_KEY, JSON.stringify(next));
      setUnsaved(false);
    } catch { setUnsaved(true); }
  }

  function start(next: Entry) {
    if (!ready || next.mode === 'walk' && !freeRoam) return;
    startSound();
    if (next.mode === 'story' || next.mode === 'navik') voice.start();
    if (next.mode === 'story' && !next.collected) save({ ...record, story: { seed: next.seed, collected: [] } });
    setEntry(next);
    setScreen('play');
  }

  function home() {
    setEntry(null);
    setResult(null);
    setScreen('home');
  }

  function weave(view: ThreadView, lost?: Bottle) {
    const { mode, collected, seed, seconds, outfit, bottle, roadPoints } = view;
    const next = { count: collected.length, points: view.points, outfit, relic: view.relic, bottle, roadPoints };
    if (mode === 'navik' && advancesNavik(checkpoint, next, lost)) {
      setCheckpoint(next);
      if (!campaign.blocked) {
        try { localStorage.setItem(NAVIK_KEY, JSON.stringify({ ...next, wardrobe: 2 })); setNavikBlocked(false); }
        catch { setNavikBlocked(true); }
      }
    }
    if (mode === 'story') save({ ...record, story: { seed, collected, outfit } });
    if (collected.length !== view.total) return;
    if (mode === 'sprint') {
      const best = !record.best || seconds < record.best;
      setNewBest(best);
      if (best) save({ ...record, best: seconds });
    }
    if (view.drive) {
      const last = record.road?.[view.drive];
      const best = !last || seconds < last;
      setNewBest(best);
      if (best) save({ ...record, road: { ...record.road, [view.drive]: seconds } });
    }
    setResult(view);
    if (mode !== 'story' && mode !== 'navik') finish();
  }

  function finish() {
    setEntry(null);
    setScreen('result');
  }

  function prologue(classic = false) {
    startSound();
    voice.start((classic ? OPENING : NAMO).find(scene => scene.clip)?.clip);
    setEntry(classic ? { mode: 'story', seed: seed.current + 1 } : { mode: 'navik', count: 0, intro: true });
    setScreen('intro');
  }
  function beginDrive() {
    if (entry?.mode === 'navik') start({ mode: 'navik', count: 0 });
    else if (resumable) start({ mode: 'story', ...story });
    else start({ mode: 'story', seed: ++seed.current });
  }
  function sprint() {
    seed.current += 17;
    start({ mode: 'sprint', seed: seed.current });
  }

  const playing = screen === 'play' || screen === 'intro' && ready;
  return <>
    <div inert={!playing} aria-hidden={!playing}>
      {Game && <Game entry={entry} voice={voice} audio={audio} sound={sound} onSoundChange={rememberSound}
        journey={journey} onVisit={visit} onReady={() => setReady(true)} onWeave={weave} onMenu={home}
        canRoam={freeRoam} onExplore={() => start({ mode: 'walk', id: TUNNEL_EXIT.id })}
        opening={screen === 'intro'} onIntroEnd={beginDrive} onEndingEnd={finish}
        onProgress={setProgress} onFailure={reason => { setFailure(reason); setScreen('error'); }} />}
    </div>
    {!playing && <main ref={focus} tabIndex={-1} className={'storybook ' + screen} data-ready={ready}>
      {(screen === 'home' || screen === 'intro') && <Sunrise />}
      {screen === 'chapters' && <Moorings />}
      {screen === 'home' || screen === 'intro' ? <div className="game-title">
        <header className="title-header"><span><Waves size={20} /> Varanasi, India</span><span>The Navik chronicles</span></header>
        <div className="title-body">
          <TriDevTitle />
          <p>{continuing ? <><span>Chapter {chapter?.chapter} &nbsp; / &nbsp; <strong>{chapter?.title}</strong></span>{' '}
            <span>{checkpoint.count}/81 diamonds &nbsp; &middot; &nbsp; {checkpoint.points.toLocaleString()} points</span></>
            : <>Only <strong>81 diamonds</strong> can bring Adi home.</>}</p>
          {screen === 'intro' ? <button className="dash-link" onClick={home}><ArrowLeft size={16} /> Main menu</button>
          : <><div className="game-choices">
            <button className="launch play-navik" disabled={continuing && !ready} onClick={() => continuing ? start({ mode: 'navik', ...checkpoint }) : prologue()}>
              <Play size={17} fill="currentColor" /> {continuing ? 'Continue story' : checkpoint.count ? 'Replay story' : 'Play story'}
            </button>
            <button className="dash-link" onClick={() => setScreen('chapters')}><Diamond size={17} /> Chapters</button>
            <button className="dash-link roam-link" disabled={!freeRoam || !ready} onClick={() => start({ mode: 'walk', id: walk.id })}>
              {freeRoam ? <Compass size={19} /> : <LockKeyhole size={16} />}
              <span>Free Roam<small>{freeRoam ? walk.name : 'After Chapter 1'}</small></span>
            </button>
          </div>
          <div className="walk-links">
            <button onClick={() => setScreen('sprint')}><Timer size={16} /> Seven-ghat sprint</button>
            <button onClick={() => setScreen('drive')}><Car size={16} /> Ring Road rush</button>
            <button disabled={!!resumable && !ready} onClick={() => resumable ? start({ mode: 'story', ...story }) : prologue(true)}>
              <Moon size={15} /> {resumable ? 'Continue Two Skies · ' + story.collected.length + '/81' : 'Two Skies · Original story'}</button>
            {resumable && <button onClick={() => prologue(true)}>Revisit Two Skies intro</button>}
          </div></>}
        </div>
        <footer className="title-footer"><span>{touch ? 'Touch controls · Drag to look' : '↑ ↓ Select · Enter Play · Esc Pause'}</span>
          <button onClick={() => setHint(!hint)} aria-expanded={hint}>{hint ? 'Close controls' : 'How to play'}</button>
          {hint && (touch ? <section>
            <p>Hold Gas and steer with the arrows. Hold Drift to brake or slide. Line up with the train at 180+ km/h to jump automatically, or tap Jump early. At the fork, hold Left + Gas.</p>
            <p>Drag the stick to walk or swim. Swipe to look around. Tap the compass to face a clue. At the shop, tap a bottle, then Buy. At Naya Ghat, tap Drive boat or swim to the ship.</p>
            <p>At Assi, hold Fire and dodge with the arrows. Use Pause for controls, sound and retries. In Free Roam, tap the map to choose a destination.</p>
          </section> : <section><p>WASD or arrows to move. Q/E look. Shift runs. Space jumps on foot or brakes in the car. Hold Space while steering to drift. C looks back.</p>
            <p>Line up with the train at 180+ km/h to jump automatically, or press Shift early. At the fork, hold A + W or ← + ↑ to jump to the tunnel.</p>
            <p>X interact or board a boat · T throw · F face a clue or retry a ride. At the shop, use the arrows to choose a bottle and Enter to buy. W sail · A/D steer · Q/E trim · S astern · ↓ dive. Esc pauses. During films, Space pauses and Enter skips.</p>
            <p>Fly with the arrows and W/S for speed. At Assi, hold B to shoot and dodge with A/D. In Free Roam, M opens the city map. E interacts or parks. Use 1–4 for the Kite, ship, carpet and auto.</p></section>)}
        </footer>
      </div> : screen === 'error' ? <section className="narrative" role="alert"><h1>Before dawn</h1><p>{failure}</p><button className="launch" onClick={() => location.reload()}>Try again <RotateCcw /></button></section>
      : <>
        <button className="home-link" onClick={home}><ArrowLeft size={16} /> Main menu</button>
        {screen === 'chapters' && <section className="narrative chapter-select">
          <div className="silk-kicker"><Diamond size={16} /> {checkpoint.count}/81 &nbsp; &middot; &nbsp; {checkpoint.points.toLocaleString()} pts</div>
          <h1>Chapters</h1>
          <p>Replay any unlocked route. Your furthest checkpoint stays saved.</p>
          <button className="launch" onClick={() => prologue()}><Play size={16} /> From Namo Ghat</button>
          {LEGS.map((leg, index) => {
            const count = LEGS[index - 1]?.until ?? 0;
            const locked = checkpoint.count < count || leg.id === 'ship' && checkpoint.relic !== 'helm'
              || leg.id === 'ghats' && chapter?.id === 'road';
            const resumeCargo = leg.id === 'ghats' && checkpoint.relic === 'cargo';
            return <button key={leg.id} disabled={locked || !ready} onClick={() => start({ mode: 'navik', ...resumeCargo ? checkpoint : { count } })}>
              <b>0{leg.chapter}</b> {leg.title} {locked ? <small>{leg.id === 'ship' ? 'Take the helm'
                : leg.id === 'ghats' ? 'Find the bottle' : `${count} diamonds`}</small> : <ArrowRight size={16} />}
            </button>;
          })}
        </section>}
        {screen === 'drive' && <section className="narrative">
          <div className="silk-kicker"><Timer size={18} /> Time trial / 634 metres</div>
          <h1>Ring Road rush</h1>
          <p>Race through six gold gates. Slip past the striped boards. Each one you break adds <strong>2 seconds</strong>.</p>
          <p>{touch ? 'Hold the up arrow to start. Tap left or right to steer. Brake before sharp turns on three wheels. Tap Recover to get upright.'
            : 'Hold W or ↑ to start. Tap A/D or ← → to steer. Space brakes. Brake before sharp turns on three wheels. R puts you upright.'}</p>
          <div className="game-choices">
            {(['car', 'rickshaw'] as const).map(kind => <button key={kind} className={kind === 'car' ? 'launch' : 'dash-link'}
              disabled={!ready} onClick={() => start({ mode: 'drive', vehicle: kind })}>
              {POWERS[kind].name} {record.road?.[kind] && timeLabel(record.road[kind])} <ArrowRight size={16} />
            </button>)}
          </div>
        </section>}
        {screen === 'sprint' && <section className="narrative">
          <div className="silk-kicker"><Timer size={18} /> Time trial {record.best && ' / Best ' + timeLabel(record.best)}</div>
          <h1>Seven ghats.<br />Two skies.</h1>
          <p>Find all {SPRINT_LENGTH} pieces as fast as you can. No summons or fast travel. Each new run changes the route and the skies.</p>
          <Rules />
          <p>{touch ? 'Hold the arrows to move and the footprints to run.' : 'WASD or arrows to move. Hold Shift to run.'} Drag to look.</p>
          <button className="launch" disabled={!ready} onClick={sprint}>Start sprint <ArrowRight /></button>
        </section>}
        {screen === 'result' && result?.drive && <section className="narrative">
          <div className="silk-kicker">{newBest ? 'Personal best' : 'Finish'} / {POWERS[result.drive].name}</div>
          <h1>{timeLabel(result.seconds)}</h1>
          <p>Six gates cleared. {result.broken ? result.broken + ' broken · +' + result.broken * 2 + ' seconds' : 'Clean run · no penalties'}.
            {' '}Best: {timeLabel(record.road?.[result.drive] ?? result.seconds)}.</p>
          <div className="game-choices">
            <button className="launch" onClick={() => start({ mode: 'drive', vehicle: result.drive! })}>Race again <RotateCcw size={16} /></button>
            <button className="dash-link" onClick={() => setScreen('drive')}>Change vehicle</button>
          </div>
        </section>}
        {screen === 'result' && result?.mode === 'navik' && <section className="narrative">
          <div className="silk-kicker"><Diamond size={17} /> 81 / 81 &nbsp; &middot; &nbsp; {result.points.toLocaleString()} points</div>
          <h1>Both home.</h1>
          <p>The river runs clear at Assi. Downstairs, B2 has a pencil and a blank notebook. Adi writes their first rule: <em>nobody gets left behind.</em></p>
          <div className="game-choices">
            <button className="launch" onClick={() => prologue()}>Play again <RotateCcw size={16} /></button>
            <button className="dash-link" onClick={() => setScreen('chapters')}>Chapters</button>
          </div>
        </section>}
        {screen === 'result' && result && !result.drive && result.mode !== 'navik' && <section className="narrative">
          <div className="silk-kicker">{result.mode === 'story' ? '06:12 / Adi’s room' : newBest ? 'Personal best' : 'Seven threads restored'}</div>
          {result.mode === 'story' ? <>
            <h1>Two ways home.</h1>
            <p>The last thread slips into place. Adi wakes with his cheek on the mock test. A blue thread is tied around his wrist. There’s a knock downstairs.</p>
            <p>“It’s me. B2. You promised we’d build our own game.” Adi turns the page and writes the first rule: <em>nobody gets left behind.</em></p>
          </> : <>
            <h1>{timeLabel(result.seconds)}</h1>
            <p>{getGhat(result.course[0].id).name} to {getGhat(result.course[result.total - 1].id).name}. Both skies restored. Best time: {timeLabel(record.best ?? result.seconds)}.</p>
          </>}
          <Brocade view={result} />
          <div className="game-choices"><button className="launch" onClick={result.mode === 'story' ? () => prologue(true) : sprint}>Play again <RotateCcw size={17} /></button>
            {result.mode === 'sprint' && <button className="dash-link" onClick={() => start({ mode: 'sprint', seed: result.seed })}>Retry this route</button>}
          </div>
        </section>}
      </>}
      {!ready && screen !== 'error' && <div className="stream-state" role="status"><i /> {progress}</div>}
    </main>}
    {walkError && (screen === 'home' || entry?.mode === 'walk') ?
      <div role="alert" className="persistence-warning">{walkError} {unsaved && 'Story progress is also limited to this tab.'}</div>
      : (entry?.mode === 'navik' ? navikBlocked : entry?.mode !== 'walk' && unsaved) && <div role="alert" className="thread-warning">Story progress is available in this tab only. Browser storage is unavailable or the save is unreadable.</div>}
  </>;
}
