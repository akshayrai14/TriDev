import * as THREE from 'three';
import { createRiderPose, RIDER_PALM, solveArm, solveLeg } from './bikeMath';
import type { Point3, RiderPose } from './bikeMath';
import { clothPanel, mergeRigidMeshes, upperSleeve } from './geometry';
import type { MaterialMaps } from './geometry';
import { FOOT_OFFSET } from './landMath';
import { combHair, hairCap, hairLock, HairWind, neckProfile, StoryFace } from './StoryFace';

type Pair = readonly [number, number];
interface PoseKey {
  armX?: Pair; armY?: Pair; armZ?: Pair; forearm?: Pair;
  legX?: Pair; legZ?: Pair; knee?: Pair;
  lean?: number; headX?: number; drop?: number;
}
const both = (value: number): Pair => [value, value];
const outward = (value: number): Pair => [-value, value];
const THIGH = 0.39, SHIN = 0.333, ANKLE_HEIGHT = 0.086;
/** The warm light that fills a figure as it changes. */
const GLOW = new THREE.Color('#ffd98a');

/** Whole-body poses the engine sequences for leaps, boat climbs, mounting, eating, the ships and the stories. */
export type TravelerPose = 'crouch' | 'streamline' | 'pencil' | 'reach' | 'haul' | 'kneeUp'
  | 'stirrup' | 'spring' | 'swingOver' | 'stepOver' | 'hold' | 'sip' | 'bite' | 'toss' | 'offer'
  | 'bottle' | 'stow' | 'windup' | 'throw' | 'ropeA' | 'ropeB' | 'helm' | 'lookUp'
  | 'balance' | 'swan' | 'rubA' | 'rubB' | 'carry' | 'surf' | 'castLeft' | 'castRight' | 'slump' | 'darshan'
  | 'monkeyTuck' | 'monkeyReach' | 'monkeyPull' | 'monkeyPress' | 'monkeySquat' | 'lookout';
/** Who the traveller is: Aarav himself, or one of the characters a story turns him into. */
export type OutfitId = 'traveler' | 'street' | 'weaver' | 'racer' | 'captain' | 'prince';
/** Absolute joint angles for a whole-body pose driven from outside, such as pedalling a bicycle. Pairs are [left, right]. */
export interface RigPose {
  lean: number;
  /** The torso's turn about its spine; 0 when left out. */
  twist?: number;
  headX: number;
  armX: readonly [number, number];
  armY: readonly [number, number];
  armZ: readonly [number, number];
  forearm: readonly [number, number];
  legX: readonly [number, number];
  legZ: readonly [number, number];
  knee: readonly [number, number];
}
export type SwimStyle = 'breast' | 'crawl' | 'tread';
export type HeldItem = 'kulhad' | 'masala' | 'samosa' | 'jalebi' | 'kachori' | 'biscuit';

export interface HeldModel {
  group: THREE.Group;
  /** The tea's surface, or the food itself, which shrinks as it is eaten. */
  fill: THREE.Object3D;
  parts: THREE.Mesh[];
}

const isCup = (item: HeldItem) => item === 'kulhad' || item === 'masala';

/** Builds a cup or snack at its base; the traveler holds one, and a stall sets one down on its counter. */
export function createHeldModel(item: HeldItem): HeldModel {
  const group = new THREE.Group();
  group.name = `Held ${item}`;
  const parts: THREE.Mesh[] = [];
  const add = (geometry: THREE.BufferGeometry, color: string, roughness: number, parent: THREE.Object3D = group) => {
    const part = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide }));
    part.castShadow = true;
    parent.add(part);
    parts.push(part);
    return part;
  };
  if (isCup(item)) {
    // A thin, unglazed clay cup, thrown to be used once.
    add(new THREE.LatheGeometry([
      new THREE.Vector2(0, 0), new THREE.Vector2(0.024, 0), new THREE.Vector2(0.03, 0.03),
      new THREE.Vector2(0.036, 0.074), new THREE.Vector2(0.033, 0.078), new THREE.Vector2(0.03, 0.07),
      new THREE.Vector2(0.021, 0.009), new THREE.Vector2(0, 0.009),
    ], 14), '#a4532f', 0.96);
    const tea = new THREE.CircleGeometry(0.03, 14);
    tea.rotateX(-Math.PI / 2);
    const fill = add(tea, item === 'masala' ? '#8a5530' : '#bd8756', 0.3);
    fill.position.y = 0.066;
    return { group, fill, parts };
  }
  const food = new THREE.Group();
  food.position.y = 0.03;
  group.add(food);
  if (item === 'samosa') add(new THREE.ConeGeometry(0.047, 0.078, 3), '#c8873a', 0.78, food).rotation.y = 0.4;
  else if (item === 'jalebi') {
    add(new THREE.TorusGeometry(0.034, 0.009, 6, 18), '#ec8a1c', 0.28, food);
    add(new THREE.TorusGeometry(0.017, 0.008, 6, 12), '#f09a2a', 0.28, food);
  } else if (item === 'kachori') add(new THREE.SphereGeometry(1, 12, 8), '#b8742c', 0.72, food).scale.set(0.046, 0.024, 0.046);
  else add(new THREE.CylinderGeometry(0.032, 0.032, 0.008, 16), '#d8ab60', 0.8, food).rotation.x = Math.PI / 2;
  return { group, fill: food, parts };
}

/** Drains a cup or shrinks a snack; `consumed` runs from 0 (untouched) to 1 (gone). */
export function showConsumed(item: HeldItem, fill: THREE.Object3D, consumed: number): void {
  const amount = THREE.MathUtils.clamp(consumed, 0, 1);
  if (isCup(item)) {
    fill.position.y = THREE.MathUtils.lerp(0.066, 0.013, amount);
    fill.visible = amount < 0.98;
  } else {
    fill.scale.setScalar(1 - 0.72 * amount);
    fill.visible = amount < 0.97;
  }
}

const surf: PoseKey = { armX: [-0.35, -0.2], armZ: outward(0.72), forearm: both(-0.35), lean: 0.14, headX: -0.05, drop: 0.08 };
const cast = { ...surf, lean: 0.1, headX: -0.2 };

// Pairs are [left, right]; the right hand holds food and cups. NaN leaves that side as it was, swinging with the walk.
const POSES: Record<TravelerPose, PoseKey> = {
  crouch: { armX: both(0.75), armZ: outward(0.12), forearm: both(-0.25), legX: both(-1.05), legZ: outward(0.06), knee: both(1.75), lean: 0.55, headX: -0.4, drop: 0.29 },
  streamline: { armX: both(-3.05), armZ: outward(0.07), forearm: both(-0.02), legX: both(0.06), legZ: outward(0), knee: both(0.04), lean: 0, headX: 0.25 },
  pencil: { armX: both(-2.75), armZ: outward(0.42), forearm: both(-0.2), legX: [-0.05, 0.08], legZ: outward(0.03), knee: [0.2, 0.08], lean: -0.05, headX: -0.1 },
  reach: { armX: both(-2.55), armZ: outward(0.28), forearm: both(-0.45), legX: both(-0.2), legZ: outward(0.05), knee: both(0.35), lean: 0.1, headX: -0.35 },
  haul: { armX: both(-0.9), armZ: outward(0.35), forearm: both(-1.9), legX: [-0.3, 0.1], legZ: outward(0.05), knee: [0.9, 0.3], lean: 0.45, headX: -0.2 },
  kneeUp: { armX: both(-0.2), armZ: outward(0.25), forearm: both(-0.35), legX: [-1.9, -0.2], legZ: outward(0.08), knee: [2.1, 0.5], lean: 0.7, headX: -0.3 },
  stirrup: { armX: both(-1.75), armZ: outward(0.1), forearm: both(-0.7), legX: [-1.35, 0], legZ: [-0.25, 0.02], knee: [1.55, 0.05], lean: 0.12, headX: -0.25 },
  spring: { armX: both(-1.1), armZ: outward(0.12), forearm: both(-1.1), legX: [-0.35, 0.15], legZ: [-0.15, 0.1], knee: [0.35, 0.1], lean: 0.4, headX: -0.15 },
  swingOver: { armX: both(-1.25), armZ: outward(0.15), forearm: both(-0.8), legX: [-0.4, 0.25], legZ: [-0.2, 1.25], knee: [0.5, 0.25], lean: 0.62, headX: -0.35 },
  stepOver: { armX: both(-1.3), armZ: outward(0.12), forearm: both(-0.8), legX: [-0.3, -0.9], legZ: [-0.1, 0.9], knee: [0.25, 1.1], lean: 0.35, headX: -0.2 },
  hold: { armX: [-0.05, -0.6], armY: [0, -0.35], armZ: [-0.09, 0.06], forearm: [-0.2, -1.25], headX: 0.12 },
  sip: { armX: [-0.05, -1.3], armY: [0, -0.75], armZ: [-0.09, 0], forearm: [-0.2, -2.2], headX: -0.28 },
  bite: { armX: [-0.05, -1.2], armY: [0, -0.7], armZ: [-0.09, 0], forearm: [-0.2, -2.15], headX: 0.1, lean: 0.06 },
  toss: { armX: [-0.05, -0.85], armY: [0, 0], armZ: [-0.09, 0.2], forearm: [-0.2, -0.1], lean: 0.12, headX: 0.2 },
  // Leaning over a counter at waist height to take a cup or a plate; the hand lands where stallMath's STALL_REACH says.
  offer: { armX: [-0.05, -1.05], armY: [0, -0.12], armZ: [-0.09, 0.1], forearm: [-0.2, -0.42], lean: 0.22, headX: 0.3 },
  // A bottle raised in front of the face to be admired; the other arm carries on with the walk.
  bottle: { armX: [NaN, -1.3], armY: [NaN, -0.5], armZ: [NaN, 0.05], forearm: [NaN, -1.55], headX: 0.06 },
  stow: { armX: [-0.32, -3.18], armZ: [-0.22, 0.21], forearm: [-0.54, -1.49], lean: 0.12, headX: -0.23, drop: 0.025 },
  // An overarm throw: drawn up and back over the shoulder, then whipped through with a step onto the front foot.
  windup: { armX: [-0.45, -3.55], armZ: [-0.18, 0.28], forearm: [-0.35, -1.65], legX: [-0.32, 0.22], knee: [0.22, 0.12], lean: -0.12, headX: -0.18 },
  throw: { armX: [0.25, -1.05], armZ: [-0.12, 0.08], forearm: [-0.25, -0.12], legX: [-0.48, 0.36], knee: [0.38, 0.18], lean: 0.3, headX: 0.12 },
  // Hand over hand up a rope ladder, each hand and the opposite foot moving together.
  ropeA: { armX: [-2.75, -1.55], armZ: outward(0.12), forearm: [-0.45, -1.25], legX: [-1.05, -0.18], legZ: outward(0.1), knee: [1.55, 0.35], lean: 0.12, headX: -0.4 },
  ropeB: { armX: [-1.55, -2.75], armZ: outward(0.12), forearm: [-1.25, -0.45], legX: [-0.18, -1.05], legZ: outward(0.1), knee: [0.35, 1.55], lean: 0.12, headX: -0.4 },
  // Both hands on the wheel's rim at ten and two.
  helm: { armX: both(-1.42), armY: both(0), armZ: outward(0.42), forearm: both(-0.38), legX: [-0.14, 0.1], legZ: outward(0.07), knee: both(0.12), lean: 0.06, headX: 0.02 },
  lookUp: { headX: -0.55, lean: -0.08 },
  // Arms out like a tightrope walker's, eyes on the branch underfoot.
  balance: { armX: both(-0.2), armZ: outward(1.3), forearm: both(-0.12), lean: 0.1, headX: 0.32 },
  // A swallow dive: arms spread like wings, body arched, chin up.
  swan: { armX: both(-1.25), armZ: outward(1.45), forearm: both(-0.05), legX: both(0.14), legZ: outward(0.02), knee: both(0.08), lean: -0.18, headX: -0.4 },
  // The lamp held before the chest in the right hand while the left palm rubs across it.
  rubA: { armX: [-0.62, -0.66], armY: [0.3, -0.4], armZ: [0.05, 0.06], forearm: [-1.3, -1.3], lean: 0.08, headX: 0.38 },
  rubB: { armX: [-0.82, -0.66], armY: [0.55, -0.4], armZ: [0.12, 0.06], forearm: [-1.02, -1.3], lean: 0.08, headX: 0.38 },
  // The lamp carried before the chest in the right hand, as for rubbing; the left arm swings with the walk.
  carry: { armX: [NaN, -0.66], armY: [NaN, -0.4], armZ: [NaN, 0.06], forearm: [NaN, -1.3], headX: 0.04 },
  surf,
  castLeft: { ...cast, armX: [-1.84, -0.1], armZ: [-0.52, 0.99], forearm: [-0.13, -0.42] },
  castRight: { ...cast, armX: [-0.1, -1.84], armZ: [-0.99, 0.52], forearm: [-0.42, -0.13] },
  darshan: { armX: both(-0.728), armY: outward(-0.765), armZ: outward(-0.287), forearm: both(-1.731), lean: 0.085, headX: 0.27 },
  // Crumpled onto the knees after a bad fall.
  slump: { armX: both(-0.25), armZ: outward(0.3), forearm: both(-0.35), legX: both(-1.25), legZ: outward(0.1), knee: both(2.25), lean: 0.85, headX: 0.55, drop: 0.46 },
  // Clinging to a trunk like a langur: hands wide and high on the bark, knees splayed, soles tucked up under the hips.
  monkeyTuck: { armX: both(-2.55), armZ: outward(0.18), forearm: both(-0.55), legX: both(-1.5), legZ: outward(0.7), knee: both(1.35), lean: 0.2, headX: -0.5 },
  // Stretched up the bark off a push of the legs, the left hand reaching highest for the next hold.
  monkeyReach: { armX: [-2.75, -2.6], armZ: [-0.22, 0.42], forearm: [-0.12, -0.55], legX: [-0.95, -0.7], legZ: outward(0.45), knee: [0.75, 0.5], lean: 0.16, headX: -0.62 },
  // Pulled up to a rim: elbows bent to the chest, knees still splayed and the soles walking up the bark below.
  monkeyPull: { armX: both(-0.9), armZ: outward(0.35), forearm: both(-1.9), legX: both(-1.45), legZ: outward(0.5), knee: both(1.35), lean: 0.35, headX: -0.25 },
  // Pressed up over the rim on straight arms, the chest over the hands and the legs trailing down the bark.
  monkeyPress: { armX: both(-0.85), armZ: outward(0.25), forearm: both(-0.1), legX: [-0.7, -0.35], legZ: outward(0.15), knee: [1.0, 0.7], lean: 0.75, headX: -0.15 },
  // A langur's squat on the fork: heels down, knees wide, hands resting on the knees.
  monkeySquat: { armX: both(-0.62), armZ: outward(0.16), forearm: both(-0.45), legX: both(-1.55), legZ: outward(0.5), knee: both(2.35), lean: 0.55, headX: 0.1, drop: 0.49 },
  // Still squatting, pointing out over the Ganga.
  lookout: { armX: [-0.62, -1.42], armY: [0, -0.12], armZ: [-0.16, 0.1], forearm: [-0.45, -0.1], legX: both(-1.55), legZ: outward(0.5), knee: both(2.35), lean: 0.3, headX: -0.12, drop: 0.49 },
};

const TORSO_PROFILE = [
  [0.14, -0.035], [0.149, -0.006], [0.153, 0.015], [0.148, 0.071], [0.152, 0.085],
  [0.145, 0.102], [0.138, 0.15], [0.142, 0.18], [0.14, 0.193], [0.152, 0.25],
  [0.167, 0.317], [0.176, 0.372], [0.181, 0.406], [0.176, 0.426], [0.153, 0.452],
  [0.105, 0.482], [0.084, 0.492], [0.062, 0.50],
].map(([r, y]) => new THREE.Vector2(r, y));
/** The torso's radius at height `y`, to set buttons and jewellery on its surface. */
function torsoRadius(y: number): number {
  for (let i = 1; i < TORSO_PROFILE.length; i++) {
    const a = TORSO_PROFILE[i - 1];
    const b = TORSO_PROFILE[i];
    if (y <= b.y) return a.x + (b.x - a.x) * THREE.MathUtils.clamp((y - a.y) / (b.y - a.y), 0, 1);
  }
  return TORSO_PROFILE[TORSO_PROFILE.length - 1].x;
}

