import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FlowerId, SpeciesId, TreeId } from '../data/catalog';
import { seededRandom } from './math';
import { copyGeometry } from './geometry';

type Detail = 0 | 1 | 2;
type Part = { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial };
export interface InstancePlacement { x: number; y: number; z: number; scale: number; rotation: number }

const UP = new THREE.Vector3(0, 1, 0);
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const transform = (
  x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx,
): THREE.Matrix4 => new THREE.Matrix4().compose(
  new THREE.Vector3(x, y, z),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
  new THREE.Vector3(sx, sy, sz),
);

function surface(
  length: number, width: number, cup: number, curl: number, segments: number,
  pointed = false, serrated = false,
): THREE.BufferGeometry {
  const cross = segments > 5 ? 4 : segments > 3 ? 3 : 2;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const outline = Math.pow(Math.max(0, Math.sin(Math.PI * t)), pointed ? 0.78 : 0.43);
    for (let j = 0; j <= cross; j++) {
      const u = j / cross * 2 - 1;
      const tooth = serrated ? 1 + Math.sin(t * 48) * 0.065 : 1;
      positions.push(
        u * width * 0.5 * outline * tooth,
        t * length,
        cup * t * t + curl * t ** 4 + width * 0.14 * u * u * Math.sin(t * Math.PI),
      );
      uvs.push(j / cross, t);
      if (i < segments && j < cross) {
        const a = i * (cross + 1) + j;
        indices.push(a, a + 1, a + cross + 2, a, a + cross + 2, a + cross + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function mapleLeaf(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const points = 30;
  shape.moveTo(0, 0);
  for (let i = 0; i <= points; i++) {
    const angle = i / points * Math.PI * 1.8 + 0.1 * Math.PI;
    const lobe = i % 6 === 3 ? 0.19 : i % 6 === 0 ? 0.07 : 0.13;
    shape.lineTo(Math.sin(angle) * lobe, Math.cos(angle) * lobe + 0.15);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 1);
}

class Painter {
  private bins = new Map<THREE.MeshStandardMaterial, THREE.BufferGeometry[]>();
  add(geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial, matrix = new THREE.Matrix4()): void {
    let part = copyGeometry(geometry).applyMatrix4(matrix);
    if (part.index) {
      const indexed = part;
      part = indexed.toNonIndexed();
      indexed.dispose();
    }
    if (!part.attributes.uv) {
      part.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(part.attributes.position.count * 2), 2));
    }
    const list = this.bins.get(material) ?? [];
    list.push(part);
    this.bins.set(material, list);
  }
  finish(): Part[] {
    const parts: Part[] = [];
    for (const [material, geometries] of this.bins) {
      const geometry = mergeGeometries(geometries, false);
      if (!geometry) throw new Error('Unable to assemble botanical geometry.');
      geometry.computeBoundingSphere();
      parts.push({ geometry, material });
      geometries.forEach(item => item.dispose());
    }
    this.bins.clear();
    return parts;
  }
}

export class PlantLibrary {
  readonly windTime = { value: 0 };
  private materials = new Map<string, THREE.MeshStandardMaterial>();
  private models = new Map<string, Part[]>();
  private textures: THREE.Texture[] = [];

  private mat(key: string, color: string, wind = 0.022): THREE.MeshStandardMaterial {
    const cached = this.materials.get(key);
    if (cached) return cached;
    const material = new THREE.MeshStandardMaterial({
      color, roughness: key.includes('leaf') ? 0.67 : 0.83,
      side: THREE.DoubleSide,
    });
    material.onBeforeCompile = shader => {
      shader.uniforms.uGardenTime = this.windTime;
      shader.vertexShader = `uniform float uGardenTime;\n${shader.vertexShader}`;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec3 gardenOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          gardenOrigin = instanceMatrix[3].xyz;
        #endif
        float gardenSway = sin(uGardenTime * 1.35 + gardenOrigin.x * .41 + gardenOrigin.z * .29 + position.y * .5);
        transformed.x += gardenSway * min(max(position.y, 0.0), 4.0) * ${wind.toFixed(4)};
        transformed.z += cos(uGardenTime * .92 + gardenOrigin.z * .3) * min(max(position.y, 0.0), 4.0) * ${(wind * 0.35).toFixed(4)};
      `);
    };
    material.customProgramCacheKey = () => `garden-wind-${wind}`;
    this.materials.set(key, material);
    return material;
  }

  private petalMat(key: string, base: string, edge: string, vein: string, spots = false): THREE.MeshStandardMaterial {
    const cached = this.materials.get(key);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is required to create plant textures.');
    const gradient = ctx.createLinearGradient(0, 0, 0, 128);
    gradient.addColorStop(0, base);
    gradient.addColorStop(0.38, base);
    gradient.addColorStop(1, edge);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = vein;
    ctx.lineWidth = 0.6;
    ctx.globalAlpha = 0.25;
    for (let i = -6; i <= 6; i++) {
      ctx.beginPath();
      ctx.moveTo(64 + i * 1.4, 0);
      ctx.bezierCurveTo(64 + i * 2, 40, 64 + i * 7, 80, 64 + i * 10, 128);
      ctx.stroke();
    }
    if (spots) {
      const random = seededRandom(721);
      ctx.globalAlpha = 0.38;
      ctx.fillStyle = vein;
      for (let i = 0; i < 65; i++) {
        ctx.beginPath();
        ctx.ellipse(random() * 128, random() * 70, 0.5 + random() * 1.3, 0.8 + random(), 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(texture);
    const material = this.mat(key, '#ffffff');
    material.map = texture;
    material.emissive.set(edge);
    material.emissiveIntensity = 0.055;
    return material;
  }

  private stem(p: Painter, from: THREE.Vector3, to: THREE.Vector3, radius: number, material: THREE.MeshStandardMaterial, detail: Detail): void {
    const middle = from.clone().lerp(to, 0.5);
    middle.x -= (to.y - from.y) * 0.045;
    const curve = new THREE.CatmullRomCurve3([from, middle, to]);
    const geometry = new THREE.TubeGeometry(curve, detail === 0 ? 7 : 3, radius, detail === 0 ? 6 : 4, false);
    p.add(geometry, material);
    geometry.dispose();
  }

  private flower(id: FlowerId, detail: Detail): Part[] {
    const p = new Painter();
    const rnd = seededRandom(id.length * 932 + 71);
    const green = this.mat('stem', '#456c36');
    const leaf = this.petalMat('leaf', '#2b522d', '#698546', '#bad778');
    const leafDark = this.petalMat('leaf-gloss', '#173d27', '#416637', '#819e63');
    const seg = detail === 0 ? 10 : detail === 1 ? 5 : 3;
    const leafShape = surface(0.32, 0.15, 0.04, -0.08, seg, true, true);
    const sphere = new THREE.SphereGeometry(1, detail === 0 ? 10 : 6, detail === 0 ? 8 : 4);
    const add = (geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial, m: THREE.Matrix4, parent?: THREE.Matrix4) => {
      p.add(geometry, material, parent ? parent.clone().multiply(m) : m);
    };
    const stalk = (height: number, radius = 0.014, x = 0, z = 0) => {
      this.stem(p, new THREE.Vector3(), new THREE.Vector3(x, height, z), radius, green, detail);
      for (let i = 0; i < (detail === 2 ? 2 : 5); i++) {
        add(leafShape, leaf, transform(x * i / 5, height * (0.12 + i * 0.13), z * i / 5, 0.75, i * 2.4, i % 2 ? -0.85 : 0.85));
      }
    };

    if (id === 'rose') {
      stalk(1.12, 0.021);
      stalk(0.79, 0.014, -0.24, 0.1);
      const petalMaterial = this.petalMat('rose-petal', '#cd6680', '#e47599', '#9e3553');
      const innerPetal = this.petalMat('rose-inner', '#9f3256', '#c04a70', '#7f2846');
      for (const [x, y, z, size] of [[0, 1.12, 0, 1], [-0.24, 0.79, 0.1, 0.63]]) {
        const head = transform(x, y, z, -0.48, 0, 0.1, size);
        const count = detail === 2 ? 13 : detail === 1 ? 24 : 39;
        for (let i = 0; i < count; i++) {
          const t = i / (count - 1);
          const angle = i * GOLDEN_ANGLE;
          const length = 0.054 + t * 0.137;
          const radius = 0.007 + t * 0.051;
          const shape = surface(length, length * (1.02 + t * 0.25), 0.075 - t * 0.036, -t * 0.078, seg);
          add(shape, t < 0.18 ? innerPetal : petalMaterial, transform(
            Math.sin(angle) * radius, Math.cos(angle) * radius,
            0.09 - t * 0.09, 0.15 + rnd() * 0.14, 0.06 * Math.sin(angle), -angle,
          ), head);
          shape.dispose();
        }
        add(sphere, innerPetal, transform(0, 0, 0.078, 0, 0, 0, 0.023, 0.025, 0.018), head);
      }
    } else if (id === 'sunflower' || id === 'daisy') {
      const sun = id === 'sunflower';
      const height = sun ? 2.05 : 0.73;
      stalk(height, sun ? 0.035 : 0.009);
      if (sun) {
        const broad = surface(0.51, 0.37, 0.12, -0.15, seg, true, true);
        for (let i = 0; i < 4; i++) add(broad, leaf, transform(0, 0.45 + i * 0.26, 0, 1.1, i * 2.3, i % 2 ? 1.0 : -1));
        broad.dispose();
      }
      const petals = this.petalMat(sun ? 'sunflower-petal' : 'daisy-petal', sun ? '#ed9c18' : '#e7dfb6', sun ? '#ffe161' : '#fffef3', sun ? '#d7810b' : '#b8b695');
      const center = this.mat(sun ? 'sunflower-center' : 'daisy-center', sun ? '#493620' : '#d6a32a');
      const seed = this.mat(sun ? 'seed' : 'daisy-seed', sun ? '#baa054' : '#ffe574');
      const head = transform(0, height, 0, sun ? -0.27 : -0.48);
      const radius = sun ? 0.145 : 0.047;
      const petal = surface(sun ? 0.23 : 0.10, sun ? 0.058 : 0.026, 0.024, sun ? -0.09 : -0.04, seg, true);
      const count = detail === 2 ? 15 : sun ? 38 : 25;
      for (let i = 0; i < count; i++) {
        const a = i / count * Math.PI * 2;
        add(petal, petals, transform(Math.sin(a) * radius * 0.83, Math.cos(a) * radius * 0.83, -0.015, rnd() * 0.25, 0, -a), head);
      }
      add(sphere, center, transform(0, 0, 0, 0, 0, 0, radius, radius, radius * 0.4), head);
      if (detail < 2) {
        const n = detail === 0 ? sun ? 240 : 50 : 42;
        for (let i = 1; i < n; i++) {
          const r = Math.sqrt(i / n) * radius * 0.94;
          const a = GOLDEN_ANGLE * i;
          const size = sun ? 0.0065 : 0.004;
          add(sphere, seed, transform(Math.cos(a) * r, Math.sin(a) * r,
            Math.sqrt(1 - (r / radius) ** 2) * radius * 0.4, 0, 0, a, size, size * 1.25, size), head);
        }
      }
      petal.dispose();
    } else if (id === 'orchid') {
      const orchid = this.petalMat('orchid-petal', '#fff6d7', '#edc9e5', '#a85299', true);
      const lip = this.petalMat('orchid-lip', '#f5c66b', '#a92778', '#852570', true);
      const leafShape = surface(0.57, 0.19, 0.2, -0.38, seg, true);
      for (let i = 0; i < 5; i++) add(leafShape, leafDark, transform(0, 0.06, 0, 0.65, i * 2.4, 0.3));
      this.stem(p, new THREE.Vector3(), new THREE.Vector3(0.22, 1.0, 0.02), 0.012, green, detail);
      const flowers = detail === 2 ? 2 : 4;
      for (let i = 0; i < flowers; i++) {
        const head = transform(0.2 + i * 0.12, 0.95 - i * 0.078, i * 0.07, -0.18, i * 0.06, i * 0.08, 0.9 - i * 0.08);
        if (i) this.stem(p, new THREE.Vector3(0.22, 1.0, 0.02), new THREE.Vector3(0.2 + i * 0.12, 0.95 - i * 0.078, i * 0.07), 0.008, green, detail);
        for (let j = 0; j < 5; j++) {
          const large = j === 1 || j === 4;
          const shape = surface(large ? 0.17 : 0.145, large ? 0.175 : 0.105, 0.03, -0.05, seg);
          add(shape, orchid, transform(0, 0, j % 2 ? 0.007 : -0.01, 0, 0, j * Math.PI * 2 / 5), head);
          shape.dispose();
        }
        const lipShape = surface(0.10, 0.09, 0.12, -0.05, seg);
        add(lipShape, lip, transform(0, -0.005, 0.012, 0.22, 0, Math.PI), head);
        add(sphere, lip, transform(0, 0.01, 0.035, 0, 0, 0, 0.022, 0.033, 0.022), head);
        lipShape.dispose();
      }
      leafShape.dispose();
    } else if (id === 'adenium') {
      const bark = this.mat('adenium-bark', '#968e70', 0);
      const points = [new THREE.Vector2(0.14, 0), new THREE.Vector2(0.19, 0.08),
        new THREE.Vector2(0.16, 0.26), new THREE.Vector2(0.075, 0.48), new THREE.Vector2(0.042, 0.72)];
      const trunk = new THREE.LatheGeometry(points, detail === 0 ? 12 : 7);
      p.add(trunk, bark);
      trunk.dispose();
      const petals = this.petalMat('adenium-petal', '#fff4ca', '#e84d87', '#bf376b');
      for (let branch = 0; branch < 4; branch++) {
        const a = branch * 2.2;
        const x = Math.cos(a) * 0.22;
        const z = Math.sin(a) * 0.16;
        const y = 0.72 + rnd() * 0.16;
        this.stem(p, new THREE.Vector3(0, 0.38, 0), new THREE.Vector3(x, y, z), 0.032, bark, detail);
        for (let j = 0; j < 3; j++) add(leafShape, leafDark, transform(x, y - 0.06, z, 0.85, j * 2.1, 0, 0.75));
        const head = transform(x, y + 0.15, z + 0.17, -0.25, a * 0.12);
        const shape = surface(0.19, 0.18, 0.026, -0.02, seg);
        for (let j = 0; j < 5; j++) add(shape, petals, transform(0, 0, 0, 0.3, 0, j * Math.PI * 2 / 5), head);
        add(sphere, this.mat('adenium-throat', '#efd087'), transform(0, 0, 0.01, 0, 0, 0, 0.023), head);
        shape.dispose();
      }
    } else if (id === 'lavender') {
      const flower = this.mat('lavender-bloom', '#9171b1');
      const light = this.mat('lavender-light', '#c1a2d6');
      const n = detail === 2 ? 4 : 9;
      for (let i = 0; i < n; i++) {
        const angle = i * GOLDEN_ANGLE;
        const x = Math.cos(angle) * 0.17;
        const z = Math.sin(angle) * 0.17;
        const h = 0.47 + rnd() * 0.35;
        this.stem(p, new THREE.Vector3(), new THREE.Vector3(x, h, z), 0.007, green, detail);
        const rings = detail === 0 ? 9 : 5;
        for (let ring = 0; ring < rings; ring++) {
          for (let side = 0; side < 3; side++) {
            const a = side * Math.PI * 2 / 3 + ring;
            add(sphere, ring % 3 ? flower : light,
              transform(x + Math.cos(a) * 0.024, h - ring * 0.022, z + Math.sin(a) * 0.024,
                0, 0, a, 0.022 - ring * 0.0005, 0.027, 0.018));
          }
        }
        add(leafShape, leaf, transform(x * 0.4, 0.1, z * 0.4, 0.4, angle, 0, 0.32, 0.9, 0.5));
      }
    } else if (id === 'hydrangea') {
      const blue = this.petalMat('hydrangea-blue', '#eee8d4', '#91bce1', '#6599c9');
      const blue2 = this.petalMat('hydrangea-lilac', '#f5efd9', '#b6afd6', '#8e87b7');
      const broad = surface(0.38, 0.27, 0.1, -0.15, seg, true, true);
      for (let branch = 0; branch < 3; branch++) {
        const bx = (branch - 1) * 0.26;
        const y = branch === 1 ? 1.05 : 0.8;
        stalk(y, 0.021, bx);
        for (let i = 0; i < 4; i++) add(broad, leafDark, transform(bx, y * 0.7, 0, 1, i * 2.2, 0));
        const n = detail === 2 ? 12 : detail === 1 ? 23 : 43;
        const floret = surface(0.08, 0.086, 0.015, -0.02, Math.min(seg, 5));
        for (let i = 0; i < n; i++) {
          const angle = i * GOLDEN_ANGLE;
          const vy = 1 - 2 * (i + 0.5) / n;
          const r = Math.sqrt(1 - vy * vy);
          const normal = new THREE.Vector3(Math.cos(angle) * r, vy, Math.sin(angle) * r);
          const head = new THREE.Matrix4().compose(
            normal.clone().multiplyScalar(0.22).add(new THREE.Vector3(bx, y, 0)),
            new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal),
            new THREE.Vector3(1, 1, 1),
          );
          for (let j = 0; j < 4; j++) add(floret, i % 3 ? blue : blue2, transform(0, 0, 0, 0, 0, j * Math.PI / 2), head);
        }
        floret.dispose();
      }
      broad.dispose();
    } else if (id === 'strelitzia') {
      const orange = this.petalMat('bird-orange', '#d66b15', '#ffbe38', '#de6520');
      const blue = this.mat('bird-blue', '#454bc2');
      const broad = surface(0.75, 0.29, 0.1, -0.26, seg, true);
      for (let i = 0; i < 5; i++) {
        const h = 0.55 + rnd() * 0.5;
        const a = i * 2.2;
        const x = Math.cos(a) * 0.18;
        const z = Math.sin(a) * 0.14;
        this.stem(p, new THREE.Vector3(), new THREE.Vector3(x, h, z), 0.014, green, detail);
        add(broad, leafDark, transform(x, h, z, 0.35, a, -0.15));
      }
      stalk(1.68, 0.022, 0.09);
      const beak = surface(0.48, 0.085, 0.02, 0, seg, true);
      add(beak, this.mat('bird-bract', '#496f48'), transform(0.03, 1.68, 0.07, 0.15, 0, -1.4));
      const petal = surface(0.4, 0.048, 0.02, -0.02, seg, true);
      for (let i = 0; i < 4; i++) add(petal, orange, transform(0.11 + i * 0.026, 1.70, 0.07, 0.07, 0, -0.6 + i * 0.27));
      add(petal, blue, transform(0.16, 1.71, 0.095, 0.1, 0, -0.8, 0.8));
      broad.dispose();
      beak.dispose();
      petal.dispose();
    }
    leafShape.dispose();
    sphere.dispose();
    return p.finish();
  }

  private tree(id: TreeId, detail: Detail): Part[] {
    const p = new Painter();
    const random = seededRandom(id === 'birch' ? 184 : id === 'maple' ? 391 : 572);
    const birch = id === 'birch';
    const willow = id === 'willow';
    const height = birch ? 8.5 : willow ? 8.9 : 6.3;
    const bark = this.mat(birch ? 'birch-bark' : 'bark', birch ? '#e8e3cc' : '#746c55', 0);
    const foliage = this.mat(`${id}-leaf`, birch ? '#859c48' : willow ? '#7f9845' : '#b56853', 0.031);
    const light = this.mat(`${id}-leaf-light`, birch ? '#b0b662' : willow ? '#a4b366' : '#d89962', 0.028);
    const leaf = id === 'maple' ? mapleLeaf() : surface(
      willow ? 0.38 : 0.29, willow ? 0.06 : 0.19, 0.035, -0.05, 3, true,
    );
    const cylinder = (start: THREE.Vector3, end: THREE.Vector3, bottom: number, top: number) => {
      const delta = end.clone().sub(start);
      const geom = new THREE.CylinderGeometry(top, bottom, delta.length(), detail === 0 ? 8 : 5);
      const m = new THREE.Matrix4().compose(
        start.clone().lerp(end, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, delta.normalize()), new THREE.Vector3(1, 1, 1),
      );
      p.add(geom, bark, m);
      geom.dispose();
    };
    const trunkTop = new THREE.Vector3(0.25, height * 0.85, 0.12);
    cylinder(new THREE.Vector3(), trunkTop, birch ? 0.20 : 0.36, 0.055);
    if (detail === 2) {
      const crown = surface(0.39, 0.27, 0.025, -0.05, 2, true);
      for (let i = 0; i < 108; i++) {
        const a = i * GOLDEN_ANGLE;
        const vertical = 1 - 2 * (i + 0.5) / 108;
        const radius = Math.sqrt(1 - vertical * vertical) * (willow ? 3.5 : birch ? 2.2 : 3.1);
        p.add(crown, i % 3 ? foliage : light, transform(
          Math.cos(a) * radius, height * 0.73 + vertical * 2.1, Math.sin(a) * radius,
          random() * 3.14, a, random() * 6.28, birch ? 3.5 : 4.3,
        ));
      }
      crown.dispose();
      leaf.dispose();
      return p.finish();
    }
    if (birch && detail < 2) {
      const scar = this.mat('birch-scar', '#675f50', 0);
      const scarShape = new THREE.CylinderGeometry(0.201, 0.204, 0.047, 6, 1, true, 0, 1.2);
      for (let i = 0; i < 15; i++) p.add(scarShape, scar, transform(0, 0.25 + i * 0.2, 0, 0, i * 2.1, 0));
      scarShape.dispose();
    }
    const branches = 10;
    for (let i = 0; i < branches; i++) {
      const angle = i * GOLDEN_ANGLE;
      const y = height * (0.32 + i / branches * 0.52);
      const spread = (willow ? 3.4 : birch ? 2.0 : 2.9) * (1 - i / branches * 0.38);
      const tip = new THREE.Vector3(Math.cos(angle) * spread, y + 1.3, Math.sin(angle) * spread);
      cylinder(new THREE.Vector3(0.1, y - 0.7, 0), tip, 0.075, 0.009);
      const leaves = detail === 1 ? 55 : 120;
      for (let j = 0; j < leaves; j++) {
        const az = random() * Math.PI * 2;
        const rad = Math.sqrt(random()) * (birch ? 1.25 : 1.65);
        const x = tip.x + Math.cos(az) * rad;
        const z = tip.z + Math.sin(az) * rad;
        const ly = tip.y + (random() - 0.36) * (birch ? 2.1 : 1.5) - (willow ? random() * 3.5 : 0);
        const scale = detail === 1 ? 1.8 : 1.4;
        p.add(leaf, j % 4 === 0 ? light : foliage,
          transform(x, ly, z, willow ? Math.PI * 0.84 : 0.5 + random() * 1.9, random() * 6.28, random() * 6.28, scale));
      }
      if (willow && detail < 2) {
        for (let j = 0; j < 4; j++) {
          const start = tip.clone().add(new THREE.Vector3((random() - 0.5) * 1.8, 0.2, (random() - 0.5) * 1.8));
          cylinder(start, start.clone().add(new THREE.Vector3(0.12, -2.5 - random(), 0.1)), 0.015, 0.004);
        }
      }
    }
    leaf.dispose();
    return p.finish();
  }

  get(id: SpeciesId, detail: Detail = 0): Part[] {
    const key = `${id}-${detail}`;
    const cached = this.models.get(key);
    if (cached) return cached;
    const parts = id === 'birch' || id === 'maple' || id === 'willow'
      ? this.tree(id, detail) : this.flower(id, detail);
    this.models.set(key, parts);
    return parts;
  }

  model(id: SpeciesId, detail: Detail = 0): THREE.Group {
    const group = new THREE.Group();
    for (const part of this.get(id, detail)) {
      const mesh = new THREE.Mesh(part.geometry, part.material);
      mesh.castShadow = detail === 0;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }

  instances(id: SpeciesId, placements: readonly InstancePlacement[], detail: Detail): THREE.Group {
    const group = new THREE.Group();
    for (const part of this.get(id, detail)) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, placements.length);
      placements.forEach((placement, i) => {
        mesh.setMatrixAt(i, transform(placement.x, placement.y, placement.z, 0, placement.rotation, 0, placement.scale));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = detail === 0;
      mesh.receiveShadow = detail < 2;
      group.add(mesh);
    }
    return group;
  }

  lod(id: SpeciesId, placements: readonly InstancePlacement[], x: number, z: number, tree = false): THREE.LOD {
    const lod = new THREE.LOD();
    lod.position.set(x, 0, z);
    const relative = placements.map(p => ({ ...p, x: p.x - x, z: p.z - z }));
    lod.addLevel(this.instances(id, relative, 0), 0);
    lod.addLevel(this.instances(id, relative, 1), tree ? 26 : 14, 0.12);
    lod.addLevel(this.instances(id, relative, 2), tree ? 58 : 40, 0.12);
    lod.addLevel(new THREE.Group(), tree ? 180 : 100, 0.12);
    return lod;
  }

  dispose(): void {
    this.models.forEach(parts => parts.forEach(p => p.geometry.dispose()));
    this.materials.forEach(material => material.dispose());
    this.textures.forEach(texture => texture.dispose());
  }
}
