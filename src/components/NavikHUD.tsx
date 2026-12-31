import { useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent, RefObject } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronRight, CirclePause, Compass, Diamond, Eye, FastForward,
  Film, Footprints, Gauge, Heart, Home, Maximize, Navigation2, Pause, Play, RotateCcw, Shield, Sword, Volume2, VolumeX, Waves, Wind, Wine,
} from 'lucide-react';
import { availableCostume, NAVIK_COSTUMES } from '../world/missions';
import { isQuality } from '../world/GhatEngine';
import type { GhatEngine, GhatSnapshot, Quality } from '../world/GhatEngine';
import { missedNavikGate, type ThreadView } from '../world/threadGame';
import type { LEGS, Leg } from '../world/navik';
import { BOTTLES, type Bottle, type Errand } from '../world/relics';
import { ARENA_HALF, FIGHT_HEALTH, WATER_IMPACT, type ShadowView } from '../world/shadowFight';
import { VoiceButton } from './Dialogue';
import type { Voice } from './Dialogue';
import { useHeldButtons, useTouchLayout } from './controls';
import './navik.css';

const instructions: Record<Leg, [string, string]> = {
  bridge: ['Line up at 180+ km/h', 'W/S drive   A/D steer   Space drift / brake   Shift jump early   C look back   F retry'],
  lanes: ['Find the old lane', 'WASD walk   Q/E look   Shift run   Space jump   F face diamond'],
  road: ['Find the brass lantern', 'W/S drive   A/D steer   Space drift / brake   F retry'],
  ghats: ['To the river', 'WASD walk   Q/E look   Shift run   Space jump   F face clue'],
  ship: ['Follow the blue diamonds', 'W sail   A/D steer   Q/E trim   S astern   ↓ dive   F retry'],
  flight: ['Fly through the gold rings', '↑/↓ climb/dive   ←/→ turn   W/S speed   F retry'],
  shadow: ['Aim for the last diamond', 'A/D dodge   B hold to fire'],
};

const touchHelp: Record<Leg, string> = {
  bridge: 'Hold Gas and steer with the arrows. Line up at 180 km/h for an automatic jump, or tap Jump early. At the fork hold Left and Gas together.',
  lanes: 'Drag the stick to walk. Hold Run to sprint. Tap the compass to face the next diamond.',
  road: 'Hold Gas and steer with the arrows. Brake beside the shop, then tap Step out.',
  ghats: 'Drag the stick to walk. Swipe the view to look. Tap the compass to face the next clue.',
  ship: 'Hold Sail and steer with the arrows. Trim for more wind. Hold Dive before reaching each whirlpool.',
  flight: 'Use the up and down arrows to climb or dive. Turn with left and right. Fast and Slow change speed.',
  shadow: 'Hold Fire to keep shooting. Use the arrows to dodge the tentacles.',
};

