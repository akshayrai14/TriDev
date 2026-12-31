import * as THREE from 'three';
import { ghats } from '../data/ghats';
import type { Ghat, GhatId } from '../data/ghats';
import { GeometryBatch, WorldAssets, weatherUniforms } from './geometry';
import { shadeTree } from './ShadeTree';
import {
  CITY_EDGE, CITY_LEVEL, GALI_EDGE, GHAT_LENGTH, ROUTE_LENGTH, RIVER_EDGE, ghatCenter, groundAt,
  blocksBody, ghatAt, insideSolid, shoreX, surfaceBands, surfaceSlices,
} from './ghatMath';
import type { Solid } from './ghatMath';
import { seededRandom } from './math';
import { BoatmanLibrary } from './Boatman';
import { BoatFleet } from './BoatFleet';
import type { BoatInput } from './boatMath';
import { bridgeRiverShader, RIVER_PIER } from './bridgeRiver';
import { createSandGeometry, inkShader, MAX_WAKES, riverShader, sandEdge, sandHeight, swellSlope, vortexProfile, WATER_LEVEL, waveShader, whirlpoolShader } from './waterMath';
import { markReflected, REFLECTED_LAYER, RiverMirror } from './riverMirror';
import { ghatLayout } from './ghatLayout';
import { buildTemple, templeContains } from './Temple';
import type { TempleSite } from './Temple';
import { RiverLife } from './RiverLife';
import { AnimalFleet } from './AnimalFleet';
import type { AnimalId, AnimalInput } from './animalMath';
import { isDryLand, landRegion, SAND_INLAND_LIMIT } from './landMath';
import { PROP_SLUGS, ReferenceAssets } from './ReferenceAssets';
import type { PropSlug } from './ReferenceAssets';
import { CHAI_STALL } from './stallMath';
import type { StallOffer } from './stallMath';
import { Landmarks, RAJ_BRIDGE } from './Landmarks';
import type { LandmarkPiece } from './Landmarks';
import { buildGali, buildGaliDetail } from './GaliBuilder';
import { galiLampSpot as mathGaliLampSpot, galiLaneName as mathGaliLaneName, galiPlan } from './galiMath';
import type { GaliDoor, GaliLampSpot } from './galiMath';
import { BrassLantern } from './BrassLantern';
import { COUNTER, MANDIR, SHOP, type Bottle } from './relics';
import { standBike } from './bikeStands';
import type { BikeSpot } from './bikeStands';
import { WorldEdges } from './WorldEdges';
import { ASSI_STREAM, STREAM_MOUTH, VARUNA_STREAM } from './edgeMath';
import { FloatingDiyas } from './FloatingDiyas';
import { twilightShader } from './twilight';
import { brokenSpan, namaste, TUNNEL_LIGHTS, upperDeck } from './NamoGhat';
import { rajghatBank } from './RajghatBank';
import { BRIDGE, SHOULDERS, SPAN } from './navik';
import type { CarMotion } from './roadMath';

export type Atmosphere = 'dawn' | 'day' | 'evening';
export interface PlaceDetail {
  ghat: GhatId;
  kind: 'chai' | 'flowers' | 'books' | 'shop';
  title: string;
  text: string;
  x: number;
  z: number;
}
interface GhatChunk {
  ghat: Ghat;
  root: THREE.Group;
  architecture: THREE.Group;
  details: THREE.Group;
  galiArchitecture: THREE.Group;
  galiDetails: THREE.Group;
  center: number;
  solids: Solid[];
  places: PlaceDetail[];
  doors: GaliDoor[];
  /** The ghat's bicycle on its stand, if it keeps one. */
  bikeSpots: BikeSpot[];
  temples: TempleSite[];
  steam: THREE.Vector3 | null;
  /** Whether the scanned props have already been added to this ghat. */
  dressed: boolean;
  /** Whether the gali's windows, shops and wires have been built; they wait until someone comes near. */
  galiDressed: boolean;
  /** Animated riverside people. */
  life: THREE.Group | null;
  lantern?: BrassLantern;
  /** A story place that belongs to this ghat, such as the Assi peepal. */
  landmark: LandmarkPiece | null;
  span?: { intact: THREE.Group; broken: THREE.Group; shoulders: THREE.Group[]; bank: Solid[] };
}
interface GhatBackdrop { root: THREE.Group; skyline: THREE.Group; index: number; center: number }

/** Ghats kept off-scene after the walker leaves, so turning back does not rebuild them. */
const PARKED_CHUNKS = 4;
const SHRINE_LIGHT = 1.8;
const SHRINE_REACH = 6;
const HAZE_RADIUS = 600, HAZE_SLICES = 512;
const RIDGE_HEIGHTS = [96, 72, 49, 27];
const DAWN_LIGHT = [0.65, 0.34, -0.8];
const NO_SOLIDS: readonly Solid[] = [];

/** How far a local x lies outside the lanes, which run from the city edge back to the Ring Road. */
const outsideLanes = (local: number) => local > CITY_EDGE ? local - CITY_EDGE : local < GALI_EDGE ? GALI_EDGE - local : 0;

/**
 * Computes a built subtree's matrices once and stops three recomposing them
 * every frame. `live` is skipped so its descendants keep updating.
 */
function freezeStatic(node: THREE.Object3D, live: THREE.Object3D | null): void {
  node.updateMatrixWorld(true);
  const settle = (item: THREE.Object3D) => {
    if (item === live || item.userData.hinged) return;
    item.matrixAutoUpdate = false;
    item.matrixWorldAutoUpdate = false;
    for (const child of item.children) settle(child);
  };
  settle(node);
}

const palette = {
  stone: '#c8b08c', trim: '#e5d0a9', shadow: '#53483e', wood: '#70513b',
  red: '#a75843', blue: '#617e84', cream: '#eee0bd', brass: '#b9904d',
  leaf: '#697e53', darkLeaf: '#4f6650', clay: '#b77751',
};

/** The washes the riverfront's smaller houses wear between the ghats' own stone and plaster. */
const HOUSE_PAINTS = ['#ead2a2', '#e4a341', '#d3836c', '#77abbe', '#83b6ab', '#e4be57', '#e6e0d2', '#c96743', '#c9a1ae'];
/** Wooden shutters, painted and repainted in the blues, greens and rust reds of the old city. */
const SHUTTER_PAINTS = ['#4f7f8c', '#2f6a73', '#5d7f5a', '#3d5f86', '#8e4f36', '#6b4a36', '#657c76'];
/** Saris, dhotis and gamchhas drying on the roofs. */
const CLOTHES = ['#b8322c', '#e0862f', '#d0568c', '#e8c547', '#2f76b5', '#7a3f8f', '#efe8d8', '#3c8c6e'];
/** Sign-atlas boards a riverfront house might paint up under its cornice: guest house, cafe, books, lassi, boats. */
const FACADE_SIGNS = [85, 86, 88, 89, 92];

/** About half the riverfront's smaller houses take a wash of their own instead of their ghat's colour. */
function housePaint(color: string, ghatIndex: number, z: number): string {
  const pick = Math.abs(Math.round(ghatIndex * 7.3 + z * 1.7));
  return pick % 2 ? color : HOUSE_PAINTS[(pick >> 1) % HOUSE_PAINTS.length];
}

/** Vessels and baskets that belong on a dry terrace, resting against a wall. */
const TERRACE_PROPS: readonly PropSlug[] = [
  'brass_pot_01', 'planter_pot_clay', 'ceramic_pot', 'wicker_basket_01',
  'wicker_basket_02', 'wooden_bucket_01', 'brass_vase_02', 'metal_jug',
];

const WATER_HALF_X = 130, WATER_HALF_Z = 160;
const VORTEX_CLEARANCE = 1.8;

export class GhatWorld {
  crossing = false;
  bridgeCar: CarMotion | null = null;
  readonly assets = new WorldAssets();
  readonly landmarks = new Landmarks(this.assets);
  readonly root = new THREE.Group();
  readonly sun = new THREE.DirectionalLight('#ffe0b4', 3.1);
  readonly ambient = new THREE.HemisphereLight('#e6e0d3', '#a78b6b', 2.0);
  readonly people = new BoatmanLibrary();
  /** The riverfront mirrored in the Ganga, drawn before each frame that shows the river. */
  readonly mirror = new RiverMirror(WATER_LEVEL);
  /** Branches switched off while the mirror draws, refilled each time. */
  private mirrorHidden: THREE.Object3D[] = [];
  boats: BoatFleet | null = null;
  animals: AnimalFleet | null = null;
  /** The Ring Road, its traffic, the forest past it and the two streams at either end of the ghats. */
  edges: WorldEdges | null = null;
  private chunks: GhatChunk[] = [];
  private loaded = new Map<number, GhatChunk>();
  private parked = new Map<number, GhatChunk>();
  private solidCache = new Map<number, readonly Solid[]>();
  private backdrops = new Map<number, GhatBackdrop>();
  private life = new RiverLife(this.assets, this.people, Math.floor(Math.random() * 0x7fffffff));
  private viewFrustum = new THREE.Frustum();
  private viewMatrix = new THREE.Matrix4();
  private chunkSphere = new THREE.Sphere(new THREE.Vector3(), 28);
  private shrineLights = [new THREE.PointLight('#ffc577', SHRINE_LIGHT, SHRINE_REACH, 1.5),
    new THREE.PointLight('#ffc577', SHRINE_LIGHT, SHRINE_REACH, 1.5)];
  private waterAreasDirty = true;
  private birds: THREE.InstancedMesh | null = null;
  /** Leaf-bowl lamps drifting away from the aarti ghats in the evening. */
  private diyas: FloatingDiyas | null = null;
  private dummy = new THREE.Object3D();
  private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly haze: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private water: THREE.Mesh;
  private farWater: THREE.Mesh;
  private readonly vortexRelief = { value: 0 };
  private readonly swimmer = new THREE.Vector4(0, 0, 0, 0);
  private readonly bridgeFlow = new THREE.Vector4(0, 0, -1, 0);
  private disposed = false;
  private atmosphere: Atmosphere = 'dawn';
  private farDistance = 280;
  private midDistance = 102;
  private detailDistance = 43;
  private sunDirection = new THREE.Vector3(0.52, 0.17, -0.84).normalize();
  private lampMaterials = new Set<THREE.MeshStandardMaterial>();
  private steam: THREE.Points | null = null;
  private elapsed = 0;
  private references: ReferenceAssets | null = null;
  private propsReady = false;
  private ambientBase = 1.05;
  private skyFill = 1;
  private sunPower = 3.1;
  private sunBase = '#ffd9a4';
  private twilight = 0;
  /** Builds a newly streamed ghat's shaders ahead of its first frame. The engine sets it once the riverfront stands. */
  prewarm: ((object: THREE.Object3D) => void) | null = null;
  onPotBreak: ((x: number, y: number, z: number) => void) | null = null;

  constructor(private scene: THREE.Scene, renderer?: THREE.WebGLRenderer) {
    this.root.name = 'Banaras - 84 connected riverfronts';
    // The world never moves, so it must not re-flag every descendant as dirty each render.
    this.root.matrixAutoUpdate = false;
    this.root.add(...this.shrineLights);
    scene.add(this.root, this.sun, this.sun.target, this.ambient);
    this.references = renderer ? new ReferenceAssets(renderer) : null;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -34;
    this.sun.shadow.camera.right = 34;
    this.sun.shadow.camera.top = 34;
    this.sun.shadow.camera.bottom = -34;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 155;
    this.sun.shadow.normalBias = 0.024;
    this.sun.shadow.bias = -0.00008;
    this.sun.shadow.radius = 2.2;
    this.sky = this.createSky();
    this.haze = this.createHaze();
    // The sky follows each eye. The foothills meet the river at the same
    // elevation in both passes instead of rising with the aerial camera.
    for (const distant of [this.sky, this.haze]) {
      distant.frustumCulled = false;
      distant.onBeforeRender = (_renderer, _scene, eye) => {
        distant.matrixWorld.copyPosition(eye.matrixWorld);
        if (distant === this.haze) distant.matrixWorld.elements[13] = WATER_LEVEL;
      };
    }
    this.water = this.createWater();
    this.farWater = this.createWater(false);
    this.createFarBank();
    for (const item of [this.sun, this.ambient, ...this.shrineLights, this.sky, this.haze]) item.layers.enable(REFLECTED_LAYER);
    this.setAtmosphere('dawn');
  }

  async build(progress: (message: string) => void): Promise<void> {
    // The constructor starts the sky request. Let the terrain have the rest
    // of the bandwidth until the first frame is ready.
    progress('Unrolling sandstone, boat timber and handwoven cotton');
    await this.assets.prepareGeneratedTextures();
    if (this.disposed) return;
    this.people.applyCloth(this.assets.materialMaps('linen'), this.assets.materialMaps('gamcha'));
    progress('Hanging the sky and letting it light the stone');
    await this.applyEnvironment();
    if (this.disposed) return;
    progress('Opening the lanes around Assi');
    this.streamBackdrops(ghatCenter(ghats[0]), 0);
    await new Promise<void>(resolve => window.setTimeout(resolve, 0));
    if (this.disposed) return;
    progress('Running the Ring Road behind the lanes, and the forest past it');
    this.edges = new WorldEdges(this.assets, this.sunDirection, this.mirror, material => this.lampMaterials.add(material));
    this.root.add(this.edges.group);
    this.edges.setFar(this.farDistance, 1);
    await new Promise<void>(resolve => window.setTimeout(resolve, 0));
    if (this.disposed) return;
    this.ensureAround(ghatCenter(ghats[0]));
    if (this.disposed) return;
    progress('Mooring the boats and putting the chai on');
    this.createBoats();
    this.animals = new AnimalFleet(this.assets);
    this.root.add(this.animals.group);
    this.createBirds();
    this.createSteam();
    this.diyas = new FloatingDiyas(this.assets, this.mirror);
    this.scene.add(this.diyas.group);
    this.setAtmosphere(this.atmosphere);
  }

  /** Keep the terrain one stop ahead of the fog, including both endpoints of a camera cut. */
  private streamBackdrops(z: number, cameraZ: number): void {
    const reach = this.farDistance + GHAT_LENGTH;
    for (const [index, backdrop] of this.backdrops) {
      if (Math.min(Math.abs(backdrop.center - z), Math.abs(backdrop.center - cameraZ)) > reach + GHAT_LENGTH * 2) {
        this.assets.disposeBatches(backdrop.root);
        this.backdrops.delete(index);
      }
    }
    for (const center of [z, cameraZ]) {
      const first = Math.max(0, Math.floor((-center - reach) / GHAT_LENGTH));
      const last = Math.min(ghats.length - 1, Math.floor((-center + reach) / GHAT_LENGTH));
      for (let i = first; i <= last; i++) {
        if (this.backdrops.has(i)) continue;
        const backdrop = this.buildBackdrop(ghats[i]);
        freezeStatic(backdrop.root, null);
        this.backdrops.set(i, backdrop);
      }
    }
  }

  /**
   * Lights the world from a captured sky. Image-based lighting is what stops
   * stone reading as flat paint: every surface picks up the colour of the sky
   * above it and the warmth bouncing off the river. The procedural sky stays as
   * a fallback if the capture is unavailable.
   */
  private async applyEnvironment(): Promise<void> {
    const mood = this.atmosphere;
    const sky = await this.references?.environment(mood);
    if (this.disposed || !sky || mood !== this.atmosphere) return;
    this.scene.environment = sky.texture;
    // The capture supplies sky fill only. Held at full strength it swamps the
    // key light and the contact shadows disappear, so it sits well under the
    // sun and the hand-placed ambient steps back almost to nothing.
    this.scene.background = sky.texture;
    this.scene.backgroundIntensity = mood === 'evening' ? 0.47 : mood === 'dawn' ? 0.58 : 0.8;
    this.scene.backgroundBlurriness = 0.015;
    // A late capture still supplies the reflections, but must not turn the sun back on.
    if (this.twilight > 0) return;
    this.scene.environmentIntensity = this.skyFill = mood === 'evening' ? 0.26 : mood === 'dawn' ? 0.4 : 0.46;
    this.sky.visible = false;
    this.ambient.intensity = this.ambientBase * 0.18;
    // Take the tint from the capture, but only part way: the brightest texel in
    // an HDR sky is often close to clipped white, and a literal copy drains the
    // warmth the mood was chosen for.
    this.sun.color.set(this.sunBase).lerp(new THREE.Color(sky.sun.color.r, sky.sun.color.g, sky.sun.color.b), 0.35);
  }

  /** Streams the scanned props in, then dresses every ghat already standing. */
  async loadProps(): Promise<void> {
    if (!this.references) return;
    await this.references.loadProps(PROP_SLUGS);
    if (this.disposed) return;
    this.propsReady = true;
    for (const chunk of this.chunks) this.dressAndFreeze(chunk);
  }

  private dressAndFreeze(chunk: GhatChunk): void {
    if (chunk.dressed) return;
    this.dressChunk(chunk);
    if (!chunk.dressed) return;
    freezeStatic(chunk.details, null);
    this.solidCache.clear();
    this.prewarm?.(chunk.details);
  }

