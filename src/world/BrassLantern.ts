import * as THREE from 'three';
import type { GhatId } from '../data/ghats';
import { createShipInBottle } from './Galleon';
import { GeometryBatch, trunkRadius, type WorldAssets } from './geometry';
import { CLOISTER_POSTS, LANTERN_LOCALS, LANTERN_MANDIR, LANTERN_SHOP, MANDIR_COURT, type LanternBlock } from './galiMath';
import { CITY_LEVEL } from './ghatMath';
import { BOTTLES, COUNTER, MANDIR, SHOP, type Bottle } from './relics';
import { hairCap, hairLock, StoryFace } from './StoryFace';
import { placeIdol, type TempleSite } from './Temple';

const { PI, sin, cos } = Math;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const sides = [-1, 1];
type Neighbour = keyof typeof LANTERN_LOCALS;
type Print = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
interface Finish {
  gold: THREE.Material;
  glass: THREE.Material;
  pane: THREE.Material;
  prints: ReturnType<typeof printShop>;
}

function group(parent: THREE.Object3D, x: number, y: number, z: number, yaw = 0) {
  const child = new THREE.Group();
  child.position.set(x, y, z);
  child.rotation.y = yaw;
  parent.add(child);
  return child;
}

function turned(b: GeometryBatch, mat: THREE.Material, x: number, y: number, z: number, profile: number[][], scale = 1, pitch = 0) {
  const form = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 16);
  b.add(form, mat, x, y, z, scale, scale, scale, 0, pitch);
  form.dispose();
}

function print(b: GeometryBatch, picture: Print, x: number, y: number, z: number, w: number, h: number, pitch = 0) {
  b.add(picture.geometry, picture.material, x, y, z, w, h, 1, 0, pitch);
}

// The dial, paintings, signboards, pawn tickets and lamp falloff share a single atlas.
function printShop(assets: WorldAssets) {
  const prints = assets.sharedModel('brass-lantern:prints', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1536;
    canvas.height = 768;
    const c = canvas.getContext('2d')!;
    const oval = (x: number, y: number, w: number, h: number, color: string, a = 0) => {
      c.fillStyle = color;
      c.beginPath();
      c.ellipse(x, y, w, h, a, 0, PI * 2);
      c.fill();
    };
    c.fillStyle = '#102d2a';
    c.fillRect(0, 0, 1536, 256);
    c.strokeStyle = '#db9840';
    c.lineWidth = 4;
    for (const edge of [10, 19]) c.strokeRect(edge, edge, 1536 - edge * 2, 256 - edge * 2);
    c.textAlign = 'center';
    c.shadowColor = '#ff8405';
    for (const blur of [28, 8, 2]) {
      c.shadowBlur = blur;
      c.fillStyle = blur === 2 ? '#fff2ae' : '#ffbe2d';
      c.font = 'bold 137px Georgia, "Times New Roman", serif';
      c.fillText('The Brass Lantern', 768, 143, 1290);
      c.font = 'bold 56px Georgia, serif';
      c.fillText('PAWN & DECOR', 768, 216);
    }
    c.shadowBlur = 0;
    for (const side of sides) {
      c.fillStyle = '#ffca58';
      c.fillRect(768 + side * 451 - 167, 194, 334, 4);
      for (const a of [0, PI / 3, -PI / 3]) oval(768 + side * 677, 126, 32, 7, '#f9c252', a);
      oval(768 + side * 677, 126, 9, 9, '#fff8c9');
    }
    c.fillStyle = '#ffe9b5';
    c.fillRect(0, 256, 256, 256);
    c.fillStyle = '#452513';
    c.font = 'bold 26px Georgia, serif';
    const dial = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    for (let i = 0; i < 60; i++) {
      const a = i * PI / 30;
      oval(128 + 110 * sin(a), 384 - 110 * cos(a), 1.6, i % 5 ? 3 : 7, '#452513', a);
      if (!(i % 5)) c.fillText(dial[i / 5], 128 + 85 * sin(a), 393 - 85 * cos(a));
    }
    for (let n = 1; n < 6; n++) {
      const x = n * 256;
      c.fillStyle = ['#673027', '#efa458', '#104649', '#9dbfbb', '#731f2f', '#31547d'][n];
      c.fillRect(x, 256, 256, 256);
      if (n % 2) {
        oval(x + 176, 326, 38, 38, '#ffdb82');
        for (let i = 0; i < 15; i++) {
          const h = 26 + 20 * (1 + sin(i + n)) + (i % 4 ? 0 : 45);
          c.fillStyle = i % 3 ? '#713929' : '#412934';
          c.fillRect(x + i * 17, 430 - h, 18, h);
          oval(x + i * 17 + 9, 430 - h, 9, 13, c.fillStyle);
          c.fillStyle = '#ffc470';
          c.fillRect(x + i * 17 + 6, 438 - h, 5, 10);
        }
        c.fillStyle = '#216065';
        c.fillRect(x, 430, 256, 82);
        for (let i = 0; i < 17; i++) {
          c.fillStyle = i % 3 ? '#f3ad62' : '#9ba68d';
          c.fillRect(x + 142 + 18 * sin(i * 3.7), 433 + i * 4, 39 + 22 * sin(i), 2);
        }
      } else {
        for (const r of [73, 46, 25]) for (let i = 0; i < 12; i++) {
          const a = i * PI / 6 + r;
          const cx = x + 128 + r * cos(a), cy = 384 + r * sin(a);
          oval(cx, cy, r * 0.55, r * 0.24, '#f4c981', a);
          oval(cx, cy, r * 0.41, r * 0.16, r === 46 ? '#aa3424' : '#23847a', a);
        }
        oval(x + 128, 384, 21, 21, '#ed8f21');
      }
    }
    const boards = [
      { x: 0, y: 512, w: 768, title: 'श्री हनुमान मन्दिर', sub: '', ground: '#912516' },
      { x: 768, y: 512, w: 384, title: 'घड़ियाँ', sub: 'CLOCKS • REPAIRS', ground: '#712a25' },
      { x: 1152, y: 512, w: 384, title: 'पीतल • चाँदी', sub: 'BRASS • SILVER', ground: '#174841' },
      { x: 0, y: 640, w: 768, title: 'गिरवी • खरीद • बिक्री', sub: 'VALUATIONS     •     PAWN TICKETS     •     REDEMPTIONS', ground: '#173532' },
    ];
    for (const { x, y, w, title, sub, ground } of boards) {
      c.fillStyle = ground;
      c.fillRect(x, y, w, 128);
      c.strokeStyle = '#f4b452';
      c.lineWidth = 3;
      for (const pad of [9, 15]) c.strokeRect(x + pad, y + pad, w - 2 * pad, 128 - 2 * pad);
      c.fillStyle = '#ffdf93';
      c.font = `bold ${sub ? 49 : 82}px "Nirmala UI", "Noto Sans Devanagari", sans-serif`;
      c.fillText(title, x + w / 2, y + (sub ? 65 : 97), w - 54);
      c.font = 'bold 25px Georgia, serif';
      c.fillText(sub, x + w / 2, y + 100, w - 48);
    }
    c.fillStyle = '#f8da9a';
    c.fillRect(768, 640, 512, 128);
    for (const x of [768, 896]) {
      c.fillStyle = '#b65236';
      c.fillRect(x + 32, 648, 1.5, 111);
      c.fillRect(x + 98, 648, 1.5, 111);
      for (let j = 0; j < 10; j++) {
        c.fillStyle = '#a78459';
        c.fillRect(x + 9, 658 + j * 10, 110, 1);
        for (let k = 0; k < 7; k++) oval(x + 15 + k * 15, 655 + j * 10, 4 + 3 * cos(k * j), 1.4, '#685040', -0.13);
      }
    }
    c.fillStyle = '#7a241f';
    c.font = 'bold 37px Georgia, serif';
    c.fillText('PLEDGED', 1152, 694);
    c.strokeStyle = '#7a241f';
    c.strokeRect(1034, 650, 236, 108);
    c.font = 'bold 25px Georgia, serif';
    c.fillText('Brass Lantern', 1152, 734);
    // Distant diyas can pool warm light on the stone without changing the
    // scene's fixed light count when the court streams in and out.
    const glow = c.createRadialGradient(1408, 704, 0, 1408, 704, 61);
    glow.addColorStop(0, '#ffb557');
    glow.addColorStop(0.51, '#c4561c');
    glow.addColorStop(1, '#000000');
    c.fillStyle = glow;
    c.fillRect(1344, 640, 128, 128);
    const sheet = new THREE.CanvasTexture(canvas);
    sheet.colorSpace = THREE.SRGBColorSpace;
    sheet.anisotropy = 8;
    assets.textures.add(sheet);
    const enamel = new THREE.MeshStandardMaterial({ map: sheet, emissiveMap: sheet, emissive: '#ffdf98', emissiveIntensity: 1.25 });
    const paper = new THREE.MeshStandardMaterial({ map: sheet, roughness: 0.82 });
    const spill = new THREE.MeshBasicMaterial({ map: sheet, transparent: true, opacity: 0.46,
      blending: THREE.AdditiveBlending, depthWrite: false });
    assets.materials.add(enamel);
    assets.materials.add(paper);
    assets.materials.add(spill);
    const patches = [[0, 0, 1536, 256], ...Array.from({ length: 6 }, (_, i) => [i * 256, 256, 256, 256]),
      ...boards.map(({ x, y, w }) => [x, y, w, 128]), [768, 640, 256, 128], [1024, 640, 256, 128], [1344, 640, 128, 128]];
    return patches.map(([x, y, w, h], i) => {
      const plane = assets.own(i === 1 ? new THREE.CircleGeometry(0.5, 28) : new THREE.PlaneGeometry(1, 1));
      const uv = plane.attributes.uv;
      for (let k = 0; k < uv.count; k++) {
        uv.setXY(k, (x + 4 + (w - 8) * uv.getX(k)) / canvas.width,
          (canvas.height - y - h + 4 + (h - 8) * uv.getY(k)) / canvas.height);
      }
      return new THREE.Mesh(plane, i === 0 ? enamel : i === patches.length - 1 ? spill : paper);
    });
  });
  const [mandir, clocks, brass, pawn, ledger, ticket, glow] = prints.slice(7);
  return { sign: prints[0], dial: prints[1], paintings: prints.slice(2, 7), mandir, clocks, brass, pawn, ledger, ticket, glow };
}

