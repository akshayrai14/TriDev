import * as THREE from 'three';
import type { Ghat } from '../data/ghats';
import { GeometryBatch } from './geometry';
import type { WorldAssets } from './geometry';
import { galiPlan } from './galiMath';
import type { GaliBalcony, GaliDoor, GaliFacade, GaliHouse, GaliPlan, GaliStair } from './galiMath';
import { FABRICS, SHUTTERS, galiFrontages, hash01, hashString, pick, type Frontage, type Recess } from './galiFrontages';
import { drawFrontages } from './GaliShops';
import { ghatCenter, groundAt } from './ghatMath';
import type { Solid } from './ghatMath';
import type { PlaceDetail } from './GhatWorld';
import { LANE_Z } from './relics';

export interface GaliBuildResult {
  solids: Solid[];
  places: PlaceDetail[];
  doors: GaliDoor[];
}

const palette = {
  stone: '#bfa77e', trim: '#ead9b2', wood: '#6f4c34', iron: '#4d554f', wire: '#171817',
};

const normal = (yaw: number) => new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
const tangent = (yaw: number) => new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));

function offsetFace(x: number, z: number, yaw: number, out = 0.035): { x: number; z: number } {
  const n = normal(yaw);
  return { x: x + n.x * out, z: z + n.z * out };
}

function drawWindow(batch: GeometryBatch, assets: WorldAssets, x: number, y: number, z: number, yaw: number, seed: string): void {
  const frame = hash01(`${seed}:frame`) > 0.6 ? assets.material(palette.trim, 'stone') : assets.material(palette.wood, 'wood');
  const shadow = assets.material('#242021');
  const iron = assets.material(palette.iron);
  const p = offsetFace(x, z, yaw);
  const t = tangent(yaw);
  const n = normal(yaw);
  const tall = hash01(`${seed}:tall`) > 0.47;
  const w = tall ? 0.8 : 0.64, h = tall ? 1.24 : 0.93;
  if (tall && hash01(`${seed}:round`) > 0.75) {
    batch.add(assets.arch(0.78, 1.26, false), shadow, p.x, y - 0.62, p.z, 1, 1, 1, yaw);
    batch.add(assets.arch(0.94, 1.34, true), frame, p.x, y - 0.62, p.z, 1, 1, 0.69, yaw);
  } else {
    batch.box(frame, p.x, y, p.z, w + 0.13, h + 0.12, 0.07, yaw);
    batch.box(shadow, p.x + n.x * 0.045, y, p.z + n.z * 0.045, w, h, 0.04, yaw);
  }
  batch.box(frame, p.x + n.x * 0.087, y - h / 2, p.z + n.z * 0.087, w + 0.23, 0.089, 0.26, yaw);
  if (hash01(`${seed}:detail`) > 0.48) {
    const shutter = assets.material(pick(SHUTTERS, seed), 'wood');
    const open = hash01(`${seed}:open`) > 0.5;
    for (const side of [-1, 1]) {
      const hinge = open ? w * 0.71 : w * 0.25;
      const lean = open ? -side * 0.35 : 0;
      batch.box(shutter, p.x + t.x * side * hinge + n.x * 0.115, y, p.z + t.z * side * hinge + n.z * 0.115, w * 0.47, h - 0.09, 0.055, yaw + lean);
      for (let i = 0; i < 2; i++) {
        batch.box(frame, p.x + t.x * side * hinge + n.x * 0.15, y + (i - 0.5) * h * 0.56, p.z + t.z * side * hinge + n.z * 0.15, w * 0.44, 0.036, 0.025, yaw + lean);
      }
    }
  } else {
    for (let i = -1; i <= 1; i++) batch.box(iron, p.x + t.x * i * 0.17 + n.x * 0.089, y - 0.05,
      p.z + t.z * i * 0.17 + n.z * 0.089, 0.021, h - 0.13, 0.025, yaw);
    batch.box(iron, p.x + n.x * 0.1, y - 0.06, p.z + n.z * 0.1, w, 0.022, 0.025, yaw);
  }
}

