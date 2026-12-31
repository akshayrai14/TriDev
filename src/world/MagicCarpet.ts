import * as THREE from 'three';
import type { MaterialMaps } from './geometry';

const WIDTH = 1.5;
const LENGTH = 2.3;
const HALF_W = WIDTH / 2;
const HALF_L = LENGTH / 2;
const COLS = 48;
const ROWS = 32;
const THICKNESS = 0.025;
export const CARPET_DECK = THICKNESS / 2;
const FRINGE_PER_END = COLS;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const finite = (value: number) => Number.isFinite(value);

export class MagicCarpet {
  readonly group = new THREE.Group();
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly tassels: THREE.InstancedMesh;
  private readonly tasselGeometry: THREE.BufferGeometry;
  private readonly tasselMaterial: THREE.MeshStandardMaterial;
  private readonly position: THREE.BufferAttribute;
  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3(1, 1, 1);
  private readonly tasselPosition = new THREE.Vector3();
  private readonly tasselSwing = new THREE.Euler();
  private lastShapeAt = -Infinity;
  private resting = false;

  constructor({ color, height }: MaterialMaps) {
    this.geometry = this.createClothGeometry();
    this.material = new THREE.MeshStandardMaterial({
      map: color,
      bumpMap: height,
      bumpScale: 0.009,
      metalnessMap: height,
      emissiveMap: height,
      emissive: '#ffbe50',
      emissiveIntensity: 0,
      roughness: 0.68,
      metalness: 0.26,
      side: THREE.DoubleSide,
    });
    // Dye the ground black without darkening the raised embroidery or its magical glow.
    this.material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        float thread = smoothstep(0.30, 0.78, diffuseColor.g);
        vec3 silk = vec3(0.004, 0.005, 0.007) + 0.022 * diffuseColor.g;
        diffuseColor.rgb = mix(silk, diffuseColor.rgb, thread);`);
    };
    const mesh = new THREE.Mesh(this.geometry, this.material);
    mesh.name = 'Banarasi flying carpet';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);

    this.tasselGeometry = new THREE.CylinderGeometry(0.006, 0.011, 0.105, 5, 1);
    this.tasselGeometry.translate(0, -0.0525, 0);
    this.tasselMaterial = new THREE.MeshStandardMaterial({ color: '#e4bf86', roughness: 0.78, metalness: 0.12 });
    this.tassels = new THREE.InstancedMesh(this.tasselGeometry, this.tasselMaterial, FRINGE_PER_END * 2);
    this.tassels.name = 'Carpet tassels and fringe';
    this.tassels.castShadow = true;
    this.tassels.frustumCulled = false;
    this.group.add(this.tassels);
    this.position = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    this.update(0, 1, 0, 0);
  }

  lightThreads(amount: number) {
    this.material.emissiveIntensity = amount;
    this.tasselMaterial.emissive.copy(this.material.emissive).multiplyScalar(amount * 0.45);
  }

  update(time: number, unroll: number, speed: number, bank: number, lift = 1): void {
    if (!finite(time) || !finite(unroll) || !finite(speed) || !finite(bank)) throw new Error('A carpet update needs finite input.');
    if (this.resting === (lift === 0) && time >= this.lastShapeAt && time < this.lastShapeAt + 1 / 30) return;
    this.resting = lift === 0;
    this.lastShapeAt = time;
    const open = clamp01(unroll);
    const speed01 = clamp01(Math.abs(speed) / 14);
    const positions = this.position.array as Float32Array;
    const flatEnd = -HALF_L + LENGTH * open;
    const remaining = 1 - open;
    const radius = 0.055 + 0.23 * remaining;
    let p = 0;
    for (let layer = 0; layer < 2; layer++) {
      const side = layer === 0 ? 1 : -1;
      for (let r = 0; r < ROWS; r++) {
        const zRest = -HALF_L + LENGTH * r / (ROWS - 1);
        const v = r / (ROWS - 1);
        const wave = (0.01 + 0.055 * speed01) * Math.sin(time * (2.6 + speed01 * 5.5) - v * 7.5);
        const end = THREE.MathUtils.smoothstep(Math.abs(zRest + 0.1), 0.52, 0.9);
        for (let c = 0; c < COLS; c++) {
          const xRest = -HALF_W + WIDTH * c / (COLS - 1);
          const edge = Math.abs(xRest) / HALF_W;
          // The fabric is taut under the rider, free to ripple at the edges.
          const flex = Math.max(end, THREE.MathUtils.smoothstep(Math.abs(xRest), 0.29, 0.57));
          const curl = edge * edge * (0.035 + Math.abs(bank) * 0.07);
          const bankCurl = bank * xRest / HALF_W * edge * 0.06;
          const flap = v < 0.14 ? Math.sin(time * (4.5 + speed01 * 8) + xRest * 5) * speed01 * (0.14 - v) * 0.32 : 0;
          let y = side * CARPET_DECK + lift * (flex * (wave + curl + bankCurl) + flap);
          let z = zRest;
          if (zRest > flatEnd && open < 0.999) {
            const q = (zRest - flatEnd) / Math.max(0.0001, HALF_L - flatEnd);
            const theta = q * Math.PI * (4.8 + 2.4 * remaining);
            z = flatEnd + Math.sin(theta) * radius;
            y += radius * (1 - Math.cos(theta)) + 0.02;
          }
          positions[p] = xRest;
          positions[p + 1] = y;
          positions[p + 2] = z;
          p += 3;
        }
      }
    }
    this.position.needsUpdate = true;
    this.geometry.computeVertexNormals();
    if (this.geometry.boundingSphere) this.geometry.boundingSphere.radius = 2;
    this.updateTassels(time, speed01, bank, lift);
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.tassels.dispose();
    this.tasselGeometry.dispose();
    this.tasselMaterial.dispose();
  }

  private createClothGeometry(): THREE.BufferGeometry {
    const vertices = COLS * ROWS * 2;
    const positions = new Float32Array(vertices * 3);
    const uvs = new Float32Array(vertices * 2);
    const index: number[] = [];
    let k = 0;
    let u = 0;
    for (let layer = 0; layer < 2; layer++) {
      const y = layer === 0 ? CARPET_DECK : -CARPET_DECK;
      for (let r = 0; r < ROWS; r++) {
        const z = -HALF_L + LENGTH * r / (ROWS - 1);
        for (let c = 0; c < COLS; c++) {
          const x = -HALF_W + WIDTH * c / (COLS - 1);
          positions[k] = x;
          positions[k + 1] = y;
          positions[k + 2] = z;
          k += 3;
          uvs[u] = c / (COLS - 1);
          uvs[u + 1] = r / (ROWS - 1);
          u += 2;
        }
      }
      const base = layer * COLS * ROWS;
      for (let r = 0; r < ROWS - 1; r++) {
        for (let c = 0; c < COLS - 1; c++) {
          const a = base + r * COLS + c;
          const b = a + COLS;
          if (layer === 0) index.push(a, b, a + 1, a + 1, b, b + 1);
          else index.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    const back = COLS * ROWS;
    const hem = (a: number, b: number) => index.push(a, b, a + back, b, b + back, a + back);
    for (let c = 1; c < COLS; c++) {
      hem(c - 1, c);
      hem(back - c, back - c - 1);
    }
    for (let r = COLS; r < back; r += COLS) {
      hem(r, r - COLS);
      hem(r - 1, r + COLS - 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }

  private updateTassels(time: number, speed01: number, bank: number, lift: number): void {
    // The knot follows a vertex on the underside, even as the leading edge rolls up.
    for (let i = 0; i < this.tassels.count; i++) {
      const n = i % FRINGE_PER_END;
      const row = i < FRINGE_PER_END ? 0 : ROWS - 1;
      this.tasselPosition.fromBufferAttribute(this.position, (ROWS + row) * COLS + n);
      this.scale.set(1, n === 0 || n === FRINGE_PER_END - 1 ? 1.15 : 0.75 + 0.08 * Math.cos(n * 1.7), 1);
      const drag = speed01 * (0.85 + 0.14 * Math.sin(time * 7 + i));
      const sway = bank + 0.12 * Math.sin(time * 3.4 + i * 0.6);
      const flat = (row ? -1 : 1) * Math.PI / 2;
      this.quat.setFromEuler(this.tasselSwing.set(THREE.MathUtils.lerp(flat, drag, lift), 0, sway * lift));
      this.matrix.compose(this.tasselPosition, this.quat, this.scale);
      this.tassels.setMatrixAt(i, this.matrix);
    }
    this.tassels.instanceMatrix.needsUpdate = true;
  }
}

function brassMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: '#b68534',
    roughness: 0.32,
    metalness: 0.85,
    emissive: '#000000',
  });
  return material;
}

export class OilLamp {
  readonly group = new THREE.Group();
  private readonly material = brassMaterial();
  private readonly geometry: THREE.BufferGeometry;
  private readonly mesh: THREE.Mesh;
  private readonly glint: THREE.Sprite;
  private readonly glintMaterial: THREE.SpriteMaterial;
  // Just inside the spout's mouth, after createGeometry's final shift of (0, -0.05, 0.083).
  private readonly spoutTip = new THREE.Vector3(0, -0.024, 0.272);

  constructor() {
    this.geometry = this.createGeometry();
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'Old brass oil lamp';
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.group.add(this.mesh);
    this.group.name = 'Oil lamp';
    this.group.position.set(0, 0, 0);

    this.glintMaterial = new THREE.SpriteMaterial({
      color: '#ffd88a',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.glint = new THREE.Sprite(this.glintMaterial);
    this.glint.position.set(0.015, 0.07, 0.035);
    this.glint.scale.setScalar(0.075);
    this.group.add(this.glint);
  }

  setGlint(amount: number): void {
    if (!finite(amount)) throw new Error('A lamp glint needs a finite amount.');
    const glow = clamp01(amount);
    this.material.emissive.setRGB(1.0 * glow, 0.55 * glow, 0.18 * glow);
    this.glintMaterial.opacity = glow;
    this.glint.visible = glow > 0.001;
  }

  spout(out: THREE.Vector3): THREE.Vector3 {
    this.group.updateWorldMatrix(true, false);
    return out.copy(this.spoutTip).applyMatrix4(this.group.matrixWorld);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.glintMaterial.dispose();
  }

  private createGeometry(): THREE.BufferGeometry {
    const body = new THREE.SphereGeometry(0.09, 24, 14);
    body.scale(1.08, 0.62, 1.28);
    body.translate(0, 0.02, 0.035);
    const spout = new THREE.ConeGeometry(0.035, 0.22, 18, 1, false);
    spout.rotateX(Math.PI / 2);
    spout.scale(0.72, 1, 0.42);
    spout.translate(0, 0.025, 0.15);
    const lid = new THREE.SphereGeometry(0.055, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    lid.scale(1, 0.5, 1);
    lid.translate(0, 0.083, 0.025);
    const finial = new THREE.SphereGeometry(0.014, 12, 8);
    finial.translate(0, 0.117, 0.025);
    const foot = new THREE.TorusGeometry(0.062, 0.007, 8, 24);
    foot.rotateX(Math.PI / 2);
    foot.translate(0, -0.036, 0.02);
    const bandA = new THREE.TorusGeometry(0.082, 0.0035, 6, 30);
    bandA.rotateX(Math.PI / 2);
    bandA.scale(1, 1.25, 1);
    bandA.translate(0, 0.035, 0.035);
    const bandB = new THREE.TorusGeometry(0.047, 0.003, 6, 24);
    bandB.rotateX(Math.PI / 2);
    bandB.translate(0, 0.088, 0.025);
    const handle = new THREE.TorusGeometry(0.07, 0.008, 8, 28, Math.PI * 1.45);
    handle.rotateY(Math.PI / 2);
    handle.rotateZ(-0.18);
    handle.translate(0, 0.05, -0.083);
    const hinge = new THREE.CylinderGeometry(0.008, 0.008, 0.06, 10);
    hinge.rotateX(Math.PI / 2);
    hinge.translate(0, 0.083, -0.035);
    const geometry = mergeGeometries([body, spout, lid, finial, foot, bandA, bandB, handle, hinge]);
    body.dispose();
    spout.dispose();
    lid.dispose();
    finial.dispose();
    foot.dispose();
    bandA.dispose();
    bandB.dispose();
    handle.dispose();
    hinge.dispose();
    geometry.translate(0, -0.05, 0.083);
    geometry.computeVertexNormals();
    return geometry;
  }
}

function mergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let vertices = 0;
  let indices = 0;
  for (const part of parts) {
    vertices += part.getAttribute('position').count;
    indices += part.index ? part.index.count : part.getAttribute('position').count;
  }
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const uv = new Float32Array(vertices * 2);
  const index = new Uint32Array(indices);
  let vp = 0;
  let up = 0;
  let ip = 0;
  let base = 0;
  for (const part of parts) {
    const pos = part.getAttribute('position');
    const nor = part.getAttribute('normal');
    const tex = part.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      position[vp] = pos.getX(i);
      position[vp + 1] = pos.getY(i);
      position[vp + 2] = pos.getZ(i);
      if (nor) {
        normal[vp] = nor.getX(i);
        normal[vp + 1] = nor.getY(i);
        normal[vp + 2] = nor.getZ(i);
      }
      if (tex) {
        uv[up] = tex.getX(i);
        uv[up + 1] = tex.getY(i);
      }
      vp += 3;
      up += 2;
    }
    if (part.index) {
      for (let i = 0; i < part.index.count; i++) index[ip++] = base + part.index.getX(i);
    } else {
      for (let i = 0; i < pos.count; i++) index[ip++] = base + i;
    }
    base += pos.count;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeBoundingSphere();
  return geometry;
}