/** An outfit's own layer on each bone; an outfit is swapped by showing one set of layers and hiding the others. */
interface OutfitParts {
  torso: THREE.Group;
  head: THREE.Group;
  face: THREE.Group;
  pack: THREE.Group;
  skirt: THREE.Group;
  arms: THREE.Group[];
  forearms: THREE.Group[];
  hands: THREE.Group[];
  legs: THREE.Group[];
  knees: THREE.Group[];
  shoes: THREE.Group[];
}
type Place = (parent: THREE.Object3D, material: THREE.Material, x: number, y: number, z: number, sx: number, sy?: number, sz?: number) => THREE.Mesh;
interface Tailor {
  parts: OutfitParts;
  wind: HairWind;
  mat(color: string, roughness?: number): THREE.MeshStandardMaterial;
  mesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, sx?: number, sy?: number, sz?: number): THREE.Mesh;
  ball: Place;
  capsule(parent: THREE.Object3D, material: THREE.Material, radius: number, length: number, x: number, y: number, z: number): THREE.Mesh;
  box(parent: THREE.Object3D, material: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number): THREE.Mesh;
  ring(parent: THREE.Object3D, material: THREE.Material, top: number, bottom: number, height: number, y: number, depth?: number): THREE.Mesh;
}
interface Dress {
  name: string;
  skin: THREE.MeshStandardMaterial;
  /** Soaked first, wading. */
  legCloth: THREE.MeshStandardMaterial[];
  /** Soaked when swimming. */
  bodyCloth: THREE.MeshStandardMaterial[];
  /** Woven fabric that takes the linen weave. */
  fabric: THREE.MeshStandardMaterial[];
  /** How far the pack swings back when sitting: a scabbard does, a backpack stays put. */
  packSwing: number;
}
interface Outfit extends Dress {
  layers: THREE.Group[];
  face: THREE.Group;
  pack: THREE.Group;
  materials: THREE.MeshStandardMaterial[];
}

// Fill out the crease between the two pads on each curled finger, without
// extending the tips used for the bow, steering wheel and joined palms.
function handJoints(hands: THREE.Group[], skin: THREE.Material, mesh: Tailor['mesh']) {
  const joint = new THREE.LatheGeometry([[0.0074, -0.5], [0.0083, -0.26], [0.0087, -0.17],
    [0.0082, -0.08], [0.0089, 0.16], [0.0094, 0.5]].map(([r, y]) => new THREE.Vector2(r, y)), 10);
  hands.forEach((hand, i) => {
    const side = i ? 1 : -1;
    for (let n = 0; n < 4; n++) {
      const length = 0.024 - Math.abs(n - 2) * 0.003, span = 0.004 + 0.98 * length;
      const bridge = mesh(hand, joint, skin, -side * 0.012, -0.057 - 1.03 * length, (n - 1.5) * 0.016 + 0.006,
        1, Math.hypot(span, 0.014), 0.9);
      bridge.rotation.z = -side * Math.atan2(0.014, span);
    }
  });
}

// The lever runs along local Z. The four fingers fold under its leather grip
// together, opposed by the thumb, without changing the solved palm centre.
function leverHand(skin: THREE.Material, geometries: Set<THREE.BufferGeometry>) {
  const palm = new THREE.Group(), fingers = new THREE.Group();
  palm.position.copy(RIDER_PALM);
  fingers.position.set(0.012, 0.032, 0);
  palm.add(fingers);
  const pad = new THREE.SphereGeometry(1, 18, 12);
  function flesh(parent: THREE.Group, x: number, y: number, z: number, w: number, h: number, d: number) {
    const part = new THREE.Mesh(pad, skin);
    part.position.set(x, y, z);
    part.scale.set(w, h, d);
    parent.add(part);
    return part;
  }
  flesh(palm, -0.012, 0.031, 0.002, 0.036, 0.019, 0.046).rotation.z = 0.32;
  flesh(palm, -0.032, 0.004, -0.017, 0.021, 0.038, 0.036).rotation.x = 0.45;
  flesh(palm, -0.035, 0.003, 0.026, 0.014, 0.021, 0.035).rotation.x = 0.62;
  flesh(palm, -0.023, -0.021, 0.046, 0.012, 0.023, 0.012).rotation.z = 0.76;
  for (let i = 0; i < 4; i++) {
    const z = (i - 1.5) * 0.019;
    const knuckle = new THREE.CatmullRomCurve3([[0, 0.006], [0.014, -0.005], [0.023, -0.026],
      [0.019, -0.048], [i === 0 ? 0.011 : 0, -0.062]].map(([x, y]) => new THREE.Vector3(x, y, z)));
    const curl = new THREE.TubeGeometry(knuckle, 12, 0.0102, 10);
    fingers.add(new THREE.Mesh(curl, skin));
    const tip = knuckle.getPoint(1);
    flesh(fingers, tip.x, tip.y, z, 0.011, 0.01, 0.01);
    flesh(fingers, 0, 0.006, z, 0.014, 0.011, 0.011);
  }
  const sources = fingers.children.map(item => (item as THREE.Mesh).geometry);
  mergeRigidMeshes(palm, geometries);
  new Set(sources).forEach(shape => shape.dispose());
  return { palm, fingers };
}

function ribbing(rows: number[][], segments: number) {
  const cloth = clothPanel(rows.map(([r, y]) => new THREE.Vector2(r, y)), segments, -Math.PI);
  const p = cloth.attributes.position;
  const yarn = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
  for (let i = 0; i < p.count; i++) {
    const rib = Math.floor(i / rows.length) % 2 ? 1 : -1;
    const shade = rows[i % rows.length][2] * (1 + 0.12 * rib);
    p.setX(i, p.getX(i) * (1 + 0.005 * rib));
    p.setZ(i, p.getZ(i) * (1 + 0.005 * rib));
    yarn.setXYZ(i, shade, shade, shade);
  }
  cloth.setAttribute('color', yarn);
  cloth.computeVertexNormals();
  return cloth;
}

function streetLayers({ parts: p, mesh, box, ball }: Tailor, leather: THREE.MeshStandardMaterial,
  fleece: THREE.Material, knit: THREE.MeshStandardMaterial, brass: THREE.MeshStandardMaterial, label: THREE.Material) {
  const cord = (material: THREE.Material, radius: number, points: THREE.Vector3[]) =>
    mesh(p.torso, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 3, radius, 6), material, 0, 0, 0);
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  leather.side = THREE.DoubleSide;
  brass.metalness = 0.48;
  knit.vertexColors = true;

  // Cut the open jacket around the hoodie, flaring the leather at the hem and turning out the lapels.
  const rows = [
    [0.191, -0.084, 0.51], [0.198, -0.078, 0.51], [0.197, -0.063, 0.5], [0.193, -0.057, 0.5],
    [0.195, -0.014, 0.46], [0.174, 0.066, 0.44], [0.178, 0.084, 0.43], [0.17, 0.104, 0.42],
    [0.169, 0.18, 0.39], [0.172, 0.21, 0.39], [0.184, 0.29, 0.4], [0.193, 0.341, 0.46],
    [0.196, 0.35, 0.47], [0.193, 0.358, 0.48], [0.196, 0.405, 0.54], [0.187, 0.434, 0.57],
    [0.162, 0.459, 0.56], [0.11, 0.488, 0.45], [0.076, 0.495, 0.32],
  ];
  const coat = clothPanel(rows.map(([r, y]) => new THREE.Vector2(r, y)), 56);
  const pos = coat.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const [r, y, opening] = rows[i % rows.length];
    const u = Math.floor(i / rows.length) / 56;
    const a = opening + u * (2 * Math.PI - 2 * opening);
    const fold = 0.003 * Math.sin(a * 13 + y * 9) + 0.002 * Math.sin(26 * a - y * 5);
    const lapel = Math.max(0, 1 - Math.abs(y - 0.4) / 0.105) * Math.max(0, 1 - Math.min(u, 1 - u) * 18);
    pos.setXYZ(i, (r + fold) * Math.sin(a), y + 0.005 * Math.cos(5 * a + 14 * y),
      (r + fold) * 0.8 * Math.cos(a) + 0.024 * lapel);
  }
  coat.computeVertexNormals();
  mesh(p.torso, coat, leather, 0, 0, 0);
  const edge = (column: number, row: number) => new THREE.Vector3().fromBufferAttribute(pos, column * rows.length + row);
  for (const side of [-1, 1]) {
    const zip = rows.slice(0, 13).map((_, i) => edge(side > 0 ? 0 : 56, i));
    cord(leather, 0.006, zip);
    cord(brass, 0.0017, zip.map(point => point.clone().add(v(-side * 0.004, 0, 0.004))));
    cord(leather, 0.007, [v(0.124 * side, 0.054, 0.103), v(0.136 * side, 0.114, 0.087), v(0.147 * side, 0.17, 0.072)]);
  }
  ball(p.torso, brass, -0.11, 0.412, 0.145, 0.005, 0.005, 0.003);
  cord(leather, 0.003, rows.slice(0, 13).map((_, i) => edge(28, i)));
  box(p.torso, brass, -0.094, -0.06, 0.14, 0.009, 0.026, 0.005).rotation.z = 0.16;
  mesh(p.torso, ribbing([[0.142, -0.041, 0.68], [0.151, -0.038, 0.94], [0.158, 0.002, 1.1],
    [0.152, 0.008, 0.71]], 64), knit, 0, 0, 0, 1, 1, 0.74);

  // The hood falls between the shoulder blades, while its front edge stays below the chin.
  const hood = clothPanel([[0.068, 0.461], [0.111, 0.441], [0.14, 0.453], [0.152, 0.47],
    [0.156, 0.497], [0.149, 0.511], [0.142, 0.508], [0.14, 0.52], [0.126, 0.538], [0.111, 0.543],
    [0.104, 0.532], [0.094, 0.525], [0.068, 0.48]].map(([r, y]) => new THREE.Vector2(r, y)), 48, -Math.PI);
  const folds = hood.attributes.position;
  for (let i = 0; i < folds.count; i++) {
    const x = folds.getX(i), y = folds.getY(i), z = folds.getZ(i);
    const back = Math.max(0, -z / Math.hypot(x, z));
    const drop = back ** 1.6 * (0.213 - (y - 0.44) * 1.74);
    const crease = 0.007 * Math.sin(82 * y - 17 * x) + 0.004 * Math.sin(62 * x + 46 * y);
    folds.setXYZ(i, x * (1 + 0.15 * back) + 0.068 * drop, y - drop * (1 + 0.76 * x) - 0.18 * z + 0.006 * Math.sin(47 * x),
      z * (0.85 + 0.57 * back) - 0.04 * back * (1 - back) + crease * back);
  }
  hood.computeVertexNormals();
  mesh(p.torso, hood, fleece, 0, 0, 0);
  mesh(p.torso, ribbing([[0.087, 0.447, 0.6], [0.129, 0.468, 1], [0.135, 0.491, 1.1],
    [0.117, 0.498, 0.76], [0.12, 0.511, 1], [0.108, 0.522, 1.15], [0.063, 0.529, 0.84]], 80),
  knit, 0, 0, 0.026, 1.16, 1, 0.98).rotation.z = 0.07;
  const scarf = new THREE.PlaneGeometry(1, 1, 14, 20);
  const { position, uv } = scarf.attributes;
  const drape = (u: number, t: number) => v(0.116 + 0.043 * u - 0.055 * t ** 8 + 0.007 * Math.sin(7 * t),
    0.051 + 0.446 * t + 0.007 * u, 0.125 + 0.039 * Math.exp(-(((t - 0.81) / 0.24) ** 2))
      - 0.055 * t ** 18 - 0.024 * u + 0.003 * Math.sin(u * 9 + t * 3));
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i), t = uv.getY(i);
    const at = drape(2 * u - 1, t);
    position.setXYZ(i, at.x, at.y, at.z);
    uv.setXY(i, 0.42 * u, 2 * t);
  }
  scarf.computeVertexNormals();
  knit.side = THREE.DoubleSide;
  mesh(p.torso, scarf, knit, 0, 0, 0);
  for (let i = 0; i < 11; i++) {
    const a = drape(i / 5 - 1, 0);
    cord(knit, 0.0034, [a, v(a.x + 0.002, a.y - 0.025, a.z), v(a.x - 0.005, 0.005 * Math.sin(i * 7), a.z - 0.004)]);
  }
  const tag = drape(0, 0.33);
  box(p.torso, label, tag.x, tag.y, tag.z + 0.004, 0.039, 0.011, 0.003).rotation.set(0, 0.51, 0.1);
  cord(brass, 0.0022, [v(-0.072, 0.473, 0.127), v(-0.045, 0.41, 0.136), v(0, 0.343, 0.134),
    v(0.045, 0.41, 0.136), v(0.072, 0.473, 0.127)]);
  ball(p.torso, brass, 0, 0.342, 0.135, 0.005);
  box(p.torso, brass, 0, 0.325, 0.134, 0.023, 0.029, 0.006).rotation.x = 0.1;
  box(p.torso, knit, 0, 0.325, 0.138, 0.009, 0.009, 0.002).rotation.z = Math.PI / 4;
}

function streetDenim({ parts: p, mesh, ball }: Tailor, denim: THREE.MeshStandardMaterial, i: number, side: number) {
  denim.vertexColors = true;
  const leg = (bone: THREE.Group, rows: number[][]) => {
    const shape = clothPanel(rows.map(([r, y]) => new THREE.Vector2(r, y)), 32, -Math.PI);
    const pos = shape.attributes.position;
    const color = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
    for (let j = 0; j < pos.count; j++) {
      const x = pos.getX(j), y = pos.getY(j), z = pos.getZ(j);
      const crease = Math.sin(113 * x + 6 * y + side) * Math.cos(71 * z - 3 * y);
      const fold = Math.sin(95 * y + 23 * x * side + 17 * z);
      const seam = Math.abs(z) < 0.008 && side * x > 0;
      const wear = (seam ? 0.56 : 1) + 0.24 * crease + 0.09 * fold + 0.25 * Math.max(0, z / 0.09);
      color.setXYZ(j, wear, wear, wear);
      pos.setXYZ(j, x * ((seam ? 1.04 : 1 + 0.038 * crease) + 0.03 * fold), y + 0.009 * Math.sin(29 * x + 16 * z + 26 * y),
        z * (1.1 + 0.058 * crease + 0.05 * fold));
    }
    shape.setAttribute('color', color);
    shape.computeVertexNormals();
    mesh(bone, shape, denim, 0, 0, 0);
  };
  leg(p.legs[i], [[0.054, -0.423], [0.075, -0.408], [0.081, -0.397], [0.079, -0.379],
    [0.082, -0.362], [0.076, -0.347], [0.081, -0.336], [0.078, -0.314], [0.086, -0.196],
    [0.09, -0.115], [0.088, -0.048], [0.084, 0.004], [0.05, 0.042]]);
  ball(p.knees[i], denim, 0, 0, 0.003, 0.079, 0.091, 0.086);
  leg(p.knees[i], [[0.054, -0.334], [0.086, -0.336], [0.087, -0.325], [0.081, -0.319],
    [0.084, -0.305], [0.089, -0.298], [0.078, -0.282], [0.081, -0.265], [0.079, -0.24],
    [0.077, -0.124], [0.079, -0.085], [0.075, -0.067], [0.081, -0.052], [0.074, -0.033], [0.069, 0.006]]);
}

