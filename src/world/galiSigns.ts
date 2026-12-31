import * as THREE from 'three';
import type { WorldAssets } from './geometry';
import { seededRandom } from './math';

const SIGNS = [
  'कचौड़ी भंडार · Kachori Bhandar', 'लस्सी · Lassi', 'पान · Paan', 'बनारसी साड़ी · Banarasi Saree',
  'गंगा दर्शन गेस्ट हाउस · Ganga Darshan Guest House', 'मिष्ठान भंडार · Mishthan Bhandar',
  'पीतल के बर्तन · Brass Utensils', 'रुद्राक्ष माला · Rudraksha Mala', 'संगीत · Sitar & Tabla',
  'पुस्तकें · Books', 'चाय · Chai', 'ठंडाई · Thandai', 'होटल · Hotel', 'फूल माला · Flowers',
  'चूड़ियाँ · Bangles', 'चाय कैफ़े · Chai Cafe', 'करघा · Handloom', 'ताँबे के बर्तन · Copper Utensils',
  'माला और घंटी · Garlands & Bells', 'छोटा निवास · Small Lodge', 'पुरानी गली · Old Lane',
  'साड़ी घर · Saree House', 'मिट्टी कुल्हड़ · Clay Cups', 'गली भोजन · Lane Snacks',
  'अतिथि कमरे · Guest Rooms', 'पीतल थाली · Brass Plates', 'फूल प्रसाद · Flowers & Prasad',
  'किताब कोना · Book Corner', 'संगीत मरम्मत · Music Repairs', 'बंगाली मिठाई · Bengali Sweets',
  'चौक बर्तन · Chowk Utensils', 'शांत चाय · Quiet Chai',
] as const;

const signs = new WeakMap<WorldAssets, THREE.MeshStandardMaterial>();
const paintings = new WeakMap<WorldAssets, THREE.MeshStandardMaterial>();

const STOCK = ['silk', 'brass', 'flowers', 'tins', 'books', 'sweets', 'cups', 'lodge'] as const;
export type Stock = typeof STOCK[number];
const BOARDS: Record<Stock, number[]> = {
  silk: [3, 16, 21], brass: [6, 17, 25, 30], flowers: [7, 13, 18, 26], tins: [2, 14],
  books: [9, 27, 8, 28], sweets: [0, 5, 23, 29], cups: [1, 10, 11, 15, 22, 31], lodge: [4, 12, 19, 24],
};

export function stockForSign(sign: number): Stock {
  return STOCK.find(kind => BOARDS[kind].includes(sign)) ?? 'tins';
}

export function marketSign(seed: number, width: number): number {
  const trades: Stock[] = width > 3 ? ['silk', 'brass', 'sweets'] : width < 1.1 ? ['cups', 'tins', 'flowers']
    : ['books', 'flowers', 'silk', 'cups', 'brass', 'sweets', 'tins'];
  const options = BOARDS[trades[seed % trades.length]];
  return options[(seed >>> 13) % options.length];
}

const PAINTED_SIGNS = [
  'हर हर महादेव', 'गंगा सेवा', 'काशी अतिथि गृह', 'चाय पान',
  'BANARAS SILK', 'OLD KASHI LANE', 'ROOMS', 'PUJA ITEMS',
  'शिव शक्ति', 'लस्सी ठंडाई', 'होटल काशी', 'फूल प्रसाद',
  'GHAT VIEW', 'HANDLOOM', 'TEMPLE WAY', 'साड़ी घर',
] as const;

export function galiSignIndex(text: string): number {
  const exact = SIGNS.indexOf(text as typeof SIGNS[number]);
  if (exact >= 0) return exact;
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return hash % SIGNS.length;
}