function drawBalcony(mid: GeometryBatch, assets: WorldAssets, balcony: GaliBalcony, center: number): void {
  const n = normal(balcony.yaw);
  const t = tangent(balcony.yaw);
  const cx = balcony.x + n.x * 0.34;
  const cz = balcony.z - center + n.z * 0.34;
  mid.box(assets.material(palette.wood, 'wood'), cx, balcony.y - 0.35, cz, 1.15, 0.12, 0.56, balcony.yaw);
  for (const side of [-1, 1]) mid.box(assets.material(palette.wood, 'wood'), cx + t.x * side * 0.52 + n.x * 0.22, balcony.y - 0.02, cz + t.z * side * 0.52 + n.z * 0.22, 0.06, 0.58, 0.06, balcony.yaw);
  mid.box(assets.material(palette.iron), cx + n.x * 0.31, balcony.y - 0.04, cz + n.z * 0.31, 1.05, 0.08, 0.08, balcony.yaw);
  for (let i = 0; i < 7; i++) mid.box(assets.material(palette.iron), cx + n.x * 0.32 + t.x * (-0.45 + i * 0.15), balcony.y - 0.22, cz + n.z * 0.32 + t.z * (-0.45 + i * 0.15), 0.025, 0.34, 0.035, balcony.yaw);
  const seed = `${balcony.x}:${balcony.z}`;
  if (hash01(seed) < 0.32) {
    const u = hash01(`${seed}:drying`) * 0.5 - 0.25;
    const x = cx + t.x * u + n.x * 0.37, z = cz + t.z * u + n.z * 0.37;
    mid.box(assets.material(pick(FABRICS, seed)), x, balcony.y - 0.31, z, 0.49, 0.65, 0.043, balcony.yaw, 0.035);
    for (const h of [0.51, 0.58]) mid.box(assets.material('#ffe0a0'), x + n.x * 0.025, balcony.y - h, z + n.z * 0.025, 0.48, 0.026, 0.012, balcony.yaw, 0.035);
  }
}

function drawSaggingLine(batch: GeometryBatch, material: THREE.Material, from: THREE.Vector3, to: THREE.Vector3, sag: number, segments: number): void {
  let previous = from.clone();
  for (let i = 1; i <= segments; i++) {
    const k = i / segments;
    const point = from.clone().lerp(to, k);
    point.y -= Math.sin(k * Math.PI) * sag;
    batch.beam(material, previous, point, 0.018, 0.018);
    previous = point;
  }
}

function drawStreetLamp(batch: GeometryBatch, close: GeometryBatch, assets: WorldAssets, facade: GaliFacade, y: number, center: number, seed: string): void {
  const n = normal(facade.yaw);
  const t = tangent(facade.yaw);
  const z = facade.z - center;
  const side = hash01(seed) > 0.5 ? 1 : -1;
  const baseX = facade.x + t.x * side * Math.min(0.62, facade.length * 0.28);
  const baseZ = z + t.z * side * Math.min(0.62, facade.length * 0.28);
  const iron = assets.material('#202522');
  const glow = assets.material('#ffc675', 'plain', true);
  batch.box(iron, baseX + n.x * 0.04, y, baseZ + n.z * 0.04, 0.16, 0.24, 0.05, facade.yaw);
  batch.line(iron, new THREE.Vector3(baseX + n.x * 0.08, y + 0.02, baseZ + n.z * 0.08), new THREE.Vector3(baseX + n.x * 0.52, y + 0.18, baseZ + n.z * 0.52), 0.025);
  batch.line(iron, new THREE.Vector3(baseX + n.x * 0.52, y + 0.18, baseZ + n.z * 0.52), new THREE.Vector3(baseX + n.x * 0.62, y + 0.03, baseZ + n.z * 0.62), 0.018);
  close.ball(glow, baseX + n.x * 0.64, y - 0.05, baseZ + n.z * 0.64, 0.085);
  close.box(assets.material('#1c1f1c'), baseX + n.x * 0.64, y + 0.02, baseZ + n.z * 0.64, 0.18, 0.06, 0.18, facade.yaw);
}