function dressTraveler(tailor: Tailor, style: 'traveler' | 'street' | 'weaver' | 'racer' = 'traveler'): Dress {
  const { parts: p, mat, mesh, ball, capsule, box, ring, wind } = tailor;
  const racing = style === 'racer';
  const silk = style === 'weaver';
  const street = style === 'street';
  const pullover = style === 'traveler' || street;
  const skin = mat('#b16c49');
  handJoints(p.hands, skin, mesh);
  const hair = mat('#1c181a', 0.73);
  const hairLight = mat('#3d2c27', 0.67);
  const shirt = mat(street ? '#491929' : pullover ? '#301c26' : silk ? '#11b0a6' : '#eee0c2');
  const vest = mat(street ? '#742138' : racing ? '#b1242b' : silk ? '#313685' : '#f02338');
  const sleeve = street ? mat('#372625', 0.49) : vest;
  const trousers = mat(street ? '#4e4d48' : racing ? '#232636' : silk ? '#f6ddb1' : '#334958');
  const boot = mat(street ? '#76443e' : '#c7bba1');
  const sole = mat(street ? '#352422' : '#7b6c58');
  const strap = mat(street ? '#92664e' : '#81472b', 0.68);
  const eyes = mat('#332923');
  const white = mat('#e9dfcb');
  const gold = mat('#c69a57', 0.4);
  const jacket = clothPanel(TORSO_PROFILE, 48, pullover ? -Math.PI : 0);
  const cloth = jacket.attributes.position;
  for (let i = 0; i < cloth.count; i++) {
    const x = cloth.getX(i), y = cloth.getY(i), z = cloth.getZ(i);
    const fold = Math.sin(36 * x + 19 * z + 17 * y) * Math.max(0, 1 - Math.abs(y - 0.14) / 0.13);
    const gather = pullover ? Math.sin(87 * x + 21 * y + 8 * z) * Math.max(0, 1 - Math.abs(y - 0.08) / 0.19) : 0;
    cloth.setXYZ(i, x, y + 0.013 * fold, z * (1 + 0.02 * fold + 0.034 * gather));
  }
  jacket.computeVertexNormals();
  mesh(p.torso, jacket, vest, 0, 0, 0, 1, 1, 0.72);
  if (street) {
    mesh(p.torso, ribbing([[0.056, -0.095, 0.86], [0.129, -0.079, 1.24], [0.149, -0.068, 1.28],
      [0.153, -0.016, 1.18], [0.139, 0.02, 1]], 48), trousers, 0, 0, 0, 1, 1, 0.7);
  } else ball(p.torso, trousers, 0, -0.012, 0, 0.144, 0.078, 0.096);
  if (!pullover) {
    mesh(p.torso, clothPanel(TORSO_PROFILE, 16, -0.32, 0.64), shirt, 0, 0, 0, 1.02, 1, 0.75);
    for (const y of [0.147, 0.245, 0.343, 0.441])
      ball(p.torso, gold, 0, y, torsoRadius(y) * 0.75 + 0.005, 0.0064, 0.0064, 0.0024);
    ring(p.torso, strap, 0.153, 0.156, 0.032, 0.05);
    box(p.torso, gold, 0, 0.05, 0.119, 0.036, 0.03, 0.01);
  }
  if (street) {
    streetLayers(tailor, sleeve, vest, shirt, gold, white);
  } else if (racing) {
    const collar = clothPanel([[0.159, 0.443], [0.164, 0.446], [0.158, 0.453], [0.11, 0.484],
      [0.086, 0.5], [0.077, 0.508], [0.058, 0.51], [0.047, 0.501]]
      .map(([r, y]) => new THREE.Vector2(r, y)), 36, -Math.PI);
    mesh(p.torso, collar, trousers, 0, 0, 0, 1, 1, 0.8);
    for (const y of [0.12, 0.37]) {
      const stripe = clothPanel([[-0.013, -0.003], [-0.012, 0.004], [-0.009, 0.006],
        [0.009, 0.006], [0.012, 0.004], [0.013, -0.003]]
        .map(([dy, offset]) => new THREE.Vector2(torsoRadius(y + dy) + offset, y + dy)), 36, -Math.PI);
      mesh(p.torso, stripe, shirt, 0, 0, 0, 1, 1, 0.735);
    }
    box(p.torso, white, 0, 0.245, -0.116, 0.13, 0.13, 0.014).rotation.z = Math.PI / 4;
    box(p.torso, trousers, 0, 0.245, -0.126, 0.077, 0.077, 0.01).rotation.z = Math.PI / 4;
    box(p.torso, gold, 0, 0.245, -0.134, 0.046, 0.046, 0.01).rotation.z = Math.PI / 4;
  } else if (silk) {
    ring(p.skirt, vest, 0.163, 0.20, 0.205, -0.075);
    ring(p.skirt, gold, 0.20, 0.203, 0.018, -0.166);
    ring(p.torso, shirt, 0.118, 0.176, 0.086, 0.464, 0.97);
    for (const side of [-1, 1]) {
      const tail = box(p.torso, shirt, 0.085 * side, 0.191, 0.149 * side, 0.084, 0.52, 0.016);
      tail.rotation.z = -side * 0.12;
      for (let n = 0; n < 4; n++) {
        box(p.torso, gold, side * (0.06 + n * 0.015), n * 0.12, side * 0.161, 0.035, 0.035, 0.008).rotation.z = Math.PI / 4;
      }
    }
  } else {
    const bag = mat('#a0562f');
    shirt.vertexColors = strap.vertexColors = true;
    const cord = (color: THREE.Material, r: number, ...path: number[][]) =>
      mesh(p.torso, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path.map(v => new THREE.Vector3().fromArray(v))),
        28, r, 8), color, 0, 0, 0);
    // The crew neck sits lower in front, rolling inwards to meet the throat.
    const crew = ribbing([[0.112, 0.476, 0.62], [0.115, 0.479, 0.84], [0.113, 0.481, 1.3],
      [0.11, 0.482, 0.82], [0.102, 0.488, 1], [0.078, 0.501, 1], [0.068, 0.506, 1.1],
      [0.065, 0.508, 0.8], [0.062, 0.51, 1.22], [0.055, 0.51, 1], [0.05, 0.507, 0.85],
      [0.047, 0.498, 0.58]], 96);
    const rim = crew.attributes.position;
    for (let i = 0; i < rim.count; i++) {
      const x = rim.getX(i), y = rim.getY(i), z = rim.getZ(i);
      const roll = THREE.MathUtils.smoothstep(y, 0.48, 0.509);
      rim.setXYZ(i, x, y - 0.086 * z * roll, z * (0.75 + 0.3 * roll) - 0.004 * roll);
    }
    crew.computeVertexNormals();
    mesh(p.torso, crew, shirt, 0, 0, 0);
    mesh(p.torso, ribbing([[0.141, -0.036, 0.88], [0.145, -0.033, 1.14], [0.154, -0.001, 1],
      [0.155, 0.002, 1.18], [0.153, 0.005, 0.78]], 48), shirt, 0, 0, 0, 1, 1, 0.725);
    const stitch = (x: number, y: number) => [x, y, 0.72 * Math.sqrt(torsoRadius(y) ** 2 - x * x) + 0.002];
    for (const side of [-1, 1]) {
      // A small embroidered version of the kite on the car's bonnet.
      const kite = new THREE.PlaneGeometry(1, 1, 3, 6);
      const { position, uv } = kite.attributes;
      for (let i = 0; i < position.count; i++) {
        const u = side > 0 ? uv.getX(i) : 1 - uv.getX(i), v = uv.getY(i);
        const wing = 1 - Math.abs(v * 2 - 1);
        const [x, y, z] = stitch(0.057 + side * 0.017 * u * wing + 0.007 * (v - 0.5), 0.33 + v * 0.042);
        position.setXYZ(i, x, y, z);
      }
      kite.computeVertexNormals();
      mesh(p.torso, kite, side < 0 ? shirt : gold, 0, 0, 0);
      const loop = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.104, 0.35, -0.134), new THREE.Vector3(side * 0.126, 0.475, -0.016),
        new THREE.Vector3(side * 0.131, 0.434, 0.086), new THREE.Vector3(side * 0.128, 0.28, 0.078),
        new THREE.Vector3(side * 0.141, 0.18, 0.028), new THREE.Vector3(side * 0.116, 0.156, -0.1),
      ]);
      const webbing = new THREE.TubeGeometry(loop, 28, 0.022, 16);
      const vertices = webbing.attributes.position;
      const leather = new THREE.BufferAttribute(new Float32Array(vertices.count * 3), 3);
      const center = new THREE.Vector3();
      for (let i = 0; i < vertices.count; i++) {
        if (i % 17 === 0) loop.getPointAt(i / 17 / 28, center);
        const x = vertices.getX(i) - center.x, y = vertices.getY(i) - center.y, z = vertices.getZ(i) - center.z;
        // A flat leather strap with a bevel and burnished edge, not a round rope.
        const profile = 0.022 / (x ** 4 + (y * y + z * z) ** 2) ** 0.25;
        const edge = Math.abs(x) * profile / 0.022;
        const tone = 1 - 0.45 * THREE.MathUtils.smoothstep(edge, 0.86, 1)
          + 0.26 * Math.exp(-(((edge - 0.8) / 0.08) ** 2));
        vertices.setXYZ(i, center.x + x * profile, center.y + y * profile * 0.28, center.z + z * profile * 0.28);
        leather.setXYZ(i, tone, tone, tone);
      }
      webbing.setAttribute('color', leather);
      webbing.computeVertexNormals();
      mesh(p.pack, webbing, strap, 0, 0, 0);
      box(p.pack, gold, side * 0.13, 0.349, 0.094, 0.047, 0.034, 0.008);
      box(p.pack, strap, side * 0.13, 0.349, 0.099, 0.037, 0.026, 0.006);
      box(p.pack, gold, side * 0.13, 0.349, 0.103, 0.044, 0.005, 0.004);
    }
    cord(shirt, 0.001, stitch(0.054, 0.33), stitch(0.05, 0.322), stitch(0.057, 0.311), stitch(0.052, 0.303));
    ball(p.pack, bag, 0, 0.27, -0.18, 0.17, 0.21, 0.10);
    box(p.pack, bag, 0, 0.23, -0.224, 0.28, 0.25, 0.07);
    ball(p.pack, bag, 0, 0.40, -0.20, 0.17, 0.08, 0.09);
    box(p.pack, strap, 0, 0.33, -0.293, 0.025, 0.11, 0.012);
    box(p.pack, gold, 0, 0.31, -0.304, 0.038, 0.04, 0.012);
    box(p.pack, bag, 0, 0.202, -0.271, 0.224, 0.14, 0.046);
    box(p.pack, gold, 0, 0.263, -0.297, 0.21, 0.009, 0.008);
    box(p.pack, gold, 0, 0.194, -0.297, 0.073, 0.073, 0.01).rotation.z = Math.PI / 4;
    box(p.pack, bag, 0, 0.194, -0.305, 0.038, 0.038, 0.01).rotation.z = Math.PI / 4;
    capsule(p.pack, mat('#94a7a0', 0.4), 0.04, 0.13, 0.19, 0.2, -0.15).rotation.z = -0.15;
  }
  const throat = mat('#b06a49');
  throat.vertexColors = true;
  mesh(p.torso, neckProfile(), throat, 0, 0, -0.004);
  for (const side of [-1, 1]) {
    mesh(p.head, StoryFace.ear(side), throat, side * 0.117, -0.018, 0.0005, 0.0206, 0.038, 0.0224);
  }
  if (!racing) {
    combHair(hair, wind);
    combHair(hairLight, wind);
    mesh(p.head, hairCap(true), hair, 0, -0.004, -0.005, 0.89, 0.86, 0.89);
    const { sin, cos } = Math;
    // Sweep across the forehead from a high part. The ends follow the
    // brow's arc rather than hanging in a flat row in front of the eyes.
    const fringe = (x: number) => 0.128 * Math.sqrt(Math.max(0.13, 1 - (x / 0.128) ** 2));
    for (let i = 0; i < 24; i++) {
      const u = 2 * i / 23 - 1;
      const x = 0.107 * u, clump = sin(10.7 * u + 0.6);
      const lift = 0.005 + 0.007 * clump + 0.003 * sin(i * 1.6);
      const sweep = 1 - u * u;
      const fall = 0.061 + 0.009 * u + 0.009 * cos(9 * u) + 0.004 * sin(i * 1.65) - 0.016 * u ** 4;
      const end = x - 0.009 - 0.024 * sweep + 0.008 * clump;
      const z = fringe(end) + 0.002 * cos(i);
      const lock = hairLock(0.017 + 0.003 * sin(i * 1.24),
        [0.039 + x * 0.37, 0.116 - 0.024 * u * u, -0.09],
        [x * 0.65 + 0.023, 0.182 - 0.043 * u * u + lift, -0.037],
        [x * 0.75 + 0.019, 0.19 - 0.047 * u * u + lift, 0.027],
        [x * 0.88 + 0.027 * sweep, 0.159 - 0.045 * u * u + lift, fringe(x) - 0.041],
        [x + 0.017 * sweep, 0.121 - 0.037 * u * u + lift, fringe(x) - 0.002],
        [end + 0.021, fall + 0.023, fringe(end + 0.021) + 0.004 * clump],
        [end, fall, z + 0.003 * clump - 0.007],
        [end - 0.007, fall - 0.012, z - 0.024]);
      mesh(p.head, lock, hair, 0, 0, 0);
    }
    for (let i = 0; i < 8; i++) {
      const u = i / 7, lift = 0.007 * sin(i * 1.6), z = 0.115 - u * 0.069;
      mesh(p.head, hairLock(i % 3 === 1 ? 0.005 : 0.011,
        [0.083, 0.102, z - 0.063], [0.063, 0.16 + lift, z - 0.046],
        [0.021, 0.164 + lift, z + 0.003], [-0.035, 0.124 + 0.064 * u + lift, z + 0.024],
        [-0.092, 0.086 + 0.076 * u + lift, z], [-0.124 + 0.007 * sin(i), 0.077 + 0.053 * u, z - 0.037],
        [-0.133, 0.066 + 0.015 * cos(i), z - 0.077]), i % 3 === 1 ? hairLight : hair, 0, 0, 0);
    }
    for (const side of [-1, 1]) for (let i = 0; i < 14; i++) {
      const a = -0.57 + i * 0.16;
      const x = side * (0.134 + 0.003 * sin(i * 1.4)) * cos(a);
      const z = -0.009 - 0.141 * sin(a);
      const lift = 0.009 * cos(i * 1.52 + side);
      const nape = THREE.MathUtils.smoothstep(a, -0.06, 1.21);
      const fall = lift - 0.014 - 0.089 * nape + 0.024 * Math.exp(-((a / 0.27) ** 2));
      mesh(p.head, hairLock(0.0165 + 0.002 * cos(i),
        [x * 0.25, 0.15 + lift, z * 0.22], [x * 0.67, 0.146 + lift, z * 0.71],
        [x * 0.94, 0.095 + lift, z * 0.92], [x, 0.04 + lift, z],
        [x * 0.96, fall + 0.038, z - 0.006],
        [x * 0.85, fall, z * (1 - 0.28 * nape) - 0.007]), hair, 0, 0, 0);
    }
  } else {
    ball(p.head, hair, 0, 0.03, -0.043, 0.124, 0.139, 0.098);
    const crown = clothPanel([[0.137, 0.078], [0.141, 0.096], [0.141, 0.114], [0.135, 0.139],
      [0.122, 0.162], [0.105, 0.18], [0.078, 0.198], [0.044, 0.21], [0, 0.214]]
      .map(([r, y]) => new THREE.Vector2(r, y)), 48, -Math.PI);
    const cap = crown.attributes.position;
    for (let i = 0; i < cap.count; i++) {
      const x = cap.getX(i), z = cap.getZ(i);
      const seam = 1 - 0.018 * (0.5 + 0.5 * Math.cos(6 * Math.atan2(x, z))) ** 10;
      cap.setXYZ(i, x * seam, cap.getY(i), z * seam);
    }
    crown.computeVertexNormals();
    mesh(p.head, crown, vest, 0, 0, -0.011, 1, 1, 0.98);
    const visor = new THREE.SphereGeometry(1, 36, 10);
    const brim = visor.attributes.position;
    for (let i = 0; i < brim.count; i++) {
      const x = brim.getX(i), y = brim.getY(i), z = brim.getZ(i);
      brim.setXYZ(i, 0.131 * x, 0.009 * Math.sign(y) * Math.sqrt(Math.abs(y)) - 0.018 * x * x - 0.009 * z, 0.113 * z);
    }
    visor.computeVertexNormals();
    mesh(p.head, visor, vest, 0, 0.083, 0.123);
    box(p.head, white, 0, 0.128, 0.125, 0.044, 0.044, 0.01).rotation.set(-0.28, 0, Math.PI / 4);
    mesh(p.head, clothPanel([[0.113, 0.067], [0.141, 0.067], [0.144, 0.07],
      [0.145, 0.086], [0.142, 0.09], [0.137, 0.09]].map(([r, y]) => new THREE.Vector2(r, y)), 36),
    trousers, 0, 0, -0.011, 1, 1, 0.99);
  }
  youngFace(p.face, skin, hair, eyes, white, ball, box, mat);
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    const taper = (layer: THREE.Group, fabric: THREE.Material, rows: number[][], depth = 1) =>
      mesh(layer, clothPanel(rows.map(([y, r]) => new THREE.Vector2(r, y)), 20), fabric, 0, 0, 0, 1, 1, depth);
    const elbow = street ? [[0, -0.316], [0.035, -0.303], [0.046, -0.279], [0.053, -0.26],
      [0.047, -0.251], [0.051, -0.24], [0.046, -0.227], [0.051, -0.209]] : [];
    mesh(p.arms[i], upperSleeve(side, [...elbow, [0.045, -0.19], [0.05, -0.155], [0.051, -0.149],
      [0.054, -0.141], [0.051, -0.132], [0.053, -0.12], [0.052, -0.109], [0.054, -0.095],
      [0.056, -0.079], [0.058, -0.065], [0.06, -0.048], [0.062, -0.031], [0.063, -0.014],
      [0.06, 0.008], [0.048, 0.027], [0.025, 0.038], [0, 0.041]]), sleeve, 0, 0, 0, street ? 1.18 : 1, 1, street ? 1.24 : 1.07);
    if (!street) capsule(p.arms[i], pullover ? vest : skin, pullover ? 0.047 : 0.037, 0.074, 0, -0.232, 0);
    if (pullover) {
      mesh(p.forearms[i], clothPanel([[0.033, -0.151], [0.04, -0.147], [0.047, -0.143],
        [0.043, -0.132], [0.049, -0.124], [0.049, -0.104], [0.047, -0.096], [0.052, -0.052], [0.05, -0.02],
        [street ? 0.045 : 0.048, 0.013], [0.038, 0.039]].map(([r, y]) => new THREE.Vector2(r, y)), 24),
      sleeve, 0, 0, 0, street ? 1.17 : 1, 1, street ? 1.21 : 1.03);
      mesh(p.forearms[i], ribbing([[0.022, -0.18, 0.6], [0.031, -0.185, 1.1], [0.034, -0.182, 1.24],
        [0.034, -0.179, 0.8], [0.038, -0.152, 1], [0.04, -0.147, 1.16], [0.035, -0.144, 0.72]], 32),
      shirt, 0, 0, 0, 1, 1, 1.04);
      if (street && side === 1) {
        mesh(p.forearms[i], new THREE.TorusGeometry(0.035, 0.0028, 6, 28).rotateX(Math.PI / 2), gold, 0, -0.181, 0);
      }
    } else {
      const cuff = clothPanel([[0.036, -0.189], [0.047, -0.196], [0.052, -0.194], [0.055, -0.188],
        [0.053, -0.176], [0.056, -0.163], [0.055, -0.156], [0.05, -0.153]]
        .map(([r, y]) => new THREE.Vector2(r, y)), 28);
      mesh(p.arms[i], cuff, shirt, 0, 0, 0, 1, 1, 1.07);
      taper(p.forearms[i], racing ? vest : skin, [[-0.195, 0.023], [-0.16, 0.027], [-0.078, 0.038], [-0.041, 0.043],
        [-0.012, 0.041], [0.009, 0.039], [0.023, 0.032], [0.033, 0.018], [0.037, 0]], 1.05);
      if (racing) taper(p.forearms[i], shirt, [[-0.165, 0.026], [-0.165, 0.037], [-0.162, 0.04],
        [-0.143, 0.042], [-0.14, 0.04], [-0.139, 0.029]], 1.02);
      if (side === -1) ring(p.forearms[i], strap, 0.034, 0.032, 0.026, -0.158, 1.08);
    }
    if (street) streetDenim(tailor, trousers, i, side);
    else {
      taper(p.legs[i], trousers, [[-0.411, 0.044], [-0.367, 0.058], [-0.342, 0.055], [-0.323, 0.06],
        [-0.311, 0.056], [-0.222, 0.066], [-0.1, 0.078], [0, 0.083], [0.035, 0.045]], 1.1);
      ball(p.knees[i], trousers, 0, 0, 0.004, 0.056, 0.063, 0.06);
      taper(p.knees[i], trousers, [[-0.317, 0.044], [-0.27, 0.049], [-0.25, 0.043], [-0.228, 0.048],
        [-0.214, 0.046], [-0.128, 0.058], [-0.084, 0.061], [-0.038, 0.056], [0, 0.052]], 1.07);
      ring(p.knees[i], trousers, 0.05, 0.051, 0.032, -0.278, 1.03);
    }
    const shoe = p.shoes[i];
    if (racing || street) {
      // Shape the toe box, heel and welt in the same frame as the pedal solver.
      const trainer = (material: THREE.Material, rows: [y: number, halfWidth: number, heel: number, toe: number][]) => {
        const part = clothPanel(rows.map(([y, width]) => new THREE.Vector2(width, y)), 32);
        const pos = part.attributes.position;
        for (let j = 0; j < pos.count; j++) {
          const [, w, heel, toe] = rows[j % rows.length];
          const t = w ? 0.5 + pos.getZ(j) / (2 * w) : 0.5;
          pos.setXYZ(j, pos.getX(j) * (1 + 0.27 * t), pos.getY(j), THREE.MathUtils.lerp(heel, toe, t));
        }
        part.computeVertexNormals();
        mesh(shoe, part, material, 0, 0, 0);
      };
      trainer(sole, [[-0.4185, 0, -0.062, 0.151], [-0.4185, 0.05, -0.063, 0.15],
        [-0.411, 0.055, -0.068, 0.158], [-0.394, 0.055, -0.068, 0.158]]);
      trainer(street ? strap : white, [[-0.409, 0.055, -0.068, 0.158], [-0.405, 0.056, -0.069, 0.159],
        [-0.393, 0.056, -0.069, 0.159], [-0.39, 0.052, -0.064, 0.154]]);
      trainer(boot, [[-0.394, 0.053, -0.066, 0.156], [-0.371, 0.054, -0.065, 0.154],
        [-0.351, 0.052, -0.062, 0.143], [-0.337, 0.05, -0.059, 0.115],
        [-0.311, 0.046, -0.055, 0.064], [-0.294, 0.046, -0.053, 0.047], [-0.293, 0.034, -0.038, 0.037]]);
      trainer(street ? boot : vest, [[-0.308, 0.047, -0.056, 0.061], [-0.304, 0.048, -0.057, 0.06],
        [-0.292, 0.047, -0.056, 0.052], [-0.29, 0.035, -0.039, 0.04]]);
      for (let k = 0; k < 4; k++) {
        const z = 0.055 + k * 0.014, y = -0.305 - k * 0.007;
        const arch = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.034, y - 0.011, z),
          new THREE.Vector3(0, y, z + 0.004), new THREE.Vector3(0.034, y - 0.011, z)]);
        mesh(shoe, new THREE.TubeGeometry(arch, 8, 0.0032, 6), street ? strap : white, 0, 0, 0);
      }
    } else {
      capsule(shoe, boot, 0.052, 0.035, 0, -0.326, 0);
      ball(shoe, boot, 0, -0.365, 0.042, 0.066, 0.048, 0.115);
      ball(shoe, sole, 0, -0.402, 0.043, 0.068, 0.017, 0.117);
      box(shoe, sole, 0, -0.406, 0.039, 0.112, 0.022, 0.196);
      for (let k = 0; k < 3; k++) box(shoe, white, 0, -0.328 + k * 0.009, 0.092 - k * 0.016, 0.063, 0.007, 0.012);
    }
  }
  return {
    name: street ? 'Aarav - burgundy streetwear' : racing ? 'Aarav - Kite racer' : silk ? 'Aarav - Indigo weaver' : 'Aarav - a boy exploring Banaras',
    skin, packSwing: 0, legCloth: street ? [trousers, boot, sole, strap] : [trousers, boot, sole],
    bodyCloth: [skin, throat, hair, hairLight, shirt, vest, street ? sleeve : strap], fabric: [shirt, vest, trousers],
  };
}

