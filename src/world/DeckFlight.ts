import * as THREE from 'three';
import type { EffectKind } from './audio';
import type { Magic } from './Magic';
import { CARPET_DECK, type MagicCarpet } from './MagicCarpet';
import { SUNK_DEPTH } from './pearlMath';
import type { Playback, Shot } from './screenplay';
import type { Traveler } from './Traveler';
import type { Undertow } from './undertow';

const { lerp, smoothstep } = THREE.MathUtils;
const GOLD = '#ffcb68';

/** The last gate is under the eye. Carry the stern clear before breaking the surface. */
export function clearCurrent(u: number, length: number, radius: number) {
  const clear = length / 2 + radius + 6;
  const rise = smoothstep(u, 0.39, 0.91);
  return {
    distance: clear * (1 - (1 - u) ** 2) * 1.32,
    y: -SUNK_DEPTH * (1 - rise),
    pitch: -0.19 * Math.sin(rise * Math.PI),
  };
}

export class DeckFlight {
  private readonly origin: { x: number; z: number; yaw: number; roll: number };
  private readonly target = new THREE.Vector3();
  private readonly point = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private shot: Shot = 'surface';
  private u = 0;

  constructor(private readonly tide: Undertow, private readonly rug: MagicCarpet, private readonly adi: Traveler,
    private readonly magic: Magic, private readonly sound: (key: EffectKind, gain: number) => void) {
    const { x, z, yaw } = tide.body;
    this.origin = { x, z, yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)), roll: tide.lift.roll };
  }

  /** Sample before the fleet floats the hull, then pose the rider in that same deck frame. */
  sail(shot: Shot, progress: number) {
    const { body, lift, eddies } = this.tide;
    const u = shot === 'surface' ? progress : 1;
    const { distance, y, pitch } = clearCurrent(u, body.specs.length, eddies[eddies.length - 1].radius);
    body.x = this.origin.x + 0.32 * distance * Math.sin(this.origin.yaw);
    body.z = this.origin.z + distance;
    body.yaw = this.origin.yaw * (1 - smoothstep(u, 0, 1));
    body.anchored = true;
    body.submerged = y < -3;
    lift.pitch = pitch;
    lift.roll = this.origin.roll * (1 - u);
    lift.y = y;
  }

  pose(shot: Shot, playback: Playback, still: boolean, breach: () => void) {
    const { adi, rug } = this;
    const player = adi.group;
    const u = playback.progress;
    const last = this.shot !== shot || this.u > u ? 0 : this.u;
    const crossed = (mark: number) => last < mark && u >= mark;
    this.shot = shot;
    this.u = u;
    if (shot === 'surface') {
      if (crossed(0.73)) { this.sound('surge', 1.28); breach(); }
      if (crossed(0.85)) this.sound('creak', 0.88);
      return;
    }
    const revealing = shot === 'weave';
    const wake = revealing ? smoothstep(u, 0.25, 0.96) : 1;
    const lift = revealing ? 0 : smoothstep(u, 0.04, 0.53);
    const fly = revealing ? 0 : smoothstep(u, 0.22, 1.16);
    const bank = still ? 0 : 0.21 * Math.sin(fly * Math.PI);
    const glitter = wake * (1 - fly);
    const cloth = rug.group;
    // Clear the wheel first, then slip between the mizzen mast and the backstay.
    cloth.position.set(0.55 * lift + 22 * fly, 5.018 + 0.09 * wake + 1.92 * lift + 14.4 * fly,
      -7.8 - 0.17 * lift + 18 * fly ** 2);
    cloth.rotation.set(-bank, Math.PI / 2 * (1 - fly), bank * 0.54, 'YXZ');
    cloth.scale.x = lerp(0.91, 1, lift);
    rug.lightThreads(glitter * (still ? 0.9 : 1.42 + 0.18 * Math.sin(playback.seconds * 9)));
    rug.update((revealing ? u : 1 + u) * 4, 1, 11 * fly, bank, wake);
    cloth.localToWorld(player.position.set(-0.4 * (1 - wake), CARPET_DECK + 0.012, -0.25 * wake));
    cloth.getWorldQuaternion(player.quaternion);
    player.quaternion.multiply(this.turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, (wake - 1) * Math.PI / 2));
    if (revealing) {
      adi.setAction('helm', 'surf', wake, 1);
      adi.update(0, 0, false, playback.seconds);
      adi.speak(playback.seconds, playback.level, false, still);
      for (const tap of [0.05, 0.11, 0.22]) if (crossed(tap)) this.sound('damru', tap === 0.11 ? 0.48 : 0.75);
      if (crossed(0.43)) this.sound('rugWake', 1);
    } else {
      adi.rideCarpet(0, playback.seconds, bank, 'crouch', 0.48 * Math.sin(Math.PI * lift));
      if (crossed(0.14)) this.sound('rugLift', 1.05);
      if (crossed(0.46)) this.sound('flightWind', 0.86);
      if (crossed(0.87)) this.sound('chapterChange', 0.82);
    }
    adi.breeze(playback.seconds, still, fly * 2);
    if (!still && crossed(revealing ? 0.68 : 0.25)) this.magic.burst(player.position, 38, GOLD);
    if (!still && fly && Math.floor(u * 65) !== Math.floor(last * 65)) {
      this.magic.trail(cloth.localToWorld(this.point.set(0, 0, -1.2)), 3, GOLD);
    }
  }

  compose(camera: THREE.PerspectiveCamera, still: boolean) {
    const { body, lift } = this.tide;
    const p = this.adi.group.position;
    const wide = Math.max(1, 0.84 / camera.aspect);
    const u = still ? 0.5 : smoothstep(this.u, 0, 1);
    let fov = 48;
    if (this.shot === 'surface') {
      const height = lift.y + 14;
      const angle = body.yaw + Math.PI - 0.97 - 0.78 * u;
      const reach = (53 - 15 * u) * wide;
      camera.position.set(body.x + Math.sin(angle) * reach, height + 2 + 6 * u, body.z + Math.cos(angle) * reach);
      this.target.set(body.x, lift.y + 14.6 - 4.7 * u, body.z + 4 - 8 * u);
      fov = 54;
    } else if (this.shot === 'weave') {
      const frame = this.rug.group.parent!;
      frame.localToWorld(camera.position.set(1.82 + (wide - 1) * 0.71 + 0.52 * u, 5.48 + u * 0.77, -8.45 + u * 0.48));
      this.target.copy(p).y += 0.12 + 0.86 * u;
      fov = 50 + 8 * u;
    } else {
      const pull = smoothstep(u, 0.1, 0.88);
      const clear = still ? 0 : smoothstep(this.u, 0.46, 0.78);
      const angle = 1.84 + 0.89 * pull;
      const reach = (2.54 + 6.46 * pull) * wide;
      // Keep the backstay in the foreground, then dip below the rug as it clears the sails.
      const height = lerp(1.08 + 2.2 * pull, 0.8 - 0.288 * reach, clear);
      camera.position.set(p.x + Math.sin(angle) * reach, p.y + height, p.z + Math.cos(angle) * reach);
      this.target.copy(p).y += 0.8;
      fov = 52 - clear * 10;
    }
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.lookAt(this.target);
  }
}