function Bow({ size = 24 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 3Q19 5 21 21L6 18Z" /><path d="M3 21 21 3m-5 0h5v5M4 17v3h3" />
  </svg>;
}

function fightCue(fight: ShadowView, touch: boolean) {
  if (fight.phase === 'won') return 'The river is free';
  if (!fight.health) return 'Caught by the tide';
  if (fight.phase === 'throw') return fight.progress < WATER_IMPACT ? 'Assi is enraged!' : 'Hold on, Adi!';
  if (fight.phase === 'hurt') return 'Hit! Keep moving';
  if (fight.phase === 'recover' || Math.abs(fight.position - fight.target) > fight.radius) {
    return touch ? 'Clear · Hold Fire' : 'Clear · Hold B';
  }
  return `${fight.attack === 'sweep' ? 'Sweep' : 'Lash'} · Dodge ${fight.side > 0 ? 'right' : 'left'}`;
}

const clues: Record<Errand, [string, string]> = {
  sword: ['Follow the red thread', 'Take the sword'],
  park: ['Stop by the lantern', 'Step out'],
  shop: ['Visit the pawn shop', 'Choose a bottle'],
  return: ['Back to the Kite', 'Get in'],
  throw: ['Follow the steps to the river', 'Throw the bottle'],
  swim: ['Boat or swim to the Black Pearl', 'Drive boat'],
  board: ['Reach the rope ladder', 'Climb aboard'],
};

interface Props {
  engine: GhatEngine;
  state: GhatSnapshot;
  leg: typeof LEGS[number];
  view: ThreadView;
  paused: boolean;
  show: (to: 'pause' | 'chapter' | null) => void;
  panelRef: RefObject<HTMLElement | null>;
  menu: () => void;
  sound: boolean;
  audioBusy: boolean;
  voice: Voice;
  toggleSound: () => void;
  quality: Quality;
  setQuality: (quality: Quality) => void;
  fullscreen: () => void;
}

function Touch({ engine, leg, state }: Pick<Props, 'engine' | 'leg' | 'state'>) {
  const boarding = state.ship && state.ship.stage !== 'helm';
  const walking = !boarding && !state.ride && (leg.id === 'lanes' || leg.id === 'ghats' || leg.id === 'road' && !state.car);
  const flight = leg.id === 'flight';
  const battle = leg.id === 'shadow';
  const ship = leg.id === 'ship';
  const fork = state.car?.jump === 'switch';
  const stick = useRef<number | null>(null);
  const hold = useHeldButtons(engine, leg.id);
  const pad = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    function reset() {
      if (stick.current === null) return;
      stick.current = null;
      pad.current?.style.removeProperty('--stick-x');
      pad.current?.style.removeProperty('--stick-y');
      for (const key of ['KeyA', 'KeyD', 'KeyS', 'KeyW']) engine.setInput(key, false);
    }
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('blur', reset);
      reset();
    };
  }, [engine]);
  function move(event: PointerEvent<HTMLDivElement>, end = false) {
    if (stick.current !== event.pointerId) return;
    const pad = event.currentTarget;
    const bounds = pad.getBoundingClientRect();
    const x = end ? 0 : event.clientX - bounds.left - bounds.width / 2;
    const y = end ? 0 : event.clientY - bounds.top - bounds.height / 2;
    const dist = Math.hypot(x, y);
    const scale = Math.min(1, bounds.width * 0.31 / Math.max(1, dist));
    pad.style.setProperty('--stick-x', x * scale + 'px');
    pad.style.setProperty('--stick-y', y * scale + 'px');
    const dead = Math.max(7, dist * 0.38);
    engine.setInput('KeyA', x < -dead);
    engine.setInput('KeyD', x > dead);
    engine.setInput('KeyS', y > dead);
    engine.setInput('KeyW', y < -dead);
    if (end) stick.current = null;
  }
  return <div className="thumbs" role="group" aria-label="Touch controls">
    {ship && <div className="sail-trim">
      <button aria-label="Trim left" {...hold('KeyQ')}><Wind size={15} /><small>← Trim</small></button>
      <button aria-label="Trim right" {...hold('KeyE')}><Wind size={15} /><small>Trim →</small></button>
    </div>}
    {walking ? <div ref={pad} className="stick" role="group" aria-label={state.swim ? 'Drag to swim' : 'Drag to walk'}
      onPointerDown={e => {
        if (stick.current !== null) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        stick.current = e.pointerId;
        move(e);
      }} onPointerMove={e => move(e)} onPointerUp={e => move(e, true)}
      onLostPointerCapture={e => move(e, true)} onPointerCancel={e => move(e, true)}>
      <ArrowUp size={14} /><i><Footprints size={19} /></i>
    </div> : !boarding && <div className="steering">
      {state.car?.jump === 'approach' && <>
        <button className="special" {...hold('ShiftLeft')}><ArrowUp /><small>Jump</small></button>
        <button className="special" aria-label="Look back" {...hold('KeyC')}><Eye /><small>Rear</small></button>
      </>}
      {ship && <button className="special" {...hold('ArrowDown')}><ArrowDown /><small>Dive</small></button>}
      <button aria-label={battle ? 'Dodge left' : 'Steer left'} {...hold('ArrowLeft')}><ArrowLeft />{fork && <small>Left</small>}</button>
      {!fork && <button aria-label={battle ? 'Dodge right' : 'Steer right'} {...hold('ArrowRight')}><ArrowRight /></button>}
    </div>}
    <div className="pedals">
      {battle ? <button className="power" aria-label="Fire arrows" {...hold('KeyB')}><Bow /><small>Fire</small></button>
        : boarding ? <button className="power" {...hold('KeyW')}><ArrowUp /><small>{state.ship?.stage === 'walk' ? 'Walk' : 'Climb'}</small></button>
        : walking ? <>
          <button {...hold('Space')}><ArrowUp /><small>{state.swim ? 'Dive' : 'Jump'}</small></button>
          <button className="power" {...hold('ShiftLeft')}><FastForward /><small>{state.swim ? 'Fast' : 'Run'}</small></button>
        </> : <>
          {state.ride ? <button {...hold('Space')} aria-label="Jump into water"><Waves /><small>Jump</small></button>
            : !flight && !ship && !fork && <button {...hold('Space')} aria-label={leg.id === 'bridge' ? 'Drift or brake' : 'Brake'}>
            <CirclePause /><small>{leg.id === 'bridge' ? 'Drift' : 'Brake'}</small>
          </button>}
          {(ship || flight) && <button aria-label={ship ? 'Astern' : 'Slow down'} {...hold('KeyS')}>
            {flight ? <CirclePause /> : <ArrowDown />}<small>{ship ? 'Astern' : 'Slow'}</small>
          </button>}
          <button className="power" aria-label={ship ? 'Sail forward' : flight ? 'Faster' : 'Accelerate'} {...hold('KeyW')}>
            {flight ? <FastForward /> : <ArrowUp />}<small>{ship ? 'Sail' : flight ? 'Fast' : 'Gas'}</small>
          </button>
          {flight ? <>
            <button {...hold('ArrowDown')}><ArrowDown /><small>Dive</small></button>
            <button className="power" {...hold('ArrowUp')}><ArrowUp /><small>Climb</small></button>
          </> : !ship && !fork && <button aria-label="Reverse" {...hold('KeyS')}><ArrowDown /><small>Rev</small></button>}
        </>}
    </div>
  </div>;
}

