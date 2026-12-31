import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ghats } from '../data/ghats';
import { ghatCenter, RIVER_EDGE, ROUTE_LENGTH, shoreX } from './ghatMath';
import { BoatmanLibrary, rowingMotion } from './Boatman';
import type { Boatman, OarGrip } from './Boatman';
import {
  blendAngle, BOATMAN_SEAT, boatAccess, boatContact, boatDocks, boatLanding, boatSpeed,
  createBoatBody, isShip, nearestBoat, PASSENGER_SEAT, RiverPhysics,
} from './boatMath';
import type { BoatAccess, BoatBody, BoatId, BoatInput, BoatKind, NearbyBoat } from './boatMath';
import { GeometryBatch, WorldAssets } from './geometry';
import { seededRandom } from './math';
import { CAST } from './relics';
import { markReflected } from './riverMirror';
import { waveShader } from './waterMath';
import type { ShipDeck } from './pearlMath';

/** The Alaknanda's rope ladders hang from the open bow deck, just forward of the saloon. */
export const CRUISER_DECK: ShipDeck = {
  ladder: [{ x: 4.46, y: -0.85, z: 10 }, { x: 4.46, y: 1.2, z: 10 }],
  walk: [{ x: 3.85, y: 1.2, z: 10 }, { x: 1.6, y: 1.2, z: 10.8 }, { x: 0, y: 1.2, z: 11.35 }],
  facing: 0,
  dive: { x: 3.7, y: 1.2, z: 10.2 },
  rail: 0.9,
  eye: 3.2,
  chase: 15,
};
// A ship stops for anyone swimming this close, so they can reach her ladder.
const HEAVE_TO = 46;

/** Adds the hull, painted with `paint`, to `batch`. */
export type HullBuilder = (batch: GeometryBatch, canopy: boolean, paint: THREE.Material) => void;

// Small moving parts cannot be made out from across the river, so they are not drawn there.
const OAR_RANGE = 140;
const FITTING_RANGE = 45;
const WAKE_RANGE = 160;
const PLANK_AXIS = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);

/** Fixes a rigid part's local matrix; its world matrix still follows the boat. */
function freeze<T extends THREE.Object3D>(node: T): T {
  node.updateMatrix();
  node.matrixAutoUpdate = false;
  return node;
}

function attachIf(parent: THREE.Object3D, child: THREE.Object3D, attached: boolean): void {
  if (attached === (child.parent === parent)) return;
  if (attached) parent.add(child);
  else parent.remove(child);
}

function launchBlock(batch: GeometryBatch, material: THREE.MeshStandardMaterial,
  x: number, y: number, z: number, width: number, height: number, depth: number, radius: number) {
  const block = new RoundedBoxGeometry(width, height, depth, radius > 0.04 ? 2 : 1, radius);
  if (material.map) {
    // Cut each plank from inside a board on the timber map, with the grain along its long axis.
    const across = width > depth;
    const cut = 0.125 + 0.25 * (Math.abs(Math.round(x * 13 + z * 11)) % 3);
    const { position, uv } = block.attributes;
    for (let i = 0; i < position.count; i++) {
      const px = position.getX(i), pz = position.getZ(i);
      uv.setXY(i, cut + 0.6 * (across ? pz : px) + 0.3 * position.getY(i),
        0.42 * (across ? px : pz) + x * 0.83 + z * 0.47);
    }
  }
  batch.add(block, material, x, y, z);
  block.dispose();
}

interface Oar { pivot: THREE.Group; side: number }
export interface BoatActor {
  body: BoatBody;
  playerAtWheel?: boolean;
  group: THREE.Group;
  lowCrew: THREE.Group | null;
  boatman: Boatman | null;
  oars: Oar[];
  motor: THREE.Group | null;
  propeller: THREE.Group | null;
  wheel: THREE.Group | null;
  wake: THREE.Object3D;
  plank: THREE.Group | null;
  target: THREE.Vector2 | null;
  /** Extra depth, pitch and roll while a ship rises from the riverbed or sinks back into it. */
  lift: { y: number; pitch: number; roll: number } | null;
  /** Withdrawn from the river for a while: neither drawn nor simulated. */
  hidden: boolean;
}

export class BoatFleet {
  readonly root = new THREE.Group();
  readonly physics = new RiverPhysics();
  readonly actors = new Map<string, BoatActor>();
  private random: () => number;
  private point = new THREE.Vector3();
  private direction = new THREE.Vector3();
  private rotation = new THREE.Quaternion();
  private seat = new THREE.Vector3();
  private access: BoatAccess = { landing: new THREE.Vector3(), entry: new THREE.Vector3(), region: 'ghats' };
  private pose = { y: 0, pitch: 0, roll: 0 };
  private grips: OarGrip[] = [
    { position: new THREE.Vector3(), direction: new THREE.Vector3() },
    { position: new THREE.Vector3(), direction: new THREE.Vector3() },
  ];
  private foam: THREE.ShaderMaterial;
  private wakeGeometry: THREE.BufferGeometry;
  private readonly launchBrass = new THREE.MeshStandardMaterial({ color: '#e3af60', roughness: 0.32, metalness: 0.58 });
  // Every boat of one kind, canopy and paint shares a single hull.
  private hulls = new Map<string, readonly THREE.Mesh[]>();