  /** Builds a ghat's gali dressing the first time someone comes near the lanes. */
  private dressGali(chunk: GhatChunk): void {
    if (chunk.galiDressed) return;
    chunk.galiDressed = true;
    buildGaliDetail(chunk.ghat, chunk.galiArchitecture, chunk.galiDetails, this.assets);
    freezeStatic(chunk.galiArchitecture, null);
    freezeStatic(chunk.galiDetails, null);
    this.prewarm?.(chunk.galiArchitecture);
    this.prewarm?.(chunk.galiDetails);
  }

  async prepareNativeAssets(): Promise<void> {
    await this.assets.prepareGeneratedTextures();
    this.people.applyCloth(this.assets.materialMaps('linen'), this.assets.materialMaps('gamcha'));
    this.life = new RiverLife(this.assets, this.people, 0x78453);
  }

  nativeGhatAsset(id: GhatId) {
    const ghat = ghats.find(item => item.id === id);
    if (!ghat) throw new Error(`Unknown native-export ghat: ${id}`);
    const backdrop = this.buildBackdrop(ghat);
    const chunk = this.buildGhat(ghat);
    this.dressGali(chunk);
    chunk.lantern?.dress(chunk.galiDetails);
    const actors = this.life.nativeActors(id);
    chunk.root.name = 'GhatDetail';
    chunk.root.position.z = 0;
    chunk.architecture.visible = true;
    chunk.details.visible = true;
    chunk.galiArchitecture.visible = true;
    chunk.galiDetails.visible = true;
    backdrop.skyline.name = 'GhatBackdrop';
    backdrop.skyline.removeFromParent();
    return {
      detail: chunk.root,
      backdrop: backdrop.skyline,
      metadata: { id, index: ghat.index, center: chunk.center, solids: chunk.solids, places: chunk.places,
        temples: chunk.temples, actors },
    };
  }

  nativeCruiserAsset(): THREE.Group {
    this.createBoats();
    const actor = this.boats?.actors.get('alaknanda');
    if (!actor) throw new Error('The Alaknanda model was not created.');
    const model = actor.group.clone(true);
    model.name = 'Alaknanda';
    model.position.set(0, 0, 0);
    model.rotation.set(0, 0, 0);
    return model;
  }

  private buildBackdrop(ghat: Ghat): GhatBackdrop {
    const root = new THREE.Group();
    root.name = `${ghat.name} - terrain and distant silhouette`;
    const center = ghatCenter(ghat);
    root.position.z = center;
    const skyline = new THREE.Group();
    root.add(skyline);
    this.root.add(root);
    const base = new GeometryBatch(this.assets);
    const sandstone = [palette.stone, '#dbb08a', '#c4a080', '#d2b391', '#bf9376', '#c5b195'];
    const stone = this.assets.material(ghat.quiet ? '#b4a798' : sandstone[ghat.index % sandstone.length], 'stone');
    const trim = this.assets.material(palette.trim, 'stone');
    for (const slice of surfaceSlices(ghat.index)) {
      const startX = shoreX(slice.start);
      const shift = shoreX(slice.end) - startX;
      for (const band of surfaceBands(slice.height, ghat.index)) {
        base.slab(stone, startX + band.from, startX + band.to, shift, slice.start - center, slice.end - center, band.height);
        if (band.nose) {
          const edge = band.nose === 'to' ? band.to - 0.035 : band.from;
          base.slab(trim, startX + edge, startX + edge + 0.035, shift, slice.start - center, slice.end - center, band.height + 0.006, band.height - 0.05);
        } else if (band.to < RIVER_EDGE && band.to - band.from < 1) {
          base.slab(trim, startX + band.to - 0.035, startX + band.to, shift, slice.start - center, slice.end - center, band.height + 0.006, band.height - 0.05);
        }
      }
      if (ghat.style === 'striped') {
        for (const band of surfaceBands(slice.height, ghat.index).filter(band => !band.nose && band.to <= RIVER_EDGE && band.to - band.from < 1)) {
          const paint = this.assets.material(band.from < 3 ? '#e9dec3' : '#c7ae8d', 'plaster');
          base.slab(paint, startX + band.from, startX + band.to, shift,
            slice.start - center, slice.end - center, band.height + 0.014, band.height - 0.035);
          if (band.from < -4) {
            base.slab(this.assets.material('#ac5140', 'plaster'), startX + band.to - 0.016, startX + band.to + 0.016, shift,
              slice.start - center, slice.end - center, band.height - 0.025, band.height - 0.19);
          }
        }
      }
    }
    base.finish(root);
    const distant = new GeometryBatch(this.assets);
    const { front, y, houses } = ghatLayout(ghat);
    const facade = this.assets.material(ghat.color, 'plaster');
    for (const house of houses) {
      const height = y - house.base + house.height;
      distant.box(this.assets.material(house.color, 'plaster'), house.front - house.depth / 2, house.base + height / 2,
        house.z, house.depth, height, house.width);
      distant.box(trim, house.front - house.depth / 2, y + house.height + 0.15, house.z, house.depth + 0.4, 0.3, house.width + 0.4);
      if (Math.abs(center - BRIDGE.z) < 205) {
        const shutters = this.assets.material('#58473d', 'plaster');
        const bays = Math.max(2, Math.floor(house.width / 2.8));
        for (let floor = 1.36; floor < house.height - 0.6; floor += 3.05) {
          for (let k = 0; k < bays; k++) {
            const z = house.z + (k + 0.5 - bays * 0.5) * house.width / bays;
            distant.box(shutters, house.front, y + floor, z, 0.11, 1.72, 1.06);
            distant.box(trim, house.front + 0.23, y + floor + 0.94, z, 0.52, 0.12, 1.51);
          }
        }
        distant.box(facade, house.front - 2.7, y + house.height + 1.37, house.z, 3.1, 2.45, 3.75);
        distant.box(trim, house.front - 2.7, y + house.height + 2.65, house.z, 3.32, 0.19, 4);
      }
    }
    if (ghat.appearance.plan === 'fort') {
      distant.box(facade, front - 5.85, y + 5.5, 0, 8.2, 11, 23);
      for (const side of [-1, 1]) {
        distant.cylinder(facade, front - 2.35, y + 7.5, side * 9.7, 2.15, 15);
        distant.ball(trim, front - 2.35, y + 16, side * 9.7, 2.1, 1.5, 2.1);
      }
    } else if (ghat.appearance.plan === 'waterworks') {
      distant.cylinder(trim, front - 3, y + 8.5, 0, 1, 17);
      distant.cylinder(facade, front - 3, y + 15, 0, 2.8, 4.2);
    } else if (ghat.appearance.deity !== 'none') {
      const scale = ghat.id === 'assi' ? 0.9 : 1;
      distant.box(facade, front - 2.36 * scale, y + 1.5 * scale, 0, 4.6 * scale, 3 * scale, 4.8 * scale);
      if (ghat.appearance.plan === 'pagoda') {
        for (let i = 0; i < 3; i++) distant.add(this.assets.roof, this.assets.material('#514a42', 'wood'),
          front - 2.36, y + 4.1 + i * 2.05, 0, 4.5 - i, 1.3, 4.5 - i, Math.PI / 4);
      } else distant.add(this.assets.cone, facade, front - 2.36 * scale, y + 4.8 * scale, 0, 1.45 * scale, 3.7 * scale, 1.45 * scale);
    }
    const plan = galiPlan(ghat.index);
    for (let i = 0; i < Math.min(8, plan.houses.length); i++) {
      const house = plan.houses[i];
      distant.box(this.assets.material(house.color, 'plaster'), house.x, house.baseY + house.height / 2, house.z - center,
        house.depth, house.height, house.width);
    }
    distant.finish(skyline, false);
    markReflected(root);
    return { root, skyline, index: ghat.index, center };
  }