export function BottleChoice({ engine, panelRef, close }: Pick<Props, 'engine' | 'panelRef'> & { close: () => void }) {
  const [choice, choose] = useState<Bottle>(BOTTLES[0]);
  const touch = useTouchLayout();
  const buy = () => { engine.buyBottle(choice); close(); };
  return <aside className="bottle-choice" role="dialog" aria-modal="true" aria-labelledby="counter-title"
    ref={panelRef} tabIndex={-1} onKeyDown={event => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const step = ['ArrowLeft', 'ArrowUp', 'KeyA'].includes(event.code) ? -1
        : ['ArrowRight', 'ArrowDown', 'KeyD'].includes(event.code) ? 1 : 0;
      if (step) {
        event.preventDefault();
        choose(BOTTLES[(BOTTLES.indexOf(choice) + step + BOTTLES.length) % BOTTLES.length]);
        panelRef.current?.focus();
      } else if (event.code === 'KeyX' || event.key === 'Enter' && event.target === panelRef.current) {
        event.preventDefault();
        if (!event.repeat) buy();
      }
    }}>
    <header><small>The Brass Lantern</small><h2 id="counter-title">Choose a ship</h2></header>
    <div className="bottle-row" role="group" aria-label="Bottled ships">
      {BOTTLES.map(name => <button key={name} aria-label={name} aria-pressed={name === choice} onClick={() => choose(name)}>
        <span>{name}</span>
      </button>)}
    </div>
    <footer>
      <button onClick={close}>Back</button>
      <button className="purchase" onClick={buy}>Buy {choice} <span>1 coin</span></button>
      {!touch && <small>← → choose &nbsp; · &nbsp; Enter to buy</small>}
    </footer>
  </aside>;
}