  constructor(
    private assets: WorldAssets, private people: BoatmanLibrary, seed: number,
    private buildHull: HullBuilder,
  ) {
    this.root.name = 'Navigable boats and the Alaknanda';
    // Boats carry their own transforms; the fleet root itself never moves.
    this.root.matrixAutoUpdate = false;
    this.random = seededRandom(seed);
    this.foam = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, wakes: { value: this.physics.waves.uniforms } },
      vertexColors: true, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false,
      vertexShader: `${waveShader}
        varying vec3 trail;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          world.y = waterHeight(world.xz) + 0.042;
          trail = vec3(position.xz, color.a);
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: `uniform float time;
        varying vec3 trail;
        void main() {
          float wash = trail.y * 51.0 + time * 8.0;
          float swirl = sin(trail.x * 27.0 + wash) * sin(wash * 1.7 - trail.x * 15.0);
          float fleck = sin(trail.x * 112.0 - wash * 2.4 + swirl * 3.0) * cos(wash * 5.1 + trail.x * 83.0);
          gl_FragColor = vec4(0.86, 0.93, 0.85, trail.z * max(0.0, 0.37 + swirl * 0.29 + fleck * 0.34));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    assets.materials.add(this.foam);
    assets.materials.add(this.launchBrass);
    this.wakeGeometry = assets.own(this.createWakeGeometry());
    for (const dock of boatDocks) {
      const body = createBoatBody(dock.id, dock.kind, dock.x, dock.z, Math.PI / 2, dock);
      this.addBoat(body, false);
    }
    for (const ghat of ghats) {
      const count = ghat.quiet ? 0 : ghat.id === 'dashashwamedh' ? 6 : this.random() < 0.32 ? 0 : 1 + Number(this.random() < 0.2);
      for (let i = 0; i < count; i++) {
        const mooring = ghatCenter(ghat) - 8 + this.random() * 5 + i * 4;
        // Keep the Naya steps open all the way out to the Black Pearl's rope ladder.
        const z = ghat.id === 'naya' ? CAST.z - 9 - i * 3 : mooring;
        const kind = this.random() < 0.35 ? 'motor' : 'rowing';
        const offshore = this.random() < 0.17 && ghat.index > 2;
        const body = createBoatBody(`river-${ghat.id}-${i}`, kind,
          shoreX(z) + RIVER_EDGE + (offshore ? 35 + this.random() * 28 : 8 + this.random() * 7),
          z, offshore ? Math.PI + this.random() * 0.3 : (this.random() - 0.5) * 0.35);
        const actor = this.addBoat(body, kind === 'motor' && this.random() < 0.65);
        if (offshore) {
          body.anchored = false;
          actor.target = new THREE.Vector2(body.x + 6, Math.max(-ROUTE_LENGTH + 55, body.z - 65));
        }
      }
    }
    const cruiser = createBoatBody('alaknanda', 'cruise', 91 + this.random() * 19, -76 - this.random() * 145, Math.PI);
    cruiser.anchored = false;
    const actor = this.addBoat(cruiser, false, this.cruiseGeometry());
    actor.target = new THREE.Vector2(92 + this.random() * 17, -420 - this.random() * 240);
    for (const child of this.root.children) if (child instanceof THREE.Mesh) freeze(child);
  }

  getBoat(id: BoatId | string): BoatActor {
    const actor = this.actors.get(id);
    if (!actor) throw new Error(`Boat ${id} is not available.`);
    return actor;
  }

  /** Adds a ship built elsewhere; she is drawn from now on but takes no part in the river until launched. */
  addShip(body: BoatBody, model: THREE.Object3D): BoatActor {
    if (!isShip(body.kind)) throw new Error(`${body.id} is not a ship.`);
    if (this.actors.has(body.id)) throw new Error(`${body.id} is already on the river.`);
    const group = new THREE.Group();
    group.name = model.name;
    // Float poses sit a hull's origin a little above the water; this one is modelled from the waterline.
    model.position.y = -0.1;
    group.add(model);
    // These vessels arrive after the initial fleet was marked. Leave the surface foam out.
    markReflected(group);
    const wake = new THREE.Mesh(this.wakeGeometry, this.foam);
    wake.position.z = -body.specs.length * 0.47;
    wake.visible = false;
    group.add(wake);
    const actor: BoatActor = {
      body, group, wake, boatman: null, lowCrew: null, oars: [], motor: null, propeller: null,
      wheel: null, plank: null, target: null, lift: { y: 0, pitch: 0, roll: 0 }, hidden: false,
    };
    this.actors.set(body.id, actor);
    this.root.add(group);
    return actor;
  }

  /** Puts a ship into the river's physics, so she collides, makes wakes and answers the helm, or takes her out of it again. */
  setAfloat(id: string, afloat: boolean): void {
    const actor = this.getBoat(id);
    if (!afloat) this.drop(actor.body);
    else if (!this.physics.boats.includes(actor.body)) this.physics.boats.push(actor.body);
  }

  /** Takes a ship off the river; her model is the caller's to dispose of. */
  removeShip(id: string): BoatActor {
    const actor = this.getBoat(id);
    if (!isShip(actor.body.kind)) throw new Error(`${id} is not a ship.`);
    this.actors.delete(id);
    this.drop(actor.body);
    actor.group.removeFromParent();
    return actor;
  }

  /** Withdraws a ship from view and from the river's physics, or brings her back where she was. */
  setHidden(id: string, hidden: boolean): void {
    const actor = this.getBoat(id);
    if (actor.hidden === hidden) return;
    actor.hidden = hidden;
    if (hidden) this.drop(actor.body);
    else if (!this.physics.boats.includes(actor.body)) this.physics.boats.push(actor.body);
    actor.body.vx = actor.body.vz = actor.body.omega = 0;
  }

  private drop(body: BoatBody): void {
    const index = this.physics.boats.indexOf(body);
    if (index >= 0) this.physics.boats.splice(index, 1);
  }

  near(position: THREE.Vector3): NearbyBoat | null {
    return nearestBoat(position, this.physics.boats);
  }

  passengerPose(actor: BoatActor, target: THREE.Vector3, rotation: THREE.Quaternion): void {
    this.seat.copy(PASSENGER_SEAT);
    if (actor.body.kind === 'motor' && !actor.playerAtWheel) this.seat.z *= -1;
    actor.group.updateMatrixWorld(true);
    target.copy(this.seat).applyMatrix4(actor.group.matrixWorld);
    actor.group.getWorldQuaternion(rotation);
  }

