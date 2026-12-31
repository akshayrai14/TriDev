import * as THREE from 'three';
import type { BoatActor, BoatFleet } from './BoatFleet';
import type { BoatAudioState } from './audio';
import { DECK_WALK_X, DECK_WALK_Y, type BoatBody } from './boatMath';
import type { B2 } from './B2';
import type { Traveler } from './Traveler';
import { GeometryBatch, type WorldAssets } from './geometry';
import { GRILLE_BADGE, kiteBadge, StreetCar } from './StreetCar';
import { Nandi } from './Nandi';
import { NamoDrummer, drumTime } from './NamoDrummer';
import { RIVER_PRELUDE, type Playback, type Scene } from './screenplay';
import { groundAt } from './ghatMath';
import { BRIDGE, LANDING } from './navik';
import { markReflected } from './riverMirror';

const { smoothstep, smootherstep, lerp } = THREE.MathUtils;
const { x, z } = LANDING;
const dock = new THREE.Vector3(x - 1.17, groundAt(x - 1.17, z) + 0.016, z);
const bank = new THREE.Vector3(dock.x, groundAt(dock.x, z + 0.48) + 0.016, z + 0.48);
const guide = new THREE.Vector3(x - 0.96, groundAt(x - 0.96, z - 0.81) + 0.83, z - 0.81);
const faceAdi = Math.atan2(bank.x - guide.x, bank.z - guide.z);
const faceBittu = faceAdi - Math.PI;
const seat = new THREE.Vector3(0, 0.51, 1.42);
const bow = new THREE.Vector3(0, 0.74, 3.21);
const helmZ = -1.42;
const approachTime = 3.89, passageTime = approachTime + 5.33;
const keyScale = 0.83;

// Ease the first and last strides without speeding up halfway down the plank.
function crossing(u: number) {
  const edge = 0.12;
  if (u < edge) return u * u / (2 * edge * (1 - edge));
  if (u > 1 - edge) return 1 - (1 - u) ** 2 / (2 * edge * (1 - edge));
  return (u - edge / 2) / (1 - edge);
}

function span(plank: THREE.Group, from: THREE.Vector3, to: THREE.Vector3) {
  plank.position.lerpVectors(from, to, 0.5);
  plank.lookAt(to);
  plank.position.y -= 0.052;
  plank.scale.z = from.distanceTo(to);
}

function boatKey(assets: WorldAssets, brass: THREE.Material) {
  const root = new THREE.Group();
  const batch = new GeometryBatch(assets);
  const patina = assets.material('#653d1f');
  kiteBadge(batch, brass, assets.material('#15464b'));
  const shaft = new THREE.LatheGeometry([[0, -0.231], [0.009, -0.231], [0.011, -0.223],
    [0.01, -0.165], [0.014, -0.161], [0.014, -0.154], [0.009, -0.151], [0.012, -0.088],
    [0.018, -0.081], [0.017, -0.071], [0.013, -0.065], [0.018, -0.056], [0, -0.044]]
    .map(([r, h]) => new THREE.Vector2(r, h)), 24);
  batch.add(shaft, brass, 0, 0, 0);
  shaft.dispose();
  for (const y of [-0.073, -0.079, -0.156]) {
    const r = y < -0.1 ? 0.014 : 0.018;
    batch.add(assets.ring, patina, 0, y, 0, r, r, r, 0, Math.PI / 2);
  }
  for (const [y, w, h] of [[-0.183, 0.045, 0.012], [-0.195, 0.027, 0.014], [-0.21, 0.037, 0.016]])
    batch.box(brass, w * 0.5, y, 0, w, h, 0.012);
  batch.finish(root);
  return root;
}

/** Borrow the actual launch and sample one timeline for the hull, crew,
 * water and lens. Replaying a line must not accumulate travel. */