function drawFacadeDressing(mid: GeometryBatch, close: GeometryBatch, assets: WorldAssets, house: GaliHouse, facade: GaliFacade, center: number): void {
  const n = normal(facade.yaw);
  const t = tangent(facade.yaw);
  const z = facade.z - center;
  const trim = assets.material(palette.trim, 'stone');
  const wire = assets.material(palette.wire);
  const iron = assets.material(palette.iron);
  const slots = Math.max(1, Math.min(4, Math.floor(facade.length / 1.4)));
  for (let floor = 1; floor < Math.min(house.storeys, 3); floor++) {
    const y = house.baseY + floor * 3.05 + 2.02;
    mid.box(trim, facade.x + n.x * 0.22, y, z + n.z * 0.22, facade.length + 0.18, 0.12, 0.48 + hash01(`${house.id}:shade:${floor}`) * 0.18, facade.yaw);
    for (let i = 0; i < slots; i++) {
      const offset = (i - (slots - 1) / 2) * (facade.length / slots);
      mid.box(trim, facade.x + t.x * offset + n.x * 0.12, y - 0.18, z + t.z * offset + n.z * 0.12, 0.08, 0.3, 0.12, facade.yaw);
    }
  }
  const seed = `${house.id}:${facade.laneId}`;
  if (house.storeys > 1 && hash01(`${seed}:pipeShow`) > 0.38) {
    const pipeOffset = (hash01(`${seed}:pipe`) < 0.5 ? -1 : 1) * (facade.length / 2 - 0.08);
    const x = facade.x + t.x * pipeOffset + n.x * 0.085, pz = z + t.z * pipeOffset + n.z * 0.085;
    const h = house.height - 3;
    close.box(iron, x, house.baseY + 3 + h / 2, pz, 0.058, h, 0.074, facade.yaw);
    close.box(iron, x, house.baseY + 3.12, pz, 0.16, 0.25, 0.16, facade.yaw);
    if (hash01(`${seed}:loop`) > 0.53) close.add(assets.ring, wire, x + n.x * 0.12, house.baseY + 3.13, pz + n.z * 0.12, 0.13, 0.21, 0.23, facade.yaw);
  }
  if (house.storeys > 1 && hash01(`${seed}:ac`) > 0.78) {
    const y = house.baseY + 5.54;
    const offset = (hash01(`${house.id}:acx`) - 0.5) * facade.length * 0.5;
    close.box(assets.material('#d8d6c9'), facade.x + t.x * offset + n.x * 0.18, y, z + t.z * offset + n.z * 0.18, 0.58, 0.38, 0.26, facade.yaw);
    close.add(assets.sphere, assets.material('#303633'), facade.x + t.x * offset + n.x * 0.32, y, z + t.z * offset + n.z * 0.32, 0.14, 0.14, 0.035, facade.yaw);
    close.box(iron, facade.x + t.x * offset + n.x * 0.2, y - 0.28, z + t.z * offset + n.z * 0.2, 0.62, 0.04, 0.3, facade.yaw);
  }
  if ((facade.kind === 'bazaar' || facade.kind === 'mouth') && hash01(`${house.id}:lamp`) > 0.78) drawStreetLamp(mid, close, assets, facade, house.baseY + 3.05, center, house.id);
}

function drawRoofDressing(close: GeometryBatch, assets: WorldAssets, house: GaliHouse, center: number): void {
  const roof = house.baseY + house.height;
  const z = house.z - center;
  close.cylinder(assets.material('#1f2524'), house.x + 0.34, roof + 0.5, z + 0.28, 0.28, 0.62);
  close.box(assets.material('#dde0d8'), house.x - 0.35, roof + 0.48, z - 0.45, 0.52, 0.3, 0.08, 0.45, -0.15);
  close.line(assets.material(palette.iron), new THREE.Vector3(house.x - 0.35, roof + 0.48, z - 0.45), new THREE.Vector3(house.x - 0.68, roof + 0.28, z - 0.62), 0.018);
  const cloth = assets.material(pick(FABRICS, `${house.id}:cloth`));
  close.box(assets.material(palette.wire), house.x, roof + 0.92, z - 0.02, 1.75, 0.015, 0.015, 0.78);
  for (let i = 0; i < 3; i++) close.box(cloth, house.x - 0.42 + i * 0.42, roof + 0.65, z - 0.36 + i * 0.28, 0.28, 0.42, 0.025, 0.78, i % 2 ? -0.04 : 0.04);
}