  advance(dt: number, player: THREE.Vector3, controlled: string | null, input: BoatInput, swimmer: { x: number; z: number } | null = null): void {
    for (const actor of this.actors.values()) {
      const body = actor.body;
      if (body.id === controlled || body.anchored || !actor.target || actor.hidden) continue;
      const ship = isShip(body.kind);
      if (Math.hypot(actor.target.x - body.x, actor.target.y - body.z) < (ship ? 22 : 9)) {
        actor.target.set(73 + this.random() * 58, -65 - this.random() * (ROUTE_LENGTH - 180));
      }
      const desired = Math.atan2(actor.target.x - body.x, actor.target.y - body.z);
      const turn = blendAngle(body.yaw, desired, 1) - body.yaw;
      body.steer = THREE.MathUtils.clamp(-turn * 2.0, -1, 1);
      body.throttle = ship ? 0.78 : 0.55;
      if (body.x - shoreX(body.z) < 30) {
        body.steer = THREE.MathUtils.clamp(-(blendAngle(body.yaw, Math.PI / 2, 1) - body.yaw) * 2, -1, 1);
      }
      if (swimmer) this.giveWay(body, swimmer);
      // A ship heaves to for anyone swimming near her, so they can reach her ladder.
      if (ship && swimmer && Math.hypot(swimmer.x - body.x, swimmer.z - body.z) < HEAVE_TO) body.throttle = 0;
      if (body.grounding > 0.55) body.pushOff = 4;
    }
    this.physics.advance(dt, player, controlled, input);
  }

  /** Boatmen watch for swimmers: ease off and turn away from anyone ahead in the water. */
  private giveWay(body: BoatBody, swimmer: { x: number; z: number }): void {
    const dx = swimmer.x - body.x;
    const dz = swimmer.z - body.z;
    const reach = body.specs.length * 0.5 + 16;
    if (dx * dx + dz * dz > reach * reach) return;
    const ahead = dx * Math.sin(body.yaw) + dz * Math.cos(body.yaw);
    const port = dx * Math.cos(body.yaw) - dz * Math.sin(body.yaw);
    if (ahead < -body.specs.length * 0.5 || Math.abs(port) > body.specs.beam * 0.5 + 5) return;
    body.steer = port > 0 ? 1 : -1;
    body.throttle *= THREE.MathUtils.clamp((Math.hypot(dx, dz) - body.specs.length * 0.5) / 14, 0.1, 1);
  }

  update(player: THREE.Vector3, controlled: string | null, reducedMotion: boolean, backgroundCrew = false): void {
    const time = this.physics.waves.time;
    this.foam.uniforms.time.value = time;
    for (const actor of this.actors.values()) {
      const body = actor.body;
      const ship = isShip(body.kind);
      const distance = Math.hypot(body.x - player.x, body.z - player.z);
      actor.group.visible = !actor.hidden && distance < (ship ? 400 : 210);
      // Out-of-range boats leave the scene graph entirely, so three neither
      // walks nor recomposes their matrices every frame.
      attachIf(this.root, actor.group, actor.group.visible);
      if (actor.plank) actor.plank.visible = false;
      if (!actor.group.visible) continue;
      const pose = this.physics.waves.floatPose(body.x, body.z, body.yaw, body.specs.length, body.specs.beam, this.pose);
      const lift = actor.lift;
      const surface = lift ? 1 - THREE.MathUtils.smoothstep(-lift.y, 1, 13) : 1;
      const sway = surface * (reducedMotion ? 0.45 : 1);
      actor.group.position.set(body.x, pose.y * surface + (lift?.y ?? 0), body.z);
      actor.group.rotation.set(pose.pitch * sway + (lift?.pitch ?? 0), body.yaw,
        pose.roll * sway + (lift?.roll ?? 0) + THREE.MathUtils.clamp(body.omega * boatSpeed(body) * 0.022, -0.12, 0.12)
        + Math.sin(time * 13) * body.impact * 0.045, 'YXZ');
      if (actor.plank && body.anchored && distance < 75) {
        const access = boatAccess(body, this.access);
        if (access) {
          actor.group.updateMatrixWorld(true);
          const end = this.point.copy(access.entry).applyMatrix4(actor.group.matrixWorld);
          const direction = this.direction.subVectors(end, access.landing);
          const length = direction.length();
          actor.plank.position.addVectors(access.landing, end).multiplyScalar(0.5);
          actor.plank.position.y -= 0.026;
          actor.plank.quaternion.setFromUnitVectors(PLANK_AXIS, direction.normalize());
          actor.plank.scale.set(1, 1, length);
          actor.plank.visible = true;
        }
      }
      if (!ship) {
        const detailed = !actor.playerAtWheel && (!backgroundCrew && distance < 28 || body.id === controlled);
        if (detailed && !actor.boatman) {
          actor.boatman = this.people.create(body.dock?.boatman ?? 'River boatman');
          this.placeCrew(actor.boatman.group, body);
          actor.group.add(actor.boatman.group);
        }
        if (actor.lowCrew) actor.lowCrew.visible = !detailed && !actor.playerAtWheel;
        if (actor.boatman) {
          actor.boatman.group.visible = detailed;
          attachIf(actor.group, actor.boatman.group, detailed);
          actor.boatman.setDetailed(true);
        }
        const effort = Math.min(1, Math.abs(body.throttle) + (body.kind === 'rowing' ? Math.abs(body.steer) * 0.45 : 0));
        const oarsVisible = distance < OAR_RANGE || detailed;
        if (actor.oars.length) {
          const motion = rowingMotion(body.stroke, effort);
          // Draw both blades alongside the moored hull before a swimmer reaches them.
          const tuck = body.anchored && body.id !== controlled ? 1 - THREE.MathUtils.smoothstep(distance, 4.4, 7.2) : 0;
          for (const oar of actor.oars) {
            oar.pivot.visible = oarsVisible;
            oar.pivot.position.set(oar.side * (0.96 - 0.42 * tuck), 0.76, 1.08 - 0.65 * tuck);
            const sweep = THREE.MathUtils.lerp(-oar.side * motion.sweep + body.steer * 0.10, oar.side * 1.48, tuck);
            oar.pivot.rotation.set(0, sweep, oar.side * motion.dip * (1 - tuck));
          }
        }
        const fittings = distance < FITTING_RANGE || detailed;
        if (actor.motor) actor.motor.rotation.y = body.steer * 0.32;
        if (actor.propeller) {
          actor.propeller.visible = fittings;
          actor.propeller.rotation.z = body.stroke * 8;
        }
        if (actor.wheel) {
          actor.wheel.visible = fittings;
          actor.wheel.rotation.z = -body.steer * 0.55;
        }
        // Only a rower within reach needs world matrices before the frame is drawn;
        // everything else is brought up to date once, by the renderer.
        if (detailed && actor.boatman) {
          actor.group.updateMatrixWorld(true);
          const grips = this.grips;
          if (body.kind === 'rowing') {
            this.oarGrip(actor.oars[1], grips[0]);
            this.oarGrip(actor.oars[0], grips[1]);
          } else {
            for (let i = 0; i < 2; i++) {
              actor.wheel!.localToWorld(grips[i].position.set((i ? 1 : -1) * 0.18, 0, 0));
              grips[i].direction.copy(UP);
            }
          }
          actor.boatman.update(time + body.x, body.kind === 'rowing' ? body.stroke : time * 0.6,
            body.kind === 'rowing' ? effort : 0.05, grips, distance < 10 && body.anchored ? player : null);
        }
      }
      const speed = boatSpeed(body);
      actor.wake.visible = speed > 0.6 && distance < WAKE_RANGE && (lift?.y ?? 0) > -0.4;
      if (actor.wake.visible) {
        actor.wake.scale.set(body.specs.beam * 0.6 + speed * 0.045, 1, Math.max(1.2, speed * 1.65));
        actor.wake.rotation.y = -body.omega * 0.34;
        if (body.doubleEnded) {
          const astern = body.vx * Math.sin(body.yaw) + body.vz * Math.cos(body.yaw) < 0;
          actor.wake.position.z = body.specs.length * (astern ? 0.47 : -0.47);
          if (astern) actor.wake.rotation.y += Math.PI;
        }
      }
    }
  }

