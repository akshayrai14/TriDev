import { ArrowLeft, ArrowRight, Check, Diamond, Film, LockKeyhole, Moon, Radio, RotateCcw, Shirt, Sun, X } from 'lucide-react';
import type { GhatEngine, GhatSnapshot } from '../world/GhatEngine';
import { COSTUMES, MISSIONS } from '../world/missions';
import { needsGate, powerNamesAt, POWERS } from '../world/threadGame';
import type { ThreadView } from '../world/threadGame';
import { Portrait } from './Brocade';
import { VoiceButton } from './Dialogue';
import type { Voice } from './Dialogue';
import { useTouchLayout } from './controls';

interface Props {
  engine: GhatEngine;
  state: GhatSnapshot;
  view: ThreadView;
  wardrobe: boolean;
  voice: Voice;
  radio: { speaking: boolean; replay: () => void };
  onMenu: () => void;
  show: (panel: 'mission' | 'outfits' | 'weave' | 'chapter' | null) => void;
}

function Lessons({ state, view }: Pick<Props, 'state' | 'view'>) {
  const touch = useTouchLayout();
  const target = view.target!;
  const gate = needsGate(state.x, state.z, target);
  const dawn = target.sky === 'dawn';
  const sky = dawn ? 'dawn' : 'dusk';
  if (view.gate) {
    const { vehicle } = view.gate;
    const action = { boat: 'Throttle / reverse', car: 'Drive / reverse', bike: 'Pedal / brake', ship: 'Sail ahead / astern', carpet: 'Faster / slower' }[vehicle];
    return <dl className="lessons">
      <dt>{touch ? '↑ / ↓' : 'W / S'}</dt><dd>{action}. Steer with {touch ? '← and →' : 'A/D or the arrows'}.</dd>
      <dt>{touch ? 'Sky' : 'Q'}</dt><dd>{view.sky === target.sky ? 'Keep ' + sky : 'Switch to ' + sky} for {dawn ? 'gold' : 'blue'}.</dd>
      {vehicle === 'bike' && <><dt>{touch ? 'Bell' : 'R'}</dt><dd>Ring the bell at the signal.</dd></>}
      {vehicle === 'car' && <><dt>{touch ? 'Brake' : 'Space'}</dt><dd>Hold to brake.</dd></>}
      <dt>{touch ? 'Compass' : 'F'}</dt><dd>Retry this gate.</dd>
    </dl>;
  }
  if (state.car) return <dl className="lessons">
    <dt>{touch ? '↑ / ↓' : 'W / S'}</dt><dd>Drive or reverse. Steer with {touch ? '← and →' : 'A and D or the arrows'}.</dd>
    <dt>{touch ? 'Sky' : 'Q'}</dt><dd>Match the sky before passing a roadside diamond.</dd>
    <dt>{touch ? 'Park' : 'E'}</dt><dd>Park to resume your mission on foot.</dd>
  </dl>;
  return <dl className="lessons">
    <dt>{touch ? 'Compass' : 'F'}</dt><dd>{gate ? 'Take the shortcut.' : 'Face the diamond.'}</dd>
    <dt>{touch ? 'Sky' : 'Q'}</dt><dd>{view.sky === target.sky ? 'Keep ' : 'Switch to '}{sky} for {dawn ? 'gold' : 'blue'}.</dd>
    <dt>{touch ? '↑' : 'W / ↑'}</dt><dd>Hold to walk through it. Drag to look.</dd>
  </dl>;
}

export default function MissionBriefing({ engine, state, view, wardrobe, voice, radio, onMenu, show }: Props) {
  const mission = view.mission!;
  const count = view.collected.length;
  const number = view.course.slice(mission.start, mission.end).filter(t => view.collected.includes(t.id)).length;
  const rewardAt = Object.values(POWERS).find(item => item.count > count)?.count ?? count;
  const powers = powerNamesAt(rewardAt);
  const Sky = view.target?.sky === 'dawn' ? Sun : Moon;
  const riding = !view.gate && !!(state.car || state.ride || state.ship || state.mount);
  const action = view.gate ? { boat: 'Drive motorboat', car: 'Drive the Kite', bike: 'Ride bicycle', ship: 'Take the helm', carpet: 'Fly' }[view.gate.vehicle] : 'Play mission';
  return <>
    <header>
      <button disabled={riding} onClick={onMenu}><ArrowLeft size={15} /> Main menu</button>
      <button onClick={() => show('weave')}><Diamond size={14} /> Controls &amp; weave</button>
      <button aria-label="Close briefing" onClick={() => show(null)}><X size={20} /></button>
    </header>
    <section className="brief-body">
      <div className="brief-kicker">Mission {mission.number} / {MISSIONS.length}
        <span>{number} / {mission.end - mission.start} woven</span>
      </div>
      {wardrobe ? <>
        <h2>Adi’s outfits</h2>
        <div className="costumes" role="group" aria-label="Choose an outfit">
          {COSTUMES.map(fit => {
            const locked = fit.pieces > count;
            const worn = fit.id === view.outfit;
            return <button key={fit.id} aria-pressed={worn} aria-label={fit.name} disabled={locked || !engine.canDress}
              onClick={() => engine.equip(fit.id)}>
              <Shirt size={24} fill={fit.color} />
              <span><strong>{fit.name}</strong><small>{fit.detail}</small></span>
              {locked ? <small><LockKeyhole size={12} /> {fit.pieces} {fit.pieces === 1 ? 'piece' : 'pieces'}</small>
                : worn ? <Check size={18} /> : fit.id === mission.outfit && <small>B2’s pick</small>}
            </button>;
          })}
        </div>
        <p className="outfit-note">{engine.canDress ? 'Your outfit is saved. Powers change it temporarily.'
          : 'Stand on land and put away your powers to change.'}</p>
      </> : <>
        <h2>{mission.title}</h2>
        <p className="objective"><Sky size={19} /> {mission.objective}</p>
        <div className="brief-voice">
          <Portrait /><b><Radio size={14} /> B2 {radio.speaking && <i className="voice-meter" aria-hidden="true" />}</b>
          <button className="replay-film" onClick={() => show('chapter')} aria-label="Replay mission film"><Film size={16} /> Film</button>
          <button aria-label="Replay B2 briefing" title="Replay B2 briefing" onClick={() => { if (voice.muted) voice.toggle(); radio.replay(); }}><RotateCcw size={16} /></button>
          <VoiceButton voice={voice} />
          <p>{mission.line}</p>
        </div>
        {view.target && <Lessons state={state} view={view} />}
        {powers && <small className="mission-reward">
          {rewardAt === count ? 'Unlocked' : 'At ' + rewardAt + (rewardAt === 1 ? ' piece' : ' pieces')} &nbsp; / &nbsp;
          {powers} + {COSTUMES.find(fit => fit.pieces === rewardAt)?.name} outfit</small>}
      </>}
    </section>
    <footer>
      <button className="accept-mission" onClick={() => show(null)}>{action} <ArrowRight size={18} /></button>
      <button onClick={() => show(wardrobe ? 'mission' : 'outfits')}>
        {wardrobe ? <><Radio size={17} /> Briefing</> : <><Shirt size={17} /> Outfits</>}
      </button>
    </footer>
  </>;
}
