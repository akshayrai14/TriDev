import * as THREE from 'three';
import { getGhat } from '../data/ghats';
import type { Ghat } from '../data/ghats';
import { GeometryBatch } from './geometry';
import type { WorldAssets } from './geometry';
import { ghatCenter, groundAt, promenadeHeight, shoreX } from './ghatMath';
import type { Solid } from './ghatMath';
import { RING_ROAD } from './edgeMath';
import { PEEPAL_COLLIDERS } from './peepalMath';
import { PeepalTree } from './PeepalTree';
import { RAJ_BRIDGE, TRAIN } from './trainMath';
export { RAJ_BRIDGE } from './trainMath';

/** The great peepal of Assi: metres inland of the shore line and along the river from the ghat's centre. */
export const PEEPAL_SITE = { ghat: 'assi', local: 2.9, along: 8 } as const;

export interface RajBridgeSite {
  trackZ: number;
  railY: number;
  footwayZ: number;
  footwayY: number;
  /** The side a jumper goes over the railing, +1 or -1 in z. */
  outward: number;
  /** The river-side railing: where it stands in z and the height of its top bar. */
  railZ: number;
  railTop: number;
  ladderX: number;
  ladderZ: number;
  ladderFootY: number;
  walkFrom: number;
  walkTo: number;
}

export interface LandmarkPiece {
  /** Placed in its ghat chunk's frame: world x and y, z from the ghat's centre. */
  readonly group: THREE.Group;
  /** World coordinates. */
  readonly solids: readonly Solid[];
  dispose(): void;
}

/** Story places that belong to one ghat and stream with it. */
export class Landmarks {
  /** Standing only while the Assi chunk is built. */
  peepal: PeepalTree | null = null;
  readonly peepalOrigin: THREE.Vector3;
  readonly bridge: RajBridgeSite;

  constructor(private readonly assets: WorldAssets) {
    const assi = ghatCenter(getGhat(PEEPAL_SITE.ghat)) + PEEPAL_SITE.along;
    this.peepalOrigin = new THREE.Vector3(shoreX(assi) + PEEPAL_SITE.local, promenadeHeight(assi), assi);
    const raj = ghatCenter(getGhat(RAJ_BRIDGE.ghat));
    const ladderZ = raj + RAJ_BRIDGE.ladderFace + 0.42;
    const outward = Math.sign(RAJ_BRIDGE.footway - RAJ_BRIDGE.track);
    this.bridge = {
      trackZ: raj + RAJ_BRIDGE.track,
      railY: TRAIN.railTopY,
      footwayZ: raj + RAJ_BRIDGE.footway,
      footwayY: RAJ_BRIDGE.footwayTop,
      outward,
      railZ: raj + RAJ_BRIDGE.footway + outward * RAJ_BRIDGE.footwayHalf,
      railTop: RAJ_BRIDGE.footwayTop + RAJ_BRIDGE.railing,
      ladderX: RAJ_BRIDGE.ladderX,
      ladderZ,
      ladderFootY: groundAt(RAJ_BRIDGE.ladderX, ladderZ),
      walkFrom: RAJ_BRIDGE.walkFrom,
      walkTo: RAJ_BRIDGE.walkTo,
    };
  }

  build(ghat: Ghat, center: number): LandmarkPiece | null {
    if (ghat.id === PEEPAL_SITE.ghat) return this.plantPeepal(center);
    if (ghat.id === RAJ_BRIDGE.ghat) return this.bridgeWalk(center);
    return null;
  }

  private plantPeepal(center: number): LandmarkPiece {
    const tree = new PeepalTree(this.assets);
    const origin = this.peepalOrigin;
    tree.group.position.set(origin.x, origin.y, origin.z - center);
    const group = new THREE.Group();
    group.name = 'Assi peepal';
    group.add(tree.group);
    const solids: Solid[] = PEEPAL_COLLIDERS.map(({ minX, maxX, minY, maxY, minZ, maxZ, step }) => ({
      minX: minX + origin.x, maxX: maxX + origin.x,
      minY: minY + origin.y, maxY: maxY + origin.y,
      minZ: minZ + origin.z, maxZ: maxZ + origin.z,
      ...step ? { step } : {},
    }));
    this.peepal = tree;
    return {
      group, solids,
      dispose: () => {
        tree.dispose();
        if (this.peepal === tree) this.peepal = null;
      },
    };
  }