/** Aarav's clean-shaven face. Adi has a separate speaking face under the same hair and headwear. */
function youngFace(
  head: THREE.Group, skin: THREE.Material, hair: THREE.Material, eyes: THREE.Material, white: THREE.Material,
  ball: Place, box: Tailor['box'], mat: Tailor['mat'],
): void {
  ball(head, skin, 0, -0.014, 0.109, 0.02, 0.032, 0.025);
  ball(head, mat('#af725e'), 0, -0.074, 0.089, 0.029, 0.007, 0.013);
  for (const side of [-1, 1]) {
    ball(head, white, side * 0.045, 0.011, 0.093, 0.024, 0.012, 0.013);
    ball(head, eyes, side * 0.045, 0.011, 0.105, 0.009, 0.01, 0.004);
    box(head, hair, side * 0.043, 0.039, 0.095, 0.041, 0.008, 0.01).rotation.z = -side * 0.09;
  }
}

/** An original sea captain: tricorn, navy frock coat, a cutlass and a short beard. */
function dressCaptain({ parts: p, mat, mesh, ball, capsule, box, ring }: Tailor): Dress {
  const skin = mat('#c08d68');
  handJoints(p.hands, skin, mesh);
  const hair = mat('#2c2420');
  const hairLight = mat('#3d322a');
  const coat = mat('#1f2a3a', 0.8);
  // The coat's skirts are open shells, seen from inside as well.
  coat.side = THREE.DoubleSide;
  const cuff = mat('#7a2621');
  const waistcoat = mat('#cdbf9c');
  const shirt = mat('#e6dcc8');
  const sash = mat('#6e1f1c');
  const belt = mat('#2b1d14', 0.6);
  const breeches = mat('#3b2e25');
  const boot = mat('#1e1915', 0.55);
  const bootCuff = mat('#4a3526', 0.7);
  const sole = mat('#15110e');
  const hat = mat('#141211', 0.9);
  const eyes = mat('#2b221d');
  const white = mat('#e9dfcb');
  const gold = mat('#c6a667', 0.4);
  const steel = mat('#8d9196', 0.35);
  mesh(p.torso, new THREE.LatheGeometry(TORSO_PROFILE, 18), coat, 0, 0, 0, 1, 1, 0.72);
  // The coat hangs open over a buttoned waistcoat, with lace at the throat.
  const front = TORSO_PROFILE.filter(row => row.y > 0 && row.y < 0.45);
  mesh(p.torso, clothPanel(front, 10, -0.5, 1.0), waistcoat, 0, 0, 0, 1, 1, 0.75);
  for (let i = 0; i < 5; i++) {
    const y = 0.07 + i * 0.065;
    ball(p.torso, gold, 0, y, torsoRadius(y) * 0.75 + 0.004, 0.0075);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const y = 0.2 + i * 0.075;
      const r = torsoRadius(y);
      ball(p.torso, gold, side * r * Math.sin(0.62), y, r * Math.cos(0.62) * 0.745, 0.009);
    }
  }
  ball(p.torso, shirt, 0, 0.445, 0.122, 0.036, 0.026, 0.02);
  ball(p.torso, shirt, 0, 0.41, 0.138, 0.03, 0.022, 0.018);
  ring(p.torso, coat, 0.07, 0.08, 0.055, 0.478, 0.85);
  // A red sash under a broad belt with a brass buckle.
  ring(p.torso, sash, 0.155, 0.156, 0.07, 0.05, 0.75);
  ring(p.torso, belt, 0.159, 0.16, 0.036, 0.0, 0.76);
  box(p.torso, gold, 0, 0.0, 0.123, 0.046, 0.036, 0.01);
  // Skirts to the knee, open at the front so the legs can stride and straddle.
  mesh(p.skirt, new THREE.LatheGeometry([
    new THREE.Vector2(0.158, 0.02), new THREE.Vector2(0.168, -0.06),
    new THREE.Vector2(0.19, -0.2), new THREE.Vector2(0.216, -0.36),
  ], 14, 0.75, Math.PI * 2 - 1.5), coat, 0, 0, 0, 1, 1, 0.8);
  // The cutlass hangs in the pack so it can come off for a swim.
  box(p.pack, belt, -0.205, -0.19, -0.05, 0.024, 0.6, 0.048).rotation.set(0.5, 0, -0.1);
  box(p.pack, gold, -0.235, -0.452, -0.193, 0.028, 0.03, 0.052).rotation.set(0.5, 0, -0.1);
  ball(p.pack, gold, -0.176, 0.075, 0.095, 0.036, 0.026, 0.05).rotation.set(0.5, 0, -0.1);
  capsule(p.pack, belt, 0.014, 0.075, -0.17, 0.127, 0.124).rotation.set(0.5, 0, -0.1);
  ball(p.pack, steel, -0.165, 0.172, 0.148, 0.018);
  capsule(p.torso, skin, 0.051, 0.07, 0, 0.52, 0);
  // Dark hair tied back in a short queue with a ribbon.
  ball(p.head, hair, 0, 0.06, -0.035, 0.126, 0.1, 0.103);
  for (const side of [-1, 1]) {
    ball(p.head, hair, side * 0.1, 0.02, -0.03, 0.03, 0.08, 0.075);
    ball(p.head, hair, side * 0.104, -0.042, 0.022, 0.02, 0.055, 0.04);
  }
  capsule(p.head, hair, 0.024, 0.09, 0, -0.075, -0.118).rotation.x = 0.35;
  box(p.head, sash, 0, -0.03, -0.114, 0.052, 0.026, 0.022);
  // A short, full beard and a moustache.
  ball(p.face, hair, 0, -0.085, 0.052, 0.1, 0.07, 0.068);
  ball(p.face, hairLight, 0, -0.12, 0.07, 0.05, 0.042, 0.045);
  ball(p.face, skin, 0, -0.012, 0.11, 0.022, 0.034, 0.027);
  for (const side of [-1, 1]) {
    ball(p.face, hair, side * 0.025, -0.047, 0.103, 0.029, 0.009, 0.012).rotation.z = side * 0.28;
    ball(p.face, white, side * 0.045, 0.011, 0.093, 0.024, 0.012, 0.013);
    ball(p.face, eyes, side * 0.045, 0.011, 0.105, 0.009, 0.01, 0.004);
    box(p.face, hair, side * 0.043, 0.039, 0.095, 0.043, 0.01, 0.012).rotation.z = -side * 0.12;
  }
  // A black tricorn worn point forward: a domed crown, a triangular brim and its three turned-up sides edged in braid.
  ball(p.head, hat, 0, 0.125, -0.01, 0.125, 0.075, 0.118);
  mesh(p.head, new THREE.CylinderGeometry(0.29, 0.3, 0.014, 3), hat, 0, 0.085, 0.005);
  for (let k = 0; k < 3; k++) {
    const angle = Math.PI / 3 + k * Math.PI * 2 / 3;
    const tilt = 0.3;
    const x = Math.sin(angle) * 0.155;
    const z = Math.cos(angle) * 0.155 + 0.005;
    box(p.head, hat, x, 0.12, z, 0.5, 0.07, 0.012).rotation.set(tilt, angle, 0, 'YXZ');
    box(p.head, gold, x + 0.035 * Math.sin(tilt) * Math.sin(angle), 0.12 + 0.035 * Math.cos(tilt), z + 0.035 * Math.sin(tilt) * Math.cos(angle),
      0.5, 0.008, 0.018).rotation.set(tilt, angle, 0, 'YXZ');
  }
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    ball(p.arms[i], coat, side * 0.012, -0.005, 0, 0.068, 0.05, 0.068);
    capsule(p.arms[i], coat, 0.061, 0.16, side * 0.009, -0.10, 0);
    capsule(p.arms[i], coat, 0.046, 0.09, 0, -0.22, 0);
    capsule(p.forearms[i], coat, 0.037, 0.12, 0, -0.075, 0);
    // Turned-back red cuffs, a fall of shirt lace and a weathered hand.
    mesh(p.forearms[i], new THREE.CylinderGeometry(0.048, 0.043, 0.065, 12), cuff, 0, -0.158, 0);
    ball(p.forearms[i], shirt, 0, -0.194, 0.004, 0.033, 0.018, 0.03);
    capsule(p.legs[i], breeches, 0.075, 0.26, 0, -0.18, 0);
    // Tall black boots with their tops turned down below the knee.
    mesh(p.knees[i], new THREE.CylinderGeometry(0.069, 0.063, 0.085, 12), bootCuff, 0, -0.035, 0.004);
    capsule(p.knees[i], boot, 0.058, 0.25, 0, -0.19, 0);
    ball(p.shoes[i], boot, 0, -0.365, 0.042, 0.066, 0.055, 0.115);
    box(p.shoes[i], sole, 0, -0.407, 0.043, 0.135, 0.023, 0.22);
    box(p.shoes[i], sole, 0, -0.392, -0.052, 0.072, 0.03, 0.065);
  }
  return {
    name: 'Aarav as the captain - a pirate of the Ganga', skin, packSwing: 0.55,
    legCloth: [breeches, boot, bootCuff, sole],
    bodyCloth: [skin, hair, hairLight, coat, cuff, waistcoat, shirt, sash, belt, hat],
    fabric: [coat, waistcoat, shirt, breeches, sash],
  };
}

