import * as THREE from 'three';
import { GRILLE_BADGE } from './StreetCar';
import { B2 } from './B2';
import { Study } from './Study';
import { Traveler } from './Traveler';
import { NamoArrival } from './NamoArrival';
import { drumTime } from './NamoDrummer';
import { DAMRU_TAPS, type EffectKind } from './audio';
import type { BoatFleet } from './BoatFleet';
import type { WorldAssets } from './geometry';
import { RING_ROAD } from './edgeMath';
import { BRIDGE, SPAN } from './navik';
import { BOATYARD } from './RajghatBank';
import { CITY_LEVEL, groundAt, shoreX } from './ghatMath';
import { BLADE, COUNTER, MANDIR, SHOP } from './relics';
import type { Playback, Scene } from './screenplay';
import type { ThreadGame } from './threadGame';
import type { Eddy } from './undertow';

type Showcase = 'mission' | 'outfits' | null;

/** All cuts share the gameplay lens and world. A line's playback cursor is
 * the clock for both the actors and the camera, including pause and replay. */
export class StoryCamera {
  private readonly b2: B2;
  private readonly target = new THREE.Vector3();
  private readonly anchor = new THREE.Vector3();
  private wardrobe: Traveler | null = null;
  private study?: Study;
  private indoors = false;
  private taps = 0;
  private previous = 0;
  arrival?: NamoArrival;
  film: { scene: Scene; playback: Playback } | null = null;

  constructor(private readonly world: THREE.Scene, private readonly lens: THREE.PerspectiveCamera,
    private readonly adi: Traveler, private readonly assets: WorldAssets,
    private readonly prewarm: (object: THREE.Object3D) => void,
    private readonly sound?: (kind: EffectKind, strength: number) => void) {
    this.b2 = new B2(assets.materialMaps('linen'));
    prewarm(this.b2.group);
  }

  cut(scene: Scene | null, playback?: Playback) {
    this.indoors = false;
    this.taps = 0;
    this.previous = 0;
    if (this.film?.scene.speaker === 'Adi') this.adi.speak(0, 0, false, true);
    this.film = scene && playback ? { scene, playback } : null;
  }

  get focus(): number {
    if (this.arrival) return this.arrival.focus;
    const shot = this.film?.scene.shot;
    return shot === 'keeper' || shot === 'glass' || shot === 'cast' || shot === 'blade'
      ? this.lens.position.distanceTo(this.target) : 0;
  }

  renderInterior(renderer: THREE.WebGLRenderer): boolean {
    if (!this.indoors || !this.study) return false;
    this.study.render(renderer);
    return true;
  }

  beginArrival(boats: BoatFleet) {
    this.arrival = new NamoArrival(boats, this.world, this.adi, this.b2, this.assets, this.prewarm);
  }

  hide() {
    this.cut(null);
    this.arrival?.dispose();
    this.arrival = undefined;
    this.b2.group.removeFromParent();
    this.wardrobe?.group.removeFromParent();
  }

  private aim(fov: number) {
    if (this.lens.fov !== fov) {
      this.lens.fov = fov;
      this.lens.updateProjectionMatrix();
    }
    this.lens.lookAt(this.target);
  }

  private orbit(point: THREE.Vector3, angle: number, radius: number, height: number, focus: number, fov: number) {
    this.lens.position.set(point.x + Math.sin(angle) * radius, point.y + height, point.z + Math.cos(angle) * radius);
    // Keep the wider portrait orbit inside the bridge rail or the Ring Road hedges.
    if (point.y === BRIDGE.surface && Math.abs(point.z - BRIDGE.z) <= BRIDGE.halfWidth) {
      const room = BRIDGE.halfWidth - 0.2;
      this.lens.position.z = THREE.MathUtils.clamp(this.lens.position.z, BRIDGE.z - room, BRIDGE.z + room);
    } else if (point.x - shoreX(point.z) <= RING_ROAD.footpath) {
      const bank = shoreX(this.lens.position.z);
      const south = point.x - shoreX(point.z) > RING_ROAD.medianTo;
      const inner = south ? RING_ROAD.medianFrom : RING_ROAD.carriageTo;
      const outer = south ? RING_ROAD.carriageFrom : RING_ROAD.medianTo;
      this.lens.position.x = bank + THREE.MathUtils.clamp(this.lens.position.x - bank, inner + 0.45, outer - 0.45);
    }
    this.target.set(point.x, point.y + focus, point.z);
    this.aim(fov);
  }

