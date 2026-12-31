import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { preload } from 'react-dom';
import {
  Anchor, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, Bike, BookOpen, Camera,
  Check, ChevronRight, CirclePause, Coffee, Compass, Cookie, DoorOpen, ExternalLink, FastForward, Flower2, Footprints,
  Info, Keyboard, Lamp, Landmark, Map, MapPin, Maximize, Mouse, Navigation, PawPrint, RotateCcw,
  Sailboat, Search, Settings2, Ship, Sparkles, Sun, Sunrise, Sunset, TrainFront, TreeDeciduous, Volume2, VolumeX,
  WandSparkles, Waves, X,
} from 'lucide-react';
import { getGhat, ghats, landmarkIds, realMapUrl, references } from './data/ghats';
import type { GhatId } from './data/ghats';
import type { Journey } from './state/journey';
import { GhatEngine, initialGhatSnapshot, isQuality } from './world/GhatEngine';
import { citySites, ghatPin, type Destination } from './world/cityRoute';
import { MATERIAL_FILES } from './world/geometry';
import type { GhatSnapshot, Quality, ShipSnapshot, SnackSnapshot, SwimSnapshot } from './world/GhatEngine';
import type { PearlPhase } from './world/BlackPearl';
import type { StoryKey, StoryKind } from './world/story';
import type { Atmosphere, PlaceDetail } from './world/GhatWorld';
import { STALL_OFFERS, stallMenu, stallVendor } from './world/stallMath';
import { COMMANDS, PIRATE_NAME } from './world/pearlMath';
import type { RiverAudio } from './world/audio';
import { useHeldButtons, useTouchLayout } from './components/controls';
import RiverMap from './components/RiverMap';
import CityMap from './components/CityMap';
import GhatSketch from './components/GhatSketch';
import ThreadHUD, { TravelControls } from './components/ThreadHUD';
import NavikHUD, { BottleChoice } from './components/NavikHUD';
import { Brocade, Portrait } from './components/Brocade';
import MissionBriefing from './components/MissionBriefing';
import StoryFilm from './components/StoryFilm';
import { chapter, ENDING, HOMECOMING, NAMO, navikChapter, OPENING } from './world/screenplay';
import { CHAPTER_ONE_END, legAt } from './world/navik';
import type { Bottle } from './world/relics';
import { useLine } from './components/Dialogue';
import type { Voice } from './components/Dialogue';
import type { Entry, ThreadView } from './world/threadGame';
import { threadName } from './world/threadGame';

type Panel = 'atlas' | 'detail' | 'settings' | 'about' | 'moment' | 'weave' | 'mission' | 'outfits' | 'intro' | 'chapter' | 'ending' | 'pause' | 'lost' | 'choice' | 'counter' | null;
type AtlasFilter = 'all' | 'landmarks' | 'visited';
const times = [
  { id: 'dawn', label: 'Dawn', time: '05:40', Icon: Sunrise },
  { id: 'day', label: 'Daylight', time: '09:15', Icon: Sun },
  { id: 'evening', label: 'Evening', time: '18:20', Icon: Sunset },
] as const;
const directions = [
  { code: 'ArrowUp', label: 'Walk forward', Icon: ArrowUp },
  { code: 'ArrowLeft', label: 'Walk left', Icon: ArrowLeft },
  { code: 'ArrowDown', label: 'Walk backward', Icon: ArrowDown },
  { code: 'ArrowRight', label: 'Walk right', Icon: ArrowRight },
] as const;

function swimCopy(swim: SwimSnapshot) {
  const depth = Math.max(0, swim.depth).toFixed(1);
  const wading = swim.stance === 'wading';
  return {
    eyebrow: swim.stance === 'air' ? 'INTO THE GANGA' : swim.stance === 'under' ? 'HOLDING YOUR BREATH' : wading ? 'WADING IN' : 'SWIMMING IN THE GANGA',
    title: swim.stance === 'air' ? 'Mid-air over the river.' : swim.stance === 'under' ? 'Gliding under the surface.'
      : wading ? 'Through the shallows.' : swim.stroke === 'crawl' ? 'Front crawl.' : swim.stroke === 'breast' ? 'Steady breaststroke.' : 'Treading water.',
    detail: swim.stance === 'air' ? 'Eyes on the water below' : wading ? `${depth} m of water around your legs` : `${depth} m of river below you`,
    status: swim.ladder ? `Under ${swim.ladder}'s rope ladder, ready to climb aboard`
      : swim.boat ? `Alongside ${swim.boat.boatman}'s ${swim.boat.kind === 'motor' ? 'motorboat' : 'rowing boat'}`
      : swim.stance === 'air' ? 'Brace for the splash...' : swim.stance === 'under' ? 'Kicking along underwater, then up for air'
        : wading ? swim.depth > 0.6 ? 'Deep enough to swim. Wade on or push off.' : 'Walk back up the steps or the sand to leave the river'
          : swim.speed > 0.25 ? 'Arms and legs pulling through the water' : 'Floating easily, sculling to stay up',
    space: wading ? swim.depth > 0.6 ? 'Push off' : 'Hop' : 'Duck under',
  };
}

type MountSnapshot = NonNullable<GhatSnapshot['mount']>;

function mountStatus(mount: MountSnapshot): string {
  const on = mount.phase === 'mounting';
  switch (mount.stage) {
    case 'walk': return on ? `Walking up to ${mount.name}'s side...` : 'Stepping clear onto the sand...';
    case 'couch': return on ? `${mount.name} folds down, front knees first, then the hindquarters...` : `${mount.name} kneels to let you down - lean back...`;
    case 'stirrup': return on ? 'Foot in the stirrup, a hand on the saddle...' : 'Standing in the stirrup...';
    case 'spring': return 'Springing up off the sand...';
    case 'swing': return on ? 'Swinging a leg over the saddle...' : 'Swinging your leg back over...';
    case 'settle': return 'Settling into the saddle, reins in hand...';
    case 'step': return on ? `A knee up on ${mount.name}'s folded foreleg...` : 'Down off the folded foreleg...';
    case 'land': return 'Down onto the sand, knees soft...';
    case 'rise': return `Hold on - ${mount.name} rises back legs first, then the front...`;
    default:
      return mount.phase === 'dismounting' ? 'Stepping down onto the sand...'
        : mount.blocked ? 'Careful footing - steer back onto clear sand' : `${mount.gait}. Leave a trail of hoofprints.`;
  }
}

