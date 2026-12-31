import { describe, expect, it } from 'vitest';
import { getGhat } from '../data/ghats';
import { ghatAt, RIVER_EDGE, shoreX } from './ghatMath';
import {
  boatContact, boatDocks, boatLanding, boatSpeed, createBoatBody,
  nearestBoat, resolveBoatContact, RiverPhysics,
} from './boatMath';
import { createSandGeometry, sandEdge, sandHeight, WaveField, WAVE_TERMS, waveShader } from './waterMath';

function drive(kind: 'motor' | 'rowing' = 'motor') {
  const physics = new RiverPhysics();
  const body = createBoatBody('test', kind, 55, -70);
  body.anchored = false;
  physics.boats.push(body);
  return { physics, body };
}

describe('boats with momentum, buoyancy and contacts', () => {
  it('offers both kinds at Assi and no boat hire at quiet ghats', () => {
    expect(boatDocks.filter(dock => dock.ghat === 'assi').map(dock => dock.kind)).toEqual(['motor', 'rowing']);
    expect(new Set(boatDocks.map(dock => dock.id)).size).toBe(boatDocks.length);
    for (const dock of boatDocks) {
      expect(getGhat(dock.ghat).quiet).toBe(false);
      expect(dock.landing.y).toBeGreaterThan(0);
      expect(dock.x - shoreX(dock.z)).toBeGreaterThan(RIVER_EDGE + 3);
    }
  });

  it('requires a nearby waiting boat, not an inland or moving boat', () => {
    const dock = boatDocks[0];
    const body = createBoatBody(dock.id, dock.kind, dock.x, dock.z, Math.PI / 2, dock);
    expect(nearestBoat(dock.landing, [body])?.id).toBe(dock.id);
    expect(nearestBoat({ x: 0, y: 1.8, z: dock.z }, [body])).toBeNull();
    body.anchored = false;
    expect(nearestBoat(dock.landing, [body])).toBeNull();
  });

  it('accelerates progressively, then keeps gliding when the throttle is released', () => {
    const { physics, body } = drive();
    physics.advance(1, body, body.id, { throttle: 1, steer: 0 });
    const firstSpeed = boatSpeed(body);
    expect(firstSpeed).toBeGreaterThan(1);
    expect(firstSpeed).toBeLessThan(body.specs.thrust / body.specs.mass);
    physics.advance(5, body, body.id, { throttle: 1, steer: 0 });
    const moving = boatSpeed(body);
    const before = body.x;
    physics.advance(3, body, body.id, { throttle: 0, steer: 0 });
    expect(body.x - before).toBeGreaterThan(6);
    expect(boatSpeed(body)).toBeGreaterThan(0.8);
    expect(boatSpeed(body)).toBeLessThan(moving);
    expect(body.throttle).toBe(0);
  });

  it('makes motor boats appreciably faster than rowing boats', () => {
    const motor = drive('motor');
    const rowing = drive('rowing');
    for (const { physics, body } of [motor, rowing]) physics.advance(8, body, body.id, { throttle: 1, steer: 0 });
    expect(boatSpeed(motor.body)).toBeGreaterThan(8);
    expect(boatSpeed(rowing.body)).toBeLessThan(3.2);
    expect(boatSpeed(motor.body)).toBeGreaterThan(boatSpeed(rowing.body) * 2.7);
  });

  it('steers the hull independently of camera direction and retains angular inertia', () => {
    const { physics, body } = drive();
    physics.advance(3, body, body.id, { throttle: 1, steer: 0 });
    const heading = body.yaw;
    physics.advance(1, body, body.id, { throttle: 1, steer: 1 });
    expect(body.yaw).toBeLessThan(heading - 0.1);
    const turning = body.yaw;
    physics.advance(0.15, body, body.id, { throttle: 0, steer: 0 });
    expect(body.yaw).toBeLessThan(turning);
  });

  it('uses a fixed physics step across rendering frame rates', () => {
    const a = drive();
    const b = drive();
    for (let i = 0; i < 240; i++) a.physics.advance(1 / 60, a.body, a.body.id, { throttle: 1, steer: 0.4 });
    for (let i = 0; i < 120; i++) b.physics.advance(1 / 30, b.body, b.body.id, { throttle: 1, steer: 0.4 });
    expect(a.body.x).toBeCloseTo(b.body.x, 6);
    expect(a.body.z).toBeCloseTo(b.body.z, 6);
    expect(a.body.yaw).toBeCloseTo(b.body.yaw, 6);
  });

  it('rebounds from a moored boat without tunnelling through its hull', () => {
    const a = createBoatBody('a', 'motor', 55, -40, 0);
    const b = createBoatBody('b', 'rowing', 55, -33.8, 0);
    a.anchored = false;
    a.vz = 4;
    const contact = boatContact(a, b);
    expect(contact).not.toBeNull();
    resolveBoatContact(a, b, contact!);
    expect(a.vz).toBeLessThan(-1);
    expect(b.z).toBe(-33.8);
    expect(a.collisions).toBe(1);
    expect(boatContact(a, b)?.depth ?? 0).toBeLessThan(0.05);
  });

  it('transfers momentum between floating boats and adds spin to an off-centre impact', () => {
    const a = createBoatBody('a', 'rowing', 54, -40, 0);
    const b = createBoatBody('b', 'rowing', 55.7, -38.5, 0);
    a.anchored = b.anchored = false;
    a.vx = 3;
    const before = a.specs.mass * a.vx + b.specs.mass * b.vx;
    const contact = boatContact(a, b);
    expect(contact).not.toBeNull();
    resolveBoatContact(a, b, contact!);
    expect(a.specs.mass * a.vx + b.specs.mass * b.vx).toBeCloseTo(before);
    expect(b.vx).toBeGreaterThan(0);
    expect(Math.abs(a.omega) + Math.abs(b.omega)).toBeGreaterThan(0.01);
  });

  it('keeps moving hulls outside marked bathing coves', () => {
    const { physics, body } = drive();
    physics.setBathingAreas([{ id: 'test-cove', x: 51, z: -70, length: 7, beam: 2 }]);
    body.yaw = -Math.PI / 2;
    body.vx = -3;
    physics.advance(0.7, body, body.id, { throttle: 0, steer: 0 });
    expect(body.x).toBeGreaterThan(54);
    expect(body.vx).toBeGreaterThan(0);
    expect(body.collisions).toBeGreaterThan(0);
    physics.setBathingAreas([]);
    expect(() => physics.setBathingAreas([{ id: 'invalid', x: NaN, z: 0, length: 7, beam: 2 }])).toThrow(/finite/);
  });
  it('lets a swimmer under the rope but stops the middle of a prone body against a bather', () => {
    const physics = new RiverPhysics();
    physics.setBathingAreas([{ id: 'cove', x: 32, z: -70, length: 8, beam: 3, bathers: [{ x: 32, z: -70 }] }]);
    const swimmer = createBoatBody('swimmer', 'rowing', 32.4, -68, 0);
    swimmer.specs = { ...swimmer.specs, length: 1.9, beam: 0.62, mass: 55 };
    swimmer.anchored = false;
    expect(physics.collideSwimmer(swimmer)).toBe(false);
    swimmer.z = -70;
    swimmer.vx = -2;
    expect(physics.collideSwimmer(swimmer)).toBe(true);
    expect(swimmer.x).toBeGreaterThan(32.55);
    expect(swimmer.vx).toBeGreaterThanOrEqual(0);
    physics.setBathingAreas([]);
    swimmer.x = 32;
    expect(physics.collideSwimmer(swimmer)).toBe(false);
  });

  it('clears a seated boatman as well as the hull when framing a swimmer', () => {
    const { physics, body } = drive('rowing');
    body.yaw = 0;
    const sight = (height: number) => physics.sightBlocked(52, 0.1, -68.58, 58, height, -68.58, 0);
    expect(sight(3.4)).toBeLessThan(0.5);
    expect(sight(5.5)).toBe(1);
  });

  it('crosses the sandy waterline, slows from friction and finally beaches instead of hitting a wall', () => {
    const { physics, body } = drive();
    body.x = sandEdge(body.z) - 15;
    body.vx = 7.5;
    let maximum = body.x;
    for (let i = 0; i < 50; i++) {
      physics.advance(0.5, body, body.id, { throttle: 1, steer: 0 });
      maximum = Math.max(maximum, body.x);
    }
    expect(maximum + body.specs.length / 2).toBeGreaterThan(sandEdge(body.z) + 0.4);
    expect(body.grounding).toBeGreaterThan(0.65);
    expect(boatSpeed(body)).toBeLessThan(0.2);
    expect(body.collisions).toBe(0);
    body.pushOff = 4.0;
    physics.advance(4, body, body.id, { throttle: 0, steer: 0 });
    expect(body.vx).toBeLessThan(-0.3);
    expect(body.x).toBeLessThan(maximum - 2);
  });

  it('only permits disembarking at slow speed beside a dry, non-quiet landing', () => {
    for (const dock of boatDocks) {
      const body = createBoatBody(dock.id, dock.kind, dock.x, dock.z, Math.PI / 2, dock);
      const landing = boatLanding(body);
      expect(landing).not.toBeNull();
      expect(landing!.y).toBeGreaterThan(0.1);
      expect(ghatAt(landing!.z).quiet).toBe(false);
      body.vx = 2;
      expect(boatLanding(body)).toBeNull();
      body.vx = 0;
      body.x += 20;
      expect(boatLanding(body)).toBeNull();
    }
  });

  it('pauses translation, waves and strokes when no simulation time advances', () => {
    const { physics, body } = drive();
    physics.advance(1, body, body.id, { throttle: 1, steer: 0 });
    const before = { ...body };
    const time = physics.waves.time;
    physics.advance(0, body, body.id, { throttle: 1, steer: 1 });
    expect(body).toEqual(before);
    expect(physics.waves.time).toBe(time);
    expect(() => physics.advance(NaN, body, body.id, { throttle: 1, steer: 0 })).toThrow(/finite/);
  });
});

