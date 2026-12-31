import * as THREE from 'three';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { AssiShadow } from './AssiShadow';
import { WorldAssets } from './geometry';
import { Magic } from './Magic';
import { createRiverSword } from './RiverSword';
import { navikChapter } from './screenplay';
import { ARENA_HALF, ARROW_CONTACT, ARROW_RELEASE, ShadowFight, WATER_IMPACT } from './shadowFight';
import type { ShadowPhase } from './shadowFight';
import { Splashes } from './Splashes';
import { Traveler } from './Traveler';
import { WaveField } from './waterMath';

function until(fight: ShadowFight, phase: ShadowPhase, steer = 0) {
  for (let i = 0; i < 360 && fight.phase !== phase; i++) fight.advance(1 / 60, steer);
  expect(fight.phase).toBe(phase);
}

function dodgeUntil(fight: ShadowFight, done: () => boolean, firing = true) {
  for (let i = 0; i < 600 && !done(); i++) fight.advance(1 / 60, -fight.side, firing);
  expect(done()).toBe(true);
}

describe('ShadowFight', () => {
  it('commits a tap through loose, contact and recovery while strafing, without buffering repeats', () => {
    const fight = new ShadowFight();
    fight.advance(0, 1, true);
    expect(fight.strike()).toBe(true);
    expect(fight.strike()).toBe(false);
    fight.advance(0.62, -1);
    expect(fight.shot).toBeGreaterThan(ARROW_RELEASE);
    expect(fight.hits).toBe(0);
    const paused = fight.view, clock = fight.clock;
    fight.advance(0, 1, true);
    expect(fight.view).toEqual(paused);
    expect(fight.clock).toBe(clock);
    fight.advance(0.38, -1);
    expect(fight.view).toMatchObject({ position: -ARENA_HALF, hits: 1, enemyHealth: 11 });
    const contact = fight.shot;
    expect(contact).toBeGreaterThanOrEqual(ARROW_CONTACT);
    expect(fight.strike()).toBe(false);
    fight.advance(0.06, -1);
    expect(fight.shot).toBeGreaterThan(contact);
    fight.advance(0.24, -1);
    expect(fight.view).toMatchObject({ shot: 0, hits: 1 });
  });

  it('locks a side-biased lash, staggers only on contact and alternates to a wider, escapable sweep', () => {
    const away = new ShadowFight(), toward = new ShadowFight();
    const { target, radius, side } = away;
    away.advance(0.44, 0);
    until(away, 'swing', -side);
    expect(away.target).toBe(target);
    until(away, 'recover', -side);
    expect(away.health).toBe(12);
    expect(Math.abs(away.position - target)).toBeGreaterThan(radius);

    expect(toward.strike()).toBe(true);
    toward.advance(0.44, 0);
    until(toward, 'hurt', side);
    const stopped = toward.position;
    expect(Math.abs(stopped - target)).toBeLessThanOrEqual(radius);
    toward.advance(0.4, -side, true);
    expect(toward.view).toMatchObject({ position: stopped, health: 9, hits: 1, shot: 0 });
    expect(toward.strike()).toBe(false);

    until(away, 'warning', -side);
    expect(away.view).toMatchObject({ attack: 'sweep', position: -ARENA_HALF, side: -side });
    expect(away.radius).toBeGreaterThan(radius);
    until(away, 'recover', -away.side);
    expect(away.health).toBe(12);
  });

  it('counts spaced arrows and locks controls until after the single water impact', () => {
    const fight = new ShadowFight();
    dodgeUntil(fight, () => fight.hits === 5);
    for (let i = 0; i < 240; i++) fight.advance(1 / 60, -fight.side);
    expect(fight.view).toMatchObject({ hits: 5, enraged: false });
    expect(fight.strike()).toBe(true);
    dodgeUntil(fight, () => fight.phase === 'throw', false);
    const position = fight.position;
    expect(fight.view).toMatchObject({ hits: 6, health: 12, enraged: true });
    fight.advance((WATER_IMPACT - fight.progress) * fight.duration - 0.01, 1, true);
    expect(fight.view).toMatchObject({ health: 12, shot: 0, position });
    expect(fight.strike()).toBe(false);
    fight.advance(0.02, -1, true);
    expect(fight.health).toBe(4.8);
    fight.advance(1, 1, true);
    expect(fight.view).toMatchObject({ phase: 'throw', position, shot: 0, health: 4.8 });
    until(fight, 'warning');
    expect(fight.strike()).toBe(true);
  });

  it.each([[1, 3.6], [2, 2.4], [3, 1.2]])('takes 60% of the remaining health after %i ordinary hits', (hits, remaining) => {
    const fight = new ShadowFight();
    for (let i = 0; i < hits; i++) {
      until(fight, 'hurt');
      until(fight, 'warning');
    }
    dodgeUntil(fight, () => fight.phase === 'throw');
    expect(fight.health).toBe(12 - 3 * hits);
    fight.advance(fight.duration, 0);
    expect(fight.view).toMatchObject({ phase: 'warning', health: remaining, enemyHealth: 6 });
    until(fight, 'hurt');
    expect(fight.health).toBeCloseTo(Math.max(0, remaining - 3));
  });

  it('resolves a fatal sweep before a slightly later arrow on the same frame', () => {
    const fight = new ShadowFight();
    for (const health of [9, 6, 3]) {
      until(fight, 'hurt');
      expect(fight.health).toBe(health);
      until(fight, 'warning');
    }
    fight.advance(1, 0, true);
    expect(fight.view).toMatchObject({ phase: 'hurt', health: 0, hits: 0 });
    fight.advance(2, 1, true);
    expect(fight.view).toMatchObject({ phase: 'lost', health: 0, enemyHealth: 12 });
    expect(fight.strike()).toBe(false);
  });

  it('lets held fire and well-timed dodges beat both attack tempos, then plays out the win', () => {
    const fight = new ShadowFight();
    let releases = 0, throws = 0, normal = 0, rage = 0;
    for (let i = 0; i < 20 * 30 && fight.phase !== 'won'; i++) {
      const { phase, shot } = fight;
      fight.advance(1 / 30, -fight.side, true);
      if (shot < ARROW_RELEASE && fight.shot >= ARROW_RELEASE) releases++;
      if (phase !== 'throw' && fight.phase === 'throw') throws++;
      if (phase === 'swing' && fight.phase === 'recover') {
        if (fight.enraged) rage++;
        else normal++;
      }
    }
    expect(releases).toBe(12);
    expect(throws).toBe(1);
    expect(rage).toBeGreaterThan(normal);
    expect(fight.view).toMatchObject({ phase: 'won', health: 4.8, enemyHealth: 0, hits: 12 });
    expect(fight.finished).toBe(false);
    fight.advance(2, 1, true);
    expect(fight.finished).toBe(true);
  });
});

