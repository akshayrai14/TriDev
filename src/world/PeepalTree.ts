import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GeometryBatch } from './geometry';
import type { WorldAssets } from './geometry';
import { seededRandom } from './math';
import {
  CHABUTRA, PEEPAL_COLLIDERS, PEEPAL_FORK, TRUNK_SIDES, barkFold, chainSegments, limbLength, limbPoint, nearestOnLimb,
  peepalChains, trunkRadiusAt,
} from './peepalMath';
import type { PeepalChain, PeepalPoint, PeepalSegment } from './peepalMath';

const LEAF_INSTANCES = 3000;
const LEAF_CLUSTER = 10;
const LEAF_TRIANGLES = LEAF_CLUSTER * 6;
const tmpPoint = { x: 0, y: 0, z: 0 };
const tunnelPoint = { x: 0, y: 0, z: 0 };
const trunkColor = new THREE.Color();
const dummy = new THREE.Object3D();
const color = new THREE.Color();
const fromVec = new THREE.Vector3();
const toVec = new THREE.Vector3();

export class PeepalTree {
  readonly group = new THREE.Group();
  readonly colliders = PEEPAL_COLLIDERS;
  private readonly assets: WorldAssets;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly leafUniforms = {
    uPeepalTime: { value: 0 },
    uPeepalWind: { value: 0 },
    uPeepalShake: { value: 0 },
  };
  private readonly leaves: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private detail: 0 | 1 | 2 = 2;
  private shakePower = 0;

  constructor(assets: WorldAssets, seed = 7) {
    if (!Number.isFinite(seed)) throw new Error('Peepal seed must be finite.');
    this.assets = assets;
    this.group.name = 'Great peepal tree of Assi Ghat';
    const chains = peepalChains(seed);
    this.group.add(this.createBark(chains));
    this.leaves = this.createLeaves(chainSegments(chains), seed);
    this.group.add(this.leaves);
    this.createShrineAndPlatform(chains.find(chain => chain.bells) ?? null);
  }

  update(time: number, wind: number): void {
    if (![time, wind].every(Number.isFinite)) throw new Error('Peepal updates must be finite.');
    this.shakePower = Math.max(0, this.shakePower - 0.011);
    this.leafUniforms.uPeepalTime.value = time;
    this.leafUniforms.uPeepalWind.value = this.detail === 0 ? wind * 0.25 : wind;
    this.leafUniforms.uPeepalShake.value = this.shakePower;
  }

  setDetail(level: 0 | 1 | 2): void {
    if (level !== 0 && level !== 1 && level !== 2) throw new Error('Peepal detail must be 0, 1 or 2.');
    this.detail = level;
    this.leaves.count = level === 2 ? LEAF_INSTANCES : level === 1 ? Math.floor(LEAF_INSTANCES * 0.6) : Math.floor(LEAF_INSTANCES * 0.3);
    this.group.traverse(child => {
      if (child.userData.peepalDetail === 'shrine') child.visible = level === 2;
    });
  }

  shake(amount: number): void {
    if (!Number.isFinite(amount)) throw new Error('Shake amount must be finite.');
    this.shakePower = Math.min(1.6, Math.max(this.shakePower, Math.max(0, amount)));
  }

  dispose(): void {
    this.assets.disposeBatches(this.group);
    this.geometries.forEach(geometry => geometry.dispose());
    this.materials.forEach(material => material.dispose());
    this.textures.forEach(texture => texture.dispose());
  }