  private bridgeWalk(center: number): LandmarkPiece {
    const group = new THREE.Group();
    group.name = 'Raj Ghat bridge footway and viaduct';
    const base = new GeometryBatch(this.assets);
    const mid = new GeometryBatch(this.assets);
    const iron = this.assets.material('#797c75');
    const dark = this.assets.material('#4b4d49');
    const stone = this.assets.material('#b4a58d', 'stone');
    const plank = this.assets.material('#6f6a60', 'wood');
    const rail = this.assets.material('#a7a49c');
    const { track, deckBottom, deckTop, footway, footwayHalf, footwayTop, railing, ladderX, ladderFace, gapFrom, gapTo, west, east } = RAJ_BRIDGE;
    const deckY = (deckBottom + deckTop) / 2;
    const deckH = deckTop - deckBottom;
    const { girderBottom, girderOffset } = RAJ_BRIDGE;
    const web = this.assets.material('#534842', 'iron');
    const edge = this.assets.material('#874933', 'iron');
    const length = east - west, middle = (west + east) / 2;
    base.box(web, middle, deckY, track, length, deckH, RAJ_BRIDGE.deckHalf * 2);
    for (const side of [-1, 1]) {
      const z = track + side * girderOffset;
      base.box(web, middle, (deckBottom + girderBottom) / 2, z, length, deckBottom - girderBottom, 0.38);
      base.box(edge, middle, girderBottom + 0.085, z, length, 0.17, 0.88);
      base.box(edge, middle, deckBottom - 0.09, z, length, 0.19, 0.94);
      base.box(iron, middle, deckTop - 0.13, track + side * 3.25, length, 0.18, 0.11);
    }
    // Six floor beams to a masonry bay, including a diaphragm over each bearing.
    for (let i = -18; i < 168; i++) {
      const x = 3 + i * 31 / 6;
      base.box(web, x, deckBottom - 0.36, track, 0.24, 0.74, 6.36);
      base.box(edge, x, deckBottom - 0.76, track, 0.38, 0.09, 6.36);
      for (const side of [-1, 1]) {
        base.box(edge, x, deckY - 0.34, track + side * 3.24, 0.17, 1.43, 0.14);
      }
    }
    // The Ring Road passes under the viaduct in one long girder span.
    const overRoad = (x: number) => {
      const local = x - shoreX(center + track);
      return local > RING_ROAD.verge - 1.5 && local < RING_ROAD.footpath + 1.5;
    };
    for (let x = -48; x > west; x -= 20) {
      if (overRoad(x)) continue;
      const ground = groundAt(x, center + track);
      base.box(stone, x, (ground + girderBottom) / 2, track, 2.4, girderBottom - ground + 0.1, 5);
      base.box(stone, x, girderBottom - 0.29, track, 2.87, 0.58, 6.34);
    }
    for (const side of [-1, 1]) base.box(rail, (west + east) / 2, deckTop + 0.1, track + side * 0.84, east - west, 0.2, 0.12);
    base.box(dark, (west + east) / 2, deckTop + 0.02, track, east - west, 0.06, 2.9);
    for (let x = -3; x < 227; x += 0.92) mid.box(plank, x, deckTop + 0.055, track, 0.23, 0.09, 2.75);
    // Footway: planks on brackets outside the upstream truss, with a railing on the river side.
    const outward = Math.sign(footway - track);
    const from = TRAIN.bridgeStart;
    const to = TRAIN.bridgeEnd;
    base.box(plank, (from + to) / 2, footwayTop - 0.06, footway, to - from, 0.12, footwayHalf * 2);
    const railZ = footway + outward * footwayHalf;
    for (const [a, b] of [[from, gapFrom], [gapTo, to]]) {
      mid.box(iron, (a + b) / 2, footwayTop + railing, railZ, b - a, 0.07, 0.07);
      mid.box(iron, (a + b) / 2, footwayTop + railing * 0.5, railZ, b - a, 0.04, 0.04);
    }
    for (let x = from; x <= to; x += 2.5) {
      mid.box(iron, x, footwayTop + railing / 2, railZ, 0.06, railing, 0.06);
      if (Math.round(x * 2) % 10 === 0) mid.box(dark, x, footwayTop - 0.35, footway, 0.1, 0.5, footwayHalf * 2);
    }
    for (const x of [gapFrom, gapTo]) mid.box(iron, x, footwayTop + railing / 2, railZ, 0.07, railing, 0.07);
    // The service ladder, rung by rung from the steps to a hatch in the footway.
    const ladderZ = ladderFace + 0.16;
    const foot = groundAt(ladderX, center + ladderFace + 0.42);
    for (const side of [-1, 1]) {
      mid.line(iron, new THREE.Vector3(ladderX + side * 0.26, foot, ladderZ), new THREE.Vector3(ladderX + side * 0.26, footwayTop + 1.0, ladderZ), 0.03);
    }
    for (let y = foot + 0.3; y < footwayTop; y += 0.3) mid.box(iron, ladderX, y, ladderZ, 0.52, 0.035, 0.035);
    base.finish(group);
    mid.finish(group, false);
    const solids: Solid[] = [
      // The first pier stands on the river steps; walkers go around it.
      { minX: 0.85, maxX: 5.15, minY: -1.3, maxY: deckBottom - 0.05, minZ: center - 15.5, maxZ: center - 6.5 },
    ];
    // Only the piers a walker can reach in the lanes need to stop them.
    for (let x = -48; x > Math.max(west, -120); x -= 20) {
      if (overRoad(x)) continue;
      solids.push({ minX: x - 1.2, maxX: x + 1.2, minY: 0, maxY: deckBottom, minZ: center + track - 2.5, maxZ: center + track + 2.5 });
    }
    return { group, solids, dispose: () => this.assets.disposeBatches(group) };
  }
}
