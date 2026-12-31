import * as THREE from 'three';
import { getGhat } from '../data/ghats';
import type { GhatId } from '../data/ghats';
import { normaliseMovement } from './math';
import { ghatAt, groundAt, insideSolid, RIVER_EDGE, shoreX, spawnAt, surfaceName } from './ghatMath';
import type { Solid } from './ghatMath';
import type { GaliDoor } from './galiMath';
import { CityRoute, type Destination, type Directions } from './cityRoute';
import { GhatWorld } from './GhatWorld';
import type { Atmosphere, PlaceDetail } from './GhatWorld';
import { REFLECTED_LAYER } from './riverMirror';
import { createHeldModel, showConsumed, Traveler } from './Traveler';
import type { HeldModel, OutfitId } from './Traveler';
import { CHAI_STALL, CUP_GRIP, pourWindow, SET_OUT_AT, SnackSession, STALL_HAND_OFFSET, STALL_OFFERS, STALL_REACH, stallMenu, stallVendor, TAKEN_AT } from './stallMath';
import type { SnackEvent, SnackPhase, StallItem } from './stallMath';
import { BOAT_HEADING_AT_DOCK, blendAngle, boatAccess, boatSpecs, boatSpeed, createBoatBody, DECK_WALK_Y, isShip, PASSENGER_SEAT } from './boatMath';
import type { BoatBody, BoatDock, BoatId, BoatInput, BoatKind, HireBoatKind, NearbyBoat, RidePhase, RideSnapshot, RiverPhysics } from './boatMath';
import { CRUISER_DECK } from './BoatFleet';
import type { BoatActor } from './BoatFleet';
import { BlackPearl } from './BlackPearl';
import type { PearlPhase } from './BlackPearl';
import { HULL_BOW, HULL_STERN, PEARL_DECK, PEARL_ID } from './Galleon';
import { CommandBuffer, LADDER_SPEED, pathLength, PIRATE_NAME, samplePath } from './pearlMath';
import type { PathPoint, ShipDeck } from './pearlMath';
import type { AudioBus, BoatAudioState, EffectKind } from './audio';
import { BoatTransfer, shoreWalkPath } from './BoatTransfer';
import { CameraSpring, LandingDip, LookAhead, SteadyCameraHeight, speedFieldOfView } from './cameraMath';
import type { TempleSite } from './Temple';
import { ceilingHeight, FootMotion, FOOT_OFFSET, GaitMotion, isDryLand, landHeight, landRegion, resolveLandWalk, RUN_SPEED, SAND_DRY_OFFSET, supportHeight, WALK_SPEED } from './landMath';
import type { LandRegion } from './landMath';
import { DIVE_DEPTH, HEAD_REACH, HIP_HEIGHT, LEAP_RISE, LEAP_WINDUP, leapSpeed, planLeap, riverBed, SwimBody, SWIMMER_BEAM, SWIMMER_MASS, waterEntry, waterExit } from './swimMath';
import type { SwimControl, SwimStance, SwimStroke, WaterSurface } from './swimMath';
import { Splashes } from './Splashes';
import type { SplashKind } from './Splashes';
import { sandEdge, WATER_LEVEL } from './waterMath';
import { animalGait, animalMountPoint, idleAnimalInput } from './animalMath';
import type { AnimalId, AnimalInput, AnimalRideSnapshot, MountStage, NearbyAnimal } from './animalMath';
import type { AnimalActor } from './AnimalFleet';
import { AnimalTransfer } from './AnimalTransfer';
import { PostPipeline, GRADES } from './postprocess';
import type { PostDetail } from './postprocess';
import { Magic } from './Magic';
import { StoryMusic } from './music';
import type { StingerId, ThemeId } from './music';
import { limbHeading } from './peepalMath';
import { FATAL_DROP, Perch } from './Perch';
import type { PerchFall, PerchInput, PerchSite } from './Perch';
import type { PeepalTree } from './PeepalTree';
import type { StoryOffer, StoryPanel } from './story';
import { Train } from './Train';
import { TrainVoice } from './trainAudio';
import { rumbleAt, TrainSchedule } from './trainMath';
import { Transformation } from './Transformation';
import { LampStory } from './LampStory';
import { DeckFlight } from './DeckFlight';
import { twilightAt } from './twilight';
import { CARPET } from './carpetMath';
import type { CarpetInput } from './carpetMath';
import { BikeRide } from './BikeRide';
import { bicycleSample } from './Bicycle';
import { OilLamp } from './MagicCarpet';
import type { BikeInput } from './bikeMath';
import { approach, atGate, launchPoint, missedNavikGate, needsGate, POWERS, ThreadGame } from './threadGame';
import type { Entry, Gate, Power, ThreadView } from './threadGame';
import { THREAD_COLORS, ThreadLights } from './ThreadLights';
import { StoryCamera } from './StoryCamera';
import { AssiShadow } from './AssiShadow';
import { Whirlpool } from './Whirlpool';
import type { UndertowView } from './undertow';
import type { ShadowView } from './shadowFight';
import { BRIDGE, bridgeBend, CRACK, FORK, FREIGHT, LANDING, navikGate, SHOULDERS, SPAN, WHIRLPOOL_GATES } from './navik';
import { BLADE, CAST, COUNTER, KERB, MANDIR, MOORING, PAVEMENT, SHOP } from './relics';
import type { Bottle, ErrandView } from './relics';
import { Nandi } from './Nandi';
import { GHAT_KITE, NayaDrive, STEP_OUT } from './NayaDrive';
import { RaniLane } from './RaniLane';
import { RelicBag } from './RelicBag';
import { BottleCabinet } from './BottleCabinet';
import type { Playback, Scene } from './screenplay';
import { StreetCar } from './StreetCar';
import type { JumpPhase, RoadVehicle } from './roadMath';
import { FOOTPATH_CENTER } from './edgeMath';

/** The window.__banaras test hooks: always in development, and in a production build made with VITE_PROBE=1 to measure it. */
const TEST_HOOKS = import.meta.env.DEV || import.meta.env.VITE_PROBE === '1';

export type Quality =  'auto' | 'high' | 'balanced' | 'performance';
export function isQuality(value: string): value is Quality {
  return ['auto', 'high', 'balanced', 'performance'].includes(value);
}
export interface GhatSnapshot {
  threads: ThreadView | null;
  errand: ErrandView | null;
  bundle: boolean;
  shadow: ShadowView | null;
  undertow: UndertowView | null;
  flightSpeed: number;
  car: { kind: RoadVehicle; speed: number; direction: number; roll: number; tipped: boolean; impact: number; offset: number;
    broken: number; jump?: JumpPhase; steeredLeft?: boolean; steeredRight?: boolean } | null;
  x: number;
  y: number;
  z: number;
  heading: number;
  walking: boolean;
  climbing: boolean;
  jumping: boolean;
  region: LandRegion | 'river';
  location: GhatId;
  surface: string;
  nearby: PlaceDetail | null;
  nearBoat: NearbyBoat | null;
  temple: TempleSite | null;
  ride: RideSnapshot | null;
  mount: AnimalRideSnapshot | null;
  nearAnimal: NearbyAnimal | null;
  animals: { id: AnimalId; kind: 'horse' | 'camel'; x: number; z: number; name: string }[];
  returnBoat: { x: number; z: number; distance: number; name: string } | null;
  swim: SwimSnapshot | null;
  /** A scripted move between land, boat and water that is playing out. */
  waterAction: 'leap' | 'boat-leap' | 'climb' | null;
  /** Chai or a snack from a stall, from ordering it to the last sip or bite. */
  snack: SnackSnapshot | null;
  /** Aboard a ship: on her rope ladder, crossing her deck, or sailing her from the helm. */
  ship: ShipSnapshot | null;
  /** The Black Pearl, from the bottle in hand to riding at anchor; null while she lies on the riverbed. */
  pearl: PearlPhase | null;
  /** The throw and the rise are playing out as a cutscene: the camera is taken and the controls wait. */
  cinematic: boolean;
  /** A command word part-way typed, such as "pea". */
  typed: string | null;
  /** A story under way with its own panel: up the Assi peepal or the Raj Ghat bridge, the lamp, the carpet, a bicycle. */
  story: StoryPanel | null;
  /** What a key would start right here, such as climbing the peepal. */
  offer: StoryOffer | null;
  /** How dark the screen is, 0..1: it fades out after a fatal fall and back in at the respawn. */
  fade: number;
  /** Who the one figure is dressed as right now. */
  outfit: OutfitId;
  /** The galli being walked, in the lanes behind the ghats. */
  lane: string | null;
  riverTraffic: { x: number; z: number; yaw: number; kind: BoatKind }[];
  fps: number;
  drawCalls: number;
  triangles: number;
  detailChunks: number;
  locked: boolean;
  distanceWalked: number;
  destination: Destination | null;
  directions: Directions | null;
  waypointDistance: number | null;
}
export interface SwimSnapshot {
  stance: SwimStance;
  stroke: SwimStroke;
  /** Water over the soles while wading, or under the swimmer otherwise, in metres. */
  depth: number;
  speed: number;
  underwater: boolean;
  /** A hired boat alongside, close enough to climb into with E. */
  boat: { boatman: string; kind: HireBoatKind } | null;
  /** The ship whose rope ladder is within reach, to climb with E. */
  ladder: string | null;
}
export type ShipStage = 'grab' | 'ladder' | 'rail' | 'walk' | 'helm' | 'down-walk' | 'down-rail' | 'down-ladder' | 'run' | 'spring';
export interface ShipSnapshot {
  name: string;
  pearl: boolean;
  stage: ShipStage;
  speed: number;
  throttle: number;
  steering: number;
}
export interface SnackSnapshot {
  item: StallItem;
  name: string;
  price: number;
  vendor: string;
  drink: boolean;
  phase: SnackPhase;
  /** Sips or bites taken, of `portions`. */
  taken: number;
  portions: number;
  /** A sip or bite is under way right now. */
  sipping: boolean;
}
const initialPosition = spawnAt('assi');
export const initialGhatSnapshot: GhatSnapshot = {
  threads: null, errand: null, bundle: false, car: null, shadow: null, undertow: null, flightSpeed: 0,
  ...initialPosition, heading: Math.PI, walking: false, climbing: false, location: 'assi',
  jumping: false, region: 'ghats', mount: null, nearAnimal: null, animals: [], returnBoat: null, swim: null, waterAction: null, snack: null,
  ship: null, pearl: null, cinematic: false, typed: null, story: null, offer: null, fade: 0, outfit: 'traveler', lane: null,
  surface: 'Riverfront walk', nearby: null, nearBoat: null, temple: null, ride: null, riverTraffic: [], fps: 60, drawCalls: 0, triangles: 0, detailChunks: 0,
  locked: false, distanceWalked: 0, destination: null, directions: null, waypointDistance: null,
};

interface Callbacks {
  onWeave: (view: ThreadView, lost?: Bottle) => void;
  onSnapshot: (snapshot: GhatSnapshot) => void;
  onInteract: (ghat: GhatId, place: PlaceDetail | null) => void;
  onVisit: (id: GhatId) => void;
  onShortcut: (key: 'atlas' | 'photo' | 'mission' | 'chapter' | 'counter') => void;
  onMessage: (message: string) => void;
  onError: (message: string) => void;
  onProgress: (text: string) => void;
  onBoatAudio: (state: BoatAudioState) => void;
  onSound?: (kind: EffectKind, strength: number) => void;
  onAudioPause: (paused: boolean) => void;
  /** Where story music may play, or null while sound is off. */
  audioBus?: () => AudioBus | null;
}

type RideBoat = Pick<BoatDock, 'kind' | 'boatman'> & { id: string };
interface ActiveRide {
  actor: BoatActor;
  dock: RideBoat;
  phase: RidePhase;
  phaseTime: number;
  transfer: BoatTransfer | null;
  initialDistance: number;
  initialCollisions: number;
  lastHeading: number;
}

interface ActiveMount {
  actor: AnimalActor;
  phase: AnimalRideSnapshot['phase'];
  phaseTime: number;
  transfer: AnimalTransfer | null;
  initialDistance: number;
  lastHeading: number;
  stage: MountStage | null;
}

/** A crouch before springing off the ghat or the sand into the river. */
interface PendingLeap { time: number; x: number; z: number; feet: number; yaw: number; vx: number; vy: number; vz: number; entry: 'dive' | 'jump' }
/** Standing up in a hired boat and springing off its side. */
interface BoatLeap { time: number; side: number }
const STREAM_DOWN = new THREE.Vector3(0, -1, 0);
/** Chai or a snack ordered at a stall: the walk to the counter, the pour, and eating or drinking it. */
interface ActiveSnack {
  session: SnackSession;
  ghat: GhatId;
  vendor: string;
  /** The way round to the counter; the last point is where the traveler stands, facing the vendor. */
  path: THREE.Vector3[];
  leg: number;
  spot: THREE.Vector3;
  face: number;
  /** In front of the stove, where the chaiwala fills a kulhad or sets down a plate, and the traveler takes it. */
  counter: THREE.Vector3;
  /** The cup or snack being prepared on the counter, until the traveler picks it up. */
  prop: HeldModel | null;
  plate: THREE.Mesh | null;
  /** The stream of chai from the chaiwala's kettle, shown while he pours. */
  stream: THREE.Mesh | null;
  walkTime: number;
  steamAt: number;
  streamAt: number;
  pourSoundAt: number;
}
/** Hauling out of the river over a boat's gunwale and into the passenger seat. */
interface BoatClimb {
  actor: BoatActor;
  dock: RideBoat;
  side: number;
  along: number;
  time: number;
  start: THREE.Vector3;
  startRotation: THREE.Quaternion;
}
const CLIMB_TIMES = [0.55, 1.25, 1.85, 2.6] as const;
const UP = THREE.Object3D.DEFAULT_UP;
/** Up a ship's rope ladder, over her rail and across her deck to the helm; and back over the side. */
interface ShipRide {
  actor: BoatActor;
  fromBoat?: { actor: BoatActor; x: number; z: number; yaw: number; direction: number };
  deck: ShipDeck;
  name: string;
  /** 1 for the starboard ladder, -1 for the port one. */
  side: number;
  stage: ShipStage;
  time: number;
  /** Metres along the ladder, the deck walk or the run to the rail. */
  along: number;
  start: THREE.Vector3;
  startRotation: THREE.Quaternion;
  lastHeading: number;
  /** The ladder and deck walk on the side boarded from. */
  ladder: PathPoint[];
  ladderLength: number;
  walk: PathPoint[];
  walkLength: number;
  /** The side to spring over when diving from the helm. */
  dive: number;
  creakAt: number;
  underway: boolean;
}
/** Through a lane door and up its stairs to the roof, or back down: the screen goes dark, the cut comes, and it clears. */
interface Doorway { time: number; door: GaliDoor; up: boolean; moved: boolean; dark: boolean }
const DOOR_DARK = 0.3;
const DOOR_CUT = 0.55;
const DOOR_CLEAR = 0.65;
const DOOR_DONE = 1.05;
const DOOR_UP: StoryOffer = { kind: 'door', eyebrow: 'AN OPEN DOOR AND A STAIR INSIDE', title: 'Climb to the roof', key: 'E' };
const DOOR_DOWN: StoryOffer = { kind: 'door', eyebrow: 'THE STAIRWELL DOOR', title: 'Go back down to the lane', key: 'E' };
/** A bicycle's top speed on the flat, for the chase camera's lead and its field of view. */
const BIKE_TOP = 8;
const NO_SOLIDS: readonly Solid[] = [];
const SHIP_GRAB = 0.6;
const ALONGSIDE = 1.45;
const SHIP_RAIL = 0.9;
const SHIP_SPRING = 0.55;
const DECK_WALK = 1.9;
const DECK_RUN = 3.4;
/** How far the body hangs outboard of the rungs. */
const LADDER_STANDOFF = 0.24;
/** Room the chase camera keeps from each ship's hull and rigging, in her own frame. */
const SHIP_RIGS: Record<string, { halfWidth: number; stern: number; bow: number; top: number }> = {
  [PEARL_ID]: { halfWidth: 9.6, stern: HULL_STERN - 1.5, bow: HULL_BOW + 7, top: 33 },
  alaknanda: { halfWidth: 4.9, stern: -12.9, bow: 12.9, top: 7 },
};

