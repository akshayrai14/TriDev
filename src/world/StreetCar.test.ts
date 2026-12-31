import * as THREE from 'three';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { RIDER_PALM } from './bikeMath';
import { RING_ROAD, TRAFFIC_LANES } from './edgeMath';
import { WorldAssets } from './geometry';
import { ROUTE_LENGTH, shoreX } from './ghatMath';
import { NayaDrive } from './NayaDrive';
import { SHOP } from './relics';
import { Splashes } from './Splashes';
import { CarMotion, StreetCar } from './StreetCar';
import { Traveler } from './Traveler';
import { contactTraffic, hitBlock } from './roadMath';
import { BRIDGE, CRACK, FORK, FREIGHT, freightPose, SHOULDERS, SPAN } from './navik';
import { RAJ_BRIDGE } from './trainMath';
import { sandHeight, WaveField } from './waterMath';

describe('the Kite car', () => {
  function steerAt(x: number, turns = [514, 468, 439, 308, 277, 201]) {
    return x > turns[0] ? 0 : x > turns[1] ? -1 : x > turns[2] ? 0
      : x > turns[3] ? 1 : x > turns[4] ? 0 : x > turns[5] ? -1 : 0;
  }

  function crossing(hz: number, jumpAt = 176, slow = false, turns?: number[], delay = 0) {
    const car = new CarMotion(BRIDGE.z, 'car', true);
    const phases = new Set();
    let firstContact: number | undefined;
    for (let i = 0; i < 25 * hz && !car.crossingLost && car.x > BRIDGE.finish + 0.001; i++) {
      const x = car.x;
      if (x <= jumpAt && !phases.has('soar')) car.armJump();
      car.advance(1 / hz, i < delay * hz ? 0 : 1, car.jump === 'switch' ? -1 : steerAt(x, turns), slow && x < 199 && x > 178);
      phases.add(car.jump);
      if (car.carried) {
        expect(car.surface).toBeCloseTo(FREIGHT.roof);
        const { offset, yaw } = freightPose(car.wagonX);
        const dx = car.x - car.wagonX, dz = car.z - BRIDGE.z - offset;
        const side = Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw));
        firstContact ??= side;
        expect(Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw))).toBeLessThan(FREIGHT.length / 2);
        expect(side).toBeLessThanOrEqual(FREIGHT.width / 2);
      }
    }
    return { phases, car, firstContact };
  }

  it.each([[30, 0], [60, 176], [120, 0], [60, 199]])('rides the turnout and reaches the lower tunnel at %i Hz (Shift at %i, 0 for auto)', (hz, jumpAt) => {
    const { phases, car } = crossing(hz, jumpAt);
    expect([...phases]).toEqual(['approach', 'soar', 'aboard', 'switch', 'transfer', 'land', 'tunnel']);
    expect(car.x).toBeCloseTo(BRIDGE.finish);
    expect(car.surface).toBeCloseTo(FORK.floor);
    expect(car.z).toBeCloseTo(BRIDGE.z);
  });

  it('drifts, waits for both controls, then hands steering and braking back inside the tunnel', () => {
    const car = new CarMotion(BRIDGE.z, 'car', true);
    for (let i = 0; i < 900 && !car.carried; i++) car.advance(1 / 60, 1, steerAt(car.x), false);
    expect(car.jump).toBe('aboard');
    car.advance(0.33, 0, 0, false);
    expect(Math.abs(car.yaw)).toBeGreaterThan(0.25);
    expect(car.slip).toBeGreaterThan(0.8);
    car.advance(7, 1, 0, false);
    expect(car.jump).toBe('switch');
    expect(car.trainSpeed).toBeCloseTo(0);
    const hold = [car.x, car.z, car.surface];
    car.advance(8, 0, -1, false);
    car.advance(1, 1, 1, false);
    car.advance(0, 1, -1, false);
    expect([car.x, car.z, car.surface]).toEqual(hold);
    car.advance(0.02, 1, -1, false);
    expect(car.jump).toBe('transfer');
    car.advance(FORK.flight, 0, 0, false);
    expect(car.jump).toBe('land');
    expect(car.x).toBeLessThan(SPAN.west);
    expect(car.surface).toBeCloseTo(FORK.floor);
    expect(Math.abs(car.z - BRIDGE.z)).toBeLessThan(0.1);
    car.advance(FORK.settle, 0, 0, false);
    expect(car.jump).toBe('tunnel');
    const speed = car.speed;
    car.advance(0.32, 0, 1, true);
    expect(car.speed).toBeLessThan(speed);
    expect(car.offset).toBeLessThan(0);
  });

  it('keeps the pitched car clear of the road and then plants the tyres on the moving roof', ({ onTestFinished }) => {
    const context = { fillRect() {}, strokeRect() {}, fillText() {}, measureText: () => ({ width: 100 }) };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const assets = new WorldAssets();
    const car = new StreetCar(assets, BRIDGE.z, 'car', true);
    onTestFinished(() => {
      vi.unstubAllGlobals();
      car.dispose();
      assets.dispose();
    });
    const bounds = new THREE.Box3();
    for (let i = 0; i < 17 * 120 && car.jump !== 'tunnel'; i++) {
      if (car.x <= 176) car.armJump();
      car.advance(1 / 120, 1, car.jump === 'switch' ? -1 : steerAt(car.x), false);
      if (car.jump !== 'soar' && car.jump !== 'land' && !(car.carried && car.jumpTime < 0.33)) continue;
      car.pose(1 / 120);
      const deck = car.jump === 'land' ? FORK.floor : car.x >= SPAN.east ? BRIDGE.surface : FREIGHT.roof;
      expect(bounds.setFromObject(car.group, true).min.y, car.jump).toBeGreaterThanOrEqual(deck - 0.001);
    }
    expect(car.jump).toBe('tunnel');
  });

  it('rolls into play ahead of the herd and gives a late driver time to recover', () => {
    const stalled = new CarMotion(BRIDGE.z, 'car', true);
    const herd = stalled.herdX;
    stalled.advance(1.85, 0, 0, false);
    expect(stalled.x).toBeLessThan(BRIDGE.start);
    expect(stalled.herdX).toBeLessThan(herd);
    expect(stalled.herdX - stalled.x).toBeGreaterThan(25);
    expect(crossing(60, 176, false, undefined, 1.85).car.jump).toBe('tunnel');
    stalled.advance(4, 0, 0, true);
    expect(stalled.jump).toBe('caught');
  });

  it('holds a half-supported shoulder, but drops the car past the centre line', () => {
    const panel = SHOULDERS[0];
    const atLip = (over: number) => {
      const car = new CarMotion(BRIDGE.z, 'car', true);
      while (car.x > panel.east + 0.5) car.advance(1 / 120, 1, 0, false);
      car.offset = panel.side * (BRIDGE.halfWidth - CRACK.width + over);
      car.advance(1 / 60, 1, 0, false);
      return car.jump;
    };
    expect(atLip(-0.08)).toBe('approach');
    expect(atLip(0.08)).toBe('fall');
    const runner = new CarMotion(BRIDGE.z, 'car', true);
    runner.advance(4.9, 1, 0, false);
    expect(runner.jump).toBe('fall');
    expect(runner.jumpScale).toBeLessThan(1);
    runner.advance(3, 1, 0, false);
    expect(runner.jump).toBe('wreck');
  });

  it('recovers an overhanging wheel on the moving roof', () => {
    const { car, firstContact } = crossing(60, 176, false, [514, 468, 439, 308, 277, 219]);
    expect(firstContact! + car.halfWidth).toBeGreaterThan(FREIGHT.width / 2);
    expect(car.jump).toBe('tunnel');
    expect(Math.abs(car.offset) + car.halfWidth).toBeLessThan(FREIGHT.width / 2 + 0.001);
  });

  it('catches half a tilted footprint but not less, including where two roof edges cut the car', () => {
    const touch = (shift: number, dz: number, yaw: number) => {
      const car = new CarMotion(BRIDGE.z, 'car', true);
      while (car.x > 176 && !car.crossingLost) car.advance(1 / 120, 1, steerAt(car.x), false);
      expect(car.armJump()).toBe(true);
      car.advance(1 / 120, 1, 0, false);
      car.wagonX += shift;
      car.offset = dz;
      car.lateral = 0;
      car.yaw = yaw;
      car.roll = 0.08;
      for (let i = 0; i < 180 && car.jump === 'soar'; i++) car.advance(1 / 120, 1, 0, false);
      return car;
    };
    // Measure the intercept on the moving train, then shift it by a known distance.
    const reference = touch(0, 0, 0.2);
    expect(reference.jump).toBe('aboard');
    const intercept = reference.x - reference.wagonX;
    for (const side of [-1, 1]) {
      const edge = touch(intercept, side * FREIGHT.width / 2, side * 0.2);
      expect(edge.jump).toBe('aboard');
      expect(edge.surface).toBeCloseTo(FREIGHT.roof);
      expect(Math.abs(edge.roll)).toBeGreaterThan(0.03);
      edge.advance(1.25, -1, side, true);
      const wagon = freightPose(edge.wagonX);
      expect(Math.abs(edge.roll) + Math.abs(edge.yaw - wagon.yaw)).toBeLessThan(0.01);
      expect(Math.abs(edge.offset - wagon.offset) + edge.halfWidth).toBeLessThan(FREIGHT.width / 2);
      expect(touch(intercept, side * (FREIGHT.width / 2 + 0.001), side * 0.2).jump).toBe('fall');
      const end = intercept - side * FREIGHT.length / 2;
      expect(touch(end, 0, 0.2).jump).toBe('aboard');
      expect(touch(end - side * 0.001, 0, 0.2).jump).toBe('fall');
    }
    // Same centre, but yawing the long axis changes the supported area from 52% to 45%.
    const corner = intercept - (FREIGHT.length / 2 - 0.7);
    expect(touch(corner, FREIGHT.width / 2 - 0.4, -0.2).jump).toBe('aboard');
    expect(touch(corner, FREIGHT.width / 2 - 0.4, 0.2).jump).toBe('fall');
  });

  it.each([
    { side: -1, release: 227, input: 0, jumpAt: 176 },
    { side: 1, release: 201, input: -1, jumpAt: 176 },
    { side: -1, release: 221, input: 1, jumpAt: 176 },
  ])('falls past the rails into the moving river on side $side from x=$jumpAt', ({ side, release, input, jumpAt }) => {
    const car = new CarMotion(BRIDGE.z, 'car', true);
    const waves = new WaveField();
    const turns = [514, 468, 439, 308, 277, release];
    let missed = false;
    for (let i = 0; i < 25 * 60 && !car.crossingLost && !car.carried; i++) {
      if (car.x <= jumpAt) car.armJump();
      const dt = car.jumpScale / 60;
      waves.update(car.crossingTime + dt);
      car.advance(dt, 1, car.x > release ? steerAt(car.x, turns) : input, false, undefined, waves);
      if (car.jump === 'fall' && !missed) {
        missed = true;
        expect(Math.abs(car.x - car.wagonX)).toBeLessThan(FREIGHT.length / 2);
        expect(side * car.offset).toBeGreaterThan(FREIGHT.width / 2);
        expect(car.fallingSpeed).toBeGreaterThan(0);
      }
    }
    expect(missed).toBe(true);
    expect(car.jump).toBe('splash');
    expect(car.surface).toBeCloseTo(waves.height(car.x, car.z), 2);
    expect(side * car.offset - car.halfWidth).toBeGreaterThan(7);
    expect(-side * car.roll).toBeGreaterThan(0.25);
    const { x, z, airPitch } = car;
    for (let i = 0; i < 75; i++) {
      waves.update(car.crossingTime + 1 / 60);
      car.advance(1 / 60, 1, input, false, undefined, waves);
    }
    expect(car.x).toBeGreaterThan(SPAN.west + car.spec.length / 2);
    expect(car.x).toBeLessThan(x - 0.5);
    expect(car.z).toBeLessThan(z);
    expect(car.airPitch).toBeLessThan(airPitch);
    const submerged = waves.height(car.x, car.z) - car.surface;
    expect(submerged).toBeGreaterThan(0.25);
    expect(submerged).toBeLessThan(1);
  });

  it('pivots on the first contact with the sand instead of burying the bonnet and snapping upright', ({ onTestFinished }) => {
    const context = { fillRect() {}, strokeRect() {}, fillText() {}, measureText: () => ({ width: 100 }) };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const assets = new WorldAssets();
    const car = new StreetCar(assets, BRIDGE.z, 'car', true);
    onTestFinished(() => {
      vi.unstubAllGlobals();
      car.dispose();
      assets.dispose();
    });
    car.advance(5, 1, 0, false);
    const bounds = new THREE.Box3();
    for (let i = 0; i < 120 && !car.crossingLost; i++) {
      car.advance(1 / 60, 0, 0, false);
      if (car.surface > 4) continue;
      car.pose(1 / 60);
      expect(bounds.setFromObject(car.group, true).min.y).toBeGreaterThanOrEqual(sandHeight(car.x, car.z) - 0.01);
    }
    expect(car.jump).toBe('wreck');
    expect(car.airPitch).toBeGreaterThan(0.5);
    car.advance(0.4, 0, 0, false);
    expect(car.airPitch).toBe(0);
  });

  it('lets the handbrake slide the rear while turning and brake firmly when straight', () => {
    const slide = new CarMotion(BRIDGE.z, 'car', true);
    const brake = new CarMotion(BRIDGE.z, 'car', true);
    slide.advance(0.45, 1, 1, true);
    brake.advance(0.45, 1, 0, true);
    expect(slide.slip).toBeGreaterThan(0.8);
    expect(slide.speed).toBeGreaterThan(brake.speed + 5);
    slide.advance(0.8, 1, 0, false);
    expect(slide.slip).toBeLessThan(0.01);
    expect(Math.abs(slide.lateral)).toBeLessThan(0.05);
  });

  it('allows a late turn and an early release without bouncing off the railing on the next bend', () => {
    const { car } = crossing(60, 176, false, [506, 467, 434, 317, 282, 209]);
    expect(car.jump).toBe('tunnel');
  });

  it('matches the train after braking and steadies residual drift on a lined-up jump', () => {
    expect(crossing(60, 176, true).car.jump).toBe('tunnel');
    expect(crossing(60, 176, false, [514, 468, 439, 308, 277, 184]).car.jump).toBe('tunnel');
  });

  it('launches automatically at 180 km/h after braking without moving the wagon to catch the car', () => {
    const car = new CarMotion(BRIDGE.z, 'car', true);
    for (let i = 0; i < 1600 && car.jump === 'approach'; i++) {
      car.advance(1 / 120, 1, steerAt(car.x), car.x < 202 && car.x > 181);
    }
    expect(car.jump).toBe('soar');
    expect(car.speed * 3.6).toBeGreaterThanOrEqual(180);
    expect(car.speed * 3.6).toBeLessThan(183);
    while (car.jump === 'soar') {
      const x = car.wagonX, speed = car.trainSpeed;
      car.advance(1 / 120, 0, 0, false);
      expect(Math.abs((x - car.wagonX) * 120 - speed)).toBeLessThan(0.05);
    }
    expect(car.jump).toBe('aboard');
  });

  it('stops a second-shoulder crash on the straight railway below the bend, not the sand', () => {
    const car = new CarMotion(BRIDGE.z, 'car', true);
    for (let i = 0; i < 1200 && !car.crossingLost; i++) {
      car.advance(1 / 120, 1, car.x < 439 ? 0 : steerAt(car.x), false);
    }
    expect(car.jump).toBe('wreck');
    expect(car.solidImpact).toBe(true);
    expect(car.surface).toBeCloseTo(RAJ_BRIDGE.deckTop);
    const at = [car.x, car.z, car.surface];
    car.advance(1.5, 1, -1, false);
    expect([car.x, car.z, car.surface]).toEqual(at);
  });

  it('accelerates smoothly, steers within the carriageway, brakes and can reverse', () => {
    const car = new CarMotion(-55);
    const first = car.x - shoreX(car.z);
    car.advance(1 / 60, 1, 1, false);
    expect(car.speed).toBeGreaterThan(0);
    expect(car.speed).toBeLessThan(1);
    for (let i = 0; i < 240; i++) car.advance(1 / 60, 1, 1, false);
    expect(car.z).toBeLessThan(-90);
    expect(car.x - shoreX(car.z)).toBeGreaterThan(first);
    expect(car.x - shoreX(car.z) + 1).toBeLessThan(RING_ROAD.medianTo);
    for (let i = 0; i < 65; i++) car.advance(1 / 60, 1, 0, true);
    expect(car.speed).toBe(0);
    const stopped = car.z;
    for (let i = 0; i < 60; i++) car.advance(1 / 60, -1, 0, false);
    expect(car.z).toBeGreaterThan(stopped);
  });

  it('turns onto the other carriageway and cannot drive beyond either end of the road', () => {
    const car = new CarMotion(-ROUTE_LENGTH + 50);
    for (let i = 0; i < 120; i++) car.advance(0.05, 1, -1, false);
    expect(car.z).toBeGreaterThan(-ROUTE_LENGTH);
    expect(car.speed).toBe(0);
    car.turnAround();
    expect(car.direction).toBe(1);
    expect(car.x - shoreX(car.z)).toBeGreaterThan(RING_ROAD.medianFrom);
    for (let i = 0; i < 2000; i++) car.advance(0.05, 1, -1, false);
    expect(car.z).toBeLessThan(0);
    expect(car.speed).toBe(0);
    expect(car.x - shoreX(car.z) + 1).toBeLessThan(RING_ROAD.carriageFrom);
  });
});