export class NamoArrival {
  focus = 0;
  private readonly boat: BoatActor;
  private proximity = 0;
  private readonly before: BoatBody;
  private readonly waveTime: number;
  private readonly board: THREE.Group;
  private readonly drummer: NamoDrummer;
  private preview?: { kite: StreetCar; herd: Nandi };
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly track = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly brass = new THREE.MeshStandardMaterial({ color: '#efa94f', emissive: '#bd610e',
    emissiveIntensity: 0.38, metalness: 0.73, roughness: 0.29, envMapIntensity: 2.1 });
  private readonly key: THREE.Group;
  private readonly gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.035),
    new THREE.MeshStandardMaterial({ color: '#58c4bb', emissive: '#06686a', emissiveIntensity: 0.56,
      roughness: 0.14, metalness: 0.48, envMapIntensity: 2.1 }));

  constructor(private readonly boats: BoatFleet, private readonly scene: THREE.Scene, private readonly adi: Traveler,
    private readonly b2: B2, private readonly assets: WorldAssets,
    private readonly prewarm: (object: THREE.Object3D) => void) {
    prewarm(adi.group);
    markReflected(b2.group);
    this.boat = boats.getBoat('assi-motor');
    this.before = { ...this.boat.body };
    this.boat.playerAtWheel = true;
    this.boat.body.anchored = false;
    this.board = this.boat.plank!.clone();
    span(this.board, seat, bow);
    this.board.visible = false;
    this.boat.group.add(this.board);
    this.waveTime = boats.physics.waves.time;
    this.drummer = new NamoDrummer(assets);
    scene.add(this.drummer.group);
    this.key = boatKey(assets, this.brass);
    this.key.visible = false;
    this.gem.position.z = 0.012;
    this.gem.scale.z = 0.52;
    this.key.add(this.gem);
    scene.add(this.key);
    prewarm(this.drummer.group);
    prewarm(this.key);
  }

  // Sample the two moving boards under each shoe, not just under the hips.
  private support = (forward: number) => {
    const foot = this.adi.group.position.x - forward;
    if (foot <= dock.x) return dock.y;
    const from = foot < this.a.x ? dock : this.b;
    return lerp(this.a.y, from.y, (foot - this.a.x) / (from.x - this.a.x));
  };

  audio(): BoatAudioState {
    const { vx, vz, steer } = this.boat.body;
    const speed = Math.hypot(vx, vz) * this.proximity;
    return { kind: speed > 0.05 ? 'motor' : null, speed, throttle: Math.min(0.53, speed / 9), steer, stroke: 0, impact: 0 };
  }

  compose(line: Scene, cursor: Playback, camera: THREE.PerspectiveCamera, still: boolean) {
    const { shot } = line;
    const { progress: u, level } = cursor;
    const t = still ? 0.5 : smoothstep(u, 0, 1);
    const panorama = shot === 'panorama';
    const sailing = panorama || shot === 'approach' || shot === 'helm';
    const afloat = sailing || shot === 'landing';
    const body = this.boat.body;
    const boat = this.boat.group;
    const girl = this.b2.group;
    const player = this.adi.group;
    const split = approachTime / passageTime;
    // Extend the launch's braking curve upstream. Position and speed meet
    // the first spoken line without a cut, a stopped boat or a second clock.
    const passage = panorama ? (u - 1) * RIVER_PRELUDE / passageTime
      : shot === 'approach' ? u * split : shot === 'helm' ? lerp(split, 1, u) : 1;
    const remaining = 1 - passage;
    const shoreTime = shot === 'drum' ? 4.2 * u : shot === 'eyes' ? 4.2 + 6.1 * u : shot === 'reply' ? 10.3 + 3.05 * u
      : shot === 'vow' ? 13.35 + 4.8 * u : shot === 'crossing' ? 18.15 + 5.18 * u : 0;
    const clock = RIVER_PRELUDE + passageTime * passage + (sailing ? 0 : 4.8 * (afloat ? u : 1) + shoreTime);
    this.drummer.pose(clock, drumTime(line, u), still);
    this.boats.physics.waves.update(this.waveTime + clock);
    body.x = x + 3.23 + 26 * remaining ** 2;
    body.z = z + 3.4 * remaining ** 3;
    body.yaw = -Math.PI / 2 - Math.atan(remaining * 0.196);
    body.vx = -52 / passageTime * remaining;
    body.vz = -10.2 / passageTime * remaining ** 2;
    const boatSpeed = Math.hypot(body.vx, body.vz);
    this.proximity = panorama ? lerp(0.18, 0.63, smoothstep(u, 0.1, 1)) : 0.63;
    body.steer = remaining * (0.26 + Math.sin(clock * 1.25) * 0.5);
    body.stroke = 14 * (1 - remaining ** 2);
    player.position.set(body.x, 0, body.z);
    this.boats.update(player.position, body.id, still, true);
    const plank = this.boat.plank!;
    this.board.visible = plank.visible = !sailing;
    if (!sailing) {
      boat.localToWorld(this.a.copy(bow));
      boat.localToWorld(this.b.copy(seat));
      span(plank, this.a, dock);
    }
    const wide = 1 / Math.min(1, camera.aspect);
    const tall = wide > 1.15;
    player.visible = true;
    const reveal = shot === 'crossing' && u >= 0.48;
    if (this.preview?.kite.group.visible && !reveal) {
      this.adi.setPack(true);
      this.adi.setRig(null);
      this.preview.kite.group.visible = this.preview.herd.group.visible = false;
    }
    const voice = line.speaker === 'B2' ? level : 0;
    this.key.visible = shot === 'crossing' && !reveal || shot === 'vow';
    let fov = 48;
    if (afloat) {
      const boards = this.board.scale.z + plank.scale.z;
      if (sailing) {
        if (girl.parent !== boat) boat.add(girl);
        const release = shot === 'helm' ? smoothstep(u, 0.76, 1) : 0;
        const rise = smoothstep(release, 0.21, 1);
        girl.position.set(-DECK_WALK_X * rise, lerp(0.55, 0.83 + DECK_WALK_Y, rise), helmZ);
        girl.rotation.set(0, -0.48 * Math.sin(rise * Math.PI), 0);
        this.b2.pilot(clock, voice, this.boat.wheel!, still, release, boatSpeed);
      } else {
        if (girl.parent !== this.scene) this.scene.add(girl);
        const deck = seat.z - helmZ;
        const total = deck + boards + 0.84;
        const d = crossing(u) * total;
        const turn = smoothstep(d, total - 1.14, total - 0.04);
        if (d < deck) {
          const join = smoothstep(d, deck - 1.32, deck);
          girl.position.set(-DECK_WALK_X * (1 - join), lerp(DECK_WALK_Y, seat.y, join), helmZ + d);
          boat.localToWorld(girl.position);
        } else if (d < deck + this.board.scale.z) {
          girl.position.lerpVectors(this.b, this.a, (d - deck) / this.board.scale.z);
        } else {
          girl.position.lerpVectors(this.a, dock, Math.min(1, (d - deck - this.board.scale.z) / plank.scale.z));
        }
        girl.position.y += 0.83;
        girl.position.lerp(guide, Math.max(0, 1 - (total - d) / 0.84));
        girl.rotation.set(0, body.yaw - 1.21 * smoothstep(d, total - 1.28, total - 0.69)
          + (faceAdi - body.yaw + 1.21) * smoothstep(turn, 0.52, 1), 0);
        this.b2.walk(clock, voice, d, smoothstep(d, 0, 0.31) * (1 - smoothstep(d, total - 0.39, total)), still);
      }
      const rise = sailing ? 0 : smoothstep(u, 0.01, 0.2);
      const step = sailing ? 0 : crossing(THREE.MathUtils.clamp((u - 0.17) / 0.63, 0, 1));
      const distance = step * (boards + 0.48);
      if (distance < this.board.scale.z) {
        player.position.lerpVectors(seat, bow, distance / this.board.scale.z);
        player.position.y = lerp(-0.3, player.position.y, rise);
        boat.localToWorld(player.position);
      } else {
        player.position.lerpVectors(this.a, dock, Math.min(1, (distance - this.board.scale.z) / plank.scale.z));
        player.position.lerp(bank, Math.max(0, (distance - boards) / 0.48));
      }
      const turn = smoothstep(passage, 0.27, 0.51) * (1 - smoothstep(passage, 0.84, 1));
      player.rotation.set(0, lerp(body.yaw, faceBittu, sailing ? 0 : smoothstep(u, 0.66, 0.93)) + turn * 1.08, 0);
      this.adi.disembark(distance, 1 - rise, clock, sailing ? undefined : this.support, boards + 0.48);
      this.adi.speak(clock, line.speaker === 'Adi' ? level : 0, true, still, 1 - smoothstep(passage, 0.12, 0.34));
      if (turn) this.adi.lookBack(turn);
      if (!sailing) this.adi.lookBack(0.53 * smoothstep(u, 0.83, 1));
      const alongside = still ? 0.5 : smoothstep(passage, 0, 1);
      const release = smoothstep(passage, 0.875, 1);
      const follow = sailing ? 0 : smoothstep(u, 0, 0.92);
      // Widen the lens on phones instead of backing through the next moored boat.
      const distanceToHull = Math.max(3.45, 4.65 / camera.aspect);
      const boom = Math.min(distanceToHull, 5.9);
      const sideFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(24)) * distanceToHull / boom));
      fov = lerp(sideFov, 48, follow);
      boat.localToWorld(camera.position.set(boom + 0.8 * release,
        1.56 - 0.19 * alongside + 0.49 * release, 0.98 - 1.64 * alongside));
      boat.localToWorld(this.target.set(0, (tall ? 0.77 : 1) + release * 0.24, 0.1 - 0.19 * alongside));
      if (panorama) {
        // Look along the waterfront on phones, stacking the ghats, bridge and sunrise.
        const narrow = 1 - smoothstep(camera.aspect, 0.46, 1.64);
        const sweep = smootherstep(u, -0.075, 0.53);
        const azimuth = lerp(-0.26 - 0.59 * narrow, 0.66 - 1.08 * narrow, sweep);
        const settle = still ? 1 : smootherstep(u, 0.2, 0.97);
        // Orbit the moving two-shot. The extra reach, velocity and acceleration
        // all vanish at the handoff; reduced motion keeps just a short pull-in.
        const reach = still ? 0.1 * (1 - smootherstep(u, 0.25, 1)) : (1 - u) ** 3 * (1 + 3 * u);
        this.track.subVectors(camera.position, this.target);
        const yaw = lerp(azimuth, Math.atan2(this.track.x, this.track.z), settle);
        const radius = Math.hypot(this.track.x, this.track.z) + (112 + 24 * narrow) * reach;
        this.target.x -= 48 * reach * (1 - settle);
        this.target.y += 24 * reach;
        camera.position.set(this.target.x + Math.sin(yaw) * radius, camera.position.y + 58 * reach,
          this.target.z + Math.cos(yaw) * radius);
        fov = lerp(Math.max(sideFov, 61 + 19 * narrow), sideFov, settle);
      }
      if (!sailing) {
        this.track.set(x + 3.6, 2.22 + 0.36 * t, z + 3.32 * Math.max(1, wide * 0.77));
        camera.position.lerp(this.track, follow);
        this.track.lerpVectors(player.position, girl.position, 0.42);
        this.track.y += 0.61;
        this.target.lerp(this.track, smoothstep(u, 0, 0.36));
      }
    } else {
      if (girl.parent !== this.scene) this.scene.add(girl);
      girl.position.copy(guide);
      girl.rotation.set(0, faceAdi, 0);
      player.position.copy(bank);
      const listen = shot === 'drum' ? 1 - smoothstep(u, 0.72, 1) : 0;
      player.rotation.set(0, faceBittu + 0.36 * listen, 0);
      this.adi.disembark(3, 0, clock);
      this.a.copy(bank).y += 1.457;
      const gesture = shot === 'eyes' ? smoothstep(u, 0.08, 0.29) * (1 - smoothstep(u, 0.52, 0.91)) * 0.7
        : shot === 'vow' ? smoothstep(u, 0.07, 0.37) : shot === 'crossing' ? 1 - smoothstep(u, 0.12, 0.42) : 0;
      const glance = shot === 'vow' ? smoothstep(u, 0.21, 0.43) * (1 - smoothstep(u, 0.65, 0.89))
        : shot === 'crossing' ? smoothstep(u, 0.04, 0.18) : 0;
      this.b2.faceToFace(clock, voice, this.a, still, gesture, glance);
      this.b2.eyes(this.b);
      const reply = shot === 'reply' ? smoothstep(u, 0.08, 0.25) * (1 - smoothstep(u, 0.6, 0.98)) : 0;
      this.track.copy(this.b).lerp(this.drummer.eyes, listen);
      this.adi.meetEyes(this.track, clock, line.speaker === 'Adi' ? level : 0, reply, glance, still);
      const reverse = shot === 'reply';
      const subject = reverse ? this.a : this.b;
      const listener = reverse ? this.b : this.a;
      this.key.position.lerpVectors(this.a, this.b, 0.5);
      this.key.position.y -= 0.14 - (still ? 0 : Math.sin(clock * 2.7) * 0.025);
      const float = shot === 'vow' ? smoothstep(u, 0.29, 0.66) : 1;
      if (shot === 'vow') {
        this.b2.openPalm(this.track);
        this.track.y += 0.044;
        this.key.position.lerp(this.track, 1 - float);
      }
      this.key.scale.setScalar(keyScale * (shot === 'vow' ? smoothstep(u, 0.16, 0.28) : 1));
      this.target.copy(subject);
      this.target.y -= 0.067;
      this.target.z += reverse ? -0.083 / wide : 0.084 / wide;
      camera.position.copy(listener);
      camera.position.x += (tall ? 0.46 : 0.6) - 0.09 * t;
      camera.position.y += 0.035;
      camera.position.z += (reverse ? -1 : 1) * (tall ? 0.59 : 0.19);
      fov = 30;
      if (shot === 'drum') {
        if (u < 0.52 || still) {
          this.target.copy(this.drummer.eyes);
          this.target.y -= 0.117;
          this.target.z += 0.113;
          camera.position.copy(this.target);
          camera.position.x += (1.58 - 0.45 * t) * Math.max(1, wide * 0.86);
          camera.position.y -= 0.067;
          camera.position.z += 1.09 + 0.34 * t;
          fov = 32;
        } else {
          this.target.copy(this.a);
          this.target.y -= 0.09;
          camera.position.copy(this.target);
          camera.position.x -= 0.63 - 0.33 * t;
          camera.position.y += 0.08;
          camera.position.z -= tall ? 1.88 : 1.43;
        }
      }
      if (shot === 'vow' || shot === 'crossing') {
        const orbit = shot === 'vow' ? t : still ? 0.5 : 1;
        fov = 34;
        this.target.lerpVectors(this.a, this.b, 0.5);
        this.target.y -= 0.16;
        camera.position.copy(this.target);
        camera.position.x += (3.12 - orbit * 0.7) * (tall ? wide * 1.105 : wide);
        camera.position.z += 1.13 - orbit * 1.3;
        camera.position.y += 0.19 + 0.16 * orbit;
      }
      if (shot === 'crossing') {
        // Match the cut on the key's diamond, across the river to the Kite.
        if (!this.preview) {
          const kite = new StreetCar(this.assets, BRIDGE.z, 'car', true);
          const herd = new Nandi(this.assets);
          this.scene.add(kite.group, herd.group);
          this.preview = { kite, herd };
          this.prewarm(kite.group);
          this.prewarm(herd.group);
        }
        const { kite, herd } = this.preview;
        kite.group.visible = herd.group.visible = reveal;
        const key = this.key.position;
        const close = 0.325 * wide;
        if (!reveal && !still) {
          const push = smoothstep(u, 0.02, 0.48);
          key.y += 0.16 * push;
          this.target.lerp(key, push);
          this.track.copy(key).x += close * keyScale;
          camera.position.lerp(this.track, push);
        } else if (reveal) {
          this.adi.setPack(false);
          kite.rollIn(-6 - (1 - u) * 2.5);
          kite.pose(0);
          kite.seatDriver(this.adi);
          this.adi.update(0, 0, false, clock);
          herd.draw(kite, camera, (u - 1) * 5.18);
          const pull = still ? 1 : smoothstep(u, 0.48, 1);
          // Land on the grille badge, then find Adi through the windscreen.
          // Save the wide view of the road behind him for the hoofbeats.
          key.set(kite.x - GRILLE_BADGE.z, BRIDGE.surface + GRILLE_BADGE.y, kite.z);
          const lift = smoothstep(pull, 0.12, 0.96);
          this.target.copy(key).lerp(this.track.set(kite.x - 0.36, BRIDGE.surface + 1.125, kite.z - (tall ? 0.344 : 0.266)), lift);
          camera.position.set(key.x - lerp(close, tall ? 1.79 : 1.17, pull),
            key.y + 0.74 * lift, key.z - 0.76 * pull);
          fov = lerp(34, 26, lift);
        }
      }
      if (this.key.visible) {
        const turn = shot === 'crossing' ? smoothstep(u, 0.09, 0.48) : 0;
        this.key.lookAt(camera.position);
        this.key.rotateZ(lerp(-1.56, -0.38, float) * (1 - turn));
        this.key.rotateY(still ? 0 : (1 - turn) * (0.27 + 0.29 * Math.sin(clock * 2.4)));
        this.gem.rotation.y = still ? 0 : 0.36 * Math.sin(clock * 3.6);
      }
    }
    this.adi.breeze(clock, still, sailing ? boatSpeed : reveal ? 1 : 0);
    this.focus = shot === 'drum' || shot === 'eyes' || shot === 'reply' || shot === 'vow' || shot === 'crossing'
      ? camera.position.distanceTo(this.target) : 0;
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.lookAt(this.target);
  }

  dispose() {
    this.drummer.dispose();
    this.preview?.kite.dispose();
    this.preview?.herd.dispose();
    this.board.removeFromParent();
    this.boat.plank!.visible = false;
    this.gem.geometry.dispose();
    this.gem.material.dispose();
    this.assets.disposeBatches(this.key);
    this.brass.dispose();
    this.b2.group.removeFromParent();
    this.adi.setPack(true);
    this.adi.setRig(null);
    this.adi.setSeated(0);
    this.boat.playerAtWheel = false;
    Object.assign(this.boat.body, this.before);
    this.boats.physics.waves.update(this.waveTime);
    this.boats.update(this.adi.group.position, null, false, true);
  }
}