export default function NavikHUD({ engine, state, leg, view, paused, show, panelRef, menu, sound,
  audioBusy, voice, toggleSound, quality, setQuality, fullscreen }: Props) {
  const { target, collected, points } = view;
  const touch = useTouchLayout();
  const { shadow: fight, undertow: tide, errand } = state;
  const jump = state.car?.jump;
  const stopped = jump === 'splash' || jump === 'wreck' || jump === 'caught';
  const movie = jump === 'soar' || jump === 'aboard' || jump === 'transfer' || jump === 'land';
  const fork = jump === 'switch';
  const count = collected.length;
  const boarding = state.ship && state.ship.stage !== 'helm';
  const action = errand?.action;
  const use = action === 'throw' ? 'T' : 'X';
  const boat = state.ride;
  const changingBoat = boat && boat.phase !== 'sailing' || state.waterAction === 'climb' || state.waterAction === 'boat-leap';
  const prompt = errand?.darshan ? 'Darshan' : errand?.ready
    ? action === 'board' && state.swim?.boat && !state.swim.ladder ? 'Drive boat' : clues[errand.action][1] : null;
  const objective = fork ? 'Jump to the left ramp' : jump === 'tunnel' ? 'Drive through the tunnel'
    : boarding ? state.ship?.stage === 'walk' ? 'Walk to the helm' : 'Climb aboard'
    : boat ? 'Steer to the rope ladder'
    : action ? clues[action][0] : tide?.phase === 'sinking' || tide?.hull === 0 ? 'Hull breached' : instructions[leg.id][0];
  const help = fork ? 'Hold Left and Accelerate together (A + W or the left and up arrows).'
    : jump === 'tunnel' ? 'W/S drive   A/D steer   Space brake   F retry'
    : boarding ? 'W move forward' : boat ? 'W/S drive   A/D steer   X grab ladder   Space jump off when slow   F centre view'
    : state.swim ? 'WASD swim   Shift fast   X board   Space dive   F face ship'
    : action === 'swim' ? 'WASD walk or swim   X drive a nearby boat   F face ship'
    : action && !state.car ? instructions.ghats[1] : instructions[leg.id][1];
  const phoneHelp = boarding ? 'Hold Climb to go up the ladder, then keep holding to walk to the helm.'
    : boat ? 'Hold Gas and steer with the arrows. Tap Climb aboard by the rope ladder, or slow down and jump off.'
    : action === 'swim' ? 'Tap Drive boat near the steps or beside a moored boat, or swim out to the ship.'
    : state.swim ? 'Drag the stick to swim. Hold Fast for a front crawl. Tap the compass to face the ship.'
    : touchHelp[action && !state.car ? 'ghats' : leg.id];
  const speed = state.car?.speed ?? boat?.speed ?? state.ship?.speed ?? state.flightSpeed;
  const altitude = leg.id === 'flight' && target ? Math.round(target.y - state.y) : 0;
  const goal = errand ?? target;
  const dx = goal ? goal.x - state.x : 0;
  const dz = goal ? goal.z - state.z : 0;
  const bearing = Math.atan2(dx, dz) - state.heading;
  const wreck = tide?.phase === 'caught' || tide?.phase === 'sinking';
  const restarting = tide?.phase === 'lost' || !wreck && missedNavikGate(view.gate, state.z);
  const lost = fight?.phase === 'lost';
  function retry() { engine.retryLeg(); show(null); }
  if (paused) return <aside className="navik-pause" ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true"
    aria-label={lost ? 'Caught by the tide' : 'Game paused'}>
    <section>
      <div className="navik-label"><Diamond size={14} /> Chapter 0{leg.chapter} &nbsp; / &nbsp; {count} of 81</div>
      <h2>{lost ? 'Caught by the tide' : leg.title}</h2>
      <p>{lost ? 'Your 80 diamonds are safe.' + (touch ? '' : ' F to retry.') : touch ? phoneHelp : help.split('   ').join(' · ')}</p>
      {fight && <p>Dodge out of the red lane. One tentacle hit costs as much as three arrows. On the sixth arrow Assi throws you into the river. You lose 60% of your remaining health.</p>}
      {!lost && <button className="resume" onClick={() => show(null)}><Play size={18} fill="currentColor" /> Resume {!touch && <small aria-hidden="true">Esc</small>}</button>}
      <button className={lost ? 'resume' : ''} disabled={state.pearl === 'sunk'} data-retry onClick={retry}><RotateCcw size={18} /> {fight ? 'Retry fight' : 'Retry checkpoint'}</button>
      <button disabled={state.pearl === 'sunk'} onClick={() => {
        if (fight || jump || leg.id === 'ship' || boat || boarding || changingBoat || state.cinematic || state.swim || errand?.praying) engine.retryLeg();
        show('chapter');
      }}><Film size={18} /> Replay briefing</button>
      {!fight && engine.canDress && <div className="wardrobe" role="group" aria-label="Outfit">
        {NAVIK_COSTUMES.filter(fit => availableCostume(fit.id, count, view.relic)).map(fit =>
          <button key={fit.id} aria-pressed={fit.id === view.outfit} onClick={() => engine.equip(fit.id)}>
            <i style={{ backgroundColor: fit.color }} />{fit.name}</button>)}
      </div>}
      <div className="mix">
        <button onClick={toggleSound} disabled={audioBusy} aria-label={sound ? 'Mute game sound' : 'Enable game sound'} title="Music and effects">
          {sound ? <Volume2 size={18} /> : <VolumeX size={18} />} Sound</button>
        <VoiceButton voice={voice} />
        <button onClick={fullscreen} aria-label="Fullscreen"><Maximize size={17} /></button>
        <select aria-label="Graphics quality" value={quality} onChange={e => { if (isQuality(e.target.value)) setQuality(e.target.value); }}>
          <option value="auto">Adaptive</option><option value="high">High</option>
          <option value="balanced">Balanced</option><option value="performance">Fast</option>
        </select>
      </div>
      <button onClick={menu}><Home size={17} /> Main menu <ChevronRight size={17} /></button>
    </section>
  </aside>;
  return <section className="navik-hud" aria-label="Play"
    data-leg={leg.id} data-jump={jump} data-current={tide?.phase} data-action={action} data-fight={fight?.phase}
    data-film={movie || changingBoat || state.cinematic || errand?.praying || undefined}>
    <div className="navik-mission">
      <div className="navik-label">0{leg.chapter} <i /> {leg.title}</div>
      <strong>{objective}</strong>
      <div className="navik-score">
        <Diamond size={16} fill="currentColor" /> <b>{count}</b> / 81
        <span key={points}>{points.toLocaleString()} pts</span>
        {fight ? <Bow size={16} /> : view.relic !== 'none' && <Sword className="relic" size={16} aria-label="Sword" />}
        {view.bottle && <Wine className="relic" size={16} aria-label={view.bottle + ' in a bottle'} />}
      </div>
      {state.bundle && <div className="navik-bundle" role="status">+10 diamonds</div>}
      {tide && <div className="navik-wind">
        <span><Wind size={14} /> {Math.round(tide.wind)}°</span>
        <span>Trim {Math.round(tide.trim)}°</span>
        <span><Shield size={13} /> {tide.hull}/3</span>
        <meter min="0" max="1" value={tide.power} aria-label="Sail pressure" />
      </div>}
    </div>
    <button className="pause-game" aria-label="Pause game" title={touch ? undefined : 'Pause (Esc)'} onClick={() => show('pause')}>
      <Pause size={17} fill="currentColor" />{!touch && <small>Esc</small>}
    </button>
    {fight ? <div className="fight-status" data-rage={fight.enraged || undefined}>
      <div><Waves size={15} /> Assi Nala
        <span role="meter" aria-label="Assi Nala health" aria-valuemin={0} aria-valuemax={FIGHT_HEALTH} aria-valuenow={fight.enemyHealth}>
          <i style={{ transform: `scaleX(${fight.enemyHealth / FIGHT_HEALTH})` }} />
        </span>
      </div>
      <div><Heart size={15} fill="currentColor" /> Adi
        <span role="meter" aria-label="Adi health" aria-valuemin={0} aria-valuemax={FIGHT_HEALTH} aria-valuenow={fight.health}>
          <i style={{ transform: `scaleX(${fight.health / FIGHT_HEALTH})` }} />
        </span>
      </div>
      <strong role="status">{fightCue(fight, !!touch)}</strong>
      <span className="fight-window" aria-hidden="true">
        {(fight.phase === 'warning' || fight.phase === 'swing') && <i style={{
          left: `${50 - (fight.target + fight.radius) * 50 / ARENA_HALF}%`, width: `${fight.radius * 100 / ARENA_HALF}%`,
        }} />}
        <b style={{ left: `${50 - fight.position * 50 / ARENA_HALF}%` }} />
      </span>
    </div> : <>
      {stopped ? <div className="crossing-end" role="status">
        <strong>{jump === 'caught' ? 'Caught by Nandi' : 'Crossing lost'}</strong>
        <span><RotateCcw size={14} /> Restarting chase</span>
      </div> : restarting ? <div className="crossing-end" role="status">
        <strong>{tide?.phase === 'lost' ? 'Ship lost' : leg.id === 'flight' ? 'Missed ring' : 'Missed gate'}</strong>
        <span><RotateCcw size={14} /> Retrying checkpoint</span>
      </div> : state.car && !jump && dz < -5 ?
        <button className="route-cue missed" onClick={retry}><RotateCcw size={16} />{!touch && <kbd>F</kbd>} Retry gate</button>
        : jump || boarding || wreck ? null : <button className="route-cue" onClick={() => engine.followThread()}
          aria-label={boat ? 'Centre view' : view.gate || state.car ? 'Retry gate' : action ? 'Face clue' : 'Face diamond'}
          title={touch ? undefined : boat ? 'Centre view (F)' : view.gate || state.car ? 'Retry gate (F)' : action ? 'Face clue (F)' : 'Face diamond (F)'}>
          <Navigation2 size={17} fill="currentColor" style={{ transform: 'rotate(' + -bearing + 'rad)' }} />
          {Math.round(Math.hypot(dx, dz))} m
          {tide && tide.depth > 1 && !['caught', 'lost'].includes(tide.phase) && <b>↓ {Math.round(tide.depth)} m</b>}
          {Math.abs(altitude) > 1 && <b>{altitude > 0 ? '↑' : '↓'} {Math.abs(altitude)} m</b>}
        </button>}
      {fork ? <div className="fork-cue" role="status">
        <ArrowLeft size={20} />{touch ? 'Hold Left + Gas' : <><kbd>A</kbd> Left + <kbd>W</kbd> Accelerate</>}
      </div> : view.gate || state.car || boat ? <div className="navik-speed"><Gauge size={17} /><b>{Math.round(Math.abs(speed) * 3.6)}</b><small>km/h</small></div>
        : <div className="navik-location"><Compass size={15} /> {state.lane ?? state.surface}</div>}
    </>}
    {prompt && !errand?.praying && !state.cinematic && <button className="navik-action" onClick={() => {
      engine.setInput('Key' + use, true);
      engine.setInput('Key' + use, false);
    }}>{!touch && <kbd>{use}</kbd>} {prompt}</button>}
    {!touch && jump === 'approach' && <div className="steer-hints">
      <span aria-hidden={state.car?.steeredLeft}><ArrowLeft /><kbd>A</kbd> Left</span>
      <span aria-hidden={state.car?.steeredRight}>Right <kbd>D</kbd><ArrowRight /></span>
    </div>}
    {!touch && !fork && <div className="navik-keys">{help.split('   ').map(hint => {
      if (jump === 'approach' && hint.startsWith('A/D ')) return null;
      const split = hint.indexOf(' ');
      return <span key={hint}><kbd>{hint.slice(0, split)}</kbd>{hint.slice(split)}</span>;
    })}</div>}
    {touch && !movie && !changingBoat && !errand?.praying && !state.cinematic &&
      <Touch key={`${touch}-${leg.id}-${!!state.car}-${!!boat}-${!!boarding}`} engine={engine} leg={leg} state={state} />}
  </section>;
}