/**
 * An original prince of the lanes: an ivory silk sherwani to the knee with gold
 * buttons and zari bands, a saffron sash, fitted churidar, curled velvet mojari
 * and a saffron-and-red safa with a jewelled plume. Aarav's own face under it.
 */
function dressPrince({ parts: p, mat, mesh, ball, capsule, box, ring }: Tailor): Dress {
  const skin = mat('#b98561');
  handJoints(p.hands, skin, mesh);
  const hair = mat('#302d28');
  const silk = mat('#efe4cc', 0.55);
  silk.side = THREE.DoubleSide;
  const zari = mat('#d4a645', 0.35);
  zari.metalness = 0.55;
  const sash = mat('#de8a2e', 0.7);
  const churidar = mat('#e3d2a2', 0.8);
  const velvet = mat('#7a1f2b', 0.75);
  const sole = mat('#2a1712');
  const safa = mat('#e3902f', 0.8);
  const safaRed = mat('#a8262f', 0.8);
  const pearl = mat('#f3eee2', 0.25);
  const ruby = mat('#b0142a', 0.2);
  const plume = mat('#f4efe2', 0.9);
  const eyes = mat('#332923');
  const white = mat('#e9dfcb');
  // The sherwani's body, closed to a band collar edged in zari.
  mesh(p.torso, clothPanel(TORSO_PROFILE, 36), silk, 0, 0, 0, 1, 1, 0.74);
  for (const angle of [0, 2.28, -2.28]) {
    mesh(p.torso, clothPanel(TORSO_PROFILE, 2, angle - 0.014, 0.028), zari, 0, 0, 0, 1.012, 1, 0.75);
  }
  ring(p.torso, silk, 0.072, 0.08, 0.06, 0.478, 0.85);
  ring(p.torso, zari, 0.074, 0.074, 0.012, 0.506, 0.85);
  const onFront = (x: number, y: number, lift = 0.004) => {
    const r = torsoRadius(y);
    return 0.74 * Math.sqrt(Math.max(0, r * r - x * x)) + lift;
  };
  for (let i = 0; i < 6; i++) {
    const y = 0.06 + i * 0.066;
    ball(p.torso, zari, 0, y, onFront(0, y), 0.009);
  }
  // Zari buta on the chest, a paisley of small gold drops each side.
  for (const side of [-1, 1]) {
    for (const [dx, y, s] of [[0.07, 0.32, 0.016], [0.085, 0.29, 0.011], [0.06, 0.28, 0.009], [0.09, 0.2, 0.012], [0.075, 0.12, 0.012]] as const) {
      ball(p.torso, zari, side * dx, y, onFront(dx, y, 0.002), s, s * 1.4, s * 0.4);
    }
  }
  // A rope of pearls round the collar with a ruby drop.
  for (let k = -4; k <= 4; k++) {
    const a = k * 0.3;
    const x = Math.sin(a) * 0.1;
    const y = 0.43 - Math.cos(a) * 0.075;
    ball(p.torso, pearl, x, y, onFront(x, y, 0.008), 0.0105);
  }
  ball(p.torso, ruby, 0, 0.337, onFront(0, 0.337, 0.012), 0.016, 0.02, 0.01);
  // A saffron patka tied at the waist, its ends falling over the flare of the skirt at the left hip.
  ring(p.torso, sash, 0.155, 0.157, 0.07, 0.04, 0.76);
  for (const y of [0.005, 0.075]) ring(p.torso, zari, 0.159, 0.159, 0.009, y, 0.765);
  for (const [dz, length, tilt] of [[0.03, 0.27, 0.14], [-0.025, 0.22, 0.17]] as const) {
    const out = Math.sin(tilt);
    const down = Math.cos(tilt);
    box(p.skirt, sash, -0.158 - out * length / 2, -down * length / 2, dz, 0.012, length, 0.07).rotation.z = -tilt;
    box(p.skirt, zari, -0.158 - out * (length - 0.01), -down * (length - 0.01), dz, 0.014, 0.02, 0.072).rotation.z = -tilt;
  }
  // The skirts of the sherwani: the back hangs from the waist, each front half swings with its thigh.
  const skirtProfile = [
    new THREE.Vector2(0.151, 0.02), new THREE.Vector2(0.163, -0.06),
    new THREE.Vector2(0.18, -0.2), new THREE.Vector2(0.195, -0.37), new THREE.Vector2(0.198, -0.4),
  ];
  const hemProfile = [new THREE.Vector2(0.1965, -0.37), new THREE.Vector2(0.1995, -0.4)];
  mesh(p.skirt, new THREE.LatheGeometry(skirtProfile, 12, Math.PI / 2 + 0.08, Math.PI - 0.16), silk, 0, 0, 0, 1, 1, 0.8);
  mesh(p.skirt, new THREE.LatheGeometry(hemProfile, 12, Math.PI / 2 + 0.08, Math.PI - 0.16), zari, 0, 0, 0, 1, 1, 0.8);
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    const start = side < 0 ? -1.42 : 0.02;
    // From the torso's frame into the thigh's: the hip pivot sits 9 cm out and 1 cm above the waist.
    mesh(p.legs[i], new THREE.LatheGeometry(skirtProfile, 6, start, 1.4), silk, -side * 0.092, -0.01, 0, 1, 1, 0.8);
    mesh(p.legs[i], new THREE.LatheGeometry(hemProfile, 6, start, 1.4), zari, -side * 0.092, -0.01, 0, 1, 1, 0.8);
  }
  capsule(p.torso, skin, 0.051, 0.07, 0, 0.52, 0);
  ball(p.head, hair, 0, 0.02, -0.062, 0.118, 0.1, 0.085);
  for (const side of [-1, 1]) ball(p.head, hair, side * 0.103, 0.02, -0.02, 0.024, 0.05, 0.06);
  youngFace(p.face, skin, hair, eyes, white, ball, box, mat);
  // The safa: a dome wound with saffron and red, a jewelled brooch, a plume and a tail down the back.
  ball(p.head, safa, 0, 0.1, -0.012, 0.142, 0.1, 0.137);
  const wraps = [[0.058, 0.13, safa, 0.1], [0.092, 0.125, safaRed, -0.08], [0.124, 0.108, safa, 0.16], [0.075, 0.133, zari, 0.03]] as const;
  for (const [y, radius, material, tilt] of wraps) {
    const wrap = mesh(p.head, new THREE.TorusGeometry(radius, material === zari ? 0.006 : 0.024, 6, 22), material, 0, y, -0.008, 1, 1, 1.02);
    wrap.rotation.set(Math.PI / 2 + tilt, 0, 0);
  }
  ball(p.head, zari, 0, 0.13, 0.13, 0.024, 0.03, 0.01);
  ball(p.head, ruby, 0, 0.13, 0.139, 0.011, 0.013, 0.006);
  const feather = ball(p.head, plume, 0, 0.215, 0.1, 0.013, 0.075, 0.011);
  feather.rotation.x = -0.4;
  box(p.head, safa, 0, -0.04, -0.14, 0.07, 0.2, 0.016).rotation.x = 0.22;
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    mesh(p.arms[i], upperSleeve(side, [[0.031, -0.287], [0.044, -0.259], [0.049, -0.218],
      [0.045, -0.205], [0.05, -0.193], [0.051, -0.149], [0.054, -0.101], [0.057, -0.068],
      [0.061, -0.03], [0.059, 0.01], [0.042, 0.031], [0, 0.04]]), silk, 0, 0, 0, 1, 1, 1.08);
    mesh(p.forearms[i], clothPanel([[0.03, -0.189], [0.038, -0.15], [0.039, -0.105], [0.046, -0.058],
      [0.043, -0.031], [0.046, -0.016], [0.04, 0.02], [0, 0.041]].map(([r, y]) => new THREE.Vector2(r, y)), 20),
    silk, 0, 0, 0, 1, 1, 1.04);
    mesh(p.forearms[i], new THREE.CylinderGeometry(0.041, 0.04, 0.03, 12), zari, 0, -0.15, 0);
    capsule(p.legs[i], churidar, 0.071, 0.26, 0, -0.18, 0);
    capsule(p.knees[i], churidar, 0.053, 0.24, 0, -0.145, 0);
    // Churidar gathers in rings at the ankle.
    for (let k = 0; k < 3; k++) mesh(p.knees[i], new THREE.CylinderGeometry(0.057, 0.057, 0.013, 10), churidar, 0, -0.262 - k * 0.022, 0);
    ball(p.shoes[i], velvet, 0, -0.365, 0.042, 0.063, 0.05, 0.118);
    box(p.shoes[i], sole, 0, -0.407, 0.043, 0.128, 0.02, 0.22);
    ball(p.shoes[i], zari, 0, -0.345, 0.092, 0.034, 0.012, 0.03);
    const toe = mesh(p.shoes[i], new THREE.ConeGeometry(0.019, 0.075, 8), velvet, 0, -0.372, 0.172);
    toe.rotation.x = Math.PI / 2 - 0.65;
  }
  return {
    name: 'Aarav as the lamp prince - flying over Banaras', skin, packSwing: 0,
    legCloth: [churidar, velvet, sole], bodyCloth: [skin, hair, silk, sash, safa, safaRed],
    // The silk keeps its sheen; the cottons take the weave.
    fabric: [sash, churidar, safa, safaRed],
  };
}

const DRESSES: Record<OutfitId, (tailor: Tailor) => Dress> = {
  traveler: dressTraveler, street: t => dressTraveler(t, 'street'),
  weaver: t => dressTraveler(t, 'weaver'), racer: t => dressTraveler(t, 'racer'),
  captain: dressCaptain, prince: dressPrince,
};

// Breaststroke, mirrored on both sides: [phase, armX, armZ, forearm].
const BREAST_ARMS = [
  [0.00, -3.00, 0.12, -0.05], [0.08, -2.95, 0.30, -0.10], [0.20, -2.50, 0.85, -0.55],
  [0.30, -1.80, 0.60, -1.45], [0.38, -1.55, 0.14, -2.05], [0.50, -2.85, 0.10, -0.35],
  [0.60, -3.00, 0.12, -0.05], [1.00, -3.00, 0.12, -0.05],
] as const;
// Whip kick and breathing: [phase, legX, legZ, knee, headX].
const BREAST_LEGS = [
  [0.00, 0.10, 0.03, 0.05, -0.35], [0.18, 0.08, 0.04, 0.10, -0.70], [0.30, 0.04, 0.05, 0.20, -0.90],
  [0.45, -0.55, 0.30, 2.00, -0.55], [0.52, -0.45, 0.55, 1.50, -0.40], [0.62, -0.05, 0.45, 0.45, -0.32],
  [0.70, 0.10, 0.03, 0.05, -0.30], [1.00, 0.10, 0.03, 0.05, -0.35],
] as const;
// Front crawl, per arm: the shoulder keeps turning forward through a full windmill each cycle.
const CRAWL_ARM = [
  [0.00, -3.05, 0.12, -0.05], [0.18, -2.35, 0.06, -0.95], [0.38, -1.05, 0.05, -0.55],
  [0.55, -0.15, 0.10, -0.10], [0.72, 1.35, 0.38, -1.55], [0.88, 2.55, 0.25, -0.60],
  [1.00, -3.05 + Math.PI * 2, 0.12, -0.05],
] as const;
type Track = readonly (readonly number[])[];

const X_AXIS = new THREE.Vector3(1, 0, 0);
const BOW_GRIP = new THREE.Vector3(0.018, -0.054, 0.006);
const BOW_PINCH = new THREE.Vector3(-0.019, -0.076, 0.009);
const smooth = (from: number, to: number, value: number) => {
  const t = THREE.MathUtils.clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const keyTime = (keys: Track, k: number) => {
  const n = keys.length;
  return k < 0 ? keys[n - 1 + k][0] - 1 : k >= n ? keys[k - n + 1][0] + 1 : keys[k][0];
};
const keyValue = (keys: Track, k: number, c: number) => {
  const n = keys.length;
  const loop = keys[n - 1][c] - keys[0][c];
  return k < 0 ? keys[n - 1 + k][c] - loop : k >= n ? keys[k - n + 1][c] + loop : keys[k][c];
};
const keySlope = (keys: Track, k: number, c: number) =>
  (keyValue(keys, k + 1, c) - keyValue(keys, k - 1, c)) / (keyTime(keys, k + 1) - keyTime(keys, k - 1));

/** Samples a looping keyframe track with a Catmull-Rom curve, so limbs never stop dead at a key. */
function track(keys: Track, t: number, c: number): number {
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1][0] <= t) i++;
  const t0 = keys[i][0];
  const span = keys[i + 1][0] - t0;
  const u = THREE.MathUtils.clamp((t - t0) / span, 0, 1);
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * keys[i][c] + (u3 - 2 * u2 + u) * span * keySlope(keys, i, c)
    + (3 * u2 - 2 * u3) * keys[i + 1][c] + (u3 - u2) * span * keySlope(keys, i + 1, c);
}

function kneeBend(reachSquared: number): number {
  return Math.acos(THREE.MathUtils.clamp((reachSquared - THIGH ** 2 - SHIN ** 2) / (2 * THIGH * SHIN), -1, 1));
}

/** One joint channel between two poses; a missing channel keeps the joint where the base pose left it. */
function blendPose(
  current: number, a: Pair | undefined, b: Pair | undefined, index: number, sign: number, mix: number, weight: number, angle = false,
): number {
  let start = a && !Number.isNaN(a[index]) ? a[index] * sign : current;
  let end = b && !Number.isNaN(b[index]) ? b[index] * sign : current;
  if (angle) {
    start = current + wrapAngle(start - current);
    end = start + wrapAngle(end - start);
  }
  return current + (start + (end - start) * mix - current) * weight;
}

export class Traveler {
  readonly group = new THREE.Group();
  private torso = new THREE.Group();
  private pack = new THREE.Group();
  private satchel?: THREE.Group;
  private skirt = new THREE.Group();
  private head = new THREE.Group();
  private arms: THREE.Group[] = [];
  private forearms: THREE.Group[] = [];
  private wrists: THREE.Group[] = [];
  private legs: THREE.Group[] = [];
  private knees: THREE.Group[] = [];
  private ankles: THREE.Group[] = [];
  private phase = 0;
  private stride = 0;
  private runBlend = 0;
  private seated = 0;
  private saddle = 0;
  private airborne = 0;
  private rising = false;
  private swim = 0;
  private style: SwimStyle = 'tread';
  private styles = { breast: 0, crawl: 0, tread: 1 };
  private swimPhase = 0;
  private swimRoll = 0;
  private wade = 0;
  private actionFrom: TravelerPose = 'crouch';
  private actionTo: TravelerPose = 'crouch';
  private actionMix = 0;
  private actionWeight = 0;
  private actionMirror = false;
  private heldGroup: THREE.Group | null = null;
  private heldKind: HeldItem | null = null;
  private heldFill: THREE.Object3D | null = null;
  private heldParts: THREE.Mesh[] = [];
  private heldConsume = 0;
  private heldTilt = 0;
  private prop: THREE.Object3D | null = null;
  private dry = new Map<THREE.MeshStandardMaterial, { color: THREE.Color; roughness: number; darken: number }>();
  private legCloth: THREE.MeshStandardMaterial[] = [];
  private bodyCloth: THREE.MeshStandardMaterial[] = [];
  private wetLegs = 0;
  private wetBody = 0;
  private qa = new THREE.Quaternion();
  private qb = new THREE.Quaternion();
  private geometries = new Set<THREE.BufferGeometry>();
  private materials = new Set<THREE.Material>();

