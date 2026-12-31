import * as THREE from 'three';
import { GeometryBatch, type WorldAssets } from './geometry';

const notches = [0.25, 0.39, 0.53];
const bend = (t: number) => 0.19 * t ** 3;
const height = (t: number) => 0.105 + 1.045 * t;

/** Sweep a faceted cross-section from the ricasso to the upswept point.
 * Each band has its own normals, so the cutting bevel catches a sliver of sky. */
function blade(batch: GeometryBatch, metal: (color: string) => THREE.Material, light: THREE.Material) {
  const section = [[-1, 0], [-0.57, 0.008], [-0.24, 0.01], [0.02, 0.006], [0.25, 0.01], [0.87, 0.007], [1, 0]];
  const finish = ['#f1fdff', '#9ebfd5', '#456785', '#82acbd', '#c3dae5', '#6f8e9d'];
  const rows = Array.from({ length: 101 }, (_, i) => i / 100);
  for (let band = 0; band < finish.length; band++) {
    const vertices = [], faces = [];
    for (const side of [-1, 1]) {
      for (const t of rows) {
        const point = 1 - THREE.MathUtils.smoothstep(t, 0.84, 1);
        const radius = (0.039 + 0.011 * THREE.MathUtils.smoothstep(t, 0.47, 0.8)) * Math.sqrt(point);
        const nick = Math.max(0, ...notches.map(at => 1 - Math.abs(t - at) / 0.03));
        for (const [u, z] of [section[band], section[band + 1]]) {
          vertices.push(bend(t) + u * radius - (u > 0.8 ? nick * 0.02 : 0), height(t), side * z * point);
        }
        const i = vertices.length / 3 - 4;
        if (t > 0) {
          if (side > 0) faces.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
          else faces.push(i, i + 2, i + 1, i + 2, i + 3, i + 1);
        }
      }
    }
    const strip = new THREE.BufferGeometry();
    strip.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    strip.setIndex(faces);
    strip.computeVertexNormals();
    batch.add(strip, metal(finish[band]), 0, 0, 0);
    strip.dispose();
  }
  const cut = new THREE.Shape();
  cut.moveTo(0.03, -0.023);
  cut.lineTo(-0.024, 0);
  cut.lineTo(0.03, 0.023);
  cut.lineTo(0.011, 0);
  const inlay = new THREE.ExtrudeGeometry(cut, { depth: 0.022, bevelEnabled: false }).translate(0, 0, -0.011);
  const socket = metal('#113649');
  for (const t of notches) {
    batch.add(inlay, socket, bend(t), height(t), 0, 1.17, 1.25, 0.94);
    batch.add(inlay, light, bend(t), height(t), 0);
  }
  inlay.dispose();
}

function forge(assets: WorldAssets, sheathed: boolean) {
  const batch = new GeometryBatch(assets);
  const metal = (color: string) => {
    const surface = new THREE.MeshStandardMaterial({ color, roughness: 0.27, metalness: 0.53, envMapIntensity: 1.45 });
    surface.userData.palette = true;
    assets.materials.add(surface);
    return surface;
  };
  const brass = metal('#eaaa49'), shadow = metal('#975125'), gold = metal('#ffdf8d');
  const grip = assets.material('#361b1a'), silk = assets.material('#ed1734');
  const light = new THREE.MeshStandardMaterial({ color: '#e8ffff', emissive: '#31fff3', emissiveIntensity: 2.8 });
  assets.materials.add(light);
  const cord = (material: THREE.Material, radius: number, ...points: number[][]) => {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    const tube = new THREE.TubeGeometry(curve, points.length * 4, radius, 8);
    batch.add(tube, material, 0, 0, 0);
    tube.dispose();
  };
  if (!sheathed) blade(batch, metal, light);
  batch.cylinder(grip, 0, 0, 0, 0.021, 0.19);
  for (let i = -4; i <= 4; i++) batch.cylinder(i % 2 ? shadow : brass, 0, i * 0.017, 0, 0.022, 0.003, 0.17);
  for (const y of [-0.082, 0.081]) batch.cylinder(brass, 0, y, 0, 0.027, 0.016);
  // The flared disc and the knuckle bow meet below the heel of the hand.
  batch.ball(shadow, 0, -0.103, 0, 0.062, 0.022, 0.062);
  batch.cylinder(gold, 0, -0.098, 0, 0.066, 0.009);
  batch.ball(brass, 0, -0.13, 0, 0.016, 0.024, 0.016);
  cord(brass, 0.009, [0.043, -0.103, 0], [0.085, -0.074, 0], [0.096, 0.008, 0], [0.082, 0.099, 0]);
  for (const s of [-1, 1]) {
    cord(brass, 0.015, [0, 0.107, 0], [s * 0.071, 0.102, 0], [s * 0.135, 0.117, 0], [s * 0.147, 0.14, 0]);
    batch.ball(gold, s * 0.147, 0.14, 0, 0.019);
    batch.ball(brass, 0, 0.145, s * 0.01, 0.026, 0.067, 0.007);
    batch.ball(gold, 0, 0.111, s * 0.016, 0.043, 0.048, 0.011);
    batch.ball(shadow, 0, 0.111, s * 0.025, 0.027, 0.031, 0.008);
    batch.ball(silk, 0, 0.111, s * 0.031, 0.018, 0.022, 0.008);
  }
  // Two uneven ends of the red prayer thread, wound around the short quillon.
  for (let i = 0; i < 4; i++) batch.add(assets.ring, silk, -0.116 + i * 0.005, 0.107, 0, 0.02, 0.02, 0.032, Math.PI / 2);
  batch.ball(silk, -0.11, 0.09, 0, 0.016, 0.017, 0.014);
  if (sheathed) {
    cord(silk, 0.008, [-0.11, 0.106, 0], [-0.104, 0.132, 0.02], [-0.088, 0.161, 0.039],
      [-0.049, 0.21, 0.089], [-0.052, 0.275, 0.091]);
    cord(silk, 0.005, [-0.11, 0.11, 0], [-0.094, 0.146, 0.038], [-0.105, 0.175, 0.069], [-0.093, 0.218, 0.09]);
    batch.ball(gold, -0.05, 0.251, 0.092, 0.011);
  } else {
    cord(silk, 0.008, [-0.11, 0.09, 0], [-0.129, 0.04, -0.007], [-0.12, -0.048, 0.018],
      [-0.168, -0.139, 0.025], [-0.192, -0.18, 0.009]);
    cord(silk, 0.005, [-0.11, 0.09, 0], [-0.096, 0.035, 0.016], [-0.14, -0.059, 0.012], [-0.126, -0.126, -0.019]);
    batch.ball(gold, -0.174, -0.148, 0.024, 0.011);
  }
  const meshes = batch.finish(new THREE.Group());
  for (const mesh of meshes) if (mesh.material === light) mesh.name = 'Talwar / three burning notches';
  return meshes;
}

/** The grip is the origin; the blade rises along +Y, broadside to +Z.
 * Lane and rider own separate transforms, never the shared geometry. */
export function createRiverSword(assets: WorldAssets, sheathed = false): THREE.Group {
  const sword = new THREE.Group();
  sword.name = 'River talwar';
  const key = sheathed ? 'river-talwar-hilt' : 'river-talwar';
  for (const part of assets.sharedModel(key, () => forge(assets, sheathed))) sword.add(part.clone());
  return sword;
}
