import { describe, expect, it } from 'vitest';
import { catalog } from '../data/catalog';
import {
  groundHeight, isInPond, nearestStation, normaliseMovement, pathCenter,
  plantingError, PLAYER_START_Z, resolveMovement, seededRandom, stations,
} from './math';

describe('a navigable garden', () => {
  it('has an accessible station for every species', () => {
    expect(new Set(stations.map(station => station.species)).size).toBe(catalog.length);
    for (const station of stations) {
      expect(catalog.some(species => species.id === station.species)).toBe(true);
      expect(groundHeight(station.x, station.z)).toBeLessThan(2);
      expect(isInPond(station.x, station.z)).toBe(false);
      expect(nearestStation(station.x, station.z)?.station.id).toBe(station.id);
    }
  });

  it('starts on the path, within a short walk of the first flowers', () => {
    const nearest = nearestStation(pathCenter(PLAYER_START_Z), PLAYER_START_Z);
    expect(nearest).not.toBeNull();
    expect(nearest?.distance).toBeGreaterThan(3.6);
    expect(nearest?.distance).toBeLessThan(14);
  });

  it('keeps diagonal movement at the same speed as forward movement', () => {
    const forward = normaliseMovement(0, 1);
    const diagonal = normaliseMovement(1, 1);
    expect(Math.hypot(diagonal.x, diagonal.z)).toBeCloseTo(Math.hypot(forward.x, forward.z));
    expect(normaliseMovement(0, 0)).toEqual({ x: 0, z: 0 });
  });

  it('allows a player to slide along trees instead of walking through them', () => {
    const result = resolveMovement(1, 0, -0.7, 0.18, [{ x: 0, z: 0, radius: 0.5 }]);
    expect(Math.hypot(result.x, result.z)).toBeCloseTo(0.8);
    expect(result.z).toBeGreaterThan(0);
  });

  it('handles exact collider centres without NaN coordinates', () => {
    const result = resolveMovement(0, 0, 0, 0, [{ x: 0, z: 0, radius: 0.5 }]);
    expect(Number.isFinite(result.x)).toBe(true);
    expect(Math.hypot(result.x, result.z)).toBeCloseTo(0.8);
  });

  it('keeps players within the world', () => {
    expect(resolveMovement(99, -99, 4, -4, [])).toEqual({ x: 100, z: -100 });
  });

  it('prevents flowers from being planted on paths, water, or objects', () => {
    expect(plantingError(pathCenter(12), 12, [])).toMatch(/trail/);
    expect(plantingError(-33, -44, [])).toMatch(/water/);
    expect(plantingError(30, 20, [{ x: 30, z: 20, radius: 1 }])).toMatch(/room/);
    expect(plantingError(98, 50, [])).toMatch(/closer/);
    expect(plantingError(NaN, 5, [])).toMatch(/inside/);
    expect(plantingError(22, 30, [])).toBeNull();
  });

  it('recreates the same landscape deterministically', () => {
    const one = seededRandom(34);
    const two = seededRandom(34);
    const other = seededRandom(35);
    const a = Array.from({ length: 20 }, one);
    expect(a).toEqual(Array.from({ length: 20 }, two));
    expect(a).not.toEqual(Array.from({ length: 20 }, other));
    expect(a.every(n => n >= 0 && n < 1)).toBe(true);
  });
});
