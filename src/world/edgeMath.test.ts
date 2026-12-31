import { describe, expect, it } from 'vitest';
import {
  ASSI_STREAM, CANOPY, FOOTPATH_CENTER, FOREST_CELL, RAJ_TRACK_Z, RING_ROAD, SHRUB, STREAM_LEVEL, TRAFFIC_LANES, VARUNA_STREAM,
  bankHeight, edgeFloor, edgeGround, forestAt, inEdgeLands, inStream, roadYaw, treeInCell, undergrowthInCell, wrapAlong,
} from './edgeMath';
import type { ForestTree } from './edgeMath';
import { CITY_LEVEL, GALI_EDGE, ROUTE_LENGTH, WALK_EDGE, ghatCenter, groundAt, shoreX } from './ghatMath';
import { RAJ_BRIDGE } from './Landmarks';
import { getGhat } from '../data/ghats';

describe('the edges of the world', () => {
  it('lays the Ring Road out from the last lanes inland, kerb by kerb', () => {
    const order = [RING_ROAD.footpath, RING_ROAD.kerb, RING_ROAD.railing, RING_ROAD.carriageFrom, RING_ROAD.medianFrom,
      RING_ROAD.medianTo, RING_ROAD.carriageTo, RING_ROAD.kerbTo, RING_ROAD.verge];
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeLessThan(order[i - 1]);
    expect(RING_ROAD.footpath).toBe(GALI_EDGE);
    expect(RING_ROAD.kerb).toBe(WALK_EDGE);
    expect(FOOTPATH_CENTER).toBeLessThan(GALI_EDGE);
    expect(FOOTPATH_CENTER).toBeGreaterThan(WALK_EDGE);
    // The footpath is level with the lanes, so the back galis run out onto it without a step.
    for (const z of [-5, -700, -1500, -2340]) expect(groundAt(shoreX(z) + FOOTPATH_CENTER, z)).toBe(CITY_LEVEL);
  });

  it('keeps to the left: each carriageway carries one direction, slow lanes by the kerb', () => {
    for (const lane of TRAFFIC_LANES) {
      const east = lane.offset < RING_ROAD.carriageFrom - 1 && lane.offset > RING_ROAD.medianFrom + 1;
      const west = lane.offset < RING_ROAD.medianTo - 1 && lane.offset > RING_ROAD.carriageTo + 1;
      expect(east || west).toBe(true);
      // Heading south (+z) a driver's left is the east, the side of the lanes.
      expect(lane.heading).toBe(east ? 1 : -1);
      const kerb = east ? RING_ROAD.carriageFrom : RING_ROAD.carriageTo;
      const others = TRAFFIC_LANES.filter(other => other.heading === lane.heading && other !== lane);
      for (const other of others) {
        const nearer = Math.abs(lane.offset - kerb) < Math.abs(other.offset - kerb);
        expect(lane.slow).toBe(nearer);
        if (lane.slow) expect(lane.speed).toBeLessThan(other.speed);
      }
    }
    expect(roadYaw(-500, 1)).toBeCloseTo(0, 0);
    expect(Math.abs(roadYaw(-500, -1))).toBeCloseTo(Math.PI, 0);
  });

  it('gives the road, the streams and the banks beyond their own ground', () => {
    const z = -1200;
    expect(edgeGround(shoreX(z) - 97, z)).toBe(CITY_LEVEL);
    expect(edgeGround(shoreX(z) - 103, z)).toBeCloseTo(CITY_LEVEL - 0.15);
    expect(edgeGround(shoreX(z) - 107, z)).toBe(CITY_LEVEL);
    expect(edgeGround(shoreX(z) - 200, z)).toBe(CITY_LEVEL);
    for (const stream of [ASSI_STREAM, VARUNA_STREAM]) {
      const mid = (stream.from + stream.to) / 2;
      expect(inStream(shoreX(mid) - 40, mid)).toBe(true);
      expect(edgeGround(shoreX(mid) - 40, mid)).toBe(STREAM_LEVEL);
      // The road bridges it.
      expect(edgeGround(shoreX(mid) - 103, mid)).toBeCloseTo(CITY_LEVEL - 0.15);
    }
    expect(inStream(shoreX(4) - 40, -4)).toBe(false);
    let previous = bankHeight(-90.5);
    for (let local = -90; local <= 30; local += 0.5) {
      const height = bankHeight(local);
      expect(height).toBeLessThanOrEqual(previous + 1e-9);
      expect(previous - height).toBeLessThan(0.5);
      previous = height;
    }
    expect(bankHeight(-60)).toBe(CITY_LEVEL);
    expect(bankHeight(40)).toBeLessThan(0);
    expect(edgeGround(shoreX(60) + 2, 60)).toBeCloseTo(bankHeight(2));
  });

  it('marks out the edge lands without taking any of the riverfront or the lanes', () => {
    expect(inEdgeLands(shoreX(-600) - 97, -600)).toBe(true);
    expect(inEdgeLands(shoreX(-600) - 300, -600)).toBe(true);
    expect(inEdgeLands(shoreX(-600) - 60, -600)).toBe(false);
    expect(inEdgeLands(shoreX(-600) + 2, -600)).toBe(false);
    expect(inEdgeLands(-20, 40)).toBe(true);
    expect(inEdgeLands(-20, -ROUTE_LENGTH - 40)).toBe(true);
    expect(inEdgeLands(60, 40)).toBe(false);
  });

  it('grows the forest beyond the road and the streams, never on them or in the railway clearing', () => {
    const z = -900;
    expect(forestAt(shoreX(z) - 150, z)).toBe(true);
    expect(forestAt(shoreX(z) - 105, z)).toBe(false);
    expect(forestAt(shoreX(z) - 97, z)).toBe(false);
    expect(forestAt(shoreX(z) - 60, z)).toBe(false);
    expect(forestAt(shoreX(RAJ_TRACK_Z) - 160, RAJ_TRACK_Z)).toBe(false);
    expect(forestAt(shoreX(4) - 160, 4)).toBe(false);
    expect(forestAt(shoreX(-ROUTE_LENGTH - 8) - 160, -ROUTE_LENGTH - 8)).toBe(false);
    expect(forestAt(-40, 60)).toBe(true);
    expect(forestAt(30, 60)).toBe(false);
    expect(edgeFloor(shoreX(z) - 150, z)).toBe(CITY_LEVEL + CANOPY);
    expect(edgeFloor(shoreX(z) - 103, z)).toBeCloseTo(CITY_LEVEL - 0.15);
    expect(RAJ_TRACK_Z).toBeCloseTo(ghatCenter(getGhat(RAJ_BRIDGE.ghat)) + RAJ_BRIDGE.track);
  });

  it('plants the same tree in the same cell on every visit, and keeps it in its cell', () => {
    const a: ForestTree = { x: 0, y: 0, z: 0, kind: 0, scale: 1, yaw: 0, tint: 0 };
    const b: ForestTree = { ...a };
    let trees = 0;
    let cells = 0;
    for (let i = -40; i < -16; i++) {
      for (let j = -130; j < -100; j++) {
        cells++;
        const grown = treeInCell(i, j, a);
        expect(treeInCell(i, j, b)).toBe(grown);
        if (!grown) continue;
        trees++;
        expect(b).toEqual(a);
        expect(a.x).toBeGreaterThanOrEqual(i * FOREST_CELL);
        expect(a.x).toBeLessThan((i + 1) * FOREST_CELL);
        expect(a.z).toBeGreaterThanOrEqual(j * FOREST_CELL);
        expect(a.z).toBeLessThan((j + 1) * FOREST_CELL);
        expect(forestAt(a.x, a.z)).toBe(true);
        expect(a.scale).toBeGreaterThan(0.7);
      }
    }
    expect(trees / cells).toBeGreaterThan(0.6);
  });

  it('fills the forest floor with undergrowth that stays put in its cell', () => {
    const a: ForestTree = { x: 0, y: 0, z: 0, kind: 0, scale: 1, yaw: 0, tint: 0 };
    const b: ForestTree = { ...a };
    let shrubs = 0;
    let cells = 0;
    for (let i = -40; i < -16; i++) {
      for (let j = -130; j < -100; j++) {
        cells++;
        const grown = undergrowthInCell(i, j, a);
        expect(undergrowthInCell(i, j, b)).toBe(grown);
        if (!grown) continue;
        shrubs++;
        expect(b).toEqual(a);
        expect(a.kind).toBe(SHRUB);
        expect(a.x).toBeGreaterThanOrEqual(i * FOREST_CELL);
        expect(a.x).toBeLessThan((i + 1) * FOREST_CELL);
        expect(a.z).toBeGreaterThanOrEqual(j * FOREST_CELL);
        expect(a.z).toBeLessThan((j + 1) * FOREST_CELL);
        expect(forestAt(a.x, a.z)).toBe(true);
        expect(a.y).toBe(edgeGround(a.x, a.z));
      }
    }
    expect(shrubs / cells).toBeGreaterThan(0.6);
  });

  it('wraps traffic into a window around the watcher', () => {
    for (const distance of [-1000, -301, -150, 0, 149.9, 150, 777]) {
      const wrapped = wrapAlong(distance, 150);
      expect(wrapped).toBeGreaterThanOrEqual(-150);
      expect(wrapped).toBeLessThan(150);
      expect(Math.abs(((wrapped - distance) / 300) - Math.round((wrapped - distance) / 300))).toBeLessThan(1e-9);
    }
  });
});
