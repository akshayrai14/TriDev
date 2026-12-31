import * as THREE from 'three';
import type { GeometryBatch, WorldAssets } from './geometry';
import type { GaliFacade } from './galiMath';
import { along, FABRICS, hash01, hashString, pick, SHUTTERS, type Bay, type Frontage } from './galiFrontages';
import {
  galiPaintedSignGeometry, galiPaintedSignIndex, galiPaintedSignMaterial, galiSignGeometry, galiSignIndex, galiSignMaterial,
  marketSign, shelfGeometry, stockForSign, type Stock,
} from './galiSigns';

/** Local x follows the shop window, +z faces the customer. Negative z stays inside the shell. */
class Panel {
  readonly a: WorldAssets;
  readonly yaw: number;
  private readonly sin: number;
  private readonly cos: number;
  private readonly z: number;

  constructor(readonly batch: GeometryBatch, readonly face: GaliFacade, private y: number, center: number) {
    this.a = batch.assets;
    this.yaw = face.yaw;
    this.sin = Math.sin(face.yaw);
    this.cos = Math.cos(face.yaw);
    this.z = face.z - center;
  }

  point(u: number, h: number, out: number) {
    return new THREE.Vector3(this.face.x + u * this.cos + out * this.sin, this.y + h, this.z - u * this.sin + out * this.cos);
  }

  add(shape: THREE.BufferGeometry, mat: THREE.Material, u: number, h: number, out: number,
    w = 1, height = w, depth = w, turn = 0, roll = 0): void {
    this.batch.add(shape, mat, this.face.x + u * this.cos + out * this.sin, this.y + h,
      this.z - u * this.sin + out * this.cos, w, height, depth, this.yaw + turn, 0, roll);
  }

  box(mat: THREE.Material, u: number, h: number, out: number, w: number, height: number, depth: number, turn = 0, roll = 0): void {
    this.add(this.a.box, mat, u, h, out, w, height, depth, turn, roll);
  }

  board(geometry: THREE.BufferGeometry, u: number, h: number, out: number, turn = 0): void {
    this.add(geometry, galiSignMaterial(this.a), u, h, out, 1, 1, 1, turn);
    geometry.dispose();
  }
}

const glowCache = new WeakMap<WorldAssets, { halo: THREE.BufferGeometry; mat: THREE.MeshBasicMaterial }>();

/** One additive batch for pendant halos and light falling on the paving; no per-stall point lights. */
function shopGlow(assets: WorldAssets) {
  const cached = glowCache.get(assets);
  if (cached) return cached;
  const halo = assets.own(new THREE.RingGeometry(0, 1, 12, 4));
  const p = halo.attributes.position;
  const rgba: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const radius = Math.min(1, Math.hypot(p.getX(i), p.getY(i)));
    rgba.push(1, 0.54, 0.16, 0.36 * (1 - radius) ** 2);
  }
  halo.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true,
  });
  assets.materials.add(mat);
  const light = { halo, mat };
  glowCache.set(assets, light);
  return light;
}

function vendor(p: Panel, seed: string, center: number, out: number): void {
  const a = p.a;
  const skin = a.material(pick(['#ad7046', '#90573d', '#be855b'], seed));
  const cloth = a.material(pick(['#f3dcb6', '#65ada6', '#df9e45', '#f4ede0'], seed));
  const dark = a.material('#302726');
  p.add(a.cylinder, cloth, center, 1.13, out, 0.19, 0.65, 0.15);
  p.add(a.sphere, cloth, center, 1.43, out, 0.236, 0.09, 0.15);
  p.add(a.cylinder, skin, center, 1.51, out, 0.068, 0.13, 0.068);
  p.add(a.sphere, skin, center, 1.67, out, 0.128, 0.168, 0.128);
  p.add(a.sphere, dark, center, 1.76, out - 0.025, 0.14, 0.106, 0.137);
  p.box(a.material(pick(FABRICS, seed)), center + 0.11, 1.26, out + 0.13, 0.107, 0.48, 0.04, 0, -0.08);
  for (const s of [-1, 1]) {
    p.add(a.cylinder, cloth, center + s * 0.19, 1.29, out, 0.072, 0.285, 0.072);
    p.batch.beam(skin, p.point(center + s * 0.19, 1.16, out), p.point(center + s * 0.14, 1.03, out + 0.22), 0.09, 0.09);
    p.box(dark, center + s * 0.051, 1.68, out + 0.12, 0.025, 0.014, 0.01);
  }
  p.box(dark, center, 1.61, out + 0.122, 0.063, 0.013, 0.01);
}