/** A house as the far bank sees it: plastered walls between a plinth and a parapet. */
function drawShell(base: GeometryBatch, assets: WorldAssets, house: GaliHouse, center: number, color: string, cut?: Recess): void {
  const wall = assets.material(color, 'plaster');
  const trim = assets.material(palette.trim, 'stone');
  const roof = house.baseY + house.height;
  const z = house.z - center;
  // Recess the ground floor behind the counter, keeping the upper storeys and the walkable roof intact.
  const ceiling = cut ? 2.32 : 0;
  base.box(wall, house.x, house.baseY + (house.height + ceiling) / 2, z, house.depth, house.height - ceiling, house.width);
  if (cut) {
    const { yaw, depth, from, to } = cut;
    const n = normal(yaw), t = tangent(yaw);
    const w = Math.abs(t.x) > 0.5 ? house.depth : house.width;
    const d = Math.abs(t.x) > 0.5 ? house.width : house.depth;
    const y = house.baseY + ceiling / 2;
    base.box(wall, house.x - n.x * depth / 2, y, z - n.z * depth / 2, w, ceiling, d - depth, yaw);
    for (const [left, right] of [[-w / 2, from], [to, w / 2]]) {
      if (right - left < 0.0001) continue;
      const u = (left + right) / 2;
      base.box(wall, house.x + n.x * (d - depth) / 2 + t.x * u, y, z + n.z * (d - depth) / 2 + t.z * u, right - left, ceiling, depth, yaw);
    }
  }
  base.box(trim, house.x, house.baseY + 0.12, z, house.depth + 0.22, 0.24, house.width + 0.16);
  base.box(trim, house.x, roof + 0.08, z, house.depth + 0.28, 0.16, house.width + 0.22);
}

function drawHouse(mid: GeometryBatch, close: GeometryBatch, assets: WorldAssets, house: GaliHouse, facades: GaliFacade[], center: number): void {
  const roof = house.baseY + house.height;
  const z = house.z - center;
  for (const facade of facades) {
    const t = tangent(facade.yaw);
    const slots = Math.max(1, Math.min(3, Math.floor(facade.length / 1.55)));
    for (let floor = 1; floor < Math.min(house.storeys, 5); floor++) {
      for (let i = 0; i < slots; i++) {
        if ((i + floor + house.id.length) % 3 === 0 && slots > 1) continue;
        const offset = (i - (slots - 1) / 2) * Math.min(1.35, facade.length / Math.max(1, slots));
        drawWindow(mid, assets, facade.x + t.x * offset, house.baseY + floor * 3.05 + 1.28, facade.z - center + t.z * offset, facade.yaw, `${house.id}:${facade.laneId}:${floor}:${i}`);
      }
    }
    drawFacadeDressing(mid, close, assets, house, facade, center);
  }
  if (house.hasDoor || house.hasExternalStair || Math.min(house.depth, house.width) < 1.6) return;
  const roofStyle = hashString(`${house.id}:roof`) % 5;
  if (roofStyle < 2) drawRoofDressing(close, assets, house, center);
  else if (roofStyle < 4) {
    const x = house.x - house.depth * 0.18;
    const tank = assets.material('#2f3331');
    mid.cylinder(tank, x, roof + 0.68, z, 0.43, 1.04);
    for (const h of [0.31, 0.99, 1.18]) close.cylinder(assets.material('#444a45'), x, roof + h, z, 0.46, 0.05);
    close.line(assets.material(palette.iron), new THREE.Vector3(x, roof + 0.9, z + 0.56), new THREE.Vector3(x + 0.05, roof + 2.2, z + 0.6), 0.018);
  }
}