export class GhatEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(56, 1, 0.09, 3200);
  /** Whether the river mirrors the riverfront; drawn only while the camera stage runs. */
  private reflections = true;
  /** Smoothed CPU time spent issuing the reflection pass, in milliseconds. */
  private reflectionMs = 0;
  readonly traveler = new Traveler();
  private world: GhatWorld | null = null;
  private threads: ThreadGame | null = null;
  private threadLights: ThreadLights | null = null;
  private director: StoryCamera | null = null;
  private shadow: AssiShadow | null = null;
  private undertow: Whirlpool | null = null;
  private deckFlight: DeckFlight | null = null;
  private windAt = 0;
  private filmPaused = false;
  private showcase: 'mission' | 'outfits' | null = null;
  private showcaseAt = 0;
  private car: StreetCar | null = null;
  private parkedKite: StreetCar | null = null;
  private nayaDrive: NayaDrive | null = null;
  private prayer = 0;
  private bag?: RelicBag;
  private cabinet?: BottleCabinet;
  private readonly crown = new THREE.Vector3();
  private rani: RaniLane | null = null;
  private bonusUntil = 0;
  private retryAt = 0;
  private bellAt = 0;
  private marketAt = 0;
  private ambientAt = 0;
  private swellAt = 0;
  private nandi: Nandi | null = null;
  private frame = 0;
  private disposed = false;
  private started = false;
  private active = false;
  private keys = new Set<string>();
  private resizeObserver: ResizeObserver;
  private cleanupEvents: (() => void)[] = [];
  private yaw = 0.10;
  private pitch = 0.15;
  private distance = 6.0;
  private architectureView = false;
  private lookPointer: number | null = null;
  private lastPointer = new THREE.Vector2();
  private desiredCamera = new THREE.Vector3();
  private focus = new THREE.Vector3();
  private cameraHeight = new SteadyCameraHeight();
  private cameraX = new CameraSpring();
  private cameraY = new CameraSpring();
  private cameraZ = new CameraSpring();
  private bridgeTrack = new CameraSpring();
  private steeredLeft = false;
  private steeredRight = false;
  private lookAhead = new LookAhead();
  private landingDip = new LandingDip();
  private gait = new GaitMotion();
  private post: PostPipeline | null = null;
  private baseFieldOfView = 56;
  private targetRotation = new THREE.Quaternion();
  private ray = new THREE.Ray();
  private box = new THREE.Box3();
  private hit = new THREE.Vector3();
  private snapshot = { ...initialGhatSnapshot };
  private previousTime = 0;
  private time = 0;
  private tickAt = 0;
  private fpsTime = 0;
  private fpsFrames = 0;
  private smoothFps = 60;
  private frameDuration = 16.67;
  private qualityAt = 0;
  private shadowFrame = 0;
  private quality: Quality = 'auto';
  private qualityScale = 1;
  private softwareRenderer = false;
  private warnedPointerLock = false;
  private walked = 0;
  private moving = false;
  private climbing = false;
  private lastVisited: GhatId | null = null;
  private waypoint: Destination | null = null;
  private cityRoute: CityRoute | null = null;
  private marker: THREE.Group;
  /** Never drawn: kept only so their shaders stay built (see initialize). */
  private readonly samples = new THREE.Group();
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private ride: ActiveRide | null = null;
  private readonly borrowedBoats = new Map<BoatActor, BoatBody>();
  private mount: ActiveMount | null = null;
  private foot = new FootMotion();
  private parkedBoat: BoatId | null = null;
  private animalSeat = new THREE.Vector3();
  private saddleHips = new THREE.Vector3();
  private riderSeat = new THREE.Vector3();
  private riderLast = new THREE.Vector3();
  private riderEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private boatFocus = false;
  private boatSeat = new THREE.Vector3();
  private readonly wheelLeft = new THREE.Vector3();
  private readonly wheelRight = new THREE.Vector3();
  private seatRotation = new THREE.Quaternion();
  private collisionCount = 0;
  private collisionMessageAt = 0;
  private lastTemple: string | null = null;
  private transferStage: 'walking' | 'sitting' | 'standing' | null = null;
  // River swimming: one reusable body, its pooled effects and the transitions in and out of it.
  private swim: SwimBody | null = null;
  private readonly swimmer = new SwimBody();
  private readonly swimHull = createBoatBody('swimmer', 'rowing', 0, 0, 0);
  private readonly splashes = new Splashes(1500);
  private readonly swimControl: SwimControl = { x: 0, z: 0, fast: false };
  private readonly swimAxis = { x: 0, y: 1, z: 0 };
  private readonly swimEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly swimRotation = new THREE.Quaternion();
  private readonly hipOffset = new THREE.Vector3();
  private readonly want = { x: 0, z: 0 };
  private readonly facingVector = new THREE.Vector3();
  private readonly seatPoint = new THREE.Vector3();
  private readonly climbPoint = new THREE.Vector3();
  private readonly climbKeys = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private readonly stillWater: WaterSurface = { time: 0, height: () => WATER_LEVEL };
  private leap: PendingLeap | null = null;
  private boatLeap: BoatLeap | null = null;
  private snack: ActiveSnack | null = null;
  private readonly handPoint = new THREE.Vector3();
  private readonly spoutPoint = new THREE.Vector3();
  private readonly pourPoint = new THREE.Vector3();
  private readonly pourDirection = new THREE.Vector3();
  private climb: BoatClimb | null = null;
  private swimBlend = 0;
  private airTime = 0;
  private underTime = 0;
  private stepCount = 0;
  private wakeTimer = 0;
  private bowTimer = 0;
  private bubbleTimer = 0;
  private dripTimer = 0;
  private wetLegs = 0;
  private wetBody = 0;
  private driftingBoat: string | null = null;
  private anchorAt = 0;
  private readonly notices = new Map<string, number>();
  // The Black Pearl: typed commands, the ship herself, and the ride aboard any ship.
  private readonly commands = new CommandBuffer();
  private readonly pearl: BlackPearl;
  private shipRide: ShipRide | null = null;
  /** The world's own clock, which runs slow while the Pearl rises. */
  private worldTime = 0;
  private readonly deckPoint: PathPoint = { x: 0, y: 0, z: 0 };
  private readonly deckAhead: PathPoint = { x: 0, y: 0, z: 0 };
  private readonly shotPosition = new THREE.Vector3();
  private readonly shotTarget = new THREE.Vector3();
  private pearlCut = 0;
  private readonly lookPoint = new THREE.Vector3();
  /** A fixed test camera (development hooks only), so look probes frame the same view before and after a change. */
  private debugShot: { from: THREE.Vector3; to: THREE.Vector3 } | null = null;
  private readonly floorAt = (x: number, z: number) => Math.max(riverBed(x, z), WATER_LEVEL);
  // Story modes: one figure in many costumes, high places to leap from, and a train over the Raj Ghat bridge.
  private readonly change: Transformation;
  private readonly perch: Perch;
  private readonly perchInput: PerchInput = { x: 0, z: 0, running: false };
  private perchCut = 0;
  /** The brass lamp in the lanes, and the carpet that comes out of it. */
  private readonly lamp: LampStory;
  private readonly carpetInput: CarpetInput = { throttle: 0, turn: 0, climb: 0 };
  private lampCut = 0;
  /** The bicycles parked in the lanes, and the one being ridden. */
  private readonly bike: BikeRide;
  private readonly bikeInput: BikeInput = { pedal: 0, brake: 0, steer: 0, sprint: false };
  /** The walker's solids with the parked bicycles added, rebuilt only when either list changes. */
  private walkBase: readonly Solid[] | null = null;
  private walkVersion = -1;
  private readonly walkMerged: Solid[] = [];
  private doorway: Doorway | null = null;
  /** Swirls and sparkles for the changes of costume, made on first use. */
  private magicPool: Magic | null = null;
  private music: StoryMusic | null = null;
  private musicContext: AudioContext | null = null;
  private leapMusicUntil = -1;
  /** "pearl" sent her back down: the captain becomes himself again once she has gone. */
  private homeAfterRecall = false;
  private peepal: PeepalTree | null = null;
  private peepalDetail = -1;
  private readonly trains = new TrainSchedule(0x7a11, -470, 670);
  private train: Train | null = null;
  private trainVoice: TrainVoice | null = null;
  private trainContext: AudioContext | null = null;
  private trainSoundAt = 0;
  private freightHorn = false;
  private trainShake = 0;
  /** The highest the feet have been since they last left the ground. */
  private fallPeak = 0;
  /** A fatal fall playing out: the body crumples, the screen goes dark, and the traveller wakes at the last safe spot. */
  private death: { time: number; yaw: number; roll: number } | null = null;
  private readonly deathEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly safeSpot = new THREE.Vector3(initialPosition.x, initialPosition.y + FOOT_OFFSET, initialPosition.z);
  private safeYaw = Math.PI;
  private safeAt = 0;
  /** How dark the screen is, 0..1. */
  private fade = 0;

  constructor(private host: HTMLElement, private callbacks: Callbacks) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // A filmic response curve. AgX rolls highlights off without the wash that
    // makes a bright riverfront look like faded paint.
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = GRADES.dawn.exposure;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Shadows are redrawn on a schedule in renderFrame. Left automatic, three
    // redraws them for every scene pass, including the ambient-occlusion pass.
    this.renderer.shadowMap.autoUpdate = false;
    // Nothing moves the scene itself; recomposing it each render would mark every object dirty.
    this.scene.matrixAutoUpdate = false;
    this.renderer.info.autoReset = false;
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    this.softwareRenderer = /swiftshader|llvmpipe|software|basic render/i.test(gpu);
    this.qualityScale = this.softwareRenderer ? 0.55 : 1;
    this.renderer.domElement.setAttribute('aria-label', 'Explore the Varanasi ghats, the Ganga and the sandbank. Drag to look around.');
    this.renderer.domElement.tabIndex = 0;
    host.appendChild(this.renderer.domElement);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.applyQuality();
    this.traveler.group.position.set(initialPosition.x, initialPosition.y + 0.016, initialPosition.z);
    this.foot.land(this.traveler.group.position.y);
    this.scene.add(this.traveler.group);
    this.scene.add(this.splashes.root);
    this.pearl = new BlackPearl({
      scene: this.scene, renderer: this.renderer, camera: this.camera, traveler: this.traveler, splashes: this.splashes,
      assets: () => this.world?.assets ?? null, fleet: () => this.world?.boats ?? null,
      prewarm: this.warm,
      sound: (kind, strength) => this.sound(kind, strength), message: text => this.callbacks.onMessage(text),
    });
    this.change = new Transformation({
      traveler: this.traveler, camera: this.camera, magic: () => this.magic(),
      sting: (id, strength) => this.sting(id, strength), sound: (kind, strength) => this.sound(kind, strength),
    });
    const landmarks = () => {
      if (!this.world) throw new Error('The riverfront is not built yet.');
      return this.world.landmarks;
    };
    this.perch = new Perch({
      traveler: this.traveler,
      get landmarks() { return landmarks(); },
      solids: (x, z) => this.world?.solidsAt(x, z) ?? [],
      boatAt: (x, z) => !!this.world?.boats?.physics.obstacleAt(x, z, 1.1),
      splashInto: fall => this.perchSplash(fall),
      touchDown: (fall, wet) => this.perchLanding(fall, wet),
      stand: (x, feet, z, yaw) => this.standAt(x, feet, z, yaw),
      message: (key, text) => this.notice(key, text, 3),
      sound: (kind, strength) => this.sound(kind, strength),
      sting: (id, strength) => this.sting(id, strength),
      time: () => this.waveTime(),
    });
    this.lamp = new LampStory({
      scene: this.scene,
      traveler: this.traveler,
      carpetMaps: () => this.world!.assets.materialMaps('carpet'),
      magic: () => this.magic(),
      spot: () => this.world?.galiLampSpot() ?? null,
      solids: (x, z) => this.world?.solidsAt(x, z) ?? [],
      // Shaders for the lamp, the carpet and the new costume are compiled before they are first seen.
      prewarm: this.warm,
      stand: (x, y, z, yaw) => this.standAt(x, y, z, yaw),
      home: () => {
        if (this.threads) this.lamp.cancel();
        this.change.begin(this.homeOutfit, 'home');
      },
      message: (key, text) => this.notice(key, text, 3),
      sound: (kind, strength) => this.sound(kind, strength),
      sting: (id, strength) => this.sting(id, strength),
      time: () => this.waveTime(),
    });
    this.bike = new BikeRide({
      scene: this.scene,
      traveler: this.traveler,
      spots: (z, range, out) => {
        if (this.world) return this.world.bikeSpotsNear(z, range, out);
        out.length = 0;
        return out;
      },
      solids: (x, z) => this.world?.solidsAt(x, z) ?? NO_SOLIDS,
      prewarm: this.warm,
      stand: (x, y, z, yaw) => this.standAt(x, y, z, yaw),
      message: (key, text) => this.notice(key, text, 3),
      sound: (kind, strength) => this.sound(kind, strength),
      time: () => this.waveTime(),
    });
    // The swimmer collides as a small, light hull of its own.
    this.swimHull.specs = { ...boatSpecs.rowing, mass: SWIMMER_MASS, length: SWIMMER_BEAM, beam: SWIMMER_BEAM };
    this.swimHull.anchored = false;
    this.swimmer.blocked = (x, z, feet) => {
      for (const solid of this.world?.solidsAt(x, z) ?? []) {
        if (feet + 1.72 > solid.minY && feet + 0.035 < solid.maxY && insideSolid(x, z, solid)) return true;
      }
      return false;
    };
    this.marker = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.4, 0.035, 6, 24),
      new THREE.MeshBasicMaterial({ color: '#efbc68', transparent: true, opacity: 0.85, depthTest: false }),
    );
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.023, 0.023, 1.5, 6),
      new THREE.MeshBasicMaterial({ color: '#edc58a', transparent: true, opacity: 0.6 }),
    );
    stem.position.y = -1.15;
    this.marker.add(ring, stem);
    this.marker.visible = false;
    this.scene.add(this.marker);
    if (!this.softwareRenderer) {
      try {
        this.post = new PostPipeline(this.renderer, this.scene, this.camera);
        this.post.setReducedMotion(this.reducedMotion);
      } catch (error) {
        console.warn('The camera stage could not start; drawing the scene directly.', error);
        this.post = null;
      }
    }
    this.bindEvents();
    this.applyQuality();
    this.updateCamera(1, true);
  }

  async initialize(): Promise<void> {
    const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    this.callbacks.onProgress('A river, a city, and a little room to wander');
    await nextFrame();
    if (this.disposed) return;
    this.world = new GhatWorld(this.scene, this.renderer);
    await this.world.build(this.callbacks.onProgress);
    await nextFrame();
    if (this.disposed) return;
    if (this.world.edges) this.world.edges.onSound = (kind, strength) => this.sound(kind, strength);
    this.world.onPotBreak = (x, y, z) => {
      this.splashes.emit('shards', x, y, z, 2);
      this.sound('clay', 1);
    };
    this.traveler.applyCloth(this.world.assets.materialMaps('linen'));
    this.applyQuality();
    this.world.updateBoats(0, this.traveler.group.position, null, { throttle: 0, steer: 0 }, this.reducedMotion);
    this.world.update(0, this.traveler.group.position, this.camera, this.reducedMotion);
    this.callbacks.onProgress('Letting the morning light in');
    await nextFrame();
    if (this.disposed) return;
    this.magic();
    // Samples of what is built on the way and let go again (a parked bicycle, a cup at a stall, the lamp in its
    // niche), kept for the whole walk, so neither the first one met nor any after it waits for its shaders.
    this.samples.add(bicycleSample(), createHeldModel('kulhad').group, new OilLamp().group);
    // Set first, so pieces that arrive while the first shaders build are built too.
    this.world.prewarm = this.warm;
    // Upload the camera stage's buffers before queuing the scene shaders. Otherwise a
    // synchronous WebGL upload can block the prologue until every shader finishes.
    this.warmFrame();
    this.warm(this.scene);
    this.warm(this.samples);
    // Build the opening cast and landing while the GPU compiles the riverfront.
    // Don't borrow the boat or start the film clock until Play.
    await nextFrame();
    if (this.disposed) return;
    this.director = new StoryCamera(this.scene, this.camera, this.traveler, this.world.assets, this.warm, this.callbacks.onSound);
    await nextFrame();
    if (this.disposed) return;
    this.world.ensureAround(LANDING.z, 0);
    await this.programsReady(10000);
    if (this.disposed) return;
    this.renderFrame(0.016);
    this.emitSnapshot();
    void this.world.loadProps();
    if (this.softwareRenderer) {
      this.callbacks.onMessage('Software graphics detected. Detail is reduced; enable browser hardware acceleration for a smoother riverfront walk.');
    }
    if (TEST_HOOKS) {
      window.__banaras = {
        getState: () => ({ ...this.snapshot }), getCharacter: () => this.traveler.group.name,
        getBoats: () => this.world?.boats?.debug ?? [],
        getBoatSimulation: () => ({
          time: this.world?.boats?.physics.waves.time ?? 0, seated: this.traveler.seatedAmount,
          transfer: this.transferStage, character: this.traveler.pose,
        }),
        getLandSimulation: () => ({
          grounded: this.foot.grounded, velocity: this.foot.velocity, character: this.traveler.pose,
          animals: this.world?.animals?.debug ?? [],
        }),
        getSwim: () => {
          const body = this.swimmer;
          return {
            mode: this.boatLeap ? 'boat-leap' : this.climb ? 'climb' : this.leap ? 'leap' : this.swim ? 'water' : 'land',
            stance: this.swim ? body.stance : null, stroke: this.swim ? body.stroke : null,
            x: body.x, y: body.y, z: body.z, vx: body.vx, vy: body.vy, vz: body.vz, pitch: body.pitch, depth: body.depth,
            headY: body.headY, surface: body.surface, splashes: this.splashes.live, wet: this.traveler.wetness,
            character: this.traveler.pose,
          };
        },
        getSnack: () => {
          const snack = this.snack;
          if (!snack) return null;
          return {
            phase: snack.session.phase, elapsed: snack.session.elapsed, taken: snack.session.taken,
            held: this.traveler.held, pose: { ...snack.session.pose },
            hand: this.traveler.handPosition(new THREE.Vector3()).toArray(), player: this.traveler.group.position.toArray(),
            spot: snack.spot.toArray(), facing: this.facing(), prop: snack.prop?.group.position.toArray() ?? null,
            counter: snack.counter.toArray(), splashes: this.splashes.live,
            stream: snack.stream?.visible ? { from: snack.stream.position.toArray(), length: snack.stream.scale.y } : null,
          };
        },
        getCamera: () => ({
          position: this.camera.position.toArray(), focus: this.focus.toArray(), steadyHeight: this.cameraHeight.height,
          worldOrigin: this.world?.root.position.toArray() ?? [0, 0, 0],
        }),
        getWorld: () => this.world?.debug ?? null,
        getPearl: () => ({
          ...this.pearl.debug, typed: this.commands.text(this.time), stage: this.shipRide?.stage ?? null,
          aboard: this.shipRide?.name ?? null, player: this.traveler.group.position.toArray(), prop: this.traveler.propHeld?.name ?? null,
        }),
        getStory: () => ({
          leg: this.threads?.leg?.id, shot: this.director?.film?.scene.shot,
          pickup: this.bag?.pickup, pickupTime: this.bag?.elapsed,
          cursor: this.director?.film?.playback.seconds, fight: this.shadow?.fight.view,
          perch: this.perch.debug, change: this.change.debug, lamp: this.lamp.debug, bike: this.bike.debug, outfit: this.traveler.outfit,
          doorway: this.doorway ? { time: this.doorway.time, up: this.doorway.up, moved: this.doorway.moved } : null,
          death: this.death ? { ...this.death } : null, fade: this.fade, fallPeak: this.fallPeak,
          safeSpot: this.safeSpot.toArray(), grounded: this.foot.grounded, swimming: this.swim !== null,
          player: this.traveler.group.position.toArray(), pose: this.traveler.pose,
          train: { ...this.trains.state, built: this.train !== null, visible: this.train?.group.visible ?? false, shake: this.trainShake },
          pursuit: this.car?.bridge ? { herd: this.car.herdX, wagon: this.car.wagonX, time: this.car.crossingTime,
            fractures: SHOULDERS.map(panel => this.car!.collapse(panel)) } : undefined,
          music: this.music?.theme ?? null, magic: this.magicPool?.active ?? 0, peepalDetail: this.peepalDetail,
          lane: this.snapshot.lane,
          sites: this.world ? {
            peepal: this.world.landmarks.peepalOrigin.toArray(), peepalStanding: this.world.landmarks.peepal !== null,
            ladder: [this.world.landmarks.bridge.ladderX, this.world.landmarks.bridge.ladderFootY, this.world.landmarks.bridge.ladderZ],
            trackZ: this.world.landmarks.bridge.trackZ, footwayZ: this.world.landmarks.bridge.footwayZ,
            lamp: { ...this.world.galiLampSpot() },
          } : null,
        }),
        placeAt: (x: number, z: number, yaw?: number) => this.placeAt(x, z, yaw),
        shoot: (from: number[] | null, to?: number[]) => {
          this.debugShot = from && to ? { from: new THREE.Vector3().fromArray(from), to: new THREE.Vector3().fromArray(to) } : null;
        },
        getBike: () => this.bike.debug,
        arrive: (id: GhatId) => this.arrive(id),
        hurryTrain: () => this.trains.hurry(),
        getSolids: (x: number, z: number, reach: number) => (this.world?.solidsAt(x, z) ?? [])
          .filter(solid => insideSolid(x, z, solid, reach)).map(solid => ({ ...solid })),
        getVisuals: () => ({
          quality: this.quality, qualityScale: this.qualityScale, software: this.softwareRenderer,
          shadows: this.renderer.shadowMap.enabled, post: this.post ? this.postDetail() : 'unavailable',
          exposure: this.renderer.toneMappingExposure, fieldOfView: this.camera.fov,
        }),
        setQuality: (quality: Quality) => this.setQuality(quality),
        setReflections: (on: boolean) => { this.reflections = on; },
        getReflection: () => {
          const world = this.world;
          if (!world) return null;
          const census = world.mirror.census(this.scene, mesh => {
            let branch: THREE.Object3D = mesh;
            let owner: THREE.Object3D = mesh;
            while (owner.parent && owner.parent !== this.scene && owner.parent !== world.root) {
              branch = owner;
              owner = owner.parent;
            }
            const kind = / - close architecture/.test(owner.name) ? 'ghat' : / - terrain/.test(owner.name) ? 'backdrop' : owner.name || owner.type;
            const part = branch === mesh ? `mesh:${(mesh.material as THREE.Material).name || (mesh.material as THREE.Material).type}` : branch.name || branch.type;
            return `${kind.slice(0, 24)} > ${part.slice(0, 32)}`;
          });
          return { ms: Math.round(this.reflectionMs * 100) / 100, ...world.mirror.drawn, census };
        },
        getPerformance: () => {
          let objects = 0; let meshes = 0; let visibleMeshes = 0; let casters = 0; let autoMatrices = 0;
          const breakdown: Record<string, number> = {};
          this.scene.traverse(item => {
            objects++;
            if (item.matrixAutoUpdate) autoMatrices++;
            if (item instanceof THREE.Mesh) meshes++;
          });
          this.scene.traverseVisible(item => {
            if (!(item instanceof THREE.Mesh)) return;
            visibleMeshes++;
            if (item.castShadow) casters++;
            let owner: THREE.Object3D = item;
            while (owner.parent && owner.parent !== this.scene && owner.parent !== this.world?.root) owner = owner.parent;
            const key = (owner.name || owner.type).slice(0, 28);
            breakdown[key] = (breakdown[key] ?? 0) + 1;
          });
          return {
            drawCalls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles,
            programs: this.renderer.info.programs?.length ?? 0, geometries: this.renderer.info.memory.geometries,
            textures: this.renderer.info.memory.textures, objects, meshes, visibleMeshes, casters, autoMatrices,
            fps: Math.round(this.smoothFps), qualityScale: this.qualityScale, breakdown,
            reflectionMs: Math.round(this.reflectionMs * 100) / 100,
          };
        },
      };
    }
  }

  private listen(target: EventTarget, name: string, handler: EventListener, options?: AddEventListenerOptions): void {
    target.addEventListener(name, handler, options);
    this.cleanupEvents.push(() => target.removeEventListener(name, handler, options));
  }

  private clearInput(): void {
    this.keys.clear();
    this.undertow?.release();
    this.lookPointer = null;
    this.gait.reset();
    this.lookAhead.reset();
    this.reportBoatAudio();
  }

  private bindEvents(): void {
    this.listen(window, 'keydown', event => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.code === 'Escape') {
        this.clearInput();
        if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
        return;
      }
      if (event.target instanceof HTMLElement && (event.target.matches('input, textarea, select') || event.target.isContentEditable)) return;
      if (!this.active || this.bag?.pickup || event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code === 'Equal' || event.code === 'Minus' || event.code === 'NumpadAdd' || event.code === 'NumpadSubtract') {
        event.preventDefault();
        const closer = event.code === 'Equal' || event.code === 'NumpadAdd';
        this.distance = THREE.MathUtils.clamp(this.distance + (closer ? -0.5 : 0.5), 2.2, 12);
        return;
      }
      // A word being typed ("pearl", "aladin") is kept from the controls, so its letters do not also strafe or interact.
      if (this.threads?.mode === 'navik') {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
        // A checkpoint clears steering and altitude until a fresh key press.
        if (event.repeat) return;
        this.setInput(event.code, true);
        if (event.code === 'KeyF') this.followThread();
        return;
      }
      if (!this.threads?.gate && this.commands.feed(event.key, this.time)) {
        this.emitSnapshot();
        return;
      }
      if (event.code === 'Enter' || event.code === 'NumpadEnter') {
        const word = this.commands.submit(this.time);
        if (word) {
          event.preventDefault();
          if (word === 'pearl') this.pearlCommand();
          if (word === 'aladin') this.aladinCommand();
        }
        this.emitSnapshot();
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
      this.setInput(event.code, true);
      if (!event.repeat) {
        if (event.code === 'KeyE') this.interact();
        if (event.code === 'KeyT') this.throwPearl();
        if (event.code === 'KeyR' && this.ride) this.pushOffSand();
        if (event.code === 'KeyR' && this.bike.active) this.ringBell();
        if (event.code === 'KeyQ' && this.threads) this.switchSky();
        if (event.code === 'KeyF' && this.threads) this.followThread();
        if (event.code === 'KeyF' && this.cityRoute) this.faceRoute();
        if (event.code === 'Backspace' && this.waypoint) {
          event.preventDefault();
          this.setWaypoint(null);
        }
        if (event.code === 'KeyG' && this.threads?.mode === 'story' && !this.snapshot.cinematic) this.callbacks.onShortcut('mission');
        if (event.code === 'Digit1') this.power('car');
        if (event.code === 'Digit2') this.power('ship');
        if (event.code === 'Digit3') this.power('carpet');
        if (event.code === 'Digit4') this.power('rickshaw');
        if (event.code === 'KeyR' && this.car) this.turnCar();
        if (event.code === 'KeyV' && this.ride) this.setBoatView(!this.boatFocus);
        if (event.code === 'KeyB' && this.snapshot.returnBoat) this.faceParkedBoat();
        if (event.code === 'KeyM' || event.code === 'KeyJ') this.callbacks.onShortcut('atlas');
        if (event.code === 'KeyH') this.callbacks.onShortcut('photo');
      }
    });
    this.listen(window, 'keyup', event => {
      if (event instanceof KeyboardEvent) this.setInput(event.code, false);
    });
    this.listen(window, 'blur', () => this.clearInput());
    this.listen(document, 'visibilitychange', () => {
      this.clearInput();
      this.syncAudio();
      this.previousTime = 0;
      if (document.hidden) {
        this.silenceTrain();
        cancelAnimationFrame(this.frame);
        this.frame = 0;
      } else if (!this.frame && this.started && !this.disposed) this.frame = requestAnimationFrame(this.animate);
    });
    this.listen(document, 'pointerlockchange', () => {
      this.clearInput();
      this.emitSnapshot();
    });
    this.listen(this.renderer.domElement, 'pointerdown', event => {
      if (!(event instanceof PointerEvent) || !this.active || this.bag?.pickup || event.button !== 0 || this.lookPointer !== null) return;
      this.lookPointer = event.pointerId;
      this.lastPointer.set(event.clientX, event.clientY);
      if (event.pointerType === 'mouse') this.requestLook();
      else this.renderer.domElement.setPointerCapture(event.pointerId);
    });
    this.listen(document, 'pointermove', event => {
      if (!(event instanceof PointerEvent) || !this.active || this.bag?.pickup) return;
      if (document.pointerLockElement === this.renderer.domElement) {
        this.yaw -= event.movementX * 0.0027;
        this.pitch = THREE.MathUtils.clamp(this.pitch + event.movementY * 0.0024, -0.28, 1.00);
      } else if (this.lookPointer === event.pointerId) {
        this.yaw -= (event.clientX - this.lastPointer.x) * 0.004;
        this.pitch = THREE.MathUtils.clamp(this.pitch + (event.clientY - this.lastPointer.y) * 0.004, -0.28, 1.00);
      }
      if (event.pointerId === this.lookPointer) this.lastPointer.set(event.clientX, event.clientY);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      this.listen(document, type, event => {
        if (event instanceof PointerEvent && event.pointerId === this.lookPointer) this.lookPointer = null;
      });
    }
    this.listen(this.renderer.domElement, 'wheel', event => {
      if (!(event instanceof WheelEvent) || !this.active) return;
      event.preventDefault();
      this.distance = THREE.MathUtils.clamp(this.distance + event.deltaY * 0.005, 2.2, 12);
    }, { passive: false });
    this.listen(this.renderer.domElement, 'contextmenu', event => event.preventDefault());
    this.listen(this.renderer.domElement, 'webglcontextlost', event => {
      event.preventDefault();
      this.clearInput();
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.callbacks.onError('The graphics connection was interrupted. Reload to reconnect to your GPU. Your saved ghat journal is safe.');
    });
  }

  showMenu(): void {
    this.setActive(false);
    this.director?.hide();
    if (this.threads?.gate || this.threads?.mode === 'navik') this.leaveRoute();
    this.started = false;
    this.syncAudio();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.music?.play(null, 0.3);
    this.silenceTrain();
  }

  startSession(entry: Entry): void {
    this.director?.hide();
    if (this.threads?.gate || this.threads?.mode === 'navik') this.leaveRoute();
    this.threads = entry.mode === 'walk' ? null : new ThreadGame(entry);
    this.ambientAt = this.time + 1.18;
    this.swellAt = this.time + 0.12;
    this.bonusUntil = 0;
    this.traveler.setStoryIdentity(!!this.threads);
    if (entry.mode === 'navik' && entry.intro) this.director!.beginArrival(this.world!.boats!);
    if (this.threads && !this.director?.arrival && !this.threadLights) {
      this.threadLights = new ThreadLights();
      this.scene.add(this.threadLights.group);
      this.warm(this.threadLights.group);
    }
    if (this.threadLights) this.threadLights.group.visible = !!this.threads && !this.director?.arrival;
    this.setAtmosphere(this.threads?.sky ?? 'dawn');
    this.lastVisited = null;
    this.walked = 0;
    this.waypoint = null;
    this.cityRoute = null;
    this.marker.visible = false;
    this.started = this.active = true;
    this.syncAudio();
    this.arrive(entry.mode === 'walk' ? entry.id : this.threads?.next?.id ?? 'assi');
    this.previousTime = 0;
    this.fpsFrames = this.fpsTime = 0;
    this.frameDuration = 16.67;
    if (!this.frame) this.frame = requestAnimationFrame(this.animate);
  }

  start(id: GhatId = 'assi'): boolean {
    if (this.threads?.mode === 'sprint' || this.threads?.gate) return false;
    if (this.ride || this.mount || this.shipRide || this.car) {
      this.callbacks.onMessage('Step ashore or dismount before starting another walk. You can still browse the atlas while riding.');
      return false;
    }
    this.started = true;
    this.active = true;
    this.syncAudio();
    if (this.cityRoute) this.setWaypoint(null);
    return this.arrive(id);
  }

  arrive(id: GhatId): boolean {
    if (this.threads?.gate && this.bike.active) return false;
    if (this.ride || this.mount || this.shipRide || this.car) {
      this.callbacks.onMessage(this.shipRide ? `Climb down from ${this.shipRide.name} before travelling to another ghat.`
        : 'Step ashore or dismount before travelling to another ghat.');
      return false;
    }
    const piece = this.threads?.at(id);
    const leg = this.threads?.leg;
    if (this.world) this.world.crossing = leg?.id === 'bridge';
    const errand = this.threads?.errand;
    const launch = errand === 'throw' || errand === 'swim' || errand === 'board';
    const shopping = errand === 'shop' || errand === 'return';
    const position = this.director?.arrival ? { ...LANDING, y: 0 }
      : launch ? errand === 'throw' ? { ...STEP_OUT } : { x: CAST.x, z: CAST.z, y: 0 }
      : shopping ? { ...PAVEMENT, y: 0 }
      : leg && piece ? { x: piece.x + (leg.id === 'lanes' ? 3.75 : 0), y: piece.y, z: piece.z - (leg.id === 'ghats' ? 7 : 0) }
        : piece ? approach(piece) : spawnAt(id);
    if (shopping || leg?.id === 'lanes' || leg?.id === 'ghats') position.y = landHeight(position.x, position.z);
    this.world?.ensureAround(position.z);
    this.endSnack(false);
    this.cancelWater();
    this.pearl.dismiss();
    this.perch.cancel();
    this.lamp.cancel();
    this.bike.cancel();
    this.doorway = null;
    this.change.snap(this.homeOutfit);
    this.homeAfterRecall = false;
    this.death = null;
    this.fade = 0;
    this.magicPool?.clear();
    this.commands.clear();
    this.traveler.group.position.set(position.x, position.y + 0.016, position.z);
    this.traveler.group.rotation.set(0, Math.PI, 0);
    this.yaw = 0.10;
    this.pitch = 0.15;
    this.distance = 6;
    if (piece) {
      this.yaw = launch || shopping ? -Math.PI / 2 : Math.atan2(position.x - piece.x, position.z - piece.z);
      this.traveler.group.rotation.y = this.yaw + Math.PI;
    }
    this.architectureView = false;
    this.boatFocus = false;
    this.traveler.setSeated(0);
    this.traveler.setSaddle(0);
    this.traveler.setAirborne(false);
    this.traveler.clearAction();
    this.traveler.setRig(null);
    this.traveler.setPack(true);
    this.traveler.group.visible = true;
    if (leg?.id === 'lanes' || leg?.id === 'road' || leg?.id === 'ghats') {
      const run = this.threads!;
      this.bag = new RelicBag(this.world!.assets, run.relic !== 'none', run.relic === 'bottle' ? run.bottle : undefined);
      this.traveler.carryBag(this.bag.group);
    }
    this.foot.land(this.traveler.group.position.y);
    this.fallPeak = this.traveler.group.position.y;
    this.safeSpot.copy(this.traveler.group.position);
    this.safeYaw = this.traveler.group.rotation.y;
    this.tendParkedBoat(true);
    this.parkedBoat = null;
    this.lastTemple = null;
    this.resize();
    this.clearInput();
    this.moving = this.climbing = false;
    if (leg?.id === 'shadow') {
      this.shadow = new AssiShadow(this.scene, this.world!.assets, this.traveler, this.world!.boats!.physics.waves,
        this.splashes, this.magic(), (kind, strength = 1) => this.callbacks.onSound?.(kind, strength));
    } else if (leg?.id === 'lanes') {
      this.distance = 3.75;
      this.rani = new RaniLane(this.world!.assets);
      this.scene.add(this.rani.group);
      this.rani.draw(0, this.traveler.group.position, this.threads!.relic === 'sword', 'establish', this.reducedMotion);
      this.warm(this.rani.group);
    } else if (shopping) {
      const kite = new StreetCar(this.world!.assets, SHOP.z, 'car');
      if (kite.direction !== 1) kite.turnAround();
      this.scene.add(kite.group);
      this.world!.edges?.enterRoad(kite, true);
      this.parkKite(kite);
      if (errand === 'return') this.aimAtErrand();
    } else if (launch) {
      const kite = new StreetCar(this.world!.assets, CAST.z, 'car');
      if (kite.direction !== 1) kite.turnAround();
      this.scene.add(kite.group);
      this.parkedKite = kite;
      NayaDrive.park(kite);
      if (errand !== 'throw') {
        const { x, z, yaw } = MOORING;
        this.pearl.launch(x, z, yaw, true);
        this.world!.boats!.update(this.traveler.group.position, null, this.reducedMotion);
        if (errand === 'board') {
          const at = this.errandView()!;
          this.swimmer.floatAt(at.x - 2, at.z, Math.PI / 2, this.water().height(at.x - 2, at.z));
          this.enterWater();
          this.poseSwimmer(0, this.swimmer, false);
        }
        this.aimAtErrand();
      } else this.pearl.command(true, false, this.threads!.bottle);
    } else if (errand === 'park') {
      this.launchRoute(navikGate(this.threads!.course[29], 29)!);
    } else if (this.threads?.gate && !this.director?.arrival) this.launchRoute(this.threads.gate);
    if (this.threads && !this.director?.arrival) this.threadLights?.update(this.threads, this.traveler.group.position, 0);
    this.updateCamera(1, true);
    this.world?.updateBoats(0, this.traveler.group.position, null, { throttle: 0, steer: 0 }, this.reducedMotion);
    this.world?.update(this.worldTime, this.traveler.group.position, this.camera, this.reducedMotion);
    this.emitSnapshot();
    return true;
  }

  private launchRoute(gate: Gate): void {
    const world = this.world!;
    const boats = world.boats!;
    const start = launchPoint(gate);
    if (this.threads?.errand === 'park') start.z = SHOP.z - 48;
    const { x, z, yaw } = start;
    const player = this.traveler.group;
    world.ensureAround(z);
    player.position.set(x, gate.vehicle === 'bike' ? groundAt(x, z) : 0, z);
    player.rotation.set(0, yaw, 0);
    this.yaw = yaw - Math.PI;
    this.pitch = 0.24;
    this.gait.reset();
    this.lookAhead.reset();
    if (gate.vehicle === 'car') {
      this.car = new StreetCar(world.assets, z, this.threads?.drive ?? 'car', gate.site === 'Malviya Bridge');
      if (this.car.bridge) {
        this.bridgeTrack.set(0);
        this.freightHorn = false;
        this.steeredLeft = this.steeredRight = false;
        world.bridgeCar = this.car;
        this.nandi = new Nandi(world.assets);
        this.scene.add(this.nandi.group);
        this.nandi.draw(this.car, this.camera, this.worldTime);
        this.warm(this.nandi.group);
      }
      if (!this.car.bridge && this.car.direction !== 1) this.car.turnAround();
      this.scene.add(this.car.group);
      this.distance = 7;
      this.alignCar();
    } else if (gate.vehicle === 'carpet') {
      this.lamp.launch(x, gate.y, z, yaw);
      this.distance = 7.3;
      this.pitch = 0.17;
    } else if (gate.vehicle === 'bike') {
      this.bike.startRide(x, player.position.y, z, yaw);
      this.distance = 4.6;
    } else if (gate.vehicle === 'boat') {
      const actor = boats.getBoat('assi-motor');
      const dock = actor.body.dock!;
      Object.assign(actor.body, createBoatBody(dock.id, 'motor', x, z, yaw, dock));
      actor.playerAtWheel = true;
      actor.body.anchored = false;
      this.ride = { actor, dock, phase: 'sailing', phaseTime: 0, transfer: null, initialDistance: 0, initialCollisions: 0, lastHeading: yaw };
      this.collisionCount = 0;
      this.distance = 8.1;
      boats.update(player.position, dock.id, this.reducedMotion);
      this.updateRide(0);
    } else {
      const run = this.threads!;
      this.pearl.launch(x, z, yaw, run.leg?.id === 'ship');
      const actor = boats.getBoat(PEARL_ID);
      if (run.leg?.id === 'ship') this.startVoyage(actor);
      boats.update(player.position, PEARL_ID, this.reducedMotion);
      this.boardShip({ actor, deck: PEARL_DECK, side: 1 }, true);
      this.updateShipRide(0);
    }
  }

  private startVoyage(actor: BoatActor, count = this.threads!.count): void {
    const run = this.threads!;
    const { assets, boats } = this.world!;
    this.undertow = new Whirlpool(this.scene, actor.body, run.course, count, boats!.physics.waves, boats!, assets);
    actor.lift = this.undertow.lift;
    this.traveler.setLayer(Whirlpool.layer, true);
    for (const root of [actor.group, this.threadLights!.group]) {
      root.traverse(part => part.layers.enable(Whirlpool.layer));
    }
  }

  private putAwayBag(): void {
    this.traveler.carryBag();
    this.bag?.dispose();
    this.bag = undefined;
  }

  private leaveRoute(): void {
    this.retryAt = 0;
    this.prayer = 0;
    this.putAwayBag();
    this.cabinet?.dispose();
    this.cabinet = undefined;
    this.deckFlight = null;
    this.nayaDrive?.finish();
    this.nayaDrive = null;
    this.rani?.dispose();
    this.rani = null;
    if (this.parkedKite) {
      this.parkedKite.dispose();
      this.parkedKite = null;
      this.world?.edges?.enterRoad(null);
    }
    this.shadow?.dispose();
    this.shadow = null;
    this.undertow?.dispose();
    this.undertow = null;
    this.traveler.setLayer(Whirlpool.layer, false);
    if (this.threads?.mode === 'navik') {
      this.lamp.cancel();
      this.traveler.clearAction();
      this.cancelWater();
      for (const [actor, mooring] of this.borrowedBoats) {
        actor.playerAtWheel = false;
        Object.assign(actor.body, mooring);
      }
      this.borrowedBoats.clear();
      this.ride = this.parkedBoat = this.driftingBoat = this.transferStage = null;
      this.traveler.setSeated(0);
      this.traveler.setRig(null);
      this.reportBoatAudio();
    }
    if (this.ride?.actor.playerAtWheel) {
      const { actor } = this.ride;
      const dock = actor.body.dock!;
      actor.playerAtWheel = false;
      Object.assign(actor.body, createBoatBody(dock.id, dock.kind, dock.x, dock.z, BOAT_HEADING_AT_DOCK, dock));
      this.ride = null;
      this.traveler.setSeated(0);
      this.traveler.setRig(null);
      this.traveler.clearAction();
      this.reportBoatAudio();
    }
    if (this.shipRide) this.endShipRide(this.shipRide);
    this.pearl.dismiss();
    this.bike.cancel();
    if (this.car?.bridge) {
      this.nandi?.dispose();
      this.nandi = null;
      this.world!.bridgeCar = null;
      this.silenceTrain();
      this.car.dispose();
      this.car = null;
      this.traveler.setRig(null);
      this.traveler.setSeated(0);
      this.traveler.setPack(true);
      this.traveler.group.visible = true;
    } else this.exitCar();
    this.clearInput();
  }

  retryLeg(): void {
    const run = this.threads;
    if (run?.mode !== 'navik' || run.complete) return;
    this.leaveRoute();
    this.arrive(run.next!.id);
    this.previousTime = 0;
  }

  private restartApproach(): void {
    const forward = this.keys.has('KeyW');
    const up = !this.lamp.flying && this.keys.has('ArrowUp');
    this.retryLeg();
    if (forward) this.setInput('KeyW', true);
    if (up) this.setInput('ArrowUp', true);
  }

  ringBell(): void {
    if (!this.active || !this.bike.ring()) return;
    if (this.threads?.gate?.vehicle === 'bike') this.updateThreads(0, true);
    this.emitSnapshot();
  }

  private syncAudio(): void {
    const playing = this.active || !!this.cabinet || !!this.director?.film && !this.filmPaused;
    this.callbacks.onAudioPause(document.hidden || !this.started || !playing);
  }

  private riverAmbience(): void {
    if (this.time < this.ambientAt && this.time < this.swellAt) return;
    const film = this.director?.film;
    const arrival = !!this.director?.arrival;
    if (this.car?.bridge || this.lamp.flying || this.swim?.submerged || (this.undertow?.lift.y ?? 0) < -2
      || this.pearl.cutscene || film && !arrival && !this.shipRide && !this.shadow && film.scene.shot !== 'cast') return;
    const level = film?.scene.line ? 0.58 : 1;
    if (this.time >= this.swellAt) {
      this.swellAt = this.time + 1.34 + Math.random() * 0.49;
      const { x, z } = this.traveler.group.position;
      const water = arrival || this.shipRide || this.ride || this.swim || this.shadow
        ? 1 : 1 - THREE.MathUtils.smoothstep(Math.abs(x - shoreX(z) - RIVER_EDGE), 3, 26);
      if (water > 0) this.callbacks.onSound?.('waves', level * water * (this.shadow ? 0.62 : 1.2));
    }
    if (this.time < this.ambientAt) return;
    this.ambientAt = this.time + 4.34 + Math.random() * 0.85;
    if (this.world?.daylight && !this.shadow && !this.deckFlight && film?.scene.shot !== 'undertow') {
      this.callbacks.onSound?.('birds', level);
    }
    if (!film && !this.shadow && !this.car && !this.shipRide && !this.swim && this.threads?.leg?.id !== 'road') {
      this.sound('distantBell');
    }
  }

  setActive(active: boolean): void {
    if (this.active === active) return;
    if (active && this.cabinet) {
      this.cabinet.dispose();
      this.cabinet = undefined;
    }
    this.active = active;
    this.previousTime = 0;
    this.clearInput();
    this.syncAudio();
    if (!active) {
      this.silenceTrain();
      this.updateMusic();
    }
    if (!active && document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
    if (this.started) this.emitSnapshot();
  }

  isInputDown(code: string): boolean {
    return this.keys.has(code);
  }

  setInput(code: string, down: boolean): void {
    if (down && this.bag?.pickup) return;
    const changed = this.keys.has(code) !== (down && this.active);
    if (down && this.active) this.keys.add(code);
    else this.keys.delete(code);
    if (code === 'ArrowDown' && !down) this.undertow?.release();
    if (changed && down && this.active && this.car?.bridge) {
      if (code === 'KeyA' || code === 'ArrowLeft') this.steeredLeft = true;
      if (code === 'KeyD' || code === 'ArrowRight') this.steeredRight = true;
    }
    if (changed && down && this.active && code === 'Space') this.spacePressed();
    if (changed && down && this.active && code === 'KeyB' && this.shadow) this.shadow.strike();
    if (changed && down && this.active && this.threads?.mode === 'navik' && (code === 'KeyX' || code === 'KeyT')) {
      this.useRelic(code === 'KeyT');
    }
    if (changed && down && this.active && (code === 'ShiftLeft' || code === 'ShiftRight') && this.car?.armJump()) {
      this.sound('armJump');
      this.emitSnapshot();
    }
    this.reportBoatAudio();
    if (changed && (this.ride || this.mount || this.shipRide)) this.emitSnapshot();
  }

  /** A key named on a story panel or prompt, pressed from the interface instead of the keyboard. */
  press(key: string): void {
    if (!this.active) return;
    if (key === 'Space') this.spacePressed();
    else if (key === 'T') this.throwPearl();
    else if (key === 'E') this.interact();
    else if (key === 'R') this.ringBell();
  }

  /** Space jumps on foot, leaps into the river from its edge or a boat, and dives or pushes off in the water. */
  private spacePressed(): void {
    if (this.shadow || this.car || this.threads?.gate || this.prayer > 0) return;
    // On the carpet Space climbs, and on a bicycle it brakes; taking the lamp or putting it back plays out on its own.
    if (this.death || this.change.cutscene || this.lamp.riding || this.lamp.cutscene || this.bike.active || this.doorway) return;
    if (this.perch.active) {
      this.perch.space();
      this.emitSnapshot();
      return;
    }
    if (this.climb || this.leap || this.boatLeap || this.mount || this.snack?.session.scripted || this.pearl.cutscene) return;
    if (this.shipRide) {
      if (this.shipRide.stage === 'helm') this.diveFromShip(this.shipRide);
      return;
    }
    if (this.ride) {
      if (this.ride.phase === 'sailing' && !this.ride.transfer) this.leapFromBoat(this.ride);
      return;
    }
    if (this.swim) {
      if (this.swim.stance === 'swimming' && !this.swim.duckDive()) this.notice('shallow-dive', 'Too shallow to duck under here - swim out a little further first.');
      else if (this.swim.stance === 'wading') this.swim.push();
      return;
    }
    if (this.leapIntoRiver()) return;
    if (this.foot.jump()) {
      this.traveler.setAirborne(true, this.foot.velocity);
      this.emitSnapshot();
    }
  }

  private disembarkPath() {
    if (!this.active || this.ride?.phase !== 'sailing' || !this.world) return null;
    const input = this.boatInput();
    if (input.throttle || input.steer) return null;
    const access = boatAccess(this.ride.actor.body);
    if (!access || !this.world.canLand(access.landing)) return null;
    const end = access.landing.clone().add(new THREE.Vector3(access.region === 'sand' ? 0.85 : -0.85, 0, 0));
    end.y = landHeight(end.x, end.z) + FOOT_OFFSET;
    const shorePath = shoreWalkPath(access.landing, end, this.world.solidsAt(end.x, end.z));
    return shorePath ? { access, shorePath } : null;
  }

  interact(): void {
    if (!this.active || !this.world?.boats || this.threads?.gate) return;
    if (this.car) { this.exitCar(); return; }
    if (this.threads?.mode === 'sprint') {
      this.notice('sprint', 'B2: This one is on foot. Follow the compass and match the sky to each diamond.', 2);
      return;
    }
    if (this.death || this.change.cutscene || this.doorway) return;
    if (this.lamp.riding || this.lamp.cutscene) {
      this.lamp.interact(true);
      this.emitSnapshot();
      return;
    }
    if (this.bike.active) {
      this.bike.interact(false);
      this.emitSnapshot();
      return;
    }
    if (this.perch.active) {
      this.perch.interact();
      this.emitSnapshot();
      return;
    }
    if (this.climb || this.leap || this.boatLeap || this.snack?.session.scripted || this.pearl.cutscene) return;
    if (this.shipRide) {
      if (this.shipRide.stage === 'helm') this.leaveHelm(this.shipRide);
      return;
    }
    if (this.swim) {
      const ladder = this.shipLadder(this.swim);
      if (ladder) this.boardShip(ladder);
      else this.climbAboard(this.swim);
      return;
    }
    if (this.mount) {
      if (this.mount.phase !== 'riding') return;
      const path = this.dismountPath();
      if (!path) {
        this.callbacks.onMessage('Slow to a stop on open sand and release the steering before dismounting.');
        return;
      }
      this.mount.transfer = new AnimalTransfer(false, path, this.mount.actor.body.kind);
      this.mount.phase = 'dismounting';
      this.mount.phaseTime = 0;
      if (this.mount.actor.body.kind === 'camel') this.sound('groan', 0.9);
      this.clearInput();
      this.emitSnapshot();
      return;
    }
    if (this.ride) {
      if (this.ride.phase !== 'sailing') return;
      const landing = this.disembarkPath();
      if (!landing) {
        this.callbacks.onMessage('Coast to a stop near clear steps or beach gently on the opposite sandbank to walk ashore.');
        return;
      }
      if (!this.foot.grounded) {
        this.callbacks.onMessage('Land on your feet before boarding or mounting.');
        return;
      }
      this.ride.actor.group.updateMatrixWorld(true);
      this.ride.transfer = new BoatTransfer(false, this.ride.dock.kind, landing.access, landing.shorePath, this.ride.actor.group.matrixWorld,
        this.ride.actor.playerAtWheel);
      this.ride.phase = 'disembarking';
      this.ride.phaseTime = 0;
      this.boatFocus = false;
      this.ride.actor.body.anchored = true;
      this.ride.actor.body.throttle = 0;
      this.clearInput();
      this.emitSnapshot();
      return;
    }
    const player = this.traveler.group.position;
    const site = this.foot.grounded ? this.perch.near(player.x, player.y - FOOT_OFFSET, player.z) : null;
    if (site) {
      this.climbPerch(site);
      return;
    }
    // The brass lamp in its lane niche: taken, or put back.
    if (this.foot.grounded && (!this.threads || this.threads.unlocked('carpet')) && this.lamp.interact(!this.pearl.holding && !this.snack)) {
      this.gait.reset();
      this.lookAhead.reset();
      this.moving = this.climbing = false;
      this.emitSnapshot();
      return;
    }
    // A bicycle on its stand, got on from its left; the bottle or the lamp is put away first.
    if (this.foot.grounded && this.bike.interact(!this.snack && !this.change.active)) {
      this.gait.reset();
      this.lookAhead.reset();
      this.moving = this.climbing = false;
      this.emitSnapshot();
      return;
    }
    if (this.enterDoor()) return;
    const near = this.world.boats.near(this.traveler.group.position);
    if (near) {
      this.boardDock(this.world.boats.getBoat(near.id));
    } else {
      const { x, z } = this.traveler.group.position;
      const animal = this.world.animals?.near(this.traveler.group.position);
      if (animal) this.mountAnimal(animal);
      else if (landRegion(x, z) === 'sand') this.callbacks.onMessage('Walk up to a saddled horse or camel near the shade canopies. Your boat stays moored where you left it; look for its ring on the map.');
      else this.callbacks.onInteract(ghatAt(z).id, this.world.placeNear(x, z));
    }
  }

  private borrowBoat(actor: BoatActor) {
    if (this.threads?.mode !== 'navik') return;
    if (!this.borrowedBoats.has(actor)) this.borrowedBoats.set(actor, { ...actor.body });
    actor.playerAtWheel = actor.body.kind === 'motor';
    this.yaw = actor.body.yaw + Math.PI;
  }

  private boardDock(actor: BoatActor) {
    const dock = actor.body.dock;
    if (!dock || !this.world) return;
    const access = boatAccess(actor.body);
    const shorePath = access && this.world.canLand(access.landing)
      ? shoreWalkPath(this.traveler.group.position, access.landing, this.world.solidsAt(access.landing.x, access.landing.z)) : null;
    if (!access || !shorePath) {
      this.callbacks.onMessage('Walk around to the clear end of the gangway before boarding.');
      return;
    }
    this.borrowBoat(actor);
    actor.group.updateMatrixWorld(true);
    this.ride = {
      actor, dock, phase: 'boarding', phaseTime: 0,
      transfer: new BoatTransfer(true, dock.kind, access, shorePath, actor.group.matrixWorld, actor.playerAtWheel),
      initialDistance: actor.body.travelled, initialCollisions: actor.body.collisions, lastHeading: actor.body.yaw,
    };
    this.collisionCount = actor.body.collisions;
    this.boatFocus = false;
    this.architectureView = false;
    this.distance = 8.4;
    this.pitch = 0.26;
    this.clearInput();
    this.parkedBoat = null;
    this.traveler.setAirborne(false);
    this.resize();
    if (!actor.playerAtWheel) this.callbacks.onMessage(`${dock.boatman} is ready. Release to glide; drag to look around.`);
    this.emitSnapshot();
  }

  /** Orders from the chai stall beside you: walk up to the counter, watch it poured or served, then drink or eat it. */
  order(item: StallItem): boolean {
    const offer = STALL_OFFERS[item];
    if (!this.world || !offer) return false;
    if (this.snack) {
      this.callbacks.onMessage(`Finish your ${this.snack.session.offer.name.toLowerCase()} first.`);
      return false;
    }
    if (this.ride || this.mount || this.swim || this.leap || this.climb || this.boatLeap || this.shipRide || this.pearl.cutscene || !this.foot.grounded
      || this.perch.active || this.change.cutscene || this.death || this.lamp.riding || this.lamp.cutscene || this.bike.active || this.doorway) return false;
    const player = this.traveler.group.position;
    const place = this.world.placeNear(player.x, player.z);
    const ghat = place ? getGhat(place.ghat) : null;
    if (!place || !ghat || place.kind !== 'chai' || !stallMenu(ghat.index).includes(item)) {
      this.callbacks.onMessage('Walk up to a chai stall to order.');
      return false;
    }
    // The stall stands 1 m inland of its place marker; the chaiwala faces the river across the counter.
    // The traveler stands so the holding hand reaches the cup or plate in front of him.
    const stallX = place.x - 1;
    const counterY = landHeight(stallX, place.z) + CHAI_STALL.top + 0.002;
    const handOff = offer.drink ? CHAI_STALL.counter : CHAI_STALL.plate;
    const counter = new THREE.Vector3(stallX + handOff.x, counterY, place.z + handOff.z);
    const spot = new THREE.Vector3(counter.x + STALL_REACH, 0, counter.z - STALL_HAND_OFFSET);
    spot.y = landHeight(spot.x, spot.z) + FOOT_OFFSET;
    const vendor = stallVendor(ghat.index);
    const path = shoreWalkPath(player.clone(), spot, this.world.solidsAt(spot.x, spot.z));
    if (!path) {
      this.callbacks.onMessage(`Walk round to the front of ${vendor}'s stall to order.`);
      return false;
    }
    let stream: THREE.Mesh | null = null;
    if (offer.drink) {
      stream = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0045, 1, 7, 1, true).translate(0, -0.5, 0),
        new THREE.MeshStandardMaterial({ color: '#a8743f', roughness: 0.3 }));
      stream.name = 'Stream of chai';
      stream.visible = false;
      this.scene.add(stream);
    }
    this.snack = {
      session: new SnackSession(offer), ghat: place.ghat, vendor, path, leg: 1, spot, face: -Math.PI / 2, counter,
      prop: null, plate: null, stream, walkTime: 0, steamAt: 0, streamAt: 0, pourSoundAt: 0,
    };
    this.clearInput();
    this.callbacks.onMessage(`"Ek ${offer.name.toLowerCase()}, bhaiya!" ${vendor} ${offer.serve}. \u20b9${offer.price}.`);
    this.emitSnapshot();
    return true;
  }

  private animalInput(): AnimalInput {
    // A camel that is still getting up cannot be ridden off yet.
    if (!this.active || this.mount?.phase !== 'riding' || this.mount.stage === 'rise') return idleAnimalInput;
    return {
      forward: Number(this.keys.has('ArrowUp') || this.keys.has('KeyW')) - Number(this.keys.has('ArrowDown') || this.keys.has('KeyS')),
      steer: Number(this.keys.has('ArrowRight') || this.keys.has('KeyD')) - Number(this.keys.has('ArrowLeft') || this.keys.has('KeyA')),
      running: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'), brake: this.keys.has('Space'),
    };
  }

  private mountAnimal(near: NearbyAnimal): void {
    const fleet = this.world?.animals;
    if (!fleet) return;
    const actor = fleet.get(near.id);
    const solids = fleet.solidsNear(actor.body.z, actor.body.id);
    const point = animalMountPoint(actor.body, this.traveler.group.position, solids);
    const path = point ? shoreWalkPath(this.traveler.group.position, point, fleet.solidsNear(actor.body.z)) : null;
    if (!path) { this.callbacks.onMessage('Walk around to an open side of the saddle before mounting.'); return; }
    fleet.ensure(actor);
    this.mount = {
      actor, phase: 'mounting', phaseTime: 0, transfer: new AnimalTransfer(true, path, actor.body.kind),
      initialDistance: actor.body.travelled, lastHeading: actor.body.yaw, stage: 'walk',
    };
    // A camel grumbles as it is asked to kneel; a horse blows out through its nose.
    this.sound(actor.body.kind === 'camel' ? 'groan' : 'snort', actor.body.kind === 'camel' ? 1 : 0.6);
    this.clearInput();
    this.traveler.setSeated(0);
    this.traveler.setAirborne(false);
    this.distance = actor.body.kind === 'camel' ? 8.8 : 7.6;
    this.pitch = 0.20;
    this.architectureView = false;
    this.yaw = actor.body.yaw + Math.PI + 0.15;
    this.resize();
    this.callbacks.onMessage(`${near.name} is ready. Drag to look around. Stop on open sand to dismount.`);
    this.emitSnapshot();
  }

  private dismountPath(): THREE.Vector3[] | null {
    const mount = this.mount;
    const fleet = this.world?.animals;
    if (!this.active || mount?.phase !== 'riding' || !fleet || Math.abs(mount.actor.body.speed) > 0.25) return null;
    const input = this.animalInput();
    if (input.forward || input.steer) return null;
    const body = mount.actor.body;
    const solids = fleet.solidsNear(body.z, body.id);
    for (const side of [-1, 1]) {
      const from = { x: body.x + side * Math.cos(body.yaw) * 3, z: body.z - side * Math.sin(body.yaw) * 3 };
      const point = animalMountPoint(body, from, solids);
      if (!point) continue;
      const outward = Math.sign((point.x - body.x) * Math.cos(body.yaw) - (point.z - body.z) * Math.sin(body.yaw));
      const end = point.clone().add(new THREE.Vector3(outward * Math.cos(body.yaw) * 0.65, 0, -outward * Math.sin(body.yaw) * 0.65));
      end.y = landHeight(end.x, end.z) + FOOT_OFFSET;
      if (!isDryLand(end.x, end.z, 0.36)) continue;
      const path = shoreWalkPath(point, end, fleet.solidsNear(body.z));
      if (path) return path;
    }
    return null;
  }

  private updateMount(dt: number): void {
    const mount = this.mount;
    const rig = mount?.actor.rig;
    if (!mount || !rig) return;
    const step = this.active ? dt : 0;
    const body = mount.actor.body;
    const player = this.traveler.group;
    const transfer = mount.transfer;
    // A camel has to fold all the way down before anyone climbs on or off it.
    const waiting = !!transfer && !rig.couched
      && (mount.phase === 'mounting' ? mount.phaseTime >= transfer.walkTime : mount.phaseTime <= 0);
    mount.phaseTime = waiting ? mount.phase === 'mounting' ? transfer!.walkTime : 0 : mount.phaseTime + step;
    this.yaw += blendAngle(mount.lastHeading, body.yaw, 1) - mount.lastHeading;
    mount.lastHeading = body.yaw;
    rig.saddlePose(this.animalSeat);
    rig.saddlePose(this.saddleHips, true);
    this.climbing = this.moving = false;
    let saddle = 1;
    let heading = body.yaw;
    let stage: MountStage | null = null;
    if (transfer) {
      const pose = transfer.sample(mount.phaseTime, this.animalSeat);
      this.riderLast.copy(player.position);
      player.position.copy(pose.position);
      saddle = pose.saddle;
      stage = waiting ? 'couch' : pose.stage;
      if (pose.climbing) {
        const toward = Math.atan2(this.animalSeat.x - pose.ground.x, this.animalSeat.z - pose.ground.z);
        heading = blendAngle(toward, body.yaw, pose.face);
        // Lead with the leg nearer the animal's head so the other one swings over the rump.
        this.traveler.setAction(pose.pose, pose.poseTo, pose.mix, pose.weight, Math.sin(body.yaw - toward) > 0);
        // Weight hanging in one stirrup rolls a horse's saddle toward the rider.
        const side = Math.sign((pose.ground.x - body.x) * Math.cos(body.yaw) - (pose.ground.z - body.z) * Math.sin(body.yaw));
        const hanging = pose.stage === 'spring' || pose.stage === 'swing' ? 1 : pose.stage === 'stirrup' ? 0.5 : 0;
        rig.setRiderPull(body.kind === 'horse' ? side * hanging : 0);
      } else {
        this.traveler.clearAction();
        rig.setRiderPull(0);
        if (pose.walking && this.riderLast.distanceToSquared(player.position) > 0.000001) {
          heading = Math.atan2(player.position.x - this.riderLast.x, player.position.z - this.riderLast.z);
        }
      }
      this.moving = this.active && pose.walking;
      if (pose.finished) {
        if (mount.phase === 'mounting') {
          mount.phase = 'riding';
          mount.phaseTime = 0;
          mount.transfer = null;
          saddle = 1;
          stage = body.kind === 'camel' ? 'rise' : null;
          this.traveler.clearAction();
          if (body.kind === 'camel') this.sound('groan', 0.8);
        } else {
          this.mount = null;
          rig.setRiderPull(0);
          this.traveler.clearAction();
          this.traveler.setSaddle(0);
          this.foot.land(player.position.y);
          this.distance = 6;
          this.clearInput();
          this.callbacks.onMessage(`${body.name} will rest here. Walk back to your boat or meet another animal.`);
          this.emitSnapshot();
          this.traveler.update(step, 0, false, this.world?.boats?.physics.waves.time ?? 0);
          return;
        }
      }
    } else if (body.kind === 'camel' && !rig.standing) {
      stage = 'rise';
    }
    mount.stage = stage;
    this.traveler.setSaddle(saddle);
    // Seated, the hips ride the saddle and the rider leans back against a camel's lurch, pivoting at the hips.
    this.riderEuler.set(rig.pitch * 0.4 * saddle, heading, 0);
    this.targetRotation.setFromEuler(this.riderEuler);
    if (mount.transfer) player.quaternion.slerp(this.targetRotation, 1 - Math.exp(-10 * step));
    else player.quaternion.copy(this.targetRotation);
    if (saddle > 0) {
      this.hipOffset.set(0, 0.82, 0).applyQuaternion(player.quaternion);
      this.riderSeat.copy(this.saddleHips).sub(this.hipOffset).sub(this.animalSeat);
      if (mount.transfer) player.position.addScaledVector(this.riderSeat, saddle);
      else player.position.copy(this.animalSeat).add(this.riderSeat);
    }
    this.traveler.update(step, this.moving ? 0.7 : 0, false, this.world?.boats?.physics.waves.time ?? 0);
  }

  pushOffSand(): void {
    if (!this.ride || this.ride.phase !== 'sailing') return;
    if (this.ride.actor.body.grounding < 0.45) {
      this.callbacks.onMessage('Your boat is already afloat. Steer toward open water.');
      return;
    }
    this.ride.actor.body.pushOff = 4;
    this.callbacks.onMessage('Pushing the boat gently back off the sand. You will regain steering in deeper water.');
  }

  setBoatView(close: boolean): void {
    if (!this.ride) return;
    this.boatFocus = close;
    this.architectureView = false;
    const rowing = this.ride.dock.kind === 'rowing';
    this.yaw = this.ride.actor.body.yaw + (close ? rowing ? Math.PI - 0.28 : 0.3 : Math.PI + 0.32);
    this.distance = close ? 2.45 : 8.4;
    this.pitch = close ? 0.12 : 0.26;
    this.clearInput();
    this.resize();
  }

  faceParkedBoat(): void {
    if (!this.active || !this.parkedBoat || !this.world?.boats) return;
    const boat = this.world.boats.getBoat(this.parkedBoat).body;
    const player = this.traveler.group.position;
    this.yaw = Math.atan2(boat.x - player.x, boat.z - player.z) + Math.PI;
    this.pitch = 0.18;
    this.architectureView = false;
    this.clearInput();
    this.emitSnapshot();
  }

  private boatInput(): BoatInput {
    const helm = this.shipRide?.stage === 'helm';
    if (!this.active || this.undertow?.caught || (this.ride?.phase !== 'sailing' && !helm) || this.boatLeap) return { throttle: 0, steer: 0 };
    return {
      throttle: Number(this.keys.has('ArrowUp') || this.keys.has('KeyW')) - Number(this.keys.has('KeyS') || (!this.undertow && this.keys.has('ArrowDown'))) * 0.6,
      steer: Number(this.keys.has('ArrowRight') || this.keys.has('KeyD')) - Number(this.keys.has('ArrowLeft') || this.keys.has('KeyA')),
    };
  }

  private reportBoatAudio(): void {
    if (this.director?.arrival && this.director.film && !this.filmPaused && !document.hidden) {
      this.callbacks.onBoatAudio(this.director.arrival.audio());
      return;
    }
    if (this.nayaDrive && !this.filmPaused && !document.hidden) {
      this.callbacks.onBoatAudio(this.nayaDrive.audio());
      return;
    }
    if (this.car) {
      const car = this.car;
      const film = this.director?.film;
      const rolling = !!film && !this.filmPaused && (car.bridge || film.scene.shot === 'ignition' && film.playback.progress >= 0.65);
      const powered = (this.active || rolling) && !document.hidden && !car.tipped && !car.crossingLost;
      const throttle = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.keys.has('KeyS') || this.keys.has('ArrowDown');
      const load = car.carried || car.jump === 'fall' ? 0 : car.jump === 'transfer' ? 1 : rolling ? 0.32 : Number(throttle);
      const speed = car.carried ? Math.abs(car.speed - car.trainSpeed) + 10 * car.slip : Math.abs(car.speed);
      this.callbacks.onBoatAudio({
        kind: powered ? car.kind : null, throttle: powered && !this.keys.has('Space') ? load : 0,
        speed: powered ? speed : 0, stroke: powered ? car.slip : 0, impact: this.active ? car.impact : 0,
        steer: powered ? car.steer : 0, fall: powered ? Math.min(1, car.fallingSpeed / 18) : 0,
      });
      return;
    }
    const input = this.boatInput();
    const ship = this.shipRide?.stage === 'helm' ? this.shipRide.actor.body : null;
    const sailing = ship?.id === PEARL_ID && !document.hidden && (this.active || !!this.director?.film && !this.filmPaused);
    const body = this.ride?.actor.body ?? ship;
    const submerged = (this.undertow?.lift.y ?? 0) < -3;
    this.callbacks.onBoatAudio({
      kind: this.ride?.dock.kind ?? (ship && ship.id !== PEARL_ID ? 'motor' : null),
      canvas: sailing ? submerged ? 0 : this.undertow?.view?.power ?? Math.abs(ship.throttle) : undefined,
      submerged: sailing && submerged,
      throttle: this.ride?.dock.kind === 'rowing' ? Math.min(1, Math.abs(input.throttle) + Math.abs(input.steer) * 0.4) : Math.abs(input.throttle),
      speed: body && this.active ? boatSpeed(body) : 0,
      stroke: body?.stroke ?? 0,
      steer: body?.steer,
      impact: this.active ? body?.impact ?? 0 : 0,
    });
  }

  private updateRide(dt: number): void {
    const ride = this.ride;
    if (!ride || !this.world?.boats) return;
    const player = this.traveler.group;
    const body = ride.actor.body;
    ride.phaseTime += this.active ? dt : 0;
    this.yaw += blendAngle(ride.lastHeading, body.yaw, 1) - ride.lastHeading;
    ride.lastHeading = body.yaw;
    this.world.boats.passengerPose(ride.actor, this.boatSeat, this.seatRotation);
    this.moving = this.climbing = false;
    if (ride.transfer) {
      const pose = ride.transfer.sample(ride.phaseTime, ride.actor.group.matrixWorld);
      this.transferStage = pose.stage;
      player.position.copy(pose.position);
      this.targetRotation.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, pose.heading);
      if (pose.seated > 0) this.targetRotation.slerp(this.seatRotation, pose.seated);
      player.quaternion.slerp(this.targetRotation, 1 - Math.exp(-10 * (this.active ? dt : 0)));
      this.traveler.setSeated(pose.seated);
      this.moving = this.active && pose.walking;
      if (pose.finished) {
        if (ride.phase === 'boarding') {
          ride.phase = 'sailing';
          ride.phaseTime = 0;
          ride.transfer = null;
          this.transferStage = null;
          player.position.copy(this.boatSeat);
          player.quaternion.copy(this.seatRotation);
          this.traveler.setSeated(1);
          body.anchored = false;
        } else {
          player.position.copy(ride.transfer.shoreEnd);
          this.ride = null;
          this.transferStage = null;
          this.boatFocus = false;
          this.distance = 6;
          this.parkedBoat = ride.actor.body.dock?.id ?? null;
          ride.actor.playerAtWheel = false;
          this.traveler.setRig(null);
          this.foot.land(player.position.y);
          this.clearInput();
          this.callbacks.onMessage(`${landRegion(player.position.x, player.position.z) === 'sand' ? 'On the sandbank. Meet the horses and camels near the canopies.' : 'Back on the steps.'} ${ride.dock.boatman} will stay with the moored boat.`);
          this.emitSnapshot();
        }
      }
    } else {
      player.position.copy(this.boatSeat);
      player.quaternion.copy(this.seatRotation);
      this.traveler.setSeated(1);
    }
    const wheel = ride.actor.wheel;
    if (ride.actor.playerAtWheel && wheel && !ride.transfer) {
      this.wheelLeft.set(-0.205, 0, 0).applyQuaternion(wheel.quaternion).add(wheel.position).sub(PASSENGER_SEAT);
      this.wheelRight.set(0.205, 0, 0).applyQuaternion(wheel.quaternion).add(wheel.position).sub(PASSENGER_SEAT);
      this.traveler.seatedReach(this.wheelLeft, this.wheelRight, 0.09, -0.06);
    }
    this.traveler.update(this.active ? dt : 0, this.moving ? 0.65 : 0, false, this.world.boats.physics.waves.time);
    if (body.collisions > this.collisionCount) {
      this.collisionCount = body.collisions;
      if (this.time - this.collisionMessageAt > 3) {
        this.collisionMessageAt = this.time;
        this.callbacks.onMessage('Hull contact - let the boat settle, then steer clear.');
      }
    }
    this.reportBoatAudio();
  }

  requestLook(): void {
    if (!this.active || document.pointerLockElement === this.renderer.domElement) return;
    if (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches) return;
    const warn = () => {
      if (this.warnedPointerLock) return;
      this.warnedPointerLock = true;
      this.callbacks.onMessage('Mouse capture is unavailable. Hold and drag the world to look around; all walking controls still work.');
    };
    if (!this.renderer.domElement.requestPointerLock) { warn(); return; }
    try {
      const promise = this.renderer.domElement.requestPointerLock();
      if (promise) promise.catch(warn);
    } catch (error) {
      console.warn('Mouse capture was unavailable:', error);
      warn();
    }
  }

  setAtmosphere(atmosphere: Atmosphere): void {
    if (this.threads && atmosphere !== this.threads.sky) return;
    const leg = this.threads?.leg?.id;
    this.lightScene(leg === 'ship' ? 'day' : leg === 'flight' || leg === 'shadow' ? 'evening' : atmosphere);
  }

  private lightScene(atmosphere: Atmosphere): void {
    this.world?.setAtmosphere(atmosphere);
    this.post?.setAtmosphere(atmosphere);
    this.renderer.toneMappingExposure = GRADES[atmosphere].exposure;
  }

  switchSky(): void {
    const game = this.threads;
    if (!game || game.leg || game.drive || !this.active || this.snapshot.cinematic || game.complete) return;
    game.sky = game.sky === 'dawn' ? 'evening' : 'dawn';
    this.setAtmosphere(game.sky);
    this.renderer.shadowMap.needsUpdate = true;
    this.sound('whoosh', 0.65);
    this.emitSnapshot();
  }

  private get onOwnFeet(): boolean {
    return this.foot.grounded && !this.ride && !this.mount && !this.swim && !this.leap && !this.boatLeap
      && !this.climb && !this.shipRide && !this.car && !this.bike.active && !this.perch.active && !this.lamp.riding
      && !this.lamp.cutscene && !this.change.active && !this.doorway && !this.death && !this.snack && !this.pearl.cutscene && !this.bag?.pickup;
  }

  private get freeToTravel(): boolean { return this.active && this.onOwnFeet; }
  private get homeOutfit(): OutfitId { return this.threads?.outfit ?? 'traveler'; }

  get canDress(): boolean {
    if (this.threads?.mode === 'navik') return !this.shadow;
    return !!this.threads?.gate || this.threads?.mode === 'story' && this.onOwnFeet && this.pearl.phase === 'none' && !this.lamp.holding && !this.homeAfterRecall;
  }

  equip(id: OutfitId): void {
    if (!this.canDress || !this.threads?.equip(id)) return;
    this.change.snap(id);
    this.renderer.shadowMap.needsUpdate = true;
    this.emitSnapshot();
    const { x, z } = this.traveler.group.position;
    this.callbacks.onWeave(this.threads.view(x, z));
  }

  setFilm(scene: Scene | null, playback?: Playback): void {
    if (scene?.shot === 'surface' && !this.deckFlight) {
      if (!this.shipRide) {
        // A replay or a 70-diamond save has no live ship. Rebuild the last eye, not the whole voyage.
        const gate = WHIRLPOOL_GATES[1];
        const { x, z } = this.threads!.course[gate];
        this.lamp.cancel();
        this.change.snap('captain');
        this.lightScene('day');
        this.world!.ensureAround(z);
        this.traveler.group.position.set(x, 0, z);
        this.pearl.launch(x, z, 0, true);
        const actor = this.world!.boats!.getBoat(PEARL_ID);
        this.startVoyage(actor, gate);
        this.boardShip({ actor, deck: PEARL_DECK, side: 1 }, true);
      }
      const rug = this.lamp.layOnDeck(this.pearl.frame!);
      this.deckFlight = new DeckFlight(this.undertow!, rug, this.traveler, this.magic(),
        (kind, gain) => this.callbacks.onSound?.(kind, gain));
      this.deckFlight.sail('surface', 0);
      this.world!.boats!.update(this.traveler.group.position, PEARL_ID, this.reducedMotion);
      this.updateShipRide(0);
    } else if (this.deckFlight && (!scene || scene.shot === 'establish')) {
      this.director?.cut(null);
      this.leaveRoute();
      this.setAtmosphere(this.threads!.sky);
      this.arrive(this.threads!.next!.id);
    }
    this.director?.cut(scene, playback);
    this.filmPaused = false;
    this.syncAudio();
    if ((scene?.shot === 'depart' || scene?.shot === 'drift') && this.parkedKite && this.world) {
      if (!this.nayaDrive) {
        this.pearl.stow();
        this.nayaDrive = new NayaDrive(this.parkedKite, this.traveler, this.splashes,
          (kind, strength) => this.callbacks.onSound?.(kind, strength));
      }
      const road = scene.shot === 'depart';
      this.world.edges?.enterRoad(road ? this.parkedKite : null, road);
      this.world.ensureAround(road ? SHOP.z : CAST.z);
      this.nayaDrive.sample(scene.shot, 0, 0);
    } else if (this.nayaDrive) {
      this.nayaDrive.finish();
      this.nayaDrive = null;
      this.world?.edges?.enterRoad(null);
      this.world?.ensureAround(CAST.z);
      this.standAt(STEP_OUT.x, STEP_OUT.y, STEP_OUT.z, Math.PI / 2);
      this.safeSpot.copy(this.traveler.group.position);
      this.safeYaw = Math.PI / 2;
      this.yaw = -Math.PI / 2;
      this.pitch = 0.17;
      this.distance = 4.4;
      this.bag?.unpack();
      this.pearl.command(true, false, this.threads?.bottle);
      this.reportBoatAudio();
    }
    if (this.threadLights) this.threadLights.group.visible = !!this.threads && !this.shadow && !this.director?.arrival &&
      !this.threads.errand && this.threads.leg?.id !== 'bridge' && !this.deckFlight &&
      (!scene || scene.shot === 'route' || this.threads.leg?.id === 'flight');
    if (scene?.shot === 'lantern') this.world?.ensureAround(SHOP.z);
    if (this.started) this.updateCamera(0, true);
  }

  pauseFilm(paused: boolean) {
    this.filmPaused = paused;
    this.syncAudio();
    if (paused) this.silenceTrain();
    this.reportBoatAudio();
    this.updateMusic();
  }

  setShowcase(panel: 'mission' | 'outfits' | null): void {
    const mode = this.canDress ? panel : null;
    if (mode === this.showcase) return;
    this.showcase = mode;
    this.showcaseAt = this.time;
    if (mode) this.magicPool?.clear();
    this.frameShowcase();
    this.updateCamera(0, true);
  }

  private boatAtSteps(): BoatActor | null {
    const fleet = this.world?.boats;
    if (!fleet || !this.onOwnFeet) return null;
    const player = this.traveler.group.position;
    const near = fleet.near(player);
    if (near) return fleet.getBoat(near.id);
    // The bottle is thrown a few steps back from the gangway.
    if (Math.hypot(player.x - CAST.x, player.z - CAST.z) > 2.5) return null;
    const launch = fleet.getBoat('naya-motor');
    const access = launch.body.anchored && boatAccess(launch.body);
    return access && access.landing.distanceTo(player) < 8.5 ? launch : null;
  }

  private errandView(): ErrandView | null {
    const action = this.threads?.errand;
    if (!action) return null;
    const player = this.traveler.group.position;
    const near = (spot: { x: number; z: number }, radius: number) =>
      this.onOwnFeet && Math.hypot(spot.x - player.x, spot.z - player.z) <= radius
      && Math.abs(player.y - landHeight(spot.x, spot.z)) < 1.1;
    let target: { x: number; z: number };
    let ready: boolean;
    switch (action) {
      case 'sword':
        target = BLADE;
        ready = near(target, 2.1);
        break;
      case 'park':
        target = PAVEMENT;
        ready = !!this.car && Math.abs(this.car.z - SHOP.z) < 3.3 && Math.abs(this.car.speed) < 1.4;
        break;
      case 'shop':
        target = player.x < SHOP.x && Math.abs(player.z - SHOP.z) > 1 ? PAVEMENT : COUNTER;
        ready = player.x > SHOP.x + 0.42 && player.x < COUNTER.x && near(COUNTER, 1.42);
        break;
      case 'return':
        target = KERB;
        ready = near(target, 1.32);
        break;
      case 'throw':
        target = CAST;
        ready = near(CAST, 2.25) && this.pearl.holding;
        break;
      case 'swim':
      case 'board': {
        const actor = this.world!.boats!.actors.get(PEARL_ID);
        const foot = PEARL_DECK.ladder[0];
        const side = actor && player.x > actor.body.x ? 1 : -1;
        target = actor ? this.shipFrame(actor).localToWorld(this.climbPoint.set(side * foot.x, foot.y, foot.z)) : MOORING;
        target = { x: target.x, z: target.z };
        const ride = this.ride;
        ready = !!actor && this.pearl.afloat && !this.shipRide && !this.boatLeap && (ride
          ? ride.phase === 'sailing' && action === 'board' && Math.hypot(ride.actor.body.x - target.x, ride.actor.body.z - target.z) < 6.5
          : this.swim ? action === 'board' && this.shipLadder(this.swim)?.actor === actor || !!this.climbableBoat(this.swim)
          : !!this.boatAtSteps());
        break;
      }
    }
    const visiting = action === 'shop' || action === 'return';
    if (visiting && Math.abs(player.z - MANDIR.z) < 2.5 && player.x > SHOP.x - 1.25) {
      target = { x: PAVEMENT.x, z: MANDIR.z };
    }
    const darshan = visiting && near({ x: MANDIR.x + 1.4, z: MANDIR.z }, 1.32);
    return { action, x: target.x, z: target.z, ready, darshan, praying: this.prayer > 0 };
  }

  private aimAtErrand(): void {
    const target = this.errandView() ?? this.threads!.next!;
    const { x, z } = this.traveler.group.position;
    this.yaw = this.threads?.errand === 'throw' && Math.abs(x - CAST.x) < 1 ? -Math.PI / 2 : Math.atan2(x - target.x, z - target.z);
    this.pitch = 0.15;
    this.lookAhead.reset();
  }

  private checkpoint(film = false, lost?: Bottle): void {
    if (film) this.setActive(false);
    this.threadLights?.update(this.threads!, this.traveler.group.position, this.worldTime);
    this.emitSnapshot();
    this.callbacks.onWeave(this.snapshot.threads!, lost);
    if (film) this.callbacks.onShortcut('chapter');
  }

  private parkKite(kite: StreetCar): void {
    this.car = null;
    this.parkedKite = kite;
    this.bellAt = this.worldTime + 0.9;
    this.marketAt = this.worldTime + 0.3;
    kite.recover();
    kite.z = SHOP.z;
    kite.offset = 1.85;
    kite.pose(0, true);
    this.clearInput();
    this.traveler.setRig(null);
    this.traveler.setSeated(0);
    this.traveler.setPack(true);
    this.traveler.group.visible = true;
    this.distance = 3.2;
    this.pitch = 0.12;
    this.yaw = -Math.PI / 2;
    this.standAt(PAVEMENT.x, landHeight(PAVEMENT.x, SHOP.z) + FOOT_OFFSET, SHOP.z, Math.PI / 2);
    this.safeSpot.copy(this.traveler.group.position);
    this.safeYaw = Math.PI / 2;
    this.updateCamera(0, true);
  }

  buyBottle(kind: Bottle): void {
    if (!this.cabinet || !this.bag || !this.threads?.finishErrand('shop', kind)) return;
    this.bag.take(kind);
    this.callbacks.onSound?.('clink', 0.73);
    this.aimAtErrand();
    this.updateCamera(0, true);
    this.checkpoint();
  }

  private useRelic(throwing: boolean): void {
    const errand = this.errandView();
    const run = this.threads!;
    if (!errand || this.prayer > 0 || throwing !== (errand.action === 'throw')) return;
    if (errand.darshan) {
      this.prayer = 4.8;
      if (this.pearl.holding) this.pearl.stow();
      this.clearInput();
      this.traveler.group.rotation.y = Math.PI / 2;
      this.sound('temple', 0.9);
      this.bellAt = this.worldTime + 5;
      this.emitSnapshot();
      return;
    }
    if (!errand.ready) return;
    switch (errand.action) {
      case 'sword':
        run.finishErrand('sword');
        this.clearInput();
        this.bag!.take();
        this.sound('steel', 0.84);
        this.magic().burst(this.traveler.handPosition(this.climbPoint), 19, '#ffd284');
        this.yaw = Math.PI / 2;
        break;
      case 'park':
        run.finishErrand('park');
        this.parkKite(this.car!);
        this.sound('door');
        break;
      case 'shop':
        this.cabinet = new BottleCabinet(this.world!.assets);
        this.setActive(false);
        this.callbacks.onShortcut('counter');
        return;
      case 'return':
        run.finishErrand('return');
        this.clearInput();
        this.sound('door');
        break;
      case 'throw':
        this.yaw = -Math.PI / 2;
        this.clearInput();
        this.pearl.throwBottle(Math.PI / 2, true, MOORING);
        this.emitSnapshot();
        return;
      case 'swim':
      case 'board': {
        if (this.ride) {
          const actor = this.world!.boats!.getBoat(PEARL_ID);
          this.boardShip({ actor, deck: PEARL_DECK, side: this.ride.actor.body.x > actor.body.x ? 1 : -1 });
          return;
        }
        const ladder = this.swim && this.shipLadder(this.swim);
        if (ladder?.actor.body.id === PEARL_ID) this.boardShip(ladder);
        else if (this.swim) this.climbAboard(this.swim);
        else {
          const boat = this.boatAtSteps();
          if (boat) this.boardDock(boat);
        }
        return;
      }
    }
    this.checkpoint(errand.action === 'park' || errand.action === 'return');
  }

  // Leave the other half of the live scene clear for the briefing or wardrobe.
  private frameShowcase(): void {
    if (!this.showcase) { this.camera.clearViewOffset(); return; }
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    const stacked = w <= 600 || (w <= 760 && h > 540);
    this.camera.setViewOffset(w, h, stacked ? 0 : -Math.min(w * 0.24, 308), stacked ? h * 0.275 : 0, w, h);
  }

  followThread(): void {
    if (this.threads?.mode === 'navik' && this.active) {
      if (this.pearl.cutscene || this.bag?.pickup || this.prayer > 0 || this.shipRide && this.shipRide.stage !== 'helm') return;
      if (this.ride && this.pearl.afloat) {
        this.yaw = this.ride.actor.body.yaw + Math.PI;
        this.updateCamera(0, true);
      } else if (this.car || this.threads.gate || this.shadow || !this.freeToTravel && !(this.swim && this.pearl.afloat)) this.retryLeg();
      else {
        this.aimAtErrand();
        this.updateCamera(0, true);
        this.emitSnapshot();
      }
      return;
    }
    if (this.threads?.drive && this.active) {
      this.startSession({ mode: 'drive', vehicle: this.threads.drive });
      return;
    }
    if (this.threads?.gate && this.active) {
      this.leaveRoute();
      this.arrive(this.threads.gate.id);
      this.sound('whoosh');
      return;
    }
    const { x, z } = this.traveler.group.position;
    const target = this.threads?.nearest(x, z);
    if (!target || !this.active) return;
    if (!this.freeToTravel) {
      this.notice('guide', 'B2: Step back onto dry ground with your hands free to follow me.', 2);
      return;
    }
    if (this.threads?.mode === 'story' && needsGate(x, z, target)) {
      this.arrive(target.id);
      this.sound('whoosh');
      this.fade = this.reducedMotion ? 0 : 0.55;
    } else {
      this.yaw = Math.atan2(x - target.x, z - target.z);
      this.pitch = 0.15;
      this.architectureView = false;
      this.lookAhead.reset();
      this.updateCamera(0, true);
      this.emitSnapshot();
    }
  }

  private powerAvailable(power: Power): boolean {
    if (this.threads?.gate) return false;
    if (!this.threads || this.threads.unlocked(power)) return true;
    const { count, name } = POWERS[power];
    this.notice(power, this.threads.mode === 'sprint' ? 'B2: No summons on a sprint. Run for the next diamond.'
      : name + ' unlocks at ' + count + (count === 1 ? ' piece.' : ' pieces.'), 2);
    return false;
  }

  power(power: Power): void {
    if (!this.active || !this.world || !this.powerAvailable(power)) return;
    if (this.car) { if (power === this.car.kind) this.exitCar(); return; }
    if (power === 'ship') { this.pearlCommand(); return; }
    if (power === 'carpet') {
      if (this.lamp.phase === 'held') {
        this.lamp.stow();
        this.emitSnapshot();
      } else this.aladinCommand();
      return;
    }
    if (!this.freeToTravel || this.pearl.phase !== 'none' || this.lamp.holding) {
      this.notice('car-busy', 'B2: Come back to land and put your other powers away first.', 2);
      return;
    }
    this.clearInput();
    this.car = new StreetCar(this.world.assets, this.traveler.group.position.z, power);
    this.scene.add(this.car.group);
    this.distance = 7;
    this.pitch = 0.24;
    this.architectureView = false;
    this.alignCar();
    this.sound('horn', 0.45);
  }

  turnCar(): void {
    if (!this.car || !this.active) return;
    if (this.car.tipped) {
      this.car.recover();
      this.clearInput();
      this.yaw = this.car.heading - Math.PI;
      this.updateCar(0);
      this.updateCamera(0, true);
      this.emitSnapshot();
      return;
    }
    if (this.threads?.gate) return;
    this.car.turnAround();
    this.alignCar();
  }

  private alignCar(): void {
    if (!this.car || !this.world) return;
    if (!this.car.bridge) {
      const run = this.threads;
      const boards = run?.drive ? run.course : run?.leg?.id === 'road'
        ? run.course.filter((p, i) => p.site === 'Ring Road' && i % 2 === 0).map(p => ({ z: p.z - 14 })) : undefined;
      this.world.edges?.enterRoad(this.car, !!run?.gate || run?.leg?.id === 'road', boards);
    }
    this.traveler.setPack(false);
    this.yaw = this.car.heading - Math.PI;
    this.lookAhead.reset();
    this.moving = this.climbing = false;
    this.updateCar(0);
    this.world.ensureAround(this.car.z);
    this.updateCamera(0, true);
    this.emitSnapshot();
  }

  private updateCar(dt: number): void {
    const car = this.car;
    if (!car) return;
    const previousTime = car.crossingTime;
    const film = this.director?.film;
    if (car.bridge && film) {
      const { progress } = film.playback;
      const shot = film.scene.shot;
      car.rollIn(shot === 'route' ? -2 * (1 - progress) * (1 + progress ** 2)
        : (shot === 'establish' ? -6 : -4) + 2 * progress);
    } else if (car.crossingTime < 0) car.rollIn(0);
    const heading = car.heading;
    const tipped = car.tipped;
    const jump = car.jump;
    const jumpTime = car.jumpTime;
    const river = car.bridge ? this.world?.boats?.physics.waves : undefined;
    const herd = car.herdX;
    const edges = car.bridge ? null : this.world?.edges;
    const down = (key: string, arrow: string) => Number(this.keys.has(key) || this.keys.has(arrow));
    const throttle = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown');
    // The Kite eases into the marked lay-by even at full throttle. Reverse
    // stays available and the player must still leave the car and walk in.
    const toShop = SHOP.z - car.z;
    const stopping = this.threads?.leg?.id === 'road' && this.threads.relic === 'sword' && throttle >= 0
      && toShop > -3 && toShop <= car.speed ** 2 / (2 * car.spec.brake) + Math.max(0.45, car.speed * dt);
    const braking = this.keys.has('Space') || stopping;
    car.advance(dt, throttle, down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft'), braking, edges ?? undefined, river);
    if (dt && car.crossingLost && car.jumpTime >= 1.55) {
      this.restartApproach();
      return;
    }
    if (car.bridge) this.bridgeTrack.update(car.offset, dt, 14);
    const drift = car.jump === 'aboard' ? car.slip : 0;
    const footBrake = car.carried ? drift > 0.2 : braking || throttle * car.speed < 0;
    const reach = Math.min(1, drift * 2);
    car.handbrake.rotation.x = -0.96 * drift;
    car.pose(dt, footBrake);
    car.seatDriver(this.traveler, reach, footBrake ? -1 : car.carried ? 0 : car.jump === 'transfer' ? 1 : Math.abs(throttle), dt);
    if (drift > 0.28 && !this.reducedMotion && Math.floor(car.jumpTime * 18) !== Math.floor(jumpTime * 18)) {
      for (const side of [-1, 1]) {
        const tyre = car.rearWheel(side);
        const p = tyre.getWorldPosition(this.climbPoint);
        this.splashes.emit('skid', p.x, p.y - tyre.position.y + 0.02, p.z, drift * 0.48, 1, side * 0.48);
      }
    }
    if (car.bridge && (this.active || film && !this.filmPaused) && car.herdX > SPAN.east + 6 && !car.crossingLost
      && car.crossingTime > previousTime && Math.floor(previousTime * 3) !== Math.floor(car.crossingTime * 3)) {
      const gap = Math.max(0, car.herdX - car.x);
      const nearLens = Math.abs(car.herdX - this.camera.position.x);
      const distance = Math.min(gap, nearLens + 5);
      this.callbacks.onSound?.('herd', (film ? 0.68 : 1) * (0.36 + 1.14 / (1 + (distance / 82) ** 1.55)));
    }
    if (car.bridge && dt && herd !== car.herdX) {
      for (const shoulder of SHOULDERS) {
        const snap = shoulder.east + CRACK.reach;
        if (herd > snap && car.herdX <= snap) {
          this.sound('groan', 0.85);
          this.sound('crunch');
        }
      }
    }
    if (jump !== car.jump) {
      if (car.jump === 'soar') {
        this.sound('whoosh');
        if (!this.reducedMotion) this.magic().burst(car.group.position, 38, THREAD_COLORS.dawn);
      } else if (car.jump === 'aboard') {
        this.sound('thump', 1.4);
        this.sound('rail', 1.1);
        this.sound('handbrake', 0.92);
      } else if (car.jump === 'switch') this.sound('rail', 0.65);
      else if (car.jump === 'transfer') this.sound('whoosh', 0.86);
      else if (car.jump === 'land') {
        this.sound('rail', 0.82);
        this.sound('thump', 1.08);
      } else if (car.jump === 'tunnel') {
        for (const code of ['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight', 'Space']) this.keys.delete(code);
      } else if (car.jump === 'wreck') {
        if (car.solidImpact) {
          this.sound('steel', 0.88);
          this.splashes.emit('shards', car.x - 1.28, car.surface + 0.6, car.z, 1.6);
        } else this.splashes.emit('sand', car.x, car.surface, car.z);
        this.sound('wreck', 1.1);
        this.sound('thump', 1.25);
      } else if (car.jump === 'caught') {
        this.sound('wreck');
        this.sound('thump', 1.05);
        this.sound('snort', 1.4);
      } else if (car.jump === 'fall') this.sound('rumble', 0.74);
      else if (car.jump === 'splash') {
        river?.addWake(car.x, car.z, 0.11);
        this.splashes.carPlunge(car.x, river?.height(car.x, car.z) ?? WATER_LEVEL, car.z, car.lateral / Math.max(1, car.speed));
        this.sound('splash', 1.6);
      }
    } else if (river && jump === 'splash' && Math.floor(car.jumpTime * 9) > Math.floor(jumpTime * 9)) {
      const side = Math.floor(car.jumpTime * 9) % 2 ? 1 : -1;
      const x = car.x + 0.38 + side * Math.cos(car.heading) * 0.88, z = car.z + side * 0.88;
      const strength = 0.38 + Math.exp(-1.25 * car.jumpTime);
      river.addWake(x, z, 0.063 * strength);
      this.splashes.emit('churn', x, river.height(x, z), z, strength);
    }
    this.traveler.update(dt, 0, false, this.worldTime);
    if (jump === 'aboard' || car.jump === 'aboard') this.traveler.gripHandbrake(reach, car.handbrake.rotation.x);
    if (this.threads?.drive) this.threads.broken = edges?.brokenBoards ?? 0;
    this.yaw += Math.atan2(Math.sin(car.heading - heading), Math.cos(car.heading - heading));
    if (dt || film && (car.bridge || film.scene.shot === 'ignition')) this.reportBoatAudio();
    if (car.tipped !== tipped || jump !== car.jump) this.emitSnapshot();
  }

  private exitCar(): void {
    if (!this.car || !this.world) return;
    const { z } = this.car;
    const x = shoreX(z) + FOOTPATH_CENTER;
    this.car.dispose();
    this.car = null;
    this.world.edges?.enterRoad(null);
    this.traveler.setRig(null);
    this.traveler.setSeated(0);
    this.traveler.setPack(true);
    this.clearInput();
    this.distance = 5;
    this.pitch = 0.14;
    this.yaw = 0;
    this.standAt(x, landHeight(x, z) + FOOT_OFFSET, z, Math.PI);
    this.safeSpot.copy(this.traveler.group.position);
    this.safeYaw = Math.PI;
    this.updateCamera(0, true);
  }

  private get routePosition() {
    if (this.car) return this.car.group.position;
    return this.threads?.gate ? this.ride?.actor.body ?? this.shipRide?.actor.body ?? this.traveler.group.position
      : this.traveler.group.position;
  }

  private updateThreads(elapsed: number, bell = false): void {
    const run = this.threads;
    if (!run || !this.active || run.complete) return;
    if (this.bag?.pickup) return;
    const player = this.traveler.group.position;
    if (!run.drive || run.seconds > 0 || this.car?.speed) run.seconds += elapsed / 1000;
    const gate = run.gate;
    const count = run.count;
    const mission = run.mission;
    const leg = run.leg;
    const vehicle = this.ride?.actor.playerAtWheel ? 'boat' : this.shipRide?.stage === 'helm' ? 'ship'
      : this.bike.riding ? 'bike' : this.lamp.flying ? 'carpet' : this.car?.kind;
    const { x, z } = this.routePosition;
    const crossing = this.ride?.phase === 'sailing' && !this.boatLeap ? this.ride.actor.body
      : this.swim?.stance === 'swimming' || this.swim?.stance === 'under' ? this.swim : null;
    const vessel = run.errand === 'swim' && crossing ? this.world?.boats?.actors.get(PEARL_ID)?.body : null;
    const piece = this.shadow ? this.shadow.fight.finished && run.defeatShadow()
      : vessel && crossing ? run.reachShip(Math.hypot(vessel.x - crossing.x, vessel.z - crossing.z))
      : this.undertow?.blocks(run.count) || this.car?.bridge && this.car.jump !== 'tunnel' ? null
      : (this.freeToTravel || vehicle) && run.collect(x, player.y, z, vehicle, bell);
    if (this.undertow?.caught && this.threadLights) this.threadLights.group.visible = false;
    else this.threadLights?.update(run, player, this.reducedMotion ? 0 : this.worldTime, this.undertow?.lift.y);
    // A wreck can carry the ship past the gate. Let the whole plunge play before restarting.
    if (!piece && (this.undertow?.caught ? this.undertow.phase === 'lost' : missedNavikGate(gate, z))) {
      if (!this.retryAt) this.retryAt = this.worldTime + 0.95;
      if (this.worldTime >= this.retryAt) this.restartApproach();
      return;
    }
    this.retryAt = 0;
    if (!piece && gate === run.gate) {
      if (run.errand === 'sword' && this.errandView()?.ready !== this.snapshot.errand?.ready) this.emitSnapshot();
      return;
    }
    if (run.count - count === 10) this.bonusUntil = run.seconds + 2;
    if (!this.reducedMotion && !run.complete) this.magic().burst(player, 18, THREAD_COLORS[run.sky]);
    this.sound('diamond', run.count - count === 10 ? 1.1 : 0.78);
    if (!piece) { this.emitSnapshot(); return; }
    if (run.complete) {
      if (this.car) this.exitCar();
      this.setActive(false);
      if (this.shadow) {
        this.leaveRoute();
        this.setAtmosphere(run.sky);
        this.standAt(shoreX(-12) + 10, groundAt(shoreX(-12) + 10, -12) + FOOT_OFFSET, -12, Math.PI);
      }
    } else if (leg?.id === 'ship' && run.leg?.id === 'flight') {
      // Keep the live hull, captain and water until the lift shot hands off to the first sky ring.
      this.setActive(false);
      if (this.threadLights) this.threadLights.group.visible = false;
      this.callbacks.onShortcut('chapter');
    } else if (leg && leg !== run.leg) {
      this.setActive(false);
      this.leaveRoute();
      this.setAtmosphere(run.sky);
      this.arrive(run.next!.id);
      if (leg.id === 'bridge') this.fade = 1;
      this.callbacks.onShortcut('chapter');
    } else if (mission !== run.mission) {
      this.setActive(false);
      if (gate) {
        this.leaveRoute();
        this.arrive(run.next!.id);
      }
      this.callbacks.onShortcut('chapter');
    }
    this.emitSnapshot();
    this.callbacks.onWeave(this.snapshot.threads!);
  }

  setView(direction: 'north' | 'city' | 'river'): void {
    if (!this.started) return;
    const sand = landRegion(this.traveler.group.position.x, this.traveler.group.position.z) === 'sand';
    this.architectureView = direction === 'city' && !sand;
    this.boatFocus = false;
    this.yaw = direction === 'city' ? Math.PI / 2 : direction === 'river' ? (sand ? 1 : -1) * Math.PI / 2 : 0.10;
    this.pitch = direction === 'city' ? 0 : direction === 'river' ? 0.07 : 0.15;
    this.distance = direction === 'city' ? 9.8 : 6;
    this.clearInput();
    this.resize();
    this.emitSnapshot();
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
    this.qualityScale = quality === 'high' ? 1.25 : quality === 'balanced' ? 0.8
      : quality === 'performance' ? 0.5 : this.softwareRenderer ? 0.55 : 1;
    this.applyQuality();
  }

  private applyQuality(): void {
    // Automatic quality never switches shadows off: toggling them recompiles
    // every shader. It redraws them less often instead (see renderFrame).
    this.renderer.shadowMap.enabled = this.quality === 'auto'
      ? !this.softwareRenderer
      : this.quality !== 'performance' && this.qualityScale > 0.6;
    this.world?.setQuality(this.qualityScale);
    this.post?.setDetail(this.postDetail());
    this.resize();
  }

  private postDetail(): PostDetail {
    if (this.softwareRenderer || this.quality === 'performance') return 'off';
    return this.qualityScale > 0.85 ? 'full' : 'basic';
  }

  setWaypoint(destination: Destination | null): void {
    this.waypoint = destination;
    this.cityRoute = destination && !this.threads ? new CityRoute(destination) : null;
    this.marker.visible = !!destination;
    if (destination) {
      const { x, z } = destination;
      this.marker.position.set(x, landHeight(x, z) + 3.1, z);
    }
    this.emitSnapshot();
  }

  faceRoute(): void {
    const { x, z, directions } = this.snapshot;
    const point = directions?.path[1];
    if (!point || directions.arrived || !this.freeToTravel) return;
    this.yaw = Math.atan2(x - point.x, z - point.z);
    this.pitch = 0.18;
    this.architectureView = false;
    this.updateCamera(0, true);
    this.emitSnapshot();
  }

  async takePhoto(): Promise<void> {
    const ghat = getGhat(this.snapshot.location);
    if (ghat.quiet && this.snapshot.region !== 'sand') throw new Error('Postcards are unavailable in this quiet area out of respect for the people and rites here.');
    this.renderFrame(0.016);
    const canvas = document.createElement('canvas');
    const source = this.renderer.domElement;
    canvas.width = source.width;
    const border = Math.round(canvas.width * 0.028);
    const pictureHeight = Math.round(source.height * (canvas.width - border * 2) / source.width);
    canvas.height = pictureHeight + border * 3;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Your browser could not create the postcard.');
    ctx.fillStyle = '#f2e8d6';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, border, border, canvas.width - border * 2, pictureHeight);
    ctx.fillStyle = '#73553d';
    ctx.font = `${Math.max(12, border * 0.42)}px Georgia, serif`;
    ctx.fillText(`BANARAS  /  ${this.snapshot.region === 'sand' ? 'Across the Ganga - the sandbank' : ghat.name}`, border, canvas.height - border * 0.67);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(value => value ? resolve(value) : reject(new Error('This view could not be captured.')), 'image/png');
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `banaras-${this.snapshot.region === 'sand' ? 'sandbank' : ghat.id}-postcard.png`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  private resize(): void {
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    if (!width || !height) return;
    // Allow subpixel rigging and trim on 1x displays without supersampling an entire 4K frame.
    const dpr = window.devicePixelRatio;
    const high = this.quality === 'high';
    const fast = this.quality === 'performance' || this.softwareRenderer && this.quality === 'auto';
    const desired = high ? THREE.MathUtils.clamp(dpr, 1.42, 1.8)
      : fast ? Math.min(dpr, 0.7)
      : Math.min(Math.max(dpr, 1.12), 0.48 + this.qualityScale);
    const pixels = high ? 3686400 : fast ? 1100000 : 2359296;
    const ratio = Math.min(desired, Math.sqrt(pixels / (width * height)));
    if (ratio !== this.renderer.getPixelRatio()) this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height);
    this.post?.setSize(width, height);
    this.camera.aspect = width / height;
    this.baseFieldOfView = this.camera.aspect < 0.8 ? 68 : this.architectureView ? 64 : 56;
    this.camera.fov = this.baseFieldOfView;
    this.camera.updateProjectionMatrix();
    if (this.showcase) this.frameShowcase();
  }

  private renderFrame(dt: number): void {
    // The camera stage draws several passes, and three resets its counters on
    // every one of them. Reset once per frame instead so the HUD reports the
    // whole frame rather than the last fullscreen quad.
    this.renderer.info.reset();
    if (this.cabinet) {
      this.cabinet.render(this.renderer, this.reducedMotion ? 0 : dt);
      return;
    }
    if (this.director?.renderInterior(this.renderer)) return;
    // From the helm the hull masks the captain, but not a swimmer or someone on the ladder.
    this.traveler.setLayer(REFLECTED_LAYER, !!(this.swim || this.climb || this.ride || this.director?.arrival
      || this.shipRide && this.shipRide.stage !== 'helm'));
    // Every other frame (every third when auto quality has backed off). The
    // shadow matrix is only refreshed with the map, so static shadows stay put.
    const interval = this.qualityScale < 0.7 ? 3 : 2;
    const phase = this.shadowFrame++ % interval;
    if (phase === 0 || this.world?.sun.shadow.needsUpdate) this.renderer.shadowMap.needsUpdate = true;
    // Each pass below draws the same poses, so the scene's matrices are settled
    // once here rather than walked again by every pass.
    this.scene.updateMatrixWorld();
    this.scene.matrixWorldAutoUpdate = false;
    const mask = this.camera.layers.mask;
    if (this.undertow && this.camera.position.y < 0) this.camera.layers.set(Whirlpool.layer);
    try {
      // The river's reflection draws through the same shaders as the frame, which exist only for the camera stage's buffer.
      // It is redrawn on the frames between shadow redraws, so the two extra passes take turns.
      const started = performance.now();
      this.world?.reflect(this.renderer, this.camera, this.reflections && this.post?.enabled === true && this.camera.position.y > 0,
        phase !== 0 && !this.renderer.shadowMap.needsUpdate);
      this.reflectionMs += (performance.now() - started - this.reflectionMs) * 0.1;
      if (this.post?.enabled) this.post.render(dt, this.director?.focus, this.tunnelRush);
      else this.renderer.render(this.scene, this.camera);
    } finally {
      this.camera.layers.mask = mask;
      this.scene.matrixWorldAutoUpdate = true;
    }
  }

  /**
   * Builds an object's shaders before its first frame, in the background where
   * the browser can. A shader is built for the target it draws into, so this
   * binds the one the frame will use: the camera stage's buffer while it runs,
   * the canvas otherwise. Built against the wrong one, every shader would be
   * built again, blocking the frame, the first time it came into view.
   */
  private warm = (object: THREE.Object3D): void => {
    const renderer = this.renderer;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.post?.enabled ? this.post.sceneTarget : null);
    try {
      // compileAsync polls each material even after a skip disposes it.
      // Queue the same builds, then poll only live programs in settlePrograms.
      renderer.compile(object, this.camera, this.scene);
    } finally {
      renderer.setRenderTarget(previous);
      this.warmShadows(object);
      this.settleLater();
    }
  };

  /**
   * Queues every shader the first frame will need. `compile` knows only the scene's own
   * materials, but a frame also draws the sky box and each stage of the camera
   * pipeline, and three builds those on the spot, holding the frame for a
   * second or more. So a frame is played through at each setting of the stage,
   * with drawing switched off, to learn what it draws with, and each of those
   * is then built for the target it draws into.
   */
  private warmFrame(): void {
    const renderer = this.renderer;
    const draws = new Map<string, { stage: boolean; screen: boolean; object: THREE.Object3D; material: THREE.Material }>();
    const shadows: THREE.Object3D[] = [];
    const direct = renderer.renderBufferDirect;
    renderer.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
      // Three filters an environment (a sky, say) into a map on the first frame that needs it, and keeps the map.
      // That drawing has to really happen, or the map it keeps is black.
      const into = renderer.getRenderTarget();
      if (into && (into.texture.mapping === THREE.CubeUVReflectionMapping || into instanceof THREE.WebGLCubeRenderTarget)) {
        direct.call(renderer, camera, scene, geometry, material, object, group);
        return;
      }
      if (scene === null) {
        const depth = material as THREE.MeshDepthMaterial;
        if (depth.isMeshDepthMaterial) {
          this.shadowStyle(shadows, object, {
            side: depth.side, map: depth.map, alphaMap: depth.alphaMap, displacementMap: depth.displacementMap, alphaTest: depth.alphaTest,
          });
        }
        return;
      }
      // Anything drawn that is not the scene is one of the camera stage's full-screen passes.
      const stage = scene !== this.scene;
      const screen = renderer.getRenderTarget() === null;
      draws.set(`${stage}|${screen}|${material.uuid}|${GhatEngine.shapeOf(object)}`, { stage, screen, object, material });
    };
    const post = this.post;
    const level = post?.level;
    try {
      renderer.shadowMap.needsUpdate = true;
      if (post?.enabled) {
        // Full now includes every pass used by the basic stage.
        post.setDetail('full');
        post.render(0, 1.5);
      } else renderer.render(this.scene, this.camera);
    } finally {
      if (post && level) post.setDetail(level);
      renderer.renderBufferDirect = direct;
      renderer.shadowMap.needsUpdate = true;
    }

    const offscreen = this.offscreenTarget();
    const lists = new Map<string, { stage: boolean; screen: boolean; standIns: THREE.Object3D[] }>();
    for (const draw of draws.values()) {
      const key = `${draw.stage}|${draw.screen}`;
      if (!lists.has(key)) lists.set(key, { stage: draw.stage, screen: draw.screen, standIns: [] });
      lists.get(key)!.standIns.push(GhatEngine.standIn(draw.object, draw.material));
    }
    // The passes draw a lone quad, so they are built without the scene's lights or fog.
    const empty = new THREE.Scene();
    for (const list of lists.values()) this.compileStandIns(list.standIns, list.screen ? null : offscreen, list.stage ? empty : this.scene);
    this.warmShadows(this.scene, shadows);
  }

  /** Depth-shader styles already built for the shadow pass, by caster shape and style. */
  private readonly shadowStyles = new Set<string>();

  /**
   * Builds the shadow pass's depth shaders for the casters under `root`. Three
   * draws every caster with one shared depth material, restyled to match it
   * (facing flipped, texture and cut-out borrowed), and builds each new style
   * in the middle of the frame that first needs it. `standIns` may carry
   * styles already collected.
   */
  private warmShadows(root: THREE.Object3D, standIns: THREE.Object3D[] = []): void {
    const target = this.offscreenTarget();
    if (!this.renderer.shadowMap.enabled || !target) return;
    const flipped: Record<THREE.Side, THREE.Side> = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
    root.traverse(object => {
      const drawn = object as THREE.Mesh;
      if (!object.castShadow || !drawn.material || !(drawn.isMesh || (object as THREE.Line).isLine || (object as THREE.Points).isPoints)) return;
      for (const material of Array.isArray(drawn.material) ? drawn.material : [drawn.material]) {
        const source = material as THREE.Material & Partial<Pick<THREE.MeshStandardMaterial, 'map' | 'alphaMap' | 'displacementMap'>>;
        this.shadowStyle(standIns, object, {
          side: source.shadowSide ?? flipped[source.side],
          map: source.map ?? null, alphaMap: source.alphaMap ?? null, displacementMap: source.displacementMap ?? null,
          alphaTest: source.alphaToCoverage ? 0.5 : source.alphaTest,
        });
      }
    });
    // The shadow pass draws under the scene's lights but without its fog.
    if (standIns.length) this.compileStandIns(standIns, target, this.scene, null);
  }

  /**
   * Adds a stand-in for a caster drawn in the given depth style, unless that
   * style has been built already. Programs are shared by what they compute, so
   * a styled copy builds the one the shared depth material will pick up.
   */
  private shadowStyle(into: THREE.Object3D[], object: THREE.Object3D, style: {
    side: THREE.Side; map: THREE.Texture | null; alphaMap: THREE.Texture | null; displacementMap: THREE.Texture | null; alphaTest: number;
  }): void {
    const channel = (texture: THREE.Texture | null) => texture ? texture.channel : '-';
    const key = [GhatEngine.shapeOf(object), style.side, channel(style.map), channel(style.alphaMap), channel(style.displacementMap), style.alphaTest > 0].join('|');
    if (this.shadowStyles.has(key)) return;
    this.shadowStyles.add(key);
    into.push(GhatEngine.standIn(object, Object.assign(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), style)));
  }

  /** What, beyond its material, decides which shader draws an object. */
  private static shapeOf(object: THREE.Object3D): string {
    const mesh = object as THREE.Mesh & Partial<THREE.InstancedMesh> & { isBatchedMesh?: boolean };
    const geometry = mesh.geometry as THREE.BufferGeometry | undefined;
    const attributes = geometry ? Object.keys(geometry.attributes).sort().join('+') : '';
    const morphs = geometry ? Object.entries(geometry.morphAttributes).map(([name, list]) => `${name}${list.length}`).join('+') : '';
    // Instanced and batched meshes keep the plain mesh's type, but not its shader.
    const kind = `${mesh.isInstancedMesh ? 'i' : ''}${mesh.isBatchedMesh ? 'b' : ''}${mesh.instanceColor ? 'c' : ''}${mesh.morphTexture ? 'm' : ''}`;
    return `${object.type}|${kind}|${attributes}|${morphs}`;
  }

  /** Stands in for `object` drawn with `material`, so the pair's shader can be built before the frame that draws it. */
  private static standIn(object: THREE.Object3D, material: THREE.Material): THREE.Object3D {
    const proxy = Object.create(object) as THREE.Object3D & { material: THREE.Material };
    proxy.material = material;
    proxy.children = [];
    return proxy;
  }

  /** An off-screen buffer to build shaders against; any gives the same shader, as none is the canvas. */
  private offscreenTarget(): THREE.WebGLRenderTarget | null {
    return this.post?.sceneTarget ?? this.world?.sun.shadow.map ?? null;
  }

  /** Builds shaders for stand-ins as `scene` would draw them into `target`, with `fog` in place of the scene's own. */
  private compileStandIns(standIns: THREE.Object3D[], target: THREE.WebGLRenderTarget | null, scene: THREE.Scene, fog = scene.fog): void {
    const renderer = this.renderer;
    const group = new THREE.Group();
    group.children = standIns;
    const previous = renderer.getRenderTarget();
    const sceneFog = scene.fog;
    renderer.setRenderTarget(target);
    scene.fog = fog;
    try {
      renderer.compile(group, this.camera, scene);
    } finally {
      scene.fog = sceneFog;
      renderer.setRenderTarget(previous);
    }
  }

  /** Waits (up to `limit` ms) until the browser has finished building every shader handed to it. */
  private async programsReady(limit: number): Promise<void> {
    const started = performance.now();
    while (!this.disposed && performance.now() - started < limit) {
      if (this.settlePrograms()) return;
      await new Promise(resolve => window.setTimeout(resolve, 16));
    }
  }

  /**
   * Even a ready shader's uniform read can wait for other queued GPU work.
   * Poll the whole batch before doing any synchronous readback.
   */
  private settlePrograms(): boolean {
    const programs = this.renderer.info.programs ?? [];
    for (const program of programs) {
      if ((program as { isReady?: () => boolean }).isReady?.() === false) return false;
    }
    for (const program of programs) program.getUniforms();
    return true;
  }

  private settling = false;

  /** Keeps settling shaders between frames until every one handed over so far is built. */
  private settleLater(): void {
    if (this.settling) return;
    this.settling = true;
    const step = () => {
      if (this.disposed || this.settlePrograms()) this.settling = false;
      else window.setTimeout(step, 24);
    };
    window.setTimeout(step, 24);
  }

  private updateMovement(dt: number): void {
    const step = this.active ? dt : 0;
    // Walking up to a stall's counter and waiting there play out on their own.
    const guided = this.snack?.session.scripted ? this.snack : null;
    // While the bottle is thrown and the Pearl comes up, or a change of costume plays, the figure stands and watches.
    const watching = this.pearl.cutscene || this.bag?.pickup || this.change.cutscene || this.lamp.cutscene || this.doorway !== null || this.prayer > 0;
    let mx = 0;
    let mz = 0;
    if (this.active && !guided && !watching) {
      if (this.threads?.mode === 'navik') this.yaw += 2.2 * step * (Number(this.keys.has('KeyQ')) - Number(this.keys.has('KeyE')));
      if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) mz++;
      if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) mz--;
      if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) mx++;
      if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) mx--;
    }
    const axis = normaliseMovement(mx, mz);
    const player = this.traveler.group;
    // Give the runner a stride to slow down before the sword comes within reach.
    const byBlade = this.threads?.errand === 'sword' && Math.hypot(player.position.x - BLADE.x, player.position.z - BLADE.z) < 3;
    const running = !guided && !watching && !byBlade && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'));
    let speed = running ? RUN_SPEED : WALK_SPEED;
    // Heading in world space, then let the gait model carry momentum through it
    // so starts lean in and stops slide a little instead of snapping.
    let wantX = -Math.sin(this.yaw) * axis.z + Math.cos(this.yaw) * axis.x;
    let wantZ = -Math.cos(this.yaw) * axis.z - Math.sin(this.yaw) * axis.x;
    if (guided?.session.phase === 'walk') {
      const target = guided.path[guided.leg];
      const last = guided.leg === guided.path.length - 1;
      const gapX = target.x - player.position.x;
      const gapZ = target.z - player.position.z;
      const gap = Math.hypot(gapX, gapZ);
      if (!last && gap < 0.25) guided.leg++;
      // The last step is placed exactly, so the reaching hand lands on the cup.
      if (gap > (last ? 0.01 : 0.04)) {
        wantX = gapX;
        wantZ = gapZ;
        // An unhurried stroll that slows into the last step at the counter.
        speed = last ? Math.min(2.1, 0.5 + gap * 2.2) : 2.1;
      }
    }
    // Walking on off the last step or the sandbank's edge wades into the river.
    if (this.foot.grounded && (axis.x || axis.z)) {
      const shore = waterEntry(player.position.x, player.position.z, wantX, wantZ);
      const ghat = ghatAt(player.position.z);
      if (shore === 'ghats' && ghat.quiet) {
        this.notice('quiet-water', `${ghat.name} is a cremation ghat. Out of respect, bathe and swim at another ghat.`);
      } else if (shore) {
        this.wadeIn();
        return;
      }
    }
    const stride = this.gait.advance(step, wantX, wantZ, speed, this.foot.grounded);
    const dx = stride.dx;
    const dz = stride.dz;
    const solids = this.walkSolids(player.position.x, player.position.z);
    this.moving = false;
    this.climbing = false;
    let ascent = 0;
    let travelled = 0;
    if (dx || dz) {
      const next = resolveLandWalk(player.position.x, player.position.z, dx, dz, solids, this.foot.grounded ? undefined : this.foot.y);
      const movedX = next.x - player.position.x;
      const movedZ = next.z - player.position.z;
      const distance = Math.hypot(movedX, movedZ);
      travelled = distance;
      if (next.hit && step > 0) {
        const speed = Math.hypot(Math.abs(dx - movedX) > 1e-6 ? dx : 0, Math.abs(dz - movedZ) > 1e-6 ? dz : 0) / step;
        next.hit.impact?.(player.position.x, player.position.z, speed);
        if (speed > 3.5) {
          this.sound('thump', speed / RUN_SPEED * 0.65);
          if (!this.reducedMotion) this.landingDip.strike(speed);
        }
      }
      this.gait.blocked(movedX, movedZ, step);
      const nextY = landHeight(next.x, next.z) + FOOT_OFFSET;
      ascent = this.foot.grounded ? THREE.MathUtils.clamp((nextY - player.position.y) / Math.max(0.01, distance), -1, 1) : 0;
      this.moving = distance > 0.0001;
      this.climbing = this.moving && this.foot.grounded && landRegion(next.x, next.z) === 'ghats'
        && (surfaceName(next.x, next.z).includes('steps') || Math.abs(ascent) > 0.1);
      this.walked += distance;
      player.position.x = next.x;
      player.position.z = next.z;
      this.targetRotation.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.atan2(dx, dz));
      player.quaternion.slerp(this.targetRotation, 1 - Math.exp(-12 * step));
    }
    const { x, z } = player.position;
    const floor = supportHeight(x, z, this.foot.y, solids);
    const wasAirborne = !this.foot.grounded;
    if (this.foot.grounded) this.fallPeak = this.foot.y;
    player.position.y = this.foot.advance(step, floor, ceilingHeight(x, z, this.foot.y, solids));
    if (!this.foot.grounded) this.fallPeak = Math.max(this.fallPeak, player.position.y);
    else if (wasAirborne) {
      this.landingDip.strike(this.foot.velocity);
      // Off a roof or a wall onto stone: too far to walk away from.
      const drop = this.fallPeak - player.position.y;
      if (drop >= FATAL_DROP) {
        this.die(drop, this.facing(), false);
        return;
      }
    }
    this.traveler.setAirborne(!this.foot.grounded, this.foot.velocity);
    const before = Math.floor(this.traveler.stepPhase / Math.PI);
    const turn = this.bag?.turn ?? 0;
    if (this.bag?.pickup === 'bottle') player.rotation.set(0, THREE.MathUtils.lerp(Math.PI / 2, this.yaw + Math.PI, turn), 0);
    const pivot = Math.sin(Math.PI * turn);
    this.traveler.update(step, this.moving || this.lamp.stepping ? 1 : 0.58 * pivot, running,
      this.reducedMotion && !this.moving ? 0 : this.world?.boats?.physics.waves.time ?? 0, ascent, this.lamp.stepping ? undefined : travelled + 1.7 * step * pivot);
    if (travelled && this.foot.grounded && before !== Math.floor(this.traveler.stepPhase / Math.PI)) {
      const sand = landRegion(x, z) === 'sand';
      this.sound(sand ? 'step' : running ? 'run' : 'foot', Math.min(1, travelled / step * 0.29));
      if (!this.reducedMotion) this.landingDip.strike(running ? 0.95 : 0.55);
    }
  }

  /** The world's solids around the walker with the parked bicycles near him added, merged again only when either changes. */
  private walkSolids(x: number, z: number): readonly Solid[] {
    const base = this.world?.solidsAt(x, z) ?? NO_SOLIDS;
    const bikes = this.bike.blockers;
    const byKite = this.parkedKite && this.threads?.leg?.id === 'ghats' && Math.abs(z - CAST.z) < 6;
    if (byKite) return [...base, ...bikes, GHAT_KITE];
    if (!bikes.length) return base;
    if (base !== this.walkBase || this.bike.blockerVersion !== this.walkVersion) {
      this.walkBase = base;
      this.walkVersion = this.bike.blockerVersion;
      const merged = this.walkMerged;
      merged.length = 0;
      for (const solid of base) merged.push(solid);
      for (const solid of bikes) merged.push(solid);
    }
    return this.walkMerged;
  }

  /** E at a lane door: in and up its stairs to the roof, or from the roof back down to the lane. */
  private enterDoor(): boolean {
    if (!this.world || !this.foot.grounded || this.snack || this.change.active) return false;
    const { x, y, z } = this.traveler.group.position;
    const feet = y - FOOT_OFFSET;
    const door = this.world.doorNear(x, feet, z);
    if (!door) return false;
    this.doorway = { time: 0, door, up: feet < (door.y + door.roof.y) / 2, moved: false, dark: false };
    this.gait.reset();
    this.lookAhead.reset();
    this.moving = this.climbing = false;
    this.sound('creak', 0.7);
    this.emitSnapshot();
    return true;
  }

  /** The screen darkens, the traveller is set down at the other end of the stairs with the camera behind, and it clears. */
  private updateDoorway(dt: number): void {
    const way = this.doorway;
    if (!way) return;
    way.time += dt;
    const t = way.time;
    if (!way.moved && t >= DOOR_CUT) {
      way.moved = true;
      const { door } = way;
      if (way.up) this.standAt(door.roof.x, door.roof.y, door.roof.z, door.roof.yaw);
      else {
        const body = supportHeight(door.x, door.z, door.y + FOOT_OFFSET, this.walkSolids(door.x, door.z));
        // Out of the doorway, facing the lane.
        this.standAt(door.x, body, door.z, door.yaw + Math.PI);
      }
      this.yaw = this.facing() - Math.PI;
      this.pitch = way.up ? 0.3 : 0.15;
      this.updateCamera(1, true);
      this.sound('creak', 0.35);
    }
    this.fade = t < DOOR_CUT ? THREE.MathUtils.smoothstep(t, 0, DOOR_DARK) : 1 - THREE.MathUtils.smoothstep(t, DOOR_CLEAR, DOOR_DONE);
    // The veil follows the snapshots, so one goes out the moment it is fully dark, well before the cut.
    if (!way.dark && t >= DOOR_DARK) {
      way.dark = true;
      this.emitSnapshot();
    }
    if (t >= DOOR_DONE) {
      this.doorway = null;
      this.fade = 0;
      this.emitSnapshot();
    }
  }

  // Chai stalls: the walk to the counter, the pour, and each sip or bite of what you bought.

  private updateSnack(dt: number): void {
    const snack = this.snack;
    if (!snack) return;
    const { session } = snack;
    const step = this.active ? dt : 0;
    const player = this.traveler.group;
    if (session.phase === 'walk') {
      snack.walkTime += step;
      // If something is in the way, the chaiwala serves you where you stand.
      if (Math.hypot(snack.spot.x - player.position.x, snack.spot.z - player.position.z) < 0.03 || snack.walkTime > 5) {
        session.arrive();
        this.emitSnapshot();
      }
    }
    const events = session.advance(step, !this.moving && this.foot.grounded);
    if (session.phase === 'wait' || session.phase === 'take') {
      this.targetRotation.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, snack.face);
      player.quaternion.slerp(this.targetRotation, 1 - Math.exp(-7 * step));
    }
    // The chaiwala watches you come over, makes your order, then goes back to his stove.
    const serving = session.phase === 'walk' || session.phase === 'wait' || session.phase === 'take';
    this.world?.serveChai(snack.ghat, serving ? session.offer : null,
      session.phase === 'wait' ? session.elapsed : session.phase === 'take' ? session.offer.prep + session.elapsed : -1);
    this.tendCounter(snack, step);
    for (const event of events) {
      this.snackEvent(snack, event);
      if (this.snack !== snack) return;
    }
    const pose = session.pose;
    if (pose.weight > 0.001) this.traveler.setAction(pose.from, pose.to, pose.mix, pose.weight);
    else this.traveler.clearAction();
    if (session.held) this.traveler.setConsume(session.consumed);
    // Steam curls off hot chai while there is still some in the cup.
    if (step > 0 && session.offer.drink && session.held && session.consumed < 0.9 && this.time >= snack.steamAt) {
      snack.steamAt = this.time + 0.32;
      const hand = this.traveler.handPosition(this.handPoint);
      this.splashes.emit('steam', hand.x, hand.y + 0.1, hand.z, 0.5);
    }
  }

  /** The chaiwala's side: a kulhad set out in front of his stove and filled from a height, or a snack on a leaf plate. */
  private tendCounter(snack: ActiveSnack, step: number): void {
    const { session } = snack;
    const offer = session.offer;
    const t = session.elapsed;
    const flat = offer.item === 'jalebi' || offer.item === 'biscuit';
    if (session.phase === 'wait') {
      if (!snack.prop && t >= (offer.drink ? 0.25 : SET_OUT_AT)) this.setOutOnCounter(snack);
      if (!offer.drink || !snack.prop) return;
      const { start, end } = pourWindow(offer.prep);
      if (step > 0 && t >= start && t < end && t >= snack.pourSoundAt) {
        snack.pourSoundAt = t + 1.4;
        this.sound('pour', 0.8);
      }
      // The tea rises to the rim while the stream runs.
      showConsumed(offer.item, snack.prop.fill, 1 - THREE.MathUtils.smoothstep(t, start + 0.15, end));
      return;
    }
    if (session.phase !== 'take' || !snack.prop) return;
    // It stays on the counter until the traveler's hand closes on it, then goes with the hand.
    const hand = this.traveler.handPosition(this.handPoint);
    hand.y -= CUP_GRIP;
    const k = THREE.MathUtils.smoothstep(t, TAKEN_AT * 0.7, TAKEN_AT);
    const position = snack.prop.group.position.lerpVectors(snack.counter, hand, k);
    position.y = Math.max(position.y, snack.counter.y);
    if (offer.drink) return;
    position.y += 0.012 * (1 - k);
    if (flat) {
      snack.prop.fill.rotation.x = -Math.PI / 2 * (1 - k);
      snack.prop.fill.position.y = THREE.MathUtils.lerp(0.01, 0.03, k);
    }
  }

  /** Runs the stream from the chaiwala's spout down into the kulhad, once he has moved this frame. */
  private updatePour(dt: number): void {
    const snack = this.snack;
    const stream = snack?.stream;
    if (!snack || !stream) return;
    const cup = snack.prop;
    stream.visible = snack.session.phase === 'wait' && !!cup && !!this.world?.chaiSpout(snack.ghat, this.spoutPoint);
    if (!stream.visible || !cup) return;
    const { start, end } = pourWindow(snack.session.offer.prep);
    const into = this.pourPoint.copy(cup.group.position);
    into.y += 0.02 + 0.065 * THREE.MathUtils.smoothstep(snack.session.elapsed, start + 0.15, end);
    const along = this.pourDirection.subVectors(into, this.spoutPoint);
    const length = along.length();
    if (length < 0.02) {
      stream.visible = false;
      return;
    }
    along.divideScalar(length);
    stream.position.copy(this.spoutPoint);
    stream.quaternion.setFromUnitVectors(STREAM_DOWN, along);
    const ripple = this.reducedMotion ? 1 : 1 + Math.sin(this.time * 37) * 0.15;
    stream.scale.set(ripple, length, ripple);
    if (dt > 0 && this.time >= snack.streamAt) {
      snack.streamAt = this.time + 1 / 30;
      this.splashes.emit('pour', this.spoutPoint.x, this.spoutPoint.y, this.spoutPoint.z, 1, along.x, along.z);
      // Poured from a height, it froths and steams in the cup.
      if (Math.random() < 0.3) this.splashes.emit('steam', into.x, into.y + 0.03, into.z, 0.4);
    }
  }

  private setOutOnCounter(snack: ActiveSnack): void {
    const offer = snack.session.offer;
    const prop = createHeldModel(offer.item);
    prop.group.position.copy(snack.counter);
    if (offer.drink) {
      showConsumed(offer.item, prop.fill, 1);
      this.sound('clay', 0.3);
    } else {
      // Sal-leaf plates, stitched together and thrown away after one use.
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.078, 0.012, 18), new THREE.MeshStandardMaterial({ color: '#6d8b3c', roughness: 0.86 }));
      plate.name = 'Leaf plate';
      plate.position.copy(snack.counter);
      plate.position.y += 0.006;
      plate.castShadow = plate.receiveShadow = true;
      this.scene.add(plate);
      snack.plate = plate;
      prop.group.position.y += 0.012;
      if (offer.item === 'jalebi' || offer.item === 'biscuit') {
        prop.fill.rotation.x = -Math.PI / 2;
        prop.fill.position.y = 0.01;
      }
    }
    this.scene.add(prop.group);
    snack.prop = prop;
  }

  private snackEvent(snack: ActiveSnack, event: SnackEvent): void {
    const offer = snack.session.offer;
    switch (event) {
      case 'served':
        this.emitSnapshot();
        break;
      case 'taken':
        if (snack.prop) this.disposeModel(snack.prop.group);
        snack.prop = null;
        this.traveler.setHeld(offer.item);
        if (offer.drink) this.sound('clay', 0.45);
        this.emitSnapshot();
        break;
      case 'portion':
        this.sound(offer.drink ? 'sip' : 'crunch', 0.85);
        this.emitSnapshot();
        break;
      case 'finished':
        this.callbacks.onMessage(offer.drink
          ? 'Every last drop. The empty kulhad goes back to the earth - clay cups are meant to be dashed on the ground.'
          : `The last bite of ${offer.name.toLowerCase()}. ${snack.vendor} waves you off with a smile.`);
        break;
      case 'tossed':
        this.dashKulhad();
        break;
      case 'done':
        this.endSnack(false);
        break;
    }
  }

  /** Throws the empty kulhad down on the hand's side, clear of the stall, where it breaks into shards. */
  private dashKulhad(): void {
    const player = this.traveler.group.position;
    const hand = this.traveler.handPosition(this.handPoint);
    this.traveler.setHeld(null);
    const yaw = this.facing();
    const rightX = -Math.cos(yaw);
    const rightZ = Math.sin(yaw);
    const side = (hand.x - player.x) * rightX + (hand.z - player.z) * rightZ >= 0 ? 1 : -1;
    let x = player.x + (hand.x - player.x) * 1.3;
    let z = player.z + (hand.z - player.z) * 1.3;
    if (this.world?.solidsAt(x, z).some(solid => insideSolid(x, z, solid, 0.05))) {
      x = player.x + rightX * side * 0.45 + Math.sin(yaw) * 0.15;
      z = player.z + rightZ * side * 0.45 + Math.cos(yaw) * 0.15;
    }
    this.splashes.emit('shards', x, landHeight(x, z) + 0.03, z, 1);
    this.sound('clay', 1);
  }

  /** Clears an order; `hurried` when boarding, riding or the river cut it short. */
  private endSnack(hurried: boolean): void {
    const snack = this.snack;
    if (!snack) return;
    this.snack = null;
    this.world?.serveChai(snack.ghat, null);
    if (snack.prop) this.disposeModel(snack.prop.group);
    if (snack.plate) this.disposeModel(snack.plate);
    if (snack.stream) this.disposeModel(snack.stream);
    if (this.traveler.held.item) this.traveler.setHeld(null);
    this.traveler.clearAction();
    if (hurried && snack.session.phase === 'enjoy') {
      const { offer } = snack.session;
      this.callbacks.onMessage(offer.drink ? 'You gulp down the rest of your chai first.' : `You finish the ${offer.name.toLowerCase()} in one go.`);
    }
    if (!this.disposed) this.emitSnapshot();
  }

  private disposeModel(root: THREE.Object3D): void {
    root.removeFromParent();
    root.traverse(item => {
      if (!(item instanceof THREE.Mesh)) return;
      item.geometry.dispose();
      (item.material as THREE.Material).dispose();
    });
  }

  private snackSnapshot({ session, vendor }: ActiveSnack): SnackSnapshot {
    const { offer } = session;
    return {
      item: offer.item, name: offer.name, price: offer.price, vendor, drink: offer.drink,
      phase: session.phase, taken: session.taken, portions: offer.portions, sipping: session.sipping,
    };
  }

  // The river: leaping in, wading, swimming, diving, and climbing out into a boat.

  private notice(key: string, message: string, cooldown = 6): void {
    if (this.time - (this.notices.get(key) ?? -Infinity) < cooldown) return;
    this.notices.set(key, this.time);
    this.callbacks.onMessage(message);
  }

  private sound(kind: EffectKind, strength = 1): void {
    if (this.active) this.callbacks.onSound?.(kind, strength);
  }

  private waveTime(): number {
    return this.world?.boats?.physics.waves.time ?? 0;
  }

  private water(): WaterSurface {
    return this.world?.boats?.physics.waves ?? this.stillWater;
  }

  private facing(): number {
    this.facingVector.set(0, 0, 1).applyQuaternion(this.traveler.group.quaternion);
    return Math.atan2(this.facingVector.x, this.facingVector.z);
  }

  private wantedDirection(): { x: number; z: number } {
    let mx = 0;
    let mz = 0;
    if (this.active) {
      if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) mz++;
      if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) mz--;
      if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) mx++;
      if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) mx--;
    }
    const axis = normaliseMovement(mx, mz);
    this.want.x = -Math.sin(this.yaw) * axis.z + Math.cos(this.yaw) * axis.x;
    this.want.z = -Math.cos(this.yaw) * axis.z - Math.sin(this.yaw) * axis.x;
    return this.want;
  }

  private seatLocal(actor: BoatActor): THREE.Vector3 {
    this.seatPoint.copy(PASSENGER_SEAT);
    if (actor.body.kind === 'motor' && !actor.playerAtWheel) this.seatPoint.z *= -1;
    return this.seatPoint;
  }

  private wadeIn(): void {
    const player = this.traveler.group.position;
    const yaw = this.gait.speed > 0.1 ? Math.atan2(this.gait.velocityX, this.gait.velocityZ) : this.facing();
    this.swimmer.wadeAt(player.x, player.z, player.y - FOOT_OFFSET, yaw, this.gait.velocityX, this.gait.velocityZ);
    this.enterWater();
  }

  private enterWater(): void {
    this.swim = this.swimmer;
    this.swimmer.clearEvents();
    this.swimBlend = 0;
    this.airTime = this.underTime = 0;
    this.wakeTimer = this.bowTimer = 0;
    this.stepCount = Math.floor(this.traveler.stepPhase / Math.PI);
    this.traveler.setAirborne(false);
    this.traveler.setSeated(0);
    this.gait.reset();
    this.lookAhead.reset();
    this.moving = this.climbing = false;
    this.emitSnapshot();
  }

  /** Steps out of the shallows onto the ghat or the sand, carrying the wading pace into the walk. */
  private leaveWater(): void {
    const swim = this.swim;
    if (!swim) return;
    const player = this.traveler.group;
    const ground = landHeight(swim.x, swim.z) + FOOT_OFFSET;
    player.position.set(swim.x, ground, swim.z);
    this.targetRotation.setFromAxisAngle(UP, swim.yaw);
    player.quaternion.copy(this.targetRotation);
    this.foot.land(ground);
    this.gait.velocityX = swim.vx;
    this.gait.velocityZ = swim.vz;
    this.swim = null;
    this.resetSwimPose();
    this.emitSnapshot();
  }

  private resetSwimPose(): void {
    this.swimBlend = 0;
    this.traveler.setSwim(0);
    this.traveler.setWade(0);
    this.traveler.setPack(true);
    this.traveler.clearAction();
    this.splashes.setShadow(0, 0, 0, 0, 0);
  }

  private cancelWater(): void {
    this.leap = null;
    this.climb = null;
    this.boatLeap = null;
    this.swim = null;
    this.resetSwimPose();
  }

  /** Space at the river's edge: crouch, then spring out over the water. Deep water takes a dive. */
  private leapIntoRiver(): boolean {
    if (!this.foot.grounded || !this.world) return false;
    const player = this.traveler.group.position;
    const yaw = this.gait.speed > 0.5 ? Math.atan2(this.gait.velocityX, this.gait.velocityZ) : this.facing();
    const dirX = Math.sin(yaw);
    const dirZ = Math.cos(yaw);
    const region = landRegion(player.x, player.z);
    const fromGhat = region === 'ghats' && player.x - shoreX(player.z) >= RIVER_EDGE - 1.6 && dirX > 0.5;
    const fromSand = region === 'sand' && player.x - sandEdge(player.z) <= SAND_DRY_OFFSET + 1.2 && dirX < -0.5;
    if (!fromGhat && !fromSand) return false;
    const ghat = ghatAt(player.z);
    if (fromGhat && ghat.quiet) {
      this.notice('quiet-water', `${ghat.name} is a cremation ghat. Out of respect, bathe and swim at another ghat.`);
      return true;
    }
    const speed = leapSpeed(this.gait.speed);
    const feet = player.y - FOOT_OFFSET;
    const plan = planLeap(player.x, feet, player.z, dirX * speed, LEAP_RISE, dirZ * speed, WATER_LEVEL, fromGhat);
    if (this.world.boats?.physics.obstacleAt(plan.x, plan.z, 0.7)) {
      this.notice('leap-blocked', 'A boat is moored right there - step along to clear water before you jump.');
      return true;
    }
    this.leap = { time: 0, x: player.x, z: player.z, feet, yaw, vx: dirX * speed, vy: LEAP_RISE, vz: dirZ * speed, entry: plan.entry };
    this.gait.reset();
    this.lookAhead.reset();
    return true;
  }

  private updateLeap(dt: number): void {
    const leap = this.leap;
    if (!leap) return;
    const step = this.active ? dt : 0;
    const player = this.traveler.group;
    leap.time += step;
    this.moving = this.climbing = false;
    this.targetRotation.setFromAxisAngle(UP, leap.yaw);
    player.quaternion.slerp(this.targetRotation, 1 - Math.exp(-18 * step));
    this.traveler.setAction('crouch', 'crouch', 1, THREE.MathUtils.smoothstep(leap.time, 0, LEAP_WINDUP * 0.85));
    this.traveler.update(step, 0, false, this.waveTime());
    if (leap.time < LEAP_WINDUP) return;
    this.leap = null;
    player.quaternion.copy(this.targetRotation);
    this.swimmer.launch(leap.x, leap.feet, leap.z, leap.yaw, leap.vx, leap.vy, leap.vz, leap.entry, leap.entry === 'dive' ? 0.3 : 0);
    this.enterWater();
    this.sound('thump', 0.35);
  }

  /** Space while afloat in a hired boat: stand, step to the gunwale and spring into open water. */
  private leapFromBoat(ride: ActiveRide): void {
    const body = ride.actor.body;
    const physics = this.world?.boats?.physics;
    if (!physics) return;
    if (boatSpeed(body) > 3) {
      this.notice('boat-fast', 'Let the boat slow down first - jumping from a speeding boat is dangerous.');
      return;
    }
    // Over whichever side has deep, open water, preferring the side in view.
    const lookX = -Math.sin(this.yaw);
    const lookZ = -Math.cos(this.yaw);
    let side = 0;
    let best = -Infinity;
    for (const s of [1, -1]) {
      const outX = Math.cos(body.yaw) * s;
      const outZ = -Math.sin(body.yaw) * s;
      const x = body.x + outX * 3.2;
      const z = body.z + outZ * 3.2;
      const depth = WATER_LEVEL - riverBed(x, z);
      if (depth < DIVE_DEPTH || physics.obstacleAt(x, z, 0.6)) continue;
      const score = depth + (outX * lookX + outZ * lookZ) * 3;
      if (score > best) {
        best = score;
        side = s;
      }
    }
    if (!side) {
      this.notice('boat-shallow', 'The water beside the boat is too shallow or crowded. Row out into open river to jump in.');
      return;
    }
    this.boatLeap = { time: 0, side };
    body.throttle = body.steer = 0;
    this.boatFocus = false;
    this.clearInput();
    this.emitSnapshot();
  }

  private updateBoatLeap(dt: number): void {
    const ride = this.ride;
    const leap = this.boatLeap;
    const fleet = this.world?.boats;
    if (!ride || !leap || !fleet) return;
    const step = this.active ? dt : 0;
    const player = this.traveler.group;
    const body = ride.actor.body;
    leap.time += step;
    this.yaw += blendAngle(ride.lastHeading, body.yaw, 1) - ride.lastHeading;
    ride.lastHeading = body.yaw;
    fleet.passengerPose(ride.actor, this.boatSeat, this.seatRotation);
    this.moving = this.climbing = false;
    const t = leap.time;
    const stand = THREE.MathUtils.smoothstep(t, 0, 0.55);
    const reach = THREE.MathUtils.smoothstep(t, 0.4, 0.8);
    const seat = this.seatLocal(ride.actor);
    // Rise off the seat onto the deck, then one step out onto the gunwale.
    this.climbPoint.set(
      THREE.MathUtils.lerp(seat.x, leap.side * 0.5, stand) + leap.side * 0.38 * reach,
      THREE.MathUtils.lerp(seat.y, DECK_WALK_Y, stand) + 0.12 * reach,
      seat.z,
    ).applyMatrix4(ride.actor.group.matrixWorld);
    player.position.copy(this.climbPoint);
    const outward = body.yaw + leap.side * Math.PI / 2;
    this.targetRotation.setFromAxisAngle(UP, outward);
    player.quaternion.copy(this.seatRotation).slerp(this.targetRotation, stand);
    this.traveler.setSeated(1 - stand);
    this.traveler.setAction('crouch', 'crouch', 1, THREE.MathUtils.smoothstep(t, 0.6, 0.85));
    this.traveler.update(step, reach > 0.05 && reach < 0.95 ? 0.5 : 0, false, this.waveTime());
    this.reportBoatAudio();
    if (t < 0.9) return;
    const outX = Math.cos(body.yaw) * leap.side;
    const outZ = -Math.sin(body.yaw) * leap.side;
    const push = 2.6;
    const vx = body.vx + outX * push;
    const vz = body.vz + outZ * push;
    const feet = player.position.y;
    const plan = planLeap(player.position.x, feet, player.position.z, vx, 3.4, vz);
    // Pushing off shoves the light hull the other way and sets it rocking.
    body.vx -= outX * push * SWIMMER_MASS / body.specs.mass;
    body.vz -= outZ * push * SWIMMER_MASS / body.specs.mass;
    body.impact = Math.max(body.impact, 0.35);
    this.boatLeap = null;
    this.ride = null;
    this.transferStage = null;
    this.parkedBoat = body.dock?.id ?? null;
    this.driftingBoat = ride.dock.id;
    ride.actor.playerAtWheel = false;
    this.traveler.setRig(null);
    this.anchorAt = this.time + 2.5;
    this.distance = Math.min(this.distance, 6);
    this.traveler.setSeated(0);
    player.quaternion.copy(this.targetRotation);
    this.swimmer.launch(player.position.x, feet, player.position.z, outward, vx, 3.4, vz, plan.entry, plan.entry === 'dive' ? 0.3 : 0);
    this.enterWater();
    this.reportBoatAudio();
    this.sound('thump', 0.6);
    this.callbacks.onMessage(`${ride.dock.boatman} holds the boat here. Swim alongside it to climb back in.`);
  }

  /** The boat left behind drifts off the push, then its boatman drops anchor. */
  private anchorDriftingBoat(): void {
    if (!this.driftingBoat || this.time < this.anchorAt || !this.world?.boats) return;
    if (this.ride?.dock.id !== this.driftingBoat) this.world.boats.getBoat(this.driftingBoat).body.anchored = true;
    this.driftingBoat = null;
  }

  /** A boat left out on the river is rowed home once you are well away from it. */
  private tendParkedBoat(force = false): void {
    if (!this.parkedBoat || this.swim || this.ride || this.climb || !this.world?.boats) return;
    const body = this.world.boats.getBoat(this.parkedBoat).body;
    const dock = body.dock;
    if (!dock || boatAccess(body)) return;
    const player = this.traveler.group.position;
    const far = (x: number, z: number) => Math.hypot(x - player.x, z - player.z) > 60;
    if (!force && (!far(body.x, body.z) || !far(dock.x, dock.z))) return;
    body.x = dock.x;
    body.z = dock.z;
    body.yaw = BOAT_HEADING_AT_DOCK;
    body.vx = body.vz = body.omega = 0;
    body.throttle = body.steer = body.grounding = 0;
    body.anchored = true;
    if (this.driftingBoat === body.id) this.driftingBoat = null;
    if (!force) this.callbacks.onMessage(`${dock.boatman} rowed back to ${dock.ghatName} and waits at the landing.`);
  }

  /** A swimmer can also borrow a moored skiff on the way to the Pearl. */
  private climbableBoat(swim: SwimBody) {
    const fleet = this.world?.boats;
    if (!fleet || (swim.stance !== 'swimming' && swim.stance !== 'wading')) return null;
    let best: { actor: BoatActor; dock: RideBoat; side: number; along: number } | null = null;
    let bestGap = Infinity;
    for (const body of fleet.physics.boats) {
      if (isShip(body.kind) || boatSpeed(body) > 0.9) continue;
      if (!body.dock && !(body.anchored && this.threads?.mode === 'navik' && this.pearl.afloat)) continue;
      const dx = swim.x - body.x;
      const dz = swim.z - body.z;
      if (dx * dx + dz * dz > 36) continue;
      const along = dx * Math.sin(body.yaw) + dz * Math.cos(body.yaw);
      const across = dx * Math.cos(body.yaw) - dz * Math.sin(body.yaw);
      const gap = Math.abs(across) - body.specs.beam / 2;
      if (Math.abs(along) > body.specs.length / 2 - 0.9 || gap > 1.4 || gap < -0.4 || gap >= bestGap) continue;
      bestGap = gap;
      const dock = body.dock ?? { id: body.id, kind: body.kind, boatman: 'River boatman' };
      best = { actor: fleet.getBoat(body.id), dock, side: across >= 0 ? 1 : -1, along };
    }
    return best;
  }

  private climbAboard(swim: SwimBody): void {
    if (swim.stance !== 'swimming' && swim.stance !== 'wading') return;
    const found = this.climbableBoat(swim);
    if (!found) {
      this.notice('climb', 'Swim alongside a hired boat to climb in, not at the bow or stern.', 3);
      return;
    }
    const body = found.actor.body;
    const dock = found.dock;
    const player = this.traveler.group;
    this.borrowBoat(found.actor);
    body.anchored = true;
    body.vx = body.vz = body.omega = 0;
    if (this.driftingBoat === body.id) this.driftingBoat = null;
    const seatZ = this.seatLocal(found.actor).z;
    this.climb = {
      actor: found.actor, dock, side: found.side, along: THREE.MathUtils.clamp(found.along, seatZ - 1.2, seatZ + 1.2), time: 0,
      start: player.position.clone(), startRotation: player.quaternion.clone(),
    };
    this.swim = null;
    this.splashes.setShadow(0, 0, 0, 0, 0);
    this.clearInput();
    this.sound('stroke', 0.6);
    this.callbacks.onMessage(`${dock.boatman} steadies the boat and gives you a hand over the side.`);
    this.emitSnapshot();
  }

  /** Reach for the gunwale, haul up, get a knee over, then turn and sit. */
  private updateClimb(dt: number): void {
    const climb = this.climb;
    const fleet = this.world?.boats;
    if (!climb || !fleet) return;
    const step = this.active ? dt : 0;
    const player = this.traveler.group;
    const body = climb.actor.body;
    climb.time += step;
    const t = climb.time;
    fleet.passengerPose(climb.actor, this.boatSeat, this.seatRotation);
    const matrix = climb.actor.group.matrixWorld;
    const s = climb.side;
    const edge = body.specs.beam / 2;
    const [tread, hauled, kneeling, seated] = this.climbKeys;
    tread.set(s * (edge + 0.42), -1.3, climb.along);
    hauled.set(s * (edge + 0.1), -0.38, climb.along);
    kneeling.set(s * (edge - 0.22), DECK_WALK_Y + 0.04, climb.along);
    seated.copy(this.seatLocal(climb.actor));
    const [t0, t1, t2, t3] = CLIMB_TIMES;
    const mirror = s < 0;
    this.targetRotation.setFromAxisAngle(UP, body.yaw - s * Math.PI / 2);
    this.moving = this.climbing = false;
    if (t < t0) {
      const k = THREE.MathUtils.smoothstep(t, 0, t0);
      this.climbPoint.copy(tread).applyMatrix4(matrix);
      player.position.lerpVectors(climb.start, this.climbPoint, k);
      player.quaternion.slerpQuaternions(climb.startRotation, this.targetRotation, k);
      this.traveler.setSwim(1 - k, 'tread', this.swimmer.phase, 0);
      this.traveler.setAction('reach', 'reach', 0, k, mirror);
    } else if (t < t1) {
      const k = THREE.MathUtils.smoothstep(t, t0, t1);
      player.position.lerpVectors(tread, hauled, k).applyMatrix4(matrix);
      player.quaternion.copy(this.targetRotation);
      this.traveler.setSwim(0);
      this.traveler.setAction('reach', 'haul', k, 1, mirror);
    } else if (t < t2) {
      const k = THREE.MathUtils.smoothstep(t, t1, t2);
      player.position.lerpVectors(hauled, kneeling, k).applyMatrix4(matrix);
      player.quaternion.copy(this.targetRotation);
      this.traveler.setAction('haul', 'kneeUp', k, 1, mirror);
    } else {
      const k = THREE.MathUtils.smoothstep(t, t2, t3);
      player.position.lerpVectors(kneeling, seated, k).applyMatrix4(matrix);
      player.quaternion.copy(this.targetRotation).slerp(this.seatRotation, k);
      this.traveler.setAction('kneeUp', 'kneeUp', 1, 1 - k, mirror);
      this.traveler.setSeated(k);
    }
    this.traveler.setWade(0);
    this.traveler.update(step, 0, false, this.waveTime());
    // Water streams off the body as it comes up over the side.
    if (step > 0 && t > t0 && t < t2 && Math.random() < step * 14) {
      const p = player.position;
      this.splashes.emit('drip', p.x + (Math.random() - 0.5) * 0.4, p.y + 0.5 + Math.random() * 0.8, p.z + (Math.random() - 0.5) * 0.4, 1);
    }
    if (t < t3) return;
    this.climb = null;
    player.position.copy(this.boatSeat);
    player.quaternion.copy(this.seatRotation);
    this.traveler.setSeated(1);
    this.traveler.setPack(true);
    this.traveler.clearAction();
    body.anchored = false;
    this.ride = {
      actor: climb.actor, dock: climb.dock, phase: 'sailing', phaseTime: 0, transfer: null,
      initialDistance: body.travelled, initialCollisions: body.collisions, lastHeading: body.yaw,
    };
    this.collisionCount = body.collisions;
    this.parkedBoat = null;
    this.distance = 8.4;
    this.pitch = 0.26;
    this.callbacks.onMessage(`Back aboard with ${climb.dock.boatman}, dripping wet. Slow the boat to jump in again.`);
    this.emitSnapshot();
  }

  // The Black Pearl and the ships: "pearl" and T on the shore, and rope ladders, decks and helms on the river.

  /**
   * Typed "pearl" and Enter. The figure first becomes the captain in a swirl of sea-green light, and only then
   * does the bottle come out; again, it is put away and he becomes himself, or she is sent back to the riverbed.
   */
  private pearlCommand(): void {
    if (this.car || !this.powerAvailable('ship')) return;
    if (this.change.active || this.death || this.lamp.riding || this.lamp.cutscene || this.bike.active || this.doorway) return;
    // One story at a time: the lamp goes back to its niche before the captain appears.
    if (this.lamp.holding) this.lamp.stow();
    const handsFree = !this.ride && !this.mount && !this.swim && !this.climb && !this.leap && !this.boatLeap
      && !this.shipRide && !this.snack && !this.perch.active && this.foot.grounded;
    const phase = this.pearl.phase;
    if (phase === 'none' && handsFree) {
      this.gait.reset();
      this.lookAhead.reset();
      this.change.begin('captain', 'sea', () => {
        this.pearl.command(true, false);
        this.emitSnapshot();
      });
    } else if (phase === 'held') {
      this.pearl.command(handsFree, false);
      this.change.begin(this.homeOutfit, 'home');
    } else {
      if (phase === 'afloat' && !this.shipRide) this.homeAfterRecall = true;
      this.pearl.command(handsFree, this.shipRide !== null);
    }
    this.emitSnapshot();
  }

  /**
   * Typed "aladin" and Enter. The brass lamp comes to his hand in a puff of turquoise smoke and is rubbed there and
   * then: he becomes a prince of the lanes in its flash, and the carpet opens for him to steer. In the air, it lands.
   */
  private aladinCommand(): void {
    if (this.car || !this.powerAvailable('carpet')) return;
    if (this.change.active || this.death || this.lamp.cutscene || this.bike.active || this.doorway || this.perch.active) return;
    if (this.lamp.flying) {
      this.lamp.interact(true);
      this.emitSnapshot();
      return;
    }
    // One story at a time: the Pearl must be back on the riverbed before the carpet comes.
    const phase = this.pearl.phase;
    if (phase !== 'none' && phase !== 'held') {
      this.notice('aladin-pearl', this.threads ? 'Recall the ship with 2 before flying.'
        : 'One story at a time: type pearl and Enter to send the Black Pearl back down first.', 3);
      return;
    }
    const handsFree = !this.ride && !this.mount && !this.swim && !this.climb && !this.leap && !this.boatLeap
      && !this.shipRide && !this.snack && this.foot.grounded;
    if (!handsFree) {
      this.notice('aladin-feet', 'The lamp comes only to someone standing on dry ground with their hands free.', 3);
      return;
    }
    if (this.pearl.holding) this.pearl.stow();
    if (this.lamp.summon(this.yaw + Math.PI)) this.lampRubbed();
    this.emitSnapshot();
  }

  /** The rub has begun: the walk stops, and the camera waits behind the way the carpet will fly for when the film hands it back. */
  private lampRubbed(): void {
    this.gait.reset();
    this.lookAhead.reset();
    this.moving = this.climbing = false;
    this.yaw = this.lamp.heading + Math.PI;
    this.pitch = 0.25;
  }

  /** T: throw the bottle the way the camera looks, rub the lamp, or leap from the peepal or the bridge. */
  private throwPearl(): void {
    if (this.death || this.change.cutscene || this.bike.active || this.doorway) return;
    if (this.perch.active) {
      this.perch.leap();
      this.emitSnapshot();
      return;
    }
    if (this.lamp.riding || this.lamp.cutscene) return;
    if (this.lamp.holding) {
      const ready = !this.ride && !this.mount && !this.swim && !this.climb && !this.leap && !this.boatLeap && !this.shipRide
        && !this.change.active && this.foot.grounded;
      if (ready && this.lamp.rub(this.yaw + Math.PI)) this.lampRubbed();
      this.emitSnapshot();
      return;
    }
    if (!this.pearl.holding) return;
    const ready = !this.ride && !this.mount && !this.swim && !this.climb && !this.leap && !this.shipRide && this.foot.grounded;
    this.pearl.throwBottle(this.yaw + Math.PI, ready);
    if (this.pearl.phase === 'windup') {
      this.gait.reset();
      this.lookAhead.reset();
    }
    this.emitSnapshot();
  }

  // Story modes: changes of costume, the Assi peepal and the Raj Ghat bridge, falls, the score and the train.

  /** A cue from the story score over whatever is playing; silent while sound is off. */
  private sting(id: StingerId, strength = 1): void {
    if (this.active) this.storyMusic()?.sting(id, strength);
  }

  /** The story score, made the first time a story is heard and remade if the sound system is. */
  private storyMusic(): StoryMusic | null {
    const bus = this.callbacks.audioBus?.() ?? null;
    if (!bus) return null;
    if (this.music && this.musicContext !== bus.context) {
      this.music.dispose();
      this.music = null;
    }
    if (!this.music) {
      this.music = new StoryMusic(bus.context, bus.destination);
      this.musicContext = bus.context;
    }
    return this.music;
  }

  /** Plays the theme the moment calls for - a leap from a height, the Pearl coming up - or lets the music fade. */
  private updateMusic(): void {
    if (!this.callbacks.audioBus?.()) {
      this.music?.play(null, 0.3);
      return;
    }
    const navik = this.threads?.mode === 'navik';
    if (navik) {
      const film = !!this.director?.film;
      if (!this.started || (!this.active && !film && !this.cabinet) || this.filmPaused || this.shadow?.fight.phase === 'lost') {
        this.music?.play(null, 0.14);
        return;
      }
      const score = this.storyMusic();
      const shot = this.director?.film?.scene.shot;
      score?.duck(film && !!this.director?.film?.scene.line);
      if (shot === 'panorama' || shot === 'approach' || shot === 'helm' || shot === 'landing') {
        score?.play('dawn', 0.22);
        return;
      }
      score?.play(this.shadow ? 'tide' : this.shipRide ? 'weaver' : this.pearl.cutscene || this.pearl.afloat ? 'pearl'
        : this.car || this.nayaDrive ? 'drive' : this.lamp.flying ? 'carpet' : 'navik', 0.42);
      return;
    }
    this.music?.duck(false);
    if (this.perch.leaping) this.leapMusicUntil = this.time + 3;
    const phase = this.pearl.phase;
    const theme: ThemeId | null = this.time < this.leapMusicUntil ? 'leap' : this.perch.climbing ? 'climb' : this.lamp.scoring ? 'carpet'
      : phase === 'sinking' || phase === 'rising' || phase === 'afloat' || phase === 'recalling' ? 'pearl' : null;
    if (theme) this.storyMusic()?.play(theme);
    else this.music?.play(null, 2.4);
  }

  /**
   * The shared pool of magic smoke and sparkles. It is made with the scene, so
   * its shaders are built while loading rather than on a change's first frame;
   * until a change uses it, it is a few idle buffers and draws nothing.
   */
  private magic(): Magic {
    if (!this.magicPool) {
      this.magicPool = new Magic();
      this.scene.add(this.magicPool.group);
      this.magicPool.setPixelScale(this.pixelScale());
    }
    return this.magicPool;
  }

  /** The drawing buffer's height over twice the tangent of half the field of view: a metre at one metre, in pixels. */
  private pixelScale(): number {
    return Math.max(1, this.renderer.domElement.height) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2));
  }

  /** E at the foot of the Assi peepal or the Raj Ghat bridge's ladder: up you go. */
  private climbPerch(site: PerchSite): void {
    this.endSnack(true);
    this.pearl.stow();
    this.gait.reset();
    this.lookAhead.reset();
    this.moving = this.climbing = false;
    if (!this.perch.climb(site)) return;
    if (site === 'peepal') {
      // The climb tells itself; once up, the view waits behind him, looking out along the limb over the river.
      this.yaw = limbHeading(0) + Math.PI;
      this.pitch = 0.22;
    } else {
      this.trains.hurry();
      this.callbacks.onMessage('Walk out along the bridge footway over deep water for a jump or a slow-motion leap. Watch for trains.');
    }
    this.emitSnapshot();
  }

  private perchControl(): PerchInput {
    const want = this.wantedDirection();
    const input = this.perchInput;
    input.x = want.x;
    input.z = want.z;
    input.running = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    return input;
  }

  private carpetControl(): CarpetInput {
    const keys = this.keys;
    const input = this.carpetInput;
    input.throttle = Number(keys.has('KeyW')) - Number(keys.has('KeyS'));
    // A positive turn swings the heading to the rider's left.
    input.turn = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
    input.climb = Number(keys.has('ArrowUp') || keys.has('Space'))
      - Number(keys.has('ArrowDown') || keys.has('ShiftLeft') || keys.has('ShiftRight'));
    return input;
  }

  private bikeControl(): BikeInput {
    const keys = this.keys;
    const input = this.bikeInput;
    input.pedal = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0;
    const back = keys.has('KeyS') || keys.has('ArrowDown');
    input.brake = back || keys.has('Space') ? 1 : 0;
    input.handbrake = !back;
    const gate = this.threads?.gate;
    const { x, z } = this.traveler.group.position;
    if (gate && !back && Math.abs(x - gate.x) <= gate.halfWidth &&
        z > gate.z - 2.6 && z - gate.z < 1.2 + this.bike.speed ** 2 / 7.6) {
      input.pedal = 0;
      input.brake = 1;
    }
    // A positive steer turns the bars, and the bicycle, to the rider's left.
    input.steer = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
    input.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
    return input;
  }

  /** The perch hands a falling body to the swimmer just above the river. */
  private perchSplash(fall: PerchFall): void {
    this.swimmer.launch(fall.x, fall.feet, fall.z, fall.yaw, fall.vx, fall.vy, fall.vz, fall.entry, fall.pitch);
    this.enterWater();
    this.airTime = 0.3;
  }

  /** A jump from up high that ended on stone, or in water too shallow for the height. */
  private perchLanding(fall: PerchFall, wet: boolean): void {
    const feet = wet ? fall.floor + FOOT_OFFSET : fall.floor;
    const drop = Math.max(0, fall.peak - fall.floor);
    this.traveler.group.position.set(fall.x, feet, fall.z);
    if (wet) this.splashes.emit('land', fall.x, WATER_LEVEL, fall.z, 1.4);
    if (wet || drop >= FATAL_DROP) {
      this.die(drop, fall.yaw, wet);
      return;
    }
    this.standAt(fall.x, feet, fall.z, fall.yaw);
    this.sound('thump', 0.7);
  }

  /** Back on foot at a spot a story chose. */
  private standAt(x: number, y: number, z: number, yaw: number): void {
    const player = this.traveler.group;
    player.position.set(x, y, z);
    this.targetRotation.setFromAxisAngle(UP, yaw);
    player.quaternion.copy(this.targetRotation);
    this.foot.land(y);
    this.fallPeak = y;
    this.gait.reset();
    this.lookAhead.reset();
    this.moving = this.climbing = false;
    this.traveler.clearAction();
    this.traveler.setAirborne(false);
    this.emitSnapshot();
  }

  /** For tests: sets the traveller down on the ground at (x, z), facing `yaw`, with the camera behind. */
  private placeAt(x: number, z: number, yaw = this.facing()): boolean {
    if (!this.world || this.ride || this.mount || this.shipRide || this.swim || this.climb || this.leap || this.boatLeap
      || this.perch.active || this.death || this.change.active || this.lamp.riding || this.lamp.cutscene || this.bike.active || this.doorway) return false;
    this.world.ensureAround(z);
    this.endSnack(false);
    this.standAt(x, landHeight(x, z) + FOOT_OFFSET, z, yaw);
    this.yaw = yaw - Math.PI;
    this.updateCamera(1, true);
    this.world.update(this.worldTime, this.traveler.group.position, this.camera, this.reducedMotion);
    return true;
  }

  /** A fall from too high onto anything but deep water: the body crumples, the screen darkens, and the traveller wakes where they last stood safely. */
  private die(drop: number, yaw: number, wet: boolean): void {
    this.bike.cancel();
    this.death = { time: 0, yaw, roll: (Math.random() < 0.5 ? -1 : 1) * 0.28 };
    this.gait.reset();
    this.lookAhead.reset();
    this.moving = this.climbing = false;
    this.traveler.setAirborne(false);
    this.sound('thump', 1.4);
    this.sting('fall');
    const metres = Math.max(1, Math.round(drop));
    this.callbacks.onMessage(wet
      ? `The water there is barely knee-deep - nothing to break a ${metres} m fall. Back to where you last stood.`
      : `A ${metres} m fall onto hard ground. From that high, only deep water is safe. Back to where you last stood.`);
    this.emitSnapshot();
  }

  private updateDeath(dt: number): void {
    const death = this.death;
    if (!death) return;
    death.time += dt;
    const t = death.time;
    const crumple = THREE.MathUtils.smoothstep(t, 0, 0.3);
    this.deathEuler.set(0, death.yaw, death.roll * crumple, 'YXZ');
    this.traveler.group.quaternion.setFromEuler(this.deathEuler);
    this.traveler.setAction('slump', 'slump', 1, crumple);
    this.traveler.update(dt, 0, false, this.waveTime());
    this.fade = THREE.MathUtils.smoothstep(t, 0.55, 1.25);
    if (t >= 1.45) this.respawn();
  }

  private respawn(): void {
    this.death = null;
    const spot = this.safeSpot;
    this.world?.ensureAround(spot.z);
    this.standAt(spot.x, spot.y, spot.z, this.safeYaw);
    this.yaw = this.safeYaw - Math.PI;
    this.pitch = 0.15;
    this.updateCamera(1, true);
    this.sting('respawn');
  }

  /** Remembers the ground underfoot every half second, for a fall to send the traveller back to. */
  private noteSafeSpot(): void {
    if (this.time - this.safeAt < 0.5 || !this.foot.grounded || this.change.active) return;
    const player = this.traveler.group.position;
    if (!isDryLand(player.x, player.z) || Math.abs(player.y - landHeight(player.x, player.z) - FOOT_OFFSET) > 0.6) return;
    this.safeAt = this.time;
    this.safeSpot.copy(player);
    this.safeYaw = this.facing();
  }

  /** The peepal's leaves stir in the breeze, in full only while the camera is close. */
  private updateLandmarks(): void {
    const landmarks = this.world?.landmarks;
    const tree = landmarks?.peepal ?? null;
    if (!landmarks || !tree) {
      this.peepal = null;
      return;
    }
    const distance = this.camera.position.distanceTo(landmarks.peepalOrigin);
    const detail = distance < 60 ? 2 : distance < 140 ? 1 : 0;
    if (tree !== this.peepal || detail !== this.peepalDetail) {
      tree.setDetail(detail);
      this.peepal = tree;
      this.peepalDetail = detail;
    }
    tree.update(this.worldTime, 0.4 + 0.25 * Math.sin(this.worldTime * 0.23) * Math.sin(this.worldTime * 0.071 + 1.3));
  }

  private silenceTrain(): void {
    this.trainVoice?.dispose();
    this.trainVoice = null;
    this.trainShake = 0;
  }

  /** Now and then a passenger train over the Raj Ghat bridge; built only while the traveller is within earshot of the line. */
  private updateTrain(dt: number): void {
    const world = this.world;
    if (!world) return;
    const bridge = world.landmarks.bridge;
    const player = this.traveler.group.position;
    const away = Math.abs(player.z - bridge.trackZ);
    const shot = this.director?.film?.scene.shot;
    if (!this.train && away < 700 && shot !== 'panorama' && shot !== 'approach') {
      this.train = new Train(world.assets);
      this.scene.add(this.train.group);
      // The wagon isn't instanced like the locomotive. Warm both after
      // the opening wide shot, while the train is still out of view.
      if (world.crossing) this.train.freight(FREIGHT.start, 0);
      this.warm(this.train.group);
    } else if (this.train && away > 900) {
      this.train.dispose();
      this.train = null;
    }
    if (world.crossing) {
      const car = this.car;
      if (car && this.train) this.train.freight(car.wagonX, car.crossingTime);
      else if (this.train) this.train.group.visible = false;
      if (!car || !dt || !car.crossingTime) {
        this.silenceTrain();
        return;
      }
      const distance = Math.max(0, Math.abs(car.x - car.wagonX) - FREIGHT.length / 2);
      const split = car.inTunnel ? 1 : car.jump === 'transfer' ? THREE.MathUtils.smoothstep(car.jumpTime, 0, FORK.flight) : 0;
      this.trainShake = 0.85 * Math.min(1, car.trainSpeed / 12) * (1 - split * 0.86) / (1 + (distance / 55) ** 2);
      if (this.time - this.trainSoundAt > 0.12) {
        this.trainSoundAt = this.time;
        const voice = this.trainSound();
        voice?.setSpeed(Math.round(car.trainSpeed));
        if (voice && !this.freightHorn && distance < 65 && !car.crossingLost) {
          voice.horn(0.87);
          this.freightHorn = true;
        }
        const tunnel = split * (1 - THREE.MathUtils.smoothstep(car.x, SPAN.west - 4, SPAN.west + 18));
        voice?.setRumble(this.trainShake * (1 - this.fade * 0.92), 1, tunnel);
      }
      return;
    }
    const event = this.trains.update(dt);
    const state = this.trains.state;
    this.train?.place(state, bridge.railY, bridge.trackZ, this.worldTime);
    if (!dt && this.threads?.mode === 'navik') {
      this.silenceTrain();
      return;
    }
    const rumble = rumbleAt(state, player.x, player.y, player.z, bridge.trackZ);
    this.trainShake = this.train ? rumble.level : 0;
    const voice = this.trainSound();
    if (!voice) return;
    if (event === 'depart') voice.setSpeed(Math.max(3, state.speed));
    if (event === 'horn') {
      const strength = 1 / (1 + (Math.hypot(player.x - state.front, player.z - bridge.trackZ) / 150) ** 2);
      if (strength > 0.04) voice.horn(strength);
    }
    if (this.time - this.trainSoundAt > 0.12) {
      this.trainSoundAt = this.time;
      voice.setRumble(rumble.level, rumble.onBridge);
    }
  }

  private trainSound(): TrainVoice | null {
    const bus = this.train ? this.callbacks.audioBus?.() ?? null : null;
    if (this.trainVoice && (!bus || this.trainContext !== bus.context)) {
      this.trainVoice.dispose();
      this.trainVoice = null;
    }
    if (!bus) return null;
    if (!this.trainVoice) {
      this.trainVoice = new TrainVoice(bus.context, bus.destination);
      this.trainContext = bus.context;
      this.trainVoice.setSpeed(this.car?.bridge ? Math.round(this.car.trainSpeed) : Math.max(3, this.trains.state.speed || 12.5));
    }
    return this.trainVoice;
  }

  /** The panel for a story under way: a change of costume, or a climb up high. */
  private storyPanel(): StoryPanel | null {
    const becoming = this.change.becoming;
    if (becoming && this.threads && becoming === this.homeOutfit) {
      return { kind: 'change', eyebrow: 'A THREAD HOME', keys: [], title: 'Back on the ground.', status: 'Your chosen outfit returns.' };
    }
    if (becoming) {
      return {
        kind: 'change', eyebrow: 'ONE TRAVELLER, MANY STORIES', keys: [],
        title: becoming === 'captain' ? 'A captain of the river.' : becoming === 'prince' ? 'A prince of the lanes.' : 'Just a traveller again.',
        status: becoming === 'captain' ? 'Sea-green light, a tricorn and a long coat'
          : becoming === 'prince' ? 'Turquoise smoke curls out of the lamp' : 'The costume fades back into travelling clothes',
      };
    }
    return this.bike.status() ?? this.lamp.status() ?? this.perch.status();
  }

  /** What E would start right where the traveller stands. */
  private storyOffer(onFoot: boolean): StoryOffer | null {
    if (!this.world || !onFoot || this.threads?.mode === 'sprint' || this.perch.active || this.death || this.change.active || this.snack) return null;
    const { x, y, z } = this.traveler.group.position;
    const site = this.perch.near(x, y - FOOT_OFFSET, z);
    if (site === 'peepal') return { kind: 'peepal', eyebrow: 'ITS BRANCHES REACH OUT OVER THE GANGA', title: 'Climb the old peepal', key: 'E' };
    if (site === 'bridge') return { kind: 'bridge', eyebrow: 'A SERVICE LADDER UP THE PIER', title: 'Climb up to the railway bridge', key: 'E' };
    const offer = (!this.threads || this.threads.unlocked('carpet') ? this.lamp.offer(onFoot) : null) ?? this.bike.offer(onFoot);
    if (offer) return offer;
    const feet = y - FOOT_OFFSET;
    const door = this.world.doorNear(x, feet, z);
    return door ? feet < (door.y + door.roof.y) / 2 ? DOOR_UP : DOOR_DOWN : null;
  }

  private shipDeck(id: string): ShipDeck | null {
    return id === PEARL_ID ? PEARL_DECK : id === 'alaknanda' ? CRUISER_DECK : null;
  }

  private shipName(id: string): string {
    return id === PEARL_ID ? 'the ' + PIRATE_NAME : 'the Alaknanda';
  }

  /** The model a ship's ladders and decks are laid out in, brought up to date. */
  private shipFrame(actor: BoatActor): THREE.Object3D {
    const frame = actor.body.id === PEARL_ID ? this.pearl.frame ?? actor.group : actor.group;
    frame.updateWorldMatrix(true, false);
    return frame;
  }

  /** A ship lying still with one of her rope ladders within the swimmer's reach. */
  private shipLadder(swim: SwimBody): { actor: BoatActor; deck: ShipDeck; side: number } | null {
    const fleet = this.world?.boats;
    if (!fleet || (swim.stance !== 'swimming' && swim.stance !== 'wading')) return null;
    for (const body of fleet.physics.boats) {
      if (!isShip(body.kind) || boatSpeed(body) > 0.6) continue;
      if (Math.hypot(swim.x - body.x, swim.z - body.z) > body.specs.length * 0.6 + 4) continue;
      const actor = fleet.actors.get(body.id);
      const deck = this.shipDeck(body.id);
      if (!actor || !deck || actor.hidden || Math.abs(actor.lift?.y ?? 0) > 0.3) continue;
      const frame = this.shipFrame(actor);
      const foot = deck.ladder[0];
      for (const side of [1, -1]) {
        const at = frame.localToWorld(this.climbPoint.set(foot.x * side, foot.y, foot.z));
        if (Math.hypot(at.x - swim.x, at.z - swim.z) < 2.6) return { actor, deck, side };
      }
    }
    return null;
  }

  private boardShip({ actor, deck, side }: { actor: BoatActor; deck: ShipDeck; side: number }, atHelm = false): void {
    const body = actor.body;
    const player = this.traveler.group;
    let fromBoat: ShipRide['fromBoat'];
    if (this.ride) {
      const skiff = this.ride.actor.body;
      const { x, z, yaw } = skiff;
      const along = (x - body.x) * Math.sin(body.yaw) + (z - body.z) * Math.cos(body.yaw);
      const direction = Math.abs(along - deck.ladder[0].z) > 2
        ? Math.sign(deck.ladder[0].z - along) : Math.cos(yaw - body.yaw) < 0 ? -1 : 1;
      fromBoat = { actor: this.ride.actor, x, z, yaw, direction };
      skiff.anchored = true;
      skiff.throttle = skiff.steer = skiff.vx = skiff.vz = skiff.omega = 0;
      this.ride = null;
      this.traveler.setRig(null);
      this.reportBoatAudio();
    }
    if (deck === PEARL_DECK && this.threads?.mode === 'navik') this.lamp.layOnDeck(this.shipFrame(actor));
    const mirror = (points: readonly PathPoint[]) => points.map(point => ({ x: point.x * side, y: point.y, z: point.z }));
    const ladder = mirror(deck.ladder);
    const walk = mirror(deck.walk);
    // She heaves to while you are aboard.
    body.throttle = body.steer = 0;
    body.anchored = true;
    body.vx = body.vz = body.omega = 0;
    this.shipRide = {
      actor, deck, fromBoat, name: this.shipName(body.id), side, stage: 'grab', time: 0, along: 0,
      start: player.position.clone(), startRotation: player.quaternion.clone(), lastHeading: body.yaw,
      ladder, ladderLength: pathLength(ladder), walk, walkLength: pathLength(walk), dive: side, creakAt: 0, underway: false,
    };
    this.swim = null;
    this.splashes.setShadow(0, 0, 0, 0, 0);
    this.clearInput();
    this.architectureView = false;
    if (atHelm) {
      this.shipRide.stage = 'helm';
      this.shipRide.time = 1;
      this.distance = 10;
      this.pitch = 0.46;
      this.yaw = body.yaw + Math.PI;
      return;
    }
    // Out over the water beside her, looking up the ladder.
    this.yaw = body.yaw + side * (Math.PI / 2 + 0.4);
    this.pitch = 0.06;
    this.distance = 5.2;
    this.sound(fromBoat ? 'creak' : 'stroke', 0.6);
    this.callbacks.onMessage(fromBoat ? `Pulling alongside ${this.shipRide.name}'s rope ladder.`
      : `You catch hold of ${this.shipRide.name}'s rope ladder and pull yourself out of the river, hand over hand.`);
    this.emitSnapshot();
  }

  private shipStage(ride: ShipRide, stage: ShipStage, along = ride.along): void {
    ride.stage = stage;
    ride.time = 0;
    ride.along = along;
    this.emitSnapshot();
  }

  /** Bring the driver's seat abreast of the ladder, leaving room for the bow as it turns. */
  private pullAlongside(ride: ShipRide) {
    const { actor, x, z, yaw, direction } = ride.fromBoat!;
    const skiff = actor.body, ship = ride.actor.body;
    const u = THREE.MathUtils.smoothstep(ride.time, 0, ALONGSIDE);
    skiff.yaw = blendAngle(yaw, ship.yaw + (direction < 0 ? Math.PI : 0), u);
    const { beam, length } = skiff.specs;
    const along = ride.ladder[0].z - direction * PASSENGER_SEAT.z;
    const clearance = beam / 2 + 0.32 + (length - beam) / 2 * Math.abs(Math.sin(skiff.yaw - ship.yaw));
    const across = ride.ladder[0].x + ride.side * clearance;
    const c = Math.cos(ship.yaw), s = Math.sin(ship.yaw);
    skiff.x = THREE.MathUtils.lerp(x, ship.x + across * c + along * s, u);
    skiff.z = THREE.MathUtils.lerp(z, ship.z - across * s + along * c, u);
  }

  /** A point on the ladder, with the body hanging just outboard of the rungs. */
  private ladderPoint(ride: ShipRide, along: number, out: PathPoint): PathPoint {
    samplePath(ride.ladder, along, out);
    out.x += ride.side * LADDER_STANDOFF;
    return out;
  }

  /** Over the rail: up and inboard from the top of the ladder, then down onto the deck. `u` runs 0 to 1 coming aboard. */
  private railPoint(ride: ShipRide, u: number, out: PathPoint): PathPoint {
    const top = ride.ladder[ride.ladder.length - 1];
    const deck = ride.walk[0];
    const over = top.x - ride.side * 0.15;
    if (u < 0.4) {
      const v = u / 0.4;
      out.x = THREE.MathUtils.lerp(top.x + ride.side * LADDER_STANDOFF, over, v);
      out.y = top.y + 0.3 * Math.sin(v * Math.PI / 2);
      out.z = top.z;
    } else {
      const v = (u - 0.4) / 0.6;
      out.x = THREE.MathUtils.lerp(over, deck.x, v);
      out.y = THREE.MathUtils.lerp(top.y + 0.3, deck.y, v * v);
      out.z = THREE.MathUtils.lerp(top.z, deck.z, v);
    }
    return out;
  }

  private placeOnShip(frame: THREE.Object3D, at: PathPoint, heading: number, turn: number): void {
    const player = this.traveler.group;
    frame.localToWorld(player.position.set(at.x, at.y, at.z));
    this.targetRotation.setFromAxisAngle(UP, heading);
    player.quaternion.slerp(this.targetRotation, turn);
  }

  private shipSpray() {
    const { body: { x, z, yaw }, eye, phase } = this.undertow!;
    const water = this.world!.boats!.physics.waves;
    for (let i = -1; i <= 1; i++) {
      const px = x + Math.sin(yaw) * i * 11;
      const pz = z + Math.cos(yaw) * i * 11;
      water.addWake(px, pz, 0.11);
      const y = water.height(px, pz);
      // In the eye a breaking wave curls with the current, not in a flat ring.
      if (eye && phase === 'caught') this.splashes.emit('slam', px, y, pz, 1.7, pz - eye.z, eye.x - px);
      else this.splashes.emit('breach', px, y, pz, 1.7);
    }
  }

  private updateUndertow(dt: number) {
    const tide = this.undertow!;
    const { phase } = tide;
    const sink = tide.sinkProgress;
    const height = tide.lift.y;
    const hull = tide.hull;
    const trim = Number(this.keys.has('KeyE')) - Number(this.keys.has('KeyQ'));
    tide.advance(dt, this.keys.has('ArrowDown'), this.threads!.count, trim);
    if (trim && height > -1 && tide.phase === 'sailing') this.sound('sail', 0.92);
    if (hull > tide.hull) {
      this.sound('splinter', 1.15);
      this.shipSpray();
    }
    if (tide.phase === 'diving' && phase !== 'diving') {
      this.sound('dive', 0.55);
      this.shipSpray();
    }
    if (tide.phase !== phase && (tide.phase === 'caught' || tide.phase === 'sinking')) {
      this.sound('rumble', 0.16);
      this.sound('creak', 0.45);
      this.shipSpray();
    }
    if (tide.phase === 'caught' && sink < 0.32 && tide.sinkProgress >= 0.32) {
      this.sound('surge', 0.95);
      this.sound('creak', 0.36);
      this.shipSpray();
    }
    if (tide.lift.y > -6 && height <= -6) {
      this.sound('surge', 1.25);
      this.shipSpray();
    }
    if (tide.caught && height > -12 && tide.lift.y <= -12) {
      this.sound('surge', 1.4);
      if (tide.hull) this.shipSpray();
    }
  }

  private updateShipRide(dt: number): void {
    const ride = this.shipRide;
    if (!ride || !this.world?.boats) return;
    const manual = this.threads?.errand === 'board' && (ride.stage === 'ladder' || ride.stage === 'walk');
    const step = this.active && (!manual || this.keys.has('KeyW') || this.keys.has('ArrowUp')) ? dt : 0;
    const player = this.traveler.group;
    const body = ride.actor.body;
    const deck = ride.deck;
    const frame = this.shipFrame(ride.actor);
    const mirror = ride.side < 0;
    const at = this.deckPoint;
    ride.time += step;
    const t = ride.time;
    this.yaw += blendAngle(ride.lastHeading, body.yaw, 1) - ride.lastHeading;
    ride.lastHeading = body.yaw;
    this.moving = this.climbing = false;
    if (ride.stage === 'helm') body.anchored = !!this.undertow?.caught || !this.active && !!this.undertow;
    else {
      // Nobody at the helm: she loses way, then lets go her anchor.
      body.throttle = body.steer = 0;
      if (!body.anchored && boatSpeed(body) < 0.25) body.anchored = true;
    }
    const facingHull = body.yaw - ride.side * Math.PI / 2;
    const turn = 1 - Math.exp(-12 * step);
    let stride = 0;
    let running = false;
    let ascent = 0;
    this.traveler.setSwim(ride.stage === 'grab' && !ride.fromBoat ? 1 - THREE.MathUtils.smoothstep(t, 0, SHIP_GRAB) : 0, 'tread', this.swimmer.phase, 0);
    this.traveler.setWade(0);
    switch (ride.stage) {
      case 'grab': {
        const boat = ride.fromBoat;
        const k = boat ? THREE.MathUtils.smoothstep(t - ALONGSIDE, 0.45, 0.94) : THREE.MathUtils.smoothstep(t, 0, SHIP_GRAB);
        this.targetRotation.setFromAxisAngle(UP, facingHull);
        if (boat) {
          const stand = THREE.MathUtils.smoothstep(t - ALONGSIDE, -0.14, 0.45);
          boat.actor.group.updateMatrixWorld(true);
          ride.start.copy(this.seatLocal(boat.actor));
          ride.start.x = -ride.side * boat.direction * 0.66 * stand;
          ride.start.y = THREE.MathUtils.lerp(ride.start.y, DECK_WALK_Y, stand);
          ride.start.applyMatrix4(boat.actor.group.matrixWorld);
          boat.actor.group.getWorldQuaternion(ride.startRotation).slerp(this.targetRotation, stand);
          this.traveler.setSeated(1 - stand);
          ride.along = 1.72;
        }
        frame.localToWorld(this.climbPoint.copy(this.ladderPoint(ride, ride.along, at)));
        player.position.lerpVectors(ride.start, this.climbPoint, k);
        if (boat) player.position.y += 0.22 * Math.sin(Math.PI * k);
        player.quaternion.slerpQuaternions(ride.startRotation, this.targetRotation, k);
        this.traveler.setAction('reach', 'ropeA', k, Math.min(1, k * 1.5), mirror);
        if (k === 1) {
          if (boat) {
            boat.actor.playerAtWheel = false;
            ride.fromBoat = undefined;
            this.sound('rung', 0.74);
          }
          this.shipStage(ride, 'ladder');
        }
        break;
      }
      case 'ladder':
      case 'down-ladder': {
        const up = ride.stage === 'ladder';
        const rung = Math.floor(ride.along / 0.36);
        ride.along = THREE.MathUtils.clamp(ride.along + (up ? 1 : -1.3) * LADDER_SPEED * step, 0, ride.ladderLength);
        if (rung !== Math.floor(ride.along / 0.36)) this.sound('rung', 0.74);
        this.placeOnShip(frame, this.ladderPoint(ride, ride.along, at), facingHull, turn);
        // Hand over hand: one pull for every rung.
        this.traveler.setAction('ropeA', 'ropeB', 0.5 - 0.5 * Math.cos(Math.PI * ride.along / 0.36), 1, mirror);
        if (step > 0 && this.time >= ride.creakAt) {
          ride.creakAt = this.time + 0.9 + Math.random() * 0.7;
          this.sound('creak', 0.62);
        }
        const p = player.position;
        if (step > 0 && ride.along < 3 && Math.random() < step * (up ? 14 : 5)) {
          this.splashes.emit('drip', p.x + (Math.random() - 0.5) * 0.4, p.y + 0.4 + Math.random() * 0.9, p.z + (Math.random() - 0.5) * 0.4, 1);
        }
        if (up && ride.along >= ride.ladderLength) this.shipStage(ride, 'rail', 0);
        else if (!up && ride.along <= 0) this.shipIntoWater(ride);
        break;
      }
      case 'rail':
      case 'down-rail': {
        const up = ride.stage === 'rail';
        const k = Math.min(1, t / SHIP_RAIL);
        const u = up ? k : 1 - k;
        if (this.threads?.errand === 'board') this.pitch = THREE.MathUtils.lerp(0.06, 0.59, u);
        this.placeOnShip(frame, this.railPoint(ride, u, at), facingHull, turn);
        if (u < 0.45) this.traveler.setAction('ropeA', 'haul', THREE.MathUtils.smoothstep(u, 0, 0.45), 1, mirror);
        else this.traveler.setAction('haul', 'kneeUp', THREE.MathUtils.smoothstep(u, 0.45, 0.8), 1 - THREE.MathUtils.smoothstep(u, 0.8, 1), mirror);
        if (k < 1) break;
        if (up) {
          this.traveler.clearAction();
          this.shipStage(ride, 'walk', 0);
          this.distance = 8.4;
          this.pitch = this.threads?.errand === 'board' ? 0.59 : 0.26;
          this.callbacks.onMessage(`Aboard ${ride.name}, streaming river water across her deck.`);
        } else this.shipStage(ride, 'down-ladder', ride.ladderLength);
        break;
      }
      case 'walk':
      case 'down-walk': {
        const up = ride.stage === 'walk';
        ride.along = THREE.MathUtils.clamp(ride.along + (up ? DECK_WALK : -DECK_WALK * 1.15) * step, 0, ride.walkLength);
        const leg = samplePath(ride.walk, ride.along, at);
        samplePath(ride.walk, ride.along + (up ? 0.12 : -0.12), this.deckAhead);
        ascent = THREE.MathUtils.clamp((this.deckAhead.y - at.y) / 0.12, -1, 1);
        this.placeOnShip(frame, at, body.yaw + leg + (up ? 0 : Math.PI), turn);
        stride = step ? 0.8 : 0;
        this.climbing = Math.abs(ascent) > 0.1;
        if (up && ride.along >= ride.walkLength) {
          this.shipStage(ride, 'helm');
          if (this.threads?.finishErrand('board')) {
            this.putAwayBag();
            this.startVoyage(ride.actor);
            this.setAtmosphere(this.threads.sky);
            this.change.snap(this.homeOutfit);
            this.distance = 10;
            this.pitch = 0.46;
            this.yaw = body.yaw + Math.PI;
            this.checkpoint(true);
            return;
          }
          this.yaw = body.yaw + Math.PI + 0.45;
          // High enough over her quarter to see the captain at the wheel above the poop deck's bulwark.
          if (body.id === PEARL_ID) {
            this.yaw += 0.15;
            this.pitch = 0.42;
          }
          this.callbacks.onMessage(`At the wheel of ${ride.name}. Ease off early to slow down. Climb down the ladder or dive into open water.`);
        } else if (!up && ride.along <= 0) this.shipStage(ride, 'down-rail');
        break;
      }
      case 'helm': {
        const end = ride.walk[ride.walk.length - 1];
        this.placeOnShip(frame, end, body.yaw + deck.facing, 1 - Math.exp(-6 * step));
        if (this.undertow) frame.getWorldQuaternion(player.quaternion);
        if (body.id === PEARL_ID) this.traveler.setAction('helm', 'helm', 1, THREE.MathUtils.smoothstep(t, 0, 0.5));
        else this.traveler.clearAction();
        const input = this.boatInput();
        if (input.throttle && !ride.underway) {
          ride.underway = true;
          this.sound(body.id === PEARL_ID ? 'sail' : 'creak', 0.9);
        } else if (!input.throttle && boatSpeed(body) < 0.3) ride.underway = false;
        if (step > 0 && ride.underway && this.time >= ride.creakAt) {
          ride.creakAt = this.time + 1.7 + Math.random() * 2;
          this.sound('creak', 0.65 + Math.min(0.62, boatSpeed(body) * 0.1));
        }
        this.reportBoatAudio();
        break;
      }
      case 'run': {
        const from = ride.walk[ride.walk.length - 1];
        const dive = deck.dive;
        const toX = dive.x * ride.dive;
        const length = Math.hypot(toX - from.x, dive.y - from.y, dive.z - from.z);
        ride.along = Math.min(length, ride.along + DECK_RUN * step);
        const k = length > 1e-6 ? ride.along / length : 1;
        at.x = THREE.MathUtils.lerp(from.x, toX, k);
        at.y = THREE.MathUtils.lerp(from.y, dive.y, k);
        at.z = THREE.MathUtils.lerp(from.z, dive.z, k);
        this.traveler.clearAction();
        this.placeOnShip(frame, at, body.yaw + Math.atan2(toX - from.x, dive.z - from.z), 1 - Math.exp(-16 * step));
        stride = 1;
        running = true;
        if (ride.along >= length) this.shipStage(ride, 'spring', 0);
        break;
      }
      case 'spring': {
        // Up onto the rail, a crouch, and out over the river.
        const dive = deck.dive;
        const lift = THREE.MathUtils.smoothstep(t, 0, 0.3);
        at.x = dive.x * ride.dive + ride.dive * 0.3 * lift;
        at.y = dive.y + deck.rail * lift;
        at.z = dive.z;
        this.placeOnShip(frame, at, body.yaw + ride.dive * Math.PI / 2, 1 - Math.exp(-16 * step));
        this.traveler.setAction('crouch', 'crouch', 1, THREE.MathUtils.smoothstep(t, 0.22, 0.5));
        if (t >= SHIP_SPRING) {
          this.springFromShip(ride);
          return;
        }
        break;
      }
    }
    if (this.shipRide !== ride) return;
    this.moving = stride > 0;
    const before = Math.floor(this.traveler.stepPhase / Math.PI);
    this.traveler.update(step, stride, running, this.waveTime(), ascent);
    if (stride && before !== Math.floor(this.traveler.stepPhase / Math.PI)) {
      this.sound(running ? 'run' : 'foot', 0.77);
      this.sound('creak', 0.38);
    }
  }

  /** E at the helm: back along the deck, over the rail and down the ladder into the river. */
  private leaveHelm(ride: ShipRide): void {
    if (ride.stage !== 'helm') return;
    ride.underway = false;
    this.traveler.clearAction();
    this.clearInput();
    this.shipStage(ride, 'down-walk', ride.walkLength);
    this.callbacks.onMessage(`You leave ${ride.name}'s helm and make for the ladder. She loses way and drops anchor.`);
  }

  /** Space at the helm: a run to whichever rail has deep, open water below, and over the side. */
  private diveFromShip(ride: ShipRide): void {
    const body = ride.actor.body;
    const physics = this.world?.boats?.physics;
    if (!physics || ride.stage !== 'helm') return;
    if (boatSpeed(body) > 4) {
      this.notice('ship-fast', `Shorten sail first - ${ride.name} is moving too fast to dive from safely.`);
      return;
    }
    const lookX = -Math.sin(this.yaw);
    const lookZ = -Math.cos(this.yaw);
    const reach = body.specs.beam / 2 + 3.5;
    let side = 0;
    let best = -Infinity;
    for (const s of [1, -1]) {
      const outX = Math.cos(body.yaw) * s;
      const outZ = -Math.sin(body.yaw) * s;
      const x = body.x + outX * reach + Math.sin(body.yaw) * ride.deck.dive.z;
      const z = body.z + outZ * reach + Math.cos(body.yaw) * ride.deck.dive.z;
      const depth = WATER_LEVEL - riverBed(x, z);
      if (depth < DIVE_DEPTH || physics.obstacleAt(x, z, 0.6)) continue;
      const score = depth + (outX * lookX + outZ * lookZ) * 3;
      if (score > best) {
        best = score;
        side = s;
      }
    }
    if (!side) {
      this.notice('ship-shallow', `The water beside ${ride.name} is too shallow or crowded to dive into. Sail her out into open river.`);
      return;
    }
    ride.dive = side;
    ride.underway = false;
    this.traveler.clearAction();
    this.clearInput();
    this.shipStage(ride, 'run', 0);
  }

  private springFromShip(ride: ShipRide): void {
    const body = ride.actor.body;
    const player = this.traveler.group;
    const outX = Math.cos(body.yaw) * ride.dive;
    const outZ = -Math.sin(body.yaw) * ride.dive;
    const vx = body.vx + outX * 2.8;
    const vz = body.vz + outZ * 2.8;
    const vy = 3.6;
    const feet = player.position.y;
    const plan = planLeap(player.position.x, feet, player.position.z, vx, vy, vz);
    const heading = body.yaw + ride.dive * Math.PI / 2;
    this.endShipRide(ride);
    this.targetRotation.setFromAxisAngle(UP, heading);
    player.quaternion.copy(this.targetRotation);
    this.swimmer.launch(player.position.x, feet, player.position.z, heading, vx, vy, vz, plan.entry, plan.entry === 'dive' ? 0.3 : 0);
    this.enterWater();
    this.sound('thump', 0.7);
    this.callbacks.onMessage(`Over ${ride.name}'s rail and down into the Ganga! Swim back to her ladder to climb aboard again.`);
  }

  /** At the foot of the ladder: let go and tread water beside her. */
  private shipIntoWater(ride: ShipRide): void {
    const body = ride.actor.body;
    const player = this.traveler.group.position;
    const outward = body.yaw + ride.side * Math.PI / 2;
    this.endShipRide(ride);
    this.swimmer.floatAt(player.x, player.z, outward, this.water().height(player.x, player.z));
    this.enterWater();
    this.splash('tread', player, 0.8);
    this.sound('stroke', 0.5);
    this.callbacks.onMessage(`Back in the river beside ${ride.name}. Her ladder is right here if you want to climb back aboard.`);
  }

  private endShipRide(ride: ShipRide): void {
    const body = ride.actor.body;
    this.shipRide = null;
    body.throttle = body.steer = 0;
    // The Alaknanda goes back to her cruise; she still heaves to while you swim near her.
    if (body.id !== PEARL_ID) body.anchored = false;
    this.traveler.clearAction();
    this.traveler.setSeated(0);
    this.distance = 6;
    this.pitch = 0.15;
    this.reportBoatAudio();
  }

  /** Keeps the chase camera out of a ship's hull and rigging, backing off along the view until it clears her. */
  private clearRigging(ride: ShipRide, distance: number, yaw: number): number {
    const rig = SHIP_RIGS[ride.actor.body.id];
    if (!rig) return distance;
    const body = ride.actor.body;
    const c = Math.cos(body.yaw);
    const s = Math.sin(body.yaw);
    const dirX = Math.sin(yaw) * Math.cos(this.pitch);
    const dirY = Math.sin(this.pitch);
    const dirZ = Math.cos(yaw) * Math.cos(this.pitch);
    const ox = (this.focus.x - body.x) * c - (this.focus.z - body.z) * s;
    const oz = (this.focus.x - body.x) * s + (this.focus.z - body.z) * c;
    const lx = dirX * c - dirZ * s;
    const lz = dirX * s + dirZ * c;
    let exit = Infinity;
    if (Math.abs(lx) > 1e-4) exit = Math.min(exit, ((lx > 0 ? rig.halfWidth : -rig.halfWidth) - ox) / lx);
    if (Math.abs(lz) > 1e-4) exit = Math.min(exit, ((lz > 0 ? rig.bow : rig.stern) - oz) / lz);
    if (dirY > 1e-4) exit = Math.min(exit, (WATER_LEVEL + rig.top - this.focus.y) / dirY);
    return Number.isFinite(exit) ? Math.max(distance, exit + 1.5) : distance;
  }

  private shipSurface(ride: ShipRide): string {
    switch (ride.stage) {
      case 'grab':
      case 'ladder':
      case 'down-ladder': return `On ${ride.name}'s rope ladder`;
      case 'rail':
      case 'down-rail': return `Over ${ride.name}'s rail`;
      case 'helm': return ride.actor.body.id === PEARL_ID ? 'At the wheel of ' + ride.name : 'At the Alaknanda\'s bow';
      case 'run':
      case 'spring': return `Diving from ${ride.name}`;
      default: return `On ${ride.name}'s deck`;
    }
  }

  private updateSwim(dt: number): void {
    const swim = this.swim;
    if (!swim) return;
    const step = this.active ? dt : 0;
    if (this.threads?.mode === 'navik') this.yaw += 2.2 * step * (Number(this.keys.has('KeyQ')) - Number(this.keys.has('KeyE')));
    const water = this.water();
    const running = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const want = this.wantedDirection();
    this.swimControl.x = want.x;
    this.swimControl.z = want.z;
    this.swimControl.fast = running;
    const fromX = swim.x;
    const fromZ = swim.z;
    swim.step(step, this.swimControl, water);
    if (swim.stance !== 'air') this.collideSwimmer(swim);
    this.walked += Math.hypot(swim.x - fromX, swim.z - fromZ);
    this.swimEffects(step, swim, water, running);
    swim.clearEvents();
    if (swim.stance === 'wading' && waterExit(swim.x, swim.z)) {
      this.leaveWater();
      return;
    }
    this.poseSwimmer(step, swim, running);
    this.soak(swim);
  }

  private collideSwimmer(swim: SwimBody): void {
    const physics = this.world?.boats?.physics;
    if (!physics) return;
    const hull = this.swimHull;
    hull.x = swim.x;
    hull.z = swim.z;
    hull.yaw = swim.yaw;
    hull.vx = swim.vx;
    hull.vz = swim.vz;
    // Stretched out, the body is a capsule from fingertips to toes; upright it is round.
    hull.specs.length = SWIMMER_BEAM + (swim.stance === 'wading' ? 0 : (1.9 - SWIMMER_BEAM) * Math.abs(Math.sin(swim.pitch)));
    if (!physics.collideSwimmer(hull)) return;
    swim.x = hull.x;
    swim.z = hull.z;
    swim.vx = hull.vx;
    swim.vz = hull.vz;
  }

  private poseSwimmer(step: number, swim: SwimBody, running: boolean): void {
    const player = this.traveler.group;
    const afloat = swim.stance === 'swimming' || swim.stance === 'under';
    this.swimBlend = THREE.MathUtils.damp(this.swimBlend, afloat ? 1 : 0, afloat ? 6.2 : 6, step);
    this.swimEuler.set(swim.pitch, swim.yaw, 0, 'YXZ');
    this.swimRotation.setFromEuler(this.swimEuler);
    player.quaternion.slerp(this.swimRotation, 1 - Math.exp(-14 * step));
    // The rig pivots about its soles; place them so the hips sit on the simulated body.
    this.hipOffset.set(0, HIP_HEIGHT, 0).applyQuaternion(player.quaternion);
    player.position.set(swim.x - this.hipOffset.x, swim.y - this.hipOffset.y, swim.z - this.hipOffset.z);
    const wading = swim.stance === 'wading';
    const depth = Math.max(0, swim.surface - swim.feet);
    this.moving = this.active && swim.speed > 0.12;
    this.traveler.setAirborne(false);
    this.traveler.setWade(wading ? depth : 0);
    this.traveler.setSwim(this.swimBlend, swim.stroke, swim.phase, swim.roll);
    // The bag comes off to swim and goes back on once the water is below the waist again.
    if (swim.stance === 'swimming' || swim.stance === 'under' || wading && depth > 0.85) this.traveler.setPack(false);
    else if (wading && depth < 0.7) this.traveler.setPack(true);
    if (swim.stance === 'air') {
      this.airTime += step;
      this.underTime = 0;
      this.traveler.setAction('crouch', swim.entry === 'dive' ? 'streamline' : 'pencil', Math.min(1, this.airTime / 0.3), 1);
    } else if (swim.stance === 'under') {
      this.airTime = 0;
      this.underTime += step;
      const pose = swim.entry === 'jump' ? 'pencil' : 'streamline';
      const hold = swim.entry === 'jump' ? 1 - THREE.MathUtils.smoothstep(this.underTime, 0.2, 0.8) : THREE.MathUtils.smoothstep(swim.breath, -0.6, 0.15);
      this.traveler.setAction(pose, pose, 1, hold);
    } else {
      this.airTime = this.underTime = 0;
      this.traveler.clearAction();
    }
    const pace = wading ? Math.min(1, swim.speed / 1.4) : 0;
    this.traveler.update(step, pace, running && wading && depth < 0.35, this.waveTime());
  }

  private splash(kind: SplashKind, at: { x: number; y: number; z: number }, strength: number, dirX = 0, dirZ = 0): void {
    this.splashes.emit(kind, at.x, at.y, at.z, strength, dirX, dirZ);
  }

  private swimEffects(step: number, swim: SwimBody, water: WaterSurface, running: boolean): void {
    const fx = Math.sin(swim.yaw);
    const fz = Math.cos(swim.yaw);
    const waves = this.world?.boats?.physics.waves ?? null;
    for (const event of swim.events) {
      switch (event.kind) {
        case 'stroke':
          this.splash('stroke', event, event.strength, fx, fz);
          this.sound('stroke', event.strength * 1.6);
          break;
        case 'kick':
          this.splash('kick', event, event.strength, -fx, -fz);
          this.sound('kick', event.strength * 1.6);
          break;
        case 'tread':
          this.splash('tread', event, event.strength);
          break;
        case 'dive':
        case 'jump': {
          // A leap into the shallows lands with a slap rather than plunging in.
          const depth = event.y - riverBed(event.x, event.z);
          const shallow = depth < 0.5;
          const strength = shallow ? event.strength * Math.max(0.35, depth * 2) : event.strength;
          this.splash(shallow ? 'land' : event.kind, event, strength);
          waves?.addWake(event.x, event.z, 0.03 + 0.05 * Math.min(1, strength));
          this.sound(event.kind === 'dive' && !shallow ? 'dive' : 'splash', strength);
          break;
        }
        case 'land': {
          const depth = event.y - riverBed(event.x, event.z);
          if (depth > 0.02) {
            this.splash('land', event, event.strength * Math.min(1, depth * 2.5));
            this.sound('splash', event.strength * 0.6);
          } else this.sound('thump', event.strength);
          break;
        }
        case 'surface':
          this.splash('surface', event, event.strength);
          this.sound('gasp', event.strength);
          break;
        case 'submerge':
          this.splash('submerge', event, event.strength, -fx, -fz);
          this.sound('splash', 0.35);
          break;
        case 'swim-off':
          this.splash('wade', event, event.strength + 0.3, fx, fz);
          this.sound('stroke', event.strength);
          break;
        case 'stand':
          this.splash('step', event, 0.6, fx, fz);
          this.sound('step', 0.5);
          break;
      }
    }
    if (step === 0) return;
    const wading = swim.stance === 'wading';
    const depth = swim.surface - swim.feet;
    const count = Math.floor(this.traveler.stepPhase / Math.PI);
    if (wading && count !== this.stepCount && depth > 0.02 && depth < 0.8 && swim.speed > 0.15) {
      // Each footfall in the shallows throws water ahead; deeper water swallows it.
      const side = count % 2 === 0 ? 1 : -1;
      const x = swim.x + fx * 0.28 + fz * side * 0.1;
      const z = swim.z + fz * 0.28 - fx * side * 0.1;
      const strength = THREE.MathUtils.clamp(swim.speed / 2.6, 0.25, 1.3) * (1 - 0.6 * THREE.MathUtils.smoothstep(depth, 0.3, 0.8));
      this.splashes.emit(running && swim.speed > 2.2 ? 'run' : 'step', x, water.height(x, z), z, strength, fx, fz);
      this.sound('step', strength);
    }
    this.stepCount = count;
    this.bowTimer -= step;
    if (wading && depth > 0.4 && swim.speed > 0.2 && this.bowTimer <= 0) {
      // Deeper than the knee, the body pushes a bow wave of its own.
      this.bowTimer = 0.32;
      const x = swim.x + fx * 0.3;
      const z = swim.z + fz * 0.3;
      this.splashes.emit('wade', x, water.height(x, z), z, Math.min(1.2, swim.speed), fx, fz);
    }
    this.wakeTimer -= step;
    if (waves && swim.stance !== 'air' && swim.speed > 0.35 && this.wakeTimer <= 0 && (!wading || depth > 0.4)) {
      this.wakeTimer = THREE.MathUtils.clamp(0.76 / swim.speed, 0.23, 0.6);
      waves.addWake(swim.x - fx * 0.4, swim.z - fz * 0.4, Math.min(0.043, 0.008 + swim.speed * 0.012));
    }
    if (swim.stance === 'under') {
      const axis = swim.axis(this.swimAxis);
      const headX = swim.x + axis.x * HEAD_REACH;
      const headZ = swim.z + axis.z * HEAD_REACH;
      this.bubbleTimer -= step;
      if (this.bubbleTimer <= 0) {
        this.bubbleTimer = 0.12 + Math.random() * 0.1;
        this.splashes.emit('bubbles', headX, water.height(headX, headZ), headZ, 0.6);
      }
    }
    this.splashes.setShadow(0, 0, 0, 0, 0);
  }

  private soak(swim: SwimBody): void {
    if (swim.stance === 'air') return;
    if (swim.stance === 'wading') {
      const depth = swim.surface - swim.feet;
      this.wetLegs = Math.max(this.wetLegs, THREE.MathUtils.clamp(depth / 0.8, 0, 1));
      this.wetBody = Math.max(this.wetBody, THREE.MathUtils.clamp((depth - 0.85) / 0.4, 0, 1));
    } else {
      this.wetLegs = this.wetBody = 1;
    }
    this.traveler.setWet(this.wetLegs, this.wetBody);
  }

  /** Out of the river the clothes dry over about a minute, dripping while they are soaked. */
  private dryOff(step: number): void {
    if (step === 0 || this.wetLegs + this.wetBody === 0) return;
    this.wetLegs = Math.max(0, this.wetLegs - step / 45);
    this.wetBody = Math.max(0, this.wetBody - step / 60);
    this.traveler.setWet(this.wetLegs, this.wetBody);
    const wet = Math.max(this.wetLegs * 0.7, this.wetBody);
    this.dripTimer -= step;
    if (wet < 0.25 || this.dripTimer > 0) return;
    this.dripTimer = 0.05 / wet + Math.random() * 0.12;
    const p = this.traveler.group.position;
    const high = this.wetBody > 0.3 && Math.random() < 0.6;
    this.splashes.emit('drip', p.x + (Math.random() - 0.5) * 0.34, p.y + (high ? 0.9 + Math.random() * 0.45 : 0.3 + Math.random() * 0.3),
      p.z + (Math.random() - 0.5) * 0.34, wet);
  }

  private swimSurface(swim: SwimBody): string {
    if (swim.stance === 'air') return 'In the air';
    if (swim.stance === 'under') return 'Under the Ganga';
    if (swim.stance === 'wading') {
      const depth = swim.surface - swim.feet;
      return depth < 0.05 ? 'Wet river steps' : depth < 0.25 ? 'Ankle-deep in the Ganga' : depth < 0.6 ? 'Knee-deep in the Ganga'
        : depth < 0.9 ? 'Thigh-deep in the Ganga' : 'Waist-deep in the Ganga';
    }
    return swim.stroke === 'crawl' ? 'Front crawl in the Ganga' : swim.stroke === 'breast' ? 'Breaststroke in the Ganga' : 'Treading water';
  }

  /** Test the body, not the look-ahead point, which can be clear on the other side of a hull. */
  private clearHullSight(physics: RiverPhysics, surface: number): void {
    const f = this.swim ? this.lookPoint.set(this.swim.x, Math.max(surface + 0.03, this.swim.headY), this.swim.z) : this.focus;
    const c = this.desiredCamera;
    const baseY = c.y;
    for (let lift = 0; lift <= 4; lift++) {
      c.y = baseY + lift * 0.6;
      if (physics.sightBlocked(f.x, f.y, f.z, c.x, c.y, c.z, surface) >= 1) return;
    }
    if (this.swim) {
      // Close to a gunwale, keep the height and bring the lens over Adi's shoulder.
      const clear = physics.sightBlocked(f.x, f.y, f.z, c.x, c.y, c.z, surface);
      c.x = THREE.MathUtils.lerp(f.x, c.x, clear * 0.8);
      c.z = THREE.MathUtils.lerp(f.z, c.z, clear * 0.8);
      return;
    }
    c.y = baseY;
    const t = physics.sightBlocked(f.x, f.y, f.z, c.x, c.y, c.z, surface);
    const length = c.distanceTo(f);
    c.lerpVectors(f, c, Math.max(0.9, t * length - 0.3) / Math.max(length, 1e-6));
  }

  private bridgeCamera(car: StreetCar) {
    const { jump, jumpTime: t, x, z, crossingTime } = car;
    const { smoothstep, lerp } = THREE.MathUtils;
    const wide = Math.max(1, 0.83 / this.camera.aspect);
    const y = Math.max(0, car.surface) + (jump === 'wreck' ? car.crashClearance : 0);
    const centre = BRIDGE.z + bridgeBend(x);
    const reverse = this.keys.has('KeyC') || jump === 'caught';
    if (reverse && (jump === 'approach' || jump === 'caught')) {
      this.camera.position.set(x - 5.8 * wide, y + 2.42, z + 1.14);
      this.lookPoint.set(x + 7, y + 1.35, centre);
      return;
    }
    const dropped = jump === 'fall' || jump === 'splash' || jump === 'wreck';
    if (jump === 'wreck' && !this.reducedMotion) {
      const inside = Math.abs(z - BRIDGE.z) < 3.3;
      this.camera.position.set(x - 4.2 * wide, car.surface + 2.04, inside ? BRIDGE.z : z + car.jumpSide * 3.4);
      this.lookPoint.set(x - 0.48, y + 0.66, z);
      return;
    }
    if (dropped && x > SPAN.east) {
      const side = Math.sign(z - BRIDGE.z) || -1;
      const weight = jump === 'fall' ? smoothstep(t, 0, 0.38) : 1;
      // Drop the lens down the slot between the straight track and the
      // outer piers before the intact road closes overhead.
      const under = 1 - smoothstep(y, 14.7, 18.2);
      const gap = Math.abs(z - BRIDGE.z) < 3.3 ? 0.42 : Math.max(5.6, Math.abs(z - BRIDGE.z) + 0.62);
      this.shotPosition.set(x + (6.2 + under) * wide, y + lerp(7.4, 1.35, under),
        BRIDGE.z + side * lerp(4.65, gap, under));
      this.camera.position.lerp(this.shotPosition, weight);
      this.lookPoint.lerp(this.shotTarget.set(x, y + 0.55, z), weight);
      return;
    }
    const opening = this.reducedMotion ? 0 : 1 - smoothstep(crossingTime, 0, 2.55);
    const sweep = this.reducedMotion ? 0 : smoothstep(-crossingTime, 0, 2);
    const approach = 1 - smoothstep(x - SPAN.east, 8, 86);
    const pace = smoothstep(car.speed, 12, 53);
    const view = 7.8 + 0.9 * pace + opening * (BRIDGE.lead + 14 + sweep * 6) + approach * 3.5;
    // Follow the arc, not every tap of the steering. Keep the driver in
    // frame while the sight line looks farther around the bend at speed.
    const offset = this.reducedMotion ? car.offset : this.bridgeTrack.value;
    const camZ = centre + offset * 0.78 + (bridgeBend(x + view) - bridgeBend(x)) * 0.82;
    const ahead = bridgeBend(x - 10 - 11 * pace) - bridgeBend(x);
    const wobble = this.reducedMotion || !this.active ? 0 : car.impact * 0.17 + this.trainShake * 0.041;
    this.camera.position.set(x + view, y + 3.48 + opening * 6.6 - sweep * 3.6 + approach * 5.7 + wobble * Math.sin(crossingTime * 31),
      camZ + 3.7 * sweep);
    this.lookPoint.set(x - 5.7 - 1.7 * pace + 22 * opening, y + 0.68 - approach * 1.45,
      centre + 0.63 * offset + ahead * 0.52);
    if (dropped) {
      // Match the flight shot at roof height, then close in outside the truss.
      const fall = 1 - smoothstep(y, 0, FREIGHT.roof);
      const settle = this.reducedMotion || jump !== 'splash' ? 0 : smoothstep(t, 0.06, 1.12);
      const weight = 1 - (this.reducedMotion ? smoothstep(y, 4, FREIGHT.roof) : smoothstep(y, FREIGHT.roof, BRIDGE.surface));
      const distance = this.reducedMotion ? 5.7 : lerp(16.5, 5.22 - 0.48 * settle, fall);
      this.shotPosition.set(x + lerp(4, (3.42 - 0.72 * settle) * wide, fall),
        y + lerp(5.6, 2.85 - 0.53 * settle, fall), z + car.jumpSide * distance * wide);
      this.shotTarget.set(x - lerp(2.8, 0.3, fall), y + lerp(-0.4, 0.57, fall), z);
      this.camera.position.lerp(this.shotPosition, weight);
      this.lookPoint.lerp(this.shotTarget, weight);
      return;
    }
    if (jump === 'approach' || jump === 'armed' || this.reducedMotion && jump === 'soar') return;
    if (car.inTunnel || jump === 'transfer') {
      // Clear the central pier before moving the lens into the left bore.
      const u = car.inTunnel ? 1 : t / FORK.flight;
      const arc = this.reducedMotion ? 0 : Math.sin(Math.PI * smoothstep(u, 0.04, 0.84));
      const chase = smoothstep(u, 0.28, 0.96);
      const settle = this.reducedMotion || jump === 'tunnel' ? 1 : jump === 'land' ? smoothstep(t, 0, FORK.settle) : 0;
      const high = this.reducedMotion ? 4.2 : 6.6;
      this.camera.position.set(x + (lerp(10.8, 6.3 + settle * 1.4, chase) - 2.2 * arc) * wide,
        y + lerp(high, 1.55 + settle * 1.04, chase), z + 8.3 * arc + chase * (1.65 - settle * 1.36));
      this.lookPoint.set(x - 5.4 - 1.8 * settle, y + lerp(-0.65, 0.89, chase), z + (1 - chase) * 1.35);
      return;
    }
    const weight = jump === 'soar' ? smoothstep(t, 0, 0.53) : 1;
    const roof = jump === 'switch' || this.reducedMotion ? 1 : car.carried ? smoothstep(t, 0, 1.06) : 0;
    const fork = 1 - smoothstep(car.wagonX, FORK.prompt + 2, FORK.points + 10);
    const high = this.reducedMotion ? 4.2 : 6.6;
    this.shotPosition.set(x + lerp(4, (7.4 + 3.4 * fork) * wide, roof),
      y + lerp(5.6, this.reducedMotion ? high : lerp(2.04, high, fork), roof),
      z + lerp(car.jumpSide * 16.5 * wide, (1 - fork) * 1.62, roof));
    this.shotTarget.set(x - 2.8 - fork * 2.6, y + lerp(-0.4, lerp(0.8, -0.65, fork), roof), z + fork * 1.35);
    this.camera.position.lerp(this.shotPosition, weight);
    this.lookPoint.lerp(this.shotTarget, weight);
  }

  private get tunnelRush(): number {
    if (!this.car?.inTunnel || this.reducedMotion) return 0;
    return THREE.MathUtils.smoothstep(this.car.speed, 15, 48) *
      (1 - THREE.MathUtils.smoothstep(this.car.x, FORK.landing - 19, FORK.landing));
  }

  private updateCamera(dt: number, snap = false): void {
    const player = this.traveler.group.position;
    const ship = this.shipRide;
    if (this.deckFlight) {
      this.deckFlight.compose(this.camera, this.reducedMotion);
      return;
    }
    if (this.nayaDrive) {
      this.nayaDrive.compose(this.camera, this.reducedMotion, this.reflections && this.post?.enabled === true);
      return;
    }
    if (this.shadow && !this.threads?.complete) {
      this.shadow.compose(this.camera, this.director?.film ?? null, this.reducedMotion);
      return;
    }
    if ((this.threads?.mode === 'story' || this.threads?.mode === 'navik') && this.director?.compose(this.threads,
      this.ride?.actor.playerAtWheel ? this.ride.actor.group : undefined,
      ship?.actor.group ?? (this.pearl.afloat ? this.world?.boats?.actors.get(PEARL_ID)?.group : undefined), this.car?.group,
      this.showcase, this.time - this.showcaseAt, this.worldTime, this.reducedMotion, this.undertow?.eye)) return;
    const onDeck = ship !== null && ship.stage !== 'grab' && ship.stage !== 'ladder' && ship.stage !== 'down-ladder';
    const sailRoute = ship && this.threads?.gate?.vehicle === 'ship';
    const portrait = this.camera.aspect < 0.89;
    const cycling = this.bike.active;
    const temple = !this.ride && !this.mount && !this.swim && !this.climb && !ship && !cycling && landRegion(player.x, player.z) === 'ghats'
      ? this.world?.templeAt(player.x, player.y, player.z) : null;
    if (this.car) {
      this.focus.copy(this.car.group.position);
      this.focus.y += this.car.kind === 'rickshaw' ? 1.2 : 1.08;
    } else if (this.ride && (this.ride.phase === 'sailing' || this.boatFocus)) {
      const boat = this.ride.actor;
      this.focus.copy(boat.group.position);
      this.focus.y += 0.95;
      if (this.boatFocus && boat.boatman) {
        boat.boatman.group.getWorldPosition(this.focus);
        this.focus.y += 0.69;
      }
    } else if (sailRoute) {
      // Lead the hull past the foremast so the gate is visible beside the sails.
      const body = ship.actor.body;
      const lead = portrait && this.threads?.leg?.id === 'ship' ? 11 : 7;
      this.focus.set(body.x + Math.sin(body.yaw) * lead, player.y + 5 - (this.undertow?.lift.y ?? 0), body.z + Math.cos(body.yaw) * lead);
    } else if (ship) {
      // On her ladder the view stays close; on deck it pulls back to take in the whole ship.
      this.focus.set(player.x, player.y + (onDeck ? ship.deck.eye : 1.2), player.z);
    } else if (this.perch.active) {
      // Up the tree or the ladder the view climbs with the body; in a fall it follows the hips.
      const fall = this.perch.airborne ? this.perch.fall : null;
      if (fall) this.focus.set(fall.x, fall.y + 0.4, fall.z);
      else this.focus.set(player.x, player.y + 1.34, player.z);
    } else if (this.lamp.riding) {
      // On the carpet the view rides with the body, a little lower in flight so more of the city shows.
      this.focus.set(player.x, player.y + (this.lamp.flying ? 1.1 : 1.3), player.z);
    } else if (cycling) {
      // Just above the rider's shoulders, from walking up to the bicycle to stepping off it.
      this.focus.set(player.x, player.y + 1.38, player.z);
    } else if (this.swim) {
      // Frame the head, never the hips under the surface, so the view stays above the river.
      const swim = this.swim;
      const axis = swim.axis(this.swimAxis);
      const top = swim.stance === 'wading' ? swim.feet + 1.34 : Math.max(swim.headY + 0.1, swim.surface + 0.12);
      this.focus.set(swim.x + axis.x * HEAD_REACH * 0.4, top, swim.z + axis.z * HEAD_REACH * 0.4);
    } else {
      const shoulder = temple ? -0.45 : 0;
      const height = !this.ride && !this.mount && !this.foot.grounded ? landHeight(player.x, player.z) + FOOT_OFFSET : player.y;
      this.focus.set(player.x + Math.cos(this.yaw) * shoulder,
        height + (this.architectureView && !temple ? 2.54 : 1.34), player.z - Math.sin(this.yaw) * shoulder);
    }
    // Climbing and falling outpace the steady height's slow drift, so it follows them exactly and the springs smooth it.
    this.focus.y = this.cameraHeight.update(this.focus.y, dt, snap || this.perch.active || this.death !== null || this.lamp.riding,
      this.ride || ship ? 0.16 : this.mount || cycling ? 0.3 : this.swim ? 0.1 : temple ? 0.22 : 0.72);
    // Lead the walk a little; a camera that trails the body always reads as sluggish.
    if (this.car && !this.reducedMotion) {
      const { speed, heading } = this.car;
      const lead = this.lookAhead.update(dt, Math.sin(heading) * speed, Math.cos(heading) * speed, this.car.spec.top, 2.1);
      this.focus.x += lead.x;
      this.focus.z += lead.z;
    } else if (!this.ride && !this.mount && !this.climb && !ship && !temple && !this.reducedMotion && !this.perch.active && !this.death && !this.lamp.riding) {
      const bikeSpeed = cycling ? this.bike.speed : 0;
      const vx = this.swim ? this.swim.vx : cycling ? Math.sin(this.bike.heading) * bikeSpeed : this.gait.velocityX;
      const vz = this.swim ? this.swim.vz : cycling ? Math.cos(this.bike.heading) * bikeSpeed : this.gait.velocityZ;
      const lead = cycling ? this.lookAhead.update(dt, vx, vz, BIKE_TOP, 1.6)
        : this.swim ? this.lookAhead.update(dt, vx, vz, 3, 0.72) : this.lookAhead.update(dt, vx, vz, RUN_SPEED, 1.45);
      this.focus.x += lead.x;
      this.focus.z += lead.z;
    } else {
      this.lookAhead.reset();
    }
    this.focus.y += this.reducedMotion ? 0 : this.landingDip.update(dt);
    const navikShip = this.threads?.leg?.id === 'ship';
    const swing = navikShip ? -0.81 : 0.81 * (portrait ? this.camera.aspect : 1);
    const chaseYaw = this.yaw + (sailRoute ? swing : 0);
    const framing = portrait && navikShip ? Math.max(6.5, 5.25 / this.camera.aspect) : portrait ? 6.5 : 5.5;
    const distance = temple ? Math.min(2.6, this.distance) : this.swim ? Math.min(4.8, this.distance)
      : ship && this.threads?.errand === 'board' ? this.distance
      : ship && onDeck ? this.clearRigging(ship, this.distance * (sailRoute ? framing : ship.deck.chase / 8.4), chaseYaw)
        : this.lamp.flying ? Math.max(7, this.distance) : this.distance;
    const dive = this.swim ? THREE.MathUtils.smoothstep(this.swim.surface - this.swim.headY, 0, 1.05) : 0;
    const pitch = this.swim ? Math.min(1.16, Math.max(0.16, this.pitch + this.swimBlend * 0.34) + dive * 0.26) : this.pitch;
    this.desiredCamera.set(
      this.focus.x + Math.sin(chaseYaw) * distance * Math.cos(pitch),
      this.focus.y + Math.sin(pitch) * distance + 0.25,
      this.focus.z + Math.cos(chaseYaw) * distance * Math.cos(pitch),
    );
    // The Pearl coming up is watched over the captain's shoulder; a change of costume in a slow orbit; the lamp's rub in cuts; a leap from the side.
    let shot = this.pearl.shot(player, this.shotPosition, this.shotTarget);
    if (this.bag?.pickup === 'sword') {
      const { elapsed: t, duration } = this.bag;
      const { smoothstep } = THREE.MathUtils;
      const arc = this.reducedMotion ? 0.5 : smoothstep(t, 0.15, duration - 0.36);
      const rise = smoothstep(t, 0.04, 0.49) * (1 - smoothstep(t, 2.1, 2.5));
      const leap = 1 - smoothstep(t, 0.45, 0.91) + smoothstep(t, 1.39, 1.84);
      this.shotPosition.set(player.x + (1.6 + 0.58 * leap) * (portrait ? 1.19 : 1),
        player.y + 1.45 + 0.26 * rise + 0.38 * leap, player.z - 0.87 + 0.61 * arc);
      this.shotTarget.set(player.x - 0.18, player.y + 1.18 + 0.49 * rise + 0.26 * leap, player.z + 0.4 * leap);
      shot = this.reducedMotion ? 0.76 : smoothstep(Math.min(t, duration - t), 0, 0.38);
    } else if (this.bag?.pickup === 'bottle') {
      // Follow his shoulder around the turn; a straight blend to the car passes through his head.
      const { elapsed: t, turn } = this.bag;
      const { smoothstep, lerp } = THREE.MathUtils;
      const lift = this.reducedMotion ? 1 : 1 - smoothstep(t, 0.55, 1.13);
      const orbit = this.reducedMotion ? Number(turn >= 0.5) : turn;
      const angle = lerp(-Math.PI / 2 + 0.27 * lift, this.yaw, orbit);
      const radius = portrait ? 1.4 + 0.4 * lift : 1.19 + 0.13 * lift;
      this.shotPosition.set(player.x + Math.sin(angle) * radius, player.y + 1.45 + 0.33 * orbit, player.z + Math.cos(angle) * radius);
      this.shotTarget.set(player.x - 0.12 * (1 - orbit), player.y + 1.18 + 0.1 * lift + 0.36 * orbit, player.z + (portrait ? 0.17 * lift : 0));
      shot = 1 - smoothstep(orbit, 0.94, 1);
      if (this.reducedMotion) snap = true;
    }
    if (this.prayer > 0) {
      this.shotPosition.set(MANDIR.x - 2.23, player.y + 1.54, MANDIR.z + 0.44);
      this.shotTarget.set(MANDIR.x + 2.14, player.y + 1.12, MANDIR.z);
      shot = THREE.MathUtils.smoothstep(Math.min(this.prayer, 4.8 - this.prayer), 0, 0.67);
    }
    if (shot <= 0) shot = this.change.shot(player, this.shotPosition, this.shotTarget);
    if (shot <= 0) shot = this.lamp.shot(this.shotPosition, this.shotTarget);
    if (shot <= 0) shot = this.perch.shot(player, this.shotPosition, this.shotTarget);
    if (this.showcase) {
      const dressing = this.showcase === 'outfits';
      const t = this.reducedMotion ? 1 : THREE.MathUtils.smoothstep(this.time - this.showcaseAt, 0, dressing ? 3 : 6);
      const stacked = (this.camera.view?.offsetY ?? 0) > 0;
      const angle = dressing ? this.facing() + (0.55 - t * 0.78) * (stacked ? 0.34 : 1) : this.yaw + 0.23 * (1 - t);
      const radius = dressing ? (stacked ? 4.95 : 2.45) : stacked ? 5.4 - 0.6 * t : 5.3 - 1.4 * t;
      const height = dressing ? 1.12 : stacked ? 2.05 - 0.36 * t : 2.7 - 0.9 * t;
      this.shotPosition.set(player.x + Math.sin(angle) * radius, player.y + height,
        player.z + Math.cos(angle) * radius);
      this.shotTarget.set(player.x, player.y + (dressing ? 0.88 : 1.23), player.z);
      shot = 1;
    }
    if (shot > 0) this.desiredCamera.lerp(this.shotPosition, shot);
    if (this.desiredCamera.x - shoreX(this.desiredCamera.z) < RIVER_EDGE || landRegion(this.desiredCamera.x, this.desiredCamera.z) === 'sand') {
      const { x, z } = this.desiredCamera;
      const terrain = (landHeight(x - 0.4, z) + landHeight(x + 0.4, z) + landHeight(x, z - 0.4) + landHeight(x, z + 0.4)) / 4;
      this.desiredCamera.y = Math.max(this.desiredCamera.y, terrain + 0.48);
    }
    // Over open water the lens floats just above the waves instead of dipping under them.
    if (this.desiredCamera.x - shoreX(this.desiredCamera.z) >= RIVER_EDGE) {
      this.desiredCamera.y = Math.max(this.desiredCamera.y, this.water().height(this.desiredCamera.x, this.desiredCamera.z) + 0.42);
    }
    if ((this.swim || (ship && !onDeck)) && this.world?.boats) this.clearHullSight(this.world.boats.physics, this.swim?.surface ?? WATER_LEVEL);
    this.ray.origin.copy(this.focus);
    this.ray.direction.subVectors(this.desiredCamera, this.focus).normalize();
    let limit = this.desiredCamera.distanceTo(this.focus);
    // Out on the bottle, or telling a leap, the lens is placed by hand, far from the walls around the figure.
    for (const solid of this.pearl.closeUp || this.perch.closeUp || this.lamp.cinematic ? [] : this.world?.solidsAt(player.x, player.z, this.mount?.actor.body.id ?? null) ?? []) {
      this.box.min.set(solid.minX - 0.12, solid.minY, solid.minZ - 0.12);
      this.box.max.set(solid.maxX + 0.12, solid.maxY + 0.12, solid.maxZ + 0.12);
      if (this.ray.intersectBox(this.box, this.hit)) {
        limit = Math.min(limit, Math.max(0.7, this.hit.distanceTo(this.focus) - 0.2));
      }
    }
    this.desiredCamera.copy(this.focus).addScaledVector(this.ray.direction, limit);
    if (snap) {
      this.camera.position.copy(this.desiredCamera);
      this.cameraX.set(this.desiredCamera.x);
      this.cameraY.set(this.desiredCamera.y);
      this.cameraZ.set(this.desiredCamera.z);
    } else {
      // A critically damped follow: firm enough to keep up, soft enough to
      // leave the weight of the body in shot.
      const response = this.bag?.pickup || this.car ? 18 : temple ? 16 : this.ride ? 8 : ship ? onDeck ? 6 : 9 : this.swim ? 10 : this.lamp.flying ? 9 : 11;
      this.camera.position.set(
        this.cameraX.update(this.desiredCamera.x, dt, response),
        this.cameraY.update(this.desiredCamera.y, dt, response * 1.15),
        this.cameraZ.update(this.desiredCamera.z, dt, response),
      );
      if (this.camera.position.x - shoreX(this.camera.position.z) >= RIVER_EDGE) {
        this.camera.position.y = Math.max(this.camera.position.y, this.water().height(this.camera.position.x, this.camera.position.z) + 0.3);
      }
    }
    const wantFov = (this.reducedMotion || this.ride || this.mount || ship ? this.baseFieldOfView
      : this.car ? speedFieldOfView(this.baseFieldOfView, Math.abs(this.car.speed), this.car.spec.top, 8) + 13 * this.tunnelRush
      : this.swim ? speedFieldOfView(this.baseFieldOfView, this.swim.speed, 3.5, 4)
      : this.lamp.flying ? speedFieldOfView(this.baseFieldOfView, this.lamp.speed, CARPET.fast, 7)
        : cycling ? speedFieldOfView(this.baseFieldOfView, Math.abs(this.bike.speed), BIKE_TOP, 5)
          : speedFieldOfView(this.baseFieldOfView, this.gait.speed, RUN_SPEED, 4.5)) * this.pearl.zoom * this.change.zoom * this.lamp.zoom;
    if (Math.abs(this.camera.fov - wantFov) > 0.01) {
      this.camera.fov = snap ? wantFov : THREE.MathUtils.lerp(this.camera.fov, wantFov, 1 - Math.exp(-4 * dt));
      this.camera.updateProjectionMatrix();
    }
    // A train on the bridge shakes the footway, and a little of the ground nearby.
    const shake = this.reducedMotion ? 0 : this.trainShake * (this.perch.onBridge ? 0.05 : 0.012) +
      (this.active ? (this.car?.impact ?? 0) * 0.12 : 0);
    if (shake > 0.0005) {
      const t = this.time * 31;
      this.camera.position.x += Math.sin(t) * Math.sin(t * 0.37 + 1.1) * shake;
      this.camera.position.y += Math.sin(t * 1.31 + 2.3) * shake;
      this.camera.position.z += Math.sin(t * 0.83 + 0.4) * Math.sin(t * 0.21) * shake;
    }
    this.lookPoint.set(this.focus.x, this.focus.y + 0.25 - this.swimBlend * 0.28 - dive * 0.86, this.focus.z);
    if (shot > 0) this.lookPoint.lerp(this.shotTarget, shot);
    else if (this.car?.bridge) this.bridgeCamera(this.car);
    else if (this.undertow) this.undertow.compose(this.camera, this.lookPoint, this.reducedMotion);
    this.camera.lookAt(this.lookPoint);
    if (this.debugShot) {
      this.camera.position.copy(this.debugShot.from);
      this.camera.lookAt(this.debugShot.to);
    }
    this.traveler.group.visible = !!this.bag?.pickup || !!this.debugShot || this.camera.position.distanceTo(this.focus) > 0.95;
  }

  private emitSnapshot(): void {
    const { x, z } = this.routePosition;
    const y = this.car?.surface ?? this.traveler.group.position.y;
    const ghat = ghatAt(z);
    const destination = this.waypoint;
    const ride = this.ride;
    const mount = this.mount;
    const swim = this.swim;
    const shipRide = this.shipRide;
    const region = ride || swim || this.climb || shipRide ? 'river' : landRegion(x, z);
    const phaseDuration = ride?.transfer?.duration ?? 1;
    const landing = this.disembarkPath();
    const temple = ride || mount || region !== 'ghats' ? null : this.world?.templeAt(x, y, z) ?? null;
    const boat: RideSnapshot | null = ride ? {
      boatId: ride.dock.id, kind: ride.dock.kind, boatman: ride.dock.boatman, phase: ride.phase,
      speed: boatSpeed(ride.actor.body), throttle: this.boatInput().throttle, steering: this.boatInput().steer,
      distance: ride.actor.body.travelled - ride.initialDistance, grounded: ride.actor.body.grounding > 0.65,
      canDisembark: landing !== null,
      landingRegion: ride.phase === 'sailing' ? landing?.access.region ?? null : boatAccess(ride.actor.body)?.region ?? null,
      collisions: ride.actor.body.collisions - ride.initialCollisions, heading: ride.actor.body.yaw,
      paused: !this.active, progress: ride.phase === 'sailing' ? 1 : Math.min(1, ride.phaseTime / phaseDuration),
    } : null;
    const animal: AnimalRideSnapshot | null = mount ? {
      id: mount.actor.body.id, kind: mount.actor.body.kind, name: mount.actor.body.name, phase: mount.phase, stage: mount.stage,
      speed: Math.abs(mount.actor.body.speed), heading: mount.actor.body.yaw,
      distance: mount.actor.body.travelled - mount.initialDistance, canDismount: this.dismountPath() !== null,
      blocked: mount.actor.body.blocked, gait: animalGait(mount.actor.body),
    } : null;
    const parked = this.parkedBoat && (region === 'sand' || swim) ? this.world?.boats?.getBoat(this.parkedBoat).body : null;
    const parkedLanding = parked ? swim ? parked : boatAccess(parked)?.landing ?? null : null;
    const alongside = swim ? this.climbableBoat(swim)?.dock ?? null : null;
    const ladder = swim ? this.shipLadder(swim) : null;
    const perched = this.perch.active;
    const carpet = this.lamp.riding;
    const cycling = this.bike.active;
    const onFoot = !this.car && !boat && !animal && !swim && !this.climb && !this.leap && !shipRide && !perched && !carpet && !cycling && !this.death && !this.change.active
      && this.foot.grounded;
    const lane = (onFoot || cycling) && region === 'ghats' ? this.world?.galiLaneName(x, z) ?? null : null;
    // Up a lane-house stair or set down by the carpet, well above any lane or step.
    const rooftop = onFoot && region === 'ghats' && y - FOOT_OFFSET - landHeight(x, z) > 3 ? `On a rooftop above ${ghat.name}` : null;
    const perchSurface = this.car?.bridge ? 'Malviya Bridge' : this.car ? 'Driving on Ring Road' : perched ? this.perch.site === 'peepal' ? 'Up in the old peepal' : 'On the Raj Ghat railway bridge'
      : this.lamp.flying ? 'On a flying carpet over Banaras'
        : cycling ? lane ? `Cycling through ${lane}` : 'Cycling along the ghats' : null;
    const shipInput = shipRide ? this.boatInput() : null;
    const heading = this.car?.heading ?? boat?.heading ?? animal?.heading ?? shipRide?.actor.body.yaw
      ?? (this.lamp.flying ? this.lamp.heading : this.yaw + Math.PI);
    const directions = this.cityRoute?.directions({
      x, z, region, heading, car: this.car, boat: !!boat, ship: !!shipRide, flying: this.lamp.flying,
      returnBoat: parkedLanding, landing: boat?.landingRegion,
    }, this.world?.solidsNear(z)) ?? null;
    this.snapshot = {
      threads: this.threads?.view(x, z, this.car?.direction) ?? null,
      errand: this.errandView(),
      bundle: !!this.threads && this.threads.seconds < this.bonusUntil,
      shadow: this.shadow?.fight.view ?? null, undertow: this.undertow?.view ?? null, flightSpeed: this.lamp.speed,
      car: this.car ? { kind: this.car.kind, speed: this.car.speed, direction: this.car.direction,
        roll: this.car.roll, tipped: this.car.tipped, impact: this.car.impact, offset: this.car.offset,
        broken: this.world?.edges?.brokenBoards ?? 0,
        ...this.car.bridge ? { jump: this.car.jump, steeredLeft: this.steeredLeft, steeredRight: this.steeredRight } : {} } : null,
      x, y, z, heading, walking: this.moving, climbing: this.climbing,
      jumping: !ride && !mount && !shipRide && !carpet && !cycling && (perched ? this.perch.airborne : swim ? swim.stance === 'air' : !this.foot.grounded), region,
      location: ghat.id, surface: perchSurface ?? (shipRide ? this.shipSurface(shipRide) : boat ? boat.grounded ? 'Beached gently on sand' : 'Free roaming on the Ganga'
        : swim ? this.swimSurface(swim) : this.climb ? 'Climbing into the boat'
          : animal ? `${animal.gait} on the sandbank` : region === 'sand' ? 'Opposite-bank sand'
            : temple ? `Inside the ${temple.name.toLowerCase()}` : rooftop ?? lane ?? surfaceName(x, z)),
      temple,
      nearby: !onFoot || region === 'sand' ? null : this.world?.placeNear(x, z) ?? null,
      nearBoat: !onFoot ? null : this.world?.boats?.near(this.traveler.group.position) ?? null, ride: boat,
      mount: animal, nearAnimal: !onFoot ? null : this.world?.animals?.near(this.traveler.group.position) ?? null,
      animals: this.world?.animals?.actors.filter(actor => Math.abs(actor.body.z - z) < 190)
        .map(({ body }) => ({ id: body.id, kind: body.kind, x: body.x, z: body.z, name: body.name })) ?? [],
      returnBoat: parked && parkedLanding ? { x: parkedLanding.x, z: parkedLanding.z,
        distance: Math.round(Math.hypot(parkedLanding.x - x, parkedLanding.z - z)), name: parked.dock?.boatman ?? 'Your boatman' } : null,
      swim: swim ? {
        stance: swim.stance, stroke: swim.stroke,
        depth: Math.round((swim.stance === 'wading' ? Math.max(0, swim.surface - swim.feet) : swim.depth) * 10) / 10,
        speed: Math.round(swim.speed * 10) / 10, underwater: swim.submerged,
        boat: alongside ? { boatman: alongside.boatman, kind: alongside.kind } : null,
        ladder: ladder ? this.shipName(ladder.actor.body.id) : null,
      } : null,
      waterAction: this.boatLeap ? 'boat-leap' : this.climb ? 'climb' : this.leap ? 'leap' : null,
      snack: this.snack ? this.snackSnapshot(this.snack) : null,
      ship: shipRide && shipInput ? {
        name: shipRide.name, pearl: shipRide.actor.body.id === PEARL_ID, stage: shipRide.stage,
        speed: Math.round(boatSpeed(shipRide.actor.body) * 10) / 10, throttle: shipInput.throttle, steering: shipInput.steer,
      } : null,
      pearl: this.pearl.phase === 'none' ? null : this.pearl.phase,
      cinematic: !!this.bag?.pickup || this.pearl.cutscene || this.change.cutscene || this.perch.cutscene || this.lamp.cinematic,
      story: this.storyPanel(),
      offer: this.storyOffer(onFoot),
      // Never quite zero while dying, so the interface steps back from the first frame of a fall.
      fade: this.death ? Math.max(0.01, Math.round(this.fade * 100) / 100) : Math.round(this.fade * 100) / 100,
      outfit: this.traveler.outfit,
      lane: rooftop ? null : lane,
      typed: this.commands.text(this.time) || null,
      riverTraffic: this.world?.boats?.physics.boats.filter(body => Math.abs(body.z - z) < 190)
        .map(body => ({ x: body.x, z: body.z, yaw: body.yaw, kind: body.kind })) ?? [],
      fps: Math.round(this.smoothFps), drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles, detailChunks: this.world?.detailChunks ?? 0,
      locked: document.pointerLockElement === this.renderer.domElement, distanceWalked: this.walked,
      destination, directions,
      waypointDistance: directions?.distance ?? (destination ? Math.round(Math.hypot(destination.x - x, destination.z - z)) : null),
    };
    this.callbacks.onSnapshot(this.snapshot);
    const templeId = temple ? `${temple.ghat}:${temple.x}:${temple.z}` : null;
    if (this.started && temple && templeId !== this.lastTemple) {
      this.callbacks.onMessage(`Inside the ${temple.name.toLowerCase()}. The pujari is offering aarti; move quietly and leave through the open doorway.`);
    }
    this.lastTemple = templeId;
    if (this.started && !this.threads && !ride && !mount && region === 'ghats' && this.lastVisited !== ghat.id) {
      this.lastVisited = ghat.id;
      this.callbacks.onVisit(ghat.id);
    }
  }

  private animate = (timestamp: number): void => {
    if (this.disposed || document.hidden || !this.started) { this.frame = 0; return; }
    const elapsed = this.previousTime ? timestamp - this.previousTime : 16.67;
    this.previousTime = timestamp;
    const dt = Math.min(elapsed / 1000, 0.05);
    this.frameDuration += (elapsed - this.frameDuration) * 0.045;
    this.time += dt;
    const paused = this.started && !this.active;
    if (this.active && !this.car?.bridge && !this.shadow) {
      this.yaw += dt * 2.2 * (Number(this.keys.has('KeyZ')) - Number(this.keys.has('KeyC')));
      const tilt = Number(this.keys.has('KeyK')) - Number(this.keys.has('KeyI'));
      if (tilt) this.pitch = THREE.MathUtils.clamp(this.pitch + dt * tilt, -0.28, 1);
    }
    const filmPlaying = !!this.director?.film && !this.filmPaused;
    const sailingFilm = !!this.undertow && filmPlaying;
    // The Pearl sets the pace: while she breaks the surface the whole river runs in slow motion.
    const heldFilm = filmPlaying && this.pearl.holding;
    this.pearl.update(!paused || heldFilm ? dt : sailingFilm ? dt * 0.65 : 0, this.shipRide?.stage === 'helm' && this.shipRide.actor.body.id === PEARL_ID);
    if (this.active && this.pearl.afloat && this.threads?.finishErrand('throw')) {
      this.aimAtErrand();
      this.checkpoint(true);
    }
    if (this.active && this.threads?.errand === 'throw' && this.pearl.phase === 'none' && this.onOwnFeet)
      this.pearl.command(true, false, this.threads.bottle);
    this.perch.tick(paused ? 0 : dt);
    if (!this.shipRide) this.lamp.tick(paused ? 0 : dt);
    this.bike.tick(paused ? 0 : dt);
    // So do a change of costume, a leap from up high, and the rub of the lamp.
    const worldDt = dt * this.pearl.timeScale * this.change.timeScale * this.perch.timeScale * this.lamp.timeScale
      * (this.shadow?.fight.scale ?? 1) * (this.car?.jumpScale ?? 1);
    // The filmed approach follows the voice cursor, not the river clock.
    const riverDt = !paused ? worldDt : !filmPlaying ? 0
      : sailingFilm ? dt * 0.65 : this.shadow ? dt * 0.32 : this.threads?.leg && !this.director?.arrival ? dt : 0;
    this.worldTime += this.threads?.mode === 'navik' ? riverDt : worldDt;
    if (this.parkedKite && riverDt && (this.threads?.leg?.id === 'road' || this.director?.film?.scene.shot === 'depart'))
      this.world?.edges?.step(this.parkedKite, riverDt);
    if (this.prayer > 0) {
      this.prayer = Math.max(0, this.prayer - riverDt);
      if (!this.prayer) {
        this.traveler.clearAction();
        this.aimAtErrand();
      }
    }
    this.change.update(paused ? 0 : worldDt);
    // A mismatched gate catches the vehicle until the player switches skies.
    const gate = this.threads?.gate;
    const hold = !!gate && gate.sky !== this.threads?.sky && atGate(gate, this.routePosition.x, this.routePosition.z);
    if (gate && this.ride) this.ride.actor.body.anchored = hold;
    if (this.undertow) {
      if (this.deckFlight && this.director?.film) {
        const { scene, playback } = this.director.film;
        playback.sample();
        this.deckFlight.sail(scene.shot, playback.progress);
      } else if (this.active) this.updateUndertow(worldDt);
      this.undertow.draw(this.worldTime * (this.reducedMotion ? 0.28 : 1));
    }
    if (gate && this.shipRide) this.shipRide.actor.body.anchored = hold || sailingFilm || !!this.undertow?.caught;
    if (this.car && hold) this.car.speed = 0;
    if (this.shipRide?.fromBoat) this.pullAlongside(this.shipRide);
    if (!this.director?.arrival) this.world?.updateBoats(riverDt, this.traveler.group.position,
      this.ride?.dock.id ?? this.shipRide?.actor.body.id ?? null, this.boatInput(), this.reducedMotion, this.swim);
    this.world?.updateAnimals(paused ? 0 : worldDt, this.traveler.group.position,
      this.mount?.actor.body.id ?? null, this.animalInput(), !!this.mount && this.mount.phase !== 'riding');
    // Boarding, riding, climbing or getting into the river takes both hands.
    const busy = !!(this.ride || this.mount || this.climb || this.leap || this.swim || this.shipRide || this.perch.active || this.bike.active);
    if (this.snack && busy) this.endSnack(true);
    if (this.pearl.holding && (busy || this.boatLeap || this.snack)) this.pearl.stow();
    if (this.lamp.holding && (busy || this.boatLeap || this.snack)) this.lamp.stow();
    this.updateDoorway(paused ? 0 : dt);
    if (this.shadow) {
      if (this.active) {
        const steer = Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft')) - Number(this.keys.has('KeyD') || this.keys.has('ArrowRight'));
        this.shadow.update(dt, steer, this.keys.has('KeyB'));
      }
    } else if (this.director?.arrival) {
      // The arrival director samples both actors at the same voice cursor as the launch.
    } else if (this.nayaDrive && this.director?.film) {
      const { scene, playback } = this.director.film;
      playback.sample();
      if (scene.shot === 'depart' || scene.shot === 'drift') this.nayaDrive.sample(scene.shot, playback.progress, riverDt);
      this.reportBoatAudio();
    } else if (this.car) this.updateCar(this.active && !hold ? this.car.bridge ? worldDt : dt : 0);
    else if (this.death) this.updateDeath(this.active ? dt : 0);
    else if (this.ride && this.boatLeap) this.updateBoatLeap(worldDt);
    else if (this.ride) this.updateRide(worldDt);
    else if (this.shipRide) {
      this.updateShipRide(worldDt);
      if (this.deckFlight && this.director?.film) {
        const { scene, playback } = this.director.film;
        this.deckFlight.pose(scene.shot, playback, this.reducedMotion, () => this.shipSpray());
      }
    }
    else if (this.mount) this.updateMount(worldDt);
    else if (this.climb) this.updateClimb(worldDt);
    else if (this.leap) this.updateLeap(worldDt);
    else if (this.perch.active) this.perch.update(this.active ? worldDt : 0, this.perchControl());
    else if (this.lamp.riding) {
      // The story moves the body; the camera turns with the carpet so the view stays behind it.
      const before = this.lamp.heading;
      const film = this.director?.film;
      if (gate?.vehicle === 'carpet' && film?.scene.shot === 'establish') {
        film.playback.sample();
        this.lamp.flyIn(launchPoint(gate).z, film.playback.progress);
      } else this.lamp.update(this.active ? dt : 0, this.carpetControl());
      if (this.lamp.flying && (this.active || filmPlaying) && this.worldTime >= this.windAt) {
        this.callbacks.onSound?.('flightWind', 0.44 + this.lamp.speed / CARPET.fast * 0.69);
        this.windAt = this.worldTime + 0.45;
      }
      const turned = this.lamp.heading - before;
      this.yaw += Math.atan2(Math.sin(turned), Math.cos(turned));
    } else if (this.bike.active) {
      // The camera turns with the bicycle, and swings round behind it while he gets on.
      const before = this.bike.heading;
      this.bike.update(this.active ? worldDt : 0, this.bikeControl());
      const turned = this.bike.heading - before;
      this.yaw += Math.atan2(Math.sin(turned), Math.cos(turned));
      if (this.bike.mounting && this.active && this.lookPointer === null) {
        const behind = this.bike.heading + Math.PI - this.yaw;
        this.yaw += Math.atan2(Math.sin(behind), Math.cos(behind)) * (1 - Math.exp(-1.6 * dt));
      }
    } else if (this.swim) this.updateSwim(worldDt);
    else {
      this.pearl.pose(worldDt);
      this.change.pose();
      this.lamp.pose(worldDt, this.change.active);
      if (this.prayer > 0) this.traveler.setAction('darshan', 'darshan', 1,
        THREE.MathUtils.smoothstep(Math.min(this.prayer, 4.8 - this.prayer), 0, 0.68));
      const taking = this.bag?.pickup;
      if (taking) this.bag!.pose(this.traveler, riverDt);
      this.updateMovement(worldDt);
      if (taking) {
        if (this.threadLights) this.threadLights.group.visible = !this.bag!.pickup && !this.threads?.errand;
        this.bag!.place(this.traveler);
        if (!this.bag!.pickup) {
          this.clearInput();
          this.emitSnapshot();
        }
      }
      if (!this.death) {
        this.change.place();
        this.lamp.place();
        this.updateSnack(worldDt);
        this.noteSafeSpot();
        // She has gone back down: the captain becomes himself again.
        if (this.homeAfterRecall && this.pearl.phase === 'none' && this.foot.grounded && !this.change.active && !this.snack) {
          this.homeAfterRecall = false;
          this.change.begin(this.homeOutfit, 'home');
        }
      }
    }
    if (this.pearl.phase === 'sunk') {
      this.fade = this.pearl.lostFade;
      if (this.active && this.fade === 1 && this.threads) {
        const lost = this.threads.loseBottle();
        if (lost) {
          this.setActive(false);
          this.leaveRoute();
          this.setAtmosphere(this.threads.sky);
          this.arrive(this.threads.next!.id);
          this.fade = 1;
          this.checkpoint(true, lost);
        }
      }
    } else if (this.car?.jump === 'tunnel') {
      // Keep the road visible if the driver brakes or reverses before the checkpoint.
      this.fade = THREE.MathUtils.smoothstep(this.car.speed, 0, 12)
        * (1 - THREE.MathUtils.smoothstep(this.car.x, BRIDGE.finish + 7, BRIDGE.finish + 24));
    } else if (!this.death && !this.doorway && this.fade > 0 && (!paused || filmPlaying)) {
      const duration = this.threads?.leg?.id === 'lanes' && !this.reducedMotion ? 0.48 : 1.05;
      this.fade = Math.max(0, this.fade - dt / duration);
    }
    if (!this.swim) this.dryOff(this.active ? worldDt : 0);
    this.anchorDriftingBoat();
    this.updateThreads(elapsed);
    // A cut in a cutscene jumps the camera instead of swinging it across the river.
    const cut = this.pearl.cut !== this.pearlCut || this.perch.cut !== this.perchCut || this.lamp.cut !== this.lampCut;
    this.pearlCut = this.pearl.cut;
    this.perchCut = this.perch.cut;
    this.lampCut = this.lamp.cut;
    this.updateCamera(dt, cut);
    if (this.director?.arrival && filmPlaying) this.reportBoatAudio();
    if (!this.director?.arrival && this.active) {
      const boat = this.ride?.actor.body ?? this.shipRide?.actor.body;
      const wind = boat ? Math.hypot(boat.vx, boat.vz) : this.car ? this.car.speed * 0.047 : this.lamp.flying ? this.lamp.speed * 0.16 : 0;
      this.traveler.breeze(this.worldTime, this.reducedMotion || !!this.swim, wind);
    }
    if (this.car && this.nandi) this.nandi.draw(this.car, this.camera, this.worldTime);
    const film = this.director?.film;
    const leg = this.threads?.leg?.id;
    if (leg === 'shadow' || leg === 'flight' && (!this.shipRide || this.deckFlight)) {
      this.world?.setTwilight(twilightAt(leg, film?.scene.shot, film?.playback.progress ?? 0, this.traveler.group.position.z));
    }
    const perch = this.bag?.pickup === 'sword' ? this.bag.elapsed : undefined;
    if (this.rani?.draw(film?.playback.seconds ?? this.worldTime, this.traveler.group.position,
      this.threads?.relic === 'sword', film?.scene.shot, this.reducedMotion, perch,
      perch === undefined ? undefined : this.traveler.crownPosition(this.crown)) && riverDt)
      this.callbacks.onSound?.('macaque', film ? 0.45 : 0.71);
    if (this.active || filmPlaying) this.riverAmbience();
    if (leg === 'road' || !this.threads) {
      const near = Math.hypot(this.traveler.group.position.x - MANDIR.x, this.traveler.group.position.z - MANDIR.z);
      this.world?.updateLantern(film?.playback.seconds ?? this.worldTime, this.threads?.bottle,
        film?.scene.speaker, film?.playback.level);
      if (near < 60 && riverDt && this.worldTime >= this.bellAt) {
        this.callbacks.onSound?.('temple', (film ? 0.23 : 0.43) / (1 + near / 21));
        this.bellAt = this.worldTime + 5.9 + 0.7 * Math.sin(this.worldTime);
      }
      if (near < 26 && riverDt && this.worldTime >= this.marketAt) {
        this.callbacks.onSound?.('market', film ? 0.19 : 0.47);
        this.marketAt = this.worldTime + 2.7 + 0.35 * Math.sin(this.worldTime);
      }
    }
    this.world?.update(this.worldTime, this.traveler.group.position, this.camera, this.reducedMotion, this.bike.footprints,
      !!this.director?.arrival?.focus);
    this.updateLandmarks();
    this.updateTrain(this.threads?.mode === 'navik' ? riverDt : paused ? 0 : worldDt);
    this.updatePour(paused ? 0 : worldDt);
    if (this.nayaDrive && this.parkedKite) {
      const { position, rotation } = this.parkedKite.group;
      this.splashes.setShadow(position.x, position.y + 0.014, position.z, rotation.y, 1, 2.74, 4.74);
    } else if (this.car) {
      const { x, z, surface, heading, spec, tipped } = this.car;
      const contact = !tipped && this.car.grounded;
      this.splashes.setShadow(x, surface + 0.014, z, heading, contact ? 1 : 0, spec.width * 1.41, spec.length * 1.24);
    } else if (!this.swim) {
      const { x, y, z } = this.traveler.group.position;
      const standing = this.foot.grounded && !this.shadow && !this.director?.arrival && !this.ride && !this.mount && !this.climb && !this.leap && !this.shipRide
        && !this.lamp.riding && !this.perch.active && !this.bike.active;
      this.splashes.setShadow(x, y, z, this.facing(), standing ? 0.76 : 0, 1.07, 0.82);
    }
    this.splashes.update(riverDt, this.camera, this.renderer.domElement.height, this.floorAt,
      this.world?.boats?.physics.waves ?? null);
    if (this.magicPool) {
      if (this.magicPool.active) this.magicPool.setPixelScale(this.pixelScale());
      this.magicPool.update(this.deckFlight || this.shadow ? riverDt : paused ? 0 : worldDt, this.camera);
    }
    if (this.marker.visible) {
      this.marker.lookAt(this.camera.position);
      this.marker.scale.setScalar(this.reducedMotion ? 1 : 1 + Math.sin(this.time * 2) * 0.06);
    }
    this.renderFrame(dt);
    this.fpsFrames++;
    this.fpsTime += elapsed;
    if (this.fpsTime >= 1000) {
      this.smoothFps = Math.min(144, this.fpsFrames * 1000 / this.fpsTime);
      this.fpsFrames = this.fpsTime = 0;
    }
    if (timestamp - this.qualityAt > 6500) {
      this.qualityAt = timestamp;
      const fps = 1000 / Math.max(1, this.frameDuration);
      if (this.quality === 'auto' && fps < 40 && this.qualityScale > 0.5) {
        this.qualityScale = Math.max(0.5, this.qualityScale - 0.15);
        this.applyQuality();
      } else if (this.quality === 'auto' && fps > 58 && this.qualityScale < 1) {
        this.qualityScale = Math.min(1, this.qualityScale + 0.04);
        this.applyQuality();
      }
    }
    if (timestamp - this.tickAt > (this.car?.bridge || this.pearl.phase === 'sunk' ? 32 : this.shadow || this.undertow ? 58 : 150)) {
      this.tickAt = timestamp;
      this.tendParkedBoat();
      this.updateMusic();
      this.emitSnapshot();
    }
    this.frame = requestAnimationFrame(this.animate);
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.clearInput();
    this.resizeObserver.disconnect();
    this.cleanupEvents.forEach(cleanup => cleanup());
    if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
    this.endSnack(false);
    this.putAwayBag();
    this.cabinet?.dispose();
    this.pearl.dispose();
    this.perch.dispose();
    this.lamp.dispose();
    this.bike.dispose();
    this.threadLights?.dispose();
    this.shadow?.dispose();
    this.undertow?.dispose();
    this.director?.dispose();
    this.nandi?.dispose();
    this.rani?.dispose();
    this.nayaDrive?.finish();
    this.car?.dispose();
    this.parkedKite?.dispose();
    this.change.dispose();
    this.music?.dispose();
    this.music = null;
    this.trainVoice?.dispose();
    this.trainVoice = null;
    this.train?.dispose();
    this.train = null;
    this.magicPool?.dispose();
    this.magicPool = null;
    this.world?.dispose();
    this.post?.dispose();
    this.traveler.dispose();
    this.splashes.dispose();
    for (const root of [this.marker, this.samples]) {
      root.traverse(item => {
        // Sprites share one geometry across the page; only their material is theirs.
        if (item instanceof THREE.Mesh) item.geometry.dispose();
        else if (!(item instanceof THREE.Sprite)) return;
        const material = (item as THREE.Mesh | THREE.Sprite).material;
        if (Array.isArray(material)) material.forEach(each => each.dispose());
        else material.dispose();
      });
    }
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    if (TEST_HOOKS) delete window.__banaras;
  }
}
