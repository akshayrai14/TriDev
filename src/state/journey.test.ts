import { describe, expect, it } from 'vitest';
import { parseJourney } from './journey';

describe('the private ghat journal', () => {
  it('starts at Assi without altering the old garden save', () => {
    expect(parseJourney(null)).toEqual({ visited: [], lastGhat: 'assi' });
  });
  it('restores stops and the last arrival, without duplicate visits', () => {
    expect(parseJourney(JSON.stringify({ version: 1, visited: ['assi', 'kedar', 'assi'], lastGhat: 'kedar' })))
      .toEqual({ visited: ['assi', 'kedar'], lastGhat: 'kedar' });
  });
  it.each([
    'null', '{broken', '{}',
    JSON.stringify({ version: 2, visited: [], lastGhat: 'assi' }),
    JSON.stringify({ version: 1, visited: ['unknown'], lastGhat: 'assi' }),
    JSON.stringify({ version: 1, visited: [], lastGhat: 'unknown' }),
    JSON.stringify({ version: 1, visited: 'assi', lastGhat: 'assi' }),
  ])('reports an invalid save rather than replacing it: %s', raw => {
    expect(() => parseJourney(raw)).toThrow();
  });
});