function lamp(b: GeometryBatch, art: Finish, x: number, y: number, z: number, s: number) {
  const { gold, glass } = art;
  const bronze = b.assets.material('#9d501e');
  turned(b, gold, x, y, z, [[0, 0], [0.13, 0], [0.13, 0.035], [0.08, 0.06], [0.11, 0.09], [0.06, 0.12]], s);
  b.ball(glass, x, y + 0.21 * s, z, 0.086 * s, 0.143 * s, 0.086 * s);
  for (let i = 0; i < 6; i++) {
    const a = i * PI / 3;
    b.cylinder(bronze, x + 0.097 * s * sin(a), y + 0.21 * s, z + 0.097 * s * cos(a), 0.008 * s, 0.26 * s);
  }
  turned(b, gold, x, y, z, [[0.12, 0.33], [0.116, 0.36], [0.07, 0.38], [0.038, 0.43], [0, 0.43]], s);
  b.add(b.assets.ring, gold, x, y + 0.47 * s, z, 0.052 * s);
}

function clock(b: GeometryBatch, art: Finish, x: number, y: number, z: number, r: number, hour: number) {
  const dark = b.assets.material('#36201b');
  const dial = art.prints.dial;
  b.add(b.assets.cylinder, dark, x, y, z, r, 0.084, r, 0, PI / 2);
  b.add(b.assets.ring, art.gold, x, y, z + 0.044, r * 0.92);
  b.add(dial.geometry, dial.material, x, y, z + 0.046, r * 1.76);
  for (const [a, length] of [[hour * PI / 6, 0.45], [(hour + 1) * 1.43, 0.71]]) {
    b.box(dark, x + sin(a) * r * length / 2, y + cos(a) * r * length / 2, z + 0.051, 0.014, r * length, 0.009, 0, -a);
  }
  b.ball(art.gold, x, y, z + 0.059, 0.014);
}

function frame(b: GeometryBatch, art: Finish, x: number, y: number, z: number, size: number, seed: number) {
  const picture = art.prints.paintings[seed % 5];
  b.box(b.assets.material('#582819', 'wood'), x, y, z, size, size, 0.05);
  b.box(art.gold, x, y, z + 0.028, size * 0.95, size * 0.95, 0.018);
  b.box(b.assets.material('#f9dca3'), x, y, z + 0.04, size * 0.87, size * 0.87, 0.01);
  b.add(picture.geometry, picture.material, x, y, z + 0.046, size * 0.78);
}

function necklace(b: GeometryBatch, art: Finish, x: number, y: number, z: number, ruby: boolean) {
  const a = b.assets, velvet = a.material(ruby ? '#143035' : '#582033');
  b.box(art.gold, x, y + 0.017, z, 0.31, 0.034, 0.15);
  b.ball(velvet, x, y + 0.16, z, 0.143, 0.17, 0.072);
  b.ball(velvet, x, y + 0.245, z, 0.205, 0.08, 0.08);
  b.cylinder(velvet, x, y + 0.326, z, 0.073, 0.136);
  for (let i = 0; i <= 16; i++) {
    const t = i * PI / 16;
    b.add(a.pebble, i % 3 ? art.gold : a.material('#fff4d1'), x + 0.119 * cos(t),
      y + 0.296 - 0.132 * sin(t), z + 0.062 + 0.018 * sin(t), 0.012);
  }
  b.add(a.ring, art.gold, x, y + 0.127, z + 0.08, 0.032, 0.043, 0.032);
  b.add(a.pebble, a.material(ruby ? '#cd1833' : '#14b89b'), x, y + 0.127, z + 0.08, 0.031, 0.043, 0.022);
}

function stock(b: GeometryBatch, art: Finish, x: number, y: number, seed: number) {
  const a = b.assets;
  const wood = a.material('#773621', 'wood');
  const ebony = a.material('#281d1b'), brass = art.gold;
  const shades = ['#812635', '#237573', '#c58938', '#3a4662', '#bd552e'];
  switch (seed % 11) {
    case 0:
      b.box(wood, x, y + 0.034, 0, 0.45, 0.068, 0.22);
      clock(b, art, x, y + 0.23, 0, 0.19, seed % 12);
      b.add(a.ring, art.gold, x, y + 0.455, 0, 0.045);
      break;
    case 1:
      frame(b, art, x, y + 0.235, -0.025, 0.47, seed);
      break;
    case 2:
      for (let i = 0; i < 6; i++) {
        const h = 0.28 + 0.14 * sin(seed + i) ** 2;
        const cx = x - 0.202 + i * 0.081;
        b.box(a.material(shades[(seed + i) % 5]), cx, y + h / 2, 0, 0.078, h, 0.226);
        for (const t of [0.18, 0.73, 0.83]) b.box(art.gold, cx, y + h * t, 0.114, 0.062, 0.01, 0.006);
      }
      break;
    case 3:
      for (const side of sides) {
        const s = side === 1 ? 1 : 0.72;
        const cx = x + 0.14 * side;
        turned(b, side === 1 ? art.gold : a.material(shades[seed % 5]), cx, y, 0,
          [[0.072, 0], [0.055, 0.05], [0.13, 0.145], [0.12, 0.24], [0.048, 0.32], [0.044, 0.39], [0.087, 0.424]], s);
        for (const [height, r] of [[0.054, 0.067], [0.236, 0.124], [0.426, 0.09]])
          b.cylinder(art.gold, cx, y + s * height, 0, s * r, 0.016);
      }
      break;
    case 4:
      lamp(b, art, x - 0.06, y, 0, 0.94);
      b.cylinder(art.gold, x + 0.16, y + 0.055, 0.03, 0.073, 0.11);
      break;
    case 5: {
      const leather = a.material('#593122', 'wood');
      b.box(leather, x, y + 0.151, -0.035, 0.42, 0.302, 0.184);
      b.box(ebony, x, y + 0.15, 0.064, 0.378, 0.262, 0.024);
      for (const s of sides) {
        b.box(brass, x + s * 0.184, y + 0.15, 0.079, 0.016, 0.287, 0.016);
        b.cylinder(brass, x + s * 0.155, y + 0.32, -0.034, 0.032, 0.04);
      }
      b.box(ebony, x, y + 0.335, -0.032, 0.131, 0.087, 0.121);
      b.box(a.material('#92bfbb'), x, y + 0.341, 0.032, 0.077, 0.043, 0.01);
      b.add(a.cylinder, brass, x, y + 0.145, 0.111, 0.107, 0.07, 0.107, 0, PI / 2);
      b.add(a.cylinder, ebony, x, y + 0.145, 0.15, 0.085, 0.016, 0.085, 0, PI / 2);
      b.ball(a.material('#28545a'), x, y + 0.145, 0.157, 0.064, 0.064, 0.017);
      break;
    }
    case 6:
      b.box(wood, x, y + 0.056, 0, 0.454, 0.112, 0.273);
      b.box(brass, x, y + 0.105, 0, 0.47, 0.014, 0.28);
      b.cylinder(ebony, x - 0.04, y + 0.126, 0, 0.13, 0.021);
      b.cylinder(a.material('#bf3124'), x - 0.04, y + 0.139, 0, 0.04, 0.006);
      b.line(brass, v(x - 0.174, y + 0.109, -0.09), v(x - 0.174, y + 0.27, -0.09), 0.022);
      b.line(brass, v(x - 0.174, y + 0.27, -0.09), v(x + 0.037, y + 0.27, -0.09), 0.022);
      turned(b, brass, x + 0.037, y + 0.27, -0.09, [[0.022, 0], [0.05, 0.077], [0.096, 0.136],
        [0.174, 0.176], [0.17, 0.187], [0.091, 0.149], [0.04, 0.081], [0.014, 0]], 1, 1.15);
      break;
    case 8:
      b.box(wood, x, y + 0.16, 0, 0.476, 0.32, 0.22);
      b.box(ebony, x, y + 0.162, 0.114, 0.422, 0.268, 0.016);
      b.box(a.material('#dbb480'), x - 0.075, y + 0.162, 0.126, 0.23, 0.223, 0.012);
      for (let i = -3; i <= 3; i++) b.box(wood, x - 0.075, y + 0.162 + i * 0.031, 0.14, 0.235, 0.012, 0.017);
      b.box(a.material('#bce4cb'), x + 0.122, y + 0.224, 0.126, 0.125, 0.067, 0.014);
      b.box(a.material('#c72a1e'), x + 0.093, y + 0.224, 0.139, 0.006, 0.061, 0.008);
      for (const s of sides) b.add(a.cylinder, brass, x + 0.126 + s * 0.037, y + 0.094, 0.137, 0.031, 0.032, 0.031, 0, PI / 2);
      break;
    case 9:
      turned(b, brass, x, y, 0, [[0.089, 0], [0.073, 0.036], [0.137, 0.113], [0.135, 0.189],
        [0.09, 0.243], [0.099, 0.27], [0.048, 0.307], [0, 0.307]]);
      b.ball(brass, x, y + 0.326, 0, 0.024);
      b.add(a.ring, brass, x - 0.148, y + 0.182, 0, 0.077, 0.094, 0.12);
      b.line(brass, v(x + 0.09, y + 0.109, 0), v(x + 0.174, y + 0.187, 0), 0.038);
      b.line(brass, v(x + 0.174, y + 0.187, 0), v(x + 0.224, y + 0.288, 0), 0.024);
      break;
    case 10:
      necklace(b, art, x, y, 0, !!(seed % 2));
      break;
    default:
      for (let i = 0; i < 3; i++) {
        const cy = y + 0.068 + i * 0.137, width = 0.48 - i * 0.055;
        b.box(i === 1 ? wood : a.material('#2c5151'), x, cy, 0, width, 0.134, 0.25);
        b.box(art.gold, x, cy + 0.03, 0, width + 0.005, 0.011, 0.26);
        b.box(art.gold, x, cy, 0.137, 0.052, 0.065, 0.024);
      }
  }
}

