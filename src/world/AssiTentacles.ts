import * as THREE from 'three';
import type { ShadowFight } from './shadowFight';

const { smoothstep } = THREE.MathUtils;
const forward = new THREE.Vector3(0, 0, 1);
const steps = 40;
const sections = Array.from({ length: steps + 1 }, (_, i) => 1 - (1 - i / steps) ** 1.32);
const cupRows = sections.map((_, i) => i >= 4 && i <= steps - 6 && i % 2 === 0);

function path(points: number[][], coil = false) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  return sections.map((u, i) => curve.getPointAt(coil ? i / steps : u));
}

// An upright crook, a reverse curl, a long outer whip and a low breaking wave.
const paths = [
  path([[1.4, 4.4, -1.3], [3.85, 6.45, -2], [5.44, 9.49, -2.7], [5.12, 12.67, -3.1],
    [6.06, 14.54, -3.5], [7.87, 14.88, -3.15], [8.85, 13.5, -2.6], [8.08, 12.39, -2.1],
    [7.11, 12.74, -1.9], [7.33, 13.53, -1.8]]),
  path([[1.5, 3.12, -1.1], [4.22, 5.15, -1.86], [6.89, 7.86, -1.39], [9.83, 8.84, -1.6],
    [12.29, 10.82, -2.3], [12.36, 12.79, -2.55], [11.16, 13.46, -2.38], [10.24, 12.59, -1.8],
    [10.65, 11.68, -1.31], [11.44, 12.02, -1.1]]),
  path([[1.6, 1.86, -1.45], [4.84, 3.61, -1.95], [8.18, 4.68, -1.39], [11.42, 5.29, -0.9],
    [14.24, 7.96, -0.5], [16.31, 8.65, -0.08], [17.59, 7.67, 0.42], [17.23, 6.14, 0.8],
    [15.89, 5.94, 0.54], [15.55, 6.85, 0.24], [16.3, 7.26, 0.13]]),
  path([[1.31, 0.52, -1.15], [4.09, 0.8, -0.23], [6.26, 1.6, 0.61], [8.76, 0.67, 1.62],
    [10.84, 1.19, 2.21], [12.42, 3.56, 2.5], [13.96, 3.93, 2.16], [14.68, 2.69, 1.46],
    [13.92, 1.99, 1.26], [13.22, 2.61, 1.05]]),
];
const high = path([[1.5, 3.12, -1.1], [3.98, 4.1, 0.48], [5.89, 5.09, 1.73], [7.39, 6.14, 2.2],
  [8.5, 7.74, 2.76], [8.37, 9.31, 3.52], [7.23, 10.44, 3.82], [5.79, 10.38, 4.02],
  [4.87, 9.27, 4.66], [5.02, 8, 5.08], [5.91, 7.69, 5.16]], true);
const low = path([[1.31, 0.52, -1.15], [3.2, 1.35, 0.1], [4.8, 2.16, 1.3], [6.07, 3.6, 1.93],
  [7.32, 4.67, 2.58], [8.8, 4.52, 3.21], [9.5, 3.31, 4.14], [9.12, 1.86, 4.96],
  [7.61, 1.17, 5.43], [6.08, 1.62, 5.9], [5.65, 2.92, 6.33]], true);
const contactRing = steps * 0.8;
const skin = ['#db7c4b', '#bd5d36', '#703137', '#0e1b30', '#23425b', '#52cabb', '#19394e', '#0e1021',
  '#263d54', '#0e1125', '#1b344f', '#13364c', '#0d182f', '#2b7e80', '#8e433b', '#c8693f'];
const spokes = skin.length;
export const tentacleRibs = skin.map((hex, j) => {
  const angle = j * 2 * Math.PI / spokes;
  return { color: new THREE.Color(hex), cos: Math.cos(angle), sin: Math.sin(angle), ridge: j === 5 || j === 13 ? 1.12 : 1 };
});
export const tentacleBand = (i: number) => i % 3 === 1 ? 0.72 : 1;

