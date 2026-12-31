import { describe, expect, it } from 'vitest';
import { azimuthOf, rollColumnsFor, rollEquirect, sampleSky } from './skyMath';
import type { SkyImage } from './skyMath';

function blankSky(width: number, height: number): SkyImage {
  return { data: new Float32Array(width * height * 4).fill(0.05), width, height, stride: 4 };
}

function setSun(image: SkyImage, x: number, y: number): void {
  const index = (y * image.width + x) * 4;
  (image.data as Float32Array).set([9, 7.2, 5.4, 1], index);
}

describe('sampleSky', () => {
  it('finds the brightest texel and reports it above the horizon', () => {
    const sky = blankSky(64, 32);
    setSun(sky, 48, 10);
    const sample = sampleSky(sky);
    expect(sample.luminance).toBeGreaterThan(5);
    expect(sample.direction.y).toBeGreaterThan(0);
    const length = Math.hypot(sample.direction.x, sample.direction.y, sample.direction.z);
    expect(length).toBeCloseTo(1, 5);
  });

  it('normalises the sun colour so the strongest channel is one', () => {
    const sky = blankSky(32, 16);
    setSun(sky, 4, 4);
    const { color } = sampleSky(sky);
    expect(Math.max(color.r, color.g, color.b)).toBeCloseTo(1, 5);
    expect(color.r).toBeGreaterThan(color.b);
  });

  it('reads a sun near the top of the image as high in the sky', () => {
    const high = blankSky(64, 32);
    setSun(high, 20, 1);
    const low = blankSky(64, 32);
    setSun(low, 20, 15);
    expect(sampleSky(high).elevation).toBeGreaterThan(sampleSky(low).elevation);
  });
});

describe('rollEquirect', () => {
  it('moves the sun onto the requested bearing', () => {
    const sky = blankSky(128, 64);
    setSun(sky, 96, 20);
    const target = azimuthOf({ x: 0.52, z: -0.84 });
    rollEquirect(sky, rollColumnsFor(sampleSky(sky).azimuth, target, sky.width));
    expect(sampleSky(sky).azimuth).toBeCloseTo(target, 1);
  });

  it('keeps every texel, only reordering columns', () => {
    const sky = blankSky(16, 8);
    setSun(sky, 3, 2);
    const before = Array.from(sky.data as Float32Array).reduce((sum, value) => sum + value, 0);
    rollEquirect(sky, 5);
    const after = Array.from(sky.data as Float32Array).reduce((sum, value) => sum + value, 0);
    expect(after).toBeCloseTo(before, 4);
    expect(sampleSky(sky).direction.y).toBeGreaterThan(0);
  });

  it('is a no-op for a whole turn and for no shift', () => {
    const sky = blankSky(24, 12);
    setSun(sky, 7, 3);
    const original = Array.from(sky.data as Float32Array);
    rollEquirect(sky, 0);
    rollEquirect(sky, 24);
    expect(Array.from(sky.data as Float32Array)).toEqual(original);
  });
});

describe('rollColumnsFor', () => {
  it('stays inside the image width', () => {
    for (const from of [0, 1, 3, 6]) {
      for (const to of [0, 2, 4, 6]) {
        const columns = rollColumnsFor(from, to, 100);
        expect(columns).toBeGreaterThanOrEqual(0);
        expect(columns).toBeLessThan(100);
      }
    }
  });
});