function cabinet(parent: THREE.Group, assets: WorldAssets, art: Finish, [, x, , z, w, h, d]: LanternBlock) {
  const b = new GeometryBatch(assets);
  const casework = group(parent, x, 0, z, -Math.sign(x) * PI / 2);
  const width = Math.max(w, d), depth = Math.min(w, d);
  const wood = assets.material('#87432a', 'wood');
  const wings = x === 0 ? 8 : 4;
  const bay = width / wings;
  b.box(assets.material('#461e18', 'wood'), 0, h / 2, -depth / 2 + 0.019, width, h, 0.038);
  b.box(wood, 0, 0.225, 0, width, 0.45, depth);
  for (let i = 0; i <= wings; i++) {
    const left = -width / 2 + i * bay;
    if (i % 2 === 0) b.box(wood, left, h / 2, 0, 0.055, h, depth);
    if (i === wings) break;
    const cx = left + bay / 2;
    b.box(assets.material('#612918', 'wood'), cx, 0.232, depth / 2, bay - 0.08, 0.32, 0.03);
    b.ball(art.gold, cx, 0.24, depth / 2 + 0.04, 0.03);
    b.box(art.gold, cx, 0.327, depth / 2 + 0.02, 0.193, 0.074, 0.01);
    b.box(assets.material('#e1c99a'), cx, 0.327, depth / 2 + 0.027, 0.158, 0.045, 0.006);
    for (let row = 0; row < 4; row++) {
      stock(b, art, cx, 0.49 + row * 0.59, i * 7 + row * 5 + (x < 0 ? 3 : x === 0 ? 9 : 15));
    }
  }
  for (let j = 0; j < 5; j++) {
    const y = 0.46 + 0.59 * j;
    b.box(wood, 0, y, 0, width, 0.06, depth);
    b.box(art.gold, 0, y, depth / 2, width, 0.012, 0.014);
    if (j === 2 || j === 4) print(b, art.prints.ticket, bay * (j === 2 ? -1.5 : 0.5), y - 0.04, depth / 2 + 0.01, 0.16, 0.08);
  }
  b.box(wood, 0, h - 0.034, 0, width + 0.06, 0.068, depth + 0.08);
  b.finish(casework, false);
}

function scales(b: GeometryBatch, art: Finish, x: number, y: number, z: number) {
  const a = b.assets, { gold } = art;
  b.box(a.material('#321918', 'wood'), x, y + 0.032, z, 0.795, 0.064, 0.341);
  b.box(gold, x, y + 0.067, z, 0.781, 0.014, 0.326);
  turned(b, gold, x, y + 0.074, z, [[0.084, 0], [0.079, 0.04], [0.041, 0.066], [0.023, 0.139],
    [0.014, 0.41], [0.035, 0.452], [0.019, 0.516], [0, 0.566]]);
  b.box(gold, x, y + 0.532, z, 0.623, 0.028, 0.035, 0, 0.056);
  b.add(a.ring, gold, x, y + 0.554, z + 0.032, 0.045);
  for (const s of sides) {
    const u = x + s * 0.279, base = y + 0.158 + s * 0.016;
    turned(b, gold, u, base, z, [[0, 0], [0.061, 0.008], [0.129, 0.051], [0.126, 0.062],
      [0.049, 0.021], [0, 0.017]]);
    for (let i = 0; i < 3; i++) {
      const t = i * 2 * PI / 3;
      b.line(gold, v(u, base + 0.374, z), v(u + 0.12 * cos(t), base + 0.053, z + 0.12 * sin(t)), 0.004);
    }
    if (s < 0) {
      turned(b, a.material('#403331', 'iron'), u, base + 0.018, z, [[0.044, 0], [0.039, 0.068], [0.013, 0.073],
        [0.022, 0.097], [0, 0.098]]);
    } else b.add(a.ring, gold, u, base + 0.022, z, 0.055, 0.055, 0.055, 0, PI / 2);
  }
}

function counter(b: GeometryBatch, art: Finish, [, x, , z, w, h, d]: LanternBlock) {
  const a = b.assets;
  const wood = a.material('#633325', 'wood'), jade = a.material('#145352', 'wood');
  b.box(wood, x, 0.46, z - 0.122, w - 0.13, 0.92, 0.396);
  b.box(wood, x, 0.169, z, w - 0.116, 0.338, d - 0.036);
  b.box(jade, x, 0.628, z + 0.085, w - 0.131, 0.581, 0.021);
  b.box(art.pane, x, 0.627, z + d / 2 - 0.012, w - 0.14, 0.573, 0.006);
  b.box(art.gold, x, 0.34, z, w, 0.021, d);
  b.box(art.gold, x, h - 0.092, z, w, 0.028, d);
  b.box(wood, x, h - 0.04, z, w, 0.08, d);
  const bay = (w - 0.146) / 4;
  for (let i = -2; i <= 2; i++) {
    const u = x + i * bay;
    b.box(wood, u, 0.63, z + 0.199, 0.058, 0.577, 0.263);
    b.box(art.gold, u, 0.63, z + 0.333, 0.013, 0.574, 0.011);
    if (i === 2) break;
    const cx = u + bay / 2;
    b.box(art.gold, cx, 0.174, z + 0.316, bay - 0.052, 0.228, 0.011);
    b.box(jade, cx, 0.174, z + 0.325, bay - 0.077, 0.2, 0.011);
    b.add(a.ring, art.gold, cx, 0.146, z + 0.349, 0.039);
    b.add(a.pebble, art.gold, cx, 0.187, z + 0.35, 0.026);
    if (i === -2) {
      for (const s of sides) {
        clock(b, art, cx + s * 0.174, 0.552, z + 0.184, 0.133, s < 0 ? 10 : 3);
        b.add(a.ring, art.gold, cx + s * 0.174, 0.716, z + 0.186, 0.036);
        b.cylinder(art.gold, cx + s * 0.174, 0.831, z + 0.186, 0.005, 0.166);
      }
    } else if (i === 1) {
      const lacquer = ['#d5421b', '#167157', '#b4122d'];
      for (const s of sides) b.cylinder(art.gold, cx + s * 0.275, 0.47, z + 0.201, 0.018, 0.243);
      b.cylinder(wood, cx, 0.585, z + 0.2, 0.068, 0.621, PI / 2);
      for (let j = 0; j < 13; j++) b.cylinder(j % 2 ? a.material(lacquer[j % 3]) : art.gold,
        cx + (j - 6) * 0.038, 0.585, z + 0.2, 0.088, 0.029, PI / 2);
    } else necklace(b, art, cx, 0.351, z + 0.192, i === -1);
    print(b, art.prints.ticket, cx + 0.216, 0.394, z + 0.295, 0.173, 0.087);
  }
  // One empty velvet cradle remains after the sale.
  for (const offset of [-0.66, 0, 0.66]) {
    b.box(art.gold, x + offset, h + 0.016, z, 0.632, 0.032, 0.36);
    b.box(a.material('#7b1730'), x + offset, h + 0.045, z, 0.602, 0.032, 0.33);
    for (const s of sides) b.box(wood, x + offset + 0.122 * s, h + 0.075, z, 0.038, 0.05, 0.22);
  }
  lamp(b, art, x + 1.35, h, z, 1.12);
  scales(b, art, x - 1.36, h, z);
  print(b, art.prints.ledger, x + 0.694, h + 0.003, z + 0.255, 0.381, 0.142, -PI / 2);
  b.cylinder(a.material('#182831'), x + 1.129, h + 0.05, z + 0.146, 0.056, 0.1);
  b.line(art.gold, v(x + 1.129, h + 0.1, z + 0.146), v(x + 1.029, h + 0.374, z + 0.11), 0.008);
  b.add(a.pebble, a.material('#f3e8cc'), x + 1.04, h + 0.34, z + 0.11, 0.031, 0.111, 0.01, 0, 0, 0.35);
}

function blossom(b: GeometryBatch, x: number, y: number, z: number, r: number, red = false) {
  const petal = b.assets.material(red ? '#dc3722' : '#ffb225');
  for (let i = 0; i < 6; i++) {
    const a = i * PI / 3;
    b.add(b.assets.pebble, petal, x + cos(a) * r * 0.58, y + sin(a) * r * 0.58, z, r * 0.55, r * 0.55, r * 0.67);
  }
  b.add(b.assets.pebble, b.assets.material('#ffdf68'), x, y, z + 0.53 * r, 0.58 * r);
}

function diya(b: GeometryBatch, art: Finish, x: number, y: number, z: number) {
  b.add(b.assets.pebble, art.gold, x, y + 0.031, z, 0.086, 0.043, 0.067);
  b.add(b.assets.pebble, art.glass, x + 0.03, y + 0.124, z, 0.024, 0.071, 0.024, 0, 0, -0.175);
}

/** The roofline and enamel sign stream with the houses. Only a visit to this
 * stretch of Ring Road pays for the contents, portraits and speech rigs. */
export class BrassLantern {
  readonly site: TempleSite;
  readonly details = new THREE.Group();
  readonly live = new THREE.Group();
  private readonly art: Finish;
  private readonly people: Local[] = [];
  private readonly bottles: ReturnType<typeof createShipInBottle>[] = [];
  private sold?: Bottle;
  private directed = false;