function drawStair(mid: GeometryBatch, assets: WorldAssets, stair: GaliStair, center: number): void {
  const stone = assets.material(palette.stone, 'stone');
  const rail = assets.material(palette.iron);
  for (const step of stair.steps) {
    const x = (step.minX + step.maxX) / 2;
    const z = (step.minZ + step.maxZ) / 2 - center;
    mid.box(stone, x, (step.minY + step.maxY) / 2, z, step.maxX - step.minX, step.maxY - step.minY, step.maxZ - step.minZ);
  }
  if (stair.steps.length > 1) {
    const first = stair.steps[0];
    const last = stair.steps[stair.steps.length - 1];
    mid.line(rail, new THREE.Vector3(first.minX, first.minY + 0.8, (first.minZ + first.maxZ) / 2 - center - 0.55),
      new THREE.Vector3(last.maxX, last.maxY + 0.55, (last.minZ + last.maxZ) / 2 - center - 0.55), 0.035);
  }
}

/** Cross-lane strands of cut cloth and bulbs share the market's existing batches. */
function marketStrand(batch: GeometryBatch, x: number, y: number, z: number, width: number, kite: boolean): void {
  const { assets } = batch;
  const wire = assets.material(palette.wire);
  const gold = assets.material('#ffb51c');
  const bulb = assets.material('#ffc675', 'plain', true);
  const from = new THREE.Vector3(x, y + 3.8, z - 0.62 * width);
  const to = new THREE.Vector3(x, y + 3.5, z + 0.62 * width);
  drawSaggingLine(batch, wire, from, to, 0.38, 8);
  for (let i = 1; i < 12; i++) {
    const k = i / 12;
    const p = from.clone().lerp(to, k);
    p.y -= Math.sin(k * Math.PI) * 0.38;
    if (i % 2 === 0) {
      batch.cylinder(wire, x, p.y - 0.053, p.z, 0.02, 0.106);
      batch.ball(bulb, x, p.y - 0.14, p.z, 0.055, 0.07, 0.055);
    } else if (kite && i === 3) {
      batch.add(assets.box, gold, x, p.y - 0.36, p.z, 0.51, 0.51, 0.018, Math.PI / 2, 0, Math.PI / 4);
      batch.box(wire, x - 0.014, p.y - 0.36, p.z, 0.012, 0.7, 0.012);
      batch.box(wire, x - 0.014, p.y - 0.36, p.z, 0.012, 0.012, 0.7);
      drawSaggingLine(batch, wire, new THREE.Vector3(x, p.y - 0.71, p.z), new THREE.Vector3(x + 0.4, p.y - 1.1, p.z - 0.22), 0.12, 5);
    } else {
      batch.add(assets.pennant, i % 3 ? assets.material(FABRICS[i % FABRICS.length]) : gold, x, p.y, p.z + 0.16,
        0.39, 0.53, 1, -Math.PI / 2, 0, -Math.PI / 2);
    }
  }
}

function serviceLines(mid: GeometryBatch, fronts: Frontage[], center: number): void {
  const iron = mid.assets.material('#343730'), wire = mid.assets.material(palette.wire);
  const street = fronts.filter(f => f.face.kind === 'footpath').sort((a, b) => a.face.z - b.face.z);
  const spine = fronts.filter(f => Math.abs(f.face.z - LANE_Z) < 2 && Math.abs(Math.sin(f.face.yaw)) < 0.1)
    .sort((a, b) => a.face.x - b.face.x);
  for (const row of [street, spine.filter(f => f.face.z < LANE_Z), spine.filter(f => f.face.z > LANE_Z)]) {
    let last: THREE.Vector3 | undefined;
    for (const { house, face, seed } of row) {
      const n = normal(face.yaw), offset = tangent(face.yaw).multiplyScalar(face.length * 0.33);
      const y = house.baseY + Math.min(house.height - 0.08, 3.32 + hash01(seed) * 0.49);
      const p = new THREE.Vector3(face.x + offset.x + n.x * 0.3, y, face.z - center + offset.z + n.z * 0.3);
      mid.box(iron, p.x - n.x * 0.16, y, p.z - n.z * 0.16, 0.058, 0.071, 0.38, face.yaw);
      if (last && p.distanceTo(last) < 10) {
        drawSaggingLine(mid, wire, last, p, 0.18 + hash01(`${seed}:sag`) * 0.23, 6);
        const crossarm = n.multiplyScalar(-0.09);
        drawSaggingLine(mid, wire, last.clone().add(crossarm), p.clone().add(crossarm), 0.15, 5);
      }
      last = p;
    }
  }
}