describe('a shared, non-repeating water field', () => {
  it('carries foam into the deep eye and fades the crests in place as the ship resurfaces', () => {
    const waves = new WaveField();
    const height = (distance: number) => waves.height(80 + distance, -120);
    const still = [height(0), height(16), height(40)];
    waves.vortex.set(80, -120, 14.5, 0);
    waves.vortexLook.set(14.5, 1);
    expect(height(0)).toBeLessThan(still[0] - 20);
    expect(height(40)).toBe(still[2]);
    const lip = height(16) - still[1];
    expect(lip).toBeGreaterThan(0);
    waves.vortex.z *= 0.5;
    waves.vortexLook.y = 0.5;
    expect(height(16) - still[1]).toBeCloseTo(lip / 2);
    waves.vortex.z = 0;
    expect(height(0)).toBe(still[0]);
  });

  it('draws surface hulls into the rotating current without dragging submerged hulls', () => {
    const drift = (submerged: boolean, radius: number) => {
      const { physics, body } = drive();
      body.yaw = 0;
      body.submerged = submerged;
      physics.waves.vortex.set(body.x, body.z + 33, radius, 0);
      physics.advance(1, body, body.id, { throttle: 0, steer: 0 });
      return body;
    };
    const pulled = drift(false, 14.5);
    const deep = drift(true, 14.5);
    const free = drift(false, 0);
    expect(pulled.vx).toBeLessThan(-0.5);
    expect(pulled.vz).toBeGreaterThan(0);
    expect(deep.vx).toBeCloseTo(free.vx);
    expect(deep.vz).toBeCloseTo(free.vz);
  });

  it('renders the same sandy bed used for friction, with upward-facing triangles', () => {
    const geometry = createSandGeometry(2352);
    const vertices = geometry.attributes.position;
    const normals = geometry.attributes.normal;
    for (let i = 0; i < vertices.count; i += 11) {
      expect(normals.getY(i)).toBeGreaterThan(0.85);
      expect(vertices.getY(i)).toBeCloseTo(sandHeight(vertices.getX(i), vertices.getZ(i)), 4);
    }
    geometry.dispose();
  });
  it('derives shader waves and boat buoyancy from the same dispersive wave terms', () => {
    const waves = new WaveField();
    waves.update(4.25);
    let expected = -0.035;
    for (const term of WAVE_TERMS) {
      expected += term.amplitude * Math.sin(61 * term.x - 115 * term.z - 4.25 * term.frequency + term.phase);
      expect(waveShader).toContain(term.frequency.toFixed(9));
    }
    expect(waves.height(61, -115)).toBeCloseTo(expected, 9);
    expect(waves.floatPose(61, -115, 0, 6.5, 2.1).pitch).not.toBe(0);
  });

  it('propagates and damps bounded wakes and creates a gradual sandy bed', () => {
    const waves = new WaveField();
    waves.update(2);
    const before = waves.height(60.4, -70);
    waves.addWake(60, -70, 0.08);
    expect(Math.abs(waves.height(60.4, -70) - before)).toBeGreaterThan(0.01);
    waves.update(10);
    expect(waves.wakes).toHaveLength(0);
    const edge = sandEdge(-70);
    expect(sandHeight(edge - 3, -70)).toBeLessThan(0);
    expect(sandHeight(edge + 3, -70)).toBeGreaterThan(0);
    expect(Math.abs(sandHeight(edge + 0.1, -70) - sandHeight(edge, -70))).toBeLessThan(0.01);
  });
});