  constructor(private readonly assets: WorldAssets, root: THREE.Group, private readonly center: number, ghat: GhatId) {
    this.site = {
      ghat, name: 'Golden Hanuman mandir', deity: 'hanuman', scale: 1,
      x: MANDIR.x + 1.55, y: CITY_LEVEL, z: MANDIR.z, entryX: MANDIR.x,
      ...MANDIR_COURT,
    };
    this.art = {
      gold: new THREE.MeshStandardMaterial({ color: '#ffc655', roughness: 0.29, metalness: 0.65,
        emissive: '#d17c18', emissiveIntensity: 0.13, envMapIntensity: 1.5 }),
      glass: new THREE.MeshStandardMaterial({ color: '#ffdf8c', emissive: '#ffb336', emissiveIntensity: 1.8 }),
      pane: new THREE.MeshStandardMaterial({ color: '#b5e8df', transparent: true, opacity: 0.125,
        roughness: 0.12, depthWrite: false, envMapIntensity: 1.6 }),
      prints: printShop(assets),
    };
    for (const site of [SHOP, MANDIR]) {
      const shell = this.plot(root, site);
      shell.name = site === SHOP ? 'The Brass Lantern • Pawn & Decor' : this.site.name;
      const b = new GeometryBatch(assets);
      this.roomShell(b, site === SHOP);
      b.finish(shell);
    }
    this.details.name = 'Ring Road • stock, shrine and neighbours';
    this.live.name = 'The Brass Lantern • daily life';
  }

  private plot(parent: THREE.Group, site: { x: number; z: number }) {
    return group(parent, site.x, CITY_LEVEL, site.z - this.center, -PI / 2);
  }

  dress(parent: THREE.Group) {
    const { assets, art } = this;
    parent.add(this.details);
    const shop = this.plot(this.details, SHOP);
    const mandir = this.plot(this.details, MANDIR);
    const store = new GeometryBatch(assets);
    const temple = new GeometryBatch(assets);
    this.court(temple);
    this.floorInlay(store, true);
    this.floorInlay(temple, false);
    for (const block of LANTERN_SHOP) {
      if (block[0] === 'case') cabinet(shop, assets, art, block);
      else if (block[0] === 'counter') counter(store, art, block);
    }
    for (const block of LANTERN_MANDIR) {
      if (block[0] === 'altar') this.shrine(temple, block);
      else this.furnish(temple, block);
    }
    for (const mesh of [...store.finish(shop), ...temple.finish(mandir)]) {
      if (mesh.material.transparent) mesh.castShadow = false;
    }
    this.details.add(this.live);
    const street = this.plot(this.live, SHOP), sanctuary = this.plot(this.live, MANDIR);
    for (const [index, kind] of BOTTLES.entries()) {
      const bottle = createShipInBottle(kind);
      bottle.group.position.set((index - 1) * 0.66 - 0.059, 1.207, SHOP.x - COUNTER.x);
      bottle.group.rotation.y = 0.12;
      bottle.group.scale.setScalar(1.47);
      bottle.group.visible = this.sold !== kind;
      street.add(bottle.group);
      this.bottles.push(bottle);
    }
    for (const name of Object.keys(LANTERN_LOCALS) as Neighbour[]) {
      const stage = LANTERN_LOCALS[name].site === SHOP ? street : sanctuary;
      this.people.push(new Local(stage, assets, art, name, this.people.length * 2.31));
    }
  }

  update(time: number, sold?: Bottle, speaker?: string, level?: number) {
    this.sold = sold;
    for (const [i, bottle] of this.bottles.entries()) {
      bottle.group.visible = sold !== bottle.kind;
      bottle.rock(time + i);
    }
    if (!this.details.visible) return;
    this.directed = true;
    for (const person of this.people) person.pose(time, speaker, level);
  }

  idle(time: number) {
    if (!this.directed && this.details.visible) for (const person of this.people) person.pose(time);
    this.directed = false;
  }

  dispose() {
    for (const bottle of this.bottles) bottle.dispose();
    for (const person of this.people) person.dispose();
    this.art.gold.dispose();
    this.art.glass.dispose();
    this.art.pane.dispose();
  }

  private toran(b: GeometryBatch, x: number, y: number, z: number, width: number, dip: number) {
    const a = b.assets;
    const count = Math.ceil(width * 14);
    for (let j = 0; j <= count; j++) {
      const t = j / count, u = x + width * (t - 0.5), h = y - dip * sin(t * PI);
      b.add(a.pebble, a.material(j % 8 < 2 ? '#dc331a' : j % 3 ? '#ffaf13' : '#ffcc31'), u, h, z, 0.06, 0.065, 0.065, t * 13);
      if (j % 4 === 0) {
        b.add(a.pebble, a.material('#418348'), u, h - 0.105, z, 0.042, 0.101, 0.024, t, 0, 0.21 * sin(j));
        b.add(a.pebble, a.material('#fbe1a1'), u, h - 0.07, z + 0.03, 0.037);
      }
    }
  }

  private shopFront(b: GeometryBatch) {
    const { art } = this;
    const a = b.assets;
    const jade = a.material('#17423c', 'wood'), teak = a.material('#824027', 'wood');
    print(b, art.prints.sign, 0, 3.15, 0.535, 5.27, 0.884);
    for (const y of [2.68, 3.62]) b.box(art.gold, 0, y, 0.52, 5.42, 0.047, 0.11);
    const valance = new THREE.CircleGeometry(0.5, 10, PI, PI);
    for (let j = -6; j <= 6; j++) {
      const x = j * 0.42, stripe = a.material(j % 2 ? '#e5b376' : '#1e5c54');
      b.beam(stripe, v(x, 4.064, -0.374), v(x, 3.832, 1.013), 0.04, 0.42);
      b.add(valance, stripe, x, 3.832, 1.021, 0.42, 0.321, 1);
    }
    valance.dispose();
    b.box(teak, 0, 3.862, -0.371, 5.42, 0.398, 0.074);
    b.box(art.gold, 0, 3.825, 1.016, 5.49, 0.028, 0.033);
    for (const side of sides) {
      const x = 2.14 * side;
      b.beam(teak, v(x, 3.627, 0.353), v(x, 3.814, 1.016), 0.054, 0.045);
      b.box(jade, x, 1.35, 0.018, 0.86, 2.63, 0.05);
      for (let j = 0; j < 14; j++) b.box(teak, x, 0.22 + j * 0.166, 0.05, 0.76, 0.15, 0.027);
      for (const edge of sides) {
        b.box(teak, x + edge * 0.46, 1.33, 0.073, 0.13, 2.66, 0.19);
        b.box(art.gold, x + edge * 0.46, 1.33, 0.174, 0.021, 2.58, 0.021);
      }
      b.box(teak, x, 2.64, 0.4, 0.09, 0.095, 0.83);
      b.beam(art.gold, v(x, 2.28, 0.045), v(x, 2.63, 0.5), 0.044, 0.043);
      b.cylinder(art.gold, x, 2.57, 0.7, 0.014, 0.13);
      lamp(b, art, x, 1.77, 0.7, 1.52);
      b.ball(art.gold, x, 1.723, 0.7, 0.047, 0.093, 0.047);
      print(b, side === 1 ? art.prints.brass : art.prints.clocks, x, 1.644, 0.078, 0.694, 0.222);
      if (side === 1) frame(b, art, x, 1.18, 0.098, 0.65, 0);
      else {
        b.box(art.gold, x, 1.18, 0.084, 0.65, 0.65, 0.036);
        b.box(jade, x, 1.18, 0.111, 0.61, 0.61, 0.024);
        for (let i = -1; i <= 1; i++) {
          const u = x + i * 0.171, y = i === 0 ? 0.991 : 1.188;
          b.line(art.gold, v(x, 1.417, 0.16), v(u, y, 0.16), 0.014);
          b.ball(art.gold, u, y, 0.179, 0.091);
        }
      }
    }
    for (const z of [-0.47, -1.76, -3.03]) b.box(teak, 0, 3.35, z, 5.08, 0.2, 0.14);
    b.box(teak, 0, 3.107, -2.947, 2.275, 0.399, 0.132);
    print(b, art.prints.pawn, 0, 3.107, -2.875, 2.201, 0.363);
    for (let j = -2; j <= 2; j++) {
      b.cylinder(art.gold, j * 0.92, 3.08, -1.75, 0.012, 0.49);
      lamp(b, art, j * 0.92, 2.52, -1.75, 0.68);
    }
  }

