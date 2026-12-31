import { describe, expect, it } from 'vitest';
import { parseGarden } from './storage';

describe('persistent personal gardens', () => {
  it('starts a fresh collection only when no save exists', () => {
    expect(parseGarden(null)).toEqual({ discovered: [], planted: [] });
  });
  it('restores species and exact planting coordinates', () => {
    const planted = [{ id: 'one', species: 'orchid', x: 12.5, z: 51.2 }];
    expect(parseGarden(JSON.stringify({ version: 1, discovered: ['orchid', 'rose'], planted })))
      .toEqual({ discovered: ['orchid', 'rose'], planted });
  });
  it('does not count duplicate discoveries', () => {
    expect(parseGarden(JSON.stringify({ version: 1, discovered: ['rose', 'rose'], planted: [] })).discovered)
      .toEqual(['rose']);
  });
  it.each([
    '{broken', 'null', '{}',
    JSON.stringify({ version: 2, discovered: [], planted: [] }),
    JSON.stringify({ version: 1, discovered: ['unknown'], planted: [] }),
    JSON.stringify({ version: 1, discovered: [], planted: [{ id: 'x', species: 'rose', x: 999, z: 1 }] }),
    JSON.stringify({ version: 1, discovered: [], planted: [{ id: 'x', species: 'rose', x: '1', z: 1 }] }),
    JSON.stringify({ version: 1, discovered: [], planted: [{ id: 'x', species: 'willow', x: 12, z: 1 }] }),
    JSON.stringify({ version: 1, discovered: [], planted: [
      { id: 'x', species: 'rose', x: 12, z: 1 }, { id: 'x', species: 'rose', x: 14, z: 1 },
    ] }),
  ])('reports corrupt or unsupported saves instead of silently discarding them: %s', input => {
    expect(() => parseGarden(input)).toThrow();
  });
});