function merchandise(p: Panel, stock: Stock, seed: string, cx: number, width: number, y: number, out: number): void {
  const a = p.a, gold = a.material('#efb647'), clay = a.material('#c66b3a');
  const pale = a.material('#ffe6a2'), steel = a.material('#b2bdb3');
  const dye = (i: number) => a.material(FABRICS[(hashString(seed) + i) % FABRICS.length]);
  const across = (i: number, n: number) => cx + width * ((i + 0.5) / n - 0.5);
  const columns = Math.max(2, Math.round(width / 0.34));
  if (stock === 'silk' || stock === 'books' || stock === 'lodge') {
    for (let i = 0; i < columns; i++) {
      const count = 2 + (hashString(seed) + i * 3) % 4;
      for (let j = 0; j < count; j++) p.box(dye(i + j), across(i, columns), y + j * 0.053 + 0.027,
        out + Math.cos(i + j) * 0.022, width / columns * 0.88, 0.052, 0.21, 0.09 * Math.sin(i * j));
    }
    if (stock === 'silk') {
      const n = Math.max(1, Math.round(width * 1.35));
      for (let i = 0; i < n; i++) {
        const x = cx - width * 0.5 + (i + 0.45) * 0.21;
        const h = 0.66 + 0.11 * (i % 3);
        p.box(dye(i + 2), x, 2.17 - h / 2, out - 0.04, 0.20, h, 0.044);
        for (const hem of [0.04, 0.11]) p.box(gold, x, 2.17 - h + hem, out - 0.014, 0.2, 0.029, 0.008);
      }
    }
  } else if (stock === 'brass' || stock === 'cups') {
    for (let i = 0; i < columns; i++) {
      const x = across(i, columns);
      if (stock === 'cups' && i) {
        for (const dx of [-0.058, 0.058]) {
          p.add(a.cylinder, clay, x + dx, y + 0.055, out, 0.046, 0.11, 0.046);
          p.add(a.cylinder, a.material('#68371e'), x + dx, y + 0.11, out, 0.037, 0.005, 0.037);
        }
      } else {
        const pot = i % 2 ? a.material('#d88148') : gold;
        p.add(a.sphere, pot, x, y + 0.118, out, 0.128, 0.123, 0.128);
        p.add(a.cylinder, pot, x, y + 0.234, out, 0.066, 0.085, 0.066);
        p.add(a.cylinder, pale, x, y + 0.28, out, 0.086, 0.014, 0.086);
      }
    }
  } else if (stock === 'tins') {
    const n = Math.floor(width / 0.15);
    for (let i = 0; i < n; i++) {
      const x = across(i, n), h = 0.18 + (i % 3) * 0.039;
      p.add(a.cylinder, dye(i), x, y + h / 2, out, 0.065, h, 0.065);
      p.add(a.cylinder, pale, x, y + h, out, 0.069, 0.023, 0.069);
      p.box(pale, x, y + h * 0.55, out + 0.064, 0.069, 0.047, 0.008);
    }
  } else {
    const flower = stock === 'flowers';
    for (let i = 0; i < columns; i++) {
      const x = across(i, columns);
      p.box(flower ? a.material('#62823d') : steel, x, y + 0.037, out, width / columns * 0.95, 0.058, 0.26);
      for (let j = 0; j < 7; j++) {
        const t = j * Math.PI / 3, r = j < 6 ? 0.079 : 0;
        p.add(a.pebble, i % 2 ? gold : flower ? a.material('#e14621') : pale, x + Math.sin(t) * r,
          y + (j === 6 ? 0.14 : 0.1), out + Math.cos(t) * r, 0.05, 0.047, 0.05);
      }
    }
    if (flower) {
      for (let i = 0; i < 3; i++) for (let j = 0; j < 8 + i; j++) {
        const x = cx + (i === 1 ? -1 : 1) * width * 0.43 - (i === 2 ? 0.1 : 0);
        p.add(a.pebble, j % 3 ? a.material('#f99d12') : a.material('#cb3220'), x,
          2.16 - j * 0.071, out, 0.047, 0.053, 0.047, j);
      }
    }
  }
}