  private oarGrip(oar: Oar, grip: OarGrip): OarGrip {
    oar.pivot.localToWorld(grip.position.set(-oar.side * 0.78, 0, 0));
    oar.pivot.localToWorld(grip.direction.set(-oar.side * 1.35, 0, 0));
    grip.direction.sub(grip.position).normalize();
    return grip;
  }

  private placeCrew(group: THREE.Group, body: BoatBody): void {
    group.position.copy(BOATMAN_SEAT);
    if (body.kind === 'motor') group.position.z *= -1;
    group.rotation.y = body.kind === 'rowing' ? Math.PI : 0;
  }

  private addBoat(body: BoatBody, canopy: boolean, cruise?: readonly THREE.Mesh[]): BoatActor {
    let attempts = 0;
    while (this.physics.boats.some(other => boatContact(body, other)) && attempts++ < 16) {
      body.x += 3.2;
      body.z -= 0.7;
    }
    if (this.physics.boats.some(other => boatContact(body, other))) throw new Error(`Cannot find a clear mooring for ${body.id}.`);
    const group = new THREE.Group();
    group.name = isShip(body.kind) ? 'Alaknanda - two-deck Ganga cruiser' : `${body.dock?.boatman ?? 'Boatman'} - ${body.kind} boat`;
    this.root.add(group);
    const colors = ['#087e9b', '#c83b24', '#efa71a', '#bc5334', '#258470'];
    const paint = body.dock ? body.kind === 'motor' ? '#139599' : '#e58822' : colors[Math.floor(this.random() * colors.length)];
    const launch = body.id === 'assi-motor';
    const hull = cruise ?? (launch ? this.assiLaunch() : this.hull(body.kind, canopy, paint));
    for (const source of hull) {
      const mesh = source.clone();
      mesh.castShadow = false;
      freeze(mesh);
      group.add(mesh);
    }
    const wake = new THREE.Mesh(this.wakeGeometry, this.foam);
    wake.position.z = -body.specs.length * 0.47;
    wake.visible = false;
    group.add(wake);
    const actor: BoatActor = {
      body, group, wake, boatman: null, lowCrew: null, oars: [], motor: null, propeller: null,
      wheel: null, plank: null, target: null, lift: null, hidden: false,
    };
    this.physics.boats.push(body);
    this.actors.set(body.id, actor);
    if (!isShip(body.kind)) {
      const crew = this.people.createDistant(body.dock?.boatman ?? 'Boatman');
      this.placeCrew(crew, body);
      crew.traverse(freeze);
      group.add(crew);
      actor.lowCrew = crew;
      if (body.kind === 'rowing') this.addOars(actor);
      else this.addMotor(actor, launch);
      if (body.dock) this.addLanding(actor);
    }
    return actor;
  }

  /** A hull painted `paint`, with the fittings that never move merged into its draw calls. */
  private hull(kind: BoatKind, canopy: boolean, paint: string): readonly THREE.Mesh[] {
    const key = `${kind}:${canopy}:${paint}`;
    const cached = this.hulls.get(key);
    if (cached) return cached;
    const batch = new GeometryBatch(this.assets);
    const material = this.assets.material(paint);
    material.side = THREE.DoubleSide;
    this.buildHull(batch, canopy, material);
    if (kind === 'rowing') {
      for (const side of [-1, 1]) batch.cylinder(this.assets.material('#626359'), side * 0.96, 0.60, 1.08, 0.025, 0.28);
    } else {
      const brass = this.assets.material('#b59660');
      batch.cylinder(brass, 0, 0.51, -0.85, 0.046, 0.72);
      batch.box(this.assets.material('#285c59'), 0, 0.77, -0.85, 0.34, 0.2, 0.14);
      batch.box(this.assets.material('#85543a', 'wood'), 0, 0.875, -0.85, 0.36, 0.025, 0.16);
      batch.add(this.assets.cylinder, brass, 0, 0.86, -0.94, 0.033, 0.1, 0.033, 0, Math.PI / 2);
    }
    const hull = batch.finish(new THREE.Group(), false);
    this.hulls.set(key, hull);
    return hull;
  }