  private outfits = new Map<OutfitId, Outfit>();
  private current: Outfit;
  private currentId: OutfitId;
  private storyIdentity = false;
  private adi: StoryFace | null = null;
  private readonly wind = new HairWind();
  private clothMaps: MaterialMaps | null = null;
  private glow = 0;
  private packSwing = 0;
  private rig: RigPose | null = null;
  private rigWeight = 0;
  private seatedRig?: RiderPose;
  private lever?: ReturnType<typeof leverHand>;
  private archery = false;
  private readonly bowAim = new THREE.Vector3();
  private readonly cheek = new THREE.Vector3();
  private readonly reach = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();
  private readonly hinge = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();
  private readonly turn = new THREE.Euler(0, 0, 0, 'YXZ');

  /** Builds the skeleton and dresses it; other outfits are only made the first time a story calls for them. */
  constructor(outfit: OutfitId = 'traveler') {
    this.torso.name = 'Torso';
    this.head.name = 'Head';
    this.pack.name = 'Pack';
    this.skirt.name = 'Skirts';
    this.group.add(this.torso);
    this.torso.position.y = 0.81;
    this.torso.add(this.skirt, this.pack, this.head);
    this.head.position.set(0, 0.69, 0.012);
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.name = side < 0 ? 'ArmLeft' : 'ArmRight';
      arm.position.set(side * 0.20, 0.42, 0);
      arm.rotation.z = side * 0.09;
      this.torso.add(arm);
      const forearm = new THREE.Group();
      forearm.name = side < 0 ? 'ForearmLeft' : 'ForearmRight';
      forearm.position.y = -0.27;
      arm.add(forearm);
      const wrist = new THREE.Group();
      wrist.name = side < 0 ? 'WristLeft' : 'WristRight';
      wrist.position.y = -0.18;
      forearm.add(wrist);
      this.wrists.push(wrist);
      this.arms.push(arm);
      this.forearms.push(forearm);
      const leg = new THREE.Group();
      leg.name = side < 0 ? 'LegLeft' : 'LegRight';
      leg.position.set(side * 0.092, 0.82, 0);
      this.group.add(leg);
      const knee = new THREE.Group();
      knee.name = side < 0 ? 'KneeLeft' : 'KneeRight';
      knee.position.y = -THIGH;
      leg.add(knee);
      const ankle = new THREE.Group();
      ankle.name = side < 0 ? 'AnkleLeft' : 'AnkleRight';
      ankle.position.y = -SHIN;
      knee.add(ankle);
      this.ankles.push(ankle);
      this.legs.push(leg);
      this.knees.push(knee);
    }
    this.group.rotation.y = Math.PI;
    this.currentId = outfit;
    this.current = this.tailor(outfit);
    this.wear(this.current);
  }

  /** Who he is now. */
  get outfit(): OutfitId {
    return this.currentId;
  }

  setLayer(layer: number, enabled: boolean): void {
    if (this.group.layers.isEnabled(layer) === enabled) return;
    this.group.traverse(part => {
      if (enabled) part.layers.enable(layer);
      else part.layers.disable(layer);
    });
  }

  setStoryIdentity(adi: boolean): void {
    if (this.storyIdentity === adi) return;
    this.storyIdentity = adi;
    if (adi && !this.adi) {
      this.adi = new StoryFace('Adi');
      this.adi.mesh.traverse(part => { part.layers.mask = this.group.layers.mask; });
      this.head.add(this.adi.mesh);
    }
    this.current.face.visible = !adi;
    if (this.adi) this.adi.mesh.visible = adi;
    this.head.position.set(0, adi ? 0.647 : 0.69, adi ? 0.019 : 0.012);
    this.head.scale.setScalar(adi ? 0.922 : 1);
    this.group.name = adi ? this.current.name.replace('Aarav', 'Adi') : this.current.name;
  }

  breeze(time: number, still: boolean, speed = 0) {
    const sway = Math.sin(this.phase - 0.42) * this.stride;
    this.wind.sample(time, still, speed + this.stride * (2 + this.runBlend * 3),
      sway * 0.5 + Math.sin(this.head.rotation.y) * 0.36);
  }

  speak(seconds: number, volume: number, surprised: boolean, still: boolean, eyelids = 0): void {
    const glance = still ? 0 : Math.sin(seconds * 1.7) * 0.52;
    this.adi?.draw(seconds, volume, glance, surprised, eyelids);
    if (seconds > 0) this.head.rotation.y = glance * 0.24;
  }

  meetEyes(eyes: THREE.Vector3, seconds: number, volume: number, reply: number, glance: number, still: boolean) {
    const sway = still ? 0 : Math.sin(seconds * 1.63 + 0.3);
    this.torso.position.x = 0.014 * sway;
    this.torso.rotation.set(0.012 + 0.094 * reply, -0.056 + 0.15 * reply, 0.028 * sway);
    this.arms[0].rotation.x = 0.11 - 0.18 * reply;
    this.forearms[0].rotation.x = -0.29 - 0.4 * reply;
    this.arms[1].rotation.set(0.095 - 0.49 * reply, -0.31 * reply, 0.1 + 0.17 * reply);
    this.forearms[1].rotation.x = -0.27 - 0.96 * reply;
    this.wrists[1].rotation.y = -0.72 * reply;
    const refocus = still ? 0 : Math.tanh(4 * Math.cos(seconds * 2.9)) * 0.18;
    this.adi?.draw(seconds, volume, refocus, reply > 0.3);
    this.head.lookAt(eyes);
    this.head.rotateX(0.22 * glance + 0.019 * sway);
    this.head.rotateZ(0.014 + 0.091 * reply - 0.032 * sway);
  }

  lookBack(turn: number) {
    this.torso.rotation.y += 0.68 * turn;
    this.head.rotation.y += 1.06 * turn;
  }

  rideCarpet(dt: number, time: number, bank: number, action: TravelerPose = 'surf', reaction = 0): void {
    this.setAction('surf', action, reaction, 1);
    this.update(dt, 0, false, time);
    this.torso.rotation.z += bank * 0.3;
    this.head.rotation.z += bank * 0.25;
  }

  takeBow(bow: THREE.Group, quiver: THREE.Group): void {
    this.group.add(bow);
    this.torso.add(quiver);
    for (const part of [bow, quiver]) part.traverse(node => { node.layers.mask = this.group.layers.mask; });
  }

  /** The bow is in rider space. Its rest is the position of the undrawn nock
   * relative to the grip. Return the actual draw length, measured along the shaft. */
  bowPose(time: number, bank: number, bow: THREE.Group, rest: THREE.Vector3, target: THREE.Vector3,
    lift: number, draw: number, follow: number, hurt: number, fall: number): number {
    const { lerp } = THREE.MathUtils;
    const brace = 0.12 + 0.25 * lift + 0.48 * hurt;
    this.rideCarpet(0, time, bank, fall ? 'slump' : 'crouch', fall ? lerp(brace * 0.7, 1, fall) : brace);
    this.archery = true;
    const aim = this.group.worldToLocal(this.bowAim.copy(target));
    const heading = Math.atan2(aim.x, aim.z);
    const pitch = Math.atan2(aim.y - this.torso.position.y - this.head.position.y, Math.hypot(aim.x, aim.z));
    const turn = heading + lerp(0.68 + 0.45 * draw + 0.09 * follow, 0.17, fall);
    this.torso.quaternion.setFromEuler(this.turn.set(lerp(0.11 - 0.16 * lift - 0.18 * hurt, 0.82, fall), turn,
      bank * 0.27 - lift * (0.14 + 0.32 * pitch)));
    this.head.quaternion.copy(this.torso.quaternion).invert().multiply(this.qa.setFromEuler(this.turn.set(
      lerp(-pitch + 0.055 * lift - hurt * 0.18, 1.22, fall), heading + 0.09 * draw, bank * 0.29 - 0.09 * lift)));

    // Raise the arrow first, then open the shoulders and bring the string to the jaw.
    const cheek = this.cheek.set(0.12 + 0.023 * hurt, -0.055, 0.074).multiply(this.head.scale).applyQuaternion(this.head.quaternion)
      .add(this.head.position).applyQuaternion(this.torso.quaternion).add(this.torso.position);
    const forward = (0.17 + 0.048 * hurt) * (1 - draw);
    cheek.x += Math.sin(heading) * forward;
    cheek.z += Math.cos(heading) * forward;
    cheek.y -= 0.206 * (1 - lift) + 0.05 * (1 - draw) + 0.063 * hurt;
    if (fall) cheek.lerp(this.pole.set(-0.05, 0.134, 0.445).applyAxisAngle(THREE.Object3D.DEFAULT_UP, heading)
      .add(this.torso.position), fall);
    aim.sub(cheek);
    const cant = lerp(0.44 + 0.28 * hurt, -0.05, lift) + bank * 0.12 + follow * 0.08;
    bow.quaternion.setFromEuler(this.turn.set(
      -Math.atan2(aim.y, Math.hypot(aim.x, aim.z)) + (0.44 - 0.23 * hurt) * (1 - lift),
      Math.atan2(aim.x, aim.z), lerp(cant, 1.49, fall)));
    aim.set(0, 0, 1).applyQuaternion(bow.quaternion);
    this.qa.copy(bow.quaternion).multiply(this.qb.setFromAxisAngle(X_AXIS, -Math.PI / 2));

    // Intersect the line of the arrow with the lead wrist's reach sphere.
    // This leaves the arm almost straight at full draw, even on a banking carpet.
    bow.position.set(-rest.x, -rest.y, 0).applyQuaternion(bow.quaternion).add(cheek);
    const wrist = this.reach.copy(BOW_GRIP).applyQuaternion(this.qa).negate().add(bow.position);
    const from = this.pole.copy(this.arms[0].position).applyQuaternion(this.torso.quaternion).add(this.torso.position);
    from.sub(wrist);
    const along = from.dot(aim);
    const extension = -this.forearms[0].position.y - this.wrists[0].position.y - 0.001;
    const full = along + Math.sqrt(Math.max(0, extension ** 2 - from.lengthSq() + along ** 2));
    const length = lerp(-rest.z, Math.max(full, -rest.z), draw);
    const tuck = Math.min(0, full + rest.z);
    cheek.addScaledVector(aim, tuck);
    bow.position.addScaledVector(aim, length + tuck);
    wrist.addScaledVector(aim, length + tuck);
    this.bowArm(0, wrist, this.pole.set(-0.7, -1, 0).applyQuaternion(bow.quaternion));

    wrist.copy(BOW_PINCH).applyQuaternion(this.qa).negate().add(cheek);
    wrist.add(this.pole.set(0.054, 0.025, -0.14).multiplyScalar(follow).applyQuaternion(bow.quaternion));
    this.qa.multiply(this.qb.setFromAxisAngle(X_AXIS, -0.37 * follow));
    this.bowArm(1, wrist, this.pole.set(0.74, lerp(-0.8, 0.67, lift), -1.25).applyQuaternion(bow.quaternion));
    return length;
  }

  /** Two-link reach with a chosen elbow plane. Only flex the elbow's usual X
   * channel, so handing the arms back to another action leaves no residual roll. */
  private bowArm(i: number, wrist: THREE.Vector3, pole: THREE.Vector3) {
    const arm = this.arms[i], elbow = this.forearms[i], hand = this.wrists[i];
    const upper = -elbow.position.y, lower = -hand.position.y;
    const direction = wrist.sub(this.torso.position).sub(this.hinge.copy(arm.position).applyQuaternion(this.torso.quaternion));
    const d = THREE.MathUtils.clamp(direction.length(), upper - lower + 0.0001, upper + lower - 0.0001);
    direction.normalize();
    const along = (upper ** 2 - lower ** 2 + d ** 2) / (2 * d);
    const rise = Math.sqrt(Math.max(0, upper ** 2 - along ** 2));
    const y = pole.addScaledVector(direction, -pole.dot(direction)).setLength(-rise).addScaledVector(direction, -along).normalize();
    const x = this.hinge.crossVectors(y, direction).normalize();
    this.basis.makeBasis(x, y, direction.crossVectors(x, y));
    arm.quaternion.setFromRotationMatrix(this.basis);
    elbow.rotation.x = -Math.acos((d ** 2 - upper ** 2 - lower ** 2) / (2 * upper * lower));
    hand.quaternion.copy(arm.quaternion).multiply(elbow.quaternion).invert().multiply(this.qa);
    arm.quaternion.premultiply(this.qb.copy(this.torso.quaternion).invert());
  }

  takeSword(sword: THREE.Group): void {
    this.setProp(sword);
    this.wrists[1].add(sword);
    sword.position.set(-0.018, -0.054, 0.006);
    sword.rotation.x = Math.PI / 2 + 0.34;
  }

  /** Load the back shoulder, cut across the body and let the free arm counterbalance.
   * The carpet stance owns the legs throughout, even on the last fall. */
  swordPose(time: number, bank: number, load: number, cut: number, hurt = 0, fall = 0): void {
    const brace = 0.4 * (load + cut) + 0.78 * hurt;
    this.rideCarpet(0, time, bank, fall ? 'slump' : 'crouch', fall ? THREE.MathUtils.lerp(0.48 * hurt, 1, fall) : brace);
    const pose = (guard: number, back: number, through: number, down: number) =>
      THREE.MathUtils.lerp(guard + (back - guard) * load + (through - guard) * cut, down, fall);
    this.torso.rotation.set(pose(0.11 - 0.26 * hurt, -0.08, 0.37, 0.88), pose(0.07, 0.54, -0.68, 0.12),
      bank * 0.3 + pose(0, -0.09, 0.06, -0.14));
    this.head.rotation.set(pose(-0.29, -0.12, -0.48, 0.56), -0.86 * this.torso.rotation.y, bank * 0.25);
    this.arms[0].rotation.set(pose(-0.44, -1.18, 0.17, -0.36), 0, pose(-0.86, -0.34, -1.04, -0.25));
    this.forearms[0].rotation.x = pose(-0.46, -0.24, -0.55, -0.4);
    this.arms[1].rotation.set(pose(-0.64 + 0.43 * hurt, -1.85, -0.91, -0.25), pose(0.15, 0.36, -0.65, 0),
      pose(0.32 + 0.5 * hurt, 1.11, -0.45, 0.3));
    this.forearms[1].rotation.x = pose(-1.11, -1.19, -0.35, -0.35);
    this.wrists[1].rotation.set(pose(-0.08, 0.52, 1, -0.51), pose(0.16, 0.29, -0.66, 0), pose(0, 0.11, -0.21, 0));
  }

  disembark(distance: number, seated: number, time: number, support?: (forward: number) => number, total = 3) {
    const cycle = 1.44;
    this.seated = seated;
    this.runBlend = 0;
    this.stride = smooth(0, 0.35, distance) * (1 - smooth(total - 0.5, total, distance));
    this.phase = distance * Math.PI * 2 / cycle;
    this.torso.rotation.x = 0.19 * Math.sin(seated * Math.PI) + 0.065 * this.stride;
    this.poseBody(0, false, time, 0, cycle, this.stride * (1 - seated), support);
    this.torso.rotation.x += seated * (0.105 + Math.sin(time * 1.8) * 0.021);
    this.arms[0].rotation.x += 0.33 * seated;
    this.forearms[1].rotation.x += 0.41 * seated;
    this.arms[0].rotation.z -= 0.18 * this.stride;
    this.arms[1].rotation.z += 0.12 * this.stride;
  }

  /** Changes him into another character on the same skeleton, keeping his pose, wet clothes and anything in his hand. */
  setOutfit(id: OutfitId): void {
    if (id === this.currentId) return;
    const previous = this.current;
    this.currentId = id;
    this.current = this.outfits.get(id) ?? this.tailor(id);
    this.wear(this.current);
    for (const material of previous.materials) material.emissive.setRGB(0, 0, 0);
  }

  /** Makes an outfit ahead of time and keeps it hidden, so changing into it later never stalls a frame. */
  prepare(id: OutfitId): void {
    if (this.outfits.has(id)) return;
    const outfit = this.tailor(id);
    for (const layer of outfit.layers) layer.visible = false;
  }

  /** The right hand's grip in world space, where a prop sits, and the turn of the forearm that holds it. */
  grip(position: THREE.Vector3, quaternion: THREE.Quaternion): void {
    this.group.updateMatrixWorld(true);
    const forearm = this.forearms[1];
    forearm.localToWorld(position.set(0, -0.222, 0.03));
    forearm.getWorldQuaternion(quaternion);
  }

  /** A warm inner light over the whole figure, 0..1, for the moment of a transformation. */
  setGlow(amount: number): void {
    if (!Number.isFinite(amount)) throw new Error('The glow must be finite.');
    const glow = THREE.MathUtils.clamp(amount, 0, 1);
    if (glow === this.glow) return;
    this.glow = glow;
    this.shine();
  }

  /** Holds the whole body in a pose worked out elsewhere, such as pedalling a bicycle; `weight` blends it over the walk. */
  setRig(pose: RigPose | null, weight = 1): void {
    if (!Number.isFinite(weight)) throw new Error('The rig weight must be finite.');
    this.rig = pose;
    this.rigWeight = pose ? THREE.MathUtils.clamp(weight, 0, 1) : 0;
  }

  private shine(): void {
    const glow = this.glow * 0.9;
    for (const material of this.current.materials) material.emissive.copy(GLOW).multiplyScalar(glow);
  }

  private wear(outfit: Outfit): void {
    for (const other of this.outfits.values()) {
      for (const layer of other.layers) layer.visible = other === outfit;
    }
    this.group.name = this.storyIdentity ? outfit.name.replace('Aarav', 'Adi') : outfit.name;
    outfit.face.visible = !this.storyIdentity;
    outfit.pack.visible = !this.satchel;
    this.legCloth = outfit.legCloth;
    this.bodyCloth = outfit.bodyCloth;
    this.packSwing = outfit.packSwing;
    this.soak(this.legCloth, this.wetLegs);
    this.soak(this.bodyCloth, this.wetBody);
    this.shine();
  }

  /** Makes an outfit as a layer on every bone, merged to a few meshes per bone, one per material. */
  private tailor(id: OutfitId): Outfit {
    const layers: THREE.Group[] = [];
    const layer = (bone: THREE.Group) => {
      const group = new THREE.Group();
      group.name = `${bone.name} (${id})`;
      bone.add(group);
      layers.push(group);
      return group;
    };
    const parts: OutfitParts = {
      torso: layer(this.torso), head: layer(this.head), face: layer(this.head), pack: layer(this.pack), skirt: layer(this.skirt),
      arms: this.arms.map(layer), forearms: this.forearms.map(layer), legs: this.legs.map(layer), knees: this.knees.map(layer),
      hands: this.wrists.map(layer), shoes: this.ankles.map(layer),
    };
    const materials: THREE.MeshStandardMaterial[] = [];
    // Primitives only live until they are merged; spheres all share one.
    const primitives = new Set<THREE.BufferGeometry>();
    const sphere = new THREE.SphereGeometry(1, 14, 10);
    const mat = (color: string, roughness = 0.86) => {
      const material = new THREE.MeshStandardMaterial({ color, roughness });
      materials.push(material);
      this.materials.add(material);
      return material;
    };
    const mesh = (
      parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material,
      x: number, y: number, z: number, sx = 1, sy = sx, sz = sx,
    ) => {
      primitives.add(geometry);
      const item = new THREE.Mesh(geometry, material);
      item.position.set(x, y, z);
      item.scale.set(sx, sy, sz);
      parent.add(item);
      return item;
    };
    const dress = DRESSES[id]({
      parts, mat, mesh, wind: this.wind,
      ball: (parent, material, x, y, z, sx, sy = sx, sz = sx) => mesh(parent, sphere, material, x, y, z, sx, sy, sz),
      capsule: (parent, material, radius, length, x, y, z) => mesh(parent, new THREE.CapsuleGeometry(radius, length, 4, 10), material, x, y, z),
      box: (parent, material, x, y, z, sx, sy, sz) => mesh(parent, new THREE.BoxGeometry(sx, sy, sz), material, x, y, z),
      ring: (parent, material, top, bottom, height, y, depth = 0.76) =>
        mesh(parent, new THREE.CylinderGeometry(top, bottom, height, 18), material, 0, y, 0, 1, 1, depth),
    });
    mesh(parts.face, sphere, dress.skin, 0, 0, 0, 0.119, 0.151, 0.111);
    for (let i = 0; i < 2; i++) {
      const hand = parts.hands[i];
      const side = i === 0 ? -1 : 1;
      parts.shoes[i].position.y = -this.ankles[i].position.y;
      const finger = (x: number, y: number, z: number, w: number, h: number, d: number) =>
        mesh(hand, sphere, dress.skin, x, y, z, w, h, d);
      finger(0, -0.029, 0.007, 0.023, 0.049, 0.036);
      finger(-side * 0.018, -0.034, 0.033, 0.013, 0.035, 0.014).rotation.x = -0.53;
      for (let n = 0; n < 4; n++) {
        const len = 0.024 - Math.abs(n - 2) * 0.003;
        const z = (n - 1.5) * 0.016 + 0.006;
        finger(-side * 0.005, -0.055 - len * 0.54, z, 0.01, len, 0.0086).rotation.z = -side * 0.31;
        finger(-side * 0.019, -0.059 - len * 1.52, z, 0.009, 0.014, 0.008).rotation.z = -side * 0.86;
      }
    }
    for (const side of [-1, 1]) mesh(parts.head, sphere, dress.skin, side * 0.117, -0.018, -0.002, 0.019, 0.036, 0.019);
    // Three.js layers do not propagate to clothes made after entering the river.
    for (const group of layers) {
      mergeRigidMeshes(group, this.geometries);
      group.traverse(part => { part.layers.mask = this.group.layers.mask; });
    }
    primitives.forEach(geometry => geometry.dispose());
    for (const group of layers) if (group.children.length === 0) group.removeFromParent();
    const outfit: Outfit = { ...dress, face: parts.face, pack: parts.pack, layers: layers.filter(group => group.parent !== null), materials };
    for (const material of [...dress.legCloth, ...dress.bodyCloth]) {
      this.dry.set(material, { color: material.color.clone(), roughness: material.roughness, darken: material === dress.skin ? 0.12 : 0.36 });
    }
    this.outfits.set(id, outfit);
    if (this.clothMaps) this.weave(outfit, this.clothMaps);
    return outfit;
  }

  setSeated(amount: number): void {
    if (!Number.isFinite(amount)) throw new Error('The seated pose must be finite.');
    this.seated = THREE.MathUtils.clamp(amount, 0, 1);
  }

  /** Keep the palms planted on controls or a desk while the shoulders move. */
  seatedReach(left: Point3, right: Point3, lean: number, headX: number, pedals?: readonly [Point3, Point3]): void {
    const pose = this.seatedRig ??= createRiderPose();
    pose.rootY = pose.rootZ = 0;
    if (pedals) {
      solveLeg(pose, 0, pedals[0]);
      solveLeg(pose, 1, pedals[1]);
    } else {
      pose.legX.fill(-Math.PI / 2 + 0.04);
      pose.legZ.fill(0);
      pose.knee.fill(Math.PI / 2 - 0.04);
    }
    pose.lean = lean;
    pose.headX = headX;
    solveArm(pose, 0, left);
    solveArm(pose, 1, right);
    this.setRig(pose);
  }

  gripHandbrake(reach: number, tilt: number): void {
    const holding = reach > 0.72;
    this.wrists[1].visible = !holding;
    if (!holding) {
      if (this.lever) this.lever.palm.visible = false;
      return;
    }
    if (!this.lever) {
      this.lever = leverHand(this.current.skin, this.geometries);
      this.forearms[1].add(this.lever.palm);
    }
    const { palm, fingers } = this.lever;
    palm.visible = true;
    palm.quaternion.copy(this.torso.quaternion).multiply(this.arms[1].quaternion)
      .multiply(this.forearms[1].quaternion).invert().multiply(this.qa.setFromAxisAngle(X_AXIS, tilt));
    fingers.rotation.z = 1.18 * (1 - THREE.MathUtils.smoothstep(reach, 0.74, 1));
  }

  setSaddle(amount: number): void {
    if (!Number.isFinite(amount)) throw new Error('The saddle pose must be finite.');
    this.saddle = THREE.MathUtils.clamp(amount, 0, 1);
  }

  setAirborne(airborne: boolean, velocity = 0): void {
    this.airborne = airborne ? 1 : 0;
    this.rising = velocity > 0;
  }

  /** Takes off what he carries for a swim - the backpack or the cutlass - or puts it back on. */
  setPack(worn: boolean): void {
    this.pack.visible = worn;
  }

  get packWorn(): boolean {
    return this.pack.visible;
  }

  carryBag(bag?: THREE.Group): void {
    this.satchel?.removeFromParent();
    this.satchel = bag;
    this.current.pack.visible = !bag;
    if (bag) this.pack.add(bag);
  }

  crownPosition(out: THREE.Vector3): THREE.Vector3 {
    return this.head.localToWorld(out.set(0, 0.217, -0.012));
  }

  /** Closes the right hand on something the engine owns, such as a bottle; it turns with the hand. */
  setProp(object: THREE.Object3D | null): void {
    if (object === this.prop) return;
    this.prop?.removeFromParent();
    this.prop = object;
    if (!object) return;
    object.position.set(0, -0.222, 0.03);
    object.quaternion.identity();
    this.forearms[1].add(object);
  }

  get propHeld(): THREE.Object3D | null {
    return this.prop;
  }

  /** Blends in a swimming stroke; `phase` runs 0..1 through one stroke cycle, `roll` turns the shoulders about the spine. */
  setSwim(amount: number, style: SwimStyle = this.style, phase = this.swimPhase, roll = 0): void {
    if (![amount, phase, roll].every(Number.isFinite)) throw new Error('The swimming pose must be finite.');
    this.swim = THREE.MathUtils.clamp(amount, 0, 1);
    this.style = style;
    this.swimPhase = (phase % 1 + 1) % 1;
    this.swimRoll = roll;
  }

  /** Water depth over the soles while walking; slows the cadence and lifts the knees and hands. */
  setWade(depth: number): void {
    if (!Number.isFinite(depth)) throw new Error('The wading depth must be finite.');
    this.wade = THREE.MathUtils.clamp(depth, 0, 1.4);
  }

  /** Poses the body between two named poses; `mirror` swaps left and right for the other side of an animal or boat. */
  setAction(from: TravelerPose, to: TravelerPose, mix: number, weight: number, mirror = false): void {
    if (!Number.isFinite(mix) || !Number.isFinite(weight)) throw new Error('The action pose must be finite.');
    this.actionFrom = from;
    this.actionTo = to;
    this.actionMix = THREE.MathUtils.clamp(mix, 0, 1);
    this.actionWeight = THREE.MathUtils.clamp(weight, 0, 1);
    this.actionMirror = mirror;
  }

  clearAction(): void {
    this.actionWeight = 0;
  }

  /** Puts food or a cup in the right hand, or empties it. */
  setHeld(item: HeldItem | null): void {
    if (item === this.heldKind) return;
    this.releaseHeld();
    this.heldKind = item;
    this.heldConsume = 0;
    if (!item) return;
    const model = createHeldModel(item);
    model.group.position.set(0, -0.228, 0.036);
    this.heldParts = model.parts;
    this.heldFill = model.fill;
    this.forearms[1].add(model.group);
    this.heldGroup = model.group;
  }

  /** How much of the held food or tea is gone, 0..1. */
  setConsume(amount: number): void {
    if (!Number.isFinite(amount)) throw new Error('The eaten amount must be finite.');
    this.heldConsume = THREE.MathUtils.clamp(amount, 0, 1);
    if (this.heldFill && this.heldKind) showConsumed(this.heldKind, this.heldFill, this.heldConsume);
  }

  get held(): { item: HeldItem | null; consumed: number } {
    return { item: this.heldKind, consumed: this.heldConsume };
  }

  /** World position of a palm. Food and cups use the right hand. */
  handPosition(out: THREE.Vector3, hand: 'left' | 'right' = 'right'): THREE.Vector3 {
    const i = hand === 'left' ? 0 : 1;
    if (this.archery) return this.wrists[i].localToWorld(out.copy(i ? BOW_PINCH : BOW_GRIP));
    return this.forearms[i].localToWorld(out.set(0, -0.2, 0.05));
  }

  /** Soaks the clothes: legs from wading, everything from swimming. Colours darken and fabric turns glossy. */
  setWet(legs: number, body: number): void {
    if (!Number.isFinite(legs) || !Number.isFinite(body)) throw new Error('Wetness must be finite.');
    const high = Math.round(THREE.MathUtils.clamp(body, 0, 1) * 40) / 40;
    const low = Math.max(high, Math.round(THREE.MathUtils.clamp(legs, 0, 1) * 40) / 40);
    if (low !== this.wetLegs) this.soak(this.legCloth, this.wetLegs = low);
    if (high !== this.wetBody) this.soak(this.bodyCloth, this.wetBody = high);
  }

  get wetness(): { legs: number; body: number } {
    return { legs: this.wetLegs, body: this.wetBody };
  }

  /** Advances through the walk cycle; a footfall lands each time this passes a multiple of pi. */
  get stepPhase(): number {
    return this.phase;
  }

  private soak(materials: THREE.MeshStandardMaterial[], amount: number): void {
    for (const material of materials) {
      const dry = this.dry.get(material);
      if (!dry) continue;
      material.color.copy(dry.color).multiplyScalar(1 - dry.darken * amount);
      material.roughness = dry.roughness * (1 - 0.55 * amount);
    }
  }

  private releaseHeld(): void {
    if (!this.heldGroup) return;
    this.heldGroup.removeFromParent();
    for (const part of this.heldParts) {
      part.geometry.dispose();
      (part.material as THREE.Material).dispose();
    }
    this.heldParts = [];
    this.heldGroup = null;
    this.heldFill = null;
  }

  get pose() {
    return {
      position: this.group.position.toArray(), seated: this.seated, stride: this.stride,
      saddle: this.saddle, airborne: this.airborne, legSplay: this.legs.map(leg => leg.rotation.z),
      legs: this.legs.map(leg => leg.rotation.x), knees: this.knees.map(knee => knee.rotation.x),
      arms: this.arms.map(arm => arm.rotation.x), forearms: this.forearms.map(forearm => forearm.rotation.x),
      swim: this.swim, style: this.style, wade: this.wade, lean: this.torso.rotation.x, headPitch: this.head.rotation.x,
      action: this.actionWeight > 0 ? this.actionTo : null,
    };
  }

  /** Gives every outfit's woven cloth the linen weave, including outfits made later. */
  applyCloth(maps: MaterialMaps): void {
    this.clothMaps = maps;
    for (const outfit of this.outfits.values()) this.weave(outfit, maps);
    this.soak(this.legCloth, this.wetLegs);
    this.soak(this.bodyCloth, this.wetBody);
  }

  private weave(outfit: Outfit, maps: MaterialMaps): void {
    for (const material of outfit.fabric) {
      material.map = maps.color;
      if (maps.normal) {
        material.normalMap = maps.normal;
        material.normalScale.set(0.35, 0.35);
      } else {
        material.bumpMap = maps.height;
        material.bumpScale = 0.0018;
      }
      material.roughness = 0.92;
      const dry = this.dry.get(material);
      if (dry) dry.roughness = 0.92;
      material.envMapIntensity = 0.85;
      material.needsUpdate = true;
    }
  }

  get seatedAmount(): number {
    return this.seated;
  }

  update(dt: number, moving: number, running: boolean, time: number, climbing = 0, distance?: number): void {
    const cadence = 1 / (1 + 2.5 * this.wade * this.wade);
    const free = (1 - this.seated) * (1 - this.saddle) * (1 - this.airborne) * (1 - this.swim) * (1 - this.rigWeight);
    this.stride = THREE.MathUtils.damp(this.stride, moving * free, moving ? 14 : 18, dt);
    this.runBlend = THREE.MathUtils.damp(this.runBlend, running ? 1 : 0, 9, dt);
    const run = this.runBlend;
    const cycle = 2.42 + 1.48 * run;
    this.phase += (distance === undefined ? dt * (7.5 + 3.5 * run) * moving : distance * Math.PI * 2 / cycle) * free * cadence;
    this.poseBody(dt, running, time, climbing, cycle, this.stride * free);
  }

  private poseBody(dt: number, running: boolean, time: number, climbing: number, cycle: number, weight: number,
    support?: (forward: number) => number) {
    this.archery = false;
    const run = this.runBlend;
    const step = Math.sin(this.phase);
    const sway = Math.sin(this.phase - 0.18) * weight;
    const twist = Math.cos(this.phase) * weight;
    const hip = weight * ((support ? -0.106 : -0.068) - run * 0.034 - Math.cos(this.phase * 2 - run * 2.3) * (0.025 + 0.026 * run));
    const shift = -sway * (0.024 - run * 0.013);
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const u = (this.phase / (2 * Math.PI) + 0.5 * i) % 1;
      // Move the planted ankle back as far as the root travels, then lift the
      // heel, fold the shin and swing the foot forward under the hip.
      const stance = (0.74 + run * 0.1) / cycle;
      const lift = Math.max(0, (u - stance) / (1 - stance));
      const arc = Math.sin(lift * Math.PI);
      const roll = -0.19 * (1 - smooth(0, 0.075, u)) + (0.55 + run * 0.42) * smooth(stance - 0.12, stance + 0.09, u)
        * (1 - smooth(0.63, 0.98, u)) - 0.19 * smooth(0.81, 1, u);
      const travel = (stance * 0.5 - Math.min(u, stance)) * cycle + smooth(0.08, 0.89, lift) * stance * cycle;
      const pelvis = 0.82 + hip + side * sway * 0.012;
      const hipZ = -side * twist * 0.018;
      // Match ground speed before touchdown rather than snapping to a stop on contact.
      const foot = THREE.MathUtils.lerp(travel - arc * (0.075 + run * 0.11),
        (stance * 0.5 + 1 - u) * cycle, smooth(0.94, 1, u));
      const reach = foot - hipZ;
      let rotation = roll * weight;
      let ankleUp = ANKLE_HEIGHT * Math.cos(rotation) + (rotation > 0 ? 0.15 : -0.066) * Math.sin(rotation);
      if (support && weight > 0) {
        const slope = (support(foot + 0.15) - support(foot - 0.066)) / 0.216;
        rotation -= Math.atan(slope) * weight;
        const sin = Math.sin(rotation), cos = Math.cos(rotation);
        const center = foot - ANKLE_HEIGHT * sin;
        // The two planks meet at the bow. The heel and toe can be on different slopes.
        ankleUp = ANKLE_HEIGHT * cos + Math.max(support(center), support(center + 0.15 * cos) + 0.15 * sin,
          support(center - 0.066 * cos) - 0.066 * sin) - this.group.position.y;
      }
      const down = pelvis - ankleUp - arc * weight * (0.112 + run * 0.18 + Math.max(0, climbing) * 0.13);
      const bend = kneeBend(down ** 2 + reach ** 2);
      const swing = -Math.atan2(reach, down) - Math.atan2(SHIN * Math.sin(bend), THIGH + SHIN * Math.cos(bend));
      this.legs[i].rotation.x = THREE.MathUtils.lerp(swing * weight, -Math.PI / 2 + 0.04, this.seated);
      this.knees[i].rotation.x = THREE.MathUtils.lerp(bend * weight, Math.PI / 2 - 0.04, this.seated);
      this.ankles[i].rotation.set((rotation - (swing + bend) * weight) * (1 - this.actionWeight), 0, 0);
      const arm = -side * Math.cos(this.phase - 0.24);
      this.arms[i].rotation.x = THREE.MathUtils.lerp((arm * (0.39 + run * 0.36) + 0.09 + run * 0.28) * weight, -0.55, this.seated);
      this.forearms[i].rotation.x = THREE.MathUtils.lerp(-0.13 - weight * (0.24 + run * 0.76 - arm * 0.17), -0.6, this.seated);
      this.wrists[i].rotation.set(-side * Math.sin(this.phase - 0.7) * weight * 0.14, 0, -side * weight * 0.085);
      this.legs[i].rotation.z = (i === 0 ? -1 : 1) * 0.62 * this.saddle;
      this.legs[i].rotation.x = THREE.MathUtils.lerp(this.legs[i].rotation.x, -0.30, this.saddle);
      this.knees[i].rotation.x = THREE.MathUtils.lerp(this.knees[i].rotation.x, 0.65, this.saddle);
      this.arms[i].rotation.x = THREE.MathUtils.lerp(this.arms[i].rotation.x, -1.05, this.saddle);
      this.forearms[i].rotation.x = THREE.MathUtils.lerp(this.forearms[i].rotation.x, -0.65, this.saddle);
      if (this.airborne) {
        this.legs[i].rotation.x = this.rising ? i === 0 ? -0.48 : -0.18 : -0.10;
        this.knees[i].rotation.x = this.rising ? i === 0 ? 0.82 : 0.50 : 0.26;
        this.arms[i].rotation.x = this.rising ? -0.65 : 0.15;
        this.forearms[i].rotation.x = -0.4;
      }
      this.arms[i].rotation.z = (i === 0 ? -1 : 1) * 0.09;
      this.arms[i].rotation.y = 0;
      this.legs[i].position.set(side * 0.092 + shift, pelvis, hipZ);
    }
    this.torso.position.set(shift, 0.81 + hip + Math.sin(time * 1.8) * 0.004, 0);
    this.torso.rotation.z = -sway * 0.035;
    this.torso.rotation.x = THREE.MathUtils.damp(this.torso.rotation.x, weight * (0.06 + 0.14 * run + climbing * 0.13), 9, dt);
    this.torso.rotation.y = -twist * (0.105 + 0.07 * run);
    // Fold long coat tails onto a seat instead of letting them hang through the cushion.
    this.skirt.scale.x = 1 + 0.55 * this.saddle + 0.3 * this.seated;
    this.skirt.scale.y = 1 - 0.79 * this.seated;
    this.skirt.scale.z = 1 - 0.14 * this.seated + 0.12 * this.stride * (running ? 1 : 0.4);
    // Sitting down, a scabbard swings back along the bench or the saddle instead of through it.
    this.pack.rotation.x = this.packSwing * Math.max(this.seated, this.saddle * 0.6);
    this.head.rotation.set(-this.torso.rotation.x * 0.72, Math.sin(time * 0.48) * 0.065 * (1 - this.stride) - this.torso.rotation.y * 0.8,
      -this.torso.rotation.z * 0.72);
    if (this.wade > 0.02) this.applyWade(step);
    if (this.swim > 0) this.applySwim(dt);
    if (this.actionWeight > 0) this.applyAction();
    else this.heldTilt = 0;
    if (this.rig && this.rigWeight > 0) this.applyRig(this.rig, this.rigWeight);
    if (this.heldGroup) this.orientHeld();
  }

  private applyRig(pose: RigPose, w: number): void {
    for (let i = 0; i < 2; i++) {
      const arm = this.arms[i].rotation;
      arm.x += wrapAngle(pose.armX[i] - arm.x) * w;
      arm.y += (pose.armY[i] - arm.y) * w;
      arm.z += (pose.armZ[i] - arm.z) * w;
      this.forearms[i].rotation.x += (pose.forearm[i] - this.forearms[i].rotation.x) * w;
      const leg = this.legs[i];
      leg.rotation.x += wrapAngle(pose.legX[i] - leg.rotation.x) * w;
      leg.rotation.z += (pose.legZ[i] - leg.rotation.z) * w;
      leg.position.y += (0.82 - leg.position.y) * w;
      this.knees[i].rotation.x += (pose.knee[i] - this.knees[i].rotation.x) * w;
    }
    const torso = this.torso;
    torso.rotation.x += (pose.lean - torso.rotation.x) * w;
    torso.rotation.y += ((pose.twist ?? 0) - torso.rotation.y) * w;
    torso.rotation.z *= 1 - w;
    torso.position.y += (0.81 - torso.position.y) * w;
    this.head.rotation.x += (pose.headX - this.head.rotation.x) * w;
  }

  private applyWade(step: number): void {
    const high = smooth(0.1, 0.7, this.wade);
    const hands = smooth(0.45, 0.95, this.wade);
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const swing = Math.max(0, i === 0 ? -step : step) * this.stride * high;
      // Each foot is lifted clear and the thigh drives through the water.
      this.knees[i].rotation.x += swing * 0.85;
      this.legs[i].rotation.x -= swing * 0.3;
      // Hands rise away from the water as it climbs to the waist.
      this.arms[i].rotation.z = side * (0.09 + 0.55 * hands);
      this.arms[i].rotation.x = THREE.MathUtils.lerp(this.arms[i].rotation.x, -0.3, hands);
      this.forearms[i].rotation.x = THREE.MathUtils.lerp(this.forearms[i].rotation.x, -0.95, hands);
    }
    this.torso.rotation.z += step * this.stride * 0.05 * high;
  }

  private applySwim(dt: number): void {
    const settle = 1 - Math.exp(-5 * dt);
    const styles = this.styles;
    styles.breast += ((this.style === 'breast' ? 1 : 0) - styles.breast) * settle;
    styles.crawl += ((this.style === 'crawl' ? 1 : 0) - styles.crawl) * settle;
    styles.tread += ((this.style === 'tread' ? 1 : 0) - styles.tread) * settle;
    const total = styles.breast + styles.crawl + styles.tread || 1;
    const breast = styles.breast / total;
    const crawl = styles.crawl / total;
    const tread = styles.tread / total;
    const phase = this.swimPhase;
    const w = this.swim;
    const cycle = phase * Math.PI * 2;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const breastArm = track(BREAST_ARMS, phase, 1);
      let armX = breast * breastArm + tread * (breastArm + wrapAngle(-0.75 + 0.1 * Math.sin(cycle) - breastArm));
      let armZ = breast * track(BREAST_ARMS, phase, 2) + tread * 0.7;
      let forearm = breast * track(BREAST_ARMS, phase, 3) - tread;
      // Legs trail a little below the torso, as a recreational swimmer's do, so the kick stays under the surface.
      let legX = breast * (track(BREAST_LEGS, phase, 1) - 0.24) - tread * 1.05;
      let legZ = breast * track(BREAST_LEGS, phase, 2) + tread * 0.42;
      let knee = breast * track(BREAST_LEGS, phase, 3) + tread * (1.35 + 0.35 * Math.sin(cycle + (side < 0 ? 0 : Math.PI)));
      if (crawl > 0) {
        // Arms alternate half a cycle apart; the legs flutter six beats per cycle.
        const t = (phase + (side < 0 ? 0 : 0.5)) % 1;
        armX += crawl * (breastArm + wrapAngle(track(CRAWL_ARM, t, 1) - breastArm));
        armZ += crawl * track(CRAWL_ARM, t, 2);
        forearm += crawl * track(CRAWL_ARM, t, 3);
        const beat = cycle * 3 + (side < 0 ? 0 : Math.PI);
        legX += crawl * (-0.17 + 0.2 * Math.sin(beat));
        legZ += crawl * 0.04;
        knee += crawl * (0.12 + 0.22 * Math.max(0, Math.sin(beat + 0.9)));
      }
      const arm = this.arms[i];
      arm.rotation.x += wrapAngle(armX - arm.rotation.x) * w;
      arm.rotation.z += (side * armZ - arm.rotation.z) * w;
      arm.rotation.y += (side * tread * 0.5 * Math.sin(cycle) - arm.rotation.y) * w;
      this.forearms[i].rotation.x += (forearm - this.forearms[i].rotation.x) * w;
      this.legs[i].rotation.x += (legX - this.legs[i].rotation.x) * w;
      this.legs[i].rotation.z += (side * legZ - this.legs[i].rotation.z) * w;
      this.knees[i].rotation.x += (Math.max(0, knee) - this.knees[i].rotation.x) * w;
    }
    const headX = breast * track(BREAST_LEGS, phase, 4) - crawl * 0.25 - tread * 0.12;
    this.head.rotation.x += (headX - this.head.rotation.x) * w;
    // Shoulders roll about the spine in crawl and the face turns out on the high side to breathe.
    this.head.rotation.y += (this.swimRoll * 1.6 - this.head.rotation.y) * w * crawl;
    this.torso.rotation.y = this.swimRoll * w;
    this.torso.rotation.z *= 1 - w;
    this.torso.rotation.x *= 1 - w;
  }

  private applyAction(): void {
    const from = POSES[this.actionFrom];
    const to = POSES[this.actionTo];
    const mix = this.actionMix * this.actionMix * (3 - 2 * this.actionMix);
    const w = this.actionWeight;
    const mirror = this.actionMirror;
    const joined = w * ((this.actionFrom === 'darshan' ? 1 - mix : 0) + (this.actionTo === 'darshan' ? mix : 0));
    for (let i = 0; i < 2; i++) {
      const j = mirror ? 1 - i : i;
      const sign = mirror ? -1 : 1;
      const arm = this.arms[i];
      arm.rotation.x = blendPose(arm.rotation.x, from.armX, to.armX, j, 1, mix, w, true);
      arm.rotation.y = blendPose(arm.rotation.y, from.armY, to.armY, j, sign, mix, w);
      arm.rotation.z = blendPose(arm.rotation.z, from.armZ, to.armZ, j, sign, mix, w);
      this.forearms[i].rotation.x = blendPose(this.forearms[i].rotation.x, from.forearm, to.forearm, j, 1, mix, w);
      if (joined) {
        const turn = (i ? 1 : -1) * joined;
        this.wrists[i].rotation.set(-0.369 * joined, -0.65 * turn, 0.517 * turn);
      }
      this.legs[i].rotation.x = blendPose(this.legs[i].rotation.x, from.legX, to.legX, j, 1, mix, w);
      this.legs[i].rotation.z = blendPose(this.legs[i].rotation.z, from.legZ, to.legZ, j, sign, mix, w);
      this.knees[i].rotation.x = blendPose(this.knees[i].rotation.x, from.knee, to.knee, j, 1, mix, w);
    }
    const lean = this.torso.rotation.x;
    this.torso.rotation.x = lean + ((from.lean ?? lean) + ((to.lean ?? lean) - (from.lean ?? lean)) * mix - lean) * w;
    const look = this.head.rotation.x;
    this.head.rotation.x = look + ((from.headX ?? look) + ((to.headX ?? look) - (from.headX ?? look)) * mix - look) * w;
    // Bent hips and knees lower the pelvis so planted feet stay on the ground.
    const drop = ((from.drop ?? 0) + ((to.drop ?? 0) - (from.drop ?? 0)) * mix) * w;
    this.torso.position.y -= drop;
    this.legs[0].position.y = this.legs[1].position.y = 0.82 - drop;
    if (this.actionFrom === 'surf') this.plantOnCarpet(w);
    else if (this.actionTo === 'surf') this.plantOnCarpet(w * mix);
    const tilt = (this.actionFrom === 'sip' ? 1 - mix : this.actionFrom === 'bite' ? (1 - mix) * 0.3 : 0)
      + (this.actionTo === 'sip' ? mix : this.actionTo === 'bite' ? mix * 0.3 : 0);
    this.heldTilt = Math.min(1, tilt) * w * 1.05;
  }

  /** Keep the staggered stance fixed on the deck while the knees absorb a hit. */
  private plantOnCarpet(weight: number): void {
    const across = 0.095, forward = 0.15;
    const down = this.legs[0].position.y + FOOT_OFFSET - ANKLE_HEIGHT;
    const bend = kneeBend(down ** 2 + across ** 2 + forward ** 2);
    const length = THIGH + SHIN * Math.cos(bend);
    const splay = Math.asin(across / length);
    const flex = Math.atan2(SHIN * Math.sin(bend), length * Math.cos(splay));
    const stagger = Math.atan2(forward, down);
    for (let i = 0; i < 2; i++) {
      const sign = i === 0 ? -1 : 1;
      const leg = this.legs[i], knee = this.knees[i];
      leg.rotation.x = THREE.MathUtils.lerp(leg.rotation.x, sign * stagger - flex, weight);
      leg.rotation.z = THREE.MathUtils.lerp(leg.rotation.z, sign * splay, weight);
      knee.rotation.x = THREE.MathUtils.lerp(knee.rotation.x, bend, weight);
      this.ankles[i].quaternion.slerp(this.qa.copy(leg.quaternion).multiply(knee.quaternion).invert(), weight);
    }
  }

  /** Keeps a cup upright in the hand whatever the arm does, tipping it to the lips while sipping. */
  private orientHeld(): void {
    this.qa.setFromEuler(this.torso.rotation);
    this.qa.multiply(this.qb.setFromEuler(this.arms[1].rotation));
    this.qa.multiply(this.qb.setFromEuler(this.forearms[1].rotation)).invert();
    this.heldGroup!.quaternion.copy(this.qa).multiply(this.qb.setFromAxisAngle(X_AXIS, -this.heldTilt));
  }

  dispose(): void {
    this.releaseHeld();
    this.adi?.dispose();
    this.geometries.forEach(g => g.dispose());
    this.materials.forEach(m => m.dispose());
  }
}