function signage(p: Panel, sign: number, width: number, h: number, out: number, project: boolean): void {
  const timber = p.a.material('#603726', 'wood');
  const w = Math.min(2.65, width - 0.04), height = Math.min(0.59, w * 0.48);
  p.box(timber, 0, h, out, w + 0.04, height + 0.04, 0.10);
  p.board(galiSignGeometry(sign, w, height), 0, h, out + 0.056);
  if (!project) return;
  const edge = width / 2 - 0.09;
  const metal = p.a.material('#34332f');
  p.box(metal, edge, 2.99, 0.56, 0.045, 0.05, 1.1);
  p.box(metal, edge, 2.71, 0.69, 0.062, 0.50, 0.85);
  for (const side of [-1, 1]) p.board(galiSignGeometry(sign, 0.81, 0.46), edge + side * 0.037, 2.71, 0.69, side * Math.PI / 2);
}

function awning(p: Panel, seed: string, width: number, planned: boolean): void {
  const a = p.a;
  const cloth = a.material(pick(['#c04428', '#107e7b', '#d68f27', '#884454', '#387155', '#486c87'], seed));
  const trim = a.material('#f8dea4'), frame = a.material('#4b3c32');
  const slope = 0.12 + 0.13 * hash01(`${seed}:tilt`);
  const depth = planned ? 0.75 : 0.55 + 0.36 * hash01(`${seed}:shade`);
  const height = planned ? 1.97 : 2.32, lip = height - Math.sin(slope) * depth / 2;
  const offset = planned ? 0.335 : depth / 2 - 0.03;
  const tip = offset + Math.cos(slope) * depth / 2;
  const n = Math.max(3, Math.round(width / 0.24));
  const striped = hash01(`${seed}:stripe`) > 0.63;
  if (!striped) p.box(cloth, 0, height, offset, depth, 0.05, width, -Math.PI / 2, -slope);
  for (let i = 0; i < n; i++) {
    const u = width * ((i + 0.5) / n - 0.5), mat = i % 2 ? trim : cloth;
    if (striped) p.box(mat, u, height, offset, depth, 0.05, width / n, -Math.PI / 2, -slope);
    p.box(striped ? mat : cloth, u, lip - 0.047, tip, width / n, 0.125 + 0.024 * Math.sin(i * 1.23), 0.026);
  }
  p.box(trim, 0, lip - 0.087, tip + 0.015, width, 0.017, 0.008);
  for (const s of [-1, 1]) {
    const u = s * (width / 2 - 0.05);
    p.batch.beam(frame, p.point(u, height + 0.35, 0), p.point(u, lip, tip), 0.028, 0.028);
  }
}