  compose(run: ThreadGame, boat: THREE.Group | undefined, ship: THREE.Group | undefined,
    car: THREE.Group | undefined, showcase: Showcase, elapsed: number, time: number, still: boolean, eye?: Eddy): boolean {
    const player = this.adi.group;
    const { scene, playback } = this.film ?? {};
    const shot = scene?.shot;
    playback?.sample();
    if (scene && playback) {
      const after = playback.progress;
      const before = after < this.previous ? 0 : this.previous;
      if (before < 0.06 && after >= 0.06 && (shot === 'ignition' || shot === 'wheel')) this.sound?.('chapterChange', 0.8);
      if (before < 0.41 && after >= 0.41 && shot === 'ignition') this.sound?.('door', 0.85);
      if (before < 0.53 && after >= 0.53 && shot === 'ignition') this.sound?.('starter', 1);
      if (before < 0.38 && after >= 0.38 && shot === 'wheel') this.sound?.('sail', 0.92);
      if (before < 0.42 && after >= 0.42 && shot === 'lantern') this.sound?.('temple', 0.73);
      if (before < 0.07 && after >= 0.07 && shot === 'landing') this.sound?.('creak', 0.9);
      if (before < 0.48 && after >= 0.48 && shot === 'crossing') this.sound?.('chapterChange', 0.87);
      if (shot === 'home' && (before < 0.02 && after >= 0.02 || before < 0.15 && after >= 0.15)) this.sound?.('homeBell', 0.82);
      this.previous = after;
      const time = drumTime(scene, playback.progress);
      let count = 0;
      for (const tap of DAMRU_TAPS) if (time >= tap) count++;
      if (shot === 'panorama') {
        if (count && !this.taps) this.sound?.('damruRoll', 1.12);
      } else if (count > this.taps) {
        const weight = count === 2 ? 0.72 : 1;
        const level = shot === 'approach' || shot === 'helm' ? 0.5 : car ? 0.82 : 1;
        this.sound?.('damru', weight * level);
        if (car) this.sound?.('hooves', weight * count * 0.31);
      }
      this.taps = count;
    }
    if (this.arrival && scene && playback) {
      const step = Math.floor(this.adi.stepPhase / Math.PI);
      this.arrival.compose(scene, playback, this.lens, still);
      if (shot === 'landing' && Math.floor(this.adi.stepPhase / Math.PI) > step) this.sound?.('foot', 0.8);
      return true;
    }
    const seconds = playback?.seconds ?? time;
    const progress = playback?.progress ?? Math.min(1, elapsed / 6);
    const t = still ? 0.5 : THREE.MathUtils.smoothstep(progress, 0, 1);
    if (playback && (shot === 'desk' || shot === 'invite' || shot === 'alarm' || shot === 'sleep' || shot === 'door' || shot === 'home')) {
      this.indoors = true;
      this.study ??= new Study(this.assets);
      this.study.compose(shot, playback, t, this.lens.aspect, this.b2, still);
      return true;
    }
    const tall = this.lens.aspect < 0.89;
    const stacked = this.lens.view?.enabled && this.lens.view.offsetY > 0;
    const wide = 1 / Math.min(1, this.lens.aspect);
    const vehicle = run.gate?.vehicle;
    if (playback) this.adi.breeze(seconds, still, car ? 1 : 0);
    if (scene?.speaker === 'Adi' && (shot === 'deck' || shot === 'pact' || shot === 'establish' || shot === 'cast')) {
      this.adi.speak(seconds, playback!.level, shot === 'deck', still);
    }
    const partner = shot === 'wake' || shot === 'together' || shot === 'partner' || shot === 'return';
    const actor = this.b2.group;
    if (boat) {
      if (actor.parent !== boat) boat.add(actor);
      actor.position.set(0, 0.55, 1.42);
      actor.rotation.set(0, Math.PI, 0);
    } else if (partner) {
      if (actor.parent !== this.world) this.world.add(actor);
      // Her end of the conversation stays on the river, level with Adi's ghat.
      const z = player.position.z;
      const x = shoreX(z) + 10.3;
      actor.position.set(x, groundAt(x, z) + 0.51, z);
      actor.rotation.set(0, Math.PI * 0.55, 0);
    } else actor.removeFromParent();
    if (actor.parent) {
      const speaking = scene?.speaker === 'B2';
      this.b2.pose(seconds, speaking ? playback!.level : 0, shot === 'wake' ? 'wake' : speaking ? 'talk' : 'listen', still);
    }
    if (showcase !== 'outfits' || !vehicle || shot) this.wardrobe?.group.removeFromParent();
    // The last shot rides the gameplay camera straight into the chase.
    if (shot === 'route' && run.leg?.id === 'bridge') return false;
    if (!shot && !(showcase && vehicle)) return false;
    player.visible = !partner || !!boat;
    const origin = boat?.position ?? ship?.position ?? car?.position ?? player.position;
    const chapter = Number(run.mission?.number ?? 1);
    const side = chapter % 2 ? 1 : -1;
    if (showcase === 'outfits' && vehicle && !shot) {
      player.visible = false;
      const preview = this.wardrobe ??= new Traveler();
      preview.setStoryIdentity(true);
      preview.setOutfit(run.outfit);
      if (!preview.group.parent) this.world.add(preview.group);
      const p = preview.group.position.copy(player.position);
      if (ship) {
        // Look back through the opening at the top of the quarterdeck stairs.
        ship.localToWorld(p.set(-1.4, 5.01, -8.35));
        preview.group.rotation.y = ship.rotation.y;
      } else if (boat) {
        boat.localToWorld(p.set(0, 0.45, 0));
        preview.group.rotation.y = boat.rotation.y + Math.PI / 2;
      } else {
        p.x += car ? 1.73 : 0.68;
        preview.group.rotation.y = car ? 0 : Math.PI / 2;
      }
      preview.update(0, 0, false, still ? 0 : time);
      preview.breeze(time, still);
      const swivel = ship ? (0.5 - t) * 0.16 : 0.34 - t * 0.5;
      this.orbit(p, preview.group.rotation.y + swivel, stacked ? 6.6 : 3.12, 1.22, 0.88, stacked ? 56 : 44);
      return true;
    }
    if (shot === 'breach') {
      if (progress < 0.36 && !still) {
        const { x, z } = BOATYARD;
        this.lens.position.set(x - 13 + 6 * t, 3.08 + 3.6 * t, z + 11 * wide);
        this.target.set(x + 7, 5.3 + 4.8 * t, z - 7);
        this.aim(44);
        return true;
      }
      const middle = (SPAN.west + SPAN.east) / 2;
      // Look back towards the city, with the near lip framing the other bank.
      const sweep = tall ? 41 : 88;
      this.lens.position.set(SPAN.east + 41 - t * 17, BRIDGE.surface + 43 - t * 21,
        BRIDGE.z - sweep * (1 - t * 0.4));
      this.target.set(middle - 12 + t * 20, BRIDGE.surface - 3, BRIDGE.z);
      this.aim(tall ? 67 : 51);
    } else if (shot === 'establish' && run.leg?.id === 'lanes') {
      const p = player.position;
      const coast = still ? 0 : Math.max(0, 1 - seconds / 1.15) ** 3;
      this.lens.position.set(p.x + 3.6 + coast * 8.7 - 1.82 * t + (tall ? 0.9 : 0), p.y + 1.74 - 0.74 * t, p.z - 0.65 - 0.22 * t);
      this.target.set(p.x - 1.84, p.y + 0.98 - 0.27 * t, p.z + 0.21);
      this.aim((tall ? 66 : 51) + 16 * coast);
    } else if (shot === 'blade') {
      this.lens.position.set(BLADE.x + 1.52 - 1.08 * t, CITY_LEVEL + 1.25 - 0.31 * t, BLADE.z - 2.55 * Math.max(1, wide * 0.64));
      this.target.set(BLADE.x - 0.20, CITY_LEVEL + 1.12, BLADE.z - 0.05);
      this.aim(tall ? 53 : 44);
    } else if (shot === 'ignition' && car) {
      const pull = t * t;
      car.localToWorld(this.lens.position.set(-2.24 * pull, GRILLE_BADGE.y + 0.1 * t + 1.1 * pull,
        GRILLE_BADGE.z + (0.39 + 3.55 * pull) * wide));
      car.localToWorld(this.target.set(0, GRILLE_BADGE.y + 0.26 * t, GRILLE_BADGE.z * (1 - t)));
      this.aim(37 + 14 * t);
    } else if (shot === 'lantern') {
      this.lens.position.set(SHOP.x - 10.45 + 4.18 * t, CITY_LEVEL + 6.65 - 4.8 * t, SHOP.z - 6.14 + 4 * t);
      this.target.set(SHOP.x + 0.58, CITY_LEVEL + 3.84 - 1.62 * t, THREE.MathUtils.lerp(MANDIR.z - 2.75, SHOP.z, t));
      this.aim(tall ? 68 : 53);
    } else if (shot === 'keeper') {
      this.lens.position.set(SHOP.x - 3.28 + 0.7 * t, CITY_LEVEL + 1.46 - 0.47 * t, SHOP.z + 0.77);
      this.target.set(SHOP.x - 0.61, CITY_LEVEL + 0.99, SHOP.z + 1.79);
      this.aim(tall ? 54 : 42);
    } else if (shot === 'glass') {
      this.lens.position.set(COUNTER.x - 2.2 + 1.12 * t, CITY_LEVEL + 1.55 - 0.25 * t, COUNTER.z + 0.48 - t * 0.83);
      this.target.set(COUNTER.x + 0.5 * (1 - t), CITY_LEVEL + 1.5 - 0.32 * t, COUNTER.z + 0.36 * (1 - t));
      this.aim(tall ? 54 : 41);
    } else if (shot === 'packed') {
      const p = player.position;
      this.lens.position.set(p.x - (1.27 + t * 0.54), p.y + 1.44, p.z - 0.46);
      this.target.set(p.x, p.y + 1.15, p.z);
      this.aim(tall ? 54 : 42);
    } else if (shot === 'cast') {
      const p = player.position;
      this.adi.handPosition(this.anchor);
      this.lens.position.set(p.x + 1.9 - 0.78 * t, p.y + 1.43 - 0.23 * t, p.z + (1.61 - 0.77 * t) * wide);
      this.target.set(p.x + 0.06, p.y + 1.45, p.z);
      this.target.lerp(this.anchor, 0.7 * t);
      this.aim(tall ? 49 : 39);
    } else if (shot === 'ladder' && ship) {
      ship.localToWorld(this.lens.position.set((-17 + 6 * t) * wide, 4.18 - 1.35 * t, 9.6 - 4.25 * t));
      ship.localToWorld(this.target.set(-4.08, 2.25, 3.6));
      this.aim(tall ? 57 : 43);
    } else if (shot === 'wheel' && ship) {
      ship.localToWorld(this.lens.position.set(-1.14 - 1.45 * t, 6.63 + 0.67 * t, -6.36 + 0.61 * t));
      ship.localToWorld(this.target.set(-0.17, 6.2 + 0.03 * t, -7.16 - t * 0.04));
      this.aim(tall ? 64 : 49);
    } else if (shot === 'silk' && ship) {
      ship.localToWorld(this.lens.position.set(2.68 - t * 1.18, 6.19 + 0.43 * t, -7.98 + 1.87 * t));
      ship.localToWorld(this.target.set(0, 6.31 + 0.08 * t, -7.31));
      this.aim(tall ? 54 : 41);
    } else if (shot === 'undertow' && eye) {
      const side = eye.side === 'left' ? 1 : -1;
      // Gain height in portrait instead of retreating into the ship's foresails.
      this.lens.position.set(eye.x + side * (19 - t * 27), (24 + 18 * t) * wide, eye.z - 20 - t * 7);
      this.target.set(eye.x + side * (2.5 + t * 4) / wide, -1.4, eye.z);
      this.aim(54);
    } else if (partner) {
      const close = shot === 'wake';
      const offset = close ? -0.13 + t * 0.13 : side * (0.34 - t * 0.25);
      const distance = tall ? Math.max(1.87, 0.91 * wide) - t * 0.12 : (close ? 1.53 : 1.66) - (close ? 0.19 : 0.21) * t;
      this.lens.position.set(Math.sin(offset) * distance, 0.706 - t * 0.048, Math.cos(offset) * distance);
      this.target.set(tall ? 0 : -0.11 + t * 0.065, tall ? 0.603 : 0.636, 0.035);
      actor.localToWorld(this.lens.position);
      actor.localToWorld(this.target);
      this.aim(36);
    } else if (shot === 'deck') {
      const distance = (tall ? 1.86 : 1.56) - t * 0.27;
      player.localToWorld(this.lens.position.set(0.65 - t * 0.5, 1.58 - t * 0.05, distance));
      player.localToWorld(this.target.set(tall ? 0 : -0.1, 1.41, 0.075));
      this.aim(36);
    } else if (shot === 'pact') {
      this.orbit(origin, 1.2 + 0.56 * t, 6.4 * wide, 1.53 + 0.77 * t, 0.85, 38);
    } else if (shot === 'pattern') {
      this.orbit(origin, 1.3 + t * 0.42, 6 + t * 6, 8 + t * 9, 0.7, 50);
    } else if (shot === 'establish' || (!shot && showcase === 'mission')) {
      const size = (stacked ? 1.43 : showcase ? 1.2 : 1) * Math.max(1, wide * 0.83);
      if (vehicle === 'carpet' && run.leg?.id === 'flight') {
        const reach = (9 - 1.7 * t) * Math.max(1, 0.84 / this.lens.aspect);
        this.orbit(origin, 2.73 + (Math.PI - 2.73) * t, reach,
          THREE.MathUtils.lerp(0.8 - 0.288 * reach, 2.5, t), 0.8 + t * 0.53, 42 + t * (tall ? 26 : 14));
      } else if (vehicle === 'carpet') this.orbit(origin, Math.PI + (1 - t) * 0.78, (9.1 - t * 1.9) * size,
        5.2 - t * 2.61, 0.83 + t * 0.52, 51 + t * (tall ? 17 : 5));
      else if (vehicle === 'ship') this.orbit(origin, 2.04 - t * 0.82, (64 - 6 * t) * size, 7 + t * 15, 14, 47);
      else if (car) this.orbit(origin, car.rotation.y - 0.63 + t * 0.47, (6.6 + t * 1.5) * size, 0.84 + t * 1.74, 0.9, 42);
      else if (vehicle === 'bike') this.orbit(origin, 1.96 + t * 0.86, (4.1 - t * 0.7) * size, 0.64 + t * 0.81, 0.86, 44);
      else if (vehicle === 'boat') this.orbit(origin, 2.3 - t * 0.77, (8.5 + 1.8 * t) * size, 1.34 + t * 2.37, 0.8, 43);
      else {
        const angle = 1.57 + side * (0.86 - t * 0.56);
        const radius = chapter % 3 === 0 ? 29 - t * 12 : 10 - t * 4;
        this.orbit(origin, angle, radius, radius * (0.23 + (chapter % 4) * 0.13), 1.3, 48);
      }
    } else if (shot === 'route') {
      this.anchor.copy(origin);
      if (vehicle || car) {
        // The bicycle banks on a quaternion, so its Euler Y alone can point backwards.
        const forward = (car ?? boat ?? ship ?? player).getWorldDirection(this.target);
        const heading = Math.atan2(forward.x, forward.z);
        const shipShot = vehicle === 'ship';
        const lead = shipShot ? 7 : 1 + (car ? 9 / wide : boat ? 6 : 3) * (1 - t);
        this.anchor.x += Math.sin(heading) * lead;
        this.anchor.z += Math.cos(heading) * lead;
        const swing = shipShot ? (run.leg?.id === 'ship' ? -1 : 1) * (tall ? this.lens.aspect * 0.81 : 0.81 + (1 - t) * 0.18)
          : side * (1 - t) * (car ? 0.12 : boat ? 0.38 : 0.26) / wide;
        const radius = shipShot ? (tall ? 64 : 49) + 13 * (1 - t)
          : (boat ? 10 : car ? 8 : 5.6) * (1 + (1 - t) * 1.9);
        this.orbit(this.anchor, heading + Math.PI + swing, radius,
          shipShot ? 32 + (1 - t) * 9 : radius * 0.29 + 0.9, shipShot ? 10 : 1.35, 53);
      } else {
        const aim = run.nearest(origin.x, origin.z);
        if (aim && Math.hypot(aim.x - origin.x, aim.z - origin.z) < 28) {
          this.anchor.lerp(this.target.set(aim.x, aim.y, aim.z), 0.55 * t);
        }
        // Shoot towards the steps from the river, never through a lane behind Adi.
        const angle = this.anchor.x - shoreX(this.anchor.z) < RING_ROAD.footpath ? 0.18 : Math.PI / 2 + side * (0.7 + t * 0.4);
        this.orbit(this.anchor, angle, 10 - 4 * t, 7 - 4 * t, 1.35, 53);
      }
    } else return false;
    return true;
  }

  dispose() {
    this.hide();
    this.b2.dispose();
    this.wardrobe?.dispose();
    this.study?.dispose();
  }
}
