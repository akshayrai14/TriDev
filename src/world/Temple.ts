import * as THREE from 'three';
import type { GhatId } from '../data/ghats';
import type { ShrineDeity } from '../data/ghatProfiles';
import { GeometryBatch, WorldAssets } from './geometry';
import type { Solid } from './ghatMath';

export interface TempleSite {
  ghat: GhatId;
  name: string;
  deity: Exclude<ShrineDeity, 'none'>;
  x: number;
  y: number;
  z: number;
  entryX: number;
  scale: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function templeContains(site: TempleSite, x: number, y: number, z: number): boolean {
  return x > site.minX && x < site.maxX && z > site.minZ && z < site.maxZ && Math.abs(y - site.y) < 0.7;
}

export function buildTemple(
  assets: WorldAssets, base: GeometryBatch, detail: GeometryBatch,
  ghat: GhatId, x: number, y: number, z: number, center: number,
  color: string, deity: Exclude<ShrineDeity, 'none'>, scale = 1, pagoda = false,
): { site: TempleSite; solids: Solid[] } {
  const wall = assets.material(color, 'plaster');
  const stone = assets.material('#dbc9a5', 'stone');
  const floor = assets.material('#bcb092', 'stone');
  const brass = assets.material('#bc924d');
  const solids: Solid[] = [];
  const solidBox = (cx: number, cy: number, cz: number, width: number, height: number, depth: number) => {
    solids.push({
      minX: x + (cx - width / 2) * scale, maxX: x + (cx + width / 2) * scale,
      minY: y + cy * scale, maxY: y + (cy + height) * scale,
      minZ: center + z + (cz - depth / 2) * scale, maxZ: center + z + (cz + depth / 2) * scale,
    });
  };
  const box = (material: THREE.Material, cx: number, cy: number, cz: number, w: number, h: number, d: number) => {
    base.box(material, x + cx * scale, y + cy * scale, z + cz * scale, w * scale, h * scale, d * scale);
  };
  box(floor, 0, -0.07, 0, 4.7, 0.12, 4.95);
  box(wall, -2.2, 1.43, 0, 0.28, 2.86, 4.8);
  solidBox(-2.2, 0, 0, 0.28, 2.86, 4.8);
  for (const side of [-1, 1]) {
    box(wall, 0, 1.43, side * 2.27, 4.4, 2.86, 0.26);
    solidBox(0, 0, side * 2.27, 4.4, 2.86, 0.26);
    box(wall, 2.16, 1.43, side * 1.57, 0.28, 2.86, 1.41);
    solidBox(2.16, 0, side * 1.57, 0.28, 2.86, 1.41);
    detail.cylinder(stone, x + 2.4 * scale, y + 1.35 * scale, z + side * 1.83 * scale, 0.105 * scale, 2.7 * scale);
  }
  box(wall, 2.16, 2.73, 0, 0.28, 0.26, 1.74);
  solidBox(2.16, 2.6, 0, 0.28, 0.26, 1.74);
  box(stone, 0, 2.94, 0, 4.78, 0.20, 5.0);
  solidBox(0, 2.84, 0, 4.78, 0.20, 5);
  detail.add(assets.arch(1.70 * scale, 2.6 * scale, true), stone, x + 2.31 * scale, y, z, 1, 1, 1, Math.PI / 2);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) detail.box(stone, x + 2.33 * scale, y + (0.36 + i * 0.58) * scale,
      z + side * 1.65 * scale, 0.08 * scale, 0.075 * scale, 1.1 * scale);
    for (const height of [0.15, 2.44]) {
      detail.box(stone, x, y + height * scale, z + side * 2.12 * scale, 4.25 * scale, 0.07 * scale, 0.07 * scale);
    }
    for (let i = 0; i < 3; i++) {
      const nicheZ = z + side * 2.10 * scale;
      const nicheX = x + (0.75 - i * 0.83) * scale;
      detail.box(assets.material('#8b7860'), nicheX, y + 1.5 * scale, nicheZ, 0.31 * scale, 0.43 * scale, 0.024 * scale);
      detail.box(stone, nicheX, y + 1.29 * scale, nicheZ - side * 0.04 * scale, 0.42 * scale, 0.05 * scale, 0.13 * scale);
      detail.ball(brass, nicheX, y + 1.35 * scale, nicheZ - side * 0.08 * scale, 0.055 * scale, 0.028 * scale, 0.044 * scale);
      detail.ball(assets.material('#ffbe60', 'plain', true), nicheX, y + 1.40 * scale, nicheZ - side * 0.08 * scale,
        0.013 * scale, 0.047 * scale, 0.013 * scale);
    }
    for (const height of [0.22, 2.56]) detail.cylinder(stone, x + 2.4 * scale, y + height * scale,
      z + side * 1.83 * scale, 0.18 * scale, 0.14 * scale);
    for (let petal = 0; petal < 8; petal++) {
      const angle = petal * Math.PI / 4;
      detail.ball(stone, x + 2.33 * scale, y + (2.12 + Math.cos(angle) * 0.19) * scale,
        z + (side * 1.54 + Math.sin(angle) * 0.19) * scale, 0.032 * scale, 0.075 * scale, 0.075 * scale);
    }
  }
  if (!pagoda) {
    const tower = new THREE.LatheGeometry([
      new THREE.Vector2(1.43, 0), new THREE.Vector2(1.27, 0.75),
      new THREE.Vector2(1.06, 1.56), new THREE.Vector2(0.78, 2.3),
      new THREE.Vector2(0.43, 2.94), new THREE.Vector2(0.22, 3.22),
    ], 20);
    base.add(tower, wall, x, y + 3.04 * scale, z, scale);
    tower.dispose();
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      detail.line(stone,
        new THREE.Vector3(x + Math.cos(angle) * 1.34 * scale, y + 3.18 * scale, z + Math.sin(angle) * 1.34 * scale),
        new THREE.Vector3(x + Math.cos(angle) * 0.29 * scale, y + 6.1 * scale, z + Math.sin(angle) * 0.29 * scale), 0.038 * scale);
    }
    base.cylinder(stone, x, y + 6.32 * scale, z, 0.47 * scale, 0.18 * scale);
    base.ball(brass, x, y + 6.6 * scale, z, 0.18 * scale, 0.24 * scale, 0.18 * scale);
    detail.cylinder(brass, x, y + 7.15 * scale, z, 0.024 * scale, 0.80 * scale);
    const flag = new THREE.BufferGeometry();
    flag.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.43, 0, 0.70, -0.16, 0.12], 3));
    flag.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0.5], 2));
    flag.computeVertexNormals();
    const saffron = assets.material('#c57c35');
    saffron.side = THREE.DoubleSide;
    detail.add(flag, saffron, x, y + 7.45 * scale, z, scale);
    flag.dispose();
  }

  detail.line(brass, new THREE.Vector3(x + 1.7 * scale, y + 2.84 * scale, z),
    new THREE.Vector3(x + 1.7 * scale, y + 2.47 * scale, z), 0.012 * scale);
  const bell = new THREE.LatheGeometry([
    new THREE.Vector2(0.018, 0.16), new THREE.Vector2(0.072, 0.11),
    new THREE.Vector2(0.09, -0.03), new THREE.Vector2(0.17, -0.12),
    new THREE.Vector2(0.15, -0.12), new THREE.Vector2(0.07, 0.07),
  ], 16);
  detail.add(bell, brass, x + 1.7 * scale, y + 2.40 * scale, z, scale);
  bell.dispose();
  detail.ball(brass, x + 1.7 * scale, y + 2.26 * scale, z, 0.029 * scale);

  const altarX = x - 1.22 * scale;
  detail.box(stone, altarX, y + 0.20 * scale, z, 1.0 * scale, 0.4 * scale, 1.38 * scale);
  solidBox(-1.22, 0, 0, 1.08, 1.7, 1.46);
  placeIdol(detail, deity, altarX, y + 0.40 * scale, z, scale, Math.PI / 2);
  for (const side of [-1, 1]) {
    detail.cylinder(brass, altarX + 0.20 * scale, y + 0.49 * scale, z + side * 0.66 * scale, 0.1 * scale, 0.04 * scale);
    detail.ball(assets.material('#ffc967', 'plain', true), altarX + 0.20 * scale, y + 0.57 * scale, z + side * 0.66 * scale, 0.027 * scale, 0.07 * scale, 0.027 * scale);
    for (let i = 0; i < 9; i++) detail.ball(assets.material(i % 2 ? '#d99436' : '#dcb150'),
      altarX + 0.05 * scale, y + (0.6 + i * 0.095) * scale, z + side * (0.57 - i * 0.012) * scale, 0.055 * scale);
  }
  const copper = assets.material('#b37c48');
  detail.ball(copper, altarX + 0.21 * scale, y + 0.54 * scale, z - 0.45 * scale, 0.09 * scale, 0.13 * scale, 0.09 * scale);
  detail.cylinder(copper, altarX + 0.21 * scale, y + 0.67 * scale, z - 0.45 * scale, 0.055 * scale, 0.055 * scale);
  detail.cylinder(brass, altarX + 0.37 * scale, y + 0.425 * scale, z + 0.25 * scale, 0.19 * scale, 0.02 * scale);
  for (let i = 0; i < 5; i++) detail.ball(assets.material(i % 2 ? '#d1a349' : '#9a7346'),
    altarX + (0.3 + Math.sin(i * 2.4) * 0.10) * scale, y + 0.47 * scale, z + (0.23 + Math.cos(i * 2.4) * 0.10) * scale, 0.044 * scale);
  for (let i = 0; i < 3; i++) detail.line(assets.material('#554c3c'),
    new THREE.Vector3(altarX + 0.28 * scale, y + 0.42 * scale, z + 0.48 * scale),
    new THREE.Vector3(altarX + (0.28 + i * 0.013) * scale, y + 0.72 * scale, z + (0.48 + i * 0.009) * scale), 0.004 * scale);
  detail.box(assets.material('#ad6f52'), x + 0.55 * scale, y + 0.008, z, 1.15 * scale, 0.012, 0.72 * scale);
  const names: Record<Exclude<ShrineDeity, 'none'>, string> = {
    shiva: 'Shiva shrine', vishnu: 'Vishnu shrine', devi: 'Devi shrine', hanuman: 'Hanuman shrine', ganesha: 'Ganesha shrine', jain: 'Jain shrine',
  };
  return {
    site: {
      ghat, name: names[deity], deity, x, y, z: center + z, scale, entryX: x + 2.36 * scale,
      minX: x - 2.05 * scale, maxX: x + 2.2 * scale,
      minZ: center + z - 2.1 * scale, maxZ: center + z + 2.1 * scale,
    }, solids,
  };
}