function shop(mid: Panel, close: Panel, bay: Bay, recess: number, canopy: boolean): void {
  const a = mid.a, { width, seed } = bay;
  const sign = bay.shop ? galiSignIndex(bay.shop.sign) : marketSign(hashString(seed), width);
  const stock = stockForSign(sign);
  const painted = a.material(pick(SHUTTERS, seed), 'wood');
  const wood = a.material('#703d26', 'wood'), dark = a.material('#392219', 'wood');
  const stone = a.material('#dec7a4', 'stone');
  const lamp = a.material('#ffc675', 'plain', true);
  const wide = width > 2.4, road = mid.face.kind === 'footpath';
  const reveal = 0.015;
  const back = -recess + 0.023;
  const h = 0.74 + 0.19 * hash01(`${seed}:sill`);
  const opening = width - 0.14;
  const panels = Math.max(1, Math.round(opening / 1.12));
  mid.box(dark, 0, 1.29, back - 0.018, width, 2.10, 0.028);
  for (let i = 0; i < panels; i++) {
    const x = opening * ((i + 0.5) / panels - 0.5);
    mid.board(shelfGeometry(stock, i + (hashString(seed) & 1), opening / panels, 1.62), x, 1.43, back);
    if (i) mid.box(wood, x - opening / (2 * panels), 1.41, back + 0.045, 0.054, 1.73, 0.084);
  }
  for (let i = 1; i <= 3; i++) mid.box(wood, 0, 0.62 + i * 0.405, back + 0.055, opening, 0.038, 0.12);
  for (const side of [-1, 1]) {
    const edge = side * (width / 2 - 0.039);
    mid.box(painted, edge, 1.27, reveal - recess / 2, 0.078, 2.12, recess + 0.11);
    close.box(wood, edge, 1.26, reveal + 0.06, 0.046, 2.06, 0.026);
    if (wide) {
      mid.box(stone, edge, 1.28, 0.04, 0.16, 2.20, 0.21);
      for (const y of [0.33, 2.18]) mid.box(stone, edge, y, 0.04, 0.23, 0.13, 0.25);
    }
  }
  mid.box(dark, 0, 2.30, -recess / 2, width, 0.10, recess + 0.16);
  mid.box(painted, 0, 2.22, 0.078, width, 0.135, 0.105);
  const reach = bay.shop ? 0.69 : 0.16;
  const counter = Math.min(opening, bay.shop ? 1.56 : wide ? width * 0.69 : opening);
  const cx = wide && !bay.shop ? -width * 0.087 : 0;
  mid.box(painted, wide ? -opening * 0.12 : 0, h / 2 + 0.1, -0.055, wide ? opening * 0.76 : opening, h - 0.2, 0.26);
  mid.box(wood, cx, h / 2 + 0.075, reach - 0.19, counter, h - 0.15, 0.31);
  mid.box(stock === 'sweets' || stock === 'cups' ? stone : dark, cx, h - 0.04, reach - 0.19, counter + 0.04, 0.08, 0.40);
  close.box(a.material('#c18349'), cx, h - 0.145, reach - 0.026, counter, 0.026, 0.02);
  if (bay.shop) mid.box(stone, 0, 0.095, 0.36, Math.min(1.6, width), 0.19, 0.72);
  if (wide) {
    const x = width * 0.35;
    for (let i = 0; i < 3; i++) close.box(stone, x, 0.29 + 0.14 * i, -0.075 - i * 0.1, width * 0.21, 0.13, 0.45 - 0.12 * i);
  }
  const shade = canopy || !bay.shop && hash01(`${seed}:canvas`) > 0.28;
  if (shade) awning(mid, seed, canopy ? 1.75 : width, canopy);
  signage(mid, sign, width, canopy ? 2.47 : 2.69, 0.112, !canopy && width > 1.55 && hash01(`${seed}:blade`) < (road ? 0.64 : 0.30));

  const light = shopGlow(a);
  const drop = canopy ? 1.88 : 2.05, lampX = width * 0.23, lampZ = recess ? -0.08 : 0.128;
  mid.box(dark, lampX, (drop + 2.24) / 2, lampZ, 0.021, 2.24 - drop, 0.021);
  mid.add(a.cone, painted, lampX, drop + 0.081, lampZ, 0.115, 0.12, 0.115);
  mid.add(a.sphere, lamp, lampX, drop, lampZ, 0.061, 0.079, 0.061);
  if (wide || road) mid.box(lamp, 0, 2.12, back + 0.13, opening * 0.81, 0.036, 0.035);
  close.add(light.halo, light.mat, lampX, drop, lampZ + 0.084, 0.39, 0.44, 1);
  const pool = close.point(cx, 0.038, reach + 0.07);
  close.batch.add(light.halo, light.mat, pool.x, pool.y, pool.z, road ? 0.97 : width * 0.65, road ? width * 0.58 : 0.60, 1, 0, -Math.PI / 2);
  if ((bay.shop || width > 1.5) && (recess > 0.55 || bay.shop)) {
    const out = bay.shop ? 0.076 : -0.38;
    vendor(close, seed, Math.min(0.48, opening * 0.22), out);
  }
  merchandise(close, stock, seed, cx, Math.max(0.32, counter - 0.08), h, reach - 0.16);
}