/** Painted deep stock behind the modelled goods, in the other half of the sign atlas. */
function shelf(ctx: CanvasRenderingContext2D, index: number): void {
  const stock = STOCK[index % STOCK.length];
  const random = seededRandom(1733 + index * 79);
  const dye = ['#f8bb3e', '#3c9590', '#e86237', '#f3d9a2', '#9e294b', '#47729b', '#889846', '#df763e'];
  const ink = () => dye[Math.floor(random() * dye.length)];
  const rect = (color: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  ctx.save();
  ctx.translate(1024 + index % 4 * 256, Math.floor(index / 4) * 256);
  ctx.beginPath(); ctx.rect(0, 0, 256, 256); ctx.clip();
  rect('#2c1913', 0, 0, 256, 256);
  for (let row = 0; row < 4; row++) {
    const y = 59 + row * 64;
    rect('#6a3924', 1, y - 4, 254, 5);
    rect('#be7845', 1, y, 254, 5);
    rect('#edbf76', 1, y, 254, 1);
    for (let x = 6; x < 247;) {
      const color = ink();
      if (stock === 'silk' || stock === 'lodge') {
        const w = 46 + Math.floor(random() * 27);
        const layers = stock === 'silk' ? 3 + Math.floor(random() * 3) : 2;
        const h = stock === 'silk' ? 9 : 19;
        for (let n = 0; n < layers; n++) {
          const top = y - h * (n + 1);
          rect(stock === 'silk' ? ink() : '#984a2d', x + random() * 3, top, w - 5, h - 1);
          rect('#fff6ce88', x + 4, top, w - 9, 2);
          rect('#f8bf61', x + w * 0.7, top, 3, h - 1);
          rect('#45231e66', x + 6, top + h - 3, w - 12, 2);
        }
        x += w;
      } else if (stock === 'books') {
        const h = 23 + random() * 28, w = 5 + random() * 11;
        rect(color, x, y - h, w, h);
        for (const t of [4, 8, h - 6]) rect('#ffefc0bb', x + 1, y - t, w - 2, 1.6);
        x += w + 1;
      } else if (stock === 'brass' || stock === 'cups') {
        const h = 24 + random() * 25, w = 21 + random() * 19;
        const metal = ctx.createLinearGradient(x, y, x + w, y);
        metal.addColorStop(0, '#6d341a'); metal.addColorStop(0.33, stock === 'brass' ? '#ffe399' : '#efa168');
        metal.addColorStop(0.8, '#ab5e29'); metal.addColorStop(1, '#512819');
        ctx.fillStyle = metal;
        ctx.fillRect(x + w * 0.22, y - h, w * 0.56, h * 0.87);
        ctx.beginPath(); ctx.ellipse(x + w / 2, y - h * 0.36, w * 0.5, h * 0.36, 0, 0, Math.PI * 2); ctx.fill();
        rect('#f6c985', x + w * 0.16, y - h, w * 0.68, 2);
        x += w + 3;
      } else if (stock === 'tins') {
        const h = 24 + random() * 22, w = 14 + random() * 14;
        rect(color, x, y - h, w, h);
        rect('#fce3a7', x - 1, y - h - 3, w + 2, 4);
        rect('#f6edbc', x + 2, y - h * 0.65, w - 4, h * 0.33);
        rect('#913829', x + 4, y - h * 0.53, w - 8, 2);
        rect('#fffdfa66', x + 2, y - h + 1, 2, h - 4);
        x += w + 3;
      } else {
        const r = 5 + random() * 4;
        for (let n = 0; n < 2 + random() * 2; n++) {
          const top = y - r * (2 * n + 1);
          ctx.fillStyle = stock === 'sweets' ? (row % 2 ? '#edaa43' : '#ffdf98') : (random() > 0.5 ? '#f69b13' : '#d54925');
          ctx.beginPath(); ctx.arc(x + r, top, r, 0, 2 * Math.PI); ctx.fill();
          rect('#fff1b988', x + r * 0.6, top - 3, 4, 2);
        }
        x += r * 2;
      }
    }
    const shade = ctx.createLinearGradient(0, y - 58, 0, y);
    shade.addColorStop(0, '#180c0adc'); shade.addColorStop(0.55, '#401f160f'); shade.addColorStop(1, '#190b0848');
    ctx.fillStyle = shade; ctx.fillRect(0, y - 58, 256, 58);
  }
  const light = ctx.createRadialGradient(116, 14, 6, 116, 15, 241);
  light.addColorStop(0, '#ffce7066'); light.addColorStop(0.5, '#ffbd4a12'); light.addColorStop(1, '#21112880');
  ctx.fillStyle = light; ctx.fillRect(0, 0, 256, 256);
  ctx.restore();
}

export function galiSignMaterial(assets: WorldAssets): THREE.MeshStandardMaterial {
  const material = signs.get(assets);
  if (material) return material;
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The browser could not paint galli signs.');
  const colors = ['#f0d28e', '#275956', '#ae3729', '#253d6b', '#7a2e40', '#077675'];
  for (let i = 0; i < SIGNS.length; i++) {
    const x = i % 4 * 256;
    const y = Math.floor(i / 4) * 128;
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(x, y, 256, 128);
    ctx.strokeStyle = '#f9edc6';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 7, y + 7, 242, 114);
    ctx.textAlign = 'center';
    ctx.fillStyle = i % colors.length === 0 ? '#553a28' : '#fff1c8';
    const parts = SIGNS[i].split(' · ');
    ctx.font = '700 35px "Nirmala UI", Mangal, sans-serif';
    ctx.fillText(parts[0], x + 128, y + 57, 218);
    ctx.font = '600 23px "Segoe UI", sans-serif';
    ctx.fillText(parts[1] ?? '', x + 128, y + 94, 218);
  }
  for (let i = 0; i < 16; i++) shelf(ctx, i);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  assets.textures.add(texture);
  const board = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.82, emissiveMap: texture, emissive: '#ad885f' });
  assets.materials.add(board);
  signs.set(assets, board);
  return board;
}

