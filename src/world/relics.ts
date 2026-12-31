import { getGhat } from '../data/ghats';
import { FOOTPATH_CENTER, RING_ROAD } from './edgeMath';
import { ghatCenter, shoreX } from './ghatMath';

export const TUNNEL_EXIT = getGhat('sakka');
export const LANE_Z = ghatCenter(TUNNEL_EXIT) + 3.5;
const street = getGhat('hanuman-garhi');
const shopZ = ghatCenter(street) - 0.72;
const riverZ = ghatCenter(getGhat('naya'));
export const BLADE = { x: shoreX(LANE_Z) - 66.5, z: LANE_Z + 1.13 };
export const SHOP = { ghat: street.index, x: shoreX(shopZ) - 95.72, z: shopZ };
export const COUNTER = { x: SHOP.x + 2.05, z: SHOP.z };
export const PAVEMENT = { x: shoreX(shopZ) + FOOTPATH_CENTER, z: shopZ };
export const KERB = { x: shoreX(shopZ) + RING_ROAD.kerb + 0.38, z: shopZ };
export const MANDIR = { x: SHOP.x + 0.35, z: SHOP.z + 8.42 };
export const CAST = { x: shoreX(riverZ) + 9, z: riverZ };
export const MOORING = { x: 88, z: riverZ - 3.6, yaw: 0 };

export const BOTTLES = ['Black Pearl', 'Flying Dutchman', 'Interceptor'] as const;
export type Bottle = typeof BOTTLES[number];
export interface RoadInventory {
  bottle?: Bottle;
  /** Score before the first Ring Road diamond, in case the river keeps the bottle. */
  roadPoints?: number;
}

// A checkpoint can move forward several times without gaining a diamond.
export const RELICS = ['none', 'sword', 'parked', 'bottle', 'cargo', 'afloat', 'helm'] as const;
export type Relic = typeof RELICS[number];
export type Errand = 'sword' | 'park' | 'shop' | 'return' | 'throw' | 'swim' | 'board';
export interface ErrandView {
  action: Errand;
  x: number;
  z: number;
  ready: boolean;
  darshan: boolean;
  praying: boolean;
}

export function relicAt(count: number, saved?: Relic): Relic {
  if (count < 15) return 'none';
  if (count === 15) return saved === 'sword' ? saved : 'none';
  if (count < 30) return 'sword';
  if (count === 30 && (saved === 'sword' || saved === 'parked' || saved === 'bottle')) return saved;
  if (count < 40) return saved === 'afloat' ? saved : 'cargo';
  if (count === 40 && saved === 'afloat') return saved;
  return 'helm';
}

export function errandAt(count: number, relic: Relic): Errand | null {
  if (count === 15 && relic === 'none') return 'sword';
  if (count === 30) {
    if (relic === 'sword') return 'park';
    if (relic === 'parked') return 'shop';
    if (relic === 'bottle') return 'return';
  }
  if (count >= 30 && count < 40) return relic === 'afloat' ? 'swim' : 'throw';
  if (count === 40 && relic === 'afloat') return 'board';
  return null;
}
