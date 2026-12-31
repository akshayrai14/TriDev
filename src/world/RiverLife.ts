import * as THREE from 'three';
import type { Ghat } from '../data/ghats';
import type { GhatId } from '../data/ghats';
import { BoatmanLibrary } from './Boatman';
import { GeometryBatch, mergeRigidMeshes, WorldAssets } from './geometry';
import { blocksBody, ghatCenter, groundAt, insideSolid, RIVER_EDGE, shoreX } from './ghatMath';
import type { Solid } from './ghatMath';
import { seededRandom } from './math';
import type { TempleSite } from './Temple';
import { WaveField, windAt } from './waterMath';
import type { BathingArea } from './boatMath';
import { CHAI_STALL, STALL_OFFERS, serveMotion } from './stallMath';
import type { ServeMotion, StallOffer } from './stallMath';
import { GhatDog, Passerby } from './Promenade';
import { BOATYARD } from './RajghatBank';

type Activity = 'bathing' | 'kite' | 'worship' | 'seated' | 'chai' | 'watching' | 'vendor';
type PersonStyle = 'male' | 'female' | 'child';
type Pose = 'standing' | 'walking' | 'bench' | 'crossed';
const poseOf = (activity: Activity): Pose => activity === 'chai' ? 'crossed' : activity === 'seated' ? 'bench'
  : activity === 'watching' ? 'walking' : 'standing';
interface Rig {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  arms: THREE.Group[];
  forearms: THREE.Group[];
  hands: THREE.Group[];
  thighs: THREE.Group[];
  calves: THREE.Group[];
  eyes: THREE.Object3D[];
}
interface Actor {
  root: THREE.Group;
  low: THREE.Group;
  rig: Rig | null;
  activity: Activity;
  style: PersonStyle;
  color: string;
  x: number;
  y: number;
  z: number;
  phase: number;
  lamp: THREE.Group | null;
  kite: THREE.Group | null;
  string: THREE.Line | null;
  chai: Chaiwala | null;
  moving: Passerby | null;
  coil?: THREE.Group;
  distance: number;
}
/** A chaiwala's kettle and the points he works between, in his own frame: +z out across the counter, +x to his right. */
interface Chaiwala {
  kettle: THREE.Group;
  /** The kettle's handle as it sits on the stove, spout turned to his right. */
  rest: THREE.Vector3;
  /** His right hand resting on his knee. */
  knee: THREE.Vector3;
  /** Just behind the rim of the kulhad he fills, so the stream falls into it. */
  rim: THREE.Vector3;
  /** Where he sets down a leaf plate. */
  plate: THREE.Vector3;
  offer: StallOffer | null;
  /** Seconds into the order; negative while the traveler is still walking over. */
  time: number;
  motion: ServeMotion;
  /** Where the stream leaves the spout, in world space, while `pouring`. */
  spout: THREE.Vector3;
  pouring: boolean;
  look: number;
  clock: number;
}
interface LifeChunk {
  root: THREE.Group;
  actors: Actor[];
  temples: TempleSite[];
  water: BathingArea | null;
  waterFence: THREE.Group | null;
  chaiwala: Actor | null;
  solids: readonly Solid[];
  bank?: readonly Solid[];
  dog: GhatDog | null;
}