describe('Assi Nala', () => {
  function encounter() {
    const gradient = () => ({ addColorStop() {} });
    const context = {
      createLinearGradient: gradient, createRadialGradient: gradient, fillRect() {}, strokeRect() {}, fillText() {},
      measureText: () => ({ width: 100 }), beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, save() {},
      translate() {}, rotate() {}, bezierCurveTo() {}, fill() {}, arc() {}, restore() {}, ellipse() {},
    };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const assets = new WorldAssets(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(56, 1.6);
    vi.spyOn(assets, 'materialMaps').mockReturnValue({ color: new THREE.Texture(), height: new THREE.Texture() });
    const adi = new Traveler('prince'), foam = new Splashes(), magic = new Magic(), water = new WaveField();
    scene.add(adi.group);
    const sounds: string[] = [];
    const lane = createRiverSword(assets);
    const shadow = new AssiShadow(scene, assets, adi, water, foam, magic, kind => sounds.push(kind));
    const fan = shadow.root.getObjectByName('Assi / tide fan')!;
    const ray = new THREE.Raycaster(adi.group.position.clone(), new THREE.Vector3(-1, 0, 0), 0, 0.8);
    ray.ray.origin.x += 0.4;
    function reachesRiderAt(z: number) {
      ray.ray.origin.y = shadow.fight.attack === 'lash' ? 1.96 : 1.24;
      ray.ray.origin.z = shadow.root.position.z + z;
      fan.updateWorldMatrix(true, false);
      return ray.intersectObject(fan, false).length > 0;
    }
    onTestFinished(() => {
      vi.unstubAllGlobals();
      adi.dispose();
      foam.dispose();
      magic.dispose();
      assets.dispose();
    });
    return { shadow, adi, camera, scene, assets, water, sounds, lane, reachesRiderAt };
  }

  it('brings the tentacle itself through Adi on both impacts and withdraws it between attacks', () => {
    const { shadow, camera, sounds, reachesRiderAt } = encounter();
    const nextPhase = () => {
      shadow.update(shadow.fight.duration - shadow.fight.elapsed, 0);
      shadow.compose(camera, null, false);
      return reachesRiderAt(shadow.fight.position);
    };
    for (const attack of ['lash', 'sweep']) {
      const health = shadow.fight.health;
      expect(nextPhase()).toBe(false);
      expect(sounds.at(-1)).toBe(attack);
      expect(nextPhase()).toBe(true);
      expect(shadow.fight.health).toBe(health - 3);
      expect(nextPhase()).toBe(false);
    }
    shadow.dispose();
  });

  it('turns the blade into a bow, lands each arrow and rescues Adi after the sixth', () => {
    const { shadow, adi, camera, scene, assets, water, sounds, lane, reachesRiderAt } = encounter();
    const sword = adi.propHeld!;
    expect(sword).not.toBe(lane);
    const steel = (lane.children[0] as THREE.Mesh).geometry;
    expect((sword.children[0] as THREE.Mesh).geometry).toBe(steel);
    const shot = navikChapter('shadow', 80).find(item => item.shot === 'heart')!;
    shadow.compose(camera, { scene: shot, playback: { seconds: 1, progress: 0.23, level: 0, sample() {} } }, false);
    camera.updateMatrixWorld();
    adi.group.updateMatrixWorld();
    const visible: THREE.Mesh[] = [];
    adi.group.traverseVisible(node => { if (node instanceof THREE.Mesh) visible.push(node); });
    for (const [x, y] of [[0.003, 0.366], [0.011, 0.513], [0.028, 0.659]]) {
      const notch = sword.localToWorld(new THREE.Vector3(x, y, 0));
      const screen = notch.clone().project(camera);
      expect(Math.max(Math.abs(screen.x), Math.abs(screen.y))).toBeLessThan(0.8);
      const ray = new THREE.Raycaster(camera.position, notch.sub(camera.position).normalize());
      const [first] = ray.intersectObjects(visible, false);
      expect(first?.object.name).toBe('Talwar / three burning notches');
    }
    const diamond = shadow.root.getObjectByName('Assi / last diamond')!;
    const bow = adi.group.getObjectByName('River bow')!;
    const arrow = scene.getObjectByName('River bow / arrow')!;
    expect(bow.visible).toBe(false);
    shadow.compose(camera, { scene: shot, playback: { seconds: 3, progress: 0.66, level: 0, sample() {} } }, false);
    expect(sword.visible).toBe(false);
    expect(bow.visible && arrow.visible).toBe(true);
    const f = shadow.fight;
    const launch = adi.group.position.x;
    shadow.strike();
    let rescued = false;
    for (let i = 0; i < 21 * 24 && !f.finished; i++) {
      const { hits, health, phase } = f;
      shadow.update(1 / 24, -f.side, true);
      shadow.compose(camera, null, hits >= 6 && phase !== 'throw');
      if (phase === 'swing' && f.phase === 'recover') {
        const impact = `${f.attack} at ${f.target}, recovery ${f.progress}`;
        expect(reachesRiderAt(f.target), impact).toBe(true);
        expect(reachesRiderAt(f.position), impact).toBe(false);
      }
      if (hits !== f.hits) {
        expect(arrow.visible).toBe(true);
        const tip = arrow.localToWorld(new THREE.Vector3(0, 0, 0.86));
        expect(tip.distanceTo(diamond.getWorldPosition(new THREE.Vector3()))).toBeLessThan(0.01);
        expect(sounds.filter(sound => sound === 'smash')).toHaveLength(f.hits);
      }
      if (health !== f.health) {
        expect(f.phase).toBe('throw');
        expect(f.health).toBe(4.8);
        expect(bow.visible || arrow.visible).toBe(false);
        expect(adi.group.position.x).toBeGreaterThan(launch + 2);
        expect(adi.group.position.y).toBeLessThan(0.5);
      }
      if (phase === 'throw' && f.phase === 'warning') {
        expect(adi.group.position.x).toBeCloseTo(launch);
        expect(bow.visible).toBe(true);
        rescued = true;
      }
    }
    expect(rescued && f.finished).toBe(true);
    expect(sounds.filter(sound => sound === 'loose')).toHaveLength(12);
    expect(sounds.filter(sound => sound === 'rugLift')).toHaveLength(1);
    expect(sounds.filter(sound => sound === 'gasp')).toHaveLength(1);
    shadow.dispose();
    expect(adi.propHeld).toBeNull();
    expect(bow.parent || arrow.parent).toBeNull();
    expect(assets.geometries.has(steel)).toBe(true);
    expect(water.ink.w).toBe(0);
    expect(water.waveLane.y).toBe(0);
  });
});