  private spire(b: GeometryBatch, [, x, y, z, w, h]: LanternBlock) {
    const { art } = this;
    const a = b.assets, r = w / 2, base = y - h / 2;
    const amber = a.material('#b97624');
    const profile = [[0.96, 0], [1, 0.05], [0.96, 0.09], [0.94, 0.23], [0.87, 0.36], [0.79, 0.49],
      [0.68, 0.62], [0.54, 0.75], [0.39, 0.86], [0.21, 0.96], [0.16, 1]];
    // Flute the actual silhouette as well as catching highlights on each rib.
    const tower = new THREE.LatheGeometry(profile.map(([width, rise]) => new THREE.Vector2(width, rise)), 96);
    const p = tower.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i));
      const fold = 0.945 + 0.055 * cos(16 * a);
      p.setXYZ(i, p.getX(i) * fold, p.getY(i), p.getZ(i) * fold);
    }
    tower.computeVertexNormals();
    b.add(tower, r > 1 ? a.material('#e4a24c', 'stone') : art.gold, x, base, z, r, h, r);
    tower.dispose();
    if (r > 1) {
      for (let j = 0; j < 16; j++) {
        const angle = j * PI / 8;
        let foot = v(x + r * 0.96 * sin(angle), base, z + r * 0.96 * cos(angle));
        for (const [width, rise] of profile.slice(1)) {
          const tip = v(x + r * width * sin(angle), base + h * rise, z + r * width * cos(angle));
          b.beam(art.gold, foot, tip, 0.087, 0.148 * width);
          foot = tip;
        }
      }
    }
    for (const [width, rise] of profile.slice(1, -1)) {
      const radius = r * width;
      b.cylinder(amber, x, base + h * rise, z, radius + 0.026 * r, 0.049 * r);
      b.cylinder(art.gold, x, base + h * rise + 0.032 * r, z, radius + 0.041 * r, 0.036 * r);
    }
    const top = base + h;
    b.cylinder(art.gold, x, top, z, 0.35 * r, 0.16 * r);
    for (let j = 0; j < 16; j++) {
      const t = j * PI / 8;
      b.ball(art.gold, x + 0.335 * r * cos(t), top, z + 0.335 * r * sin(t), 0.083 * r, 0.115 * r, 0.083 * r);
    }
    turned(b, art.gold, x, top, z, [[0.22, 0.064], [0.12, 0.18], [0.2, 0.26], [0.17, 0.36], [0.05, 0.43], [0.023, 0.6]], r);
    b.cylinder(art.gold, x, top + 0.8 * r, z, 0.018, 0.79 * r);
    b.add(a.pennant, a.material('#e24019'), x, top + 1.16 * r, z, r * 0.94, r * 0.73, 1, 0.18);
    b.add(a.pennant, a.material('#ff9f19'), x, top + 1.12 * r, z + 0.008, r * 0.67, r * 0.55, 1, 0.18);
  }

  private pillar(b: GeometryBatch, [, x, , z]: LanternBlock) {
    const stone = b.assets.material('#ffe1b5', 'stone');
    const rust = b.assets.material('#b85c32', 'stone');
    turned(b, stone, x, 0, z, [[0.18, 0], [0.18, 0.31], [0.121, 0.46], [0.121, 0.71],
      [0.095, 1.75], [0.14, 1.88], [0.18, 2.03], [0.144, 2.3], [0.14, 3.14]]);
    for (const h of [0.12, 0.38, 1.87, 2.14]) {
      b.box(rust, x, h, z, 0.38, 0.097, 0.38);
      b.box(stone, x, h + 0.073, z, 0.365, 0.055, 0.365);
    }
    for (const h of [0.6, 0.68, 1.64, 1.72]) b.cylinder(this.art.gold, x, h, z, 0.137, 0.045);
    for (let j = 0; j < 8; j++) {
      const t = j * PI / 4;
      b.cylinder(stone, x + 0.107 * cos(t), 1.16, z + 0.107 * sin(t), 0.021, 0.93);
    }
  }

  private cloister(b: GeometryBatch, [part, x, y, z, w, h, d]: LanternBlock) {
    const stone = b.assets.material('#efc491', 'stone'), rust = b.assets.material('#b35e39', 'stone');
    if (part === 'column') {
      turned(b, stone, x, 0, z, [[0.143, 0], [0.143, 0.29], [0.104, 0.44], [0.095, 1.84],
        [0.151, 1.97], [0.122, 2.07], [0.122, h]]);
      for (const height of [0.085, 0.32, 2.09, 2.73]) {
        b.box(rust, x, height, z, w, 0.105, d);
        b.box(stone, x, height + 0.073, z, w - 0.023, 0.044, d - 0.023);
      }
      for (const height of [0.49, 1.77]) b.cylinder(this.art.gold, x, height, z, 0.119, 0.038);
    } else if (part === 'arcade') {
      b.box(rust, x, y, z, w, h, d);
      b.box(stone, x, y + 0.02, z, w + 0.12, 0.098, d + 0.12);
      b.box(this.art.gold, x, y - 0.082, z, w + 0.05, 0.031, d + 0.05);
    } else {
      b.box(stone, x, y, z, w, h, d);
      for (const height of [0.14, 0.39, 2.69]) {
        b.box(rust, x, height, z, w + 0.05, height < 0.3 ? 0.28 : 0.075, d + 0.05);
      }
    }
  }

  private arches(b: GeometryBatch) {
    const a = b.assets, cream = a.material('#ffe0aa', 'stone');
    const face = new THREE.Shape();
    face.moveTo(-1, 0);
    for (let i = 0; i <= 30; i++) {
      const t = i * PI / 30, cusp = sin(5 * t) ** 2;
      face.lineTo(-(1 - 0.044 * cusp) * cos(t), -0.77 + (0.684 - 0.061 * cusp) * sin(t));
    }
    face.lineTo(1, 0);
    const arch = new THREE.ExtrudeGeometry(face, { depth: 0.213, bevelEnabled: false }).translate(0, 0, -0.107);
    const bay = (x: number, z: number, span: number, side = false, top = 2.88) => {
      const yaw = side ? PI / 2 : 0;
      b.add(arch, cream, x, top, z, span / 2, 1, 1, yaw);
      b.box(this.art.gold, x, top - 0.074, z, 0.144, 0.144, 0.239, yaw, PI / 4);
      b.cylinder(this.art.gold, x, top - 0.255, z, 0.011, 0.231);
      for (const height of [0.37, 0.592]) b.cylinder(this.art.gold, x, top - height, z, 0.092, 0.04);
      b.add(a.pebble, this.art.glass, x, top - 0.48, z, 0.087, 0.156, 0.087);
    };
    for (let j = 1; j < CLOISTER_POSTS.length; j++) {
      const left = CLOISTER_POSTS[j - 1], right = CLOISTER_POSTS[j];
      bay((left + right) / 2, -8.54, right - left);
    }
    for (const x of [-0.72, 6.12]) bay(x, -7.555, 1.97, true);
    for (const x of [-1.575, 6.975]) bay(x, -6.57, 1.71);
    for (const z of [-0.37, -3.18]) bay(6.975, z, 1.71);
    bay(6.12, -1.775, 2.81, true);
    bay(2.49, -1.595, 3.11, true, 3.14);
    for (const s of sides) bay(s * 1.835, -3.15, 1.31, false, 3.14);
    arch.dispose();
  }

  private peepal(b: GeometryBatch, [, x, , z, w, h, d]: LanternBlock) {
    const a = b.assets, bark = a.material('#695038', 'wood'), stone = a.material('#e5aa71', 'stone');
    b.box(stone, x, 0.102, z, w, 0.204, d);
    b.box(a.material('#ac4525', 'stone'), x, 0.292, z, w - 0.115, 0.176, d - 0.115);
    b.box(stone, x, 0.4, z, w, 0.09, d);
    b.box(a.material('#624939'), x, 0.448, z, 0.86, 0.016, 0.86);
    b.add(a.trunk, bark, x, 0.44, z, 0.227, h - 0.44, 0.227);
    for (let i = 0; i < 7; i++) {
      const y = 1.03 + 0.038 * i, r = 0.235 * trunkRadius((y - 0.44) / (h - 0.44), 0);
      b.add(a.ring, i % 3 ? a.material('#cf331a') : this.art.gold, x, y, z, r, r, r, 0, PI / 2 + 0.075 * sin(i));
    }
    const leaves = a.foliage('#68884c'), shadow = a.material('#344829');
    for (let j = 0; j < 9; j++) {
      const t = j * 2.4, reach = 1.16 - 0.109 * j;
      const joint = v(x + 0.43 * cos(t), 2.39 + j * 0.12, z + 0.43 * sin(t));
      const tip = v(x + reach * cos(t + 0.37), 3.08 + j * 0.19, z + reach * sin(t + 0.37));
      b.line(bark, v(x, 1.8 + j * 0.098, z), joint, 0.099);
      b.line(bark, joint, tip, 0.057);
      b.add(a.pebble, shadow, tip.x, tip.y, tip.z, 0.61, 0.475, 0.638, t);
      b.add(a.leafCluster, leaves, tip.x, tip.y + 0.11, tip.z, 1.04, 0.867, 1.02, t);
    }
  }

  private court(b: GeometryBatch) {
    const a = b.assets, { art } = this;
    const paving = ['#dbbc92', '#f0d1a4', '#ddbf9a', '#e6c7a6'].map(color => a.material(color, 'stone'));
    const red = a.material('#a7482e', 'stone'), ivory = a.material('#fff1ce', 'stone');
    for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) {
      b.box(paving[(i * j + i + 3 * j) % 4], 0.9 * i - 2.25, 0.006, -0.87 * j - 0.435, 0.889, 0.006, 0.859);
    }
    for (const z of [-3.48, -6.32, -8.54]) {
      b.box(red, 2.7, 0.01, z, 10.8, 0.003, 0.118);
      for (const s of sides) b.box(ivory, 2.7, 0.01, z + 0.094 * s, 10.8, 0.003, 0.038);
    }
    for (const [x, z, r] of [[4.36, -0.75, 0.55], [2.7, -7.4, 0.91]]) {
      b.cylinder(red, x, 0.01, z, r, 0.004);
      for (let i = 0; i < 16; i++) {
        const t = i * PI / 8;
        b.add(a.pebble, i % 2 ? ivory : art.gold, x + r * 0.58 * sin(t), 0.013, z + r * 0.58 * cos(t),
          r * 0.092, 0.002, r * 0.317, t);
      }
      b.cylinder(ivory, x, 0.013, z, r * 0.168, 0.003);
    }
    for (let i = 1; i < CLOISTER_POSTS.length; i++) {
      const left = CLOISTER_POSTS[i - 1], right = CLOISTER_POSTS[i], x = (left + right) / 2;
      const w = (right - left) * 0.65;
      b.add(a.arch(w, 2.06, false), i % 2 ? red : a.material('#7e3226'), x, 0.47, -10.25);
      b.add(a.arch(w + 0.18, 2.15, true), ivory, x, 0.43, -10.246);
      print(b, art.prints.glow, x, 1.26, -10.205, w, 2.02);
      print(b, art.prints.glow, x, 0.014, -9.42, 1.85, 1.86, -PI / 2);
      if (i % 2) this.toran(b, x, 2.94, -8.29, right - left, 0.24);
      if (i === 3) continue;
      b.box(ivory, x, 0.912, -10.119, w, 0.105, 0.285);
      for (let j = -1; j <= 1; j++) diya(b, art, x + j * 0.23, 0.965, -10.09);
      for (let j = 0; j < 12; j++) {
        const t = j * PI / 6;
        b.add(a.pebble, art.gold, x + 0.244 * sin(t), 1.73 + 0.244 * cos(t), -10.157, 0.054, 0.142, 0.054, 0, 0, -t);
      }
      blossom(b, x, 1.73, -10.151, 0.091);
    }
  }

  private furnish(b: GeometryBatch, [part, x, , z, w, h, d]: LanternBlock) {
    const a = b.assets, { art } = this;
    const stone = a.material('#e3ab75', 'stone'), russet = a.material('#9c412e', 'stone');
    if (part === 'bench') {
      for (const s of sides) b.box(russet, x, 0.171, z + s * d * 0.35, w - 0.064, 0.342, 0.168);
      b.box(stone, x, h - 0.059, z, w, 0.118, d);
      for (let i = 0; i < 3; i++) b.box(a.material(i === 1 ? '#ffba2e' : '#bc3f23'), x, h + 0.022 + 0.044 * i, z - 0.53, 0.41, 0.043, 0.51, i * 0.073);
      for (let j = -1; j <= 1; j++) {
        b.add(a.arch(0.6, 1.66, false), russet, 7.884, 0.71, z + j * 0.869, 1, 1, 1, -PI / 2);
        b.add(a.arch(0.74, 1.74, true), stone, 7.88, 0.675, z + j * 0.869, 1, 1, 1, -PI / 2);
        b.box(stone, 7.762, 1.345, z + j * 0.869, 0.241, 0.062, 0.56);
        diya(b, art, 7.719, 1.376, z + j * 0.869);
      }
      print(b, art.prints.glow, x - 0.6, 0.014, z, 1.9, 2.45, -PI / 2);
    } else if (part === 'peepal') {
      for (let i = 0; i < 16; i++) {
        const t = i * PI / 8, cx = x + 0.529 * sin(t), cz = z + 0.529 * cos(t);
        if (!(i % 2)) diya(b, art, cx, 0.445, cz);
        else blossom(b, cx, 0.512, cz, 0.066, i % 4 === 1);
      }
      for (const s of sides) print(b, art.prints.glow, x, 0.014, z + s * 0.69, 2.35, 1.57, -PI / 2);
    } else if (part === 'lampstand') {
      b.box(stone, x, 0.132, z, w, 0.264, d);
      b.box(russet, x, 0.286, z, w - 0.061, 0.044, d - 0.037);
      turned(b, art.gold, x, 0.308, z, [[0.26, 0], [0.253, 0.074], [0.095, 0.171], [0.138, 0.267],
        [0.058, 0.418], [0.056, 1.395], [0.122, 1.488], [0, 1.732]]);
      for (let j = 0; j < 4; j++) {
        const r = 0.30 - j * 0.044, count = 9 - j, y = 0.74 + j * 0.281;
        b.cylinder(art.gold, x, y - 0.019, z, r, 0.038);
        for (let i = 0; i < count; i++) {
          const t = 2 * PI * i / count;
          b.add(a.pebble, art.glass, x + r * 0.85 * sin(t), y + 0.065, z + r * 0.85 * cos(t), 0.022, 0.069, 0.022);
        }
      }
    } else if (part === 'offerings') {
      b.box(russet, x, 0.281, z, w - 0.074, 0.562, d - 0.076);
      b.box(stone, x, 0.587, z, w, 0.077, d);
      for (let i = -1; i <= 1; i++) {
        const cz = z + i * 0.46;
        b.cylinder(art.gold, x, 0.674, cz, 0.207, 0.097);
        for (let j = 0; j < 16; j++) {
          const r = Math.sqrt(j) * 0.045, t = j * 2.4;
          b.add(a.pebble, a.material(i === 0 ? '#db3723' : i === -1 ? '#ffd231' : '#f48111'),
            x + r * cos(t), h - 0.056 - r * 0.44, cz + r * sin(t), 0.055, 0.058, 0.057, t);
        }
      }
    }
  }

  private archway(b: GeometryBatch, x: number, radius: number) {
    const { art } = this;
    const a = b.assets;
    const central = x === 0;
    const face = new THREE.Shape();
    face.moveTo(-radius, 3.21);
    let previous: THREE.Vector3 | null = null;
    const lobes = central ? 9 : 5;
    for (let i = 0; i <= lobes * 6; i++) {
      const t = PI * i / (lobes * 6);
      const cusp = 0.061 * sin(lobes * t) ** 2;
      const dx = -(radius - cusp) * cos(t), h = 2.07 + ((central ? 1.03 : 0.77) - cusp) * sin(t);
      face.lineTo(dx, h);
      const point = v(x + dx, h, 0.158);
      if (previous) b.beam(art.gold, previous, point, 0.044, 0.055);
      previous = point;
    }
    face.lineTo(radius, 3.21);
    const arch = new THREE.ExtrudeGeometry(face, { depth: 0.29, bevelThickness: 0.016, bevelSize: 0.016, bevelSegments: 1 });
    b.add(arch, a.material('#f2c58e', 'stone'), x, 0, -0.16);
    arch.dispose();
    const bell = central ? 2.67 : 2.4;
    b.cylinder(art.gold, x, (bell + 3.44) / 2, -0.36, 0.018, 3.44 - bell);
    turned(b, art.gold, x, bell, -0.36, [[0.14, -0.115], [0.18, -0.115], [0.18, -0.084],
      [0.12, -0.05], [0.092, 0.088], [0.068, 0.123], [0.022, 0.146]], central ? 1 : 0.7);
    b.ball(art.gold, x, bell - 0.11, -0.36, 0.038, 0.071, 0.038);
    this.toran(b, x, 3.305, 0.255, radius * 2, central ? 0.32 : 0.23);
  }

  private shrine(b: GeometryBatch, [, x, , z, w, , d]: LanternBlock) {
    const { art } = this;
    const a = b.assets, stone = a.material('#f1ca90', 'stone'), red = a.material('#9b301d');
    b.add(a.arch(1.92, 2.58, false), red, x, 0, -3.169);
    b.add(a.arch(2.07, 2.7, true), art.gold, x, 0, -3.157);
    for (const [h, thickness, inset] of [[0.1, 0.2, 0], [0.3, 0.2, 0.12], [0.46, 0.12, 0.04]]) {
      b.box(stone, x, h, z, w - inset, thickness, d - inset);
      b.box(art.gold, x, h + thickness * 0.35, z, w - inset + 0.02, 0.035, d - inset + 0.02);
    }
    b.box(red, x, 0.54, z, 1.28, 0.05, 0.81);
    placeIdol(b, 'hanuman', x, 0.565, z, 1.08);
    for (let i = 0; i < 24; i++) {
      const t = i * PI / 12;
      b.add(a.pebble, art.gold, x + 0.49 * sin(t), 1.54 + 0.49 * cos(t), z - 0.34, 0.033, 0.11, 0.018, 0, 0, -t);
    }
    for (const side of sides) {
      for (let i = 0; i < 18; i++) {
        const t = i / 17;
        b.add(a.pebble, a.material(i % 5 ? '#ffad21' : '#f24516'), x + side * (0.7 + 0.057 * sin(t * 8)),
          0.6 + 1.62 * t, z - 0.11, 0.079);
      }
      for (let j = 0; j < 3; j++) {
        const cx = x + side * (0.34 + j * 0.19);
        b.ball(art.gold, cx, 0.59, z + 0.36, 0.082, 0.042, 0.066);
        b.ball(art.glass, cx, 0.677, z + 0.36, 0.025, 0.069, 0.025);
        blossom(b, cx, 0.36, z + 0.433, 0.072, j === 1);
      }
    }
    this.toran(b, x, 2.3, z - 0.12, 1.5, 0.16);
  }

  private roomShell(b: GeometryBatch, shop: boolean) {
    const { art } = this;
    const a = b.assets;
    const wall = shop ? a.material('#a65338', 'plaster') : a.material('#edc091', 'stone');
    const trim = shop ? a.material('#4c291d', 'wood') : a.material('#b75e39', 'stone');
    for (const block of shop ? LANTERN_SHOP : LANTERN_MANDIR) {
      const [part, x, y, z, w, h, d] = block;
      if (part === 'wall' || part === 'roof' || part === 'jamb' || part === 'lintel') {
        b.box(part === 'wall' ? wall : trim, x, y, z, w, h, d);
      } else if (part === 'pillar') this.pillar(b, block);
      else if (part === 'spire') this.spire(b, block);
      else if (part === 'peepal') this.peepal(b, block);
      else if (part === 'arcade' || part === 'screen' || part === 'column') this.cloister(b, block);
    }
    if (shop) {
      b.box(a.material('#bc8353', 'wood'), 0, -0.032, -1.64, 5.33, 0.08, 3.37);
      this.shopFront(b);
    } else {
      b.box(a.material('#855b43', 'stone'), 2.7, -0.032, -5.22, 10.8, 0.07, 10.44);
      this.arches(b);
      this.archway(b, 0, 1.24);
      for (const side of sides) this.archway(b, side * 1.865, 0.625);
      for (const height of [3.46, 4.067]) {
        b.box(wall, 0, height, -1.46, 5.59, 0.101, 4.055);
        b.box(art.gold, 0, height + 0.064, -1.46, 5.51, 0.037, 3.978);
      }
      print(b, art.prints.mandir, 0, 3.786, 0.507, 2.56, 0.415);
      for (let i = -11; i <= 11; i++) {
        if (Math.abs(i) < 6) continue;
        b.box(wall, 0.234 * i, 3.786, 0.511, 0.161, 0.161, 0.057, 0, PI / 4);
        b.add(a.pebble, art.gold, 0.234 * i, 3.786, 0.557, 0.034);
      }
    }
  }

  private floorInlay(b: GeometryBatch, shop: boolean) {
    const a = b.assets, saffron = a.material('#df9e36');
    const carpet = a.material(shop ? '#792938' : '#c24129');
    b.box(carpet, 0, 0.01, -0.92, 1.68, 0.006, 1.74);
    for (const side of sides) {
      for (const offset of [0.71, 0.785]) {
        b.box(saffron, side * offset, 0.014, -0.92, 0.02, 0.003, 1.72);
        b.box(saffron, 0, 0.014, -0.92 + side * offset, 1.65, 0.003, 0.02);
      }
      for (let i = -4; i <= 4; i++) b.box(saffron, side * 0.6, 0.014, -0.92 + i * 0.148, 0.065, 0.003, 0.065, PI / 4);
    }
    for (let i = 0; i < 12; i++) {
      const t = i * PI / 6;
      b.add(a.sphere, i % 2 ? saffron : a.material('#f7dba3'), 0.29 * sin(t), 0.014, -0.92 + 0.29 * cos(t),
        0.051, 0.003, 0.16, t);
    }
    b.cylinder(saffron, 0, 0.014, -0.92, 0.116, 0.004);
  }
}