function boardGeometry(x: number, y: number, h: number, width: number, height: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(width, height);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (x + 3 + uv.getX(i) * 250) / 2048, 1 - (y + 3 + (1 - uv.getY(i)) * (h - 6)) / 1024);
  }
  return geometry;
}

export function galiSignGeometry(index: number, width: number, height: number): THREE.BufferGeometry {
  return boardGeometry(index % 4 * 256, Math.floor(index / 4) * 128, 128, width, height);
}

export function shelfGeometry(stock: Stock, variant: number, width: number, height: number): THREE.BufferGeometry {
  const index = STOCK.indexOf(stock) + (variant % 2) * 8;
  return boardGeometry(1024 + index % 4 * 256, Math.floor(index / 4) * 256, 256, width, height);
}

export function galiPaintedSignIndex(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 33 + seed.charCodeAt(i)) >>> 0;
  return hash % PAINTED_SIGNS.length;
}

// Four worn block prints share the wall-sign atlas and its draw call.
function silkPrint(ctx: CanvasRenderingContext2D, i: number): void {
  const dye = ['#128d92', '#c8432a', '#26659a', '#a12f4e'][i];
  const edge = ['#214565', '#792638', '#19455b', '#5e2845'][i];
  ctx.save();
  ctx.translate(640 + i % 2 * 256, 128 + Math.floor(i / 2) * 256);
  ctx.fillStyle = dye;
  ctx.fillRect(-122, -120, 244, 240);
  ctx.fillStyle = edge;
  ctx.fillRect(-117, -115, 234, 230);
  ctx.fillStyle = dye;
  ctx.fillRect(-113, -111, 226, 222);
  ctx.save();
  ctx.translate(0, -20);
  ctx.strokeStyle = '#ffe5a1';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.stroke();
  for (let j = 0; j < 16; j++) {
    ctx.rotate(Math.PI / 8);
    ctx.fillStyle = j % 2 ? '#ffbe45' : '#ffe8ab';
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.bezierCurveTo(-24, -48, 0, -52, 0, -69);
    ctx.bezierCurveTo(0, -52, 24, -48, 0, -11);
    ctx.fill();
    ctx.fillStyle = edge;
    ctx.fillRect(-2, -54, 4, 29);
    ctx.fillRect(-3, -84, 6, 6);
  }
  ctx.fillStyle = '#f89422';
  ctx.beginPath();
  ctx.arc(0, 0, 18, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#ffe7ba';
  ctx.font = 'bold 36px "Nirmala UI", Mangal, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(['काशी', 'बनारस', 'गंगा', 'अस्सी'][i], 0, 96, 195);
  for (const side of [-1, 1]) {
    for (let j = -5; j <= 5; j++) {
      ctx.fillRect(side * 102 - 3, j * 19 - 5, 6, 10);
      ctx.fillRect(side * 94 - 2, j * 19 - 2, 4, 4);
    }
  }
  ctx.globalCompositeOperation = 'destination-out';
  ctx.globalAlpha = 0.6;
  for (let j = 0; j < 540; j++) {
    ctx.fillRect(120 * Math.sin(j * 231), 119 * Math.cos(j * 97), 1 + j % 4, 1 + j % 7);
  }
  ctx.restore();
}

function flakedPlaster(ctx: CanvasRenderingContext2D, cell: number): void {
  const random = seededRandom(5227 + cell * 31);
  ctx.save();
  ctx.translate(cell % 4 * 256, 512 + Math.floor(cell / 4) * 256);
  ctx.beginPath(); ctx.rect(4, 4, 248, 248); ctx.clip();
  for (let i = 0; i < 6; i++) {
    const x = 25 + random() * 206, y = 28 + random() * 202;
    const radius = 16 + random() * 38;
    ctx.beginPath();
    for (let j = 0; j < 52; j++) {
      const t = j * Math.PI / 26, r = radius * (0.48 + random() * 0.4 + Math.sin(t * 4) * 0.16);
      ctx.lineTo(x + r * Math.cos(t), y + r * Math.sin(t) * 0.79);
    }
    ctx.closePath();
    ctx.strokeStyle = '#ffefc47a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = i < 2 ? '#a69074c4' : '#e0cfaa69'; ctx.fill();
    if (i < 2 && cell % 3 !== 0) {
      ctx.save(); ctx.clip();
      for (let row = -4; row <= 4; row++) for (let col = -2; col <= 2; col++) {
        ctx.fillStyle = random() > 0.5 ? '#9d5b3eac' : '#7539268c';
        ctx.fillRect(x + col * 29 + row % 2 * 14, y + row * 12, 27, 10);
      }
      ctx.restore();
    }
    for (let j = 0; j < 62; j++) {
      ctx.fillStyle = j % 2 ? '#eedfbe84' : '#46352d58';
      ctx.fillRect(x + (random() - 0.5) * radius * 2.2, y + (random() - 0.5) * radius * 1.9,
        0.6 + random() * 3, 1 + random() * (j % 9 ? 3 : 27));
    }
  }
  ctx.restore();
}

export function galiPaintedSignMaterial(assets: WorldAssets): THREE.MeshStandardMaterial {
  const paintMaterial = paintings.get(assets);
  if (paintMaterial) return paintMaterial;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The browser could not paint galli wall signs.');
  for (let i = 0; i < PAINTED_SIGNS.length; i++) {
    const x = i % 4 * 128;
    const y = Math.floor(i / 4) * 128;
    ctx.fillStyle = i % 4 === 0 ? '#b94432' : i % 4 === 1 ? '#e0b54e' : i % 4 === 2 ? '#315d59' : '#eee0bd';
    ctx.fillRect(x + 4, y + 18, 120, 76);
    ctx.fillStyle = i % 4 === 3 ? '#7d372d' : '#fff1c8';
    ctx.textAlign = 'center';
    let size = 18;
    ctx.font = `800 ${size}px "Nirmala UI", Mangal, "Segoe UI", sans-serif`;
    while (ctx.measureText(PAINTED_SIGNS[i]).width > 108 && size > 10) {
      size--;
      ctx.font = `800 ${size}px "Nirmala UI", Mangal, "Segoe UI", sans-serif`;
    }
    ctx.fillText(PAINTED_SIGNS[i], x + 64, y + 62);
    ctx.strokeStyle = 'rgba(75,45,31,0.32)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 8, y + 22, 112, 68);
  }
  for (let i = 0; i < 4; i++) silkPrint(ctx, i);
  for (let i = 0; i < 8; i++) flakedPlaster(ctx, i);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  assets.textures.add(texture);
  const paint = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9, transparent: true, depthWrite: false });
  assets.materials.add(paint);
  paintings.set(assets, paint);
  return paint;
}

export function galiPaintedSignGeometry(index: number, width: number, height: number, mural = false, wear = false): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(width, height);
  const uv = geometry.attributes.uv;
  const x = wear ? index % 4 * 256 + 3 : mural ? 512 + index % 2 * 256 + 3 : index % 4 * 128 + 4;
  const y = wear ? 512 + Math.floor(index / 4) * 256 + 3 : mural ? Math.floor(index / 2) * 256 + 3 : Math.floor(index / 4) * 128 + 18;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (x + uv.getX(i) * (mural || wear ? 250 : 120)) / 1024,
      1 - (y + (1 - uv.getY(i)) * (mural || wear ? 250 : 76)) / 1024);
  }
  return geometry;
}