describe('road contact and handling', () => {
  function arrival() {
    const context = { fillRect() {}, strokeRect() {}, fillText() {}, measureText: () => ({ width: 100 }) };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const assets = new WorldAssets();
    const kite = new StreetCar(assets, SHOP.z);
    const driver = new Traveler('racer');
    const spray = new Splashes();
    const sound = vi.fn();
    const drive = new NayaDrive(kite, driver, spray, sound);
    onTestFinished(() => {
      vi.unstubAllGlobals();
      spray.dispose();
      driver.dispose();
      kite.dispose();
      assets.dispose();
    });
    return { kite, driver, drive, sound };
  }

  it('cranks once before the car pulls away, then revs and cuts the motor as Adi gets out', () => {
    const { drive, sound } = arrival();
    drive.sample('depart', 0, 0);
    for (const u of [0.02, 0.02, 0.05]) drive.sample('depart', u, 1 / 30);
    expect(sound.mock.calls.filter(([kind]) => kind === 'starter')).toHaveLength(1);
    expect(drive.audio()).toMatchObject({ kind: null, throttle: 0, speed: 0 });
    drive.sample('depart', 0.09, 1 / 30);
    const initial = drive.audio();
    expect(initial.kind).toBe('car');
    expect(initial.speed).toBeGreaterThan(0);
    drive.sample('depart', 0.19, 1 / 30);
    expect(drive.audio().throttle).toBeGreaterThan(initial.throttle);
    drive.sample('drift', 0.29, 0);
    expect(drive.audio().stroke).toBeGreaterThan(0);
    drive.sample('drift', 0.75, 0);
    expect(drive.audio().kind).toBeNull();
    drive.finish();
  });

  it('keeps one palm on the rim and the other on the moving handbrake until release', () => {
    const { kite, driver, drive, sound } = arrival();
    const palm = (side: string) => driver.group.getObjectByName('Forearm' + side)!.localToWorld(new THREE.Vector3().copy(RIDER_PALM));
    const wrist = driver.group.getObjectByName('WristRight')!;
    const handMeshes = () => {
      const parts: THREE.Mesh[] = [];
      wrist.parent!.traverseVisible(part => { if (part instanceof THREE.Mesh) parts.push(part); });
      return parts;
    };
    const rim = kite.steeringWheel!;
    drive.sample('depart', 0.86, 0);
    const open = handMeshes();
    const left = rim.worldToLocal(palm('Left'));
    const right = rim.worldToLocal(palm('Right'));
    drive.sample('depart', 1, 0);
    const grip = kite.handbrake.worldToLocal(palm('Right'));
    expect(grip.z).toBeGreaterThan(0.18);
    expect(Math.hypot(grip.x, grip.y)).toBeLessThan(0.005);
    drive.sample('drift', 0, 0);
    const low = palm('Right').y;
    for (const u of [0.03, 0.06, 0.06, 0.09, 0.13, 0.23]) {
      drive.sample('drift', u, 1 / 60);
      expect(kite.handbrake.worldToLocal(palm('Right')).distanceTo(grip)).toBeLessThan(0.005);
      expect(rim.worldToLocal(palm('Left')).distanceTo(left)).toBeLessThan(0.005);
      // The closed fingers must be visible outside the leather on the camera side.
      driver.group.updateMatrixWorld(true);
      const across = new THREE.Vector3(-1, 0, 0).transformDirection(kite.handbrake.matrixWorld);
      const hand = handMeshes();
      for (const z of [-0.026, 0.026]) {
        const from = kite.handbrake.localToWorld(new THREE.Vector3(0.07, 0, grip.z + z));
        expect(new THREE.Raycaster(from, across, 0, 0.044).intersectObjects(hand, false).length).toBeGreaterThan(0);
      }
    }
    expect(palm('Right').y - low).toBeGreaterThan(0.16);
    drive.sample('drift', 0.56, 0);
    expect(rim.worldToLocal(palm('Right')).distanceTo(right)).toBeLessThan(0.005);
    expect(handMeshes()).toEqual(open);
    drive.sample('drift', 0.12, 0);
    expect(sound.mock.calls.filter(([kind]) => kind === 'handbrake')).toHaveLength(1);
    drive.finish();
    expect(kite.handbrake.rotation.x).toBe(0);
    expect(handMeshes()).toEqual(open);
  });

  it('supports the driver above the cushion and plants each sole on the moving pedals through the turn', () => {
    const { kite, driver, drive } = arrival();
    const cabin = kite.steeringWheel!.parent!;
    for (const [shot, u, pedal] of [['depart', 0, 'Accelerator'], ['depart', 0.34, 'Accelerator'],
      ['depart', 0.9, 'Brake'], ['drift', 0.33, 'Brake']] as const) {
      drive.sample(shot, u, 0);
      kite.group.updateMatrixWorld(true);
      const up = new THREE.Vector3(0, 1, 0).transformDirection(cabin.matrixWorld);
      for (const [side, name] of [['Left', 'Clutch'], ['Right', pedal]]) {
        const knee = driver.group.getObjectByName('Knee' + side)!;
        const hip = knee.parent!.getWorldPosition(new THREE.Vector3());
        const [cushion] = new THREE.Raycaster(hip, up.clone().negate(), 0, 0.105).intersectObject(cabin);
        expect(cushion.distance).toBeGreaterThan(0.04);
        expect(knee.getWorldPosition(new THREE.Vector3()).sub(hip).dot(up)).toBeGreaterThan(0.09);
        const sole = (z: number) => knee.localToWorld(new THREE.Vector3(0, -0.4185, z));
        const ball = sole(0.09);
        const [pad] = new THREE.Raycaster(ball.clone().addScaledVector(up, 0.04), up.clone().negate(), 0, 0.08)
          .intersectObject(cabin.getObjectByName(name)!);
        expect(ball.distanceTo(pad.point)).toBeLessThan(0.005);
        for (const z of [-0.066, 0.15]) expect(cabin.worldToLocal(sole(z)).y).toBeGreaterThan(0.3015);
      }
    }
    drive.finish();
  });

  it('frames the wheel from behind the seats and follows the shoe onto the brake in portrait and landscape', () => {
    const { kite, drive, driver } = arrival();
    driver.setOutfit('street');
    const lens = new THREE.PerspectiveCamera(56, 1, 0.09, 3200);
    const cabin = kite.steeringWheel!.parent!;
    for (const aspect of [0.45, 16 / 9]) {
      lens.aspect = aspect;
      for (const u of [0.58, 0.76, 0.79, 0.8, 0.822, 0.87]) {
        drive.sample('depart', u, 0);
        drive.compose(lens, false);
        lens.updateMatrixWorld();
        const inside = cabin.worldToLocal(lens.position.clone());
        const seatView = u < 0.78;
        if (seatView) expect(inside.z).toBeLessThan(-0.55);
        const target = seatView ? kite.steeringWheel!.getWorldPosition(new THREE.Vector3())
          : driver.group.getObjectByName('KneeRight')!.localToWorld(new THREE.Vector3(0, -0.4185, 0.09));
        const point = target.project(lens);
        expect(Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z))).toBeLessThan(1);
        if (!seatView) {
          driver.group.updateMatrixWorld(true);
          const vertex = new THREE.Vector3();
          let nearest = 1;
          driver.group.getObjectByName('KneeRight')!.traverseVisible(part => {
            if (!(part instanceof THREE.Mesh)) return;
            const vertices = part.geometry.attributes.position;
            for (let i = 0; i < vertices.count; i++) {
              vertex.fromBufferAttribute(vertices, i).applyMatrix4(part.matrixWorld).project(lens);
              if (Math.abs(vertex.x) < 1 && Math.abs(vertex.y) < 1) nearest = Math.min(nearest, vertex.z);
            }
          });
          expect(nearest).toBeGreaterThan(-1);
        }
      }
    }
    drive.finish();
  });

  it('tracks the scrubbing tyre, frames the turning Kite from above and restores the same shot on seek', () => {
    const { kite, drive } = arrival();
    const lens = new THREE.PerspectiveCamera(56, 1, 0.09, 3200);
    const rear = kite.rearWheel(1);
    const frame = (u: number) => {
      drive.sample('drift', u, 0);
      drive.compose(lens, false);
      lens.updateMatrixWorld();
    };
    for (const aspect of [0.45, 16 / 9]) {
      lens.aspect = aspect;
      frame(0.15);
      const from = rear.getWorldPosition(new THREE.Vector3());
      const spin = rear.rotation.x;
      expect(lens.position.y).toBeLessThan(from.y);
      const hub = from.clone().project(lens);
      expect(Math.max(Math.abs(hub.x), Math.abs(hub.y))).toBeLessThan(0.4);
      frame(0.3);
      const view = lens.matrixWorld.clone();
      const travel = rear.getWorldPosition(new THREE.Vector3()).distanceTo(from);
      expect((rear.rotation.x - spin) * rear.position.y).toBeLessThan(0.25 * travel);
      for (const u of [0.33, 0.43, 0.55]) {
        frame(u);
        expect(lens.getWorldDirection(new THREE.Vector3()).y).toBeLessThan(-0.9);
        for (const x of [-0.95, 0.95]) for (const z of [-1.91, 1.91]) {
          const corner = kite.group.localToWorld(new THREE.Vector3(x, 0.76, z)).project(lens);
          expect(Math.max(Math.abs(corner.x), Math.abs(corner.y))).toBeLessThan(1);
        }
      }
      frame(0.3);
      expect(lens.matrixWorld).toEqual(view);
    }
    drive.finish();
  });

  it('opens a real passage in the driver side during the ghat exit and closes it on skip', () => {
    const { kite, driver, drive } = arrival();
    const blocked = () => {
      kite.group.updateMatrixWorld(true);
      const origin = kite.group.localToWorld(new THREE.Vector3(-1.22, 0.71, -0.14));
      const inward = new THREE.Vector3(1, 0, 0).transformDirection(kite.group.matrixWorld);
      return new THREE.Raycaster(origin, inward, 0, 0.56).intersectObject(kite.group).length > 0;
    };
    drive.sample('depart', 0.6, 0);
    expect(blocked()).toBe(true);
    drive.sample('drift', 0.8, 0);
    expect(blocked()).toBe(false);
    const stop = kite.group.position.clone();
    drive.finish();
    expect(blocked()).toBe(true);
    expect(kite.group.position.distanceTo(stop)).toBeLessThan(0.001);
    expect(driver.seatedAmount).toBe(0);
  });

  it('keeps both of the driver’s hands on the steering rim when the Kite banks, jumps and settles on the train', ({ onTestFinished }) => {
    const context = { fillRect() {}, strokeRect() {}, fillText() {}, measureText: () => ({ width: 100 }) };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const assets = new WorldAssets();
    const car = new StreetCar(assets, BRIDGE.z, 'car', true);
    const driver = new Traveler('traveler');
    onTestFinished(() => {
      vi.unstubAllGlobals();
      driver.dispose();
      car.dispose();
      assets.dispose();
    });
    const wheel = car.steeringWheel!;
    for (const [jump, steer] of [['approach', 1], ['soar', -1], ['aboard', 0]] as const) {
      car.jump = jump;
      car.jumpTime = 0.15;
      car.steer = steer;
      car.pitch = -0.03;
      car.roll = steer * 0.06;
      car.pose(1 / 60);
      car.seatDriver(driver);
      driver.update(1 / 60, 0, false, 2);
      expect(Math.sign(wheel.rotation.z)).toBe(-steer);
      for (const side of [-1, 1]) {
        const joint = driver.group.getObjectByName(side < 0 ? 'ForearmLeft' : 'ForearmRight')!;
        const palm = joint.localToWorld(new THREE.Vector3().copy(RIDER_PALM));
        const grip = wheel.localToWorld(new THREE.Vector3(side * 0.166, 0, 0));
        expect(palm.distanceTo(grip)).toBeLessThan(0.005);
      }
    }
  });

  it('keeps palms on the rotating grips and boots on the floor through suspension travel and a tip', ({ onTestFinished }) => {
    const context = { fillRect() {}, strokeRect() {}, fillText() {}, measureText: () => ({ width: 100 }) };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    onTestFinished(() => { vi.unstubAllGlobals(); });
    const assets = new WorldAssets();
    const auto = new StreetCar(assets, -177, 'rickshaw');
    const driver = new Traveler('racer');
    const bar = auto.handlebar!;
    const cabin = bar.parent!;
    for (const steer of [-1, 0, 1]) {
      auto.steer = steer;
      auto.pitch = 0.053;
      auto.roll = steer ? steer * 0.23 : Math.PI / 2;
      auto.pose(1 / 60);
      auto.seatDriver(driver);
      driver.update(1 / 60, 0, false, 2);
      auto.group.updateMatrixWorld(true);
      const up = new THREE.Vector3(0, 1, 0).transformDirection(cabin.matrixWorld);
      expect(bar.rotation.y).toBeCloseTo(auto.wheelAngle);
      for (const side of [-1, 1]) {
        const name = side < 0 ? 'Left' : 'Right';
        const palm = driver.group.getObjectByName('Forearm' + name)!.localToWorld(new THREE.Vector3().copy(RIDER_PALM));
        const grip = bar.localToWorld(new THREE.Vector3(side * 0.203, 0, 0));
        expect(palm.distanceTo(grip)).toBeLessThan(0.005);
        const sole = driver.group.getObjectByName('Knee' + name)!.localToWorld(new THREE.Vector3(0, -0.4185, 0.043));
        const ray = new THREE.Raycaster(sole.clone().addScaledVector(up, 0.08), up.clone().negate(), 0, 0.1);
        const [floor] = ray.intersectObject(cabin);
        expect(sole.distanceTo(floor.point)).toBeLessThan(0.005);
      }
    }
    driver.dispose();
    auto.dispose();
    assets.dispose();
  });

  it('carries a steering tap into a glide, regains grip and agrees at 20 and 60 fps', () => {
    const drive = (hz: number) => {
      const car = new CarMotion(-60);
      for (let i = 0; i < 9 * hz; i++) car.advance(1 / hz, 1, 0, false);
      expect(car.speed * 3.6).toBeCloseTo(200);
      for (let i = 0; i < hz / 5; i++) car.advance(1 / hz, 1, 1, false);
      const first = car.offset;
      for (let i = 0; i < hz; i++) car.advance(1 / hz, 0, 0, false);
      expect(car.offset).toBeGreaterThan(first);
      expect(Math.abs(car.lateral)).toBeLessThan(0.02);
      return car;
    };
    const slow = drive(20), fast = drive(60);
    expect(slow.z).toBeCloseTo(fast.z, 4);
    expect(slow.offset).toBeCloseTo(fast.offset, 4);
  });

  it('makes a small correction at 200 km/h without saturating the tyres or snapping back on release', () => {
    const car = new CarMotion(-60);
    car.speed = car.spec.top;
    car.advance(0.2, 1, 1, false);
    const turning = car.lateral;
    expect(turning).toBeLessThan(-0.5);
    expect(car.slip).toBeLessThan(0.05);
    car.advance(1 / 60, 1, 0, false);
    expect(Math.abs(car.lateral - turning)).toBeLessThanOrEqual(car.spec.grip / 60);
    car.advance(0.8, 1, 0, false);
    expect(Math.abs(car.lateral)).toBeLessThan(0.02);
    expect(car.offset).toBeGreaterThan(0.15);
    expect(car.offset).toBeLessThan(0.4);
  });

  it('tips on a sustained high-speed turn, not a tap or a braked approach, and recovers in place', () => {
    const turn = (brake: boolean, duration: number) => {
      const auto = new CarMotion(-110, 'rickshaw');
      auto.advance(5, 1, 0, false);
      expect(auto.speed * 3.6).toBeCloseTo(65);
      if (brake) auto.advance(1.2, 0, 0, true);
      auto.advance(duration, 0, 1, false);
      auto.advance(2.5, 0, 0, false);
      return auto;
    };
    expect(turn(false, 0.13).tipped).toBe(false);
    expect(turn(true, 0.85).tipped).toBe(false);
    const auto = turn(false, 0.85);
    expect(auto.tipped).toBe(true);
    expect(Math.abs(auto.roll)).toBeCloseTo(Math.PI / 2);
    const z = auto.z;
    auto.advance(1, 1, 1, false);
    expect(auto.z).toBe(z);
    auto.recover();
    auto.advance(0.5, 1, 0, false);
    expect(auto.z).toBeLessThan(z);
    expect(auto.roll).toBeCloseTo(0);
  });

  it('cannot tunnel through traffic and transfers momentum to the lighter vehicle', () => {
    const car = new CarMotion(-90);
    car.offset = 1.75;
    car.speed = 52;
    const other = { lane: TRAFFIC_LANES[2], z: -96, speed: 10, mass: 430, width: 1.3, length: 2.7 };
    car.advance(0.25, 1, 0, false, { step(body, dt) {
      other.z -= other.speed * dt;
      contactTraffic(body, other);
    } });
    expect(other.speed).toBeGreaterThan(25);
    expect(car.speed).toBeLessThan(45);
    expect(car.z - other.z).toBeGreaterThan(3.25);
  });

  it('stops at a board at low speed, scatters it at high speed and leaves a clear gap', () => {
    const car = new CarMotion(-90);
    const block = { z: -94, offset: 0.5, width: 2, broken: false };
    const contacts = { step(body: CarMotion) { hitBlock(body, block); } };
    car.advance(1, 0.05, 0, false, contacts);
    expect(block.broken).toBe(false);
    expect(car.speed).toBe(0);
    car.speed = 50;
    car.advance(0.1, 1, 0, false, contacts);
    expect(block.broken).toBe(true);
    expect(car.z).toBeLessThan(block.z);
    expect(car.speed).toBeGreaterThan(39);
    expect(car.speed).toBeLessThan(42);
  });
});