class Local {
  private readonly chest: THREE.Group;
  private readonly head: THREE.Group;
  private readonly hands: THREE.Group[];
  private readonly face: StoryFace | null;
  private readonly prayer: boolean;

  constructor(stage: THREE.Group, assets: WorldAssets, private readonly art: Finish,
    private readonly name: Neighbour, private readonly phase: number) {
    const { x, z, yaw } = LANTERN_LOCALS[name];
    this.prayer = LANTERN_LOCALS[name].site === MANDIR;
    const root = group(stage, x, 0, z, yaw);
    root.name = name;
    const old = name === 'Kaka';
    const hip = old ? 0.34 : 0.84;
    const skin = assets.material(old ? '#a15a35' : name === 'Meera' ? '#b46843' : '#a5613d');
    const [dye, trim] = {
      Kaka: ['#fa931c', '#cb4418'], Meera: ['#16736f', '#8d2846'],
      Worshipper: ['#f7e3bc', '#eb6018'], Customer: ['#53669a', '#d9ae67'],
      Pilgrim: ['#ae3045', '#ffc95e'],
    }[name];
    const base = new GeometryBatch(assets);
    if (old) {
      const mat = new GeometryBatch(assets);
      mat.box(assets.material('#85311f', 'wood'), x, 0.067, z, 0.94, 0.134, 0.89);
      mat.box(assets.material('#de9426'), x, 0.14, z, 0.96, 0.018, 0.91);
      mat.finish(stage);
    }
    this.legs(base, skin, dye, trim);
    base.finish(root);
    this.chest = group(root, 0, hip, 0);
    const body = new GeometryBatch(assets);
    this.drape(body, [[0.19, -0.067], [0.191, 0.035], [0.159, 0.174], [0.2, 0.38], [0.217, 0.484],
      [0.136, 0.546], [0.061, 0.574]], dye, trim, name !== 'Customer');
    body.cylinder(skin, 0, 0.6, 0.006, 0.063, 0.178);
    if (name !== 'Customer') this.beads(body);
    this.hands = sides.map(s => this.arm(body, skin, dye, s));
    body.finish(this.chest);
    this.head = group(this.chest, 0, old ? 0.735 : 0.73, old ? 0.041 : 0.024);
    this.head.scale.set(old ? 0.91 : 0.89, old ? 0.93 : 0.85, 0.88);
    this.face = this.portrait(assets, skin);
    this.pose(0);
  }