  private buildGhat(ghat: Ghat): GhatChunk {
    const root = new THREE.Group();
    root.name = `${ghat.name} - close architecture and daily life`;
    const { center, front, edge, y: upper, houses } = ghatLayout(ghat);
    root.position.z = center;
    const architecture = new THREE.Group();
    const details = new THREE.Group();
    const galiArchitecture = new THREE.Group();
    const galiDetails = new THREE.Group();
    galiArchitecture.name = 'Galli mid detail';
    galiDetails.name = 'Galli close detail';
    root.add(architecture, details, galiArchitecture, galiDetails);
    this.root.add(root);
    const chunk: GhatChunk = {
      ghat, root, architecture, details, galiArchitecture, galiDetails, center,
      solids: [], places: [], doors: [], bikeSpots: [], temples: [], steam: null, dressed: false, galiDressed: false, life: null, landmark: null,
    };
    const base = new GeometryBatch(this.assets);
    const mid = new GeometryBatch(this.assets);
    const close = new GeometryBatch(this.assets);
    const random = seededRandom(ghat.index * 1139 + 993);
    const x = shoreX(center);
    const profile = ghat.appearance;
    const stone = this.assets.material(palette.stone, 'stone');
    const trim = this.assets.material(palette.trim, 'stone');
    const wood = this.assets.material(palette.wood, 'wood');
    const dark = this.assets.material(palette.shadow);
    const cream = this.assets.material(palette.cream, 'plaster');
    const solid = (cx: number, cy: number, cz: number, w: number, h: number, d: number) => {
      chunk.solids.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: center + cz - d / 2, maxZ: center + cz + d / 2, minY: cy, maxY: cy + h });
    };
    for (const site of houses) {
      const paint = site.palace ? site.color : housePaint(site.color, ghat.index, site.z);
      this.house(base, mid, close, site.front, upper, site.z, site.width, site.height, site.depth, this.assets.material(paint, 'plaster'), site.palace);
      if (upper > site.base) base.box(stone, site.front - site.depth / 2, (site.base + upper) / 2,
        site.z, site.depth, upper - site.base + 0.04, site.width);
      solid(site.front - site.depth / 2, site.base, site.z, site.depth, site.height + upper - site.base + 0.6, site.width);
    }
    if (profile.plan === 'fort') {
      this.fort(base, mid, close, front - 2.35, upper, 0);
      solid(front - 5.85, upper, 0, 8.2, 11.5, 23);
      for (const side of [-1, 1]) solid(front - 2.35, upper, side * 9.7, 4.3, 17, 4.3);
    } else if (profile.plan === 'palace') {
      for (const side of [-1, 1]) this.chhatri(base, front - 1.2, upper + profile.height + 0.4, side * 9, 1.2, 2.0);
      if (profile.height > 13) this.chhatri(base, front - 3, upper + profile.height + 0.3, 0, 1.7, 2.5);
      if (ghat.style === 'observatory') this.observatory(mid, front - 5, upper + profile.height + 0.5, 1);
      if (['shivala', 'darbhanga'].includes(ghat.id)) {
        mid.sign(85, front + 0.08, upper + 4.9, 0, 4.4, 0.65, Math.PI / 2);
        for (let i = -2; i <= 2; i++) this.pot(close, front + 0.6, upper + 3.48, i * 4, 0.19, true);
      }
    } else if (profile.plan === 'arcade') {
      for (let i = -1; i <= 1; i++) {
        base.cylinder(cream, front - 4.5, upper + profile.height + 0.9, i * 6.8, 2.5, 2);
        base.ball(cream, front - 4.5, upper + profile.height + 2.2, i * 6.8, 2.65, 2.3, 2.65);
      }
      for (let i = 0; i < 7; i++) this.window(mid, front + 0.06, upper + 0.1, -10.2 + i * 3.4, 2.25, 3.1, null);
    } else if (profile.plan === 'waterworks') {
      this.waterworks(base, mid, close, front - 3, upper);
      solid(front - 3, upper, 0, 5.8, 18, 5.8);
    }
    if (profile.deity !== 'none' && !ghat.quiet) {
      const scale = ghat.id === 'assi' ? 0.9 : 1;
      const shrineX = front - 2.36 * scale;
      const temple = buildTemple(this.assets, base, mid, ghat.id, shrineX, upper, 0, center,
        ghat.color, profile.deity, scale, profile.plan === 'pagoda');
      chunk.temples.push(temple.site);
      chunk.solids.push(...temple.solids);
      if (profile.plan === 'pagoda') this.pagoda(base, mid, close, shrineX, upper, 0);
      this.garland(close, temple.site.entryX + 0.02, upper + 2.5 * scale, -0.85, 1.7);
      if (profile.deity === 'shiva') {
        this.nandi(mid, close, front + 0.6, upper, -3.8);
        solid(front + 0.6, upper, -3.8, 0.9, 0.87, 1.15);
      }
    }
    if (profile.plan === 'gateway') {
      for (const side of [-1, 1]) {
        base.box(trim, front + 0.5, upper + 2, side * 3.6, 1.6, 4, 1.1);
        solid(front + 0.5, upper, side * 3.6, 1.6, 4, 1.1);
      }
      base.box(trim, front + 0.5, upper + 4.3, 0, 2.2, 0.6, 8.8);
      solid(front + 0.5, upper + 4, 0, 2.2, 0.6, 8.8);
      for (let i = -3; i <= 3; i++) close.ball(this.assets.material(palette.brass), front + 1.62, upper + 4.3, i, 0.09);
    }

    if (ghat.id === 'scindia') {
      const tilted = new THREE.Group();
      const templeBase = new GeometryBatch(this.assets);
      const templeMid = new GeometryBatch(this.assets);
      this.temple(templeBase, templeMid, 0, -0.5, 0, '#947e5f', 0.56);
      templeBase.finish(tilted);
      templeMid.finish(tilted);
      tilted.position.set(x + 15.2, -0.15, 3.5);
      tilted.rotation.z = -0.13;
      root.add(tilted);
    }
    if (ghat.style === 'bridge') {
      const insert = new GeometryBatch(this.assets);
      const bank = rajghatBank(this.assets, root, center);
      this.bridge(base, center, bank);
      namaste(base, center, solid);
      const intact = new THREE.Group();
      const broken = new THREE.Group();
      const shoulders = upperDeck(base, BRIDGE.z - center, insert, bank);
      for (const panel of shoulders) panel.userData.hinged = true;
      chunk.span = { intact, broken, shoulders, bank };
      root.add(intact, broken, ...shoulders);
      insert.finish(intact);
      const wreckage = new GeometryBatch(this.assets);
      brokenSpan(wreckage, BRIDGE.z - center);
      wreckage.finish(broken);
      broken.visible = false;
    }
    const landmark = this.landmarks.build(ghat, center);
    if (landmark) {
      root.add(landmark.group);
      chunk.solids.push(...landmark.solids);
      chunk.landmark = landmark;
    }
    const gali = buildGali(ghat, root, this.assets, material => this.lampMaterials.add(material));
    chunk.solids.push(...gali.solids);
    chunk.places.push(...gali.places);
    chunk.doors.push(...gali.doors);

    // Assi's shade comes from its great peepal instead of a small tree.
    if (['chauki', 'gularia'].includes(ghat.id) || ghat.id !== 'assi' && profile.walkFrom < -5 && random() < 0.28) {
      const treeZ = 8 + random() * 1.4;
      const treeX = shoreX(center + treeZ) + profile.walkFrom + 1.4;
      const treeY = groundAt(treeX, center + treeZ);
      const treeScale = ghat.id === 'chauki' ? 1.55 : 1.22 + random() * 0.22;
      const kind = ghat.id === 'chauki' ? 'peepal' : ghat.id === 'gularia' ? 'banyan'
        : ghat.id === 'lali' || ghat.id === 'rajendra-prasad' ? 'gulmohar' : 'neem';
      shadeTree(base, { kind, seed: ghat.index * 1139, x: treeX, y: treeY, z: treeZ,
        spread: treeScale, rise: treeScale }, close);
      // As wide as the trunk where its roots have flared into it, at about knee height.
      solid(treeX, treeY, treeZ, 0.9 * treeScale, 5.5, 0.9 * treeScale);
    }

    const signX = shoreX(center + 8.2) + profile.walkFrom - 0.4;
    const signY = groundAt(signX, center + 8.2);
    mid.cylinder(wood, signX, signY + 0.69, 8.2, 0.055, 1.38);
    mid.sign(ghat.index, signX, signY + 1.43, 8.2, 2.5, 0.40);
    solid(signX, signY, 8.2, 2.55, 1.65, 0.15);
    mid.box(stone, signX, signY + 0.06, 8.2, 0.48, 0.12, 0.45);

    let stall: { position: THREE.Vector3; chai: boolean } | null = null;
    let hasDog = false;
    if (!ghat.quiet && profile.plan !== 'fort') {
      if (profile.walkFrom <= -4.3 && (ghat.id === 'assi' || random() < 0.68)) {
        const kind = ghat.id === 'assi' ? 'chai' : random() < 0.22 ? 'books' : random() < 0.37 ? 'flowers' : 'chai';
        const stallX = x + profile.walkFrom + 1.0;
        const stallZ = -6.4;
        const stallY = groundAt(stallX, center + stallZ);
        this.stall(mid, close, stallX, stallY, stallZ, kind, ghat.index);
        solid(stallX, stallY, stallZ, 1.8, 2.7, 2.75);
        // Tuck the stools around the ends of narrow counters, clear of the through path.
        for (const z of [stallZ - 1.85, stallZ + 1.85]) {
          const sx = Math.min(stallX + 1.5, shoreX(center + z) - 2.35);
          const sy = groundAt(sx, center + z);
          mid.cylinder(wood, sx, sy + 0.43, z, 0.27, 0.10);
          for (let leg = 0; leg < 3; leg++) {
            const a = leg / 3 * Math.PI * 2;
            close.cylinder(wood, sx + Math.cos(a) * 0.17, sy + 0.22, z + Math.sin(a) * 0.17, 0.03, 0.4);
          }
          solid(sx, sy, z, 0.54, 0.48, 0.54);
        }
        chunk.places.push({
          kind, ghat: ghat.id, x: stallX + 1.0, z: center + stallZ,
          title: kind === 'chai' ? 'A little chai break' : kind === 'flowers' ? 'Marigolds & little lamps' : 'Stories from Banaras',
          text: kind === 'chai'
            ? 'A warm kulhad, a little ginger, and nowhere you need to be. The kettle, clay cups and wooden counter are all modelled in 3D. Take a moment by the river.'
            : kind === 'flowers' ? 'Marigold garlands, leaf bowls and clay diyas brighten the steps. These small objects are part of the daily life of the riverfront.'
              : 'Poetry, well-thumbed books and a quiet corner of the ghat. Banaras has long been a city of storytellers, students and musicians.',
        });
        stall = { position: new THREE.Vector3(stallX, stallY, center + stallZ), chai: kind === 'chai' };
        if (kind === 'chai') {
          const { stove } = CHAI_STALL;
          chunk.steam = new THREE.Vector3(stallX + stove.x + 0.02, stallY + 1.42, center + stallZ + stove.z);
        }
      }
      if (random() < 0.38) {
        // Leave the diagonal from the landing to the river steps open.
        const pz = -4.4 - random() * (ghat.style === 'aarti' ? 0.9 : 5);
        const px = shoreX(center + pz) + Math.min(4.8, profile.walkTo - 0.85);
        const py = groundAt(px, center + pz);
        this.parasol(mid, close, px, py, pz, 1.25, ['#de7829', '#ab3c31', '#227f85', '#dc9d39'][ghat.index % 4]);
        solid(px, py, pz, 1.65, 0.4, 1.4);
        solid(px, py, pz, 0.1, 2.36, 0.1);
        solid(px, py + 2.17, pz, 2.35, 0.46, 2.35);
      }
      hasDog = random() < 0.25 || ghat.id === 'assi';
      if (random() < 0.45 || profile.plan === 'workyard') this.laundry(mid, front + 0.2, upper + Math.min(4.5, profile.height * 0.55), -8.5, ghat.index);
      if (profile.setback > 2.7 && profile.plan !== 'gateway' && random() < 0.43) {
        const cafeX = (edge + front) / 2;
        const cafeY = groundAt(cafeX, center - 4.4);
        this.cafeTable(mid, close, cafeX, cafeY, -4.4);
        solid(cafeX, cafeY, -4.4, 1.65, 1.0, 1.7);
      }
      // Bicycles stand only at Assi, Chet Singh and Raj Ghat; the draw that once parked one here keeps the rest in step.
      if (profile.setback > 1.8) random();
      if (random() < 0.34) this.wires(mid, front + 0.3, upper + 4.5);
    } else if (ghat.quiet) {
      mid.sign(90, front + 0.35, upper + 1.5, 7, 3.3, 0.55, Math.PI / 2);
    }

    if (ghat.style === 'aarti' || ghat.id === 'assi') {
      const count = ghat.style === 'aarti' ? 5 : 3;
      for (let i = 0; i < count; i++) {
        const z = -10 + i * (ghat.style === 'aarti' ? 4 : 4.8);
        const lampX = x + 9.7;
        const y = groundAt(lampX, center + z);
        mid.box(trim, lampX, y + 0.16, z, 1.65, 0.32, 1.8);
        this.lamp(mid, close, lampX, y + 0.32, z, ghat.style === 'aarti' ? 1.1 : 0.65);
        solid(lampX, y, z, 1.65, 0.32, 1.8);
        const width = ghat.style === 'aarti' ? 0.82 : 0.5;
        solid(lampX, y + 0.32, z, width, 1.6 * width, width);
      }
      if (ghat.style === 'aarti') {
        for (const z of [-8, 1.2, 8]) {
          const y = groundAt(x + 6, center + z);
          this.parasol(mid, close, x + 6, y, z, 1.6, '#ee8822');
          solid(x + 6, y, z, 1.65, 0.4, 1.4);
          solid(x + 6, y, z, 0.1, 2.36, 0.1);
          solid(x + 6, y + 2.17, z, 3.05, 0.46, 3.05);
        }
      } else {
        mid.sign(93, front + 0.1, upper + 2.2, 8.5, 3.5, 0.55, Math.PI / 2);
      }
    }
    if (ghat.style === 'aarti' || ghat.id === 'assi' || ghat.style === 'striped') {
      for (let i = 0; i < 4; i++) {
        const z = -11 + i * 6;
        // The peepal's great limb reaches over the last flag's place at Assi.
        if (ghat.id === 'assi' && z > 4) continue;
        const flagX = x + 7.9;
        const y = groundAt(flagX, center + z);
        this.riverFlag(mid, flagX, y, z);
        solid(flagX, y, z, 0.1, 4.7, 0.1);
      }
    }

    for (const offset of [-10, 10]) {
      const localX = 11.8;
      const y = groundAt(x + localX, center + offset);
      mid.cylinder(dark, x + localX, y + 0.24, offset, 0.115, 0.48);
      solid(x + localX, y, offset, 0.24, 0.55, 0.24);
      close.add(this.assets.ring, this.assets.material(palette.brass), x + localX, y + 0.43, offset, 0.12, 0.12, 0.12, Math.PI / 2);
      if (!ghat.quiet) {
        const by = groundAt(x + 8.5, center + offset);
        this.flowerBowl(close, x + 8.5, by, offset);
        solid(x + 8.5, by, offset, 0.42, 0.22, 0.42);
      }
    }
    for (let i = 0; i < 12; i++) {
      const px = x + 2.5 + random() * 10.4;
      const pz = -12 + random() * 24;
      close.add(this.assets.pebble, trim, px, groundAt(px, center + pz) + 0.02, pz, 0.025 + random() * 0.045, 0.024, 0.04);
    }
    if (profile.plan !== 'fort' && profile.setback > 1.4) {
      this.terracePot(chunk, front + 0.7, upper, profile.deity === 'shiva' ? -2.6 : -3.3, 0.30);
      if (random() < 0.65) this.terracePot(chunk, front + 0.65, upper, 10.5, 0.24);
      if (profile.deity === 'none' && random() < 0.5) {
        this.bench(mid, close, front + 0.7, upper, 3.8);
        solid(front + 0.7, upper, 3.8, 0.85, 1.0, 2.1);
      }
      if (!ghat.quiet && random() < 0.48) mid.sign(86, houses[0].front + 0.1, upper + 2.5, -8.2, 3.1, 0.5, Math.PI / 2);
    }
    // A ghat that keeps a bicycle stands it clear of its stall, its dog and wherever E starts a climb.
    const { peepalOrigin, bridge } = this.landmarks;
    const bike = standBike(ghat, chunk.solids, [
      ...chunk.places.map(place => ({ x: place.x, z: place.z, r: 4 })),
      { x: x + 1.5, z: center - 1.5, r: 2.6 },
      { x: peepalOrigin.x, z: peepalOrigin.z, r: 5 },
      { x: bridge.ladderX, z: bridge.ladderZ, r: 3.5 },
    ]);
    if (bike) chunk.bikeSpots.push(bike);
    base.finish(root);
    mid.finish(architecture);
    close.finish(details);
    this.dressChunk(chunk);
    chunk.life = this.life.populate(ghat, root, chunk.temples, chunk.solids, stall, hasDog, chunk.span?.bank);
    if (ghat.index === SHOP.ghat) {
      // This west-facing shrine has its own attendant, not a riverside bench and priest.
      chunk.lantern = new BrassLantern(this.assets, root, center, ghat.id);
      chunk.temples.push(chunk.lantern.site);
      chunk.places.push({
        kind: 'shop', ghat: ghat.id, x: SHOP.x + 0.7, z: SHOP.z, title: 'The Brass Lantern',
        text: 'Meera keeps the old clocks running. Outside, Kaka sits under the brass lamp by the lane to the gold mandir.',
      });
    }
    return chunk;
  }

  /**
   * Adds the scanned props to a ghat that is already standing. These are the
   * objects a passer-by looks straight at from a metre away - vessels, baskets,
   * stools and river stones - where hand-built boxes read as toys. Everything
   * here is skipped silently when the reference models are unavailable.
   */
  private dressChunk(chunk: GhatChunk): void {
    const references = this.references;
    if (!references || !this.propsReady || chunk.dressed) return;
    chunk.dressed = true;
    const ghat = chunk.ghat;
    const profile = ghat.appearance;
    const { center, front } = ghatLayout(ghat);
    const random = seededRandom(ghat.index * 7717 + 131);
    const x = shoreX(center);
    const place = (slug: PropSlug, worldX: number, worldY: number, localZ: number, scale = 1, blocking = true) => {
      const model = references.instance(slug);
      if (!model) return;
      model.position.set(worldX, worldY, localZ);
      model.rotation.y = random() * Math.PI * 2;
      model.scale.setScalar(scale);
      const footprint = references.footprint(slug);
      if (blocking && footprint) {
        const radius = footprint.radius * scale;
        const height = footprint.height * scale;
        const z = center + localZ;
        if ((slug === 'boulder_01' || slug === 'rock_moss_set_01') &&
          (Math.abs(localZ - 5) < radius + 1 || ghat.id === 'assi' && Math.abs(localZ + 8) < radius + 1)) return;
        if (chunk.solids.some(s => insideSolid(worldX, z, s, radius) && blocksBody(s, worldY, height))
          || chunk.bikeSpots.some(b => Math.hypot(b.x - worldX, b.z - z) < radius + 1.25)) return;
        this.propBody(chunk, model, radius, height, slug === 'planter_pot_clay' || slug === 'ceramic_pot');
      }
      chunk.details.add(model);
    };

    // Vessels and baskets left against the terrace wall.
    if (profile.plan !== 'fort' && profile.setback > 1.4) {
      const count = 2 + Math.floor(random() * 3);
      for (let i = 0; i < count; i++) {
        const slug = TERRACE_PROPS[Math.floor(random() * TERRACE_PROPS.length)];
        const localZ = -12 + random() * 24;
        const worldX = front + 0.5 + random() * 0.4;
        place(slug, worldX, groundAt(worldX, center + localZ), localZ, 0.85 + random() * 0.3);
      }
    }
    // A planted corner where the promenade is wide enough for one.
    if (profile.walkFrom < -5 && random() < 0.55) {
      const localZ = -14 + random() * 6;
      const worldX = x + profile.walkFrom + 1.1;
      place(random() < 0.4 ? 'shrub_01' : 'shrub_03', worldX, groundAt(worldX, center + localZ), localZ, 0.6 + random() * 0.35);
    }
    // River stones where the steps meet the water.
    for (let i = 0; i < 3; i++) {
      if (random() > 0.55) continue;
      const localZ = -13 + random() * 26;
      const worldX = shoreX(center + localZ) + RIVER_EDGE - 0.6 - random() * 1.5;
      place(random() < 0.5 ? 'boulder_01' : 'rock_moss_set_01', worldX, groundAt(worldX, center + localZ) - 0.1, localZ, 0.16 + random() * 0.12);
    }
    // Seating, a crate and a tea set around a working stall.
    const stall = chunk.places.find(place => place.kind !== 'shop');
    if (stall) {
      const localZ = stall.z - center;
      // The interaction point is a metre in front of the counter. Keep the walking strip clear.
      const counter = stall.x - 1;
      place('folding_wooden_stool', counter + 0.55, groundAt(counter + 0.55, stall.z + 1.9), localZ + 1.9);
      place('wooden_stool_01', counter + 0.3, groundAt(counter + 0.3, stall.z - 1.9), localZ - 1.9);
      if (stall.kind === 'chai') place('tea_set_01', counter + 0.49, groundAt(counter, stall.z) + CHAI_STALL.top, localZ - 0.95, 0.72, false);
      if (random() < 0.7) place('wooden_crate_01', counter - 0.44, groundAt(counter - 0.44, stall.z + 1.92), localZ + 1.92);
    }
    // Oil lamps beside the evening aarti platforms.
    if (ghat.style === 'aarti' || ghat.id === 'assi') {
      for (const localZ of [-10.9, -6.1]) {
        place('brass_diya_lantern', x + 9.7, groundAt(x + 9.7, center + localZ) + 0.32, localZ, 1);
      }
    }
    if (!ghat.quiet && profile.setback > 2.4 && random() < 0.5) {
      const localZ = 3.8 + random() * 5;
      place('painted_wooden_bench', front + 1.1, groundAt(front + 1.1, center + localZ), localZ);
    }
  }

  private house(
    base: GeometryBatch, mid: GeometryBatch, close: GeometryBatch,
    front: number, y: number, z: number, width: number, height: number, depth: number,
    facade: THREE.Material, palace: boolean,
  ): void {
    const trim = this.assets.material(palette.trim, 'stone');
    const shadow = this.assets.material(palette.shadow);
    const wood = this.assets.material(palette.wood, 'wood');
    const random = seededRandom(Math.round(front * 37 + z * 131 + height * 7));
    const shutters = this.assets.material(SHUTTER_PAINTS[Math.floor(random() * SHUTTER_PAINTS.length)], 'wood');
    const ledges = palace || random() < 0.75;
    base.box(facade, front - depth / 2, y + height / 2, z, depth, height, width);
    base.box(trim, front - depth / 2, y + 0.16, z, depth + 0.35, 0.32, width + 0.3);
    base.box(trim, front - depth / 2, y + height + 0.08, z, depth + 0.42, 0.22, width + 0.4);
    base.box(facade, front - depth / 2, y + height + 0.42, z, depth + 0.18, 0.45, width + 0.15);
    base.box(trim, front + 0.07, y + height - 0.2, z, 0.3, 0.16, width + 0.6);
    const floors = Math.max(2, Math.floor(height / 3.15));
    const bays = Math.max(2, Math.floor(width / 2.8));
    const windowWidth = palace ? 1.45 : 1.05;
    const windowHeight = palace ? 2.18 : 1.7;
    for (let floor = 0; floor < floors; floor++) {
      const level = y + 0.24 + floor * 3.05;
      if (floor) base.box(trim, front + 0.1, level - 0.22, z, 0.28, 0.14, width + 0.3);
      for (let bay = 0; bay < bays; bay++) {
        const wz = z + (bay - (bays - 1) / 2) * (width / bays);
        this.window(mid, front + 0.028, level, wz, windowWidth, windowHeight, floor > 0 ? shutters : null, random() < 0.3);
        if (floor > 0 && ledges) this.chhajja(mid, close, trim, front, level + windowHeight + 0.26, wz, windowWidth);
        if (palace && floor === 1 || !palace && floor === floors - 1 && bay === 0) {
          mid.box(trim, front + 0.65, level + 0.10, wz, 1.4, 0.19, 2.05);
          mid.box(trim, front + 1.22, level + 0.76, wz, 0.13, 0.13, 2.08);
          for (let i = 0; i < 7; i++) mid.cylinder(trim, front + 1.22, level + 0.43, wz - 0.82 + i * 0.27, 0.047, 0.57);
          for (const side of [-1, 1]) mid.box(trim, front + 0.66, level + 0.55, wz + side * 0.93, 1.3, 0.5, 0.1);
          close.box(wood, front + 0.07, level + 0.74, wz + 0.5, 0.08, 1.3, 0.43, -0.5);
        }
        if (floor === 0) {
          for (let bar = 0; bar < 5; bar++) close.box(shadow, front + 0.135, level + 0.86, wz - 0.38 + bar * 0.19, 0.03, 1.25, 0.022);
        }
      }
    }
    if (palace) {
      for (let i = 0; i < bays + 1; i++) {
        const columnZ = z - width / 2 + i * width / bays;
        mid.box(trim, front + 0.1, y + height / 2, columnZ, 0.32, height, 0.25);
        mid.box(trim, front + 0.2, y + height - 0.5, columnZ, 0.5, 0.42, 0.6);
      }
    } else {
      mid.cylinder(this.assets.material('#59605b'), front - depth * 0.65, y + height + 1.1, z + width * 0.25, 0.68, 1.3);
      mid.cylinder(shadow, front - depth * 0.65, y + height + 1.8, z + width * 0.25, 0.72, 0.12);
      mid.line(shadow, new THREE.Vector3(front - 1, y + height, z - 2), new THREE.Vector3(front - 1, y + height + 2.6, z - 2), 0.024);
      mid.line(shadow, new THREE.Vector3(front - 1.9, y + height + 2.2, z - 2), new THREE.Vector3(front - 0.1, y + height + 2.2, z - 2), 0.02);
      const awning = this.assets.material('#9b6d51');
      mid.box(awning, front + 0.9, y + 2.65, z, 2.0, 0.13, Math.min(5.2, width - 1), 0, -0.08);
      for (const side of [-1, 1]) mid.cylinder(wood, front + 1.7, y + 1.3, z + side * 2.2, 0.052, 2.6);
      this.rooftop(base, mid, close, random, facade, front, y + height + 0.64, z, width, depth);
      // A painted board under the cornice, where the top windows leave room for one.
      const windowsTop = y + 0.24 + (floors - 1) * 3.05 + windowHeight + 0.16;
      const room = y + height - 0.32 - windowsTop;
      if (room > 1.0 && random() < 0.35) {
        const boardWidth = Math.min(width - 1.2, 4.6);
        mid.sign(FACADE_SIGNS[Math.floor(random() * FACADE_SIGNS.length)], front + 0.06, windowsTop + room / 2, z,
          boardWidth, boardWidth * 76 / 508, Math.PI / 2);
      }
    }
    const chipped = this.assets.material('#a28670', 'stone');
    for (let i = 0; i < 5; i++) {
      close.box(chipped, front + 0.021, y + 0.3 + i % 2 * 0.25, z - width * 0.42 + i * 0.43, 0.025, 0.2, 0.38);
    }
  }

  /**
   * A window: its dark arched opening, a lime frame and sill, and on upper
   * floors a pair of painted shutters, shut or folded back against the wall.
   */
  private window(
    batch: GeometryBatch, x: number, y: number, z: number, w: number, h: number,
    shutters: THREE.Material | null, closed = false,
  ): void {
    const trim = this.assets.material(palette.trim, 'stone');
    batch.add(this.assets.arch(w, h, false), this.assets.material(palette.shadow), x, y, z, 1, 1, 1, Math.PI / 2);
    batch.add(this.assets.arch(w + 0.24, h + 0.16, true), trim, x + 0.045, y - 0.02, z, 1, 1, 1, Math.PI / 2);
    batch.box(trim, x + 0.19, y - 0.055, z, 0.42, 0.13, w + 0.42);
    if (!shutters) return;
    const leaf = w / 2;
    const leafHeight = h - w / 2 + 0.08;
    const leafY = y + leafHeight / 2 - 0.02;
    // Each leaf hangs on its jamb; open ones swing out and back towards the wall.
    const swing = 2.35;
    for (const side of [-1, 1]) {
      if (closed) batch.box(shutters, x + 0.05, leafY, z + side * leaf / 2, 0.06, leafHeight, leaf - 0.02);
      else batch.box(shutters, x + 0.04 + Math.sin(swing) * leaf / 2, leafY, z + side * (w / 2 - Math.cos(swing) * leaf / 2),
        0.05, leafHeight, leaf, -side * swing);
    }
  }

  /** A thin stone chhajja over a window, sloped to throw the rain clear, on two small brackets. */
  private chhajja(mid: GeometryBatch, close: GeometryBatch, trim: THREE.Material, front: number, y: number, z: number, w: number): void {
    mid.box(trim, front + 0.3, y, z, 0.62, 0.07, w + 0.55, 0, -0.12);
    for (const side of [-1, 1]) close.box(trim, front + 0.15, y - 0.13, z + side * (w / 2 + 0.12), 0.28, 0.2, 0.08);
  }

  /**
   * What a flat Banaras roof gathers round its water tank: the stair room with
   * its door to the river, a saffron flag on a bamboo, a dish turned to the
   * southern sky, and the day's washing.
   */
  private rooftop(
    base: GeometryBatch, mid: GeometryBatch, close: GeometryBatch, random: () => number, facade: THREE.Material,
    front: number, roof: number, z: number, width: number, depth: number,
  ): void {
    const trim = this.assets.material(palette.trim, 'stone');
    const shadow = this.assets.material(palette.shadow);
    const bamboo = this.assets.material('#a58b5f', 'wood');
    const metal = this.assets.material('#7c7f7a');
    if (random() < 0.6) {
      const sx = front - depth * 0.72;
      const sz = z - width * 0.24;
      base.box(facade, sx, roof + 1.1, sz, 2.3, 2.2, 2.6);
      mid.box(trim, sx, roof + 2.26, sz, 2.6, 0.12, 2.9);
      mid.box(shadow, sx + 1.16, roof + 0.95, sz + 0.4, 0.04, 1.9, 0.85);
    }
    if (random() < 0.55) {
      const fx = front - depth * 0.38;
      const fz = z + width * 0.4;
      const top = roof + 3.6 + random() * 1.4;
      mid.line(bamboo, new THREE.Vector3(fx, roof, fz), new THREE.Vector3(fx, top, fz), 0.03);
      mid.add(this.assets.pennant, this.assets.material('#e0782b'), fx, top - 0.04, fz, 0.95, 0.95, 0.95, 0.5 + random() * 0.5);
    }
    if (random() < 0.5) {
      const dx = front - 0.75;
      const dz = z + width * 0.12;
      const dish = new THREE.Vector3(dx + 0.1, roof + 1.0, dz);
      const aim = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(0.55, 0, -0.5));
      mid.cylinder(metal, dx, roof + 0.48, dz, 0.03, 0.96);
      mid.add(this.assets.cylinder, this.assets.material('#dedbd2'), dish.x, dish.y, dish.z, 0.42, 0.05, 0.42, 0, 0.55, -0.5);
      const feed = dish.clone().addScaledVector(aim, 0.5);
      mid.line(metal, dish, feed, 0.012);
      close.ball(metal, feed.x, feed.y, feed.z, 0.05);
    }
    if (random() < 0.45) {
      const lx = front - depth * 0.4;
      const from = z - width * 0.42;
      const to = z + width * 0.1;
      const top = roof + 1.85;
      for (const lz of [from, to]) mid.line(bamboo, new THREE.Vector3(lx, roof, lz), new THREE.Vector3(lx, top, lz), 0.025);
      mid.line(shadow, new THREE.Vector3(lx, top - 0.05, from), new THREE.Vector3(lx, top - 0.05, to), 0.008);
      const count = 3 + Math.floor(random() * 3);
      const span = (to - from) / count;
      for (let k = 0; k < count; k++) {
        const drop = 0.7 + random() * 0.7;
        mid.box(this.assets.material(CLOTHES[Math.floor(random() * CLOTHES.length)]),
          lx, top - 0.06 - drop / 2, from + span * (k + 0.5), 0.02, drop, Math.min(0.75, span - 0.06));
      }
    }
  }

  private temple(base: GeometryBatch, mid: GeometryBatch, x: number, y: number, z: number, color: string, scale: number): void {
    const stone = this.assets.material(color, 'stone');
    const trim = this.assets.material(palette.trim, 'stone');
    const gold = this.assets.material(palette.brass);
    base.box(trim, x, y + 0.2 * scale, z, 5 * scale, 0.4 * scale, 5.3 * scale);
    base.box(stone, x, y + 1.85 * scale, z, 4.3 * scale, 3.3 * scale, 4.5 * scale);
    base.box(trim, x, y + 3.55 * scale, z, 4.65 * scale, 0.25 * scale, 4.85 * scale);
    const shape = new THREE.LatheGeometry([
      new THREE.Vector2(1.95, 0), new THREE.Vector2(1.82, 1),
      new THREE.Vector2(1.55, 2.2), new THREE.Vector2(1.1, 3.4),
      new THREE.Vector2(0.63, 4.4), new THREE.Vector2(0.35, 4.85),
    ], 12);
    base.add(shape, stone, x, y + 3.65 * scale, z, scale);
    shape.dispose();
    for (let tier = 0; tier < 8; tier++) {
      const t = tier / 8;
      const r = (1.98 - t * 1.58) * scale;
      mid.cylinder(trim, x, y + (3.75 + tier * 0.6) * scale, z, r, 0.1 * scale);
      for (const side of [-1, 1]) {
        mid.box(trim, x + side * r * 0.76, y + (4.05 + tier * 0.53) * scale, z, 0.12 * scale, 0.35 * scale, 0.28 * scale);
      }
    }
    base.ball(gold, x, y + 8.8 * scale, z, 0.43 * scale, 0.2 * scale, 0.43 * scale);
    base.ball(gold, x, y + 9.16 * scale, z, 0.21 * scale, 0.29 * scale, 0.21 * scale);
    mid.cylinder(gold, x, y + 9.95 * scale, z, 0.035 * scale, 1.35 * scale);
    const flag = new THREE.BufferGeometry();
    flag.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.5, 0, 0.75, -0.22, 0.12], 3));
    flag.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0.5], 2));
    flag.computeVertexNormals();
    const flagMat = this.assets.material('#d1843e');
    flagMat.side = THREE.DoubleSide;
    mid.add(flag, flagMat, x, y + 10.5 * scale, z, scale);
    flag.dispose();
    this.window(mid, x + 2.16 * scale, y + 0.42 * scale, z, 1.25, 2.45, null);
    for (const side of [-1, 1]) {
      mid.cylinder(trim, x + 2.5 * scale, y + 1.83 * scale, z + side * 1.75 * scale, 0.11 * scale, 2.8 * scale);
    }
  }

  private chhatri(base: GeometryBatch, x: number, y: number, z: number, radius: number, height: number): void {
    const stone = this.assets.material(palette.trim, 'stone');
    base.cylinder(stone, x, y, z, radius + 0.25, 0.24);
    for (let i = 0; i < 8; i++) {
      const angle = i / 8 * Math.PI * 2;
      base.cylinder(stone, x + Math.cos(angle) * radius * 0.8, y + height / 2, z + Math.sin(angle) * radius * 0.8, 0.12, height);
    }
    base.cylinder(stone, x, y + height, z, radius + 0.35, 0.22);
    base.ball(stone, x, y + height + 0.2, z, radius + 0.2, radius * 0.75, radius + 0.2);
    base.cylinder(this.assets.material(palette.brass), x, y + height + radius, z, 0.08, 0.75);
  }

  private fort(base: GeometryBatch, mid: GeometryBatch, close: GeometryBatch, x: number, y: number, z: number): void {
    const red = this.assets.material('#b56f58', 'stone');
    const trim = this.assets.material('#d5b389', 'stone');
    base.box(red, x - 3.5, y + 5.5, z, 8.2, 11, 23);
    for (const side of [-1, 1]) {
      base.cylinder(red, x, y + 6.6, z + side * 9.7, 2.15, 13.2);
      base.cylinder(trim, x, y + 11.8, z + side * 9.7, 2.35, 0.25);
      this.chhatri(base, x, y + 13.3, z + side * 9.7, 1.9, 2.5);
      for (let row = 0; row < 3; row++) this.window(mid, x + 2.13, y + 1.7 + row * 3.2, z + side * 9.7, 0.95, 1.7, null);
    }
    for (let i = 0; i < 15; i++) {
      base.box(red, x + 0.68, y + 11.45, -10.5 + i * 1.5, 0.7, 1.0, 0.66);
      mid.box(trim, x + 0.92, y + 10.55, -10.5 + i * 1.5, 0.8, 0.18, 0.74);
    }
    this.window(mid, x + 0.64, y + 0.35, 0, 4.2, 6.5, null);
    for (let i = 0; i < 5; i++) this.window(mid, x + 0.66, y + 7.45, -6.0 + i * 3, 1.15, 2.2, null);
    close.sign(94, x + 0.9, y + 6.9, 0, 2.4, 0.45, Math.PI / 2);
  }

  private pagoda(base: GeometryBatch, mid: GeometryBatch, close: GeometryBatch, x: number, y: number, z: number): void {
    const wood = this.assets.material('#6a3c2e', 'wood');
    const red = this.assets.material('#ab5944', 'plaster');
    const roof = this.assets.material('#514a42', 'wood');
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        mid.cylinder(wood, x + side * 2.1, y + 1.9, z - 1.95 + i * 1.3, 0.12, 3.4);
        mid.line(wood, new THREE.Vector3(x + side * 1.75, y + 2.8, z - 1.95 + i * 1.3),
          new THREE.Vector3(x + side * 2.8, y + 3.65, z - 1.95 + i * 1.3), 0.09);
      }
    }
    for (let tier = 0; tier < 3; tier++) {
      const size = 4.5 - tier * 1.0;
      base.add(this.assets.roof, roof, x, y + 4.1 + tier * 2.05, z, size, 1.3, size, Math.PI / 4);
      base.box(wood, x, y + 3.6 + tier * 2.05, z, size * 1.43, 0.13, size * 1.43);
      if (tier < 2) base.box(red, x, y + 4.8 + tier * 2.05, z, size * 0.68, 1.3, size * 0.68);
    }
    base.cylinder(this.assets.material(palette.brass), x, y + 9.0, z, 0.12, 1.3);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        close.ball(wood, x + 2.34, y + 0.3 + i * 0.3, z + side * 1.05, 0.085, 0.10, 0.08);
        close.box(wood, x + 2.32, y + 2.77, z + side * (0.22 + i * 0.21), 0.15, 0.14, 0.12);
      }
    }
  }

  private observatory(batch: GeometryBatch, x: number, y: number, z: number): void {
    const stone = this.assets.material('#cba778', 'stone');
    const brass = this.assets.material(palette.brass);
    batch.box(stone, x, y + 0.15, z, 4.0, 0.3, 5.0);
    const wedge = new THREE.BufferGeometry();
    wedge.setAttribute('position', new THREE.Float32BufferAttribute([
      -0.18, 0, -2, -0.18, 0, 2, -0.18, 3.0, -2,
      0.18, 0, 2, 0.18, 0, -2, 0.18, 3.0, -2,
      -0.18, 3, -2, 0.18, 3, -2, 0.18, 0, 2,
      -0.18, 3, -2, 0.18, 0, 2, -0.18, 0, 2,
    ], 3));
    wedge.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(24), 2));
    wedge.computeVertexNormals();
    batch.add(wedge, stone, x, y + 0.3, z);
    wedge.dispose();
    batch.add(this.assets.ring, brass, x + 1.6, y + 1.7, z + 1, 1.4, 1.4, 1.4, Math.PI / 2);
  }

  private waterworks(base: GeometryBatch, mid: GeometryBatch, close: GeometryBatch, x: number, y: number): void {
    const concrete = this.assets.material('#babaa9', 'stone');
    const iron = this.assets.material('#617775');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      base.cylinder(concrete, x + sx * 1.45, y + 6.3, sz * 1.45, 0.27, 12.6);
      for (const height of [3.2, 7, 10.8]) mid.line(iron,
        new THREE.Vector3(x + sx * 1.45, y + height - 1.9, sz * 1.45),
        new THREE.Vector3(x - sx * 1.45, y + height + 1.9, sz * 1.45), 0.06);
    }
    base.cylinder(concrete, x, y + 14.2, 0, 2.8, 4.2);
    base.cylinder(this.assets.material('#d4cfb9', 'plaster'), x, y + 16.4, 0, 2.95, 0.2);
    base.cylinder(concrete, x, y + 11.8, 0, 2.0, 1);
    mid.cylinder(iron, x + 1.05, y + 7.8, 0, 0.19, 15.6);
    for (let i = 0; i < 35; i++) close.line(iron,
      new THREE.Vector3(x + 2.0, y + 0.6 + i * 0.43, -0.3),
      new THREE.Vector3(x + 2.0, y + 0.6 + i * 0.43, 0.3), 0.026);
    for (const side of [-1, 1]) mid.cylinder(iron, x + 2.0, y + 8, side * 0.32, 0.032, 15.5);
    mid.box(concrete, x + 1.3, y + 0.45, 2.8, 1.7, 0.9, 1.5);
  }

  private nandi(mid: GeometryBatch, close: GeometryBatch, x: number, y: number, z: number): void {
    const stone = this.assets.material('#85785f', 'stone');
    mid.box(this.assets.material('#ccbc99', 'stone'), x, y + 0.08, z, 0.9, 0.16, 1.15);
    mid.ball(stone, x, y + 0.31, z, 0.27, 0.22, 0.38);
    mid.ball(stone, x, y + 0.56, z + 0.28, 0.14, 0.22, 0.16);
    mid.ball(stone, x, y + 0.49, z + 0.41, 0.12, 0.075, 0.12);
    for (const side of [-1, 1]) {
      close.ball(stone, x + side * 0.16, y + 0.16, z + 0.19, 0.10, 0.07, 0.26);
      close.line(stone, new THREE.Vector3(x + side * 0.08, y + 0.7, z + 0.27),
        new THREE.Vector3(x + side * 0.16, y + 0.86, z + 0.22), 0.024);
      close.ball(this.assets.material('#343a34'), x + side * 0.123, y + 0.59, z + 0.34, 0.012);
    }
    close.add(this.assets.ring, this.assets.material('#bb9850'), x, y + 0.54, z + 0.29, 0.18, 0.18, 0.18, Math.PI / 2);
  }

  private stall(mid: GeometryBatch, close: GeometryBatch, x: number, y: number, z: number, kind: PlaceDetail['kind'], index: number): void {
    const wood = this.assets.material(palette.wood, 'wood');
    const cloth = this.assets.material(index % 3 ? '#527d7a' : '#b4784e');
    const cream = this.assets.material(palette.cream);
    const iron = this.assets.material('#454b46');
    mid.box(wood, x, y + 0.46, z, 1.8, 0.92, 2.55);
    mid.box(this.assets.material('#aa8860', 'wood'), x + 0.08, y + 0.95, z, 2.05, 0.12, 2.85);
    mid.box(cloth, x - 0.65, y + 1.49, z, 0.08, 1.13, 2.6);
    for (const a of [-1, 1]) for (const b of [-1, 1]) mid.cylinder(wood, x + a * 0.87, y + 1.25, z + b * 1.27, 0.046, 2.5);
    for (let stripe = 0; stripe < 7; stripe++) {
      mid.box(stripe % 2 ? cream : cloth, x + 0.1, y + 2.55, z - 1.36 + stripe * 0.45, 2.3, 0.10, 0.45, 0, -0.08);
      mid.box(stripe % 2 ? cream : cloth, x + 1.23, y + 2.40, z - 1.36 + stripe * 0.45, 0.06, 0.31, 0.45);
    }
    mid.sign(kind === 'chai' ? 84 : kind === 'flowers' ? 87 : 88, x + 1.18, y + 2.12, z, 2.7, 0.43, Math.PI / 2);
    for (let i = 0; i < 5; i++) close.box(wood, x + 0.94, y + 0.48, z - 1.12 + i * 0.56, 0.045, 0.85, 0.05);
    if (kind === 'chai') {
      // The kettle belongs to the chaiwala, who sits cross-legged on the gaddi behind his stove.
      const { stove, seat, top } = CHAI_STALL;
      mid.cylinder(iron, x + stove.x, y + top + 0.085, z + stove.z, 0.18, 0.17);
      close.box(this.assets.material('#8e3b2f'), x + seat.x - 0.03, y + top + 0.03, z + seat.z, 0.62, 0.06, 0.7);
      for (let i = 0; i < 6; i++) this.cup(close, x + 0.56 - i % 2 * 0.23, y + 1.02, z + 0.62 + Math.floor(i / 2) * 0.22);
      // A tower of empty kulhads waiting to be filled.
      const kulhad = new THREE.LatheGeometry([
        new THREE.Vector2(0, 0), new THREE.Vector2(0.039, 0), new THREE.Vector2(0.058, 0.10),
        new THREE.Vector2(0.050, 0.10), new THREE.Vector2(0.033, 0.018), new THREE.Vector2(0, 0.018),
      ], 10);
      for (let i = 0; i < 7; i++) close.add(kulhad, this.assets.material(palette.clay), x + 0.9, y + top + i * 0.03, z + 0.62);
      kulhad.dispose();
      // Samosas and kachoris on a steel tray, nankhatai in a tin.
      const steel = this.assets.material('#b4b8a8');
      close.cylinder(steel, x + 0.02, y + top + 0.01, z + 0.58, 0.17, 0.02);
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2;
        close.ball(this.assets.material('#c98a3a'), x + 0.02 + Math.cos(a) * 0.09, y + top + 0.045, z + 0.58 + Math.sin(a) * 0.09, 0.05, 0.03, 0.045);
      }
      close.cylinder(steel, x + 0.05, y + top + 0.09, z - 0.12, 0.075, 0.18);
      this.pot(close, x - 0.5, y + 1.02, z + 0.8, 0.13, false);
      close.sign(95, x + 0.98, y + 0.56, z + 0.65, 0.8, 0.28, Math.PI / 2);
    } else if (kind === 'flowers') {
      for (let i = 0; i < 4; i++) this.flowerBowl(close, x + 0.5, y + 1.0, z - 0.9 + i * 0.55);
    } else {
      for (let i = 0; i < 12; i++) {
        const color = ['#a35343', '#5f7d7a', '#ba9c58'][i % 3];
        close.box(this.assets.material(color), x + 0.45, y + 1.03 + i % 3 * 0.065, z - 0.85 + Math.floor(i / 3) * 0.5, 0.42, 0.055, 0.33);
      }
    }
  }

  private cup(batch: GeometryBatch, x: number, y: number, z: number): void {
    const geometry = new THREE.LatheGeometry([
      new THREE.Vector2(0, 0), new THREE.Vector2(0.039, 0),
      new THREE.Vector2(0.058, 0.10), new THREE.Vector2(0.050, 0.10),
      new THREE.Vector2(0.033, 0.018), new THREE.Vector2(0, 0.018),
    ], 10);
    batch.add(geometry, this.assets.material(palette.clay), x, y, z);
    geometry.dispose();
    batch.cylinder(this.assets.material('#88603a'), x, y + 0.075, z, 0.046, 0.004);
  }

  private terracePot(chunk: GhatChunk, x: number, y: number, localZ: number, size: number): void {
    if (chunk.solids.some(s => insideSolid(x, chunk.center + localZ, s, size) && blocksBody(s, y, size * 1.78))) return;
    const pot = new THREE.Group();
    pot.position.set(x, y, localZ);
    const meshes = this.assets.sharedModel('terrace-pot:' + size, () => {
      const batch = new GeometryBatch(this.assets);
      this.pot(batch, 0, 0, 0, size, true);
      return batch.finish(new THREE.Group());
    });
    for (const mesh of meshes) pot.add(mesh.clone());
    chunk.details.add(pot);
    this.propBody(chunk, pot, size, size * 1.78, true);
  }

  private propBody(chunk: GhatChunk, model: THREE.Object3D, radius: number, height: number, fragile: boolean): void {
    const { x, y } = model.position;
    const z = chunk.center + model.position.z;
    const box: Solid = {
      minX: x - radius, maxX: x + radius, minZ: z - radius, maxZ: z + radius, minY: y, maxY: y + height,
    };
    if (fragile && !chunk.ghat.quiet) box.impact = (_, __, speed) => {
      if (speed < 5 || !model.visible) return;
      model.visible = false;
      chunk.solids.splice(chunk.solids.indexOf(box), 1);
      this.solidCache.clear();
      this.onPotBreak?.(x, y + height / 2, z);
    };
    chunk.solids.push(box);
  }

  private pot(batch: GeometryBatch, x: number, y: number, z: number, size: number, flowers: boolean): void {
    const clay = this.assets.material(palette.clay);
    batch.ball(clay, x, y + size * 0.8, z, size, size * 0.95, size);
    batch.cylinder(clay, x, y + size * 1.62, z, size * 0.69, size * 0.2);
    batch.cylinder(this.assets.material('#65533c'), x, y + size * 1.74, z, size * 0.58, 0.018);
    if (flowers) {
      for (let i = 0; i < 8; i++) {
        const a = i * 2.4;
        const tip = new THREE.Vector3(x + Math.cos(a) * size * 1.4, y + size * (2.3 + i % 3 * 0.5), z + Math.sin(a) * size * 1.4);
        batch.line(this.assets.material(palette.leaf), new THREE.Vector3(x, y + size * 1.5, z), tip, 0.013);
        batch.add(this.assets.pebble, this.assets.material(i % 3 ? '#c17b87' : '#b6586d'), tip.x, tip.y, tip.z, size * 0.5);
        batch.ball(this.assets.material(palette.darkLeaf), tip.x - 0.07, tip.y - 0.2, tip.z, 0.12, 0.06, 0.08);
      }
    }
  }

  private flowerBowl(batch: GeometryBatch, x: number, y: number, z: number): void {
    batch.ball(this.assets.material('#71804a'), x, y + 0.06, z, 0.22, 0.065, 0.22);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const r = i < 3 ? 0.05 : 0.14;
      batch.add(this.assets.pebble, this.assets.material(i % 3 ? '#dbac4f' : '#cb753d'), x + Math.cos(a) * r, y + 0.13, z + Math.sin(a) * r, 0.059);
    }
    const glow = this.assets.material('#f6c56e', 'plain', true);
    this.lampMaterials.add(glow);
    batch.ball(glow, x, y + 0.22, z, 0.019, 0.055, 0.019);
  }

  private parasol(mid: GeometryBatch, close: GeometryBatch, x: number, y: number, z: number, radius: number, color: string): void {
    const wood = this.assets.material(palette.wood, 'wood');
    mid.cylinder(wood, x, y + 1.18, z, 0.043, 2.36);
    mid.add(this.assets.cone, this.assets.material(color), x, y + 2.42, z, radius, 0.45, radius);
    mid.cylinder(this.assets.material(palette.cream), x, y + 2.21, z, radius, 0.075);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      close.line(wood, new THREE.Vector3(x, y + 2.53, z), new THREE.Vector3(x + Math.cos(a) * radius, y + 2.2, z + Math.sin(a) * radius), 0.015);
    }
    mid.box(this.assets.material('#b38a62', 'wood'), x, y + 0.19, z, 1.65, 0.38, 1.4);
  }

  private lamp(mid: GeometryBatch, close: GeometryBatch, x: number, y: number, z: number, scale: number): void {
    const brass = this.assets.material(palette.brass);
    mid.cylinder(brass, x, y + 0.05, z, 0.23 * scale, 0.10);
    mid.cylinder(brass, x, y + 0.52 * scale, z, 0.055, scale);
    const glow = this.assets.material('#ffc675', 'plain', true);
    this.lampMaterials.add(glow);
    for (let i = 0; i < 4; i++) {
      const r = (0.38 - i * 0.067) * scale;
      mid.cylinder(brass, x, y + (0.55 + i * 0.18) * scale, z, r, 0.045);
      for (let j = 0; j < 7; j++) {
        const a = j / 7 * Math.PI * 2;
        close.ball(glow, x + Math.cos(a) * r * 0.86, y + (0.61 + i * 0.18) * scale, z + Math.sin(a) * r * 0.86, 0.027, 0.07, 0.027);
      }
    }
  }

  private cafeTable(mid: GeometryBatch, close: GeometryBatch, x: number, y: number, z: number): void {
    const wood = this.assets.material('#947650', 'wood');
    const iron = this.assets.material('#4e5950');
    mid.cylinder(wood, x, y + 0.76, z, 0.55, 0.09);
    mid.cylinder(iron, x, y + 0.37, z, 0.075, 0.74);
    close.cylinder(iron, x, y + 0.045, z, 0.31, 0.045);
    for (const side of [-1, 1]) {
      mid.box(wood, x, y + 0.43, z + side * 0.89, 0.43, 0.08, 0.42);
      mid.box(wood, x, y + 0.76, z + side * 1.07, 0.43, 0.52, 0.045);
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        close.cylinder(iron, x + a * 0.16, y + 0.21, z + side * 0.89 + b * 0.16, 0.023, 0.42);
      }
      this.cup(close, x + side * 0.23, y + 0.805, z);
    }
    this.pot(close, x, y + 0.805, z, 0.075, true);
  }

  private wires(batch: GeometryBatch, x: number, y: number): void {
    const material = this.assets.material('#60594a');
    for (let wire = 0; wire < 3; wire++) {
      const points = [
        new THREE.Vector3(x, y + wire * 0.17, -13),
        new THREE.Vector3(x + 0.8, y - 0.7 + wire * 0.17, 0),
        new THREE.Vector3(x, y + 0.2 + wire * 0.17, 13),
      ];
      const geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 18, 0.013, 3, false);
      batch.add(geometry, material, 0, 0, 0);
      geometry.dispose();
    }
  }

  private riverFlag(batch: GeometryBatch, x: number, y: number, z: number): void {
    const brass = this.assets.material('#9c8152');
    batch.cylinder(brass, x, y + 2.3, z, 0.035, 4.6);
    batch.ball(brass, x, y + 4.65, z, 0.07);
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(0, -1.05);
    shape.quadraticCurveTo(0.45, -1.0, 0.85, -0.48);
    shape.quadraticCurveTo(0.43, -0.25, 0.62, -0.02);
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.014, bevelEnabled: false, curveSegments: 6 });
    batch.add(geometry, this.assets.material('#f16619'), x, y + 4.53, z, 1, 1, 1, 0.28);
    geometry.dispose();
  }

  private bench(mid: GeometryBatch, close: GeometryBatch, x: number, y: number, z: number): void {
    const wood = this.assets.material('#987450', 'wood');
    const iron = this.assets.material('#54584a');
    for (let i = 0; i < 4; i++) mid.box(wood, x - 0.31 + i * 0.2, y + 0.48, z, 0.18, 0.08, 2.1);
    for (const side of [-1, 1]) {
      close.box(iron, x - 0.28, y + 0.24, z + side * 0.8, 0.08, 0.48, 0.09);
      close.box(iron, x + 0.28, y + 0.24, z + side * 0.8, 0.08, 0.48, 0.09);
    }
    for (let i = 0; i < 3; i++) mid.box(wood, x - 0.35, y + 0.71 + i * 0.14, z, 0.08, 0.115, 2.1);
  }

  private laundry(batch: GeometryBatch, x: number, y: number, z: number, seed: number): void {
    const rope = this.assets.material('#81715a');
    const start = new THREE.Vector3(x, y, z - 2.7);
    const end = new THREE.Vector3(x, y, z + 2.7);
    batch.line(rope, start, end, 0.015);
    const colors = ['#f4d99a', '#ce3741', '#18959e', '#f5a923', '#e9e5dc'];
    for (let i = 0; i < 5; i++) {
      const geometry = new THREE.PlaneGeometry(0.7, 1.1, 4, 4);
      const pos = geometry.attributes.position;
      for (let v = 0; v < pos.count; v++) pos.setZ(v, Math.sin(pos.getX(v) * 15) * 0.045 + (0.55 - pos.getY(v)) * 0.11);
      geometry.computeVertexNormals();
      const material = this.assets.material(colors[(i + seed) % colors.length]);
      material.side = THREE.DoubleSide;
      batch.add(geometry, material, x, y - 0.52, z - 2.1 + i * 1.05, 1, 1, 1, Math.PI / 2);
      geometry.dispose();
    }
  }

  private garland(batch: GeometryBatch, x: number, y: number, z: number, length: number): void {
    for (let i = 0; i <= 26; i++) {
      const t = i / 26;
      batch.add(this.assets.pebble, this.assets.material(i % 3 ? '#d9a547' : '#c1793d'), x, y - Math.sin(t * Math.PI) * 0.65, z + t * length, 0.087);
    }
  }

  private bridge(base: GeometryBatch, center: number, bank: Solid[]): void {
    const stone = this.assets.material('#af8869', 'stone');
    const coping = this.assets.material('#c4ab88', 'stone');
    const iron = this.assets.material('#5c4235', 'iron');
    const z = BRIDGE.z - center;
    const sand = sandEdge(BRIDGE.z);
    const footprint = (x: number, halfWidth: number, halfDepth: number) => {
      bank.push({ minX: x - halfWidth, maxX: x + halfWidth, minY: -1.3, maxY: RAJ_BRIDGE.deckBottom,
        minZ: BRIDGE.z - halfDepth, maxZ: BRIDGE.z + halfDepth });
    };
    const seat = RAJ_BRIDGE.girderBottom - 0.34;
    const bearings = (x: number) => {
      for (const side of [-1, 1]) {
        const axis = z + side * RAJ_BRIDGE.girderOffset;
        base.box(iron, x, seat + 0.07, axis, 2.58, 0.14, 1.48);
        for (const dx of [-0.71, 0.71]) base.box(iron, x + dx, seat + 0.24, axis, 1.02, 0.2, 1.13);
      }
    };
    for (let i = 0; i < 8; i++) {
      const x = RIVER_PIER.first + i * RIVER_PIER.spacing;
      const shaft = seat - 0.48;
      base.box(stone, x, (shaft - 1.3) / 2, z, 4.3, shaft + 1.3, 8.7);
      base.box(coping, x, seat - 0.24, z, 4.88, 0.48, 9.25);
      bearings(x);
      base.box(stone, x, 0.37, z, 5.16, 1.5, 9.68);
      if (x > sand) {
        // The plinth is buried in the sand. Narrow the ends to follow the rounded cutwaters.
        footprint(x, 2.15, 5.22);
        footprint(x, 1.41, 6.18);
      }
      for (let j = 0; j < 5; j++) base.box(coping, x, 1.28 + 2.09 * j, z, 4.41, 0.115, 8.84);
      for (const side of [-1, 1]) {
        if (i === 0 && side > 0) continue; // Keep the service ladder clear.
        base.add(this.assets.cylinder, stone, x, (shaft - 0.4) / 2, z + side * 4.25, 2.14, shaft + 0.4, 1.93);
        base.add(this.assets.cylinder, coping, x, seat - 0.24, z + side * 4.25, 2.42, 0.48, 2.08);
        base.add(this.assets.cylinder, stone, x, 0.37, z + side * RIVER_PIER.nose, RIVER_PIER.radiusX, 1.5, RIVER_PIER.radiusZ);
      }
    }
    const masonry = this.assets.material('#b4a58d', 'stone');
    for (let x = 251; x < RAJ_BRIDGE.east; x += 31) {
      const ground = sandHeight(x, BRIDGE.z) - 0.3;
      base.box(masonry, x, (ground + seat) / 2, z, 3.2, seat - ground, 7);
      base.box(coping, x, seat - 0.34, z, 4.25, 0.68, 8.27);
      base.box(stone, x, seat - 0.91, z, 3.73, 0.46, 7.63);
      base.box(stone, x, ground + 0.49, z, 3.56, 0.98, 7.37);
      bearings(x);
      if (x - 1.6 < sand + SAND_INLAND_LIMIT) footprint(x, 1.6, 3.5);
    }
    base.box(stone, shoreX(center) - 22, seat / 2, z, 9, seat, 7);
    bearings(shoreX(center) - 22);
  }

  private createSky() {
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, transparent: true,
      uniforms: {
        top: { value: new THREE.Color('#b9c5ca') },
        horizon: { value: new THREE.Color('#efd4b4') },
        sunDirection: { value: this.sunDirection },
        sunTint: { value: new THREE.Color('#fff0c5') },
        twilight: { value: 0 }, opacity: { value: 1 },
        moonDirection: { value: new THREE.Vector3() },
      },
      vertexShader: `varying vec3 vDirection;
        void main() {
          vDirection = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position.z = gl_Position.w;
        }`,
      fragmentShader: `varying vec3 vDirection;
        ${twilightShader}
        uniform float opacity;
        uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDirection; uniform vec3 sunTint;
        void main() {
          vec3 dir = normalize(vDirection);
          float h = smoothstep(-0.025, 0.75, dir.y);
          vec3 color = mix(horizon, top, pow(h, 0.65 - twilight * 0.29));
          float sun = max(dot(dir, sunDirection), 0.0);
          float daylight = 1.0 - smoothstep(0.36, 0.51, twilight);
          color += sunTint * (pow(sun, 14.0) * 0.43 + pow(sun, 132.0) * 0.47) * daylight;
          color = mix(color, sunTint * 2.4, smoothstep(0.9994, 0.99975, sun) * daylight);
          if (twilight > 0.0) color = afterglow(dir, color);
          gl_FragColor = vec4(color, opacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.assets.materials.add(material);
    const sky = new THREE.Mesh(this.assets.own(new THREE.SphereGeometry(2200, 32, 16)), material);
    sky.renderOrder = -20;
    this.scene.add(sky);
    return sky;
  }

  // Painter's order in one transparent belt: sky mist, then four independent
  // ridgelines. Each noise octave wraps around the river without a seam.
  private createHaze() {
    const n = HAZE_SLICES, columns = (1 + RIDGE_HEIGHTS.length) * n;
    const belt = this.assets.own(new THREE.BufferGeometry());
    const position = new THREE.BufferAttribute(new Float32Array(columns * 4 * 3), 3);
    const indices = new Uint16Array(columns * 3 * 6);
    const random = seededRandom(4480);
    const heights = new Float32Array(n);
    const sunrise = Math.atan2(DAWN_LIGHT[0], DAWN_LIGHT[2]);
    for (let layer = 0; layer <= RIDGE_HEIGHTS.length; layer++) {
      if (layer) {
        heights.fill(RIDGE_HEIGHTS[layer - 1]);
        let amplitude = 28 - layer * 2;
        for (let count = 9 + layer * 2; count <= n; count *= 2) {
          const knots = Float32Array.from({ length: count }, () => amplitude * (random() * 2 - 1));
          const phase = random();
          for (let i = 0; i < n; i++) {
            const u = i * count / n + phase, j = Math.floor(u);
            heights[i] += THREE.MathUtils.lerp(knots[j % count], knots[(j + 1) % count], THREE.MathUtils.smoothstep(u - j, 0, 1));
          }
          amplitude *= 0.54;
        }
      }
      for (let i = 0; i < n; i++) {
        const angle = i * Math.PI * 2 / n;
        const x = HAZE_RADIUS * Math.sin(angle), z = HAZE_RADIUS * Math.cos(angle);
        const v = (layer * n + i) * 4, next = (layer * n + (i + 1) % n) * 4;
        // Leave the captured two-degree sunrise and its reflection visible
        // through a fixed valley. Nearer shoulders fall away a little earlier.
        const bank = THREE.MathUtils.smoothstep(Math.abs(angle - sunrise), layer ? 0.04 : 0.12, 0.4 + layer * 0.04);
        const h = Math.max(0, heights[i]) * (0.055 + 0.945 * bank);
        position.setXYZ(v, x, layer ? 0 : -160, z);
        position.setXYZ(v + 1, x, layer ? h * 0.43 : -3, z);
        position.setXYZ(v + 2, x, layer ? h : 7 + 69 * bank, z);
        position.setXYZ(v + 3, x, layer ? h + 1.25 : 27 + 128 * bank, z);
        for (let row = 0; row < 3; row++) {
          const a = v + row, b = next + row;
          indices.set([a, b, a + 1, b, b + 1, a + 1], ((layer * n + i) * 3 + row) * 6);
        }
      }
    }
    belt.setIndex(new THREE.BufferAttribute(indices, 1));
    belt.setAttribute('position', position);
    belt.setAttribute('color', new THREE.BufferAttribute(new Float32Array(columns * 4 * 4), 4));
    const material = new THREE.MeshBasicMaterial({
      side: THREE.BackSide, vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false,
    });
    this.assets.materials.add(material);
    const haze = new THREE.Mesh(belt, material);
    haze.renderOrder = -10;
    this.scene.add(haze);
    return haze;
  }

  private tintHaze(fog: THREE.Color, horizon: string, sunlight: string) {
    const ranges = {
      dawn: ['#abaab6', '#8a95a9', '#657d93', '#405f73'],
      day: ['#a3b7c4', '#87a3b6', '#698ca1', '#4a7284'],
      evening: ['#907e95', '#716885', '#4f5677', '#2d405b'],
    }[this.atmosphere].map(tint => new THREE.Color(tint));
    const { position, color } = this.haze.geometry.attributes;
    const n = HAZE_SLICES, sun = new THREE.Color(sunlight);
    const sky = fog.clone().lerp(new THREE.Color(horizon), 0.63);
    const air = new THREE.Color(), crest = new THREE.Color(), foot = new THREE.Color();
    const paint = (v: number, c: THREE.Color, alpha = 1) => color.setXYZW(v, c.r, c.g, c.b, alpha);
    const direction = this.sunDirection, horizontal = Math.hypot(direction.x, direction.z);
    for (let i = 0; i < n; i++) {
      const x = position.getX(i * 4) / HAZE_RADIUS, z = position.getZ(i * 4) / HAZE_RADIUS;
      const azimuth = Math.max(0, (x * direction.x + z * direction.z) / horizontal);
      const glow = azimuth ** 8 * (this.atmosphere === 'day' ? 0.28 : 1);
      air.copy(sky).lerp(sun, 0.54 * glow).multiplyScalar(1 + glow ** 4 * 0.52);
      paint(i * 4, fog);
      paint(i * 4 + 1, fog);
      const veil = foot.lerpColors(fog, air, THREE.MathUtils.smoothstep(position.getY(i * 4 + 2), 7, 76));
      paint(i * 4 + 2, veil, 0.76);
      paint(i * 4 + 3, veil, 0);
      for (let layer = 0; layer < ranges.length; layer++) {
        const start = (layer + 1) * n * 4, v = start + i * 4;
        const slope = position.getY(start + (i + 2) % n * 4 + 2) - position.getY(start + (i + n - 2) % n * 4 + 2);
        const shade = THREE.MathUtils.clamp(slope * (x * direction.z - z * direction.x) * 0.012, -0.14, 0.14);
        crest.copy(ranges[layer]).multiplyScalar(1 + shade).lerp(air, glow * (0.31 - layer * 0.09));
        // Low saddles dissolve into the mist instead of tracing a dark line along it.
        const visibility = THREE.MathUtils.smoothstep(position.getY(v + 2), 4, 42);
        paint(v, fog, 0);
        paint(v + 1, foot.copy(crest).lerp(fog, 0.34), 0.65 * visibility);
        paint(v + 2, crest, visibility);
        paint(v + 3, crest, 0);
      }
    }
    color.needsUpdate = true;
  }

  private createWater(near = true): THREE.Mesh {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 }, deep: { value: new THREE.Color('#537978') },
        skyColor: { value: new THREE.Color('#ddcdb2') }, lightDirection: { value: this.sunDirection },
        lightColor: { value: new THREE.Color('#ffe3ae') },
        wakes: { value: Array.from({ length: MAX_WAKES }, () => new THREE.Vector4(0, 0, -100, 0)) },
        mirror: { value: this.mirror.target.texture }, mirrorMatrix: { value: this.mirror.matrix },
        mirrorStrength: this.mirror.strength,
        swimmer: { value: this.swimmer },
        bridgeFlow: { value: this.bridgeFlow },
        ink: { value: new THREE.Vector4(0, 0, 0, 0) },
        waveLane: { value: new THREE.Vector4() },
        vortex: { value: new THREE.Vector4() },
        vortexLook: { value: new THREE.Vector2() },
        vortexRelief: this.vortexRelief, nearField: { value: near },
      },
      vertexShader: `${waveShader}
        ${vortexProfile}
        uniform vec4 vortex;
        uniform vec2 vortexLook;
        uniform bool nearField;
        uniform float vortexRelief;
        varying vec3 vWorld;
        varying vec2 vSlope;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vec2 delta = world.xz - cameraPosition.xz;
          bool hollow = nearField && vortexRelief > 0.0 && vortexLook.y > 0.0;
          if (nearField) {
            vec2 focus = delta * (0.6 * (1.0 - smoothstep(16.0, 42.0, length(delta))));
            if (hollow) {
              // Keep the fine grid through the breakers, not just over the throat.
              vec2 offset = world.xz - vortex.xy;
              float dense = 1.0 - smoothstep(5.0, 7.8, length(offset) / vortexLook.x);
              focus = mix(focus, 0.60 * offset, dense * vortexRelief);
            }
            world.xz -= focus;
          }
          world.y = waterHeight(world.xz) + modelMatrix[3].y;
          if (!nearField) world.y -= 3.6 * (1.0 - smoothstep(24.0, 66.0, length(delta)));
          vec2 p = world.xz;
          vec2 slope = vec2(0.0);
          ${swellSlope}
          if (hollow) {
            vec2 q = (p - vortex.xy) / vortexLook.x;
            if (dot(q, q) < 6.76) {
              float drop = vortexHeight(q, vortex.w);
              world.y += drop * vortexLook.x * vortexRelief;
              vec2 dx = vec2(0.005, 0.0);
              slope += (vec2(vortexHeight(q + dx, vortex.w), vortexHeight(q + dx.yx, vortex.w))
                - drop) * (vortexRelief / dx.x);
            }
          }
          vSlope = slope;
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: `uniform float time; uniform vec3 deep; uniform vec3 skyColor;
        uniform vec3 lightDirection; uniform vec3 lightColor; varying vec3 vWorld;
        uniform vec4 swimmer; varying vec2 vSlope;
        uniform bool nearField; uniform float vortexRelief;
        ${riverShader}
        ${inkShader}
        ${whirlpoolShader}
        ${bridgeRiverShader}
        void main() {
          vec2 p = vWorld.xz;
          // The coarse sheet can span the entire throat in one triangle.
          if (!nearField && vortexRelief > 0.0 && distance(p, vortex.xy) < ${VORTEX_CLEARANCE} * vortexLook.x) discard;
          float distanceToEye = distance(cameraPosition, vWorld);
          // Bend the short wave fronts along the current. Lose the fine chop
          // before it turns into a repeating pattern from the ship's camera.
          float drift = sin(dot(p, vec2(0.19, 0.37)) - time * 0.48);
          float eddy = sin(dot(p, vec2(-0.53, 0.14)) + drift * 1.7 + time * 0.31);
          vec2 flow = p + vec2(eddy * 0.84 + drift, drift * 0.6 - eddy * 0.35);
          float swell = sin(dot(flow, vec2(0.61, 1.26)) - time * 1.33);
          float crest = sin(dot(flow, vec2(-0.42, 3.84)) - time * 2.12 + swell);
          float chop = sin(dot(flow, vec2(2.72, 5.75)) - time * 3.45 + 1.6 * eddy)
            * (1.0 - smoothstep(18.0, 83.0, distanceToEye));
          vec2 ripples = vec2(swell * 0.025 - 0.014 * crest, 0.029 * crest + 0.013 * swell)
            + vec2(0.018, 0.024) * chop;
          vec3 normal = normalize(vec3(ripples.x - vSlope.x, 1.0, ripples.y - vSlope.y));
          vec3 view = normalize(cameraPosition - vWorld);
          float fresnel = pow(1.0 - max(dot(view, normal), 0.0), 3.0);
          float along = clamp(-p.y / 28.0, 0.0, 84.0);
          float segment = floor(along);
          float bank = mix(sin(segment * 0.13) * 7.0 + sin(segment * 0.31) * 1.4,
            sin((segment + 1.0) * 0.13) * 7.0 + sin((segment + 1.0) * 0.31) * 1.4, fract(along)) + 13.8;
          // The Assi and the Varuna draw their own water as far as their mouths.
          if (p.x - bank + 13.8 < ${STREAM_MOUTH.toFixed(1)} && ((p.y > ${ASSI_STREAM.from.toFixed(1)} && p.y < ${ASSI_STREAM.to.toFixed(1)})
            || (p.y > ${VARUNA_STREAM.from.toFixed(1)} && p.y < ${VARUNA_STREAM.to.toFixed(1)}))) discard;
          vec3 color = riverColor(deep, p, p.x - bank, ripples, fresnel, distanceToEye);
          color = bridgeRiver(color, p, ripples, distanceToEye);
          float glint = pow(max(dot(reflect(-lightDirection, normal), view), 0.0), 205.0);
          color += lightColor * glint * 0.8;
          color += lightColor * (0.005 * swell + 0.006 * crest + 0.005 * chop);
          float mist = smoothstep(65.0, 280.0, distanceToEye);
          // The air haze sits over the river, not down inside the funnel.
          if (nearField && vortexRelief > 0.0) mist *= 1.0 - 0.88 * smoothstep(0.0, 7.5, -vWorld.y);
          color = mix(undertow(color, vWorld, normal, view, distanceToEye), skyColor, mist);
          float alpha = 1.0;
          if (swimmer.w > 0.0) {
            // The distant sheet doubles as the silt bed behind a swimmer, with no additional scene pass.
            if (vWorld.y < -1.0) color = deep * 0.58;
            else {
              vec3 toBody = cameraPosition - swimmer.xyz;
              float across = length(toBody - view * dot(toBody, view));
              float clear = swimmer.w * (1.0 - smoothstep(0.95, 2.65, across + crest * 0.058));
              color = mix(color, deep * 1.35, clear * 0.8);
              alpha -= 0.62 * clear;
            }
          }
          gl_FragColor = vec4(tide(color, p, normal), alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.assets.materials.add(material);
    const geometry = this.assets.own(near
      ? new THREE.PlaneGeometry(2 * WATER_HALF_X, 2 * WATER_HALF_Z, WATER_HALF_X, WATER_HALF_Z)
      : new THREE.PlaneGeometry(420, ROUTE_LENGTH + 900, 20, 160));
    geometry.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(geometry, material);
    water.renderOrder = near ? -2 : 0;
    water.position.set(near ? 110 : 145, near ? 0 : -0.4, near ? -80 : -ROUTE_LENGTH / 2);
    this.scene.add(water);
    return water;
  }

  private createFarBank(): void {
    const batch = new GeometryBatch(this.assets);
    const sand = this.assets.material('#d9c8a0', 'sand');
    const green = this.assets.material('#8d9476');
    const random = seededRandom(201);
    const beach = createSandGeometry(ROUTE_LENGTH);
    batch.add(beach, sand, 0, 0, 0);
    beach.dispose();
    for (let i = -3; i < ghats.length + 3; i++) {
      const z = -(i + 0.5) * GHAT_LENGTH;
      const x = sandEdge(z) + 28;
      const count = random() < 0.3 ? 0 : 1 + Math.floor(random() * 3);
      for (let j = 0; j < count; j++) {
        const height = 0.45 + random() * 0.75;
        batch.add(this.assets.pebble, green, x + 18 + random() * 40, 1.6 + height * 0.5,
          z + (random() - 0.5) * 25, 1.0 + random() * 2, height, 1.3 + random());
      }
    }
    for (const mesh of batch.finish(this.root, false)) mesh.layers.enable(REFLECTED_LAYER);
  }

  private boatGeometry(batch: GeometryBatch, canopy: boolean, paint: THREE.Material): void {
    const hull = new THREE.BufferGeometry();
    const vertices: number[] = [];
    const indices: number[] = [];
    const uv: number[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const beam = 0.05 + Math.pow(Math.sin(t * Math.PI), 0.72);
      const cross = [[-1, 0.42], [-0.86, 0.05], [-0.42, -0.26], [0.42, -0.26], [0.86, 0.05], [1, 0.42]];
      cross.forEach(([cx, cy], j) => {
        vertices.push(cx * beam, cy + Math.pow(Math.abs(t - 0.5) * 2, 4) * 0.16, (t - 0.5) * 6.5);
        uv.push(j / 5, t);
      });
      if (i < 16) for (let j = 0; j < 5; j++) {
        const a = i * 6 + j;
        indices.push(a, a + 6, a + 1, a + 1, a + 6, a + 7);
      }
    }
    hull.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    hull.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    hull.setIndex(indices);
    hull.computeVertexNormals();
    batch.add(hull, paint, 0, 0, 0);
    const wood = this.assets.material('#856347', 'wood');
    batch.add(hull, wood, 0, 0.055, 0, 0.95, 0.92, 0.97);
    hull.dispose();
    // Shorter outboard boards fit inside the narrowing bow and stern.
    for (let i = -2; i <= 2; i++) batch.box(wood, i * 0.26, 0.045, 0, 0.245, 0.08, Math.abs(i) === 2 ? 3.3 : 4.35);
    for (let i = -1; i <= 1; i++) batch.box(this.assets.material('#c0a274', 'wood'), 0, 0.38, i * 1.42, i ? 1.52 : 1.77, 0.13, 0.36);
    for (const side of [-1, 1]) {
      batch.box(this.assets.material('#b6976c', 'wood'), side * 0.54, 0.3975, 0, 0.29, 0.095, 3.76);
    }
    for (const side of [-1, 1]) {
      const points = Array.from({ length: 17 }, (_, i) => {
        const t = i / 16;
        return new THREE.Vector3(side * (0.05 + Math.pow(Math.sin(t * Math.PI), 0.72)), 0.45 + Math.pow(Math.abs(t - 0.5) * 2, 4) * 0.16, (t - 0.5) * 6.5);
      });
      const rim = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 20, 0.055, 5, false);
      batch.add(rim, this.assets.material('#ffe7a4'), 0, 0, 0);
      rim.dispose();
      for (const end of [-1, 1]) {
        const tyre = this.assets.material('#29282b');
        batch.add(this.assets.ring, tyre, side * 0.98, 0.245, end * 1.12, 0.148, 0.148, 0.42, Math.PI / 2);
        batch.add(this.assets.ring, tyre, side * 0.98, 0.245, end * 1.12, 0.11, 0.11, 0.42, Math.PI / 2);
        batch.box(this.assets.material('#e5cea2'), side * 0.977, 0.421, end * 1.12, 0.03, 0.17, 0.03);
      }
    }
    batch.cylinder(this.assets.material('#746044'), 0, 0.49, 2.6, 0.1, 0.22);
    if (canopy) {
      for (const a of [-1, 1]) for (const b of [-1, 1]) batch.cylinder(wood, a * 0.82, 1.20, b * 1.25, 0.03, 1.7);
      for (let i = 0; i < 8; i++) batch.box(i % 2 ? this.assets.material('#fff1cf') : paint, 0, 2.07, -1.6 + i * 0.46, 2.15, 0.09, 0.46);
      batch.box(this.assets.material('#d6c9a8'), 0, 1.97, -1.78, 2.15, 0.25, 0.06);
    }
  }

  private createBoats(): void {
    this.boats = new BoatFleet(this.assets, this.people, Math.floor(Math.random() * 0x7fffffff),
      (batch, canopy, paint) => this.boatGeometry(batch, canopy, paint));
    this.root.add(this.boats.root);
    markReflected(this.boats.root);
    const waves = this.boats.physics.waves;
    for (const water of [this.water, this.farWater]) {
      if (!(water.material instanceof THREE.ShaderMaterial)) continue;
      water.material.uniforms.wakes.value = waves.uniforms;
      water.material.uniforms.ink.value = waves.ink;
      water.material.uniforms.waveLane.value = waves.waveLane;
      water.material.uniforms.vortex.value = waves.vortex;
      water.material.uniforms.vortexLook.value = waves.vortexLook;
    }
    this.edges?.shareWaves(waves);
  }

  updateBoats(dt: number, player: THREE.Vector3, controlled: string | null, input: BoatInput, reducedMotion: boolean,
    swimmer: { x: number; y: number; z: number } | null = null): void {
    if (swimmer) this.swimmer.set(swimmer.x, swimmer.y, swimmer.z, THREE.MathUtils.smoothstep(WATER_LEVEL - swimmer.y, -0.48, 0.25));
    else this.swimmer.w = 0;
    if (this.water.material instanceof THREE.ShaderMaterial) this.water.material.transparent = this.swimmer.w > 0;
    this.boats?.advance(dt, player, controlled, input, swimmer);
    this.boats?.update(player, controlled, reducedMotion, this.crossing);
  }

  updateAnimals(dt: number, player: THREE.Vector3, controlled: AnimalId | null, input: AnimalInput, kneeling: boolean): void {
    this.animals?.update(dt, this.boats?.physics.waves.time ?? this.elapsed, player, controlled, input, kneeling);
  }

  private createBirds(): void {
    const batch = new GeometryBatch(this.assets);
    const material = this.assets.material('#6d746c');
    batch.ball(material, 0, 0, 0, 0.14, 0.11, 0.28);
    for (const side of [-1, 1]) batch.box(material, side * 0.29, 0.07, -0.02, 0.48, 0.035, 0.19, side * 0.22, side * 0.16);
    const meshes = batch.finish(new THREE.Group(), false);
    this.birds = new THREE.InstancedMesh(meshes[0].geometry, material, 24);
    this.birds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.birds.frustumCulled = false;
    this.scene.add(this.birds);
  }

  private createSteam(): void {
    const positions = new Float32Array(ghats.length * 12 * 3);
    const geometry = this.assets.own(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.PointsMaterial({ color: '#e7e1d4', size: 0.065, transparent: true, opacity: 0.3, depthWrite: false });
    this.assets.materials.add(material);
    this.steam = new THREE.Points(geometry, material);
    this.steam.frustumCulled = false;
    this.scene.add(this.steam);
  }

  /**
   * Solids of the loaded ghats within reach of `z`. The arrays are cached until
   * the loaded set changes, so callers must treat them as read-only.
   */
  solidsNear(z: number): readonly Solid[] {
    let lo = Infinity;
    let hi = -1;
    for (const chunk of this.chunks) {
      if (Math.abs(chunk.center - z) >= GHAT_LENGTH * 1.6) continue;
      lo = Math.min(lo, chunk.ghat.index);
      hi = Math.max(hi, chunk.ghat.index);
    }
    if (hi < 0) return NO_SOLIDS;
    const key = lo * 128 + hi;
    let solids = this.solidCache.get(key);
    if (!solids) {
      const list: Solid[] = [];
      for (const chunk of this.chunks) {
        if (chunk.ghat.index < lo || chunk.ghat.index > hi) continue;
        for (const solid of chunk.solids) list.push(solid);
      }
      solids = list;
      this.solidCache.set(key, solids);
    }
    return solids;
  }

  solidsAt(x: number, z: number, except: AnimalId | null = null): readonly Solid[] {
    return landRegion(x, z) === 'sand' ? this.animals?.solidsNear(z, except) ?? NO_SOLIDS : this.solidsNear(z);
  }

  ensureAround(z: number, range = 1): void {
    const index = ghatAt(z).index;
    for (let i = Math.max(0, index - range); i <= Math.min(ghats.length - 1, index + range); i++) this.loadGhat(i);
  }

  private loadGhat(index: number): void {
    if (this.disposed || this.loaded.has(index)) return;
    let chunk = this.parked.get(index);
    if (chunk) {
      this.parked.delete(index);
      this.root.add(chunk.root);
      this.life.resume(chunk.ghat.id);
      this.dressAndFreeze(chunk);
    } else {
      chunk = this.buildGhat(ghats[index]);
      freezeStatic(chunk.root, chunk.life);
      markReflected(chunk.root, [chunk.details, chunk.galiArchitecture, chunk.galiDetails, chunk.life]);
      this.prewarm?.(chunk.root);
    }
    if (chunk.span && this.animals) this.animals.landing = chunk.span.bank;
    this.chunks.push(chunk);
    this.loaded.set(index, chunk);
    this.solidCache.clear();
    this.waterAreasDirty = true;
  }

  /** Detaches a distant ghat into a small LRU cache, disposing the least recently used beyond it. */
  private unloadGhat(position: number): void {
    const [chunk] = this.chunks.splice(position, 1);
    if (chunk.span && this.animals) this.animals.landing = [];
    this.loaded.delete(chunk.ghat.index);
    this.root.remove(chunk.root);
    this.life.park(chunk.ghat.id);
    this.parked.set(chunk.ghat.index, chunk);
    for (const [index, stale] of this.parked) {
      if (this.parked.size <= PARKED_CHUNKS) break;
      this.parked.delete(index);
      this.life.remove(stale.ghat.id);
      stale.landmark?.dispose();
      stale.lantern?.dispose();
      this.assets.disposeBatches(stale.root);
    }
    this.solidCache.clear();
    this.waterAreasDirty = true;
  }

  templeAt(x: number, y: number, z: number): TempleSite | null {
    for (const chunk of this.chunks) {
      for (const site of chunk.temples) if (templeContains(site, x, y, z)) return site;
    }
    return null;
  }

  canLand(position: THREE.Vector3): boolean {
    if (!isDryLand(position.x, position.z, 0.36)) return false;
    if (landRegion(position.x, position.z) === 'ghats') this.ensureAround(position.z, position.x - shoreX(position.z) < CITY_EDGE + 25 ? 2 : 1);
    return !this.solidsAt(position.x, position.z).some(solid =>
      solid.minY < position.y + 1.72 && solid.maxY > position.y + 0.1 && insideSolid(position.x, position.z, solid, 0.36));
  }

  get debug() {
    return {
      loaded: this.chunks.map(chunk => chunk.ghat.id),
      parked: [...this.parked.values()].map(chunk => chunk.ghat.id),
      retainedGeometry: this.assets.geometries.size,
      traffic: this.edges?.nearbyTraffic ?? [],
      life: this.life.debug,
      animals: this.animals?.debug ?? [],
      places: this.chunks.flatMap(chunk => chunk.places.map(({ kind, ghat, x, z }) => ({ kind, ghat, x, z }))),
      doors: this.chunks.flatMap(chunk => chunk.doors.map(door => ({ ...door, roof: { ...door.roof } }))),
      lanes: this.chunks.flatMap(chunk => galiPlan(chunk.ghat.index).lanes.map(lane => ({ ...lane, ghat: chunk.ghat.index }))),
      bikeSpots: this.chunks.flatMap(chunk => chunk.bikeSpots.map(spot => ({ ...spot }))),
      lighting: {
        capturedSky: this.scene.environment !== null,
        proceduralSkyVisible: this.sky.visible,
        twilight: this.twilight,
        sunIntensity: this.sun.intensity,
        sunColor: `#${this.sun.color.getHexString()}`,
        ambientIntensity: this.ambient.intensity,
        castsShadows: this.sun.castShadow,
        sunPosition: this.sun.position.toArray(),
        sunTarget: this.sun.target.position.toArray(),
        worldOrigin: this.root.position.toArray(),
        propsReady: this.propsReady,
        dressedChunks: this.chunks.filter(chunk => chunk.dressed).length,
      },
    };
  }

  placeNear(x: number, z: number): PlaceDetail | null {
    let nearest: PlaceDetail | null = null;
    let distance = 3.5;
    for (const chunk of this.chunks) {
      if (Math.abs(chunk.center - z) > GHAT_LENGTH) continue;
      for (const place of chunk.places) {
        const next = Math.hypot(place.x - x, place.z - z);
        if (next < distance) { nearest = place; distance = next; }
      }
    }
    return nearest;
  }

  doorNear(x: number, y: number, z: number): GaliDoor | null {
    let nearest: GaliDoor | null = null;
    let distance = 1.35;
    for (const chunk of this.chunks) {
      if (Math.abs(chunk.center - z) > GHAT_LENGTH * 1.5) continue;
      for (const door of chunk.doors) {
        const laneDistance = Math.hypot(door.x - x, door.z - z) + Math.abs(door.y - y) * 0.25;
        const roofDistance = Math.hypot(door.roof.x - x, door.roof.z - z) + Math.abs(door.roof.y - y) * 0.25;
        const next = Math.min(laneDistance, roofDistance);
        if (next < distance) { nearest = door; distance = next; }
      }
    }
    return nearest;
  }

  /** Fills `out` with the parked-bicycle spots within `range` of `z` along the river, and returns it. */
  bikeSpotsNear(z: number, range: number, out: BikeSpot[] = []): BikeSpot[] {
    out.length = 0;
    for (const chunk of this.chunks) {
      if (Math.abs(chunk.center - z) > range + GHAT_LENGTH) continue;
      for (const spot of chunk.bikeSpots) if (Math.abs(spot.z - z) <= range) out.push(spot);
    }
    return out;
  }

  galiLampSpot(): GaliLampSpot {
    return mathGaliLampSpot();
  }

  galiLaneName(x: number, z: number): string | null {
    return mathGaliLaneName(x, z);
  }

  updateLantern(time: number, sold?: Bottle, speaker?: string, level?: number): void {
    this.loaded.get(SHOP.ghat)?.lantern?.update(time, sold, speaker, level);
  }

  /** Tells a ghat's chaiwala about an order, `time` seconds in (-1 while the traveler walks over), or null for none. */
  serveChai(id: GhatId, offer: StallOffer | null, time = -1): void {
    this.life.serve(id, offer, time);
  }

  /** Where the chaiwala's stream of chai leaves the spout this frame, if he is pouring. */
  chaiSpout(id: GhatId, out: THREE.Vector3): boolean {
    return this.life.spout(id, out);
  }

  setQuality(scale: number): void {
    this.farDistance = 250 + scale * 45;
    this.midDistance = 70 + scale * 32;
    this.detailDistance = 26 + scale * 17;
    if (this.scene.fog instanceof THREE.Fog) this.scene.fog.far = this.farDistance - 8;
    this.edges?.setFar(this.farDistance, scale);
    this.mirror.scale = scale >= 1 ? 0.5 : scale > 0.75 ? 0.42 : 0.34;
  }

  /** Draws the river's reflection for the coming frame. From inside the lanes the river is out of sight, so it is skipped.
   * Without `refresh` the last reflection stands in for this frame. */
  reflect(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, wanted: boolean, refresh = true): void {
    const inland = camera.position.x - shoreX(camera.position.z) < CITY_EDGE - 2 && camera.position.y < 14;
    if (!wanted || inland || this.crossing && camera.position.x > 343) {
      this.mirror.strength.value = 0;
      return;
    }
    if (!refresh && this.mirror.strength.value > 0 && camera.position.y >= WATER_LEVEL + 0.04) return;
    // Only the levels where the reflected roots hang are searched; whatever there lacks the layer holds nothing mirrored.
    const hidden = this.mirrorHidden;
    hidden.length = 0;
    const gather = (parent: THREE.Object3D, keep: THREE.Object3D | null) => {
      for (const child of parent.children) {
        if (child !== keep && child.visible && !child.layers.isEnabled(REFLECTED_LAYER)) hidden.push(child);
      }
    };
    gather(this.scene, this.root);
    gather(this.root, null);
    for (const chunk of this.chunks) if (chunk.root.visible) gather(chunk.root, null);
    this.mirror.render(renderer, this.scene, camera, true, refresh, hidden);
    hidden.length = 0;
  }

  get daylight() { return this.atmosphere !== 'evening' && this.twilight === 0; }

  setAtmosphere(atmosphere: Atmosphere): void {
    this.atmosphere = atmosphere;
    this.twilight = this.sky.material.uniforms.twilight.value = 0;
    this.sky.material.uniforms.opacity.value = 1;
    this.sky.visible = !this.scene.environment;
    this.haze.material.color.setScalar(1);
    // Sunlight carries more of the contrast now that the sky supplies the fill.
    // Haze is graded separately from the sky band: river air is warm but not
    // bright, so a lighter fog colour would bleach the whole middle distance.
    const options = {
      dawn: { top: '#83b9d1', horizon: '#e9c39e', fog: '#bdb5a9', water: '#325965', sun: '#ffdfb3', intensity: 3.25, ambient: 1.1, direction: DAWN_LIGHT, near: 108 },
      day: { top: '#9cbdce', horizon: '#dcd7c2', fog: '#b9bdb2', water: '#4b5946', sun: '#fff1d2', intensity: 4.2, ambient: 1.25, direction: [0.6, 0.9, -0.4], near: 112 },
      evening: { top: '#485e93', horizon: '#c49487', fog: '#897a83', water: '#1d4951', sun: '#ffad65', intensity: 1.85, ambient: 0.85, direction: [-0.8, 0.25, -0.4], near: 74 },
    }[atmosphere];
    this.sun.color.set(options.sun);
    this.sunBase = options.sun;
    this.sun.intensity = this.sunPower = options.intensity;
    this.ambientBase = options.ambient;
    this.ambient.intensity = options.ambient;
    this.ambient.color.set(atmosphere === 'evening' ? '#a7aecb' : '#e5e5d6');
    this.sunDirection.set(options.direction[0], options.direction[1], options.direction[2]).normalize();
    this.scene.fog = new THREE.Fog(options.fog, options.near, this.farDistance - 8);
    this.tintHaze(this.scene.fog.color, options.horizon, options.sun);
    this.sky.material.uniforms.top.value.set(options.top);
    this.sky.material.uniforms.horizon.value.set(options.horizon);
    this.sky.material.uniforms.sunTint.value.set(options.sun);
    for (const water of [this.water, this.farWater]) {
      if (water.material instanceof THREE.ShaderMaterial) {
        water.material.uniforms.deep.value.set(options.water);
        water.material.uniforms.skyColor.value.set(options.fog);
        water.material.uniforms.lightColor.value.set(options.sun);
      }
    }
    for (const material of this.lampMaterials) material.emissiveIntensity = atmosphere === 'evening' ? 3.0 : 0.25;
    weatherUniforms.weatherEvening.value = atmosphere === 'evening' ? 1 : atmosphere === 'dawn' ? 0.25 : 0;
    this.edges?.setAtmosphere(options.water, options.fog, options.sun, atmosphere === 'evening');
    this.diyas?.setEvening(atmosphere === 'evening');
    void this.applyEnvironment();
  }

  /** Time-lapse above the Black Pearl. No HDR loads or geometry changes on a film frame. */
  setTwilight(t: number): void {
    if (t === this.twilight) return;
    if (t === 0) { this.setAtmosphere(this.atmosphere); return; }
    const { lerp, smoothstep } = THREE.MathUtils;
    const amber = smoothstep(t, 0, 0.36), dusk = smoothstep(t, 0.36, 0.7), night = smoothstep(t, 0.7, 1);
    const mix = (day: number, gold: number, blue: number, dark: number) =>
      lerp(lerp(lerp(day, gold, amber), blue, dusk), dark, night);
    const tint = (color: THREE.Color, day: number, gold: number, blue: number, dark: number) =>
      color.set(day).lerp(this.dummyColor.set(gold), amber).lerp(this.dummyColor.set(blue), dusk).lerp(this.dummyColor.set(dark), night);
    const sky = this.sky.material.uniforms;
    this.sky.visible = true;
    sky.twilight.value = this.twilight = t;
    sky.opacity.value = this.scene.background ? smoothstep(t, 0, 0.35) : 1;
    tint(sky.top.value, 0x9cbdce, 0x574d86, 0x201c58, 0x060d24);
    tint(sky.horizon.value, 0xdcd7c2, 0xffac55, 0xef7477, 0x354979);
    const moon: THREE.Vector3 = sky.moonDirection.value;
    moon.set(-0.41 - 0.5 * night, 0.29 + 0.056 * night, 0.91 - 0.58 * night).normalize();
    this.sunDirection.set(lerp(0.6, -0.92, amber), lerp(0.9, 0.19, amber), lerp(-0.4, 0.36, amber))
      .normalize().lerp(moon, smoothstep(t, 0.48, 0.7)).normalize();
    tint(this.sun.color, 0xfff1d2, 0xffad57, 0xffc4a4, 0xb2ccff);
    sky.sunTint.value.copy(this.sun.color);
    this.sunPower = mix(4.2, 3.25, 1.56, 1.12);
    this.skyFill = mix(0.46, 0.34, 0.23, 0.115);
    this.ambientBase = mix(1.25, 1.13, 1.06, 1.25);
    tint(this.ambient.color, 0xe5e5d6, 0xffd7b6, 0xb8bcff, 0x879fff);
    const fog = this.scene.fog as THREE.Fog;
    fog.near = mix(112, 95, 86, 58);
    tint(fog.color, 0xb9bdb2, 0xc28a68, 0x7b607b, 0x223456);
    tint(this.haze.material.color, 0xffffff, 0xffb483, 0xca839e, 0x465782);
    for (const water of [this.water, this.farWater]) {
      const uniforms = (water.material as THREE.ShaderMaterial).uniforms;
      const deep = tint(uniforms.deep.value, 0x4b5946, 0x4d4651, 0x242948, 0x091630);
      uniforms.skyColor.value.copy(fog.color);
      uniforms.lightColor.value.copy(this.sun.color);
      if (water === this.water) this.edges?.tintStreams(deep, fog.color, this.sun.color);
    }
    weatherUniforms.weatherEvening.value = dusk;
    for (const material of this.lampMaterials) material.emissiveIntensity = lerp(0.25, 3, dusk);
  }

  private readonly dummyColor = new THREE.Color();

  /** Distance from the walker or the camera, whichever is nearer, to a ghat's riverfront. */
  private reach(center: number, player: THREE.Vector3, camera: THREE.Camera): number {
    // Raj's chunk extends all the way across the river, not just to the steps.
    const shore = Math.abs(center - BRIDGE.z) < GHAT_LENGTH / 2 ? RAJ_BRIDGE.east : shoreX(center) + 8;
    return Math.min(
      Math.hypot(Math.max(0, player.x - shore), center - player.z),
      Math.hypot(Math.max(0, camera.position.x - shore), center - camera.position.z),
    );
  }

  update(time: number, player: THREE.Vector3, camera: THREE.Camera, reducedMotion: boolean,
    bikes: readonly Solid[] = NO_SOLIDS, portrait = false): void {
    const clock = this.boats?.physics.waves.time ?? time;
    this.elapsed = reducedMotion ? clock * 0.35 : clock;
    const playerLocal = player.x - shoreX(player.z);
    this.streamBackdrops(player.z, camera.position.z);
    if (!this.crossing) {
      if (playerLocal < RIVER_EDGE + 8) this.ensureAround(player.z, playerLocal < CITY_EDGE + 25 ? 2 : 1);
      // The landing and its colliders are in Raj's chunk even when the city is behind the camera.
      else if (Math.abs(player.z - BRIDGE.z) < this.midDistance + 48) this.ensureAround(BRIDGE.z, 0);
    }
    camera.updateMatrixWorld();
    this.viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.viewFrustum.setFromProjectionMatrix(this.viewMatrix);
    // Stream in the nearest visible ghat that is not standing yet.
    let next: GhatBackdrop | null = null;
    let nearest = Infinity;
    for (const backdrop of this.backdrops.values()) {
      const distance = this.reach(backdrop.center, player, camera);
      if (distance > this.midDistance + 48 || distance >= nearest || this.loaded.has(backdrop.index)) continue;
      this.chunkSphere.center.set(shoreX(backdrop.center) + (playerLocal < CITY_EDGE + 25 ? (CITY_EDGE + GALI_EDGE) / 2 : -12), 8, backdrop.center);
      if (!this.viewFrustum.intersectsSphere(this.chunkSphere)) continue;
      next = backdrop;
      nearest = distance;
    }
    if (next && !this.crossing) this.loadGhat(next.index);
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      if (this.reach(this.chunks[i].center, player, camera) > this.midDistance + 125) this.unloadGhat(i);
    }
    let soon: GhatChunk | null = null;
    let soonest = Infinity;
    let lanternDistance = Infinity;
    for (const chunk of this.chunks) {
      const distance = this.reach(chunk.center, player, camera);
      if (chunk.span) {
        // The boat prologue streams the crossing too, but the tunnel would wall off the landing.
        chunk.span.broken.visible = !!this.bridgeCar;
        chunk.span.intact.visible = !this.bridgeCar;
        chunk.span.shoulders.forEach((hinge, index) => {
          const panel = SHOULDERS[index];
          const drop = this.bridgeCar?.collapse(panel) ?? 0;
          hinge.rotation.x = panel.side * drop * 2.52;
          hinge.position.y = BRIDGE.surface - drop * 0.58;
        });
      }
      // How far the walker or the camera is from this ghat's lanes, which run from the city edge back to the Ring Road.
      const galiDistance = Math.min(
        Math.hypot(Math.max(0, Math.abs(player.z - chunk.center) - GHAT_LENGTH), outsideLanes(playerLocal)),
        Math.hypot(Math.max(0, Math.abs(camera.position.z - chunk.center) - GHAT_LENGTH), outsideLanes(camera.position.x - shoreX(camera.position.z))),
      );
      const along = Math.abs(player.z - chunk.center);
      // The whole crossing stays over the river. Keep the skyline, not the
      // interiors, wires and stalls behind it, until the cut to the gallis.
      const galiShown = !this.crossing && (galiDistance < 45 || player.y > 8 && along < GHAT_LENGTH * 1.8);
      if (!this.crossing && !chunk.galiDressed) {
        // Needed this frame, as after a teleport, it is built at once; otherwise the nearest is built a frame ahead of need.
        if (galiShown) this.dressGali(chunk);
        else if ((galiDistance < 60 || player.y > 6 && along < GHAT_LENGTH * 2.4) && galiDistance < soonest) {
          soon = chunk;
          soonest = galiDistance;
        }
      }
      chunk.root.visible = distance < this.farDistance;
      chunk.architecture.visible = distance < this.midDistance + (this.crossing ? 57 : 0);
      chunk.details.visible = distance < this.detailDistance;
      chunk.galiArchitecture.visible = galiShown;
      chunk.galiDetails.visible = galiShown && (galiDistance < 35 || player.y > 8 && along < GHAT_LENGTH * 1.2);
      if (chunk.lantern && galiShown) {
        const lantern = chunk.lantern;
        const range = (p: THREE.Vector3) => Math.hypot(p.x - SHOP.x, Math.max(0, SHOP.z - p.z, p.z - MANDIR.z));
        lanternDistance = Math.min(range(player), range(camera.position));
        if (lanternDistance < 44 && !lantern.details.parent) {
          lantern.dress(chunk.galiDetails);
          freezeStatic(lantern.details, lantern.live);
          this.prewarm?.(lantern.details);
        }
        lantern.details.visible = lanternDistance < 35;
        lantern.idle(this.elapsed);
      }
    }
    if (soon) this.dressGali(soon);
    for (const backdrop of this.backdrops.values()) {
      backdrop.root.visible = this.reach(backdrop.center, player, camera) < this.farDistance;
      backdrop.skyline.visible = !this.loaded.get(backdrop.index)?.root.visible;
    }
    if (this.boats) {
      if (this.waterAreasDirty) {
        this.boats.physics.setBathingAreas(this.life.waterAreas);
        this.waterAreasDirty = false;
      }
      this.life.update(clock, player, camera, this.boats.physics.waves, bikes);
    }
    this.lightRoute(player, lanternDistance, reducedMotion);
    const overSpan = this.crossing && camera.position.x > 32;
    const cutaway = overSpan && Math.abs(player.x - camera.position.x) > 90;
    // Reuse the same map for the portraits. Scale the bias with its texels
    // so the jaw, fringe and fingers can cast shadows a few millimetres away.
    const shadow = this.sun.shadow;
    const zoom = portrait ? 5 : 1;
    if (shadow.camera.zoom !== zoom) {
      shadow.camera.zoom = zoom;
      shadow.camera.updateProjectionMatrix();
      shadow.normalBias = 0.024 / zoom;
      shadow.bias = -0.00008 / zoom;
      shadow.needsUpdate = true;
    }
    if (portrait) this.sun.target.position.set(player.x, player.y + 1.3, player.z);
    else this.sun.target.position.set(cutaway ? camera.position.x : overSpan ? player.x + (camera.position.x - player.x) * 0.36 : player.x,
      overSpan ? Math.min(BRIDGE.surface, camera.position.y) : 6, cutaway ? camera.position.z - 9 : player.z - 4);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDirection, 70);
    // A cut can cross the river without changing zoom. The shadow camera
    // still holds the light position from the last rendered map.
    if (shadow.camera.position.distanceToSquared(this.sun.position) > (shadow.camera.right / zoom) ** 2)
      shadow.needsUpdate = true;
    this.water.position.set(Math.max(100, Math.round(player.x / 2) * 2), 0, Math.round(player.z / 2) * 2);
    const waves = this.boats?.physics.waves;
    this.vortexRelief.value = 0;
    if (waves && waves.vortexLook.y > 0) {
      // Only open the far sheet when the entire lip fits on the near sheet,
      // allowing for grid compression. Use the unsnapped centre for a smooth approach.
      const { vortex, vortexLook } = waves;
      const margin = Math.min(WATER_HALF_X - Math.abs(vortex.x - Math.max(100, player.x)),
        WATER_HALF_Z - Math.abs(vortex.y - player.z));
      this.vortexRelief.value = vortexLook.y * THREE.MathUtils.smoothstep(margin - VORTEX_CLEARANCE * vortexLook.x, 14, 50);
    }
    const car = this.bridgeCar;
    if (car) this.bridgeFlow.set(car.x, car.z, car.jump === 'splash' ? car.jumpTime : -1, 1);
    else this.bridgeFlow.w = 0;
    const waveTime = waves?.time ?? this.elapsed;
    if (this.water.material instanceof THREE.ShaderMaterial) this.water.material.uniforms.time.value = waveTime;
    if (this.farWater.material instanceof THREE.ShaderMaterial) this.farWater.material.uniforms.time.value = waveTime;
    this.edges?.update(waveTime, camera.position, player, this.bridgeCar);
    this.diyas?.update(this.elapsed, player, this.boats?.physics ?? null);
    if (this.birds) {
      for (let i = 0; i < this.birds.count; i++) {
        const t = this.elapsed * 0.18 + i * 2.4;
        this.dummy.position.set(30 + Math.cos(t * 0.5) * 20, 12 + Math.sin(t) * 2.3 + i % 4, player.z - 28 + Math.sin(t * 0.5) * 40);
        this.dummy.rotation.set(0.06, -t * 0.5, Math.sin(this.elapsed * 3 + i) * 0.19);
        this.dummy.scale.setScalar(0.62);
        this.dummy.updateMatrix();
        this.birds.setMatrixAt(i, this.dummy.matrix);
      }
      this.birds.instanceMatrix.needsUpdate = true;
    }
    if (this.steam) {
      const positions = this.steam.geometry.attributes.position as THREE.BufferAttribute;
      let count = 0;
      for (const chunk of this.chunks) {
        const source = chunk.steam;
        if (!source || Math.hypot(source.x - player.x, source.z - player.z) > this.detailDistance) continue;
        for (let j = 0; j < 12; j++) {
          const p = (this.elapsed * 0.3 + j / 12) % 1;
          positions.setXYZ(count++, source.x + Math.sin(p * 7 + j) * 0.075, source.y + p * 0.6, source.z + Math.cos(p * 9 + j) * 0.07);
        }
      }
      this.steam.visible = count > 0;
      this.steam.geometry.setDrawRange(0, count);
      if (count) {
        positions.clearUpdateRanges();
        positions.addUpdateRange(0, count * 3);
        positions.needsUpdate = true;
      }
    }
  }

  /**
   * Keeps both shrine lights in the scene and fades them instead. Hiding a light
   * changes the light count every material is compiled for, and three then
   * recompiles every program in view - a stall of a second or more.
   */
  private lightRoute(player: THREE.Vector3, lanternDistance: number, reducedMotion: boolean): void {
    const car = this.bridgeCar;
    const cover = car && (car.jump === 'transfer' || car.inTunnel)
      ? 1 - THREE.MathUtils.smoothstep(car.x, SPAN.west - 9, SPAN.west + 1) : 0;
    this.sun.intensity = this.sunPower * (1 - 0.97 * cover);
    this.scene.environmentIntensity = this.skyFill * (1 - 0.78 * cover);
    this.ambient.intensity = this.ambientBase * (this.scene.environment ? 0.18 : 1) * (1 - 0.65 * cover);
    if (car && cover > 0) {
      // Reuse the two warm lights for the ribs bracketing the car. Fade before moving a light.
      const { first, spacing, height } = TUNNEL_LIGHTS;
      const rib = (first - car.x) / spacing;
      for (let i = 0; i < this.shrineLights.length; i++) {
        const light = this.shrineLights[i];
        const offset = (reducedMotion ? 0.34 : rib - Math.floor(rib)) - i;
        light.color.set('#bbe4ff');
        light.position.set(car.x + offset * spacing, height, BRIDGE.z);
        light.distance = SHRINE_REACH + 1.6 * cover;
        light.intensity = 17 * cover * (1 - THREE.MathUtils.smoothstep(Math.abs(offset), 0.39, 1));
      }
      return;
    }
    this.shrineLights[0].color.set('#ffc577');
    this.shrineLights[1].color.set('#ffc577');
    this.shrineLights[0].distance = this.shrineLights[1].distance = SHRINE_REACH;
    if (lanternDistance < 32) {
      const fade = THREE.MathUtils.clamp((32 - lanternDistance) / 8, 0, 1);
      const [lantern, shrine] = this.shrineLights;
      lantern.position.set(COUNTER.x - 0.96, CITY_LEVEL + 2.26, COUNTER.z - 0.18);
      shrine.position.set(MANDIR.x + 1.33, CITY_LEVEL + 1.94, MANDIR.z + 0.18);
      lantern.intensity = 5.8 * fade;
      shrine.intensity = 3.9 * fade;
      return;
    }
    let first: TempleSite | null = null;
    let second: TempleSite | null = null;
    let firstDistance = 30;
    let secondDistance = 30;
    for (const chunk of this.chunks) {
      for (const site of chunk.temples) {
        const distance = Math.hypot(site.x - player.x, site.z - player.z);
        if (distance < firstDistance) {
          second = first;
          secondDistance = firstDistance;
          first = site;
          firstDistance = distance;
        } else if (distance < secondDistance) {
          second = site;
          secondDistance = distance;
        }
      }
    }
    this.placeShrineLight(this.shrineLights[0], first, firstDistance);
    this.placeShrineLight(this.shrineLights[1], second, secondDistance);
  }

  private placeShrineLight(light: THREE.PointLight, site: TempleSite | null, distance: number): void {
    if (site) light.position.set(site.x - 0.35, site.y + 1.7, site.z);
    light.intensity = site ? SHRINE_LIGHT * THREE.MathUtils.clamp((30 - distance) / 6, 0, 1) : 0;
  }

  get detailChunks(): number {
    let count = 0;
    for (const chunk of this.chunks) if (chunk.root.visible && chunk.details.visible) count++;
    return count;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const chunk of [...this.chunks, ...this.parked.values()]) {
      chunk.landmark?.dispose();
      chunk.lantern?.dispose();
    }
    this.animals?.dispose();
    this.edges?.dispose();
    this.assets.dispose();
    this.people.dispose();
    this.references?.dispose();
    this.mirror.dispose();
    this.scene.environment = null;
    this.scene.background = null;
    this.scene.remove(this.root, this.sun, this.sun.target, this.ambient, this.sky, this.haze, this.water, this.farWater);
    if (this.birds) { this.birds.dispose(); this.scene.remove(this.birds); }
    if (this.steam) this.scene.remove(this.steam);
    this.diyas?.dispose();
  }
}
