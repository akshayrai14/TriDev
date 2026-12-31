import * as THREE from 'three';
import { GeometryBatch } from './geometry';
import type { WorldAssets } from './geometry';
import { MOUTH } from './navik';
import { ARROW_CONTACT, ARROW_RELEASE, FIGHT_HEALTH, ShadowFight, WATER_IMPACT } from './shadowFight';
import { AssiTentacles } from './AssiTentacles';
import { AssiThrow } from './AssiThrow';
import { createRiverSword } from './RiverSword';
import { RiverBow } from './RiverBow';
import { CARPET_DECK, MagicCarpet } from './MagicCarpet';
import { FOOT_OFFSET } from './landMath';
import type { Traveler } from './Traveler';
import type { Magic } from './Magic';
import type { Splashes } from './Splashes';
import type { EffectKind } from './audio';
import type { WaveField } from './waterMath';
import type { Playback, Scene } from './screenplay';

const reach = 15;
const { smoothstep, lerp } = THREE.MathUtils;
const heart = new THREE.Vector3(0, 4.55, 2.28);

/** A river creature built like an overturned fleet: ribs, ink-black scales
 * and a broken crown. The profile stays readable against a dark sky. */
function creature(assets: WorldAssets) {
  const batch = new GeometryBatch(assets);
  const ink = assets.material('#0e1021');
  const slate = assets.material('#263d54');
  const jade = assets.material('#287679');
  const bone = assets.material('#e1b878');
  const copper = assets.material('#c86c3d');
  const ember = assets.material('#f18b3a', 'plain', true);
  const light = assets.material('#50e5da', 'plain', true);
  light.emissiveIntensity = 2.4;
  const fang = new THREE.ConeGeometry(1, 1, 8);
  const spine = (paint: THREE.Material, r: number, ...points: number[][]) => {
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), 16, r, 8);
    batch.add(tube, paint, 0, 0, 0);
    tube.dispose();
  };
  batch.ball(ink, 0, 2.1, -1.3, 3.12, 5.76, 2.5);
  batch.ball(slate, 0, 6.3, -0.45, 2.3, 3.27, 1.83);
  batch.ball(ink, 0, 8.95, 0, 2.74, 2.14, 2.53);
  batch.ball(ink, 0, 8.08, 1.98, 2.12, 1.39, 1.82);
  batch.ball(ink, 0, 7.42, 1.64, 1.73, 0.8, 1.3);
  batch.ball(ink, 0, 8.18, 3.15, 1.57, 0.52, 0.91);
  batch.add(fang, copper, 0, 10.58, 1.38, 0.6, 3.06, 0.55, 0, -0.29);
  batch.box(ember, 0, 9.68, 2.45, 0.53, 0.53, 0.13, 0, Math.PI / 4);
  batch.box(ink, 0, 9.68, 2.53, 0.3, 0.3, 0.13, 0, Math.PI / 4);
  for (const side of [-1, 1]) {
    const s = side;
    for (let i = 0; i < 6; i++) {
      const h = i * 0.91;
      const width = 2.55 - i * 0.095;
      spine(i % 2 ? slate : copper, 0.26, [0, h, 1.14], [s * width * 0.66, h + 0.68, 0.91],
        [s * width, h + 1.24, -0.11], [s * (width + 0.68), h + 2, -1.9]);
      if (i % 2 === 0) spine(ember, 0.043, [s * 0.36, h + 0.29, 1.39], [s * width * 0.66, h + 0.71, 1.16],
        [s * width, h + 1.24, 0.15], [s * (width + 0.55), h + 1.86, -1.18]);
      batch.add(fang, slate, s * (width + 0.79), h + 2.28, -1.98, 0.51, 2.16, 0.47, 0, -0.42, -s * 0.44);
    }
    for (let i = 0; i < 4; i++) {
      const b = i * 0.45;
      batch.add(fang, i === 0 ? bone : i === 2 ? copper : slate, s * (0.82 + b), 10.96 - i * 0.2, -0.37 - b, 0.62, 4.1 - b, 0.61, 0, -0.36, -s * (0.16 + b * 0.61));
      spine(i === 0 ? copper : slate, 0.16, [s * (1.1 + b), 9.15, 1.31], [s * (3.23 + b), 8.22 - i * 0.3, 0.45],
        [s * (4.2 + b), 6.22 - b, -0.14], [s * (5.8 + b), 5.53 - b, -1.1]);
    }
    batch.add(assets.sphere, light, s * 1.49, 9.14, 2.18, 0.76, 0.234, 0.31, 0, 0, 0.37 * s);
    batch.ball(ink, s * 1.52, 9.15, 2.48, 0.08, 0.253, 0.05);
    spine(copper, 0.134, [s * 0.51, 9.05, 2.6], [s * 1.52, 9.53, 2.39], [s * 2.49, 9.95, 1.29], [s * 3.05, 10.61, -0.26]);
    spine(ember, 0.043, [s * 0.51, 9.05, 2.74], [s * 1.52, 9.53, 2.52], [s * 2.49, 9.95, 1.42]);
    for (let i = 0; i < 3; i++) {
      spine(jade, 0.082, [s * 1.16, 7.91 - i * 0.31, 3.74 - i * 0.1],
        [s * (1.83 - i * 0.04), 7.99 - i * 0.31, 3.05], [s * 2.48, 8.52 - i * 0.4, 1.23]);
    }
    batch.add(assets.sphere, slate, s * 1.42, 9.52, 1.89, 1.47, 0.37, 0.51, 0, 0, 0.43 * s);
    batch.ball(ink, s * 0.72, 8.36, 3.83, 0.29, 0.15, 0.24);
    for (let i = 0; i < 5; i++) batch.ball(light, s * (1.45 + i * 0.21), 8.63 + 0.085 * i, 2.6 - 0.19 * i, 0.061 - i * 0.007);
    for (let i = 0; i < 5; i++) {
      batch.add(fang, bone, s * (0.21 + i * 0.282), 7.73, 3.57 - i * i * 0.027, 0.129, i === 4 ? 0.99 : 0.42, 0.14, 0, Math.PI);
    }
    spine(bone, 0.091, [s * 0.95, 8.2, 3.67], [s * 2.75, 7.65, 3.3], [s * 3.6, 6.6, 3], [s * 4.76, 6.87, 2.1]);
  }
  fang.dispose();
  return batch.finish(new THREE.Group());
}