  private createBark(chains: readonly PeepalChain[]): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
    const parts: THREE.BufferGeometry[] = [];
    for (const chain of chains) {
      if (chain.radii[0] < 0.03) continue;
      parts.push(this.chainGeometry(chain));
    }
    const geometry = mergeGeometries(parts, false);
    parts.forEach(part => part.dispose());
    if (!geometry) throw new Error('The peepal bark could not be assembled.');
    geometry.computeBoundingSphere();
    this.geometries.push(geometry);
    const material = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: this.barkTexture(),
      vertexColors: true,
      roughness: 0.91,
      metalness: 0.02,
    });
    this.materials.push(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'fluted peepal bark';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  /**
   * One seamless tube along a chain: a centripetal Catmull-Rom path, rings carried along it by parallel transport,
   * flutes keyed to height and length (never to the leg), and a closed tip - so joints never open or step.
   */
  private chainGeometry(chain: PeepalChain): THREE.BufferGeometry {
    const { points, radii, depth } = chain;
    const radial = depth === 0 ? TRUNK_SIDES : depth === 1 ? 14 : depth === 2 ? 10 : depth === 3 ? 6 : 5;
    const perLeg = depth <= 2 ? 5 : 2;
    const legs = points.length - 1;
    const curve = legs > 1
      ? new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p.x, p.y, p.z)), false, 'centripetal')
      : null;
    const centres: THREE.Vector3[] = [];
    const widths: number[] = [];
    for (let i = 0; i < legs; i++) {
      for (let k = 0; k < perLeg; k++) {
        const f = k / perLeg;
        const from = points[i];
        const to = points[i + 1];
        centres.push(curve
          ? curve.getPoint((i + f) / legs)
          : new THREE.Vector3(from.x + (to.x - from.x) * f, from.y + (to.y - from.y) * f, from.z + (to.z - from.z) * f));
        widths.push(radii[i] + (radii[i + 1] - radii[i]) * f);
      }
    }
    const last = points[legs];
    centres.push(new THREE.Vector3(last.x, last.y, last.z));
    widths.push(radii[legs]);

    // The trunk closes in a low dome that is the fork's saddle; everything else ends in a short, blunt tip.
    const capRings: readonly (readonly [number, number])[] = depth === 0
      ? [[0.17, 0.86], [0.3, 0.56]]
      : [[0.45, 0.55]];
    const capTip = depth === 0 ? 0.4 : 0.8;
    const rings = centres.length;
    const perRing = radial + 1;
    const vertexCount = (rings + capRings.length) * perRing + 1;
    const positions = new Float32Array(vertexCount * 3);
    const normals = new Float32Array(vertexCount * 3);
    const uvs = new Float32Array(vertexCount * 2);
    const colors = new Float32Array(vertexCount * 3);
    const tangent = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const binormal = new THREE.Vector3();
    const out = new THREE.Vector3();
    const shading = new THREE.Vector3();
    let travelled = 0;
    let v = 0;
    const around = depth === 0 ? 3 : 1;
    const writeRing = (centre: THREE.Vector3, radius: number, lift: number, tilt: number) => {
      for (let j = 0; j <= radial; j++) {
        const a = j / radial * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        out.set(normal.x * ca + binormal.x * sa, normal.y * ca + binormal.y * sa, normal.z * ca + binormal.z * sa);
        const fold = depth === 0 ? barkFold(a, centre.y) : 1 + Math.sin(a * 4 + travelled * 0.9) * 0.035;
        const r = radius * fold;
        positions[v * 3] = centre.x + out.x * r + tangent.x * lift;
        positions[v * 3 + 1] = centre.y + out.y * r + tangent.y * lift;
        positions[v * 3 + 2] = centre.z + out.z * r + tangent.z * lift;
        shading.copy(out).addScaledVector(tangent, tilt).normalize();
        normals[v * 3] = shading.x;
        normals[v * 3 + 1] = shading.y;
        normals[v * 3 + 2] = shading.z;
        uvs[v * 2] = j / radial * around;
        uvs[v * 2 + 1] = (travelled + lift) * 0.4;
        // Pale, silvery bark: the texture carries the tone; the vertex colour darkens flute valleys and undersides
        // like soft occlusion, and greens the shady foot of the trunk with a little moss.
        const valley = depth === 0 ? 0.8 + 0.2 * Math.min(1, Math.max(0, (fold - 0.87) / 0.26)) : 0.9 + 0.08 * Math.sin(a * 3);
        const shade = valley * (0.82 + 0.18 * (out.y * 0.5 + 0.5));
        const moss = depth === 0
          ? Math.min(1, Math.max(0, (2.2 - centre.y) / 1.3)) * Math.min(1, Math.max(0, (-out.z - 0.05) / 0.5)) * 0.35
          : 0;
        trunkColor.setRGB(shade * (1 - moss) + 0.5 * moss, 0.97 * shade * (1 - moss) + 0.66 * moss, 0.92 * shade * (1 - moss) + 0.38 * moss);
        colors[v * 3] = trunkColor.r;
        colors[v * 3 + 1] = trunkColor.g;
        colors[v * 3 + 2] = trunkColor.b;
        v++;
      }
    };
    for (let i = 0; i < rings; i++) {
      tangent.copy(centres[Math.min(rings - 1, i + 1)]).sub(centres[Math.max(0, i - 1)]).normalize();
      if (i === 0) {
        const reference = Math.abs(tangent.y) > 0.9 ? out.set(1, 0, 0) : out.set(0, 1, 0);
        normal.copy(reference).addScaledVector(tangent, -reference.dot(tangent)).normalize();
      } else {
        travelled += centres[i].distanceTo(centres[i - 1]);
        normal.addScaledVector(tangent, -normal.dot(tangent)).normalize();
      }
      binormal.crossVectors(tangent, normal).normalize();
      writeRing(centres[i], widths[i], 0, 0);
    }
    const end = centres[rings - 1];
    const endRadius = widths[rings - 1];
    for (const [lift, scale] of capRings) writeRing(end, endRadius * scale, endRadius * lift, (1 - scale) * 1.8);
    positions[v * 3] = end.x + tangent.x * endRadius * capTip;
    positions[v * 3 + 1] = end.y + tangent.y * endRadius * capTip;
    positions[v * 3 + 2] = end.z + tangent.z * endRadius * capTip;
    normals[v * 3] = tangent.x;
    normals[v * 3 + 1] = tangent.y;
    normals[v * 3 + 2] = tangent.z;
    uvs[v * 2] = 0.5;
    uvs[v * 2 + 1] = (travelled + endRadius * capTip) * 0.4;
    colors[v * 3] = 0.86;
    colors[v * 3 + 1] = 0.83;
    colors[v * 3 + 2] = 0.78;
    const tip = v;

    const indices: number[] = [];
    const bands = rings + capRings.length;
    for (let ring = 0; ring < bands - 1; ring++) {
      for (let j = 0; j < radial; j++) {
        const a = ring * perRing + j;
        const b = a + 1;
        const d = a + perRing;
        const e = d + 1;
        // Counter-clockwise seen from outside, so the bark faces out.
        indices.push(a, b, d, b, e, d);
      }
    }
    const rim = (bands - 1) * perRing;
    for (let j = 0; j < radial; j++) indices.push(rim + j, rim + j + 1, tip);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    return geometry;
  }

  private createLeaves(skeleton: readonly PeepalSegment[], seed: number): THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
    const geometry = this.leafSprayGeometry();
    this.geometries.push(geometry);
    const material = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.58,
      metalness: 0,
      side: THREE.DoubleSide,
      vertexColors: true,
    });
    material.onBeforeCompile = shader => {
      shader.uniforms.uPeepalTime = this.leafUniforms.uPeepalTime;
      shader.uniforms.uPeepalWind = this.leafUniforms.uPeepalWind;
      shader.uniforms.uPeepalShake = this.leafUniforms.uPeepalShake;
      shader.vertexShader = `attribute float aFlutterWeight;
attribute float aLeafPhase;
uniform float uPeepalTime;
uniform float uPeepalWind;
uniform float uPeepalShake;
${shader.vertexShader}`;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec3 peepalOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          peepalOrigin = instanceMatrix[3].xyz;
        #endif
        float leafPulse = sin(uPeepalTime * (8.0 + aLeafPhase * 1.7) + aLeafPhase + peepalOrigin.x * .21 + peepalOrigin.z * .33);
        float sprayPulse = sin(uPeepalTime * 1.15 + peepalOrigin.x * .17 + peepalOrigin.z * .11);
        transformed.x += leafPulse * aFlutterWeight * (0.035 + uPeepalWind * 0.085 + uPeepalShake * 0.12);
        transformed.z += cos(uPeepalTime * 7.0 + aLeafPhase) * aFlutterWeight * (0.018 + uPeepalShake * 0.055);
        transformed.xz += vec2(sprayPulse, cos(uPeepalTime * .92 + peepalOrigin.z)) * max(position.y, 0.0) * (0.012 + uPeepalWind * 0.022 + uPeepalShake * 0.035);
      `);
    };
    material.customProgramCacheKey = () => 'peepal-leaf-flutter';
    this.materials.push(material);
    const mesh = new THREE.InstancedMesh(geometry, material, LEAF_INSTANCES);
    mesh.name = 'trembling peepal leaf sprays';
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    const random = seededRandom(Math.trunc(seed) + 901);
    const tips = skeleton.filter(segment => segment.depth >= 3 || (segment.depth === 2 && segment.to.y > 8));
    let placed = 0;
    let attempts = 0;
    while (placed < LEAF_INSTANCES && attempts < LEAF_INSTANCES * 8) {
      attempts++;
      const segment = tips[Math.floor(random() * tips.length) % tips.length];
      const t = 0.3 + random() * 0.8;
      tmpPoint.x = segment.from.x + (segment.to.x - segment.from.x) * t + (random() - 0.5) * 2.3;
      tmpPoint.y = segment.from.y + (segment.to.y - segment.from.y) * t + (random() - 0.45) * 1.3;
      tmpPoint.z = segment.from.z + (segment.to.z - segment.from.z) * t + (random() - 0.5) * 2.3;
      if (this.inWalkingTunnel(tmpPoint)) continue;
      dummy.position.set(tmpPoint.x, tmpPoint.y, tmpPoint.z);
      dummy.rotation.set((random() - 0.5) * 0.7, random() * Math.PI * 2, (random() - 0.5) * 0.6);
      const scale = 0.85 + random() * 0.55;
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);
      // Mostly deep, glossy green; a few coppery new leaves and a few yellowing old ones.
      if (random() < 0.05) color.setStyle('#a8644c');
      else if (random() < 0.035) color.setStyle('#b5a34a');
      else color.setHSL(0.26 + random() * 0.05, 0.36 + random() * 0.2, 0.25 + random() * 0.13);
      mesh.setColorAt(placed, color);
      placed++;
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    geometry.computeBoundingSphere();
    if (geometry.boundingSphere) geometry.boundingSphere.radius += 0.55;
    return mesh;
  }

  /**
   * A clump of heart-shaped leaves with drip tips, spiralling round a short stem by the golden angle and hanging
   * out and down at their own angles, so it reads as foliage - not a flat fan - from every side.
   */
  private leafSprayGeometry(): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const flutter: number[] = [];
    const phase: number[] = [];
    const indices: number[] = [];
    const blade: readonly [number, number, number, number][] = [
      [0, 0, 0.02, 0], [-0.24, 0.18, 0.035, 0.55], [-0.34, 0.46, 0.06, 0.75],
      [-0.1, 0.62, 0.03, 0.82], [0.1, 0.62, -0.005, 0.82], [0.34, 0.46, 0.025, 0.75],
      [0.18, 0.16, 0.015, 0.55], [0.0, 1.04, -0.025, 1],
    ];
    const along = new THREE.Vector3();
    const across = new THREE.Vector3();
    const face = new THREE.Vector3();
    const outward = new THREE.Vector3();
    for (let i = 0; i < LEAF_CLUSTER; i++) {
      const height = 0.06 + i * 0.066;
      const turn = i * 2.39996;
      const droop = 0.3 + ((i * 7) % 5) * 0.13;
      const size = 0.2 + (i % 3) * 0.025;
      const twist = ((i * 5) % 7 - 3) * 0.12;
      outward.set(Math.cos(turn), 0, Math.sin(turn));
      along.set(outward.x * Math.cos(droop), -Math.sin(droop), outward.z * Math.cos(droop));
      across.set(-outward.z, 0, outward.x).applyAxisAngle(along, twist);
      face.crossVectors(across, along).normalize();
      // Blades face a little skyward on average, which lights the clump like a crown rather than a wall.
      if (face.y < 0) {
        across.negate();
        face.negate();
      }
      const baseX = outward.x * 0.07;
      const baseY = height;
      const baseZ = outward.z * 0.07;
      const base = positions.length / 3;
      for (const [wx, ly, bulge, weight] of blade) {
        const w = wx * size;
        const l = ly * size;
        const b = bulge * size;
        positions.push(
          baseX + across.x * w + along.x * l + face.x * b,
          baseY + across.y * w + along.y * l + face.y * b,
          baseZ + across.z * w + along.z * l + face.z * b,
        );
        normals.push(face.x * 0.8, face.y * 0.8 + 0.2, face.z * 0.8);
        const shade = 0.84 + weight * 0.2;
        colors.push(0.45 * shade, 0.72 * shade, 0.28 * shade);
        flutter.push(weight);
        phase.push(i * 1.37);
      }
      // Wound counter-clockwise about `face`, so the lit side agrees with the normals under DoubleSide.
      indices.push(base, base + 2, base + 1, base, base + 3, base + 2, base, base + 7, base + 3, base, base + 4, base + 7, base, base + 5, base + 4, base, base + 6, base + 5);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('aFlutterWeight', new THREE.Float32BufferAttribute(flutter, 1));
    geometry.setAttribute('aLeafPhase', new THREE.Float32BufferAttribute(phase, 1));
    geometry.setIndex(indices);
    geometry.normalizeNormals();
    return geometry;
  }

  private createShrineAndPlatform(bells: PeepalChain | null): void {
    const batch = new GeometryBatch(this.assets);
    const stone = this.assets.material('#b9a68d', 'stone');
    const worn = this.assets.material('#d0b996', 'stone');
    const red = this.assets.material('#a53124', 'stone');
    const yellow = this.assets.material('#e0b638', 'stone');
    const dark = this.assets.material('#3d3832', 'stone');
    const brass = this.assets.material('#b99649', 'stone');
    batch.cylinder(stone, 0, CHABUTRA.stepHeight / 2, 0, CHABUTRA.stepRadius, CHABUTRA.stepHeight);
    batch.cylinder(worn, 0, (CHABUTRA.stepHeight + CHABUTRA.height) / 2, 0, CHABUTRA.radius, CHABUTRA.height - CHABUTRA.stepHeight);
    batch.cylinder(dark, -2.12, CHABUTRA.height + 0.07, 0.95, 0.34, 0.12);
    batch.cylinder(dark, -2.12, CHABUTRA.height + 0.28, 0.95, 0.14, 0.34);
    batch.ball(red, -2.48, CHABUTRA.height + 0.12, 0.58, 0.16, 0.12, 0.14);
    batch.ball(red, -2.35, CHABUTRA.height + 0.1, 1.34, 0.13, 0.1, 0.11);
    batch.ball(yellow, -2.03, CHABUTRA.height + 0.08, 0.48, 0.055, 0.035, 0.055);
    batch.ball(yellow, -1.9, CHABUTRA.height + 0.08, 1.37, 0.055, 0.035, 0.055);
    fromVec.set(-2.75, CHABUTRA.height + 0.05, 1.45);
    toVec.set(-2.75, CHABUTRA.height + 1.4, 1.45);
    batch.line(brass, fromVec, toVec, 0.018);
    fromVec.set(-2.95, CHABUTRA.height + 1.25, 1.45);
    toVec.set(-2.55, CHABUTRA.height + 1.25, 1.45);
    batch.line(brass, fromVec, toVec, 0.014);
    fromVec.set(-2.93, CHABUTRA.height + 1.25, 1.45);
    toVec.set(-3.02, CHABUTRA.height + 1.45, 1.45);
    batch.line(brass, fromVec, toVec, 0.012);
    fromVec.set(-2.57, CHABUTRA.height + 1.25, 1.45);
    toVec.set(-2.48, CHABUTRA.height + 1.45, 1.45);
    batch.line(brass, fromVec, toVec, 0.012);
    // Sacred threads wound over the flutes' ridges, a little proud of the bark.
    for (let i = 0; i < 13; i++) {
      const y = 1.08 + i * 0.036;
      const r = trunkRadiusAt(y) * 1.13 + i * 0.002;
      batch.add(this.assets.ring, i % 2 ? yellow : red, 0, y, 0, r, r, 0.034, 0, Math.PI / 2);
    }
    // Cloth strips and brass bells tied under the low bough, hanging clear of its bark.
    if (bells) {
      for (let i = 0; i < 4; i++) {
        const hang = this.alongChain(bells, 0.4 + i * 0.12);
        batch.box(red, hang.x, hang.y - hang.r - 0.2, hang.z, 0.06, 0.34, 0.18, 0.4);
        batch.add(this.assets.ring, brass, hang.x + 0.08, hang.y - hang.r - 0.42, hang.z + 0.05, 0.075, 0.075, 0.075);
      }
    }
    batch.finish(this.group, true);

    const flameBatch = new GeometryBatch(this.assets);
    const flame = this.assets.material('#ff9a2b', 'plain', true);
    for (let i = 0; i < 4; i++) {
      flameBatch.add(this.assets.cone, flame, -2.34 + i * 0.18, CHABUTRA.height + 0.16, 1.74 - (i % 2) * 0.22, 0.035, 0.11, 0.035);
    }
    const flames = flameBatch.finish(this.group, false);
    for (const mesh of flames) mesh.userData.peepalDetail = 'shrine';
  }

  /** The centre and radius a given fraction of the way along a chain's polyline. */
  private alongChain(chain: PeepalChain, fraction: number): { x: number; y: number; z: number; r: number } {
    let total = 0;
    for (let i = 1; i < chain.points.length; i++) {
      const a = chain.points[i - 1];
      const b = chain.points[i];
      total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    }
    let left = total * Math.min(1, Math.max(0, fraction));
    for (let i = 1; i < chain.points.length; i++) {
      const a = chain.points[i - 1];
      const b = chain.points[i];
      const leg = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      if (left <= leg || i === chain.points.length - 1) {
        const k = leg > 1e-9 ? Math.min(1, left / leg) : 0;
        return {
          x: a.x + (b.x - a.x) * k,
          y: a.y + (b.y - a.y) * k,
          z: a.z + (b.z - a.z) * k,
          r: chain.radii[i - 1] + (chain.radii[i] - chain.radii[i - 1]) * k,
        };
      }
      left -= leg;
    }
    const tip = chain.points[chain.points.length - 1];
    return { x: tip.x, y: tip.y, z: tip.z, r: chain.radii[chain.radii.length - 1] };
  }

  private barkTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('The peepal bark texture could not be painted.');
    ctx.fillStyle = '#958e84';
    ctx.fillRect(0, 0, 256, 256);
    const random = seededRandom(3187);
    for (let x = 0; x < 256; x += 8) {
      ctx.fillStyle = random() < 0.5 ? 'rgba(45, 41, 36, 0.18)' : 'rgba(230, 223, 207, 0.12)';
      ctx.fillRect(x + random() * 3, 0, 2 + random() * 3, 256);
    }
    for (let i = 0; i < 46; i++) {
      ctx.fillStyle = random() < 0.55 ? 'rgba(48, 62, 38, 0.16)' : 'rgba(235, 230, 210, 0.13)';
      ctx.beginPath();
      ctx.ellipse(random() * 256, random() * 256, 8 + random() * 22, 2 + random() * 7, random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    this.textures.push(texture);
    return texture;
  }

  private inWalkingTunnel(point: PeepalPoint): boolean {
    const nearest = nearestOnLimb(point.x, point.y, point.z);
    // Its own scratch point: the caller's point is often the shared tmpPoint, which must not be overwritten.
    limbPoint(nearest.s, tunnelPoint);
    if (nearest.distance <= 1.5 && point.y >= tunnelPoint.y && point.y <= tunnelPoint.y + 3) return true;
    return point.x <= PEEPAL_FORK.x && point.x >= PEEPAL_FORK.x - 4.5
      && Math.abs(point.z - PEEPAL_FORK.z) <= 1.5
      && point.y >= PEEPAL_FORK.y && point.y <= PEEPAL_FORK.y + 3;
  }
}

export const PEEPAL_TREE_BUDGET = {
  drawCalls: 5,
  leafInstances: LEAF_INSTANCES,
  leafTriangles: LEAF_INSTANCES * LEAF_TRIANGLES,
  barkTriangleTarget: 25000,
  limbLength,
} as const;