  pose(time: number, speaker?: string, level?: number) {
    const t = time + this.phase;
    const talking = speaker === this.name;
    const voice = talking ? THREE.MathUtils.clamp(level ?? 0.63 * Math.abs(sin(time * 11)), 0, 1) : 0;
    const breath = sin(1.93 * t);
    const gesture = talking ? 0.5 - 0.5 * cos(time * 2.52) : 0;
    const prayer = this.prayer;
    this.chest.scale.y = 1 + 0.009 * breath;
    this.chest.rotation.x = (prayer ? 0.094 : 0) + sin(t * 1.01) * 0.014;
    const pitch = this.name === 'Kaka' ? -0.104 : prayer ? 0.182 : 0.033;
    this.head.rotation.set(pitch + 0.035 * sin(1.76 * t) + 0.035 * voice,
      0.057 * sin(t * 0.81) - 0.06 * gesture, 0.029 * cos(1.4 * t));
    this.face?.draw(t, voice, sin(0.88 * t) * (talking ? 0.16 : 0.49), false);
    const lift = prayer ? 0.106 * sin(2 * t) : 0.022 * breath;
    this.hands[0].rotation.set(lift - 0.31 * gesture, prayer ? 0.128 * cos(t * 2) : -0.16 * gesture, 0.037 * breath);
    this.hands[1].rotation.set(lift, prayer ? 0.128 * cos(t * 2) : 0.023 * sin(t), 0.02 * sin(t * 0.73));
  }

  dispose() { this.face?.dispose(); }