export function placeIdol(batch: GeometryBatch, deity: TempleSite['deity'], x: number, y: number, z: number, scale: number, yaw = 0): void {
  const { assets } = batch;
  const meshes = assets.sharedModel(`idol:${deity}`, () => {
    const idol = new GeometryBatch(assets);
    buildIdol(assets, idol, deity);
    return idol.finish(new THREE.Group(), false);
  });
  for (const mesh of meshes) batch.add(mesh.geometry, mesh.material, x, y, z, scale, scale, scale, yaw);
}

function buildIdol(assets: WorldAssets, batch: GeometryBatch, deity: Exclude<ShrineDeity, 'none'>): void {
  const brass = assets.material('#bda15d');
  const stone = assets.material(deity === 'jain' ? '#e4dcc5' : '#79674d');
  if (deity === 'shiva') {
    const dark = assets.material('#444640');
    batch.ball(dark, 0, 0.045, 0, 0.43, 0.075, 0.36);
    batch.box(dark, 0.38, 0.07, 0, 0.39, 0.08, 0.16);
    batch.cylinder(dark, 0, 0.26, 0, 0.19, 0.45);
    batch.ball(dark, 0, 0.48, 0, 0.19, 0.16, 0.19);
    for (let i = 0; i < 3; i++) batch.box(assets.material('#ded6bb'), 0, 0.34 + i * 0.048, 0.186, 0.25, 0.023, 0.013);
    batch.ball(assets.material('#b25d3d'), 0, 0.39, 0.203, 0.028, 0.038, 0.009);
  } else {
    const cloth = assets.material(deity === 'devi' ? '#a9503c' : deity === 'hanuman' ? '#c27c3b' : deity === 'jain' ? '#d8d1bb' : '#b6a357');
    batch.ball(cloth, 0, 0.21, 0, 0.29, 0.20, 0.24);
    batch.ball(cloth, 0, 0.52, 0, 0.19, 0.31, 0.14);
    batch.ball(stone, 0, 0.92, 0.012, 0.12, 0.16, 0.11);
    batch.ball(stone, 0, 0.87, 0.106, deity === 'hanuman' ? 0.10 : 0.019, 0.043, 0.036);
    for (const side of [-1, 1]) {
      batch.line(stone, new THREE.Vector3(side * 0.17, 0.68, 0), new THREE.Vector3(side * 0.31, 0.42, 0.1), 0.05);
      batch.line(stone, new THREE.Vector3(side * 0.31, 0.42, 0.1), new THREE.Vector3(side * 0.12, 0.33, 0.22), 0.037);
      batch.ball(assets.material('#574b3d'), side * 0.043, 0.94, 0.105, 0.013, 0.009, 0.008);
      if (deity === 'vishnu' || deity === 'devi') {
        batch.line(brass, new THREE.Vector3(side * 0.14, 0.7, -0.035), new THREE.Vector3(side * 0.38, 0.81, 0.05), 0.034);
        batch.ball(brass, side * 0.40, 0.87, 0.05, 0.055, 0.10, 0.05);
      }
    }
    if (deity !== 'jain') batch.add(assets.cone, brass, 0, 1.11, 0, 0.115, 0.22, 0.115);
    if (deity === 'ganesha') {
      for (const side of [-1, 1]) batch.ball(brass, side * 0.14, 0.93, 0, 0.095, 0.13, 0.035);
      const trunk = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.92, 0.10), new THREE.Vector3(0.01, 0.77, 0.17),
        new THREE.Vector3(-0.08, 0.69, 0.19), new THREE.Vector3(-0.12, 0.76, 0.17),
      ]), 12, 0.035, 7, false);
      batch.add(trunk, brass, 0, 0, 0);
      trunk.dispose();
    }
    if (deity === 'hanuman') {
      const tail = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.1, 0.22, -0.12), new THREE.Vector3(0.37, 0.41, -0.10),
        new THREE.Vector3(0.40, 0.92, -0.08), new THREE.Vector3(0.26, 1.12, -0.03),
      ]), 14, 0.023, 6, false);
      batch.add(tail, stone, 0, 0, 0);
      tail.dispose();
      batch.cylinder(brass, -0.39, 0.34, 0.12, 0.025, 0.58);
      batch.ball(brass, -0.39, 0.65, 0.12, 0.10);
    }
    batch.add(assets.ring, brass, 0, 0.88, -0.13, 0.34, 0.43, 0.34);
  }
}
