import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Bell, Car, CarTaxiFront, ChevronRight, Diamond, LockKeyhole, Moon, Sailboat, Sun, Timer, WandSparkles } from 'lucide-react';
import { getGhat } from '../data/ghats';
import type { GhatEngine, GhatSnapshot } from '../world/GhatEngine';
import { needsGate, powerNamesAt, POWERS, timeLabel } from '../world/threadGame';
import type { Power, ThreadView } from '../world/threadGame';
import { Portrait } from './Brocade';
import { useTouchLayout } from './controls';

function tip(state: GhatSnapshot, view: ThreadView, gate: boolean, mismatch: boolean, near: boolean, offCourse: boolean, touch: boolean): string {
  const face = touch ? 'Tap the compass' : 'Press F';
  const switchSky = touch ? 'Tap the sky' : 'Press Q';
  const forward = touch ? 'Hold ↑' : 'Hold W or ↑';
  const steer = touch ? 'Steer with ← →.' : 'Steer with A/D or ← →.';
  const brake = touch ? 'Hold Brake to stop.' : 'Space brakes.';
  if (state.car?.tipped) return (touch ? 'Tap Recover' : 'Press R') + ' to get back on three wheels.';
  if (state.car?.kind === 'rickshaw' && Math.abs(state.car.roll) > 0.1) return 'Wheel lifting! Ease off the steering and brake.';
  if (view.drive) return view.seconds === 0 ? `${forward} to start. ${steer} ${brake}`
    : (view.collected.length % 2 ? 'Keep left.' : 'Keep right.') + (view.drive === 'rickshaw' ? ' Tap to steer. Brake before a sharp turn.' : ' Dodge the boards or lose two seconds.');
  if (view.gate) {
    const { vehicle, sky, step } = view.gate;
    if (mismatch) return switchSky + ' to switch to ' + (sky === 'dawn' ? 'dawn for gold.' : 'dusk for blue.');
    if (view.inGate && vehicle === 'bike') return `Now, Adi! ${touch ? 'Tap Bell' : 'Press R'} to answer Mum.`;
    if (offCourse) return `Steer toward the arrow. ${face} to retry this gate.`;
    if (vehicle === 'bike') return `${forward} to pedal. Ring the bell at the gold signal.`;
    if (vehicle === 'ship') return `${forward} to sail to ${getGhat(view.gate.id).name}. ${steer} Watch the sky.`;
    if (vehicle === 'car') return `${forward} to drive. ${steer} ${brake} Stay in the blue gates.`;
    return step === 1 ? `${forward} to move. ${steer} Follow the gold gates.` : `Follow the gold thread. ${face} to retry.`;
  }
  if (state.car && view.target) {
    if (view.target.site !== 'Ring Road') return 'We have every roadside piece. Park and use my shortcut to reach the steps.';
    if (view.mission && !view.course.slice(view.mission.start, view.mission.end).includes(view.target)) {
      return `Drive for bonus progress, or ${touch ? 'tap Park' : 'park with E'} and use my shortcut.`;
    }
    if ((view.target.z - state.z) * state.car.direction < 0) return `The next piece is behind us. ${touch ? 'Tap Turn' : 'Press R'} to turn around.`;
    if (mismatch) return 'Switch skies before the next roadside diamond. Drive past it to weave the piece.';
    if (state.car.kind === 'rickshaw') return 'Brake before turning hard to keep all three wheels down.';
    return `${forward} to drive past the diamond. ${brake}`;
  }
  if (gate) return `${face} to take my shortcut to ${getGhat(view.target!.id).name}.`;
  if (mismatch && near) return `Right spot, other sky! ${switchSky} to collect it.`;
  if (view.mode === 'sprint') return mismatch ? `${switchSky} before reaching the diamond.` : `Hold ${touch ? 'the footprints' : 'Shift'} to run through the matching diamond.`;
  if (mismatch) return switchSky + (view.sky === 'dawn' ? ' for dusk and the blue moon.' : ' for dawn and the gold sun.');
  if (offCourse) return `${face} to face the diamond again.`;
  if (view.target?.site === 'Ring Road') return `Summon ${touch ? 'the Kite or Auto' : 'the Kite (1) or auto-rickshaw (4)'} and drive past the piece in the matching sky.`;
  if (view.target?.site === 'river steps') return 'Go down the stone steps toward the boats. Stay out of the water.';
  if (view.target?.site === 'upper steps') return 'Go up the steps toward the painted houses. Look for the diamond.';
  return `Follow the river. ${face} to face the next piece.`;
}