  // The border travels through the pleats, including the diagonal drape over
  // the shoulder. Bake it into the same vertex-colour batch as the limbs.
  private drape(b: GeometryBatch, profile: number[][], dye: string, border: string, shawl: boolean) {
    const curve = new THREE.SplineCurve(profile.map(([r, h]) => new THREE.Vector2(r, h)));
    const shape = new THREE.LatheGeometry(curve.getSpacedPoints(30), 56);
    const { position, uv } = shape.attributes;
    const colors = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
    const cloth = new THREE.Color(dye), trim = new THREE.Color(border), zari = new THREE.Color('#ffd079');
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const t = uv.getY(i), a = uv.getX(i) * PI * 2;
      const fold = sin(13 * a + 2.3 * t) + 0.44 * cos(21 * a - 4 * t);
      const radius = 1 + (0.046 - 0.028 * t) * fold;
      const band = shawl && z > 0 ? Math.abs(x + 0.155 - t * 0.355 + 0.036 * sin(t * PI)) : 1;
      const ink = t < 0.029 || Math.abs(t - 0.098) < 0.013 || Math.abs(band - 0.066) < 0.008 ? zari
        : t < 0.12 || band < 0.073 ? trim : cloth;
      const shade = 0.87 + 0.125 * fold + 0.05 * sin(9 * a + 22 * y);
      colors.setXYZ(i, ink.r * shade, ink.g * shade, ink.b * shade);
      position.setXYZ(i, x * radius, y + 0.008 * sin(a * 3), z * radius * 0.77 + (band < 0.073 ? 0.012 : 0));
    }
    shape.setAttribute('color', colors);
    shape.computeVertexNormals();
    b.add(shape, b.assets.baker.resolve(b.assets.material(dye))!, 0, 0, 0);
    shape.dispose();
  }

  private hair(b: GeometryBatch, color: string, r: number, ...points: [number, number, number][]) {
    const strand = hairLock(r, ...points);
    b.add(strand, b.assets.material(color), 0, 0, 0);
    strand.dispose();
  }

  private elder(b: GeometryBatch) {
    const { art } = this;
    const a = b.assets, ash = a.material('#fff1d5');
    const greys = ['#827868', '#ddd4bf', '#f4ebd7', '#c7bca8'];
    b.ball(a.material(greys[0]), 0, 0.212, -0.041, 0.089, 0.097, 0.092);
    for (let i = 0; i < 17; i++) {
      const t = i * PI * 2 / 17;
      this.hair(b, greys[i % 4], 0.014, [0.125 * sin(t), 0.112, 0.119 * cos(t) - 0.018],
        [0.068 * sin(t + 0.4), 0.175, 0.071 * cos(t + 0.4) - 0.036],
        [0.094 * sin(t + 1), 0.232, 0.09 * cos(t + 1) - 0.039], [0, 0.322, -0.048]);
      b.add(a.pebble, i % 4 ? a.material('#763422') : art.gold, 0.092 * sin(t), 0.19, 0.091 * cos(t) - 0.038, 0.018);
    }
    for (const h of [0.063, 0.077, 0.091]) {
      let from = v(-0.061, h, 0.104);
      for (let i = 1; i <= 8; i++) {
        const x = 0.061 * (i / 4 - 1);
        const to = v(x, h + 1.15 * x * x, 0.138 * Math.sqrt(1 - (x / 0.132) ** 2 - ((h - 0.009) / 0.186) ** 2));
        b.line(ash, from, to, 0.0042);
        from = to;
      }
    }
    b.ball(a.material('#d32d15'), 0, 0.074, 0.134, 0.011, 0.031, 0.008);
    b.ball(art.gold, 0, 0.069, 0.141, 0.0048);
    // Leave the moving lips exposed between the moustache and the longer locks.
    b.ball(a.material(greys[3]), 0, -0.187, 0.062, 0.097, 0.077, 0.076);
    for (const s of sides) {
      for (let i = 0; i < 4; i++) {
        this.hair(b, greys[i], 0.008, [s * 0.005, -0.061 - i * 0.003, 0.149],
          [s * 0.047, -0.066 - i * 0.004, 0.141], [s * 0.062, -0.096, 0.123], [s * 0.085, -0.096 - i * 0.009, 0.101]);
      }
      for (let j = 0; j < 18; j++) {
        const t = j / 17, x = s * (0.005 + 0.107 * t), curl = 0.013 * sin(j * 4.8);
        this.hair(b, greys[j % 4], 0.011 + 0.009 * sin(j) ** 2,
          [x, -0.134 + 0.12 * t ** 2, 0.113 - 0.052 * t ** 2],
          [x * 1.03, -0.17 + 0.06 * t, 0.149 - 0.086 * t ** 2],
          [x + curl, -0.238 + 0.05 * t, 0.136 - 0.054 * t ** 2],
          [x * 0.69 - curl, -0.319 + 0.067 * t + curl, 0.13 - 0.041 * t + curl]);
      }
      b.add(a.ring, art.gold, s * 0.138, -0.059, 0.005, 0.023, 0.032, 0.023);
    }
  }

  private keeper(b: GeometryBatch) {
    const { art } = this;
    const a = b.assets;
    b.ball(a.material('#271918'), 0, 0.048, -0.163, 0.114, 0.094, 0.082);
    for (let j = 0; j < 15; j++) {
      const t = j * PI * 2 / 15;
      b.add(a.pebble, a.material(j % 4 === 0 ? '#e6531f' : '#f9e9bf'), 0.125 * cos(t), 0.043 + 0.095 * sin(t), -0.153, 0.024);
    }
    for (const s of sides) {
      for (let j = 0; j < 6; j++) {
        this.hair(b, j % 2 ? '#43221a' : '#261715', 0.011, [s * 0.004, 0.128 + j * 0.009, 0.099 - j * 0.012],
          [s * 0.08, 0.126 + j * 0.006, 0.12 - j * 0.014], [s * 0.14, 0.065 + j * 0.008, 0.055 - j * 0.008],
          [s * 0.127, -0.007, -0.078], [s * 0.023, 0.03, -0.181]);
      }
      b.ball(art.gold, s * 0.138, -0.048, 0.022, 0.012);
      b.add(a.ring, art.gold, s * 0.139, -0.07, 0.021, 0.013);
      b.add(a.cone, art.gold, s * 0.14, -0.092, 0.025, 0.025, 0.035, 0.025);
      b.ball(a.material('#dc4031'), s * 0.14, -0.116, 0.025, 0.01, 0.014, 0.01);
    }
    b.ball(a.material('#ae2033'), 0, 0.048, 0.136, 0.009, 0.011, 0.004);
    b.ball(art.gold, 0.019, -0.044, 0.147, 0.005);
  }

  private portrait(assets: WorldAssets, skin: THREE.Material) {
    const { head, name } = this;
    const b = new GeometryBatch(assets);
    const old = name === 'Kaka';
    const dark = assets.material(old ? '#81796c' : '#261614');
    const face = old || name === 'Meera' ? new StoryFace(old ? 'Adi' : 'B2') : null;
    for (const s of sides) b.ball(skin, s * 0.128, -0.018, -0.003, 0.022, 0.042, 0.025);
    if (face) {
      face.mesh.scale.setScalar(1);
      face.mesh.material.color.set(old ? '#e8c4a7' : '#e3b8a2');
      head.add(face.mesh);
      const cap = hairCap();
      b.add(cap, dark, 0, 0, 0);
      cap.dispose();
      if (old) this.elder(b);
      else this.keeper(b);
    } else {
      b.ball(skin, 0, 0, 0, 0.135, 0.18, 0.124);
      b.ball(dark, 0, 0.095, -0.034, 0.147, 0.11, 0.129);
      b.ball(dark, 0, 0.014, -0.079, 0.126, 0.136, 0.077);
      b.ball(skin, 0, -0.021, 0.119, 0.019, 0.036, 0.025);
      for (const s of sides) {
        b.ball(dark, s * 0.05, 0.004, 0.114, 0.017, 0.011, 0.01);
        b.ball(dark, s * 0.049, 0.036, 0.112, 0.031, 0.006, 0.009);
      }
      b.ball(assets.material('#692f25'), 0, -0.073, 0.114, 0.034, 0.008, 0.009);
      if (this.prayer) b.ball(assets.material('#d74110'), 0, 0.052, 0.121, 0.009, 0.031, 0.006);
    }
    b.finish(head);
    return face;
  }

  private beads(b: GeometryBatch) {
    const { art, name } = this;
    const seed = b.assets.material('#5d2b19');
    const old = name === 'Kaka';
    const count = old ? 30 : 22;
    for (let i = 0; i <= count; i++) {
      const t = PI * i / count, x = 0.128 * cos(t);
      const z = 0.063 + 0.119 * sin(t);
      const y = 0.547 - (old ? 0.268 : 0.174) * sin(t);
      b.add(b.assets.pebble, i % 8 && name !== 'Meera' ? seed : art.gold, x, y, z, old ? 0.016 : 0.012, 0.015, 0.014, t);
      if (old) {
        b.add(b.assets.pebble, seed, x * 0.9, y + 0.058 * sin(t), z + 0.008, 0.012);
        if (i % 2 === 0) blossom(b, x * 1.25, y - 0.092 * sin(t), z + 0.002, 0.036, i % 6 === 0);
      }
    }
    if (!old) b.ball(art.gold, 0, 0.336, 0.185, 0.024, 0.035, 0.011);
  }

  private legs(b: GeometryBatch, skin: THREE.Material, dye: string, trim: string) {
    const { name } = this;
    const a = b.assets;
    if (name === 'Kaka') {
      b.ball(a.material('#a63819'), 0, 0.182, 0, 0.381, 0.08, 0.321);
      for (const s of sides) {
        b.add(a.sphere, a.material(dye), s * 0.188, 0.281, 0.131, 0.251, 0.12, 0.132, -s * 0.47);
        b.add(a.sphere, a.material(trim), s * 0.156, 0.225, 0.278, 0.233, 0.094, 0.11, s * 0.24);
        b.ball(skin, -s * 0.104, 0.211, 0.315, 0.112, 0.056, 0.055);
      }
      return;
    }
    if (name === 'Customer') {
      for (const s of sides) b.cylinder(a.material('#373545'), s * 0.101, 0.455, 0, 0.088, 0.79);
    } else {
      this.drape(b, [[0.254, 0.073], [0.23, 0.28], [0.193, 0.57], [0.198, 0.87]], dye, trim, false);
    }
    for (const s of sides) {
      b.ball(skin, s * 0.108, 0.074, 0.049, 0.068, 0.053, 0.11);
      b.ball(a.material('#502e20'), s * 0.108, 0.039, 0.049, 0.075, 0.026, 0.131);
      b.ball(a.material('#643323'), s * 0.108, 0.1, 0.087, 0.073, 0.028, 0.037);
    }
  }

  private arm(b: GeometryBatch, skin: THREE.Material, dye: string, s: number) {
    const { chest, art, name } = this;
    const a = b.assets, seated = name === 'Kaka', prayer = this.prayer;
    const gesture = seated && s < 0;
    const sleeve = a.material(dye);
    const shoulder = v(s * 0.19, 0.476, 0), elbow = v(s * 0.246, 0.222, 0.044);
    b.ball(sleeve, shoulder.x, shoulder.y, shoulder.z, 0.078, 0.074, 0.077);
    b.line(skin, shoulder, elbow, 0.051);
    b.ball(skin, elbow.x, elbow.y, elbow.z, 0.052);
    b.line(sleeve, shoulder, shoulder.clone().lerp(elbow, 0.57), 0.076);
    b.line(art.gold, shoulder.clone().lerp(elbow, 0.54), shoulder.clone().lerp(elbow, 0.58), 0.077);
    const forearm = group(chest, elbow.x, elbow.y, elbow.z);
    const hand = new GeometryBatch(a);
    const palm = prayer ? v(s * 0.055, 0.293, 0.357) : gesture ? v(-0.27, 0.36, 0.309)
      : seated ? v(0.139, 0.157, 0.353) : v(s * 0.168, s === 1 ? 0.223 : 0.282, 0.348);
    palm.sub(elbow);
    const wrist = palm.clone().multiplyScalar(0.83);
    hand.line(skin, v(0, 0, 0), wrist, 0.042);
    hand.line(art.gold, wrist.clone().multiplyScalar(0.79), wrist.clone().multiplyScalar(0.87), 0.046);
    hand.line(a.material('#9c281a'), wrist.clone().multiplyScalar(0.89), wrist.clone().multiplyScalar(0.96), 0.044);
    const { x, y, z } = palm;
    hand.ball(skin, x, y, z, 0.044, gesture ? 0.069 : 0.03, gesture ? 0.03 : 0.066);
    for (let i = 0; i < 4; i++) {
      const length = 0.047 - 0.006 * Math.abs(i - 1);
      hand.ball(skin, x + i * 0.019 - 0.028, y + (gesture ? 0.069 : 0), z + (gesture ? 0 : 0.067),
        0.011, gesture ? length : 0.014, gesture ? 0.014 : length);
    }
    hand.ball(skin, x - s * 0.04, y + 0.013, z + 0.016, 0.017, 0.026, 0.037);
    if (seated && !gesture) {
      turned(hand, art.gold, x, y + 0.018, z, [[0, 0], [0.068, 0], [0.122, 0.053], [0.139, 0.12],
        [0.147, 0.13], [0.142, 0.14], [0.126, 0.135], [0.106, 0.068], [0.052, 0.02], [0, 0.02]]);
      hand.cylinder(a.material('#7f481b'), x, y + 0.096, z, 0.111, 0.016);
      for (let i = 0; i < 5; i++) hand.cylinder(art.gold, x + 0.063 * cos(2.1 * i), y + 0.109 + i * 0.002, z + 0.057 * sin(2.1 * i), 0.029, 0.006);
      blossom(hand, x + 0.07, y + 0.157, z, 0.041, true);
    } else if (prayer && s === 1) {
      hand.cylinder(art.gold, x - 0.055, y + 0.027, z, 0.159, 0.028);
      hand.ball(art.gold, x - 0.055, y + 0.056, z, 0.078, 0.046, 0.078);
      hand.ball(art.glass, x - 0.048, y + 0.154, z, 0.026, 0.069, 0.026);
    } else if (name === 'Customer' && s < 0) {
      hand.box(a.material('#86222d'), x, y + 0.044, z, 0.22, 0.058, 0.27);
      hand.box(a.material('#f3d59f'), x, y + 0.044, z, 0.226, 0.04, 0.265);
    }
    hand.finish(forearm);
    return forearm;
  }
}