function jaw(assets: WorldAssets) {
  const batch = new GeometryBatch(assets);
  batch.ball(assets.material('#263d54'), 0, -0.41, 0.94, 1.93, 0.55, 1.45);
  batch.ball(assets.material('#0e1021'), 0, -0.13, 1.12, 1.69, 0.38, 1.23);
  batch.ball(assets.material('#c86c3d'), 0, -0.55, 1.98, 1.34, 0.29, 0.44);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    batch.add(assets.cone, assets.material('#e1b878'), s * (0.23 + i * 0.29), -0.04, 2.19 - i * i * 0.027,
      0.112, i === 4 ? 0.91 : 0.41, 0.13);
  }
  return batch.finish(new THREE.Group());
}

/** Glowing fractures stay in the armour after the impact particles have gone. */
function fracture(assets: WorldAssets, index: number) {
  const batch = new GeometryBatch(assets);
  const light = assets.material('#ff923e', 'plain', true);
  light.emissiveIntensity = 1.9;
  const side = index === 1 ? -1 : 1;
  const points = (index === 2
    ? [[0, 4.55, 1.52], [-0.43, 3.36, 1.47], [0.12, 2.67, 1.45], [-0.26, 2.36, 1.47], [0.5, 1.14, 1.42]]
    : [[0, 4.55, 1.52], [0.96, 4.19, 1.34], [1.18, 4.46, 1.29], [1.57, 4.14, 1.05], [2.27, 4.45, 0.34],
      [2.72, 5.04, -0.11]]).map(([x, y, z]) => new THREE.Vector3(side * x, y, z));
  for (let i = 1; i < points.length; i++) batch.line(light, points[i - 1], points[i], 0.119 - i * 0.014);
  batch.line(light, points[2], points[2].clone().add(new THREE.Vector3(0.44 * side, 0.56, -0.11)), 0.041);
  return batch.finish(new THREE.Group(), false);
}