const icons = { car: Car, ship: Sailboat, carpet: WandSparkles, rickshaw: CarTaxiFront };
const shortNames = { car: 'Kite', ship: 'Ship', carpet: 'Carpet', rickshaw: 'Auto' };

export function TravelControls({ engine, car, count }: { engine: GhatEngine; car: GhatSnapshot['car']; count?: number }) {
  if (car) return <div className="car-hud">
    <strong>{Math.round(Math.abs(car.speed) * 3.6)} km/h <small>{car.direction < 0 ? 'North' : 'South'}</small></strong>
    <button className={car.tipped ? 'recover' : ''} onClick={() => engine.turnCar()}>{car.tipped ? 'Recover' : 'Turn'} <kbd>R</kbd></button>
    <button onClick={() => engine.interact()}>Park <kbd>E</kbd></button>
  </div>;
  return <div className="power-belt" aria-label="Summon powers">
    {(Object.keys(POWERS) as Power[]).map(power => {
      const item = POWERS[power];
      const locked = count !== undefined && count < item.count;
      const Icon = icons[power];
      return <button key={power} aria-label={item.name} data-short={shortNames[power]} title={item.name + (locked ? ' at ' + item.count + ' pieces' : '')}
        disabled={locked} onClick={() => engine.power(power)}>
        <Icon size={18} /><span>{item.name}</span>
        {locked ? <small><LockKeyhole size={10} />{item.count}</small> : <kbd>{item.key}</kbd>}
      </button>;
    })}
  </div>;
}

interface Props {
  engine: GhatEngine;
  state: GhatSnapshot;
  view: ThreadView;
  open: () => void;
  busy: boolean;
  speaking: boolean;
}

