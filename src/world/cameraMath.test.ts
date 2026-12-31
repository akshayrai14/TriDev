import { describe, expect, it } from 'vitest';
import { SteadyCameraHeight } from './cameraMath';

describe('a steady view over real stairs', () => {
  it('keeps the view target fixed as the person crosses individual risers', () => {
    const camera = new SteadyCameraHeight();
    camera.update(3.14, 0, true);
    for (const target of [3.34, 3.54, 3.74]) {
      for (let frame = 0; frame < 30; frame++) expect(camera.update(target, 1 / 60)).toBe(3.14);
    }
  });

  it('only reframes a long flight gradually and never jumps by a stair height', () => {
    const camera = new SteadyCameraHeight();
    camera.update(3.14, 0, true);
    let previous = camera.height;
    for (let frame = 0; frame < 720; frame++) {
      const target = 3.14 + Math.min(24, Math.floor(frame / 16)) * 0.2;
      const height = camera.update(target, 1 / 60);
      expect(Math.abs(height - previous)).toBeLessThanOrEqual(1.15 / 60 + 1e-8);
      expect(height).toBeLessThanOrEqual(target);
      previous = height;
    }
    expect(camera.height).toBeGreaterThan(6.9);
  });

  it('snaps only for an explicit arrival and freezes with no elapsed time', () => {
    const camera = new SteadyCameraHeight();
    camera.update(3, 0, true);
    expect(camera.update(8, 0)).toBe(3);
    expect(camera.update(8, 0, true)).toBe(8);
    for (let i = 0; i < 20; i++) expect(camera.update(7.8, 1 / 60)).toBe(8);
  });
});
