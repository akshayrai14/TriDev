import type { Ghat } from '../data/ghats';
import { ghatCenter, groundAt, shoreX, upperTerraceEdge, upperTerraceHeight } from './ghatMath';
import { seededRandom } from './math';

export interface HouseSite {
  front: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  base: number;
  palace: boolean;
  color: string;
}

export function ghatLayout(ghat: Ghat) {
  const profile = ghat.appearance;
  const center = ghatCenter(ghat);
  const edge = shoreX(center) + upperTerraceEdge(ghat.index);
  const front = edge - profile.setback;
  const y = upperTerraceHeight(center);
  const random = seededRandom(ghat.index * 721 + 331);
  const houses: HouseSite[] = [];
  const house = (offset: number, z: number, width: number, height: number, depth: number, palace = false) => {
    const color = ghat.id === 'assi' ? houses.length ? '#d6cbb6' : '#c9b38e' : profile.color;
    // A back house may stand over the steps down to the lanes; its plinth reaches the lowest ground beneath it.
    let base = y;
    for (const along of [0.01, depth / 2, depth - 0.01]) {
      for (const side of [-1, 1]) base = Math.min(base, groundAt(front + offset - along, center + z + side * (width / 2 - 0.01)));
    }
    houses.push({ front: front + offset, z, width, height, depth, base, palace, color });
  };
  if (profile.plan === 'palace' || profile.plan === 'arcade') {
    house(0, 0, 23.5, profile.height, 9, true);
  } else if (profile.plan !== 'fort') {
    for (const side of [-1, 1]) {
      house(-random() * 1.8, side * 9, 6.3 + random() * 1.2,
        profile.height * (0.64 + random() * 0.24), 6.5);
    }
    if (profile.deity === 'none' && profile.plan === 'workyard') house(-2.4, -0.8, 7, profile.height * 0.68, 5);
  }
  if (profile.plan !== 'plaza' && profile.plan !== 'fort' && profile.plan !== 'waterworks') {
    house(-10.3, random() * 3 - 1.5, 14 + random() * 6, profile.height * (0.73 + random() * 0.32), 6);
  }
  return { center, edge, front, y, houses };
}