function entrance(mid: Panel, close: Panel, seed: string, active: boolean): void {
  const a = mid.a;
  const trim = a.material(pick(['#f5dfad', '#be8360', '#ece3d3'], seed), 'stone');
  const paint = a.material(pick(SHUTTERS, seed), 'wood'), dark = a.material('#2e241d');
  const brass = a.material('#d5a03e');
  const arched = active || hash01(`${seed}:arch`) > 0.57;
  const width = Math.min(mid.face.length - 0.04, 1.14);
  if (arched) {
    mid.add(a.arch(1, 2.12, false), dark, 0, 0.155, 0.068, width, 1, 1);
    mid.add(a.arch(1.16, 2.23, true), trim, 0, 0.135, 0.025, width / 1.16, 1, 0.91);
    for (let j = -2; j <= 2; j++) close.box(brass, j * 0.13, 1.94, 0.12, 0.019, 0.31, 0.018);
  } else {
    mid.box(trim, 0, 1.18, 0.06, width, 2.04, 0.12);
    mid.box(dark, 0, 1.13, 0.125, width - 0.14, 1.92, 0.06);
    mid.box(trim, 0, 2.23, 0.18, width, 0.1, 0.37);
  }
  const out = arched ? 0.128 : 0.172;
  for (const s of [-1, 1]) {
    const u = s * width * 0.19;
    mid.box(paint, u, 1.0, out, width * 0.37, 1.55, 0.055);
    for (const y of [0.43, 1.07, 1.63]) close.box(paint, u, y, out + 0.047, width * 0.37, 0.079, 0.046);
    close.box(dark, s * 0.046, 1.02, out + 0.075, 0.048, 0.17, 0.022);
    close.add(a.ring, brass, s * 0.046, 1.04, out + 0.1, 0.038, 0.052, 0.045);
  }
  const tread = a.material(active ? '#a4432e' : '#b39a79', 'stone');
  mid.box(tread, 0, 0.085, 0.13, width, 0.17, 0.26);
  mid.box(trim, 0, 0.201, 0.083, width - 0.018, 0.063, 0.17);
  if (active) {
    close.add(a.sphere, a.material('#ffc675', 'plain', true), 0, 1.97, 0.205, 0.057, 0.076, 0.052);
    close.box(brass, 0, 2.07, 0.19, 0.15, 0.05, 0.13);
  }
}

/** Wall-side shopkeeper's roadster, wholly within the plinth margin; not a rideable spawn. */
function cycle(p: Panel, seed: string): void {
  const a = p.a, tire = a.material('#242827'), chrome = a.material('#abaea6');
  const frame = a.material(pick(['#245049', '#9d4225', '#203749'], seed));
  const joint = (x: number, y: number) => p.point(x, y, 0.213 - y * 0.065);
  const tube = (x: number, y: number, u: number, v: number, w = 0.027, mat = frame) =>
    p.batch.beam(mat, joint(x, y), joint(u, v), w, w);
  for (const x of [-0.495, 0.495]) {
    p.add(a.ring, tire, x, 0.344, 0.19, 0.302, 0.302, 0.29);
    for (let i = 0; i < 6; i++) {
      const dx = 0.292 * Math.cos(i * Math.PI / 6), dy = 0.292 * Math.sin(i * Math.PI / 6);
      tube(x - dx, 0.344 - dy, x + dx, 0.344 + dy, 0.006, chrome);
    }
  }
  tube(-0.495, 0.344, -0.17, 0.814);
  tube(-0.495, 0.344, -0.07, 0.328);
  tube(-0.07, 0.328, -0.188, 0.914);
  tube(-0.17, 0.814, 0.355, 0.827);
  tube(-0.07, 0.328, 0.373, 0.742);
  tube(0.495, 0.344, 0.323, 0.996);
  tube(0.323, 0.996, 0.215, 1.04, 0.022, chrome);
  tube(-0.7, 0.712, -0.19, 0.712, 0.034, chrome);
  tube(-0.495, 0.344, -0.615, 0.712, 0.016);
  p.box(tire, -0.179, 0.931, 0.16, 0.24, 0.072, 0.102);
  p.box(tire, 0.21, 1.04, 0.158, 0.035, 0.034, 0.21);
  p.add(a.ring, chrome, -0.07, 0.328, 0.223, 0.092, 0.092, 0.105);
  p.box(tire, -0.153, 0.25, 0.226, 0.074, 0.024, 0.08);
}

