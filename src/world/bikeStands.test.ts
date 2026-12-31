import { describe, expect, it } from 'vitest';
import { getGhat, ghats } from '../data/ghats';
import { BIKE_BODY } from './bikeMath';
import { BIKE_STANDS, standBike } from './bikeStands';
import type { KeepClear } from './bikeStands';
import { blocksBody, ghatCenter, GHAT_LENGTH, groundAt, insideSolid, PLAYER_RADIUS, shoreX } from './ghatMath';
import type { Solid } from './ghatMath';
import { Landmarks, RAJ_BRIDGE } from './Landmarks';
import { CHARACTER_HEIGHT, FOOT_OFFSET, isDryLand } from './landMath';
import { PEEPAL_COLLIDERS } from './peepalMath';

const landmarks = new Landmarks(null as never);
const origin = landmarks.peepalOrigin;
const bridge = landmarks.bridge;
const raj = ghatCenter(getGhat('raj'));
/** The Assi peepal and the Raj Ghat pier, as the landmarks make them solid. */
const landmarkSolids: Solid[] = [
  ...PEEPAL_COLLIDERS.map(({ minX, maxX, minY, maxY, minZ, maxZ, step }) => ({
    minX: minX + origin.x, maxX: maxX + origin.x,
    minY: minY + origin.y, maxY: maxY + origin.y,
    minZ: minZ + origin.z, maxZ: maxZ + origin.z,
    ...step ? { step } : {},
  })),
  { minX: 0.85, maxX: 5.15, minY: -1.3, maxY: RAJ_BRIDGE.deckBottom - 0.05, minZ: raj - 15.5, maxZ: raj - 6.5 },
];
const offers: KeepClear[] = [
  { x: origin.x, z: origin.z, r: 5 },
  { x: bridge.ladderX, z: bridge.ladderZ, r: 3.5 },
];
const clear = (solids: readonly Solid[], x: number, z: number, feet: number, radius: number, height: number) =>
  !solids.some(solid => blocksBody(solid, feet, height) && insideSolid(x, z, solid, radius));

describe('the three riverfront bicycles', () => {
  it('stand only at Assi, Chet Singh and Raj Ghat', () => {
    expect(Object.keys(BIKE_STANDS).sort()).toEqual(['assi', 'chet-singh', 'raj']);
    const standing = ghats.filter(ghat => standBike(ghat, landmarkSolids, offers));
    expect(standing.map(ghat => ghat.id).sort()).toEqual(['assi', 'chet-singh', 'raj']);
  });

  it('stand level on their promenade near their anchor, with room to get on and a clear, flat run ahead', () => {
    for (const id of ['assi', 'chet-singh', 'raj'] as const) {
      const ghat = getGhat(id);
      const center = ghatCenter(ghat);
      const anchor = BIKE_STANDS[id]!;
      const bike = standBike(ghat, landmarkSolids, offers)!;
      const local = bike.x - shoreX(bike.z);
      expect(local, id).toBeGreaterThanOrEqual(ghat.appearance.walkFrom + 2.4 - 1e-9);
      expect(local, id).toBeLessThanOrEqual(ghat.appearance.walkTo - 0.6 + 1e-9);
      expect(Math.hypot(local - anchor.local, bike.z - center - anchor.along), id).toBeLessThanOrEqual(9);
      expect(Math.abs(bike.z - center), id).toBeLessThan(GHAT_LENGTH / 2);
      expect(bike.y).toBe(groundAt(bike.x, bike.z));
      expect([0, Math.PI]).toContain(bike.yaw);
      const ahead = { x: Math.sin(bike.yaw), z: Math.cos(bike.yaw) };
      const left = { x: Math.cos(bike.yaw), z: -Math.sin(bike.yaw) };
      expect(Math.abs(groundAt(bike.x - ahead.x * 0.43, bike.z - ahead.z * 0.43)
        - groundAt(bike.x + ahead.x * 0.71, bike.z + ahead.z * 0.71))).toBeLessThanOrEqual(0.04);
      for (const along of BIKE_BODY.along) {
        expect(clear(landmarkSolids, bike.x + ahead.x * along, bike.z + ahead.z * along, bike.y, BIKE_BODY.radius, BIKE_BODY.parkedHeight)).toBe(true);
      }
      const mountX = bike.x + left.x * 0.62;
      const mountZ = bike.z + left.z * 0.62;
      expect(isDryLand(mountX, mountZ)).toBe(true);
      expect(clear(landmarkSolids, mountX, mountZ, groundAt(mountX, mountZ) + FOOT_OFFSET, PLAYER_RADIUS, CHARACTER_HEIGHT), `${id} mount`).toBe(true);
      for (const distance of [0, 1.5, 3, 4.5, 6]) {
        const x = bike.x + ahead.x * distance;
        const z = bike.z + ahead.z * distance;
        expect(Math.abs(groundAt(x, z) - bike.y), `${id}:${distance}`).toBeLessThanOrEqual(0.05);
        expect(clear(landmarkSolids, x, z, groundAt(x, z) + FOOT_OFFSET, PLAYER_RADIUS, CHARACTER_HEIGHT), `${id}:${distance}`).toBe(true);
      }
      for (const offer of offers) {
        expect(Math.hypot(offer.x - bike.x, offer.z - bike.z)).toBeGreaterThanOrEqual(offer.r);
        expect(Math.hypot(offer.x - mountX, offer.z - mountZ)).toBeGreaterThanOrEqual(offer.r);
      }
    }
  });

  it('keeps near the Assi peepal and the Raj Ghat bridge without crowding either climb', () => {
    const assi = standBike(getGhat('assi'), landmarkSolids, offers)!;
    expect(Math.hypot(assi.x - origin.x, assi.z - origin.z)).toBeLessThan(10);
    const rajBike = standBike(getGhat('raj'), landmarkSolids, offers)!;
    expect(Math.hypot(rajBike.x - bridge.ladderX, rajBike.z - bridge.ladderZ)).toBeLessThan(12);
  });

  it('moves along to the nearest clear place when something stands on its anchor', () => {
    const ghat = getGhat('chet-singh');
    const open = standBike(ghat, [], [])!;
    const crate: Solid = { minX: open.x - 1, maxX: open.x + 1, minY: open.y, maxY: open.y + 1, minZ: open.z - 1, maxZ: open.z + 1 };
    const moved = standBike(ghat, [crate], [])!;
    expect(moved).not.toEqual(open);
    const ahead = { x: Math.sin(moved.yaw), z: Math.cos(moved.yaw) };
    for (const along of BIKE_BODY.along) {
      expect(clear([crate], moved.x + ahead.x * along, moved.z + ahead.z * along, moved.y, BIKE_BODY.radius, BIKE_BODY.parkedHeight)).toBe(true);
    }
    expect(standBike(ghat, [crate], [])).toEqual(moved);
  });
});