  /** The launch borrowed for the crossing has a raked stem and a transom for the outboard. */
  private assiLaunch(): readonly THREE.Mesh[] {
    const batch = new GeometryBatch(this.assets);
    const brass = this.launchBrass;
    const blue = this.assets.material('#154656');
    const cream = this.assets.material('#ffe7b1');
    const mahogany = this.assets.material('#723b27');
    const teak = new THREE.MeshStandardMaterial({
      map: this.assets.material('#856347', 'wood').map, color: '#fff1db', roughness: 0.41,
    });
    this.assets.materials.add(teak);
    const stern = -2.5, bow = 3.21;
    const beam = (z: number) => 1.02 - (z < 0 ? 0.485 : 1) * (z / (z < 0 ? stern : bow)) ** 2.5;
    const sheer = (z: number) => (z < 0 ? 0.043 : 0.145) * (z / (z < 0 ? stern : bow)) ** 4;

    // Sweep adjacent strips off the same frame. Normals run smoothly fore and aft,
    // but break at the chines, painted strakes and bevels of the cap rail.
    const section = [new THREE.Vector2(0, -0.26)];
    const strake = (x: number, y: number, material: THREE.Material) => {
      const a = section[section.length - 1], b = new THREE.Vector2(x, y);
      const positions: number[] = [], indices: number[] = [], uv: number[] = [];
      for (const side of [-1, 1]) for (let i = 0; i <= 32; i++) {
        const z = THREE.MathUtils.lerp(stern, bow, side > 0 ? i / 32 : 1 - i / 32);
        const rake = 0.48 * Math.max(0, z / bow) ** 4;
        const at = positions.length / 3;
        for (const p of [a, b]) {
          positions.push(side * beam(z) * p.x, p.y + sheer(z), z + (p.y - 0.45) * rake);
          uv.push(0.045 + 0.55 * p.distanceTo(a), z * 0.42 + section.length * 0.31);
        }
        if (i) indices.push(at - 2, at - 1, at, at - 1, at + 1, at);
      }
      const strip = new THREE.BufferGeometry();
      strip.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      strip.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      strip.setIndex(indices);
      strip.computeVertexNormals();
      batch.add(strip, material, 0, 0, 0);
      strip.dispose();
      section.push(b);
    };
    strake(0.52, -0.26, blue);
    strake(0.79, -0.12, blue);
    strake(0.88, 0.005, this.assets.material('#124e55'));
    strake(0.94, 0.154, this.assets.material('#107d85'));
    strake(0.952, 0.165, this.assets.material('#0a606a'));
    strake(0.97, 0.301, this.assets.material('#14999e'));
    strake(0.975, 0.323, this.assets.material('#efaa46'));
    strake(0.994, 0.397, blue);
    strake(1.028, 0.408, mahogany);
    strake(1.034, 0.45, cream);
    const outline = new THREE.Shape([...section, ...section.slice(1).reverse().map(p => new THREE.Vector2(-p.x, p.y))]);
    const transom = new THREE.ExtrudeGeometry(outline, { depth: 0.074, bevelEnabled: false });
    batch.add(transom, blue, 0, sheer(stern), stern, beam(stern), 1, 1);
    transom.dispose();
    strake(1.034, 0.471, mahogany);
    strake(1.017, 0.49, teak);
    strake(0.929, 0.49, teak);
    strake(0.913, 0.472, teak);
    strake(0.87, 0.21, teak);
    strake(0.798, 0.043, teak);
    strake(0.54, -0.16, mahogany);
    strake(0, -0.16, mahogany);
    batch.beam(mahogany, new THREE.Vector3(0, -0.116, 2.869), new THREE.Vector3(0, 0.635, 3.23), 0.044, 0.069);

    const plank = (x: number, y: number, z: number, w: number, h: number, d: number) =>
      launchBlock(batch, teak, x, y, z, w, h, d, 0.009);
    for (let i = -3; i <= 3; i++) plank(i * 0.19, 0.055, 0, 0.182, 0.06, 4.72 - 0.16 * i * i);
    plank(0, 0.511, -2.46, 1.13, 0.045, 0.098);
    plank(0, 0.416, 2.235, 1.04, 0.058, 0.218);
    for (const z of [-1.42, 0, 1.42]) {
      batch.box(mahogany, 0, 0.35, z, beam(z) * 1.79, 0.082, 0.215);
      for (const dz of [-0.09, 0.09]) {
        const width = beam(z + dz) * 1.78;
        plank(0, 0.417, z + dz, width, 0.056, 0.172);
        for (const side of [-1, 1]) batch.cylinder(brass, side * (width / 2 - 0.054), 0.445, z + dz, 0.012, 0.006);
      }
    }

    const tyre = new THREE.LatheGeometry([[0.088, -0.036], [0.106, -0.049], [0.143, -0.047],
      [0.165, -0.031], [0.165, 0.031], [0.143, 0.047], [0.106, 0.049], [0.088, 0.036], [0.088, -0.036]]
      .map(([r, h]) => new THREE.Vector2(r, h)), 28);
    tyre.rotateX(Math.PI / 2 + 0.175);
    const rope = this.assets.material('#d6b477');
    for (const side of [-1, 1]) {
      for (const z of [-2.04, -1.42, -0.71, 0, 0.71, 1.42, 2.04]) {
        batch.beam(mahogany, new THREE.Vector3(side * beam(z) * 0.782, 0.045 + sheer(z), z),
          new THREE.Vector3(side * beam(z) * 0.906, 0.477 + sheer(z), z), 0.032, 0.051);
      }
      for (const z of [-0.073, 0, 0.073]) {
        const size = z ? 0.022 : 0.046;
        batch.add(this.assets.box, z ? cream : brass, side * 1.009, 0.36, z, 0.023, size, size, 0, Math.PI / 4);
      }
      batch.box(mahogany, side * 0.54, 0.34, 0, 0.088, 0.108, 4.4);
      for (const end of [-1, 1]) {
        // The side decks meet the thwarts rather than lying through their top faces.
        plank(side * 0.54, 0.406, end * 0.71, 0.28, 0.056, 1.05);
        plank(side * 0.54, 0.406, end * 1.86, 0.244, 0.056, 0.512);
        const z = end * 1.12, h = sheer(z), x = beam(z);
        const slope = (beam(z + 0.08) - beam(z - 0.08)) / 0.16;
        batch.add(tyre, this.assets.material('#242a2d'), side * (x + 0.017), 0.211 + h, z,
          1, 1, 1, Math.atan2(side, -slope));
        batch.cylinder(brass, side * (x - 0.023), 0.511 + h, z, 0.017, 0.05);
        batch.line(brass, new THREE.Vector3(side * (beam(z - 0.083) - 0.023), 0.537 + h, z - 0.083),
          new THREE.Vector3(side * (beam(z + 0.083) - 0.023), 0.537 + h, z + 0.083), 0.012);
        const tie = [[-0.023, 0.53, -0.02], [0.045, 0.503, -0.018], [0.102, 0.36, -0.01],
          [0.042, 0.285, 0], [-0.019, 0.326, 0], [0.006, 0.39, 0.01],
          [0.049, 0.428, 0.018], [0.047, 0.504, 0.02], [-0.023, 0.53, 0.02]]
          .map(([dx, y, dz]) => new THREE.Vector3(side * (x + dx), h + y, z + dz));
        const cord = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tie), 18, 0.01, 6);
        batch.add(cord, rope, 0, 0, 0);
        cord.dispose();
      }
    }
    tyre.dispose();
    batch.cylinder(brass, 0.388, 0.486, 2.235, 0.027, 0.092);
    batch.cylinder(brass, 0.388, 0.533, 2.235, 0.044, 0.018);
    for (let i = 0; i < 3; i++) {
      batch.add(this.assets.ring, rope, 0.388, 0.454 + i * 0.017, 2.235, 0.079, 0.087, 0.1, 0, Math.PI / 2);
    }
    // The clamps and tilt pin stay on the transom as the motor steers.
    batch.cylinder(blue, 0, 0.414, -2.733, 0.044, 0.378, Math.PI / 2);
    for (const side of [-1, 1]) {
      const x = side * 0.151;
      batch.box(blue, x, 0.414, -2.62, 0.046, 0.069, 0.234);
      batch.box(blue, x, 0.461, -2.523, 0.071, 0.17, 0.041);
      batch.box(blue, x, 0.548, -2.46, 0.072, 0.032, 0.169);
      batch.cylinder(brass, side * 0.191, 0.414, -2.733, 0.031, 0.014, Math.PI / 2);
    }
    this.launchConsole(batch, teak);
    return batch.finish(new THREE.Group(), false);
  }

  private launchConsole(batch: GeometryBatch, teak: THREE.MeshStandardMaterial): void {
    const brass = this.launchBrass;
    const enamel = this.assets.material('#165961');
    const dial = this.assets.material('#fff0c7');
    const black = this.assets.material('#212f32');
    launchBlock(batch, enamel, 0, 0.101, -0.64, 0.378, 0.041, 0.224, 0.013);
    launchBlock(batch, teak, 0, 0.674, -0.782, 0.446, 0.032, 0.224, 0.01);
    launchBlock(batch, enamel, 0, 0.793, -0.782, 0.436, 0.212, 0.224, 0.034);
    launchBlock(batch, black, 0, 0.798, -0.894, 0.377, 0.157, 0.021, 0.01);
    launchBlock(batch, teak, 0, 0.913, -0.782, 0.467, 0.036, 0.258, 0.012);
    for (const side of [-1, 1]) {
      const x = side * 0.122;
      batch.beam(enamel, new THREE.Vector3(side * 0.146, 0.112, -0.64), new THREE.Vector3(x, 0.67, -0.782), 0.072, 0.061);
      batch.add(this.assets.cylinder, brass, x, 0.807, -0.905, 0.048, 0.018, 0.048, 0, Math.PI / 2);
      batch.add(this.assets.cylinder, dial, x, 0.807, -0.915, 0.038, 0.006, 0.038, 0, Math.PI / 2);
      batch.box(black, x + side * 0.006, 0.815, -0.92, 0.005, 0.036, 0.005, 0, -side * 0.6);
    }
    batch.add(this.assets.cylinder, brass, 0, 0.86, -0.943, 0.029, 0.102, 0.029, 0, Math.PI / 2);
    batch.cylinder(brass, 0.221, 0.774, -0.765, 0.047, 0.043, Math.PI / 2);
    batch.line(brass, new THREE.Vector3(0.235, 0.774, -0.765), new THREE.Vector3(0.26, 0.957, -0.65), 0.011);
    batch.ball(this.assets.material('#b54225'), 0.26, 0.957, -0.65, 0.03, 0.037, 0.03);
  }

  /** Adds copies of a fitting that is the same on every boat, sharing one geometry. */
  private attach(parent: THREE.Object3D, key: string, build: (batch: GeometryBatch) => void): void {
    const meshes = this.assets.sharedModel(`boat-${key}`, () => {
      const batch = new GeometryBatch(this.assets);
      build(batch);
      return batch.finish(new THREE.Group(), false);
    });
    for (const source of meshes) parent.add(freeze(source.clone()));
  }

  private createWakeGeometry(): THREE.BufferGeometry {
    const wake = new THREE.BufferGeometry();
    const vertices: number[] = [], colors: number[] = [], faces: number[] = [];
    for (const side of [-1, 1]) for (let strip = 0; strip < 3; strip++) {
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const start = vertices.length / 3;
        const ripple = Math.sin(i * 1.55 + strip * 3 + side);
        const x = 0.11 + Math.sqrt(t) * (0.43 + strip * 0.36) + ripple * 0.053;
        const width = (0.092 + t * 0.10) * (1 + ripple * 0.37);
        for (let k = -1; k <= 1; k++) {
          vertices.push(side * (x + k * width), 0, -t * (1 - 0.11 * strip));
          colors.push(1, 1, 1, k === 0 ? (1 - t) * (0.78 + 0.22 * ripple) : 0);
        }
        if (i) for (let j = start; j < start + 2; j++) faces.push(j - 3, j, j - 2, j, j + 1, j - 2);
      }
    }
    wake.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    wake.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
    wake.setIndex(faces);
    return wake;
  }

  private addOars(actor: BoatActor): void {
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.96, 0.76, 1.08);
      actor.group.add(pivot);
      this.attach(pivot, `oar:${side}`, batch => {
        const wood = this.assets.material('#8a6644', 'wood');
        batch.line(wood, new THREE.Vector3(-side * 0.88, 0, 0), new THREE.Vector3(side * 2.37, 0, 0), 0.028);
        batch.box(wood, side * 2.35, 0, 0, 0.64, 0.055, 0.24);
        // The painted tip is wood too, so the whole oar is drawn at once.
        batch.box(this.assets.material('#476c67', 'wood'), side * 2.47, 0.033, 0, 0.22, 0.016, 0.25);
      });
      actor.oars.push({ pivot, side });
    }
  }

  private launchOutboard(batch: GeometryBatch): void {
    const navy = this.assets.material('#243946');
    const rubber = this.assets.material('#131f25');
    const alloy = this.assets.material('#879a9e');
    const leg = new THREE.CylinderGeometry(0.115, 0.054, 0.705, 10);
    batch.add(leg, navy, 0, 0.147, -0.053, 1, 1, 1.45);
    leg.dispose();
    batch.ball(navy, 0, -0.239, -0.047, 0.065, 0.069, 0.126);
    batch.box(alloy, 0, -0.139, -0.076, 0.212, 0.017, 0.307);
    launchBlock(batch, alloy, 0, 0.537, -0.04, 0.367, 0.116, 0.49, 0.037);
    launchBlock(batch, rubber, 0, 0.597, -0.04, 0.375, 0.032, 0.5, 0.012);
    launchBlock(batch, navy, 0, 0.748, -0.045, 0.4, 0.298, 0.568, 0.073);
    for (const side of [-1, 1]) {
      const x = side * 0.2;
      batch.add(this.assets.box, this.assets.material('#de562f'), x, 0.698, -0.04, 0.008, 0.029, 0.368, 0, -0.085);
      batch.add(this.assets.box, this.assets.material('#ffe6ac'), x, 0.723, -0.04, 0.008, 0.01, 0.368, 0, -0.085);
      for (const y of [0.763, 0.785, 0.807]) batch.box(rubber, x, y, -0.154, 0.009, 0.011, 0.146);
    }
  }

  private addMotor(actor: BoatActor, launch: boolean): void {
    const motor = new THREE.Group();
    motor.position.set(0, 0, -2.8);
    actor.group.add(motor);
    const metal = this.assets.material('#555d59');
    const dark = this.assets.material('#303a3a');
    this.attach(motor, launch ? 'assi-outboard' : 'motor', batch => {
      if (launch) return this.launchOutboard(batch);
      batch.ball(dark, 0, 0.63, 0, 0.28, 0.24, 0.31);
      batch.box(metal, 0, 0.55, 0, 0.45, 0.19, 0.44);
      batch.box(this.assets.material('#bf643f'), 0, 0.66, 0.28, 0.32, 0.065, 0.018);
      batch.cylinder(metal, 0, 0.14, -0.07, 0.07, 0.72);
      batch.box(metal, 0, 0.37, 0.25, 0.46, 0.10, 0.35);
      for (const side of [-1, 1]) batch.cylinder(metal, side * 0.18, 0.48, 0.34, 0.031, 0.31);
    });
    actor.motor = motor;
    const propeller = new THREE.Group();
    propeller.position.set(0, -0.26, -0.20);
    motor.add(propeller);
    this.attach(propeller, 'propeller', blades => {
      blades.ball(metal, 0, 0, 0, 0.065, 0.065, 0.10);
      for (let i = 0; i < 3; i++) {
        const angle = i * Math.PI * 2 / 3;
        blades.box(this.assets.material('#978766'), Math.cos(angle) * 0.095, Math.sin(angle) * 0.095, 0, 0.19, 0.063, 0.033, 0, angle);
      }
    });
    actor.propeller = propeller;
    const wheel = new THREE.Group();
    wheel.position.set(0, 0.86, -0.99);
    actor.group.add(wheel);
    this.attach(wheel, launch ? 'assi-wheel' : 'wheel', rim => {
      const grip = new THREE.TorusGeometry(0.205, 0.016, 8, launch ? 56 : 40);
      rim.add(grip, launch ? this.assets.material('#713421') : dark, 0, 0, 0);
      grip.dispose();
      const brass = launch ? this.launchBrass : this.assets.material('#b59660');
      rim.add(this.assets.cylinder, brass, 0, 0, 0, 0.044, 0.052, 0.044, 0, Math.PI / 2);
      rim.add(this.assets.cylinder, dark, 0, 0, 0, 0.031, 0.056, 0.031, 0, Math.PI / 2);
      if (launch) rim.add(this.assets.cylinder, brass, 0, 0, -0.031, 0.018, 0.012, 0.018, 0, Math.PI / 2);
      for (const angle of [-Math.PI / 2, 0.26, Math.PI - 0.26]) {
        const x = Math.cos(angle), y = Math.sin(angle);
        if (launch) {
          rim.box(brass, x * 0.118, y * 0.118, 0, 0.167, 0.029, 0.014, 0, angle);
          rim.cylinder(brass, x * 0.205, y * 0.205, 0, 0.019, 0.031, angle);
        } else rim.line(brass, new THREE.Vector3(), new THREE.Vector3(x * 0.2, y * 0.2, 0), 0.01);
      }
    });
    actor.wheel = wheel;
  }

  private addLanding(actor: BoatActor): void {
    const dock = actor.body.dock;
    if (!dock) return;
    const plank = new THREE.Group();
    plank.name = 'Walkable boarding gangway';
    this.attach(plank, 'plank', batch => {
      for (const side of [-1, 1]) batch.box(this.assets.material('#ad8b61', 'wood'), side * 0.16, 0, 0, 0.30, 0.07, 1);
      for (let i = 0; i < 7; i++) batch.box(this.assets.material('#886a47', 'wood'), 0, 0.04, -0.43 + i * 0.14, 0.62, 0.018, 0.024);
    });
    this.root.add(plank);
    actor.plank = plank;
    const sign = new GeometryBatch(this.assets);
    sign.cylinder(this.assets.material('#716047', 'wood'), dock.landing.x - 0.2, dock.landing.y + 0.70, dock.z + 2.2, 0.042, 1.4);
    sign.sign(dock.kind === 'motor' ? 97 : 98, dock.landing.x - 0.2, dock.landing.y + 1.23, dock.z + 2.2, 1.6, 0.31, Math.PI / 2);
    sign.finish(this.root, false);
  }

  private cruiseGeometry(): readonly THREE.Mesh[] {
    const batch = new GeometryBatch(this.assets);
    const white = this.assets.material('#e9e4d1');
    const blue = this.assets.material('#293f4b');
    const glass = this.assets.material('#4f6970');
    const metal = this.assets.material('#b7b7a6');
    const outline = new THREE.Shape();
    outline.moveTo(-4.05, -11.75);
    outline.lineTo(-4.05, 9.0);
    outline.lineTo(-2.7, 12.3);
    outline.lineTo(2.7, 12.3);
    outline.lineTo(4.05, 9.0);
    outline.lineTo(4.05, -11.75);
    outline.closePath();
    const hull = new THREE.ExtrudeGeometry(outline, { depth: 1.25, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: 0.08, bevelThickness: 0.05 });
    hull.rotateX(Math.PI / 2);
    hull.translate(0, 1.0, 0);
    batch.add(hull, blue, 0, 0, 0);
    hull.dispose();
    batch.box(white, 0, 1.08, -0.3, 8.65, 0.24, 24.5);
    batch.box(white, 0, 2.21, -1.0, 7.45, 2.30, 19.8);
    batch.box(white, 0, 3.45, -0.5, 8.55, 0.24, 22.6);
    batch.box(white, 0, 5.88, -1.0, 8.6, 0.20, 21);
    for (const side of [-1, 1]) {
      batch.box(white, side * 4.04, 3.95, -1.0, 0.22, 0.79, 20.6);
      for (const end of [-1, 1]) {
        batch.add(this.assets.box, white, side * 3.9, 4.64, end * 8.2, 0.32, 2.74, 1.20, 0, end * 0.52);
      }
      for (let i = 0; i < 9; i++) {
        batch.box(glass, side * 3.746, 2.32, -9.5 + i * 2.15, 0.04, 1.58, 1.91);
        batch.cylinder(metal, side * 3.8, 4.65, -9.5 + i * 2.15, 0.053, 2.25);
        batch.box(metal, side * 4.1, 4.37, -9.5 + i * 2.4, 0.06, 0.055, 2.42);
        batch.cylinder(metal, side * 4.1, 3.95, -9.5 + i * 2.4, 0.034, 0.88);
      }
      batch.box(blue, side * 3.78, 1.37, -1.0, 0.05, 0.18, 20);
      batch.sign(96, side * 4.08, 0.49, 0, 5.2, 0.76, side * Math.PI / 2);
      for (const z of [-8, 0, 8]) {
        batch.add(this.assets.ring, this.assets.material('#c47042'), side * 4.12, 4.07, z, 0.32, 0.32, 0.32, Math.PI / 2);
      }
    }
    batch.box(white, 0, 4.40, 7.5, 4.1, 1.6, 3.8);
    batch.box(glass, 0, 4.58, 9.42, 3.55, 0.91, 0.06);
    batch.cylinder(metal, 0, 6.64, 7.6, 0.04, 2.8);
    // Rope ladders over both sides of the bow deck, for anyone climbing aboard from the water.
    const rope = this.assets.material('#8a7454');
    const rung = this.assets.material('#6d5436', 'wood');
    for (const side of [-1, 1]) {
      for (const dz of [-0.28, 0.28]) {
        batch.line(rope, new THREE.Vector3(side * 4.36, 1.18, CRUISER_DECK.ladder[0].z + dz), new THREE.Vector3(side * 4.4, -0.85, CRUISER_DECK.ladder[0].z + dz), 0.026);
      }
      for (let y = 0.95; y > -0.85; y -= 0.36) batch.box(rung, side * (4.36 + (1.18 - y) * 0.02), y, CRUISER_DECK.ladder[0].z, 0.05, 0.045, 0.6);
    }
    for (let i = 0; i < 14; i++) {
      const x = (i % 2 ? -1 : 1) * (1.5 + this.random() * 1.0);
      const z = -8.0 + Math.floor(i / 2) * 2.2;
      batch.box(this.assets.material('#a38c63'), x, 3.99, z, 0.55, 0.08, 0.56);
      batch.box(this.assets.material('#a38c63'), x, 4.26, z - 0.28, 0.55, 0.58, 0.065);
      if (i < 8) {
        batch.ball(this.assets.material(i % 3 ? '#a48665' : '#7b9490'), x, 4.35, z, 0.18, 0.32, 0.14);
        batch.ball(this.assets.material('#b68c69'), x, 4.82, z, 0.12, 0.15, 0.12);
      }
    }
    return batch.finish(new THREE.Group(), false);
  }

  get debug() {
    return [...this.actors.values()].map(actor => {
      this.point.copy(PASSENGER_SEAT);
      this.passengerPose(actor, this.point, this.rotation);
      return {
        id: actor.body.id, kind: actor.body.kind, x: actor.body.x, z: actor.body.z, yaw: actor.body.yaw,
        velocity: [actor.body.vx, actor.body.vz],
        speed: boatSpeed(actor.body), throttle: actor.body.throttle, grounding: actor.body.grounding,
        collisions: actor.body.collisions, anchored: actor.body.anchored, passenger: this.point.toArray(),
        crew: actor.boatman?.debug ?? (actor.lowCrew ? { seated: true, detailed: false } : null),
        crewId: actor.boatman?.group.uuid ?? actor.lowCrew?.uuid ?? null,
        oars: actor.oars.map(oar => oar.pivot.rotation.toArray().slice(0, 3)),
        propeller: actor.propeller?.rotation.z ?? null, landing: boatLanding(actor.body)?.toArray() ?? null,
      };
    });
  }
}