export default function ThreadHUD({ engine, state, view, open, busy, speaking }: Props) {
  const touch = useTouchLayout();
  const target = view.target;
  const mission = view.mission;
  const count = view.collected.length;
  const previous = useRef({ count, mission });
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const last = previous.current;
    previous.current = { count, mission };
    if (view.drive) return;
    if (count <= last.count) return;
    setNotice(last.mission && last.mission !== mission ? 'Mission ' + last.mission.number + ' complete' : 'Piece ' + count + ' woven');
    const timer = window.setTimeout(() => setNotice(''), 4300);
    return () => window.clearTimeout(timer);
  }, [count, mission, view.drive]);
  if (!target) return null;
  const dx = target.x - state.x;
  const dz = target.z - state.z;
  const distance = Math.round(state.car && target.site === 'Ring Road' ? Math.abs(dz) : Math.hypot(dx, dz));
  const angle = Math.atan2(dx, -dz) + state.heading - Math.PI;
  const mismatch = target.sky !== view.sky;
  const sprint = view.mode === 'sprint';
  const route = view.gate;
  const gate = !route && !sprint && !state.car && needsGate(state.x, state.z, target);
  const reward = notice && !sprint && powerNamesAt(count);
  const offCourse = Math.cos(angle) < 0.9;
  const message = tip(state, view, gate, mismatch, distance <= 2, offCourse, !!touch);
  const lesson = mission && !busy && (route || !state.car) ? gate ? 'focus' : mismatch ? 'sky' : offCourse ? 'focus' : route && !view.inGate ? 'walk' : '' : '';
  const SkyIcon = view.sky === 'dawn' ? Sun : Moon;
  const TargetIcon = target.sky === 'dawn' ? Sun : Moon;
  if (view.drive && state.car && route) return <div className="thread-hud hud rush">
    <button className="thread-count" onClick={open} aria-label="Pause Ring Road rush">
      <Timer size={20} /><span><small>{POWERS[view.drive].name}</small><b>{timeLabel(view.seconds)}</b></span>
      <span className="thread-fill" style={{ transform: 'scaleX(' + count / view.total + ')' }} />
    </button>
    <div className="thread-nav"><button className="thread-compass dawn" disabled>
      <span><small>Gate {route.step} / {route.total} · {distance} m{view.broken ? ' · +' + view.broken * 2 + ' s' : ''}</small>
        <strong>{state.car.tipped ? 'Recover' : count % 2 ? '← Keep left' : 'Keep right →'}</strong></span>
    </button></div>
    <div className="b2-radio" role="status"><Portrait /><div><b>B2 / Ring Road</b><p>{message}</p></div></div>
    <div className="car-hud route-hud">
      <strong>{Math.round(Math.abs(state.car.speed) * 3.6)} km/h</strong>
      {state.car.tipped ? <button className="recover" onClick={() => engine.turnCar()}>Recover <kbd>R</kbd></button>
        : <button onClick={() => engine.followThread()}>Restart <kbd>F</kbd></button>}
    </div>
  </div>;
  return <div className={'thread-hud hud ' + view.sky + (busy ? ' busy' : '')} data-lesson={lesson}>
    <button className="thread-count" onClick={open} aria-label={sprint ? 'Open the weave' : 'Mission guide and outfits'}>
      <Diamond size={22} /><span><small>{sprint ? 'SPRINT · ' + timeLabel(view.seconds) : 'MISSION ' + mission?.number + ' · GUIDE'}</small>
        <b>{count} <i>/ {view.total}</i></b></span><ChevronRight size={16} />
      <span className="thread-fill" style={{ transform: 'scaleX(' + count / view.total + ')' }} />
    </button>
    <div className="thread-nav">
      <button className={'thread-compass ' + target.sky} onClick={() => engine.followThread()} disabled={busy || !!state.car && !route}
        aria-label={route ? 'Retry current gate' : gate ? 'B2 shortcut' : 'Face next piece'}>
        <ArrowUp size={22} style={{ transform: 'rotate(' + angle + 'rad)' }} />
        <span><small>{gate ? 'B2 SHORTCUT' : getGhat(target.id).name} · {view.inGate ? 0 : distance} m</small>
          <strong><TargetIcon size={14} /> {route ? route.vehicle === 'bike' ? 'Bell signal' : 'Gate ' + route.step + ' / ' + route.total : target.site}</strong></span><kbd>F</kbd>
      </button>
      <button className={'shift-sky' + (mismatch ? ' mismatched' : '')} onClick={() => engine.switchSky()}
        aria-label={view.sky === 'dawn' ? 'Switch to dusk' : 'Switch to dawn'}>
        <SkyIcon size={18} /><span>{view.sky === 'dawn' ? 'Dawn' : 'Dusk'}<small>Switch</small></span><kbd>Q</kbd>
      </button>
    </div>
    {!busy && <div className="b2-radio" role="status">
      <Portrait /><div>
        {notice && <small className="woven-notice">{notice}
          {reward && ' · ' + reward + ' + outfit unlocked'}</small>}
        <b>B2 {speaking && <i className="voice-meter" aria-hidden="true" />} {mission && ' / ' + mission.title}</b>
        <p>{message}</p>
        {mission && <button className="radio-guide" onClick={open}>Briefing &amp; outfits <kbd>G</kbd></button>}
      </div>
    </div>}
    {!route && (state.car || !sprint && !busy) && <TravelControls engine={engine} car={state.car} count={count} />}
    {route && <div className="car-hud route-hud">
      {route.vehicle === 'bike'
        ? <button className={view.inGate && !mismatch ? 'bell-ready' : ''} aria-label="Ring bicycle bell" onClick={() => engine.ringBell()}><Bell size={18} /> Bell <kbd>R</kbd></button>
        : <strong>{Math.round(Math.abs(state.car?.speed ?? state.ride?.speed ?? state.ship?.speed ?? 0) * 3.6)} km/h</strong>}
      <button onClick={() => engine.followThread()}>Retry gate <kbd>F</kbd></button>
    </div>}
  </div>;
}