function flagstones(mid: GeometryBatch, x: number, y: number, z: number, yaw: number, width: number, length: number, seed: string): void {
  const floor = ['#c9b996', '#bcaa8f', '#ccba9e', '#bba78b', '#bfaf9a'];
  const count = Math.max(2, Math.round(length / 0.74));
  const t = tangent(yaw), n = normal(yaw);
  mid.box(mid.assets.material('#81715b', 'stone'), x, y + 0.006, z, width, 0.016, length, yaw);
  for (let row = 0; row < count; row++) {
    const v = length * ((row + 0.5) / count - 0.5);
    const seam = width * (row % 2 ? 0.39 : 0.62);
    for (const [start, end] of [[0, seam], [seam, width]]) {
      const u = (start + end - width) / 2;
      mid.box(mid.assets.material(pick(floor, `${seed}:${row}:${start}`), 'stone'),
        x + t.x * u + n.x * v, y + 0.018, z + t.z * u + n.z * v, end - start - 0.016, 0.016, length / count - 0.018, yaw);
    }
  }
}

function drawLaneDetails(mid: GeometryBatch, assets: WorldAssets, plan: GaliPlan, center: number): void {
  const stone = assets.material('#b9a886', 'stone');
  const wire = assets.material(palette.wire);
  const drain = assets.material('#2d302d');
  for (const lane of plan.lanes) {
    const mx = (lane.x1 + lane.x2) / 2;
    const mz = (lane.z1 + lane.z2) / 2;
    const length = Math.hypot(lane.x2 - lane.x1, lane.z2 - lane.z1);
    if (length < 0.1) continue;
    const yaw = Math.atan2(lane.x2 - lane.x1, lane.z2 - lane.z1);
    const cross = lane.id.startsWith('spine-') || Math.abs(mz - LANE_Z) < 0.01;
    if (lane.kind === 'bazaar' && lane.id.startsWith('spine-')) {
      marketStrand(mid, mx, groundAt(mx, mz), mz - center, lane.width, lane.id === 'spine-0-1');
    }
    if (cross || lane.kind === 'narrow' && !lane.deadEnd) {
      flagstones(mid, mx, groundAt(mx, mz), mz - center, yaw, lane.width, cross ? length : length - 3.4, lane.id);
    } else if (lane.kind === 'bazaar' || lane.kind === 'mouth' || lane.deadEnd) {
      mid.box(stone, mx, groundAt(mx, mz) + 0.012, mz - center, Math.max(0.4, lane.width), 0.025, length, yaw);
    }
    if (cross || lane.kind === 'bazaar' || lane.kind === 'narrow') mid.box(drain, mx + Math.cos(yaw) * (lane.width * 0.5 - 0.08), groundAt(mx, mz) + 0.03, mz - center - Math.sin(yaw) * (lane.width * 0.5 - 0.08), 0.08, 0.035, length * 0.86, yaw);
    if (lane.kind !== 'footpath') {
      const cableCount = cross || lane.kind === 'bazaar' || lane.kind === 'narrow' ? 2 : 1;
      for (let i = 0; i < cableCount; i++) {
        const along = -0.29 + i * 0.32 + (hash01(`${lane.id}:wire:${i}`) - 0.5) * 0.23;
        const h = groundAt(mx, mz) + 3.34 + i * 0.48 + hash01(`${lane.id}:height`) * 0.85;
        const end = (side: number, t: number, height: number) => new THREE.Vector3(
          mx + Math.sin(yaw) * length * t + Math.cos(yaw) * lane.width * side, height,
          mz - center + Math.cos(yaw) * length * t - Math.sin(yaw) * lane.width * side);
        drawSaggingLine(mid, wire, end(-0.78, along, h + 0.18), end(0.82, along + 0.22, h - 0.12), 0.18 + i * 0.035, 4);
      }
    }
  }
}