const DETAILED_ACTORS = 5;
const VENDOR_SCALE = 0.95;
const UPPER_ARM = 0.32;
const FOREARM = 0.295;
const DOWN = new THREE.Vector3(0, -1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
/** The kettle is built around the middle of its handle, spout along +z. */
const KETTLE_BODY = new THREE.Vector3(0, -0.05, 0.28);
const KETTLE_TIP = new THREE.Vector3(0, 0.09, 0.55);
/** How far the kettle is tipped, and how high over the cup the stream starts, in metres. */
const POUR_TILT = 0.75;
const POUR_HEIGHT = 0.38;
/** The right elbow drops outward and a little back, in the torso's frame. */
const RIGHT_ELBOW = new THREE.Vector3(0.7, -0.7, -0.15);
const LEFT_ELBOW = new THREE.Vector3(-0.7, -0.7, -0.15);

export class RiverLife {
  private chunks = new Map<GhatId, LifeChunk>();
  private parked = new Map<GhatId, LifeChunk>();
  private templates = new Map<string, THREE.Group>();
  private lowTemplates = new Map<string, THREE.Group>();
  private shapes = new Map<string, THREE.CapsuleGeometry>();
  private hand = new THREE.Vector3();
  private toCamera = new THREE.Vector3();
  private cameraDirection = new THREE.Vector3();
  private point = new THREE.Vector3();
  private nearest: Actor[] = [];
  private nearestDistance: number[] = [];
  private wind = { x: 0, z: 0 };
  private target = new THREE.Vector3();
  private grip = new THREE.Vector3();
  private tip = new THREE.Vector3();
  private shin = new THREE.Vector3();
  private turn = new THREE.Quaternion();
  private ikLocal = new THREE.Vector3();
  private ikDirection = new THREE.Vector3();
  private ikHint = new THREE.Vector3();
  private ikElbow = new THREE.Vector3();
  private ikWrist = new THREE.Vector3();
  private ikAxis = new THREE.Vector3();
  private ikMatrix = new THREE.Matrix4();
  private clock = 0;

  constructor(private assets: WorldAssets, private people: BoatmanLibrary, private seed: number) {}

  /**
   * Returns the group holding the animated people, which must keep updating its matrices.
   * The stall position anchors its shopkeeper or the chaiwala and his serving rig.
   */
  populate(ghat: Ghat, parent: THREE.Group, temples: TempleSite[], solids: Solid[],
    stall: { position: THREE.Vector3; chai: boolean } | null, hasDog: boolean, bank?: Solid[]): THREE.Group | null {
    if (ghat.quiet) return null;
    const root = new THREE.Group();
    root.name = `Daily life at ${ghat.name}`;
    parent.add(root);
    const chunk: LifeChunk = { root, actors: [], temples, water: null, waterFence: null, chaiwala: null, solids, bank, dog: null };
    this.chunks.set(ghat.id, chunk);
    const random = seededRandom(this.seed + ghat.index * 7919);
    const center = ghatCenter(ghat);
    const palette = ['#a45e4c', '#657f86', '#9a7290', '#b7954e', '#748d6c', '#b77f58'];
    const add = (activity: Activity, style: PersonStyle, color: string, x: number, y: number, z: number, yaw: number, scale = 1) => {
      const actorRoot = new THREE.Group();
      actorRoot.name = `${style} - ${activity}`;
      actorRoot.position.set(x, y, z - center);
      actorRoot.rotation.y = yaw;
      actorRoot.scale.setScalar(scale);
      root.add(actorRoot);
      const low = this.lowPerson(style, color, activity).clone(true);
      actorRoot.add(low);
      const actor: Actor = {
        root: actorRoot, low, rig: null, activity, style, color, x, y, z,
        phase: random() * 15, lamp: null, kite: null, string: null, chai: null, moving: null, distance: Infinity,
      };
      chunk.actors.push(actor);
      return actor;
    };
    for (const site of temples) {
      const x = site.x + 0.38 * site.scale;
      const z = site.z - 0.72 * site.scale;
      const priest = add('worship', 'male', '#e3d6b8', x, site.y + 0.018, z, -Math.PI / 2, 0.96);
      priest.lamp = this.lamp();
      priest.root.add(priest.lamp);
      solids.push({ minX: x - 0.22, maxX: x + 0.22, minZ: z - 0.24, maxZ: z + 0.24, minY: site.y, maxY: site.y + 1.7 });
      if (random() < 0.58) {
        const px = site.entryX + 0.8;
        const pz = site.z + 3.7;
        const py = groundAt(px, pz);
        const bench = new GeometryBatch(this.assets);
        bench.box(this.assets.material('#b6a17e', 'stone'), px, py + 0.19, pz - center, 0.77, 0.38, 1.8);
        bench.finish(root);
        const count = random() < 0.35 ? 2 : 1;
        for (let i = 0; i < count; i++) add('seated', i ? 'female' : 'male', palette[Math.floor(random() * palette.length)],
          px, py - 0.35, pz + (i ? 0.46 : -0.37), Math.PI / 2, 0.94);
        solids.push({ minX: px - 0.43, maxX: px + 0.43, minZ: pz - 1, maxZ: pz + 1, minY: py, maxY: py + 1.5 });
      }
    }
    if (ghat.appearance.plan !== 'fort') {
      const lively = ['assi', 'kedar', 'dashashwamedh', 'ram', 'durga'].includes(ghat.id);
      const bathers = lively ? 4 + Number(random() > 0.65) : random() < 0.52 ? 1 + Math.floor(random() * 3) : 0;
      const positions: THREE.Vector2[] = [];
      for (let attempt = 0; attempt < 40 && positions.length < bathers; attempt++) {
        // Keep the motor launch's landing at Namo clear of the bathing rope.
        const z = center + (ghat.id === 'raj' ? 4.2 : -4.6) + random() * 6.4;
        const x = shoreX(z) + RIVER_EDGE + 0.6 + random() * 1.3;
        const position = new THREE.Vector2(x, z);
        if (positions.some(other => other.distanceTo(position) < 0.9)) continue;
        const i = positions.length;
        positions.push(position);
        const style = i === 0 ? 'female' : i === 1 ? 'male' : random() < 0.52 ? 'female' : 'male';
        add('bathing', style, palette[Math.floor(random() * palette.length)], x, -0.78, z, Math.PI / 2 + (random() - 0.5) * 0.8, 0.95 + random() * 0.08);
      }
      if (positions.length) {
        const minX = Math.min(...positions.map(point => point.x));
        const maxX = Math.max(...positions.map(point => point.x));
        const minZ = Math.min(...positions.map(point => point.y));
        const maxZ = Math.max(...positions.map(point => point.y));
        const beam = maxX - minX + 0.95;
        chunk.water = {
          id: ghat.id, x: (minX + maxX) / 2, z: (minZ + maxZ) / 2,
          length: maxZ - minZ + beam + 0.7, beam,
          bathers: positions.map(({ x, y }) => ({ x, z: y })),
        };
        const boundary = new GeometryBatch(this.assets);
        const outerX = chunk.water.x + beam * 0.5;
        const half = chunk.water.length / 2;
        const rope = this.assets.material('#bbac83');
        boundary.line(rope, new THREE.Vector3(outerX, 0.035, chunk.water.z - center - half),
          new THREE.Vector3(outerX, 0.035, chunk.water.z - center + half), 0.015);
        for (let i = 0; i < 6; i++) {
          const z = chunk.water.z - center - half + i * chunk.water.length / 5;
          boundary.ball(this.assets.material('#c7984e'), outerX, 0.03, z, 0.09, 0.07, 0.09);
          boundary.cylinder(this.assets.material('#e0d7b8'), outerX, 0.054, z, 0.078, 0.035);
        }
        chunk.waterFence = new THREE.Group();
        boundary.finish(chunk.waterFence, false);
        root.add(chunk.waterFence);
      }
      if (ghat.id === 'assi' || random() < 0.19) {
        const z = center + 8 + random() * 2;
        const x = shoreX(z) + Math.max(ghat.appearance.walkFrom + 1.1, -4.3);
        const child = add('kite', 'child', palette[Math.floor(random() * palette.length)], x, groundAt(x, z) + 0.014, z, Math.PI / 2, 0.71);
        child.kite = this.makeKite(palette[Math.floor(random() * palette.length)]);
        root.add(child.kite);
        const geometry = this.assets.own(new THREE.BufferGeometry());
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(28 * 3), 3).setUsage(THREE.DynamicDrawUsage));
        const material = new THREE.LineBasicMaterial({ color: '#7c785c', transparent: true, opacity: 0.58 });
        this.assets.materials.add(material);
        child.string = new THREE.Line(geometry, material);
        child.string.frustumCulled = false;
        root.add(child.string);
        solids.push({ minX: x - 0.19, maxX: x + 0.19, minZ: z - 0.18, maxZ: z + 0.18, minY: child.y, maxY: child.y + 1.35 });
      }
    }
    // Added last, so the seeded placement of everyone else is unchanged.
    if (stall?.chai) {
      const chaiStall = stall.position;
      // Cross-legged on the gaddi at the front of his counter, facing the river.
      const { seat, stove, counter, plate, top } = CHAI_STALL;
      const rootY = top + 0.06 + 0.09 - 0.84 * VENDOR_SCALE;
      const vendor = add('chai', 'male', '#b0553a', chaiStall.x + seat.x, chaiStall.y + rootY, chaiStall.z + seat.z, Math.PI / 2, VENDOR_SCALE);
      const local = (x: number, y: number, z: number) =>
        new THREE.Vector3(seat.z - z, y - rootY, x - seat.x).divideScalar(VENDOR_SCALE);
      // The kettle's body sits in the stove's ring with its handle towards him.
      const rest = local(stove.x + 0.02, top + 0.16 + 0.13 * VENDOR_SCALE, stove.z)
        .sub(KETTLE_BODY.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, Math.PI / 2));
      const kettle = this.kettle();
      kettle.rotation.order = 'YXZ';
      kettle.position.copy(rest);
      kettle.rotation.set(0, Math.PI / 2, 0);
      vendor.root.add(kettle);
      vendor.chai = {
        kettle, rest, knee: new THREE.Vector3(0.34, 0.93, 0.28),
        rim: local(counter.x - 0.05, top + 0.1, counter.z), plate: local(plate.x, top + 0.05, plate.z),
        offer: null, time: -1, motion: serveMotion(-1, STALL_OFFERS.kulhad, { reach: 0, lift: 0, tilt: 0, pull: 0, flowing: false, offer: 0 }),
        spout: new THREE.Vector3(), pouring: false, look: 0, clock: 0,
      };
      chunk.chaiwala = vendor;
    } else if (stall) {
      const { x, y, z } = stall.position;
      add('vendor', 'male', '#e0cfa6', x - 1.08, y, z - 0.3, Math.PI / 2, 0.91);
      solids.push({ minX: x - 1.32, maxX: x - 0.84, minY: y, maxY: y + 1.65, minZ: z - 0.54, maxZ: z - 0.06 });
    }
    const clear = ({ x, y, z, solid }: Passerby, obstacles = solids) => !obstacles.some(s =>
      insideSolid(x, z, s, solid.maxX - x) && blocksBody(s, y, solid.maxY - y));
    if (hasDog) {
      for (const offset of [-1.5, 1.5, -4.5, 3.5]) {
        const z = center + offset;
        const x = shoreX(z) + Math.min(1.5, ghat.appearance.walkTo - 0.5);
        const dog = new Passerby(x, z, 0, true, ghat.index * 713 + 37);
        if (!clear(dog)) continue;
        chunk.dog = new GhatDog(this.assets, dog);
        root.add(chunk.dog.root);
        chunk.dog.pose(0, center, parent.position);
        solids.push(dog.solid);
        break;
      }
    }
    const walker = (i: number, x: number, z: number, yaw: number, obstacles: Solid[]) => {
      const body = new Passerby(x, z, yaw, false, 691 + ghat.index * 131 + i);
      if (!clear(body, obstacles)) return;
      const actor = add('watching', i % 3 === 1 ? 'female' : 'male', palette[i % palette.length], x, body.y, z, body.yaw, 0.94);
      actor.moving = body;
      if (body.onSand && i % 3 === 0) {
        actor.coil = this.mooringLine();
        actor.coil.visible = false;
        actor.root.add(actor.coil);
      }
      obstacles.push(body.solid);
    };
    const crowd = ghat.style === 'aarti';
    const walkers = crowd ? 9 : ghat.appearance.plan !== 'fort' && ghat.appearance.walkTo >= 3 && ghat.index % 3 === 0 ? 1 : 0;
    for (let i = 0; i < walkers; i++) {
      const z = center + (crowd ? -11.5 + Math.floor(i / 3) * 7 : -6.2);
      const x = shoreX(z) + (crowd ? 3.8 + i % 3 * 2 : 2.3);
      walker(i, x, z, 0.5 + i * 0.3, solids);
    }
    if (bank) {
      const crew = [[-3.8, -1.9], [0.9, -10.2], [4.2, -10.9], [5, 6.9], [6.6, 3.2], [1.1, 14.7]];
      for (const [i, [dx, dz]] of crew.entries())
        walker(i + 12, BOATYARD.x + dx, BOATYARD.z + dz, Math.atan2(-dx, -dz), bank);
    }
    return root;
  }

  /** Takes a ghat's people out of the simulation while its chunk is cached off-scene. */
  park(id: GhatId): void {
    const chunk = this.chunks.get(id);
    if (!chunk) return;
    this.chunks.delete(id);
    this.parked.set(id, chunk);
  }

  resume(id: GhatId): void {
    const chunk = this.parked.get(id);
    if (!chunk) return;
    this.parked.delete(id);
    this.chunks.set(id, chunk);
  }

  remove(id: GhatId): void {
    const chunk = this.chunks.get(id) ?? this.parked.get(id);
    if (chunk) {
      for (const actor of chunk.actors) {
        if (actor.string) {
          actor.string.geometry.dispose();
          this.assets.geometries.delete(actor.string.geometry);
          if (actor.string.material instanceof THREE.Material) {
            actor.string.material.dispose();
            this.assets.materials.delete(actor.string.material);
          }
        }
      }
    }
    this.chunks.delete(id);
    this.parked.delete(id);
  }

  get waterAreas(): BathingArea[] {
    return [...this.chunks.values()].flatMap(chunk => chunk.water ? [chunk.water] : []);
  }

  /** Tells a ghat's chaiwala about the traveler's order, `time` seconds in (-1 while they walk over), or null for none. */
  serve(id: GhatId, offer: StallOffer | null, time = -1): void {
    const chai = (this.chunks.get(id) ?? this.parked.get(id))?.chaiwala?.chai;
    if (!chai) return;
    chai.offer = offer;
    chai.time = offer ? time : -1;
  }

  /** Where the stream of chai leaves the kettle this frame, if the chaiwala is pouring. */
  spout(id: GhatId, out: THREE.Vector3): boolean {
    const chai = this.chunks.get(id)?.chaiwala?.chai;
    if (!chai?.pouring) return false;
    out.copy(chai.spout);
    return true;
  }

  update(time: number, player: THREE.Vector3, camera: THREE.Camera, waves: WaveField, bikes: readonly Solid[]): void {
    const dt = THREE.MathUtils.clamp(time - this.clock, 0, 0.05);
    this.clock = time;
    camera.getWorldDirection(this.cameraDirection);
    // The five nearest people get the articulated rig. Ties keep
    // their original order, matching a stable sort by distance.
    const nearest = this.nearest;
    const distances = this.nearestDistance;
    nearest.length = 0;
    distances.length = 0;
    for (const chunk of this.chunks.values()) {
      for (const actor of chunk.actors) {
        actor.distance = Math.hypot(actor.x - player.x, actor.z - player.z);
        // During the repair-slip cutaway the driver is still on the starting grid.
        if (actor.moving?.onSand) actor.distance = Math.min(actor.distance,
          Math.hypot(actor.x - camera.position.x, actor.z - camera.position.z));
        // A chaiwala making the traveler's order always has his hands.
        const distance = actor.chai?.offer ? 0 : actor.distance;
        if (distance >= (actor.moving?.onSand ? 26 : 17)) continue;
        let at = nearest.length;
        while (at > 0 && distances[at - 1] > distance) at--;
        if (at >= DETAILED_ACTORS) continue;
        for (let i = Math.min(nearest.length, DETAILED_ACTORS - 1); i > at; i--) {
          nearest[i] = nearest[i - 1];
          distances[i] = distances[i - 1];
        }
        nearest[at] = actor;
        distances[at] = distance;
      }
    }
    for (const chunk of this.chunks.values()) {
      const center = chunk.root.parent?.position.z ?? 0;
      if (chunk.dog) {
        const { body, root } = chunk.dog;
        root.visible = Math.hypot(body.x - player.x, body.z - player.z) < 45;
        if (root.visible) {
          body.advance(dt, player, chunk.solids, bikes);
          chunk.dog.pose(time, center, player);
        }
      }
      if (chunk.water && chunk.waterFence) chunk.waterFence.position.y = waves.height(chunk.water.x, chunk.water.z);
      for (const actor of chunk.actors) {
        const distance = actor.distance;
        const walker = actor.moving;
        if (walker && distance < 35) {
          walker.advance(dt, player, walker.onSand && chunk.bank ? chunk.bank : chunk.solids, bikes);
          actor.x = walker.x;
          actor.y = walker.y;
          actor.z = walker.z;
          actor.root.position.set(actor.x, actor.y, actor.z - center);
          actor.root.rotation.y = walker.yaw;
        }
        this.toCamera.set(actor.x - camera.position.x, 0, actor.z - camera.position.z);
        actor.root.visible = distance < 82 && this.toCamera.dot(this.cameraDirection) > -8;
        if (actor.kite) actor.kite.visible = distance < 100;
        if (actor.string) actor.string.visible = distance < 65;
        if (!actor.root.visible && !actor.kite?.visible) continue;
        const t = time + actor.phase;
        const detailed = nearest.includes(actor);
        if (actor.activity === 'bathing') actor.root.position.y = waves.height(actor.x, actor.z) - 0.72;
        if (detailed && !actor.rig) {
          actor.rig = this.person(actor.style, actor.color, poseOf(actor.activity));
          if (actor.coil) {
            actor.rig.root.add(actor.coil);
            actor.coil.visible = true;
          }
          if (walker?.onSand) actor.rig.root.traverse(item => { if (item instanceof THREE.Mesh) item.castShadow = true; });
          actor.root.add(actor.rig.root);
        }
        actor.low.visible = !detailed;
        if (actor.rig) actor.rig.root.visible = detailed;
        if (actor.rig && detailed) {
          const { torso, head, arms, forearms, thighs, calves } = actor.rig;
          torso.position.y = 0.84 + Math.sin(t * 1.5) * 0.003;
          head.rotation.y = Math.sin(t * 0.31) * 0.08;
          torso.rotation.x = actor.activity === 'bathing' ? 0.14 + Math.sin(t * 0.9) * 0.11 : Math.sin(t * 0.8) * 0.014;
          head.rotation.x = actor.activity === 'kite' ? -0.23 : actor.activity === 'worship' ? 0.09 + Math.sin(t * 0.73) * 0.045 : 0;
          const attention = THREE.MathUtils.smoothstep(3.7 - distance, 0, 3.1);
          const bearing = Math.atan2(player.x - actor.x, player.z - actor.z) - actor.root.rotation.y;
          head.rotation.y += Math.sin(bearing) * attention * 0.93;
          torso.rotation.y = Math.sin(bearing) * attention * 0.28;
          torso.rotation.z = -Math.sin(bearing) * attention * 0.095;
          torso.rotation.x -= Math.cos(bearing) * attention * 0.11;
          if (walker) {
            torso.position.y += (0.012 - 0.017 * Math.cos(walker.stride * 2)) * walker.pace;
            torso.rotation.y += Math.sin(walker.stride) * 0.12 * walker.pace;
            torso.rotation.x += walker.pace * 0.11;
          }
          for (let i = 0; i < 2; i++) {
            const side = i ? 1 : -1;
            if (actor.activity === 'bathing') {
              arms[i].rotation.x = -0.70 + Math.sin(t * 0.9) * 0.48;
              forearms[i].rotation.x = -0.84 - Math.sin(t * 0.9) * 0.22;
            } else if (actor.activity === 'worship') {
              arms[i].rotation.x = -1.12 + Math.cos(t * 1.2 + i * 0.8) * 0.14;
              forearms[i].rotation.x = -0.74 + Math.sin(t * 1.2) * 0.14;
            } else if (actor.activity === 'kite') {
              arms[i].rotation.x = -1.53 + Math.sin(t * 1.4 + i) * 0.06;
              forearms[i].rotation.x = -0.69 + Math.cos(t * 1.2) * 0.08;
            } else {
              arms[i].rotation.x = -0.54;
              forearms[i].rotation.x = -0.62;
            }
            arms[i].rotation.z = side * (0.08 + (actor.activity === 'worship' ? Math.sin(t * 1.2) * 0.08 : 0));
            thighs[i].rotation.x = actor.activity === 'seated' ? -Math.PI / 2 + 0.08 : 0;
            calves[i].rotation.x = actor.activity === 'seated' ? Math.PI / 2 - 0.08 : 0;
            if (walker) {
              const step = side * Math.sin(walker.stride) * walker.pace;
              const knee = Math.max(0, -side * Math.cos(walker.stride)) * walker.pace * 0.74;
              thighs[i].rotation.x = step * 0.42 - knee * 0.52;
              calves[i].rotation.x = knee;
              arms[i].rotation.x = -0.08 - step * 0.4;
              forearms[i].rotation.x = -0.38 - 0.4 * walker.pace;
            }
          }
          const blinkAt = (t + 3) % 5.4;
          const blink = blinkAt < 0.16 ? 1 - Math.sin(blinkAt / 0.16 * Math.PI) * 0.93 : 1;
          for (const eye of actor.rig.eyes) eye.scale.y = blink;
          if (walker && actor.coil) {
            const swing = Math.sin(walker.stride) * walker.pace;
            torso.rotation.z -= 0.064;
            torso.updateMatrix();
            this.target.set(-0.32, 0.94 + 0.015 * Math.sin(t * 2), 0.25 + 0.082 * swing);
            actor.coil.position.copy(this.reachFor(actor.rig, 0, this.target, LEFT_ELBOW));
            actor.coil.rotation.x = 0.17 * swing + 0.036 * Math.sin(t * 2.7);
          }
          if (actor.chai) this.poseChaiwala(actor, actor.rig, actor.chai, time, player);
          actor.root.updateWorldMatrix(true, true);
          if (actor.chai?.pouring) {
            const { kettle } = actor.chai;
            actor.root.localToWorld(actor.chai.spout.copy(KETTLE_TIP).applyEuler(kettle.rotation).add(kettle.position));
          }
        } else if (actor.chai) {
          actor.chai.pouring = false;
          actor.chai.kettle.position.copy(actor.chai.rest);
          actor.chai.kettle.rotation.set(0, Math.PI / 2, 0);
        }
        if (actor.lamp) {
          if (actor.rig && detailed) {
            actor.rig.hands[1].getWorldPosition(this.hand);
            actor.root.worldToLocal(this.hand);
            actor.lamp.position.copy(this.hand);
          } else actor.lamp.position.set(0.2, 1.17, 0.47);
          actor.lamp.rotation.y = Math.sin(t * 1.2) * 0.18;
        }
        if (actor.kite && actor.string) {
          const wind = windAt(actor.x, actor.z, time, this.wind);
          actor.kite.position.set(actor.x + 7.0 + wind.x * 5 + Math.sin(t * 0.71) * 0.9,
            actor.y + 10.5 + Math.sin(t * 0.47) * 1.3, actor.z - center - 4 + wind.z * 6 + Math.sin(t * 0.61) * 1.1);
          actor.kite.rotation.set(-0.32 + Math.sin(t * 1.3) * 0.13, t * 0.11, Math.sin(t * 0.85) * 0.22);
          if (actor.rig && detailed) actor.rig.hands[1].getWorldPosition(this.hand);
          else {
            this.hand.set(0.2, 1.46, 0.4);
            actor.root.localToWorld(this.hand);
          }
          this.hand.z -= center;
          const points = actor.string.geometry.attributes.position;
          for (let i = 0; i < points.count; i++) {
            const u = i / (points.count - 1);
            this.point.lerpVectors(this.hand, actor.kite.position, u);
            this.point.y -= Math.sin(u * Math.PI) * 0.9;
            this.point.z += Math.sin(u * Math.PI) * wind.x * 0.33;
            points.setXYZ(i, this.point.x, this.point.y, this.point.z);
          }
          points.needsUpdate = true;
        }
      }
    }
  }

  nativeActors(id: GhatId): { node: string; activity: Activity; style: PersonStyle; phase: number; kite: string | null; lamp: string | null }[] {
    const chunk = this.chunks.get(id);
    if (!chunk) return [];
    return chunk.actors.filter(actor => !actor.moving && actor.activity !== 'vendor').map((actor, index) => {
      if (!actor.rig) {
        actor.rig = this.person(actor.style, actor.color, poseOf(actor.activity));
        actor.root.add(actor.rig.root);
      }
      actor.root.name = `Life${index}`;
      actor.root.visible = true;
      actor.low.visible = false;
      actor.rig.root.visible = true;
      actor.rig.root.name = `Life${index}Rig`;
      actor.rig.torso.name = `Life${index}Torso`;
      actor.rig.head.name = `Life${index}Head`;
      actor.rig.arms.forEach((part, i) => { part.name = `Life${index}Arm${i}`; });
      actor.rig.forearms.forEach((part, i) => { part.name = `Life${index}Forearm${i}`; });
      actor.rig.hands.forEach((part, i) => { part.name = `Life${index}Hand${i}`; });
      actor.rig.thighs.forEach((part, i) => {
        part.name = `Life${index}Thigh${i}`;
        part.rotation.x = actor.activity === 'seated' ? -Math.PI / 2 + 0.08 : 0;
      });
      actor.rig.calves.forEach((part, i) => {
        part.name = `Life${index}Calf${i}`;
        part.rotation.x = actor.activity === 'seated' ? Math.PI / 2 - 0.08 : 0;
      });
      if (actor.chai) {
        this.crossLegs(actor.rig.thighs, actor.rig.calves);
        actor.chai.kettle.name = `Kettle${index}`;
      }
      if (actor.activity === 'bathing') actor.root.position.y = -0.72;
      if (actor.lamp) {
        actor.lamp.name = `Lamp${index}`;
        actor.lamp.position.set(0.2, 1.17, 0.47);
      }
      if (actor.kite) {
        actor.kite.name = `Kite${index}`;
        actor.kite.visible = true;
        const center = chunk.root.parent?.position.z ?? 0;
        actor.kite.position.set(actor.x + 8, actor.y + 11, actor.z - center - 4);
      }
      if (actor.string) actor.string.visible = false;
      return { node: actor.root.name, activity: actor.activity, style: actor.style, phase: actor.phase,
        kite: actor.kite?.name ?? null, lamp: actor.lamp?.name ?? null };
    });
  }

  private person(style: PersonStyle, color: string, pose: Pose): Rig {
    const key = `${style}:${color}:${pose}`;
    if (!this.templates.has(key)) this.templates.set(key, this.makePerson(style, color, pose));
    const template = this.templates.get(key);
    if (!template) throw new Error('The living-person template was not created.');
    const root = template.clone(true);
    const part = (name: string) => {
      const item = root.getObjectByName(name);
      if (!(item instanceof THREE.Group)) throw new Error(`The living-person rig is missing ${name}.`);
      return item;
    };
    const head = part('head');
    const eyes: THREE.Object3D[] = [];
    for (const name of ['left-eye', 'right-eye']) {
      const eye = head.getObjectByName(name);
      if (eye) eyes.push(eye);
    }
    return {
      root, torso: part('torso'), head,
      arms: [part('left-arm'), part('right-arm')], forearms: [part('left-forearm'), part('right-forearm')],
      hands: [part('left-hand'), part('right-hand')], thighs: [part('left-thigh'), part('right-thigh')],
      calves: [part('left-calf'), part('right-calf')], eyes,
    };
  }

  private makePerson(style: PersonStyle, color: string, pose: Pose): THREE.Group {
    const root = new THREE.Group();
    const skin = this.assets.material('#a97855');
    const cloth = this.assets.material(color);
    const maps = this.assets.materialMaps('linen');
    cloth.map = maps.color;
    cloth.bumpMap = maps.height;
    cloth.bumpScale = 0.0015;
    cloth.needsUpdate = true;
    const dark = this.assets.material('#445c64');
    const dhotiCloth = this.assets.material('#ded5bc');
    const mesh = (parent: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material,
      x: number, y: number, z: number, sx = 1, sy = sx, sz = sx) => {
      const item = new THREE.Mesh(geometry, material);
      item.position.set(x, y, z);
      item.scale.set(sx, sy, sz);
      parent.add(item);
      return item;
    };
    const ball = (parent: THREE.Group, material: THREE.Material, x: number, y: number, z: number, sx: number, sy = sx, sz = sx) =>
      mesh(parent, this.assets.sphere, material, x, y, z, sx, sy, sz);
    const capsule = (parent: THREE.Group, material: THREE.Material, radius: number, length: number, x: number, y: number, z: number) => {
      const key = `${radius}:${length}`;
      if (!this.shapes.has(key)) this.shapes.set(key, this.assets.own(new THREE.CapsuleGeometry(radius, length, 4, 10)));
      const shape = this.shapes.get(key);
      if (!shape) throw new Error('A character limb could not be built.');
      return mesh(parent, shape, material, x, y, z);
    };
    const part = (parent: THREE.Group, name: string, x: number, y: number, z: number) => {
      const group = new THREE.Group();
      group.name = name;
      group.position.set(x, y, z);
      parent.add(group);
      return group;
    };
    const torso = part(root, 'torso', 0, 0.84, 0);
    ball(torso, cloth, 0, 0.25, 0, 0.205, 0.30, 0.155);
    capsule(torso, skin, 0.06, 0.06, 0, 0.55, 0);
    const head = this.people.createHead(style);
    head.name = 'head';
    head.position.y = 0.63;
    torso.add(head);
    if (pose === 'walking') {
      const kurta = this.assets.own(new THREE.LatheGeometry([
        new THREE.Vector2(0.216, -0.125), new THREE.Vector2(0.208, 0.08), new THREE.Vector2(0.191, 0.22),
        new THREE.Vector2(0.23, 0.42), new THREE.Vector2(0.212, 0.49), new THREE.Vector2(0.089, 0.56),
      ], 16));
      mesh(torso, kurta, cloth, 0, 0, 0, 1, 1, 0.75);
      mesh(torso, this.assets.cylinder, cloth, 0, 0.576, 0, 0.085, 0.062, 0.077);
      mesh(torso, this.assets.box, dhotiCloth, -0.11, 0.26, 0.154, 0.10, 0.65, 0.022);
      for (const y of [0.28, 0.39, 0.50]) ball(torso, dhotiCloth, 0, y, 0.164, 0.014);
    } else if (style === 'female') {
      const sari = this.assets.own(new THREE.LatheGeometry([
        new THREE.Vector2(0.25, 0.06), new THREE.Vector2(0.23, 0.25),
        new THREE.Vector2(0.22, 0.48), new THREE.Vector2(0.17, 0.80),
      ], 20));
      if (pose === 'standing') mesh(root, sari, cloth, 0, 0, 0, 1, 1, 0.83);
      else if (pose === 'bench') {
        ball(root, cloth, 0, 0.79, 0.19, 0.24, 0.11, 0.31);
        mesh(root, sari, cloth, 0, 0.16, 0.42, 1, 0.8, 0.55);
      } else ball(root, cloth, 0, 0.8, 0.12, 0.31, 0.08, 0.25);
      const drape = mesh(torso, this.assets.box, this.assets.material('#d8bc74'), -0.025, 0.23, 0.155, 0.13, 0.59, 0.016);
      drape.rotation.z = -0.41;
      ball(torso, this.assets.material('#b9944b'), 0, 0.45, 0.16, 0.085, 0.025, 0.015);
    } else if (style === 'male') {
      const dhoti = this.assets.own(new THREE.LatheGeometry([
        new THREE.Vector2(0.20, 0.08), new THREE.Vector2(0.24, 0.37), new THREE.Vector2(0.18, 0.84),
      ], 16));
      if (pose === 'standing') mesh(root, dhoti, dhotiCloth, 0, 0, 0, 1, 1, 0.9);
      else if (pose === 'bench') {
        ball(root, dhotiCloth, 0, 0.78, 0.19, 0.25, 0.11, 0.31);
        mesh(root, dhoti, dhotiCloth, 0, 0.2, 0.39, 1, 0.62, 0.55);
      } else {
        // Cross-legged: the cloth gathers flat in the lap instead of falling to the shins.
        ball(root, dhotiCloth, 0, 0.8, 0.12, 0.31, 0.08, 0.25);
      }
      mesh(torso, this.assets.box, this.assets.material('#be9562'), -0.12, 0.18, 0.16, 0.13, 0.67, 0.018);
    }
    for (const side of [-1, 1]) {
      const prefix = side < 0 ? 'left' : 'right';
      const arm = part(torso, `${prefix}-arm`, side * 0.215, 0.47, 0);
      capsule(arm, cloth, 0.065, 0.12, 0, -0.10, 0);
      capsule(arm, skin, 0.048, 0.13, 0, -0.24, 0);
      const forearm = part(arm, `${prefix}-forearm`, 0, -0.32, 0);
      capsule(forearm, skin, 0.039, 0.22, 0, -0.135, 0);
      const hand = part(forearm, `${prefix}-hand`, 0, -0.295, 0);
      ball(hand, skin, 0, 0, 0.014, 0.045, 0.04, 0.026);
      for (let i = 0; i < 4; i++) ball(hand, skin, -0.027 + i * 0.018, -0.035, 0.021, 0.009, 0.025, 0.01);
      if (style === 'female') mesh(forearm, this.assets.ring, this.assets.material('#bd9956'), 0, -0.24, 0, 0.045).rotation.x = Math.PI / 2;
      const thigh = part(root, `${prefix}-thigh`, side * 0.10, 0.84, 0);
      const walking = pose === 'walking';
      const legs = walking || pose === 'crossed' ? dhotiCloth : style === 'female' ? cloth : dark;
      capsule(thigh, legs, walking ? 0.096 : 0.08, walking ? 0.30 : 0.23, 0, -0.18, 0);
      const calf = part(thigh, `${prefix}-calf`, 0, -0.405, 0);
      capsule(calf, legs, walking ? 0.071 : 0.057, walking ? 0.293 : 0.25, 0, -0.155, 0);
      ball(calf, skin, 0, -0.39, 0.047, 0.06, 0.035, 0.12);
      if (walking) ball(calf, dark, 0, -0.407, 0.047, 0.071, 0.027, 0.131);
    }
    mergeRigidMeshes(root, this.assets.geometries, this.assets.baker);
    root.traverse(item => { if (item instanceof THREE.Mesh) item.castShadow = false; });
    return root;
  }

  private lowPerson(style: PersonStyle, color: string, activity: Activity): THREE.Group {
    const pose = poseOf(activity);
    const key = `${style}:${color}:${activity}`;
    const cached = this.lowTemplates.get(key);
    if (cached) return cached;
    const root = new THREE.Group();
    const batch = new GeometryBatch(this.assets);
    const skin = this.assets.material('#a97855');
    const cloth = this.assets.material(color);
    batch.ball(cloth, 0, 1.08, 0, 0.21, 0.31, 0.15);
    batch.cylinder(skin, 0, 1.445, 0, 0.052, 0.14);
    batch.ball(skin, 0, 1.63, 0.015, 0.12, 0.16, 0.11);
    batch.ball(this.assets.material('#39382f'), 0, 1.73, -0.01, 0.123, 0.06, 0.11);
    const lower = style === 'female' && pose !== 'walking' ? cloth : this.assets.material('#ded5bc');
    if (pose === 'walking') {
      batch.cylinder(cloth, 0, 0.93, 0, 0.205, 0.4);
      for (const side of [-1, 1]) batch.cylinder(lower, side * 0.105, 0.4, 0, 0.083, 0.8);
    } else if (pose === 'crossed') batch.ball(lower, 0, 0.8, 0.14, 0.42, 0.09, 0.3);
    else if (pose === 'bench') {
      batch.ball(lower, 0, 0.77, 0.19, 0.24, 0.11, 0.32);
      batch.box(lower, 0, 0.55, 0.4, 0.42, 0.50, 0.16);
      for (const side of [-1, 1]) batch.ball(skin, side * 0.1, 0.4, 0.47, 0.06, 0.035, 0.12);
    } else if (style !== 'child') {
      const skirt = new THREE.CylinderGeometry(0.16, 0.23, 0.78, 12);
      batch.add(skirt, lower, 0, 0.46, 0, 1, 1, 0.85);
      skirt.dispose();
    }
    for (const side of [-1, 1]) {
      const elbow = new THREE.Vector3(side * 0.23, activity === 'kite' ? 1.35 : activity === 'worship' ? 1.05 : 0.96, 0.23);
      const hand = new THREE.Vector3(side * 0.2, activity === 'kite' ? 1.46 : activity === 'worship' ? 1.17 : 0.9, activity === 'worship' ? 0.47 : 0.4);
      batch.line(cloth, new THREE.Vector3(side * 0.20, 1.27, 0), elbow, 0.055);
      batch.line(skin, elbow, hand, 0.033);
      if (style === 'child') batch.cylinder(this.assets.material('#445c64'), side * 0.10, 0.41, 0, 0.062, 0.78);
    }
    batch.finish(root, false);
    this.lowTemplates.set(key, root);
    return root;
  }

  /**
   * Pours from a height: he reaches for the kettle on the stove, swings it up
   * over the kulhad and tips it, raising and lowering it to stretch the
   * stream, then sets it back. Snacks he leans forward to set down on a plate.
   */
  private poseChaiwala(actor: Actor, rig: Rig, chai: Chaiwala, time: number, player: THREE.Vector3): void {
    const dt = THREE.MathUtils.clamp(time - chai.clock, 0, 0.1);
    chai.clock = time;
    const t = time + actor.phase;
    const motion = serveMotion(chai.offer ? chai.time : -1, chai.offer ?? STALL_OFFERS.kulhad, chai.motion);
    const { torso, head, thighs, calves } = rig;
    this.crossLegs(thighs, calves);
    torso.rotation.x = 0.05 + motion.offer * 0.55 + motion.lift * 0.05 + Math.sin(t * 0.8) * 0.01;
    torso.updateMatrix();
    // He looks up at a traveler who comes near, and down at the cup while he pours.
    actor.root.worldToLocal(this.target.copy(player));
    const near = this.target.lengthSq() < 49 / (VENDOR_SCALE * VENDOR_SCALE) && this.target.z > 0;
    const look = near ? THREE.MathUtils.clamp(Math.atan2(this.target.x, this.target.z), -0.85, 0.85) : Math.sin(t * 0.31) * 0.1;
    chai.look = THREE.MathUtils.damp(chai.look, look * (1 - motion.lift), 5, dt);
    head.rotation.y = chai.look;
    head.rotation.x = 0.04 + motion.lift * 0.34 + motion.offer * 0.3;
    const target = this.target;
    if (chai.offer && !chai.offer.drink) target.lerpVectors(chai.knee, chai.plate, motion.offer);
    else {
      target.lerpVectors(chai.knee, chai.rest, motion.reach);
      if (motion.lift > 0) {
        // The spout over the kulhad, tipped, with the handle wherever that puts it.
        this.grip.copy(chai.rim);
        this.grip.y += (POUR_HEIGHT + motion.pull * 0.09) / VENDOR_SCALE;
        this.grip.sub(this.tip.copy(KETTLE_TIP).applyAxisAngle(X_AXIS, POUR_TILT));
        target.lerp(this.grip, motion.lift);
      }
    }
    const hand = this.reachFor(rig, 1, target, RIGHT_ELBOW);
    const { kettle } = chai;
    if (motion.reach > 0.995) {
      kettle.position.copy(hand);
      kettle.rotation.set(POUR_TILT * motion.tilt, Math.PI / 2 * (1 - motion.lift), 0);
    } else {
      kettle.position.copy(chai.rest);
      kettle.rotation.set(0, Math.PI / 2, 0);
    }
    chai.pouring = motion.flowing && motion.reach > 0.995;
  }

  /** Thighs folded out to either side, each shin tucked across in front of the other. */
  private crossLegs(thighs: THREE.Group[], calves: THREE.Group[]): void {
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      thighs[i].rotation.set(-Math.PI / 2 + 0.12, 0, side * 0.7);
      this.shin.set(-side * 0.82, -0.1, i ? -0.5 : -0.62).normalize()
        .applyQuaternion(this.turn.copy(thighs[i].quaternion).invert());
      calves[i].quaternion.setFromUnitVectors(DOWN, this.shin);
    }
  }

  /**
   * Two-bone arm: puts the hand at `target` (rig frame) or as near as the arm
   * reaches, the elbow falling towards `bend` (torso frame). Returns the hand,
   * in the rig frame; the torso's matrix must be current.
   */
  private reachFor(rig: Rig, index: number, target: THREE.Vector3, bend: THREE.Vector3): THREE.Vector3 {
    const arm = rig.arms[index];
    const forearm = rig.forearms[index];
    const shoulder = arm.position;
    const local = this.ikLocal.copy(target).applyMatrix4(this.ikMatrix.copy(rig.torso.matrix).invert());
    const direction = this.ikDirection.subVectors(local, shoulder);
    const distance = direction.length();
    if (distance < 1e-4) direction.copy(DOWN);
    else direction.divideScalar(distance);
    const reach = THREE.MathUtils.clamp(distance, 0.05, UPPER_ARM + FOREARM - 0.002);
    const along = (UPPER_ARM * UPPER_ARM - FOREARM * FOREARM + reach * reach) / (2 * reach);
    const lift = Math.sqrt(Math.max(0, UPPER_ARM * UPPER_ARM - along * along));
    const hint = this.ikHint.copy(bend).addScaledVector(direction, -bend.dot(direction)).normalize();
    const elbow = this.ikElbow.copy(shoulder).addScaledVector(direction, along).addScaledVector(hint, lift);
    const wrist = this.ikWrist.copy(shoulder).addScaledVector(direction, reach);
    arm.quaternion.setFromUnitVectors(DOWN, this.ikAxis.subVectors(elbow, shoulder).normalize());
    this.ikAxis.subVectors(wrist, elbow).normalize().applyQuaternion(this.turn.copy(arm.quaternion).invert());
    forearm.quaternion.setFromUnitVectors(DOWN, this.ikAxis);
    return wrist.applyMatrix4(rig.torso.matrix);
  }

  private mooringLine(): THREE.Group {
    const coil = new THREE.Group();
    const rope = this.assets.material('#ac814b'), twine = this.assets.material('#543927');
    const batch = new GeometryBatch(this.assets);
    for (let i = 0; i < 6; i++) {
      const h = 0.227 + 0.018 * Math.cos(5 * i);
      batch.add(this.assets.ring, i % 2 ? rope : twine, (i - 2.5) * 0.025, -h, 0, 0.159, h, 0.18, Math.PI / 2);
    }
    batch.box(twine, 0, -0.41, 0.081, 0.152, 0.066, 0.043, 0, 0.24);
    batch.finish(coil);
    return coil;
  }

  /** A dented steel kettle, built around the middle of its handle with the spout along +z. */
  private kettle(): THREE.Group {
    const root = new THREE.Group();
    root.name = 'Chai kettle';
    const batch = new GeometryBatch(this.assets);
    const steel = this.assets.material('#b4b8a8');
    const iron = this.assets.material('#454b46');
    batch.ball(steel, KETTLE_BODY.x, KETTLE_BODY.y, KETTLE_BODY.z, 0.14, 0.13, 0.14);
    batch.cylinder(steel, 0, 0.075, KETTLE_BODY.z, 0.105, 0.03);
    batch.ball(iron, 0, 0.1, KETTLE_BODY.z, 0.026);
    batch.line(steel, new THREE.Vector3(0, -0.07, 0.37), KETTLE_TIP, 0.028);
    batch.add(this.assets.ring, iron, 0, 0, 0.08, 0.08, 0.1, 0.08, Math.PI / 2);
    batch.finish(root, false);
    return root;
  }

  private lamp(): THREE.Group {
    const root = new THREE.Group();
    const batch = new GeometryBatch(this.assets);
    const brass = this.assets.material('#b68d43');
    batch.cylinder(brass, 0, 0.023, 0, 0.145, 0.035);
    batch.add(this.assets.ring, brass, 0, 0.044, 0, 0.14, 0.14, 0.14, 0, Math.PI / 2);
    for (const side of [-1, 0, 1]) {
      batch.ball(brass, side * 0.081, 0.054, 0.015, 0.041, 0.019, 0.035);
      batch.ball(this.assets.material('#ffc66a', 'plain', true), side * 0.081, 0.11, 0.015, 0.018, 0.068, 0.018);
    }
    batch.finish(root, false);
    return root;
  }

  private makeKite(color: string): THREE.Group {
    const root = new THREE.Group();
    const batch = new GeometryBatch(this.assets);
    const cloth = this.assets.material(color);
    cloth.side = THREE.DoubleSide;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 1.1, 0, -0.65, 0, 0.04, 0, 0, 0.15, 0.65, 0, 0.04, 0, -0.85, 0], 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0.5, 1, 0, 0.5, 0.5, 0.5, 1, 0.5, 0.5, 0], 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 3]);
    geometry.computeVertexNormals();
    batch.add(geometry, cloth, 0, 0, 0);
    geometry.dispose();
    const bamboo = this.assets.material('#b59665');
    batch.line(bamboo, new THREE.Vector3(0, 1.1, 0), new THREE.Vector3(0, -0.85, 0), 0.009);
    batch.line(bamboo, new THREE.Vector3(-0.65, 0, 0.04), new THREE.Vector3(0.65, 0, 0.04), 0.009);
    for (let i = 0; i < 5; i++) batch.box(this.assets.material('#d6bd7f'), Math.sin(i * 1.9) * 0.08, -0.94 - i * 0.21, 0.01, 0.09, 0.2, 0.011, 0, Math.sin(i) * 0.25);
    batch.finish(root, false);
    return root;
  }

  get debug() {
    return [...this.chunks.entries()].map(([ghat, chunk]) => ({
      ghat, temples: chunk.temples, bathingArea: chunk.water,
      dog: chunk.dog && { x: chunk.dog.body.x, y: chunk.dog.body.y, z: chunk.dog.body.z,
        yaw: chunk.dog.body.yaw, alert: chunk.dog.body.alert, stride: chunk.dog.body.stride },
      actors: chunk.actors.map(actor => ({
        activity: actor.activity, style: actor.style, x: actor.x, y: actor.root.position.y, z: actor.z,
        alert: actor.moving?.alert ?? 0,
        detailed: actor.rig?.root.visible ?? false,
        arms: actor.rig?.arms.map(arm => arm.rotation.x) ?? [],
        lamp: actor.lamp?.getWorldPosition(new THREE.Vector3()).toArray() ?? null,
        kite: actor.kite?.getWorldPosition(new THREE.Vector3()).toArray() ?? null,
        chai: actor.chai ? {
          serving: actor.chai.offer?.item ?? null, time: actor.chai.time, pouring: actor.chai.pouring,
          motion: { ...actor.chai.motion }, spout: actor.chai.spout.toArray(),
          kettle: actor.chai.kettle.getWorldPosition(new THREE.Vector3()).toArray(),
          hand: actor.rig?.hands[1].getWorldPosition(new THREE.Vector3()).toArray() ?? null,
        } : null,
      })),
    }));
  }
}