function sucker() {
  const p = [], c = [], index = [];
  const n = 12;
  for (const [r, z, tone] of [[1, 0, 0xa64c31], [0.88, 0.36, 0xffce84], [0.56, 0.34, 0xffedbb], [0.42, 0.19, 0x672f2c]]) {
    const color = new THREE.Color(tone);
    for (let i = 0; i < n; i++) {
      const a = i * 2 * Math.PI / n;
      const v = p.length / 3, next = i < n - 1 ? v + 1 : v + 1 - n;
      p.push(r * Math.cos(a), r * Math.sin(a), z);
      c.push(color.r, color.g, color.b);
      if (v >= n) index.push(v - n, next - n, v, v, next - n, next);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setIndex(index);
  return g;
}

/** The fan and attacks share one skin. The wind-up and river lane telegraph the strike. */
export class AssiTentacles {
  readonly group = new THREE.Group();
  readonly contact = new THREE.Vector3();
  private readonly points = sections.map(() => new THREE.Vector3());
  private readonly strike = new THREE.CatmullRomCurve3(Array.from({ length: 11 }, () => new THREE.Vector3()));
  private readonly sample = new THREE.Vector3();
  private readonly tangent = new THREE.Vector3();
  private readonly upper = new THREE.Vector3();
  private readonly previous = new THREE.Vector3();
  private readonly front = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly cup = new THREE.Object3D();
  readonly wet = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.31, metalness: 0.09 });
  private readonly body = new THREE.Mesh(new THREE.BufferGeometry(), this.wet);
  readonly cups = new THREE.InstancedMesh(sucker(), new THREE.MeshBasicMaterial({ vertexColors: true }),
    cupRows.filter(Boolean).length * 2 * 2 * paths.length);
  private readonly vertices = sections.length * spokes * 2 * paths.length;
  private readonly positions = new THREE.BufferAttribute(new Float32Array(this.vertices * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly normals = new THREE.BufferAttribute(new Float32Array(this.vertices * 3), 3).setUsage(THREE.DynamicDrawUsage);

  constructor() {
    const colors = [], faces = [];
    for (let limb = 0; limb < 2 * paths.length; limb++) {
      for (let i = 0; i <= steps; i++) for (let j = 0; j < spokes; j++) {
        const { color } = tentacleRibs[j];
        const shade = tentacleBand(i);
        const a = colors.length / 3, b = j === spokes - 1 ? a + 1 - spokes : a + 1;
        colors.push(color.r * shade, color.g * shade, color.b * shade);
        if (i === 0) continue;
        if (limb % 2) faces.push(a - spokes, b - spokes, a, a, b - spokes, b);
        else faces.push(a - spokes, a, b - spokes, a, b, b - spokes);
      }
    }
    this.body.name = 'Assi / tide fan';
    const g = this.body.geometry;
    g.setAttribute('position', this.positions);
    g.setAttribute('normal', this.normals);
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.setIndex(faces);
    this.cups.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.body.frustumCulled = this.cups.frustumCulled = false;
    this.group.add(this.body, this.cups);
  }

  private whip(lash: boolean, side: number, target: THREE.Vector3, width: number, radius: number, power: number, reach: number) {
    const ready = lash ? high : low;
    const x = side * target.x, y = target.y, z = target.z - radius;
    const knots = this.strike.points;
    knots[0].copy(ready[0]);
    knots[1].set(3.64, lash ? 4.78 : 1.23, 0.28);
    knots[2].set(5.57, lash ? 6.4 : 1.75, 0.21 * z);
    knots[3].set(6.57 + 0.32 * x, lash ? 6.19 : 1.48, 0.47 * z);
    knots[4].set(x + width + 2.36, y + (lash ? 1.38 : -0.56), 0.72 * z);
    knots[5].set(x + width + 1.84, y + (lash ? 0.47 : -0.23), z - 0.97);
    // The thick belly, not the tip, strikes the lane. The symmetric last
    // spans keep its front normal pointed at Adi at knot 8 (ring 32).
    knots[6].set(x + 1.19 * width, y, z - 0.19);
    knots[7].set(x + 0.65 * width, y, z);
    knots[8].set(x, y, z);
    knots[9].set(x - 0.65 * width, y, z);
    knots[10].set(x - 1.19 * width, y, z - 0.19);
    const arc = 4 * reach * (1 - reach);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const p = this.points[i].multiplyScalar(1 - power).addScaledVector(ready[i], power - reach)
        .addScaledVector(this.strike.getPoint(t, this.sample), reach);
      const swing = arc * smoothstep(t, 0, 0.74);
      p.x += swing * (lash ? 2.58 : 3.54);
      p.y += swing * (lash ? 1.92 - 3.59 * reach : -0.51);
      p.z += arc * 1.5 * Math.sin(Math.PI * t);
    }
  }

  pose(time: number, fight: ShadowFight, target: THREE.Vector3, rise: number, still: boolean, intro: boolean): void {
    const { phase, progress: p } = fight;
    const t = still ? 0 : time;
    const lash = fight.attack === 'lash';
    // Positive lane is world +Z, i.e. -X after the keeper turns toward Adi.
    const active = (lash ? 2 : 6) + (fight.side === 1 ? 1 : 0);
    const returning = phase === 'recover' || phase === 'hurt';
    const power = intro ? 0 : phase === 'warning' ? smoothstep(p, 0, 0.89) : phase === 'swing' ? 1
      : returning ? 1 - smoothstep(p, 0.29, 0.96) : 0;
    const reach = intro ? 0 : phase === 'swing' ? p * p * (2 - p) : returning ? 1 - smoothstep(p, 0.1, 0.69) : 0;
    const rage = fight.enraged ? (phase === 'throw' ? smoothstep(p, 0, 0.15) : 1) * rise : 0;
    const open = smoothstep(rise, 0.06, 0.94);
    const width = 0.57 + open * (0.43 + 0.115 * rage + 0.032 * power);
    const height = 0.42 + open * (0.58 + 0.065 * rage);
    const impactRadius = lash ? 0.66 : 0.77;
    this.wet.emissive.setRGB(0.041 * rage, 0.008, 0.012);
    this.cups.material.color.setRGB(1 + 0.66 * rage, 0.99 - 0.45 * rage, 0.91 - 0.64 * rage);
    let v = 0, cupIndex = 0;
    for (let limb = 0; limb < 2 * paths.length; limb++) {
      const side = limb % 2 ? -1 : 1, index = Math.floor(limb / 2);
      const rest = paths[index], points = this.points;
      const wave = t * (1.22 + index * 0.077) + side * 0.97 + index * 2.31;
      points[0].copy(rest[0]);
      // Bend successive rest tangents so the curl opens without stretching.
      for (let i = 1; i <= steps; i++) {
        const u = sections[i], a = rest[i - 1], b = rest[i];
        const bend = u * (0.31 * Math.sin(wave - u * 6.7) + 0.12 * power)
          + smoothstep(u, 0.53, 1) * Math.sin(1.32 * wave - u * 3.4) * 1.23;
        const cos = Math.cos(bend), sin = Math.sin(bend);
        const x = b.x - a.x, y = b.y - a.y;
        points[i].set(points[i - 1].x + (x * cos - y * sin) * width,
          points[i - 1].y + (x * sin + y * cos) * height,
          b.z + u * (1.32 * Math.sin(wave - 4.5 * u) + 0.87 * power));
      }
      if (limb === active && power > 0) this.whip(lash, side, target, fight.radius, impactRadius, power, reach);
      const fired = limb === active ? reach : 0;
      const swell = limb === active ? 0.39 * power + 0.61 * reach : 0;
      for (let i = 0; i <= steps; i++) {
        const u = sections[i], p = points[i];
        const tangent = this.tangent.subVectors(points[Math.min(steps, i + 1)], points[Math.max(0, i - 1)]).normalize();
        const upper = this.upper.set(-tangent.y, tangent.x, 0).normalize();
        // When the shaft points straight at the camera its projected tangent
        // reverses. Transport the last frame and roll at most 45° per ring.
        if (fired && i && i < contactRing) {
          const from = this.previous.projectOnPlane(tangent).normalize();
          if (from.dot(upper) < Math.SQRT1_2) {
            const turn = this.normal.crossVectors(tangent, from);
            const sign = turn.dot(upper) < 0 ? -1 : 1;
            upper.copy(from).addScaledVector(turn, sign).normalize();
          }
        }
        this.previous.copy(upper);
        const front = this.front.crossVectors(tangent, upper);
        // Keep the blue flank in view, with a full-radius rib facing the rider at contact.
        const roll = THREE.MathUtils.lerp(-0.65 + 0.21 * Math.sin(wave - u * 7), -Math.PI / 4, fired * smoothstep(i, 12, 26));
        const cos = Math.cos(roll), sin = Math.sin(roll);
        const taper = (1.38 + index * 0.06) * (1 - u) ** 0.88 * (i % 3 === 1 ? 0.955 : 1);
        const striking = (impactRadius + 0.69 * Math.max(0, 1 - i / contactRing)) * (1 - smoothstep(i, 34, steps));
        const radius = taper * (1 - swell) + striking * swell;
        for (const rib of tentacleRibs) {
          const n = this.normal.copy(front).multiplyScalar(rib.cos * cos - rib.sin * sin)
            .addScaledVector(upper, rib.sin * cos + rib.cos * sin);
          const r = radius * rib.ridge;
          this.positions.setXYZ(v, side * (p.x + r * n.x), p.y + r * n.y, p.z + r * n.z);
          this.normals.setXYZ(v++, side * n.x, n.y, n.z);
          if (limb === active && i === contactRing && rib === tentacleRibs[2]) {
            this.contact.set(side * (p.x + r * n.x), p.y + r * n.y, p.z + r * n.z);
          }
        }
        if (!cupRows[i]) continue;
        for (let row = -1; row <= 1; row += 2) {
          const angle = roll + row * 0.338;
          const n = this.normal.copy(front).multiplyScalar(Math.cos(angle)).addScaledVector(upper, Math.sin(angle));
          n.x *= side;
          this.cup.position.set(side * p.x, p.y, p.z).addScaledVector(n, radius * 0.97);
          this.cup.quaternion.setFromUnitVectors(forward, n);
          this.cup.scale.setScalar(radius * 0.29);
          this.cup.updateMatrix();
          this.cups.setMatrixAt(cupIndex++, this.cup.matrix);
        }
      }
    }
    this.positions.needsUpdate = this.normals.needsUpdate = true;
    this.cups.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.body.geometry.dispose();
    this.wet.dispose();
    this.cups.dispose();
    this.cups.geometry.dispose();
    this.cups.material.dispose();
  }
}