function drawLampNiche(mid: GeometryBatch, close: GeometryBatch, assets: WorldAssets, plan: GaliPlan, center: number): void {
  if (!plan.lamp) return;
  const lamp = plan.lamp;
  const n = normal(lamp.yaw);
  const t = tangent(lamp.yaw);
  const wall = assets.material('#6d4335', 'plaster');
  const marigold = assets.material('#d8922f');
  mid.box(wall, lamp.x - n.x * 0.05, lamp.y + 0.3, lamp.z - center - n.z * 0.05, 0.62, 0.72, 0.12, lamp.yaw);
  mid.add(assets.sphere, wall, lamp.x - n.x * 0.055, lamp.y + 0.66, lamp.z - center - n.z * 0.055, 0.31, 0.28, 0.08, lamp.yaw);
  mid.box(assets.material(palette.trim, 'stone'), lamp.x + n.x * 0.02, lamp.y - 0.035, lamp.z - center + n.z * 0.02, 0.75, 0.09, 0.34, lamp.yaw);
  mid.box(assets.material('#2c2925'), lamp.x + n.x * 0.025, lamp.y + 0.54, lamp.z - center + n.z * 0.025, 0.28, 0.26, 0.025, lamp.yaw);
  for (let i = 0; i < 7; i++) close.ball(marigold, lamp.x + n.x * 0.08 + t.x * (-0.26 + i * 0.085), lamp.y + 0.55 - Math.abs(i - 3) * 0.03, lamp.z - center + n.z * 0.08 + t.z * (-0.26 + i * 0.085), 0.04);
  for (const side of [-1, 1]) close.ball(assets.material('#b96a31'), lamp.x + n.x * 0.13 + t.x * side * 0.22, lamp.y + 0.015, lamp.z - center + n.z * 0.13 + t.z * side * 0.22, 0.055, 0.025, 0.055);
}

/**
 * The gali as it stands when its ghat loads: the house shells, and everything
 * a walker collides with or uses, which comes from the plan rather than from
 * meshes. The lanes' dressing waits for `buildGaliDetail`.
 */
export function buildGali(
  ghat: Ghat,
  root: THREE.Group,
  assets: WorldAssets,
  registerLampMaterial: (material: THREE.MeshStandardMaterial) => void,
): GaliBuildResult {
  const plan = galiPlan(ghat.index);
  const center = ghatCenter(ghat);
  const { paint, cuts } = galiFrontages(plan);
  const base = new GeometryBatch(assets);
  for (const house of plan.houses) drawShell(base, assets, house, center, paint.get(house) ?? house.color, cuts.get(house));
  const glow = assets.material('#ffc675', 'plain', true);
  registerLampMaterial(glow);
  base.finish(root);
  const places: PlaceDetail[] = plan.shops.slice(0, 3).map(shop => ({
    kind: 'shop',
    ghat: ghat.id,
    title: shop.title,
    text: shop.text,
    x: shop.x,
    z: shop.z,
  }));
  return { solids: [...plan.solids], places, doors: plan.doors };
}

/**
 * Windows, shops, wires, stairs, doors and the rest of a gali's dressing. From
 * the river none of it shows, so it is built only once someone comes near the
 * lanes or flies over them, and a ghat seen only from a boat never pays for it.
 */
export function buildGaliDetail(ghat: Ghat, architecture: THREE.Group, details: THREE.Group, assets: WorldAssets): void {
  const plan = galiPlan(ghat.index);
  const center = ghatCenter(ghat);
  const { fronts, facades } = galiFrontages(plan);
  const mid = new GeometryBatch(assets);
  const close = new GeometryBatch(assets);
  drawLaneDetails(mid, assets, plan, center);
  serviceLines(mid, fronts, center);
  for (const house of plan.houses) drawHouse(mid, close, assets, house, facades.get(house)!, center);
  drawFrontages(mid, close, fronts, new Set(plan.awnings.map(a => a.shopHouseId)), center);
  for (const balcony of plan.balconies) drawBalcony(mid, assets, balcony, center);
  for (const stair of plan.stairs) drawStair(mid, assets, stair, center);
  drawLampNiche(mid, close, assets, plan, center);
  for (const mesh of mid.finish(architecture)) if (mesh.material.transparent) mesh.castShadow = false;
  for (const mesh of close.finish(details)) if (mesh.material.transparent) mesh.castShadow = false;
}