export class AssiShadow {
  readonly fight = new ShadowFight();
  readonly root = new THREE.Group();
  private readonly beast = new THREE.Group();
  private readonly jaw = new THREE.Group();
  private readonly cracks = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
  private readonly carpet: MagicCarpet;
  private readonly sword: THREE.Group;
  private readonly bow: RiverBow;
  private readonly tentacles = new AssiTentacles();
  private readonly toss: AssiThrow;
  private readonly target = new THREE.Vector3();
  private readonly jewel = new THREE.Mesh(new THREE.OctahedronGeometry(1),
    new THREE.MeshStandardMaterial({ emissive: '#1ab9db', emissiveIntensity: 2.4, flatShading: true }));
  private readonly wake = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 64),
    new THREE.MeshBasicMaterial({ color: '#7be8df', transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  private readonly lock = new THREE.Mesh(new THREE.TorusGeometry(1.46, 0.067, 8, 30, 2 * Math.PI / 3 - 0.17),
    new THREE.MeshBasicMaterial({ color: '#75ebe5' }));
  private readonly locks = [this.lock, this.lock.clone(), this.lock.clone()];
  private readonly shock = new THREE.Mesh(new THREE.RingGeometry(0.959, 1, 64),
    new THREE.MeshBasicMaterial({ color: '#ffce80', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  private readonly sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 64);
  private readonly aim = new THREE.Vector3();
  private readonly start = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly spray = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1),
    new THREE.MeshBasicMaterial({ color: '#70c2cd', transparent: true, opacity: 0.66, depthWrite: false }), 76);
  private readonly dummy = new THREE.Object3D();
  private breached = false;
  private bells = 0;
  private forged = false;
  private hitAt = -Infinity;
  private drowned = false;
  private rise = 1;
  private bank = 0;
  private reduced = false;

  constructor(scene: THREE.Scene, assets: WorldAssets, private readonly adi: Traveler,
    private readonly water: WaveField, private readonly foam: Splashes, private readonly magic: Magic,
    private readonly sound: (kind: EffectKind, strength?: number) => void) {
    this.carpet = new MagicCarpet(assets.materialMaps('carpet'));
    this.root.name = 'Assi Nala / ink tide';
    this.root.position.set(MOUTH.x, 0, MOUTH.z);
    this.beast.name = 'Assi / keeper of the broken crown';
    this.jewel.name = 'Assi / last diamond';
    this.sword = createRiverSword(assets);
    this.adi.setPack(false);
    this.adi.takeSword(this.sword);
    this.bow = new RiverBow(scene, assets, adi);
    this.toss = new AssiThrow(this.tentacles);
    for (const mesh of assets.sharedModel('ganga-shadow', () => creature(assets))) this.beast.add(mesh.clone());
    for (const mesh of assets.sharedModel('ganga-jaw', () => jaw(assets))) this.jaw.add(mesh.clone());
    this.jaw.position.set(0, 7.81, 1.35);
    this.beast.add(this.jaw, this.tentacles.group, ...this.cracks, ...this.locks);
    this.cracks.forEach((part, i) => {
      for (const mesh of assets.sharedModel(`ganga-fracture-${i}`, () => fracture(assets, i))) part.add(mesh.clone());
      this.locks[i].position.copy(heart);
    });
    this.shock.rotation.y = Math.PI / 2;
    this.wake.rotation.x = -Math.PI / 2;
    this.spray.frustumCulled = this.sparks.frustumCulled = false;
    const color = new THREE.Color();
    for (let i = 0; i < this.sparks.count; i++) {
      this.sparks.setColorAt(i, color.setHex(i % 4 === 0 ? 0x7efeff : i % 2 ? 0xff883b : 0xffedab));
    }
    this.root.add(this.beast, this.jewel, this.toss.group, this.wake, this.shock, this.sparks, this.spray);
    this.carpet.setVisible(true);
    scene.add(this.root, this.carpet.group);
    this.draw(0, 0, true, true, 0);
  }

  strike() {
    this.fight.strike();
  }

  update(dt: number, steer: number, firing = false) {
    if (dt <= 0) return;
    const fight = this.fight;
    const { phase, progress, shot, hits, position, clock } = fight;
    fight.advance(dt, steer, firing);
    this.bank = THREE.MathUtils.damp(this.bank, (fight.position - position) * 0.035 / dt, 13, dt);
    if (fight.shot > 0 && (!shot || fight.shot < shot)) this.sound('bowDraw');
    if (shot < ARROW_RELEASE && fight.shot >= ARROW_RELEASE) {
      this.sound('loose', 1.15);
      this.magic.trail(this.bow.tip, this.reduced ? 4 : 17, '#ffdc89');
    }
    if (hits !== fight.hits) {
      this.hitAt = fight.clock;
      this.sound('smash', fight.enraged ? 1.27 : 1.05);
      this.shock.position.copy(this.jewel.position);
      this.start.copy(this.shock.position).add(this.root.position);
      this.start.y -= 0.7;
      this.magic.burst(this.start, this.reduced ? 12 : 54, '#ffbd56');
      this.water.addWake(MOUTH.x, MOUTH.z, 0.11);
    }
    if (phase !== fight.phase || !clock) {
      if (fight.phase === 'warning') this.sound('snarl', fight.enraged ? 1.17 : 0.76);
      if (fight.phase === 'swing') this.sound(fight.attack, fight.enraged ? 1.2 : 1);
      if (fight.phase === 'hurt' || fight.phase === 'recover') {
        const hit = fight.phase === 'hurt';
        const sweep = fight.attack === 'sweep';
        const x = MOUTH.x + reach, z = MOUTH.z + fight.target;
        this.sound('splash', sweep ? 1.1 : 0.78);
        if (hit) this.sound('thump', 1.48);
        this.foam.emit('slam', x, 0, z, this.reduced ? 0.44 : hit ? 1.4 : 0.93, 1, sweep ? -fight.side * 1.6 : 0);
        this.water.addWake(x, z, 0.12);
      }
      if (fight.phase === 'throw') {
        this.sound('roar', 1.45);
        this.sound('surge', 1.15);
        this.foam.emit('breach', MOUTH.x, 0, MOUTH.z, this.reduced ? 0.5 : 1.72);
      }
      if (fight.phase === 'won') {
        this.sound('roar', 1.18);
        this.sound('rumble', 1.25);
        this.sound('homeBell', 1.1);
        this.foam.emit('breach', MOUTH.x, 0, MOUTH.z, this.reduced ? 0.7 : 2);
      }
    }
    if (phase === 'throw' && fight.phase === 'throw') {
      const crossed = (at: number) => progress < at && fight.progress >= at;
      if (crossed(0.22)) this.sound('thump', 1.3);
      if (crossed(0.46)) this.sound('sweep', 1.3);
      if (crossed(0.57)) this.sound('whoosh', 1.4);
      if (crossed(WATER_IMPACT)) {
        this.drowned = !fight.health;
        const { x, z } = this.toss.landing;
        this.sound('splash', 1.5);
        this.sound('thump', 1.5);
        this.foam.emit('jump', x, 0, z, this.reduced ? 0.7 : 1.75);
        this.foam.emit('churn', x, 0, z, this.reduced ? 0.45 : 1.35);
        this.water.addWake(x, z, 0.15);
      }
      if (fight.health && crossed(0.8)) this.sound('rugLift', 0.56);
      if (fight.health && crossed(0.85)) this.sound('gasp');
    }
  }

  private rider(time: number, movement: number, intro: boolean, still: boolean, reveal: number) {
    const f = this.fight;
    const p = f.progress;
    const blade = intro && reveal < 0.44;
    // Keep the arrow on the diamond for the contact frames before either cut.
    const contact = f.shot >= ARROW_CONTACT && f.shot < 0.91;
    const throwing = f.phase === 'throw' && !contact || this.drowned;
    const victory = f.phase === 'won' && !contact;
    this.sword.visible = blade;
    this.toss.group.visible = throwing;
    this.bow.setVisible(!blade && !throwing && !victory);
    if (throwing) {
      this.toss.pose(this.adi, this.carpet, f.phase === 'lost' ? 1 : p, f.position, time, !f.health, still);
      return;
    }
    const hurt = f.phase === 'hurt' ? smoothstep(p, 0, 0.16) * (1 - smoothstep(p, 0.35, 1)) : 0;
    const fall = !f.health ? f.phase === 'lost' ? 1 : smoothstep(p, 0.19, 0.91) : 0;
    const bank = still ? 0 : (this.bank + hurt * 0.27) * (1 - fall) + fall * 0.13;
    const player = this.adi.group;
    player.position.set(reach + hurt * (still ? 0.23 : 1.18), lerp(1.02 + movement * 0.1 - 0.19 * hurt, 0.15, fall), f.position)
      .add(this.root.position);
    player.rotation.set(0, -Math.PI / 2, -bank);
    player.visible = true;
    this.carpet.group.quaternion.copy(player.quaternion);
    this.carpet.group.position.set(0, -CARPET_DECK - FOOT_OFFSET, 0).applyQuaternion(player.quaternion).add(player.position);
    this.carpet.update(time, 1, 3 + 21 * Math.abs(bank), bank);
    if (blade) this.adi.swordPose(time, bank, 0, 0);
    else if (victory) this.adi.rideCarpet(0, time, bank, 'reach', smoothstep(p, 0.15, 0.78));
    else {
      const draw = intro ? 0.48 * smoothstep(reveal, 0.43, 0.7) * (1 - smoothstep(reveal, 0.82, 1)) : f.shot;
      this.bow.pose(time, bank, draw, hurt, fall, this.target.copy(this.jewel.position).add(this.root.position), still);
    }
    if (!f.health) this.adi.speak(0, 0, true, true, fall);
  }

  private impactBurst(still: boolean) {
    const t = (this.fight.clock - this.hitAt) / 0.39;
    this.shock.visible = this.sparks.visible = t >= 0 && t < 1;
    if (!this.shock.visible) return;
    this.shock.scale.setScalar(0.48 + (still ? 1.8 : 4.5) * (1 - (1 - t) ** 3));
    this.shock.material.opacity = (still ? 0.32 : 0.93) * (1 - t) ** 2;
    this.sparks.material.opacity = (still ? 0.55 : 1) * (1 - smoothstep(t, 0.41, 1));
    this.sparks.count = still ? 14 : 64;
    for (let i = 0; i < this.sparks.count; i++) {
      const a = i * 2.4;
      const length = (0.9 + i % 11 * 0.36) * (still ? 0.45 : 1);
      this.direction.set(Math.sin(i * 0.59) * 0.48, Math.cos(a), Math.sin(a)).normalize();
      this.dummy.position.copy(this.shock.position).addScaledVector(this.direction, 0.24 + length * (1 - (1 - t) ** 2));
      this.dummy.position.y -= 2.2 * t * t;
      this.dummy.scale.set(0.032, (0.12 + length * 0.074) * (1 - t), 0.032);
      this.dummy.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, this.direction);
      this.dummy.updateMatrix();
      this.sparks.setMatrixAt(i, this.dummy.matrix);
    }
    this.sparks.instanceMatrix.needsUpdate = true;
  }

  private draw(time: number, rise: number, intro: boolean, still: boolean, reveal: number) {
    const f = this.fight;
    const p = f.progress;
    const won = f.phase === 'won';
    const ebb = won ? smoothstep(p, 0.07, 0.93) : 0;
    const up = rise * (1 - ebb);
    this.rise = up;
    this.water.ink.set(MOUTH.x, MOUTH.z, 2 + 36 * Math.sqrt(up), smoothstep(up, 0, 0.12));
    const movement = still ? 0 : Math.sin(time * 1.63);
    const attack = f.phase === 'swing' ? smoothstep(p, 0, 1)
      : f.phase === 'hurt' || f.phase === 'recover' ? 1 - smoothstep(p, 0, 0.76) : 0;
    const after = f.clock - this.hitAt;
    const kick = smoothstep(after, 0, 0.09) * (1 - smoothstep(after, 0.09, 0.42));
    const recoil = kick * (still ? 0.25 : won ? 1.65 : 0.64);
    const rage = f.phase === 'throw' ? Math.sin(p * Math.PI) : 0;
    this.beast.position.set(attack * 1.58 - recoil, (up - 1) * 13.9 + movement * 0.21 - recoil * 0.36 + rage * 0.62, 0);
    this.beast.rotation.set(attack * 0.115 - recoil * 0.19, Math.PI / 2 - attack * f.target * 0.042,
      movement * 0.032 + recoil * (f.hits % 2 ? -0.1 : 0.1) - ebb * 0.25, 'YXZ');
    this.jaw.rotation.x = 0.08 + attack * 0.58 + kick * 0.38 + Math.sin(rise * Math.PI) * 0.47 + rage * 0.7;
    this.target.set(MOUTH.x + reach, f.attack === 'lash' ? 1.96 : 1.24, MOUTH.z + f.target);
    this.tentacles.pose(time, f, this.beast.worldToLocal(this.target), up, still, intro);
    const gold = reveal >= 0.27 || !intro;
    const release = won ? smoothstep(p, 0.07, 0.92) : 0;
    this.jewel.position.copy(heart).applyQuaternion(this.beast.quaternion).add(this.beast.position);
    this.rider(time, movement, intro, still, reveal);
    this.impactBurst(still);
    if (won) {
      this.adi.handPosition(this.aim, 'left').sub(this.root.position);
      this.aim.y += 0.24;
      this.jewel.position.y += ebb * 13.9;
      this.jewel.position.lerp(this.aim, release);
      this.jewel.position.y += Math.sin(release * Math.PI) * 2.6;
    }
    this.jewel.scale.set(0.8, 1.25, 0.8).multiplyScalar((gold ? 1.08 : 0.72) * (1 - release * 0.83));
    this.jewel.rotation.y = time * 1.62 + release * 5.3;
    this.jewel.material.emissive.setHex(won ? 0xffd35a : f.enraged ? 0xff3609 : gold ? 0xffae0b : 0x079fbd);
    this.jewel.material.emissiveIntensity = 2.4 + recoil * 2;
    this.lock.material.color.setHex(f.enraged ? 0xff633c : gold ? 0xffda53 : 0x3ac9e7);
    for (let i = 0; i < this.locks.length; i++) {
      this.cracks[i].visible = f.hits >= (i + 1) * FIGHT_HEALTH / this.locks.length;
      this.locks[i].visible = !this.cracks[i].visible;
      this.locks[i].rotation.z = i * Math.PI * 2 / 3 + (still ? 0 : time * 0.41);
      this.locks[i].scale.setScalar(1 + movement * 0.065 + recoil * 0.25);
    }
    const warning = !intro && (f.phase === 'warning' || f.phase === 'swing');
    this.water.waveLane.set(f.target, warning ? f.radius : 0, f.phase === 'swing' ? reach * p : 0, reach);
    const ripple = intro ? rise : won ? p : (f.clock * 0.72) % 1;
    this.wake.scale.setScalar(1 + (won ? 16 : 8.5) * ripple);
    this.wake.position.set(0, 0.16, 0);
    this.wake.material.opacity = (intro ? 0.38 : 0.38 * (1 - ripple)) * up;
    this.dummy.rotation.set(0, 0, 0);
    for (let i = 0; i < this.spray.count; i++) {
      const v = (time * 0.58 + i * 0.273) % 1;
      const radius = 2.1 + v * (3.1 + i % 5);
      this.dummy.position.set(Math.cos(i * 2.4) * radius, up * 4 * v * (1 - v) * (0.75 + i % 5) - 0.45, Math.sin(i * 2.4) * radius);
      this.dummy.scale.set(0.033, 0.052 + (i % 6) * 0.021, 0.037);
      this.dummy.rotation.z = Math.cos(i * 2.4) * (v - 0.5);
      this.dummy.updateMatrix();
      this.spray.setMatrixAt(i, this.dummy.matrix);
    }
    this.spray.instanceMatrix.needsUpdate = true;
  }

  compose(camera: THREE.PerspectiveCamera, film: { scene: Scene; playback: Playback } | null, still: boolean) {
    const { scene, playback } = film ?? {};
    playback?.sample();
    this.reduced = still;
    const quiet = scene?.shot === 'stillness' || (!scene && !this.fight.clock);
    const beginning = scene?.shot === 'rise';
    const p = playback?.progress ?? 0;
    const rise = quiet ? 0 : beginning ? smoothstep(p, 0.08, 0.92) : 1;
    this.root.visible = !quiet;
    if (quiet) {
      const bells = Number(p > 0.025) + Number(p > 0.155);
      if (bells > this.bells) this.sound('homeBell', 0.75);
      this.bells = bells;
    }
    if (beginning && rise < 0.04) this.breached = false;
    if (!this.breached && beginning && rise > 0.12) {
      this.breached = true;
      this.foam.emit('breach', MOUTH.x, 0, MOUTH.z, 2);
      this.water.addWake(MOUTH.x, MOUTH.z, 0.11);
      this.sound('rumble');
      this.sound('roar', 1.22);
    }
    const reveal = scene?.shot === 'heart' ? p : 0;
    this.draw(quiet ? (p - 1) * 2.6 : beginning ? rise * 1.58 : scene ? 1.58 + p * 1.9 : this.fight.clock + 3.48,
      rise, !!scene, still, reveal);
    if (reveal < 0.44) this.forged = false;
    else if (!this.forged) {
      this.forged = true;
      this.sound('steel', 0.95);
      this.sound('bowDraw', 0.78);
      this.magic.burst(this.start.copy(this.bow.grip).setY(this.bow.grip.y - 0.7), still ? 8 : 42, '#ffce6a');
    }
    this.adi.setGlow(smoothstep(reveal, 0.32, 0.44) * (1 - smoothstep(reveal, 0.44, 0.58)) * (still ? 0.3 : 0.8));
    const portrait = camera.aspect < 0.85;
    const wide = Math.max(1, 0.83 / camera.aspect);
    const tilt = beginning && !still ? 1 - rise : 0;
    const f = this.fight;
    const t = f.progress;
    const after = f.clock - this.hitAt;
    const kick = still || after > 0.19 ? 0 : (1 - smoothstep(after, 0, 0.19)) * Math.sin(after * 58);
    const push = !still && !scene && f.phase !== 'throw' && f.phase !== 'won'
      ? smoothstep(f.shot, 0.1, ARROW_RELEASE) * (1 - smoothstep(f.shot, ARROW_RELEASE, ARROW_CONTACT)) : 0;
    camera.position.set(MOUTH.x + reach + 8.85 * wide - 4 * tilt - 0.53 * push + 0.16 * kick,
      4.35 - 2.93 * tilt - 0.32 * push + 0.06 * kick, MOUTH.z + 5.2 * tilt + 0.7 * f.position + 0.23);
    this.aim.set(MOUTH.x + 1.15, scene ? 3.33 * this.rise + 0.7 : 4.03, MOUTH.z + f.position * 0.19);
    if (quiet) {
      const u = still ? 0.5 : smoothstep(p, 0, 1);
      camera.position.set(MOUTH.x + reach + 3.4 * wide + 2.9 * u, 2.36 + 0.32 * u, MOUTH.z + 1.65 + 1.64 * u);
      this.aim.set(MOUTH.x + reach - 2.2 - u * 5, 1.64 - u * 0.48, MOUTH.z + 0.63);
      this.water.ink.set(MOUTH.x, MOUTH.z, 1.7 + 4.6 * u, 0.83 * u);
    } else if (beginning && rise < 0.12) {
      this.water.ink.z = Math.max(6.3, this.water.ink.z);
      this.water.ink.w = Math.max(0.83, this.water.ink.w);
    } else if (scene?.shot === 'heart' && this.sword.visible) {
      const pull = still ? 0 : smoothstep(p, 0.29, 0.44);
      camera.position.copy(this.sword.localToWorld(this.start.set(0.19, 0.63, -1.6 - pull * 0.67)));
      this.aim.copy(this.sword.localToWorld(this.start.set(-0.042, 0.53, 0)));
    } else if (scene?.shot === 'heart') {
      // Match the three hot notches, then follow the draw back to the playing view.
      const near = still ? 1 : 1 - smoothstep(p, 0.77, 1);
      const arc = still ? 0.5 : smoothstep(p, 0.44, 0.93);
      camera.position.lerp(this.start.set(MOUTH.x + reach - 0.99 + 2.25 * arc, 1.88 + 0.45 * arc,
        MOUTH.z + 2.28 * Math.sqrt(wide)), near);
      this.aim.lerp(this.start.lerpVectors(this.bow.nock, this.bow.grip, 0.45), near);
    } else if (f.phase === 'throw' || this.drowned) {
      this.toss.frame(camera, this.aim, f.phase === 'lost' ? 1 : t, f.position, still);
    } else if (!still && !f.health) {
      const fall = f.phase === 'lost' ? 1 : smoothstep(t, 0.09, 0.95);
      camera.position.lerp(this.start.set(MOUTH.x + reach + 2.52 * wide, 1.37, MOUTH.z + f.position + 2.23), fall);
      this.aim.lerp(this.start.set(MOUTH.x + reach - 0.46, 0.67, MOUTH.z + f.position), fall);
    } else if (!still && f.phase === 'won') {
      const impact = 1 - smoothstep(t, 0.21, 0.6);
      camera.position.lerp(this.start.set(MOUTH.x + 6.8 * wide, 3.71, MOUTH.z + 4.07), impact);
      this.aim.lerp(this.start.copy(this.jewel.position).add(this.root.position), impact);
      const follow = smoothstep(t, 0.32, 0.96);
      camera.position.lerp(this.start.set(MOUTH.x + reach + 3.39 * wide, 2.89, MOUTH.z + f.position - 2.58), follow);
      this.aim.lerp(this.start.set(MOUTH.x + reach - 0.69, 2.07, MOUTH.z + f.position - 0.28), follow);
    }
    camera.lookAt(this.aim);
    const fov = (portrait ? 64 : 56) - 1.65 * push - 1.6 * kick;
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  dispose() {
    this.water.ink.set(0, 0, 0, 0);
    this.water.waveLane.set(0, 0, 0, 0);
    this.root.removeFromParent();
    this.carpet.dispose();
    this.bow.dispose();
    this.tentacles.dispose();
    this.toss.dispose();
    this.adi.setGlow(0);
    this.adi.setPack(true);
    if (this.adi.propHeld === this.sword) this.adi.setProp(null);
    if (!this.fight.health) this.adi.speak(0, 0, false, true);
    this.adi.clearAction();
    this.spray.dispose();
    this.sparks.dispose();
    for (const mesh of [this.jewel, this.lock, this.spray, this.wake, this.shock, this.sparks]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