function snackStatus(snack: SnackSnapshot): string {
  const bite = snack.drink ? 'sip' : 'bite';
  switch (snack.phase) {
    case 'walk': return `Walking up to ${snack.vendor}'s counter...`;
    case 'wait': return snack.drink ? `${snack.vendor} pours it from a height to froth it...` : `${snack.vendor} sets it out on a leaf plate...`;
    case 'take': return snack.drink ? 'Careful - the kulhad is hot...' : 'Taking it from the counter...';
    case 'toss': return 'Dashing the empty kulhad on the ground...';
    case 'done': return 'All gone.';
    default:
      if (snack.sipping) return snack.drink ? 'A slow, hot sip...' : 'Mmm...';
      if (snack.taken >= snack.portions) return 'All gone.';
      return snack.taken ? `Stand still for another ${bite}, or wander with it` : `Stand still to take a ${bite}`;
  }
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function StoryIcon({ kind, size }: { kind: StoryKind; size: number }) {
  switch (kind) {
    case 'peepal': return <TreeDeciduous size={size} />;
    case 'bridge': return <TrainFront size={size} />;
    case 'lamp': return <Lamp size={size} />;
    case 'carpet': return <WandSparkles size={size} />;
    case 'bike': return <Bike size={size} />;
    case 'door': return <DoorOpen size={size} />;
    default: return <Sparkles size={size} />;
  }
}

const STORY_NOTES: Record<StoryKind, string> = {
  peepal: 'Old limbs reaching out over the Ganga',
  bridge: 'The line north, high over the river',
  lamp: 'Old brass, dented and warm to the touch',
  carpet: 'Woven for the wind, not the floor',
  bike: 'A borrowed bicycle and the whole galli',
  door: 'Up the stairs to the rooftops',
  change: 'One traveller, many stories',
};

/** One press on a story key: a jump, a leap, a climb. Held keys (walking) stay in the key guide. */
function isStoryAction(key: StoryKey): boolean {
  return key.keys.length === 1 && ['Space', 'T', 'E', 'R'].includes(key.keys[0]);
}

function TouchGuide({ view }: { view: ThreadView | null }) {
  return <div className="help-grid">
    <strong>Move</strong><span>Hold the arrows to walk or steer. Swipe the view to look around.</span>
    <Footprints size={18} /><span>Hold the footprints while moving to run, pedal harder or swim faster.</span>
    {view && <>
      <strong>Sky</strong><span>Tap the sky to match gold at dawn or blue at dusk.</span>
      <strong>Compass</strong><span>Tap to {view.gate ? 'retry the gate' : 'face the next piece'}. Tap the piece count for your guide.</span>
    </>}
    {!view && <>
      <Map size={18} /><span>Tap the map to mark a route. Tap the gold arrow to face the next turn on foot.</span>
      <strong>Explore</strong><span>Tap a nearby place, boat, bicycle or animal to interact. Slow down before getting off.</span>
      <strong>Water</strong><span>Walk down the steps to swim. Tap Dive to go under or swim alongside a boat to climb aboard.</span>
    </>}
    {view?.mode !== 'sprint' && <>
      <strong>Kite / Auto</strong><span>Steer on the left. Hold ↑ to drive, ↓ to reverse or Brake to slow. Tap Turn, Recover or Park as needed.</span>
      <strong>Ship</strong><span>Throw the bottle from the bank, swim to the ladder and tap to board. Recall the ship from the water or land.</span>
      <strong>Carpet</strong><span>Lift off in the open. Use ↑ / ↓ for height and Fast / Slow for speed. Slow down over flat ground and tap Land.</span>
    </>}
  </div>;
}

function shipStatus(ship: ShipSnapshot): string {
  switch (ship.stage) {
    case 'grab': return `Reaching up for ${ship.name}'s ladder...`;
    case 'ladder': return 'Hand over hand, feet on the wet rungs...';
    case 'rail': return 'A leg over the rail and onto the deck...';
    case 'walk': return ship.pearl ? 'Across the deck and up to the wheel...' : 'Along the deck to the wheelhouse...';
    case 'down-walk': return 'Back across the deck to the ladder...';
    case 'down-rail': return 'Over the rail, feet finding the rungs...';
    case 'down-ladder': return 'Down the ladder and into the river...';
    case 'run': return 'A running start at the rail...';
    case 'spring': return 'Off the rail and out over the river!';
    default:
      if (ship.throttle > 0) return ship.pearl ? 'All sails drawing - she answers the wheel' : 'Engines ahead';
      if (ship.throttle < 0) return ship.pearl ? 'Backing the sails...' : 'Engines astern';
      return ship.speed > 0.3 ? 'Carrying her way on the current' : ship.pearl ? 'Hove to. The wheel is yours, Captain.' : 'Holding station on the river.';
  }
}

function pearlCopy(phase: PearlPhase, vessel: string): { title: string; status: string } | null {
  switch (phase) {
    case 'held': return { title: 'A ship in a bottle.', status: 'Throw the bottle into open water' };
    case 'windup': return { title: 'A ship in a bottle.', status: 'Winding up for the throw...' };
    case 'flight': return { title: 'Out over the Ganga...', status: 'The bottle tumbles end over end' };
    case 'float': return { title: 'Bobbing on the current.', status: 'The cork holds... for a moment' };
    case 'sinking': return { title: 'Into the deep.', status: 'The bottle slips under, trailing bubbles' };
    case 'sunk': return { title: 'You chose the wrong ship.', status: 'Restarting Chapter 2 · Ring Road' };
    case 'rising': return { title: 'Something stirs below.', status: vessel + ' rises from the river...' };
    case 'afloat': return { title: vessel + '.', status: 'Swim out to her rope ladder to climb aboard' };
    case 'recalling': return { title: 'Back to the deep.', status: vessel + ' slips beneath the river' };
    default: return null;
  }
}

interface GameProps {
  entry: Entry | null;
  opening: boolean;
  onIntroEnd: () => void;
  onEndingEnd: () => void;
  voice: Voice;
  audio: RiverAudio;
  sound: boolean;
  onSoundChange: (enabled: boolean) => void;
  journey: Journey;
  onVisit: (id: GhatId) => void;
  onReady: () => void;
  onProgress: (message: string) => void;
  onFailure: (message: string) => void;
  onMenu: () => void;
  canRoam: boolean;
  onExplore: () => void;
  onWeave: (view: ThreadView, lost?: Bottle) => void;
}

export default function App({ entry, opening, onIntroEnd, onEndingEnd, voice, audio, sound, onSoundChange, journey, onVisit, onReady, onProgress, onFailure,
  onMenu, onWeave, canRoam, onExplore }: GameProps) {
  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [selected, setSelected] = useState<GhatId>('assi');
  const [snapshot, setSnapshot] = useState<GhatSnapshot>(initialGhatSnapshot);
  const [atmosphere, setAtmosphere] = useState<Atmosphere>('dawn');
  const [quality, setQuality] = useState<Quality>('auto');
  const [audioBusy, setAudioBusy] = useState(false);
  const [boatSound, setBoatSound] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<AtlasFilter>('all');
  const { destination: waypoint, directions: route } = snapshot;
  const [photoMode, setPhotoMode] = useState(false);
  const [moment, setMoment] = useState<PlaceDetail | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const engine = useRef<GhatEngine | null>(null);
  const toastTimer = useRef<number | null>(null);
  const current = getGhat(snapshot.location);
  const onSand = snapshot.region === 'sand';
  const threads = snapshot.threads;
  const navik = entry?.mode === 'navik';
  const count = threads?.collected.length ?? 0;
  const leg = navik && threads?.mode === 'navik' ? legAt(count, threads.relic) : undefined;
  const sprint = threads?.mode === 'sprint';
  const briefing = panel === 'mission' || panel === 'outfits';
  const mission = started && entry?.mode === 'story' ? threads?.mission : null;
  const gate = threads?.gate;
  const scenes = useMemo(() => panel === 'intro' ? navik ? NAMO : OPENING : panel === 'ending' ? navik ? HOMECOMING : ENDING
    : panel === 'chapter' && leg ? navikChapter(leg.id, count, threads?.relic) : panel === 'chapter' && mission ? chapter(mission) : null,
    [panel, mission, navik, leg, count, threads?.relic]);
  const [narrate, setNarrate] = useState(false);
  const radio = useLine(voice, mission && panel === 'mission' && narrate ? 'mission-' + mission.number : null);
  const driving = !!snapshot.car;
  const riding = !!(gate || snapshot.ride || snapshot.mount || snapshot.ship || driving);
  const swim = snapshot.swim;
  const swimText = swim ? swimCopy(swim) : null;
  const inWater = !!swim || snapshot.waterAction !== null;
  const snack = snapshot.snack;
  const ship = snapshot.ship;
  const helm = ship?.stage === 'helm';
  const vessel = 'The ' + PIRATE_NAME;
  const pearlText = snapshot.pearl && !ship && !swim && !snapshot.ride && !snapshot.mount && !snack ? pearlCopy(snapshot.pearl, vessel) : null;
  const cinematic = snapshot.cinematic;
  const story = snapshot.story;
  const offer = snapshot.offer;
  const perched = story?.kind === 'peepal' || story?.kind === 'bridge';
  const lampHeld = story?.kind === 'lamp';
  const flying = story?.kind === 'carpet';
  const touch = useTouchLayout();
  const pads = touch && started && !navik && !panel && !photoMode && !cinematic ? `${touch}-${flying}-${driving}` : null;
  const hold = useHeldButtons(engine.current, pads);
  const cycling = story?.kind === 'bike';
  const atCounter = !!snack && (snack.phase === 'walk' || snack.phase === 'wait' || snack.phase === 'take');
  const canLeapFromBoat = snapshot.ride?.phase === 'sailing' && snapshot.waterAction === null;
  const selectedGhat = getGhat(selected);
  const selectedTime = times.find(time => time.id === atmosphere) ?? times[0];

  function notify(message: string) {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 5400);
  }

  function showPanel(next: Panel) {
    setPhotoMode(false);
    if (next === 'mission') setNarrate(false);
    setPanel(next);
  }

  function finishFilm(skipped: boolean) {
    if (panel === 'intro') onIntroEnd();
    else if (panel === 'ending') onEndingEnd();
    else if (navik) showPanel(null);
    else {
      setNarrate(skipped);
      setPanel('mission');
    }
  }

  function showGhat(id: GhatId) {
    setSelected(id);
    showPanel('detail');
  }

  function interact(id: GhatId, place: PlaceDetail | null) {
    if (place) {
      setMoment(place);
      showPanel('moment');
    } else showGhat(id);
  }

  function toggleBoatSound() {
    setBoatSound(!boatSound);
  }

  const handlers = useRef({ notify, interact, onWeave, shortcut: (_key: 'atlas' | 'photo' | 'mission' | 'chapter' | 'counter') => {} });
  handlers.current = {
    notify, interact,
    onWeave: (view, lost) => {
      onWeave(view, lost);
      if (view.mode === 'navik' && !canRoam && view.collected.length === CHAPTER_ONE_END) showPanel('choice');
      if ((view.mode === 'story' || view.mode === 'navik') && view.total === view.collected.length) showPanel('ending');
    },
    shortcut: key => {
      if (key === 'photo') setPhotoMode(current => !current);
      else showPanel(key);
    },
  };

  useEffect(() => {
    const host = container.current;
    if (!host) return;
    let cancelled = false;
    try {
      // Match the Three.js loaders' request modes so WebGL setup overlaps the downloads.
      preload(`${import.meta.env.BASE_URL}hdri/dawn.hdr`, { as: 'fetch', crossOrigin: 'anonymous' });
      for (const { colorUrl, heightUrl } of MATERIAL_FILES) {
        preload(colorUrl, { as: 'image', crossOrigin: 'anonymous' });
        preload(heightUrl, { as: 'image', crossOrigin: 'anonymous' });
      }
      const world = new GhatEngine(host, {
        onSnapshot: setSnapshot,
        onWeave: (view, lost) => handlers.current.onWeave(view, lost),
        onInteract: (id, place) => handlers.current.interact(id, place),
        onVisit,
        onShortcut: key => handlers.current.shortcut(key),
        onMessage: message => handlers.current.notify(message),
        onError: onFailure,
        onProgress,
        onBoatAudio: state => audio.setBoatState(state),
        onSound: (kind, strength) => audio.effect(kind, strength),
        onAudioPause: paused => audio.setPaused(paused),
        audioBus: () => audio.storyBus(),
      });
      engine.current = world;
      world.initialize().then(() => {
        if (!cancelled) {
          setReady(true);
          onReady();
          if ((import.meta.env.DEV || import.meta.env.VITE_PROBE === '1') && window.__banaras) {
            window.__banaras.getBoatAudio = () => audio.debug;
          }
        }
      }).catch(cause => {
        if (!cancelled) {
          console.error('The ghat world could not start:', cause);
          onFailure(cause instanceof Event && cause.target instanceof HTMLImageElement
            ? 'A riverfront texture could not load. Check your connection and try again.'
            : 'The 3D riverfront could not start. Use a current browser with WebGL 2 and hardware acceleration enabled, then try again.');
        }
        world.dispose();
      });
    } catch (cause) {
      console.error('The graphics context could not be created:', cause);
      onFailure('Your browser could not create a WebGL 2 graphics context. Enable hardware acceleration or try a current version of Chrome, Edge, Firefox or Safari.');
    }
    return () => {
      cancelled = true;
      engine.current?.dispose();
      engine.current = null;
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    };
  }, []);

  useLayoutEffect(() => {
    if (!ready || !engine.current) return;
    setPanel(entry?.mode === 'story' || entry?.mode === 'navik' ? opening ? 'intro' : 'chapter' : null);
    setNarrate(false);
    setPhotoMode(false);
    setToast(null);
    setFilter('all');
    setSearch('');
    setAtmosphere('dawn');
    setStarted(!!entry);
    if (entry) engine.current.startSession(entry);
    else engine.current.showMenu();
  }, [entry, opening, ready]);

  useLayoutEffect(() => {
    engine.current?.setActive(!!entry && started && panel === null);
    engine.current?.setShowcase(started && entry && (panel === 'mission' || panel === 'outfits') ? panel : null);
  }, [entry, started, panel, ready]);

  useLayoutEffect(() => {
    if (navik && snapshot.shadow?.phase === 'lost' && panel === null) showPanel('lost');
  }, [navik, snapshot.shadow?.phase, panel]);

  useEffect(() => {
    if (!navik || panel || !started) return;
    const pause = (event: KeyboardEvent) => {
      if (event.code === 'Escape' && !event.repeat) { event.preventDefault(); showPanel('pause'); }
    };
    const hidden = () => { if (document.hidden) showPanel('pause'); };
    document.addEventListener('keydown', pause);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('keydown', pause);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [navik, panel, started]);

  useLayoutEffect(() => {
    audio.setBoatSoundEnabled(navik || boatSound);
  }, [audio, navik, boatSound]);

  useEffect(() => {
    if (!panel) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (panel === 'atlas' && event.target instanceof HTMLElement && !event.target.matches('input') && !event.repeat) {
        if (event.code === 'Slash') {
          event.preventDefault();
          panelRef.current?.querySelector('input')?.focus();
          return;
        }
        if (event.code === 'KeyM' || event.code === 'KeyJ') {
          event.preventDefault();
          showPanel(null);
          return;
        }
      }
      if (navik && (panel === 'pause' || panel === 'lost' || panel === 'choice') && !event.repeat) {
        if (event.code === 'KeyF' && !event.ctrlKey && !event.metaKey) {
          event.preventDefault();
          panelRef.current?.querySelector<HTMLButtonElement>('[data-retry]')?.click();
          return;
        }
        if (event.key === 'Enter' && event.target === panelRef.current) {
          event.preventDefault();
          panelRef.current?.querySelector<HTMLButtonElement>('.resume')?.click();
          return;
        }
      }
      if (scenes && navik && event.key !== 'Tab') return;
      if (event.key === 'Escape' && !event.repeat && panel !== 'lost') {
        event.preventDefault();
        if (panel === 'choice') showPanel('chapter');
        else if (panel === 'intro') onMenu();
        else if (scenes) finishFilm(true);
        else showPanel(null);
      }
      if ((briefing || scenes) && event.key === 'Enter' && event.target === panelRef.current && !event.repeat) {
        event.preventDefault();
        if (scenes) panelRef.current?.querySelector<HTMLButtonElement>('.launch')?.click();
        else showPanel(null);
      }
      if (event.key !== 'Tab') return;
      const focusable = panelRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input, select, a[href], [tabindex="0"]');
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const outside = !panelRef.current?.contains(document.activeElement);
      if (event.shiftKey && (outside || document.activeElement === first || document.activeElement === panelRef.current)) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (outside || document.activeElement === last)) {
        event.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (previous?.isConnected) previous.focus();
    };
  }, [panel, scenes, navik]);

  function begin(id: GhatId = 'assi') {
    if (!engine.current?.start(id)) return false;
    setStarted(true);
    setPanel(null);
    setPhotoMode(false);
    return true;
  }

  function changeTime(value: Atmosphere) {
    setAtmosphere(value);
    engine.current?.setAtmosphere(value);
  }

  async function toggleSound() {
    setAudioBusy(true);
    try {
      if (sound) await audio.disable();
      else await audio.enable();
      onSoundChange(!sound);
    } catch (cause) {
      console.error('Game sound could not be changed:', cause);
      notify('Sound could not start. Check browser audio permissions and try again.');
    } finally {
      setAudioBusy(false);
    }
  }

  async function takePhoto() {
    try {
      if (!engine.current) throw new Error('The riverfront is not ready yet.');
      await engine.current.takePhoto();
      notify('A little piece of Banaras. Your postcard has been downloaded.');
    } catch (cause) {
      console.error('Postcard capture failed:', cause);
      notify(cause instanceof Error ? cause.message : 'This view could not be saved. Please try again.');
    }
  }

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (cause) {
      console.error('Fullscreen is unavailable:', cause);
      notify('Fullscreen is unavailable in this browser. Your current view is unchanged.');
    }
  }

  function findOnWalk(destination: Destination) {
    if (!started) begin();
    setToast(null);
    engine.current?.setWaypoint(destination);
    setPanel(null);
    if (threads) notify(`Follow the amber marker toward ${destination.name}. Distances are within this compressed world.`);
  }

  const marked = threads?.collected ?? journey.visited;
  const selectedPiece = panel === 'detail' && threads?.course.find(piece => piece.id === selected);
  const visibleGhats = panel !== 'atlas' ? [] : ghats.filter(ghat =>
    (filter === 'all' || filter === 'landmarks' && ghat.landmark || filter === 'visited' && marked.includes(ghat.id))
    && `${ghat.name} ${ghat.subtitle} ${ghat.district} ${ghat.style}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const visibleSites = panel === 'atlas' && !threads && filter === 'all' ? citySites.filter(site =>
    search.trim() ? site.name.toLowerCase().includes(search.trim().toLowerCase()) : !site.sand) : [];
  const dialogName = panel === 'weave' ? 'The weave' : panel === 'atlas' ? 'Ghat atlas' : panel === 'detail' ? selectedGhat.name
    : panel === 'settings' ? 'Walk settings' : panel === 'moment' ? moment?.title : 'About this riverfront';

  return (
    <main data-touch={touch} className={`app ${threads ? 'thread-game' : ''} ${navik ? 'navik' : ''} ${snapshot.shadow ? 'ink-tide' : ''} ${driving ? 'is-driving' : ''} ${started ? 'is-walking' : ''} ${snapshot.ride ? 'is-boating' : ''} ${ship ? 'is-sailing' : ''} ${cinematic && started ? 'is-cinematic' : ''} ${snapshot.mount ? 'is-mounted' : ''} ${inWater && !snapshot.ride ? 'is-swimming' : ''} ${snack ? 'is-snacking' : ''} ${onSand ? 'on-sandbank' : ''} ${photoMode ? 'photo-mode' : ''}`}>
      <div ref={container} className="world-canvas" />
      <div className="world-wash" />
      <div className="fade-veil" style={{ opacity: snapshot.fade }} aria-hidden="true" />
      <div className="letterbox" aria-hidden="true"><span /><span />
        {cinematic && (story ? <p key={story.title} className="cinema-caption"><strong>{story.title}</strong><small>{story.status}</small></p>
          : pearlText && <p key={snapshot.pearl} className="cinema-caption" role="status"><strong>{pearlText.title}</strong><small>{pearlText.status}</small></p>)}
      </div>
      {ready && started && entry && scenes && engine.current && <aside className="storybook intro" role="dialog"
        aria-modal="true" aria-label={panel === 'chapter' ? leg ? leg.title + ' film' : 'Mission ' + mission?.number + ' film' : panel === 'intro' ? 'Opening film' : 'Ending film'}
        ref={panelRef} tabIndex={-1}>
        {!navik && panel !== 'ending' && <button className="home-link" onClick={onMenu}><ArrowLeft size={16} /> Main menu</button>}
        <StoryFilm key={panel} scenes={scenes} engine={engine.current} voice={voice} finish={finishFilm}
          sound={sound} audioBusy={audioBusy} toggleSound={toggleSound}
          cinematic={navik} menu={panel === 'ending' ? undefined : onMenu}
          title={panel === 'chapter' ? leg?.title ?? mission?.number + ' / ' + mission?.title : undefined} />
      </aside>}
      {panel === 'choice' && navik && <aside className="navik-pause" role="dialog" aria-modal="true" aria-label="Chapter 1 complete"
        ref={panelRef} tabIndex={-1}>
        <section>
          <span className="silk-kicker">Chapter 1 complete · {count} diamonds</span>
          <h2>Free Roam unlocked</h2>
          <p>Follow Bittu to the Brass Lantern, or explore all 84 ghats. You can pick up the story here from the main menu.</p>
          <button className="resume" onClick={() => showPanel('chapter')}>Continue to Chapter 2 <ArrowRight size={18} /></button>
          <button onClick={onExplore}><Compass size={18} /> Free Roam <small>Sakka Ghat</small></button>
        </section>
      </aside>}
      {panel === 'counter' && engine.current && <BottleChoice panelRef={panelRef} engine={engine.current} close={() => showPanel(null)} />}
      {ready && started && navik && leg && threads && !scenes && panel !== 'choice' && panel !== 'counter' && engine.current && <NavikHUD
        state={snapshot} view={threads} leg={leg} engine={engine.current} menu={onMenu} panelRef={panelRef}
        paused={panel === 'pause' || panel === 'lost'} show={showPanel} sound={sound} voice={voice}
        toggleSound={toggleSound} audioBusy={audioBusy} quality={quality}
        setQuality={value => { setQuality(value); engine.current?.setQuality(value); }} fullscreen={fullscreen} />}
      {ready && started && entry && !navik && !scenes && <>
        <header className="topbar hud">
          <button className="brand" aria-label="About TriDev" onClick={() => showPanel('about')}>
            <span className="brand-mark"><Waves size={23} strokeWidth={1.3} /></span>
            <span className="wordmark">TriDev<span>A WALK ALONG THE GANGA</span></span>
          </button>
          {!threads && <div className="time-switch" role="group" aria-label="Time of day">
            {times.map(({ id, label, Icon }) => <button key={id} className={atmosphere === id ? 'active' : ''} aria-pressed={atmosphere === id} onClick={() => changeTime(id)} title={label}><Icon size={14} /><span>{label}</span></button>)}
          </div>}
          <nav className="top-actions" aria-label="Riverfront tools">
            <button className={`icon-button ${sound ? 'is-on' : ''}`} disabled={audioBusy} aria-label={sound ? 'Mute game sound' : 'Enable game sound'} title="Game sound" onClick={() => void toggleSound()}>{sound ? <Volume2 size={17} /> : <VolumeX size={17} />}</button>
            <button className="icon-button photo-button" aria-label="Save a postcard" title={current.quiet && !onSand ? 'Postcards unavailable in this quiet area' : 'Save a postcard'} disabled={current.quiet && !onSand} onClick={() => void takePhoto()}><Camera size={17} /></button>
            <button className="icon-button" aria-label="Settings and controls" title="Settings and controls" onClick={() => showPanel('settings')}><Settings2 size={17} /></button>
            <button className="atlas-button" aria-label="Ghat atlas" onClick={() => showPanel('atlas')}><Map size={17} /><span>{threads ? 'Ghat atlas' : 'City map'}</span><span className="atlas-count">{threads ? '84' : 'M'}</span></button>
          </nav>
        </header>

        {threads && !panel && engine.current && <ThreadHUD engine={engine.current} view={threads} state={snapshot}
          open={() => showPanel(threads.drive ? 'settings' : sprint ? 'weave' : 'mission')} speaking={radio.speaking}
          busy={!gate && !!(story || snapshot.ride || ship || snapshot.mount || swim || snack || pearlText)} />}

        {!threads && !panel && engine.current && (driving || !riding && !inWater && !story && !snack && !pearlText && !cinematic) &&
          <div className="thread-hud roam-travel hud"><TravelControls engine={engine.current} car={snapshot.car} /></div>}
        {!threads && <div className="walk-heading hud">
          <span className="live-dot" /><span>{driving ? 'ON RING ROAD' : ship ? `ABOARD ${ship.name.toUpperCase()}` : snapshot.ride ? 'OUT ON THE GANGA' : story?.kind === 'peepal' ? 'UP THE OLD PEEPAL' : story?.kind === 'bridge' ? 'ON THE RAJ GHAT BRIDGE' : flying ? 'ON A FLYING CARPET' : cycling ? 'ON A BICYCLE' : inWater ? 'IN THE GANGA' : snapshot.lane ? 'IN THE GALLIS' : onSand ? 'ACROSS THE GANGA' : 'FREE ROAM'}</span><span className="heading-divider" />
          <span>{selectedTime.time}</span><span className="heading-light">{selectedTime.label.toUpperCase()} ON THE GANGA</span>
        </div>}

        {!threads && !panel && !driving && <div className="scene-hints hud" role="group" aria-label="Quick camera views">
          <button aria-label="Look toward the ghats" title="Turn toward the architecture" onClick={() => engine.current?.setView('city')}><Landmark size={12} /> City &amp; ghats</button>
          {snapshot.ride ? <>
            <button aria-label="Follow the boat" onClick={() => engine.current?.setBoatView(false)}><Navigation size={12} /> Follow boat</button>
            <button aria-label="Look at the boatman" onClick={() => engine.current?.setBoatView(true)}>The boatman <Ship size={13} /></button>
          </> : <>
            <button className="north-label" aria-label="Face north along the walk" title="Return to the northward view" onClick={() => engine.current?.setView('north')}><Navigation size={12} /> NORTH</button>
            <button aria-label="Look toward the river" title="Turn toward the Ganga" onClick={() => engine.current?.setView('river')}>Ganga river <Waves size={13} /></button>
          </>}
        </div>}

        {!touch && !threads && !panel && !snapshot.locked && !photoMode && !waypoint && <button className="look-hint hud" onClick={() => engine.current?.requestLook()}><Mouse size={13} /><span>Drag or Z/C to look · I/K tilt · +/− zoom</span><kbd>Esc</kbd><span>release mouse</span></button>}
        {snapshot.locked && !panel && <span className="crosshair" aria-hidden="true" />}

        {!threads && <button className="location-card hud" onClick={() => onSand ? notify('The open sandbank, across the Ganga. Meet a horse or camel by the shade canopies. Your boat waits on the river side; sandbank travel does not mark city ghats as visited.') : showGhat(current.id)} aria-label={onSand ? 'About the sandbank' : `Read about ${current.name}`}>
          <span className="location-number">{onSand ? <Waves size={24} /> : String(current.index + 1).padStart(2, '0')}<span>{onSand ? 'EAST BANK' : '/ 84'}</span></span>
          <span className="location-copy"><span className="eyebrow">{onSand ? 'A DIFFERENT PACE' : current.district}</span><strong>{onSand ? 'The sandbank' : current.name}</strong><span className="location-details">{ship ? <Anchor size={11} /> : snapshot.ride ? <Ship size={11} /> : snapshot.mount ? <PawPrint size={11} /> : inWater ? <Waves size={11} /> : <Footprints size={11} />} {snapshot.jumping ? 'In the air' : snapshot.surface}<span>&middot;</span>{Math.round(snapshot.ride?.distance ?? snapshot.mount?.distance ?? snapshot.distanceWalked)} m {snapshot.ride ? 'afloat' : snapshot.mount ? 'ridden' : 'wandered'}</span></span>
          <ChevronRight size={17} />
        </button>}

        {started && waypoint && !panel && !cinematic && <div className={`waypoint-chip hud${route ? ' city-guide' : ''}`}>
          {route ? <>
            <button className="route-bearing" disabled={route.arrived || riding || inWater || !!story || !route.path[1]}
              aria-label="Face next turn" title={touch ? undefined : 'F · Face next turn'} onClick={() => engine.current?.faceRoute()}>
              {route.arrived ? <Check size={18} /> : <ArrowUp size={21} style={{ transform: `rotate(${route.turn}rad)` }} />}
            </button>
            <span><strong>{touch ? route.instruction.replace(/^(Space|R|E) · /, '') : route.instruction}</strong><small>{waypoint.name}{!route.arrived && route.distance > 0 && ` · ${route.distance} m`}</small></span>
          </> : <><Navigation size={14} /><span>{waypoint.name}</span><strong>{snapshot.waypointDistance && snapshot.waypointDistance > 5 ? `${snapshot.waypointDistance} m` : 'You are here'}</strong></>}
          <button aria-label="Clear destination" title={touch ? undefined : 'Clear destination · Backspace'} onClick={() => engine.current?.setWaypoint(null)}><X size={15} /></button>
        </div>}

        {(!threads || !sprint && (offer || snapshot.nearBoat || snapshot.nearAnimal || snapshot.temple || snapshot.nearby)) && !panel && !riding && !inWater && !snapshot.jumping && !atCounter && !story && !cinematic && snapshot.fade === 0 && <button className={`interact-prompt hud ${offer ? `story-offer offer-${offer.kind}` : snapshot.nearBoat ? 'boat-offer' : snapshot.nearAnimal ? 'animal-offer' : !onSand && current.quiet ? 'quiet-prompt' : ''}`} aria-label={offer ? offer.title : snapshot.nearBoat ? 'Take a boat ride' : snapshot.nearAnimal ? `Ride ${snapshot.nearAnimal.kind}` : undefined} onClick={event => { event.currentTarget.blur(); if (offer) engine.current?.press(offer.key); else engine.current?.interact(); }}>
          <span className="interact-icon">{offer ? <StoryIcon kind={offer.kind} size={19} /> : snapshot.nearBoat ? <Ship size={19} /> : onSand ? <PawPrint size={19} /> : snapshot.nearby?.kind === 'chai' ? <Coffee size={18} /> : current.quiet ? <Info size={18} /> : <Landmark size={18} />}</span>
          <span><small>{offer ? offer.eyebrow : snapshot.nearBoat ? `${snapshot.nearBoat.boatman.toUpperCase()} IS ALREADY WAITING ABOARD` : snapshot.nearAnimal ? 'A SADDLE, REINS AND AN OPEN STRETCH OF SAND' : onSand ? 'LOOK FOR THE SHADE CANOPIES' : snapshot.temple ? 'THE PUJARI IS OFFERING AARTI' : snapshot.nearby?.kind === 'chai' ? 'KULHAD CHAI & HOT SNACKS' : snapshot.nearby ? 'A LITTLE DETAIL, RIGHT HERE' : snapshot.lane ? 'THE GALLIS OF BANARAS' : current.quiet ? 'A PLACE FOR QUIET RESPECT' : 'EVERY GHAT HAS A STORY'}</small><strong>{offer ? offer.title : snapshot.nearBoat ? `Take a ${snapshot.nearBoat.kind === 'motor' ? 'motorboat' : 'rowing boat'} ride` : snapshot.nearAnimal ? `Ride ${snapshot.nearAnimal.name}, the ${snapshot.nearAnimal.kind}` : onSand ? 'Meet the horses & camels' : snapshot.temple?.name ?? snapshot.nearby?.title ?? snapshot.lane ?? current.subtitle}</strong></span><kbd>{offer?.key ?? 'E'}</kbd>
        </button>}

        {started && !panel && !gate && snapshot.ride && <section className="boat-hud hud" aria-label="Boat controls">
          <div className="boat-hud-heading">
            <span className="boat-mark"><Ship size={22} /></span>
            <div><span className="eyebrow">THE RIVER IS YOURS</span><strong>{snapshot.ride.kind === 'motor' ? 'A little motorboat.' : 'A pair of wooden oars.'}</strong><span>{snapshot.ride.boatman} is at the {snapshot.ride.kind === 'motor' ? 'helm' : 'oars'}</span></div>
            <div className="boat-speed"><strong>{(snapshot.ride.speed * 3.6).toFixed(1)}</strong><small>KM/H</small></div>
          </div>
          <div className={`boat-status ${snapshot.ride.grounded ? 'on-sand' : ''}`} role="status">
            <span className="live-dot" />
            {snapshot.waterAction === 'boat-leap' ? 'Standing up at the gunwale, ready to jump...' : snapshot.ride.phase === 'boarding' ? 'Walking along the gangway, then taking a seat...' : snapshot.ride.phase === 'disembarking' ? `Standing up and walking onto the ${snapshot.ride.landingRegion === 'sand' ? 'sandbank' : 'ghat'}...` : snapshot.ride.grounded ? 'Beach landing - release controls to step onto the sand' : snapshot.ride.throttle ? snapshot.ride.kind === 'motor' ? 'Motor running' : 'Pulling through the water' : snapshot.ride.speed > 0.3 ? snapshot.ride.kind === 'motor' ? 'Engine off. Letting the river carry you.' : 'Oars at rest. Gliding with the current.' : 'Afloat. Choose your own direction.'}
          </div>
          <div className="boat-key-guide"><span><kbd>W</kbd><kbd>S</kbd> {snapshot.ride.kind === 'motor' ? 'Throttle / reverse' : 'Row / reverse'}</span><span><kbd>A</kbd><kbd>D</kbd> Steer</span><span><kbd>Space</kbd> Jump in</span></div>
          <p>{snapshot.ride.kind === 'motor' ? 'Fast motor launch. Ease off early to dock.' : 'Slow, rhythmic rowing. Let each stroke carry you.'} Release to glide; drag to look freely. Slow down in deep water to jump in for a swim.</p>
          <div className="boat-actions">
            <button className="boat-land-button" disabled={!snapshot.ride.canDisembark} onClick={() => engine.current?.interact()}>{snapshot.ride.grounded || snapshot.ride.landingRegion === 'sand' ? 'Get off on sand' : 'Moor & step ashore'} <kbd>E</kbd></button>
            <button className="boat-sound-button" aria-label={boatSound ? 'Mute boat sounds' : 'Enable boat sounds'} aria-pressed={boatSound} onClick={toggleBoatSound}>{boatSound ? <Volume2 size={17} /> : <VolumeX size={17} />}</button>
          </div>
          {snapshot.ride.grounded && <button className="sand-push-button" aria-label="Push off sand" onClick={() => engine.current?.pushOffSand()} disabled={snapshot.ride.phase !== 'sailing'}>Stay aboard &amp; push off sand <kbd>R</kbd></button>}
        </section>}

        {started && !panel && snapshot.mount && <section className="boat-hud animal-hud hud" aria-label="Animal riding controls">
          <div className="boat-hud-heading">
            <span className="boat-mark"><PawPrint size={22} /></span>
            <div><span className="eyebrow">THE OPEN SANDBANK</span><strong>{snapshot.mount.name}, the {snapshot.mount.kind}</strong><span>{snapshot.mount.kind === 'horse' ? 'A quick-footed companion' : 'A gentle, rolling stride'}</span></div>
            <div className="boat-speed"><strong>{(snapshot.mount.speed * 3.6).toFixed(1)}</strong><small>KM/H</small></div>
          </div>
          <div className="boat-status" role="status"><span className="live-dot" />{mountStatus(snapshot.mount)}</div>
          <div className="boat-key-guide"><span><kbd>W</kbd><kbd>S</kbd> Forward / back</span><span><kbd>A</kbd><kbd>D</kbd> Steer</span></div>
          <p>Hold Shift for a {snapshot.mount.kind === 'horse' ? 'canter' : 'faster pace'}. Space slows down; drag to look. Stop on open sand to dismount.</p>
          <button className="boat-land-button" disabled={!snapshot.mount.canDismount} onClick={() => engine.current?.interact()}>Dismount {snapshot.mount.kind} <kbd>E</kbd></button>
        </section>}

        {started && !panel && swim && swimText && <section className="boat-hud swim-hud hud" aria-label="Swimming controls">
          <div className="boat-hud-heading">
            <span className="boat-mark"><Waves size={22} /></span>
            <div><span className="eyebrow">{swimText.eyebrow}</span><strong>{swimText.title}</strong><span>{swimText.detail}</span></div>
            <div className="boat-speed"><strong>{(swim.speed * 3.6).toFixed(1)}</strong><small>KM/H</small></div>
          </div>
          <div className={`boat-status ${swim.underwater ? 'is-under' : ''} ${swim.boat ? 'boat-near' : ''}`} role="status"><span className="live-dot" />{swimText.status}</div>
          <div className="boat-key-guide"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> {swim.stance === 'wading' ? 'Wade' : 'Swim'}</span><span><kbd>Shift</kbd> {swim.stance === 'wading' ? 'Hurry' : 'Front crawl'}</span><span><kbd>Space</kbd> {swimText.space}</span></div>
          <p>Swim toward where you look. Head back to the steps or the sand to climb out{snapshot.returnBoat ? `, or swim alongside ${snapshot.returnBoat.name}'s boat to climb back in` : ''}.</p>
          {!sprint && (swim.ladder ? <button className="boat-land-button" onClick={() => engine.current?.interact()}>Climb {swim.ladder}'s rope ladder <kbd>E</kbd></button>
            : swim.boat && <button className="boat-land-button" onClick={() => engine.current?.interact()}>Climb into {swim.boat.boatman}'s boat <kbd>E</kbd></button>)}
          {snapshot.pearl === 'afloat' && <button className="boat-land-button" onClick={() => engine.current?.power('ship')}>Recall ship <kbd>2</kbd></button>}
        </section>}

        {started && !panel && !gate && ship && <section className="boat-hud ship-hud hud" aria-label="Ship controls">
          <div className="boat-hud-heading">
            <span className="boat-mark">{ship.pearl ? <Sailboat size={22} /> : <Ship size={22} />}</span>
            <div><span className="eyebrow">{helm ? 'AT THE HELM' : ship.stage.includes('ladder') || ship.stage === 'grab' ? 'ON THE ROPE LADDER' : 'ON DECK'}</span><strong>{capital(ship.name)}.</strong><span>{ship.pearl ? 'Black sails, black hull, three masts' : 'A river cruiser, long and low'}</span></div>
            <div className="boat-speed"><strong>{(ship.speed * 3.6).toFixed(1)}</strong><small>KM/H</small></div>
          </div>
          <div className="boat-status" role="status"><span className="live-dot" />{shipStatus(ship)}</div>
          {helm && <>
            <div className="boat-key-guide"><span><kbd>W</kbd><kbd>S</kbd> {ship.pearl ? 'Sails / back' : 'Ahead / astern'}</span><span><kbd>A</kbd><kbd>D</kbd> Wheel</span><span><kbd>Space</kbd> Dive in</span></div>
            <p>{ship.pearl ? 'Ease off early. Once back in the water, press 2 to recall her.' : 'Long and slow to answer; ease off early.'} Drag to look.</p>
            <button className="boat-land-button" onClick={() => engine.current?.interact()}>Climb down the rope ladder <kbd>E</kbd></button>
          </>}
        </section>}

        {started && !panel && pearlText && <section className="boat-hud pearl-hud hud" aria-label={vessel}>
          <div className="boat-hud-heading">
            <span className="boat-mark"><Sailboat size={22} /></span>
            <div><span className="eyebrow">{snapshot.pearl === 'held' || snapshot.pearl === 'windup' ? 'IN THE CAPTAIN\'S HAND' : vessel.toUpperCase()}</span><strong>{pearlText.title}</strong><span>{snapshot.pearl === 'afloat' ? 'Riding at anchor on the Ganga' : 'A ship no bottle should hold'}</span></div>
          </div>
          <div className="boat-status" role="status"><span className="live-dot" />{pearlText.status}</div>
          {!threads && (snapshot.pearl === 'held' || snapshot.pearl === 'afloat') && <div className="boat-key-guide">
            {snapshot.pearl === 'held' && <span><kbd>T</kbd> Throw</span>}<span><Keyboard size={13} /> pearl <kbd>Enter</kbd> {snapshot.pearl === 'held' ? 'Put away' : 'Send her back'}</span>
          </div>}
          {snapshot.pearl === 'held' && <button className="boat-land-button" onClick={() => { engine.current?.setView('river'); engine.current?.press('T'); }}>Throw toward the river <kbd>T</kbd></button>}
          {(snapshot.pearl === 'held' || snapshot.pearl === 'afloat') && <button className="boat-land-button" onClick={() => engine.current?.power('ship')}>Recall ship <kbd>2</kbd></button>}
        </section>}

        {started && !panel && !gate && story && story.kind !== 'change' && <section className={`boat-hud story-hud story-${story.kind} hud`} aria-label={story.title}>
          <div className="boat-hud-heading">
            <span className="boat-mark"><StoryIcon kind={story.kind} size={22} /></span>
            <div><span className="eyebrow">{story.eyebrow}</span><strong>{story.title}</strong><span>{STORY_NOTES[story.kind]}</span></div>
          </div>
          <div className="boat-status" role="status"><span className="live-dot" />{story.status}</div>
          {story.keys.some(key => !isStoryAction(key)) && <div className="boat-key-guide">
            {story.keys.filter(key => !isStoryAction(key)).map(key => <span key={key.label}>{key.keys.map(name => <kbd key={name}>{name}</kbd>)} {key.label}</span>)}
          </div>}
          {story.keys.some(isStoryAction) && <div className="story-actions">
            {story.keys.filter(isStoryAction).map(key => <button key={key.label} className="boat-land-button" onClick={event => { event.currentTarget.blur(); engine.current?.press(key.keys[0]); }}>{key.label} <kbd>{key.keys[0]}</kbd></button>)}
            {lampHeld && <button className="boat-land-button" onClick={() => engine.current?.power('carpet')}>Put lamp away <kbd>3</kbd></button>}
          </div>}
        </section>}

        {started && !panel && snack && <section className="boat-hud snack-hud hud" aria-label="Chai and snacks">
          <div className="boat-hud-heading">
            <span className="boat-mark">{snack.drink ? <Coffee size={22} /> : <Cookie size={22} />}</span>
            <div><span className="eyebrow">{`${snack.vendor.toUpperCase()}'S CHAI STALL`}</span><strong>{snack.name}.</strong><span>{STALL_OFFERS[snack.item].note} &middot; &#8377;{snack.price}</span></div>
            <div className="boat-speed"><strong>{snack.taken}/{snack.portions}</strong><small>{snack.drink ? 'SIPS' : 'BITES'}</small></div>
          </div>
          <div className={`boat-status ${snack.sipping ? 'is-sipping' : ''}`} role="status"><span className="live-dot" />{snackStatus(snack)}</div>
        </section>}

        {!touch && driving && !gate && <div className="bottom-center hud">
          <div className="controls-bar" aria-label="Driving controls">
            <span><kbd>W/S</kbd> Drive</span><span><kbd>A/D</kbd> Steer</span><span><kbd>Space</kbd> Drift / brake</span>
            <span><kbd>R</kbd> {snapshot.car?.tipped ? 'Recover' : 'Turn'}</span><span><kbd>E</kbd> Park</span><span><kbd>M</kbd> Map</span>
          </div>
        </div>}
        {!touch && !gate && !driving && <div className="bottom-center hud">
          {snapshot.typed && <div className="command-chip" role="status" aria-label="Typed command"><Keyboard size={13} /><span>{snapshot.typed}</span><i className="command-caret" /><small>{(COMMANDS as readonly string[]).includes(snapshot.typed) ? 'ENTER' : ''}</small></div>}
          <div className="controls-bar" aria-label={sprint ? 'Sprint controls' : ship ? 'Sailing controls' : snapshot.ride ? 'Boating controls' : snapshot.mount ? 'Riding controls' : flying ? 'Carpet controls' : cycling ? 'Cycling controls' : swim ? 'Swimming controls' : 'Walking controls'}>
            <span><span className="key-cluster"><ArrowUp /><ArrowLeft /><ArrowDown /><ArrowRight /></span> {ship ? helm ? 'Sail & steer' : 'Climbing aboard' : snapshot.ride ? 'Power & steer' : snapshot.mount ? 'Ride & steer' : flying ? 'Climb & turn' : cycling ? 'Pedal & steer' : swim ? swim.stance === 'wading' ? 'Wade' : 'Swim' : 'Walk'}</span>
            <i />{flying ? <span><kbd>W/S</kbd> Speed</span> : <span><kbd>Z/C</kbd> Look</span>}
            {!ship && <><i /><span><kbd>{snapshot.ride ? 'R' : perched || snapshot.pearl === 'held' || lampHeld ? 'T' : 'Shift'}</kbd> {snapshot.ride ? 'Push off sand' : perched ? 'Slow-motion leap' : snapshot.pearl === 'held' ? 'Throw bottle' : lampHeld ? 'Rub the lamp' : flying ? 'Descend' : cycling ? 'Pedal hard' : snapshot.mount ? 'Faster' : swim ? 'Crawl' : 'Jog'}</span></>}
            {(!ship || helm) && !sprint && <><i /><span><kbd>Space</kbd> {ship ? 'Dive in' : snapshot.ride ? 'Jump in' : snapshot.mount ? 'Slow' : flying ? 'Climb' : cycling ? 'Brake' : swimText ? swimText.space : 'Jump'}</span><i /><span><kbd>E</kbd> {ship ? 'Climb down' : snapshot.ride ? 'Step ashore' : snapshot.mount ? 'Dismount' : flying ? 'Land' : cycling ? 'Get off' : swim ? 'Climb aboard' : perched ? 'Climb down' : offer ? offer.kind === 'lamp' ? lampHeld ? 'Put back' : 'Take lamp' : offer.kind === 'bike' ? 'Ride' : offer.kind === 'door' ? 'Enter' : 'Climb' : 'Explore'}</span></>}
            <i /><span><kbd>M</kbd> {threads ? 'Atlas' : 'City map'}</span>
          </div>
          <div className="world-status"><span className="live-dot" /> {started ? `${journey.visited.length} OF 84 PLACES VISITED` : 'AN OPEN WORLD, AT YOUR OWN PACE'}<span>&middot;</span> {inWater ? 'IN THE SACRED RIVER' : snapshot.climbing ? 'TAKING THE STEPS' : 'A LITTLE CLOSER TO BANARAS'}</div>
        </div>}

        <div className="map-wrap hud">
          {started && !panel && snapshot.returnBoat && <button className="boat-return-note" aria-label="Face your parked boat" onClick={() => engine.current?.faceParkedBoat()}><Ship size={14} /><span>Your boat <strong>{snapshot.returnBoat.distance} m</strong><small>{snapshot.returnBoat.name} is waiting</small></span><Navigation size={12} /></button>}
          <RiverMap snapshot={snapshot} visited={marked} onOpen={() => showPanel('atlas')} />
        </div>

        {pads && <div key={pads} className="touch-controls hud" data-ride={riding || cycling || flying || undefined} aria-label="Touch movement controls">
          {directions.map(({ code, label, Icon }) => <button key={code} className={`touch-${code}`} aria-label={cycling ? ({ ArrowUp: 'Pedal forward', ArrowDown: 'Brake or back up', ArrowLeft: 'Steer bicycle left', ArrowRight: 'Steer bicycle right' }[code]) : driving ? ({ ArrowUp: 'Accelerate', ArrowDown: 'Reverse', ArrowLeft: 'Steer left', ArrowRight: 'Steer right' }[code]) : flying ? ({ ArrowUp: 'Climb', ArrowDown: 'Descend', ArrowLeft: 'Turn left', ArrowRight: 'Turn right' }[code]) : ship ? ({ ArrowUp: 'Sail ahead', ArrowDown: 'Sail astern', ArrowLeft: 'Wheel to port', ArrowRight: 'Wheel to starboard' }[code]) : snapshot.ride ? ({ ArrowUp: 'Boat forward', ArrowDown: 'Boat reverse', ArrowLeft: 'Steer boat left', ArrowRight: 'Steer boat right' }[code]) : snapshot.mount ? ({ ArrowUp: 'Ride forward', ArrowDown: 'Ride backward', ArrowLeft: 'Steer animal left', ArrowRight: 'Steer animal right' }[code]) : swim ? ({ ArrowUp: 'Swim forward', ArrowDown: 'Swim backward', ArrowLeft: 'Swim left', ArrowRight: 'Swim right' }[code]) : label}
            {...hold(code)}><Icon size={22} /></button>)}
          {!snapshot.ride && !ship && !driving && <button className="touch-jog" aria-label={cycling ? 'Pedal faster' : flying ? 'Fly slower' : snapshot.mount ? 'Hold to ride faster' : swim ? 'Hold to swim faster' : 'Hold to jog'}
            {...hold(flying ? 'KeyS' : 'ShiftLeft')}>{flying ? <><CirclePause size={15} /><span>SLOW</span></> : snapshot.mount ? <PawPrint size={19} /> : <Footprints size={19} />}</button>}
          {(!gate || driving || cycling || flying) && (!snapshot.ride || canLeapFromBoat) && (!ship || helm) && <button className="touch-jump" aria-label={driving || cycling ? 'Brake' : flying ? 'Fly faster' : ship || snapshot.ride ? 'Jump into the river' : snapshot.mount ? 'Hold to slow down' : swimText ? swimText.space : 'Jump'}
            {...hold(flying ? 'KeyW' : 'Space')}>{flying ? <FastForward size={15} /> : <ArrowUp size={15} />}<span>{driving || cycling ? 'BRAKE' : flying ? 'FAST' : ship ? 'DIVE' : snapshot.ride ? 'JUMP IN' : snapshot.mount ? 'SLOW' : swimText ? swimText.space === 'Duck under' ? 'DIVE' : swimText.space.toUpperCase() : 'JUMP'}</span></button>}
        </div>}

        {briefing && mission && threads && engine.current && <aside className="briefing" role="dialog" aria-modal="true"
          aria-label={panel === 'outfits' ? 'Adi’s outfits' : 'Mission ' + mission.number + ': ' + mission.title} ref={panelRef} tabIndex={-1}>
          <MissionBriefing view={threads} engine={engine.current} state={snapshot}
            wardrobe={panel === 'outfits'} voice={voice} radio={{ speaking: radio.speaking, replay: () => { setNarrate(true); radio.replay(); } }}
            onMenu={onMenu} show={showPanel} />
        </aside>}
        {panel && !briefing && <>
          <div className="panel-scrim" onClick={() => setPanel(null)} />
          <aside ref={panelRef} className={`side-panel ${panel}-panel${panel === 'atlas' && !threads ? ' city-panel' : ''}`} role="dialog" aria-modal="true" aria-label={dialogName} tabIndex={-1}>
            <div className="panel-heading">
              {panel === 'detail' ? <button className="back-button" onClick={() => setPanel('atlas')}><ArrowLeft size={15} /> GHAT ATLAS</button> : <span className="eyebrow">{panel === 'weave' ? 'B2 / TWO SKIES' : panel === 'atlas' ? '84 PLACES. ONE RIVER.' : panel === 'settings' ? 'MAKE YOURSELF AT HOME' : panel === 'moment' ? 'THE BEAUTY IS IN THE LITTLE THINGS' : 'A PLACE, NOT A PLAYGROUND'}</span>}
              <button className="close-button" aria-label="Close panel" onClick={() => setPanel(null)}><X size={19} /></button>
            </div>

            {panel === 'weave' && threads && <>
              <div className="panel-title"><h2>{sprint ? 'Seven-ghat sprint' : 'A Thread Home'}</h2>
                <p>{threads.collected.length} of {threads.total} pieces restored. {sprint ? 'Beat your best time on foot. No fast travel or summons.' : 'Complete the cloth to bring Adi and B2 back to their rooms.'}</p>
              </div>
              {mission && <button className="outline-button full-width" onClick={() => showPanel('mission')}>Mission {mission.number} · {mission.title} &amp; outfits <ArrowRight size={15} /></button>}
              <Brocade view={threads} />
              {threads.target && <div className="field-note"><span><Portrait /> {threadName(threads.target)}</span>
                <p>Look for the {threads.target.sky === 'dawn' ? 'gold sun at dawn' : 'blue moon at dusk'}. {touch ? 'Tap the sky' : 'Press Q'} to switch.
                  {' '}{touch ? 'Tap the compass' : 'Press F'} to {gate ? 'retry this gate.' : sprint ? 'face the next piece.' : 'face a piece or take a shortcut.'}</p></div>}
              {touch ? <TouchGuide view={threads} /> : !sprint && <div className="help-grid">
                <kbd>WASD / ↑</kbd><span>Walk with the keys or arrows. Drag to look. Hold Shift to run.</span>
                <kbd>G</kbd><span>Open the mission guide and wardrobe. Replay B2’s directions here.</span>
                <kbd>M</kbd><span>Find a ghat or travel to it in the atlas.</span>
                <kbd>1 · Car</kbd><span>1 piece. Summon on Ring Road. W/S drive, A/D steer, Space brakes, R turns around, E parks.</span>
                <kbd>2 · Ship</kbd><span>3 pieces. Stand on the bank. Face the water and throw with T. Swim to the ladder, E to board. Use 2 again to recall.</span>
                <kbd>3 · Carpet</kbd><span>6 pieces. Summon on open ground. W/S control speed. Arrows turn, climb and descend. E lands.</span>
                <kbd>4 · Auto</kbd><span>6 pieces. Tap A/D to steer the auto-rickshaw. Brake before sharp turns or risk tipping. R or Recover sets it upright. E parks.</span>
              </div>}
              <button className="primary-button full-width" onClick={() => setPanel(null)}>Return to Adi <ArrowRight size={15} /></button>
              <button className="outline-button full-width" disabled={riding && !gate} onClick={onMenu}>Main menu</button>
            </>}

            {panel === 'atlas' && <>
              {!threads && <CityMap snapshot={snapshot} visited={marked} onSelect={site => { setToast(null); engine.current?.setWaypoint(site); }}
                onFollow={() => showPanel(null)} />}
              <div className="atlas-index">
              {threads && <button className="outline-button full-width" onClick={() => showPanel('weave')}>The weave · {threads.collected.length} / {threads.total} pieces <ArrowRight size={16} /></button>}
              <div className="panel-title"><h2>{threads ? 'The ghat atlas' : 'Banaras'}<span>.</span></h2><p>{threads ? <>From Assi to Adi Keshav. Follow the river,<br />or choose a little corner to begin.</> : 'Pick a pin to preview the route, or open a ghat for its story.'}</p></div>
              <div className="atlas-progress"><span><Footprints size={13} /> {marked.length} {threads ? 'pieces woven' : 'places visited'}</span>
                <span>{threads ? threads.total + ' on this route' : '84 in this walk'}</span>
                <div><span style={{ width: marked.length / (threads?.total ?? 84) * 100 + '%' }} /></div></div>
              <label className="atlas-search"><Search size={16} /><input aria-label="Search ghats" placeholder={threads ? 'Find a ghat, a palace, a quieter place...' : 'Search ghats, shops, mandir, camps…'}
                value={search} onChange={event => setSearch(event.target.value)}
                onKeyDown={event => {
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing || !search.trim()) return;
                  event.preventDefault();
                  const match = visibleGhats.find(g => g.name.toLowerCase() === search.trim().toLowerCase()) ?? visibleGhats[0];
                  if (!threads && visibleSites[0]) findOnWalk(visibleSites[0]);
                  else if (match) {
                    if (threads) showGhat(match.id);
                    else findOnWalk(ghatPin(match.id));
                  }
                }} />{search && <button aria-label="Clear search" onClick={() => setSearch('')}><X size={14} /></button>}</label>
              {!threads && !touch && <small className="route-keys">/ Search · Enter to route · F face turn · Backspace clear</small>}
              <div className="atlas-tabs" role="group" aria-label="Filter ghats">
                {([{ id: 'all', name: 'All ghats', count: 84 }, { id: 'landmarks', name: 'Landmarks', count: landmarkIds.length }, { id: 'visited', name: threads ? 'Woven' : 'Visited', count: marked.length }] as const).map(tab => <button key={tab.id} aria-pressed={filter === tab.id} className={filter === tab.id ? 'active' : ''} onClick={() => setFilter(tab.id)}>{tab.name}<span>{tab.count}</span></button>)}
              </div>
              <div className="ghat-list">
                {!!visibleSites.length && <div className="site-links">
                  {visibleSites.map(site => <button key={site.name} onClick={() => findOnWalk(site)}><MapPin size={14} />{site.name}<ArrowUpRight size={14} /></button>)}
                  {!search.trim() && <button onClick={() => setSearch('camp')}><PawPrint size={14} />Horse &amp; camel camps<ChevronRight size={14} /></button>}
                </div>}
                {visibleGhats.map((ghat, i) => <div key={ghat.id}>
                  {(i === 0 || visibleGhats[i - 1].district !== ghat.district) && <div className="district-heading"><span>{ghat.district}</span><span className="district-rule" /></div>}
                  <button className="ghat-card" onClick={() => showGhat(ghat.id)} aria-label={`Explore ${ghat.name}`}>
                    <span className="ghat-thumbnail"><GhatSketch ghat={ghat} /><span>{String(ghat.index + 1).padStart(2, '0')}</span></span>
                    <span className="ghat-card-copy"><strong>{ghat.name}</strong><span>{ghat.subtitle}</span><small>{ghat.quiet ? 'QUIET, SACRED AREA' : ghat.landmark ? 'A RIVERFRONT LANDMARK' : 'ALONG THE GHAT WALK'}</small></span>
                    {threads?.course.some(piece => piece.id === ghat.id)
                      ? <small className="atlas-thread">{threads.collected.includes(ghat.id) ? 'Woven' : 'Piece'}</small>
                      : marked.includes(ghat.id) ? <Check size={16} className="visited-check" aria-label="Visited" /> : <ChevronRight size={16} />}
                  </button>
                </div>)}
                {!visibleGhats.length && !visibleSites.length && <div className="empty-state"><Compass size={31} /><h3>{search ? 'A different turn, perhaps?' : 'Your first steps are waiting.'}</h3><p>{search ? 'Try another ghat name or clear the filters.' : 'Begin at Assi. Every place you visit is remembered here.'}</p><button className="text-button" onClick={() => { setSearch(''); setFilter('all'); }}>Show all ghats <ArrowRight size={13} /></button></div>}
              </div>
              <p className="panel-footnote">An artistic, compressed riverfront, not live walking directions.</p>
              </div>
            </>}

            {panel === 'detail' && <>
              <div className="detail-illustration"><GhatSketch ghat={selectedGhat} large /><span className="detail-index">{String(selectedGhat.index + 1).padStart(2, '0')}<small>/ 84</small></span>{marked.includes(selected) && <span className="visited-badge"><Check size={11} /> {threads ? 'WOVEN' : 'VISITED'}</span>}</div>
              <span className="eyebrow">{selectedGhat.district}</span>
              <h2 className="detail-title">{selectedGhat.name}</h2>
              <p className="detail-subtitle">{selectedGhat.subtitle}</p>
              {selectedPiece && !marked.includes(selected) && <div className="field-note"><span><Portrait /> B2 / Lost piece</span>
                <p>{selectedPiece.sky === 'dawn' ? 'Gold sun at dawn' : 'Blue moon at dusk'} &middot; {selectedPiece.site}</p></div>}
              <p className="detail-story">{selectedGhat.story}</p>
              <div className="field-note"><span><Landmark size={17} /> THIS GHAT'S CHARACTER</span><p>{selectedGhat.appearance.note}</p></div>
              <div className={`field-note ${selectedGhat.quiet ? 'quiet-note' : ''}`}><span>{selectedGhat.quiet ? <Info size={17} /> : <Footprints size={17} />}{selectedGhat.quiet ? 'WALK WITH RESPECT' : 'TAKE THE LONG WAY'}</span><p>{selectedGhat.quiet ? 'This scene leaves private rituals private. No funeral activity is depicted, and the postcard tool is unavailable while you are here.' : 'Try the steps on either side of the riverfront walk. Above: balconies, temple lanes and chai stalls. Below: mooring rings, wooden boats and the Ganga.'}</p></div>
              {gate ? <p className="setting-help">Finish the four vehicle missions to unlock free travel. F retries the current gate.</p>
                : riding && <p className="setting-help">Your ride is paused while the atlas is open. Step ashore or dismount before starting a walk elsewhere.</p>}
              <button className="primary-button full-width arrive-button" disabled={riding || sprint} onClick={() => { if (begin(selected)) notify(`You have arrived at ${selectedGhat.name}. The Ganga is to your right as you head north.`); }}>{sprint ? 'Fast travel off during sprint' : 'Start walking here'} <ArrowUpRight size={18} /></button>
              <button className="outline-button full-width" onClick={() => findOnWalk(ghatPin(selected))}><Navigation size={15} /> Show the way from here</button>
              <button className="architecture-link" disabled={riding || sprint} onClick={() => { if (begin(selected)) engine.current?.setView('city'); }}><Landmark size={14} /> Take in the architecture <ArrowUpRight size={13} /></button>
              <a className="map-link" href={realMapUrl(selectedGhat)} target="_blank" rel="noopener noreferrer"><MapPin size={13} /> See the real place on Google Maps <ExternalLink size={12} /></a>
              <div className="adjacent-ghats"><button disabled={selectedGhat.index === 0} onClick={() => setSelected(ghats[selectedGhat.index - 1].id)}><ArrowLeft size={14} /> Previous ghat</button><button disabled={selectedGhat.index === 83} onClick={() => setSelected(ghats[selectedGhat.index + 1].id)}>Next ghat <ArrowRight size={14} /></button></div>
            </>}

            {panel === 'moment' && moment && <>
              <div className="moment-art">{moment.kind === 'chai' ? <Coffee size={70} strokeWidth={0.85} /> : moment.kind === 'flowers' ? <Flower2 size={70} strokeWidth={0.85} /> : <BookOpen size={70} strokeWidth={0.85} />}<span className="moment-circle" /></div>
              <span className="eyebrow">{getGhat(moment.ghat).name}</span><h2 className="detail-title">{moment.title}</h2><p className="detail-story">{moment.text}</p>
              {moment.kind === 'chai' ? <div className="stall-menu" aria-label={`${stallVendor(getGhat(moment.ghat).index)}'s menu`}>
                <span className="eyebrow">{`${stallVendor(getGhat(moment.ghat).index).toUpperCase()} POURS, YOU CHOOSE`}</span>
                {stallMenu(getGhat(moment.ghat).index).map(item => {
                  const offer = STALL_OFFERS[item];
                  return <button key={item} className="stall-item" disabled={!!snack} onClick={() => { if (engine.current?.order(item)) setPanel(null); }}>
                    <span className="stall-icon">{offer.drink ? <Coffee size={17} /> : <Cookie size={17} />}</span>
                    <span className="stall-copy"><strong>{offer.name}</strong><small>{offer.note}</small></span>
                    <em>&#8377;{offer.price}</em>
                  </button>;
                })}
                <p>{snack ? `Finish your ${snack.name.toLowerCase()} first.` : 'Order, then stand still to sip or bite. You can wander with it in your hand.'}</p>
              </div> : <div className="field-note"><span><Sunrise size={16} /> NOTHING TO COLLECT. JUST A MOMENT.</span><p>Move closer and look around the object. Cups have rims, boats have seats, balconies project from their walls. The riverfront is built from geometry, not flat scenery.</p></div>}
              <button className="primary-button full-width" onClick={() => setPanel(null)}>Back to the river <ArrowRight size={17} /></button>
            </>}

            {panel === 'settings' && <>
              <div className="panel-title"><h2>Game settings<span>.</span></h2><p>{riding && !gate ? 'Park or dismount before returning to the menu.' : 'Adjust the world or return to the main menu.'}</p></div>
              <button className="outline-button full-width" disabled={riding && !gate} onClick={onMenu}>Main menu <ArrowRight size={15} /></button>
              {mission && <button className="outline-button full-width" onClick={() => setPanel('mission')}>Mission briefing &amp; outfits <ArrowRight size={15} /></button>}
              {threads?.drive ? <p>Six gates. Each broken barrier costs two seconds. {touch
                ? 'Hold ↑ or ↓ to drive or reverse. Steer with ← and →. Tap Brake, Recover or Restart.'
                : 'W/S to drive or reverse, A/D to steer, Space to brake. R recovers a tipped auto. F restarts the race.'}</p>
                : threads && <button className="primary-button full-width" onClick={() => setPanel('weave')}>Story controls &amp; progress <ArrowRight size={15} /></button>}
              {!threads && <section className="settings-section"><span className="eyebrow">THE LIGHT ON THE RIVER</span><div className="atmosphere-options">{times.map(({ id, label, time, Icon }) => <button key={id} className={atmosphere === id ? 'active' : ''} aria-pressed={atmosphere === id} onClick={() => changeTime(id)}><Icon size={22} strokeWidth={1.4} /><strong>{label}</strong><span>{time}</span></button>)}</div><p className="setting-help">Dawn warmth, soft daylight, or evening lamps. Time is yours to choose, not a live clock.</p></section>}
              <section className="settings-section"><label className="eyebrow" htmlFor="quality">WORLD DETAIL</label><select id="quality" value={quality} onChange={event => {
                if (!isQuality(event.target.value)) { notify('That quality setting is not supported.'); return; }
                setQuality(event.target.value); engine.current?.setQuality(event.target.value);
              }}><option value="auto">Adaptive - finds your device's balance</option><option value="high">High - richer details and shadows</option><option value="balanced">Balanced - a lighter riverfront</option><option value="performance">Performance - simpler lighting</option></select><p className="setting-help">Nearby architecture and daily life load as you approach; distant silhouettes stay 3D. The stair camera holds its height over individual risers and gently reframes longer climbs.</p><div className="performance-readout"><span className="live-dot" /> {snapshot.fps} FPS <span>LIVE RENDERING</span><span>{snapshot.detailChunks} nearby detail zones</span></div></section>
              <button className="setting-row" disabled={audioBusy} onClick={() => void toggleSound()}><Volume2 size={19} /><span><strong>Game sound</strong><small>Music, vehicles, footsteps and river ambience. Dialogue is separate.</small></span><span className={`toggle ${sound ? 'enabled' : ''}`} aria-label={sound ? 'Sound enabled' : 'Sound disabled'} /></button>
              <button className="setting-row" onClick={toggleBoatSound}><Ship size={19} /><span><strong>Engine &amp; oar sounds</strong><small>Motor sound follows the throttle; release to coast quietly</small></span><span className={`toggle ${boatSound ? 'enabled' : ''}`} aria-label={boatSound ? 'Boat sounds enabled' : 'Boat sounds disabled'} /></button>
              {threads?.drive ? null : touch ? <section className="settings-section">
                <span className="eyebrow">TOUCH CONTROLS</span><TouchGuide view={threads} />
              </section> : threads ? <section className="settings-section">
                <span className="eyebrow">GETTING AROUND</span>
                <div className="help-grid">
                  <kbd>W A S D</kbd><span>Walk or steer. Arrow keys also work.</span>
                  <kbd>Shift</kbd><span>Run on foot.</span>
                  <Mouse size={16} /><span>Drag to look. Scroll to zoom. Esc releases the mouse.</span>
                  <kbd>Q / F</kbd><span>Switch skies / {gate ? 'retry the gate' : 'face a piece'}.</span>
                  {gate ? <><kbd>G</kbd><span>Watch the film again, change outfits or hear B2’s instructions.</span></>
                    : !sprint && <><kbd>E / Space</kbd><span>Interact or dismount / jump. Open the weave for power controls.</span></>}
                  <kbd>M / H</kbd><span>Open the atlas / hide or show the interface.</span>
                </div>
              </section> : <section className="settings-section"><span className="eyebrow">FIND YOUR FEET</span><div className="help-grid"><span><kbd>W A S D</kbd> <kbd>&uarr; &larr; &darr; &rarr;</kbd></span><span>Walk; aboard an animal or boat, move and steer</span><span><Mouse size={16} /></span><span>Drag or capture to look; scroll to zoom</span><span><kbd>Shift</kbd></span><span>Hold to jog, canter on a horse or pace faster on a camel</span><span><kbd>Space</kbd></span><span>Jump on foot or leap in from the river's edge; jump off a slowed boat; duck under or push off in the water; slow down when riding an animal</span><span><Footprints size={16} /></span><span>Walk onto steps to climb or descend</span><span><Waves size={16} /></span><span>Walk down the last steps (or off the sand) to wade in, then swim; Shift for front crawl</span><span><kbd>E</kbd></span><span>Explore, board a boat, climb back into it from the water, climb a ship's rope ladder, mount or dismount; climb the old peepal at Assi or the service ladder up the Raj Ghat railway bridge</span><span><kbd>R</kbd></span><span>Push a beached boat back into the river; ring a bicycle's bell</span><span><Bike size={16} /></span><span>Three bicycles stand on their stands: under the great peepal at Assi, below the fort at Chet Singh and at the foot of the Raj Ghat railway bridge. Walk up on a bicycle's left side and press E to get on; W pedals, A/D steer, Shift pedals hard, Space brakes and holds you still, S brakes too and, held at a stop, lets your feet back it up; E stops and puts it back on its stand wherever the ground is level. Steps are too much for it</span><span><DoorOpen size={16} /></span><span>Here and there a lane door stands open onto a stair. E climbs to the roof, where some views reach the ghats and others only the next wall; E by the stairwell brings you back down</span><span><Keyboard size={16} /> <kbd>Enter</kbd></span><span>Type pearl, then Enter: the traveller becomes a captain with a ship in a bottle. Again to put it away (and be yourself again), or to send the Black Pearl back down</span><span><Keyboard size={16} /> <kbd>Enter</kbd></span><span>Type aladin, then Enter, anywhere with open sky and a clear stretch of ground ahead: a brass lamp comes to your hand and is rubbed, you become a prince of the lanes, and a flying carpet opens for you to steer. Again in the air to land</span><span><kbd>T</kbd></span><span>Throw the bottle into the river and watch what rises; rub a lamp you are holding; out on the peepal's branch or the bridge, a slow-motion leap into the Ganga</span><span><Lamp size={16} /></span><span>The same lamp glints in a wall niche somewhere in the gallis behind the ghats. E takes it (or puts it back); T rubs it where there is open sky and a clear stretch of ground ahead</span><span><WandSparkles size={16} /></span><span>On the carpet: W/S faster or slower, A/D turn, Space/Shift climb or descend, E to set down on open ground or a flat roof</span><span><TreeDeciduous size={16} /></span><span>From up high only deep water is safe. A fall onto stone or into the shallows sends you back to where you last stood</span><span><kbd>M</kbd> <kbd>J</kbd></span><span>Open the ghat atlas</span><span><kbd>H</kbd> <kbd>Esc</kbd></span><span>Hide interface / release the mouse</span></div></section>}
              <div className="settings-buttons"><button className="outline-button" onClick={() => void fullscreen()}><Maximize size={15} /> Fullscreen</button><button className="outline-button" onClick={() => { setPanel(null); setPhotoMode(true); }}><Camera size={15} /> Hide interface</button></div>
              <button className="outline-button full-width" disabled={riding || sprint} onClick={() => { if (begin('assi')) notify('Back at Assi. Another way to begin.'); }}><RotateCcw size={15} /> Return to Assi Ghat</button>
              <button className="about-link" onClick={() => setPanel('about')}><Info size={14} /> About the world &amp; its references <ArrowRight size={13} /></button>
            </>}

            {panel === 'about' && <>
              <div className="about-art"><Waves size={38} strokeWidth={1.1} /><span>TriDev</span></div>
              <div className="panel-title"><h2>A city to get<br /><em>a little lost in.</em></h2><p>An original 3D interpretation of Varanasi. Weave the two skies together as Adi, race seven ghats or explore at your own pace as Aarav.</p></div>
              <div className="about-features"><span><Landmark size={19} /><strong>84 named stops</strong><small>Assi to Adi Keshav</small></span><span><Ship size={19} /><strong>A living riverfront</strong><small>Boats, stairs &amp; everyday details</small></span></div>
              <p className="detail-story">The ghats occupy the city-side bank of the Ganga. Heading north in this world keeps the river to your right, the city to your left. Beach a boat on the open opposite bank, walk up the gangway, and explore the sand with horses and camels. The camps and rides are original, imagined additions, not surveyed locations.</p>
              <p className="detail-story">This is an artistic, compressed reconstruction, not a scan or a street-exact map. Landmark silhouettes draw on visual references; small businesses and incidental details are imagined. Traditional lists vary in names and subdivisions. This walk selects 84 stops; Karnataka State is grouped with Prachin Hanuman.</p>
              <div className="field-note"><span><Check size={15} /> YOUR PROGRESS STAYS WITH YOU</span><p>Story pieces, your best sprint time and the walk journal are saved only in this browser. No account, location tracking or uploads. Your previous Verdant garden save is left untouched.</p></div>
              <h3 className="reference-heading">A little reading before the walk</h3>
              <div className="reference-list">{references.map(reference => <a key={reference.url} href={reference.url} target="_blank" rel="noopener noreferrer"><span><strong>{reference.title}</strong><small>{reference.note}</small></span><ExternalLink size={13} /></a>)}</div>
              <p className="panel-footnote">Original story and illustrations. Adi and B2’s voices were synthesized locally with Kokoro-82M. Photographic references: Pexels 38023853, 27583894, 36527284. Captured skies and scanned props: Poly Haven, CC0. <a href={import.meta.env.BASE_URL + 'reference-assets.json'} target="_blank" rel="noopener noreferrer">Asset credits</a>.</p>
            </>}
          </aside>
        </>}
        {photoMode && <button className="photo-return" onClick={() => { setPhotoMode(false); setPanel(null); }}><Camera size={15} /> Just you and the river.<span>{touch ? 'Tap' : 'Press H'} to return</span></button>}
        {toast && <div className="toast" role="status"><Waves size={18} /><span>{toast}</span><button aria-label="Dismiss notification" onClick={() => setToast(null)}><X size={14} /></button></div>}
      </>}
    </main>
  );
}