function wall(mid: Panel, close: Panel, front: Frontage): void {
  const { seed, portal, house } = front, { face, a } = mid;
  const w = face.length;
  const dado = hash01(`${seed}:band`) > 0.23;
  const height = 0.65 + 0.52 * hash01(`${seed}:height`);
  if (dado) {
    const paint = a.material(pick(['#b36537', '#247770', '#a14736', '#bc853e', '#34647c'], seed), 'plaster');
    mid.box(paint, 0, height / 2, 0.029, w, height, 0.026);
    close.box(a.material('#fbe2b5'), 0, height - 0.059, 0.045, w, 0.03, 0.012);
  }
  if (hash01(`${seed}:wear`) > 0.27) {
    const wear = galiPaintedSignGeometry(hashString(seed) % 8, Math.min(w, 3.4), 2.35, false, true);
    mid.add(wear, galiPaintedSignMaterial(a), 0, 1.38, 0.052);
    wear.dispose();
  }
  if (portal === 'door' || portal === 'gate') {
    entrance(mid, close, seed, portal === 'door');
    if (front.sign) signage(mid, galiSignIndex(front.sign), Math.min(w, 1.93), 2.72, 0.122, false);
  } else if (portal === 'shutter') {
    const span = Math.min(2.8, w - 0.15);
    mid.box(a.material('#362e26'), 0, 1.19, 0.052, span, 2.22, 0.095);
    mid.box(a.material(pick(SHUTTERS, seed)), 0, 1.18, 0.106, span - 0.15, 2.04, 0.055);
    for (let i = 0; i < 16; i++) close.box(a.material('#474e46'), 0, 0.34 + i * 0.12, 0.138, span - 0.15, 0.017, 0.018);
    close.box(a.material('#cb9637'), 0, 0.32, 0.16, 0.094, 0.117, 0.067);
  } else {
    if (portal === 'cycle') cycle(close, seed);
    const mural = !portal && w >= 2.55 && (house.id.startsWith('g0-') || face.kind === 'bazaar' && hash01(seed) > 0.69);
    if (mural || hash01(`${seed}:bill`) > 0.44) {
      const width = mural ? 1.62 : Math.min(0.92, w - 0.04);
      const sign = galiPaintedSignGeometry(mural ? hashString(seed) % 4 : galiPaintedSignIndex(seed),
        width, mural ? width : 0.5, mural);
      const x = mural ? 0 : (hash01(`${seed}:billx`) - 0.5) * (w - width);
      mid.add(sign, galiPaintedSignMaterial(a), x, mural ? 1.83 : 1.68, 0.063);
      sign.dispose();
    }
  }
}

export function drawFrontages(mid: GeometryBatch, close: GeometryBatch, fronts: Frontage[], awnings: Set<string>, center: number): void {
  for (const front of fronts) {
    const { house, spare, face, recess, shrine } = front;
    if (shrine) {
      const p = new Panel(mid, face, house.baseY, center);
      const ochre = p.a.material('#a63b24', 'plaster'), cream = p.a.material('#f1d89f', 'stone');
      for (const s of [-1, 1]) {
        p.box(ochre, s * (shrine / 2 - 0.11), 1.26, 0.042, 0.22, 2.52, 0.11);
        p.box(cream, s * (shrine / 2 - 0.11), 2.35, 0.066, 0.32, 0.16, 0.17);
      }
      p.box(ochre, 0, 2.55, 0.05, shrine, 0.24, 0.17);
      p.box(cream, 0, 2.72, 0.1, shrine + 0.14, 0.11, 0.3);
    }
    if (spare) wall(new Panel(mid, spare, house.baseY, center), new Panel(close, spare, house.baseY, center), front);
    for (const bay of front.bays) {
      const opening = along(face, bay.offset, bay.width);
      shop(new Panel(mid, opening, house.baseY, center), new Panel(close, opening, house.baseY, center),
        bay, recess, !!bay.shop && awnings.has(house.id));
    }
  }
}
