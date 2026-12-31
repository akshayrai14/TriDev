import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { catalog, speciesById } from '../data/catalog';
import type { GardenStation, TreeId } from '../data/catalog';
import { groundHeight, isInPond, pathCenter, seededRandom, stations } from './math';
import type { Collider } from './math';
import { PlantLibrary } from './plants';
import type { InstancePlacement } from './plants';

export interface Landscape {
  group: THREE.Group;
  lods: THREE.LOD[];
  colliders: Collider[];
  sky: Sky;
  sun: THREE.DirectionalLight;
  ambient: THREE.HemisphereLight;
  butterflies: THREE.Group[];
  fireflies: THREE.Points;
  setGolden: (golden: boolean) => void;
  dispose: () => void;
}

function groundTexture(kind: 'grass' | 'path'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to paint the garden ground.');
  const random = seededRandom(kind === 'grass' ? 42 : 77);
  ctx.fillStyle = kind === 'grass' ? '#7c8953' : '#c2b59a';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 37000; i++) {
    const x = random() * 512;
    const y = random() * 512;
    const light = random() > 0.5;
    ctx.globalAlpha = random() * 0.25;
    ctx.fillStyle = kind === 'grass' ? light ? '#c2c482' : '#3d572e' : light ? '#fff0d3' : '#776a55';
    if (kind === 'grass') ctx.fillRect(x, y, 0.6 + random() * 1.8, 1 + random() * 6);
    else {
      ctx.beginPath();
      ctx.ellipse(x, y, 0.5 + random() * 2.2, 0.6 + random() * 1.2, random() * 3.14, 0, 6.28);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

export function createLandscape(scene: THREE.Scene, library: PlantLibrary): Landscape {
  const group = new THREE.Group();
  group.name = 'The Glasshouse Trail';
  scene.add(group);
  const ownGeometries = new Set<THREE.BufferGeometry>();
  const ownMaterials = new Set<THREE.Material>();
  const ownTextures = new Set<THREE.Texture>();
  const colliders: Collider[] = [];
  const lods: THREE.LOD[] = [];
  const random = seededRandom(48156);
  const material = (color: string, roughness = 0.92) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness });
    ownMaterials.add(m);
    return m;
  };
  const mesh = (geometry: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D = group) => {
    ownGeometries.add(geometry);
    const item = new THREE.Mesh(geometry, mat);
    item.receiveShadow = true;
    parent.add(item);
    return item;
  };
  const grassTexture = groundTexture('grass');
  const gravel = groundTexture('path');
  ownTextures.add(grassTexture);
  ownTextures.add(gravel);
  grassTexture.repeat.set(60, 60);
  const grassMaterial = material('#beca94');
  grassMaterial.map = grassTexture;
  grassMaterial.vertexColors = true;
  const groundGeometry = new THREE.PlaneGeometry(280, 280, 100, 100);
  groundGeometry.rotateX(-Math.PI / 2);
  const position = groundGeometry.attributes.position;
  const colors: number[] = [];
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    position.setY(i, groundHeight(x, z));
    const variation = 0.9 + Math.sin(x * 0.18) * Math.cos(z * 0.15) * 0.1 + random() * 0.12;
    color.setRGB(variation, variation, variation * 0.95);
    colors.push(color.r, color.g, color.b);
  }
  groundGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  groundGeometry.computeVertexNormals();
  mesh(groundGeometry, grassMaterial);

  const makePath = (width: number, y: number, mat: THREE.Material) => {
    const verts: number[] = [];
    const uv: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= 200; i++) {
      const z = 119 - i * 1.19;
      for (const side of [-1, 1]) {
        const x = pathCenter(z) + side * width;
        verts.push(x, groundHeight(x, z) + y, z);
        uv.push(side === -1 ? 0 : 1.8, i * 0.30);
      }
      if (i < 200) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    mesh(g, mat);
  };
  makePath(3.54, 0.018, material('#8d8d5e'));
  const pathMaterial = material('#e1d4b8');
  pathMaterial.map = gravel;
  makePath(3.12, 0.040, pathMaterial);

  const pebbleGeometry = new THREE.DodecahedronGeometry(1, 0);
  ownGeometries.add(pebbleGeometry);
  const pebbleMaterial = material('#b4ac91');
  const pebbles = new THREE.InstancedMesh(pebbleGeometry, pebbleMaterial, 1050);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 1050; i++) {
    const z = (random() - 0.5) * 221;
    const x = pathCenter(z) + (i % 2 ? 1 : -1) * (3.19 + random() * 0.42);
    dummy.position.set(x, groundHeight(x, z) + 0.04, z);
    dummy.rotation.set(random(), random() * Math.PI, random());
    dummy.scale.set(0.035 + random() * 0.075, 0.035 + random() * 0.026, 0.04 + random() * 0.065);
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);
  }
  pebbles.receiveShadow = true;
  group.add(pebbles);

  const bladeShape = new THREE.BufferGeometry();
  bladeShape.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.027, 0, 0, 0.027, 0, 0, 0.015, 0.23, 0.012, 0.09, 0.4, 0.07,
  ], 3));
  bladeShape.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 0.55, 0.5, 1], 2));
  bladeShape.setIndex([0, 1, 2, 0, 2, 3]);
  bladeShape.computeVertexNormals();
  ownGeometries.add(bladeShape);
  const bladeMaterial = material('#8a994f');
  bladeMaterial.side = THREE.DoubleSide;
  bladeMaterial.onBeforeCompile = shader => {
    shader.uniforms.uGardenTime = library.windTime;
    shader.vertexShader = `uniform float uGardenTime;\n${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      transformed.x += sin(uGardenTime * 1.3 + instanceMatrix[3].x * 1.2 + instanceMatrix[3].z) * position.y * .24;
    `);
  };
  bladeMaterial.customProgramCacheKey = () => 'grass-wind';
  for (let section = 0; section < 10; section++) {
    const zCenter = 62 - section * 14;
    const blades = new THREE.InstancedMesh(bladeShape, bladeMaterial, 1800);
    for (let i = 0; i < 1800; i++) {
      const z = zCenter + (random() - 0.5) * 17;
      const x = pathCenter(z) + (i % 2 ? 1 : -1) * (3.65 + random() * 22);
      dummy.position.set(x, groundHeight(x, z), z);
      dummy.rotation.set(0, random() * Math.PI * 2, (random() - 0.5) * 0.2);
      const s = 0.32 + random() * 0.9;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      blades.setMatrixAt(i, dummy.matrix);
      color.setHSL(0.19 + random() * 0.05, 0.30 + random() * 0.14, 0.32 + random() * 0.19);
      blades.setColorAt(i, color);
    }
    blades.receiveShadow = true;
    const lod = new THREE.LOD();
    lod.position.z = zCenter;
    blades.position.z = -zCenter;
    lod.addLevel(blades, 0);
    lod.addLevel(new THREE.Group(), 46);
    group.add(lod);
    lods.push(lod);
  }

  const soil = material('#68694b');
  const signWood = material('#b3a383');
  const signBoard = material('#eee6ce');
  const addSign = (station: GardenStation, index: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 200;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to create botanical signs.');
    ctx.fillStyle = '#ede6d0';
    ctx.fillRect(0, 0, 512, 200);
    ctx.fillStyle = '#68795a';
    ctx.font = '500 22px Segoe UI';
    ctx.fillText(`${String(index + 1).padStart(2, '0')}  /  THE LIVING COLLECTION`, 27, 40);
    ctx.fillStyle = '#304533';
    ctx.font = '34px Georgia';
    ctx.fillText(speciesById[station.species].name, 27, 105);
    ctx.fillStyle = '#7b8269';
    ctx.font = 'italic 22px Georgia';
    ctx.fillText(speciesById[station.species].scientific, 27, 153);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    ownTextures.add(texture);
    const frontMaterial = material('#ffffff');
    frontMaterial.map = texture;
    const sign = new THREE.Group();
    const sx = pathCenter(station.z + 3) + (station.x > pathCenter(station.z) ? 1 : -1) * 4.65;
    sign.position.set(sx, groundHeight(sx, station.z + 3), station.z + 3);
    sign.rotation.y = station.x > pathCenter(station.z) ? -0.18 : 0.18;
    const post = mesh(new THREE.BoxGeometry(0.065, 0.83, 0.065), signWood, sign);
    post.position.y = 0.415;
    const backing = mesh(new THREE.BoxGeometry(1.18, 0.49, 0.045), signBoard, sign);
    backing.position.set(0, 0.88, 0);
    backing.castShadow = true;
    const front = mesh(new THREE.PlaneGeometry(1.14, 0.45), frontMaterial, sign);
    front.position.set(0, 0.88, 0.024);
    group.add(sign);
  };

  stations.filter(s => speciesById[s.species].kind === 'flower').forEach((station, index) => {
    const bed = new THREE.CircleGeometry(station.radius + 0.5, 32);
    bed.rotateX(-Math.PI / 2);
    const pos = bed.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + station.x;
      const z = pos.getZ(i) + station.z;
      pos.setXYZ(i, x, groundHeight(x, z) + 0.023, z);
    }
    bed.computeVertexNormals();
    mesh(bed, soil);
    const placements: InstancePlacement[] = [];
    for (let i = 0; i < station.count; i++) {
      const a = i * GOLDEN_ANGLE;
      const radius = Math.sqrt((i + 0.5) / station.count) * station.radius;
      const x = station.x + Math.cos(a) * radius;
      const z = station.z + Math.sin(a) * radius;
      placements.push({
        x, y: groundHeight(x, z), z,
        scale: 0.82 + random() * 0.37,
        rotation: (station.x > pathCenter(station.z) ? -0.8 : 0.7) + (random() - 0.5) * 0.95,
      });
    }
    const lod = library.lod(station.species, placements, station.x, station.z);
    group.add(lod);
    lods.push(lod);
    addSign(station, index);
  });

  const treePlacements: { id: TreeId; placements: InstancePlacement[]; x: number; z: number }[] = [];
  for (const s of stations.filter(s => speciesById[s.species].kind === 'tree')) {
    if (s.species !== 'birch' && s.species !== 'maple' && s.species !== 'willow') continue;
    treePlacements.push({ id: s.species, placements: [{ x: s.x, z: s.z, y: groundHeight(s.x, s.z), scale: 1, rotation: 0 }], x: s.x, z: s.z });
    colliders.push({ x: s.x, z: s.z, radius: 0.4 });
  }
  for (let i = 0; i < 22; i++) {
    const z = 82 - Math.floor(i / 2) * 15;
    const x = pathCenter(z) + (i % 2 ? 1 : -1) * (18 + random() * 21);
    const placements: InstancePlacement[] = [];
    for (let j = 0; j < 3; j++) {
      const tx = x + (random() - 0.5) * 12;
      const tz = z + (random() - 0.5) * 12;
      if (isInPond(tx, tz)) continue;
      placements.push({ x: tx, z: tz, y: groundHeight(tx, tz), rotation: random() * 6.28, scale: 0.8 + random() * 0.45 });
      colliders.push({ x: tx, z: tz, radius: 0.38 });
    }
    treePlacements.push({ id: i % 5 === 0 ? 'maple' : 'birch', placements, x, z });
  }
  for (const grove of treePlacements) {
    if (!grove.placements.length) continue;
    const lod = library.lod(grove.id, grove.placements, grove.x, grove.z, true);
    group.add(lod);
    lods.push(lod);
  }
  const farTrees: InstancePlacement[] = [];
  for (let i = 0; i < 90; i++) {
    const a = i / 90 * Math.PI * 2;
    const r = 86 + random() * 28;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    farTrees.push({ x, y: groundHeight(x, z), z, scale: 0.9 + random() * 0.75, rotation: random() * 6.28 });
  }
  group.add(library.instances('birch', farTrees, 2));

  const hillMat = material('#7d9877');
  for (let i = 0; i < 13; i++) {
    const a = i / 13 * Math.PI * 2;
    const hill = mesh(new THREE.SphereGeometry(1, 24, 12), hillMat);
    hill.position.set(Math.cos(a) * 175, -12, Math.sin(a) * 175);
    hill.scale.set(52 + random() * 42, 24 + random() * 27, 40 + random() * 34);
  }

  const waterMat = new THREE.MeshStandardMaterial({
    color: '#659c8e', metalness: 0.22, roughness: 0.19,
    transparent: true, opacity: 0.88,
  });
  ownMaterials.add(waterMat);
  waterMat.onBeforeCompile = shader => {
    shader.uniforms.uGardenTime = library.windTime;
    shader.vertexShader = `uniform float uGardenTime;\n${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      transformed.z += sin(position.x * 4. + uGardenTime) * .006;
    `);
  };
  const water = mesh(new THREE.CircleGeometry(1, 64), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.scale.set(12, 17, 1);
  const waterY = groundHeight(-33, -44) + 0.19;
  water.position.set(-33, waterY, -44);
  const bankMat = material('#8c9675');
  for (let i = 0; i < 50; i++) {
    const a = i / 50 * Math.PI * 2;
    const x = -33 + Math.cos(a) * 12;
    const z = -44 + Math.sin(a) * 17;
    const stone = mesh(new THREE.DodecahedronGeometry(0.5, 0), bankMat);
    stone.position.set(x, waterY - 0.08, z);
    stone.scale.set(1.2 + random(), 0.45, 0.8 + random());
  }
  const lilyMat = material('#608647');
  for (let i = 0; i < 18; i++) {
    const leaf = mesh(new THREE.CircleGeometry(0.25 + random() * 0.18, 12, 0.18, Math.PI * 2 - 0.36), lilyMat);
    leaf.rotation.x = -Math.PI / 2;
    leaf.rotation.z = random() * 6.28;
    leaf.position.set(-33 + (random() - 0.5) * 13, waterY + 0.02, -44 + (random() - 0.5) * 20);
  }

  const timber = material('#9d8260');
  const paleWood = material('#ddd0ac');
  const makeBox = (parent: THREE.Object3D, m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const part = mesh(new THREE.BoxGeometry(w, h, d), m, parent);
    part.position.set(x, y, z);
    part.castShadow = true;
    return part;
  };
  const bench = new THREE.Group();
  bench.position.set(18.5, groundHeight(18.5, 52), 52);
  bench.rotation.y = -0.65;
  for (const x of [-0.65, 0.65]) {
    makeBox(bench, timber, x, 0.25, 0, 0.10, 0.5, 0.5);
    makeBox(bench, timber, x, 0.62, -0.21, 0.08, 0.8, 0.08);
  }
  for (let i = 0; i < 4; i++) makeBox(bench, paleWood, 0, 0.5, -0.23 + i * 0.15, 1.75, 0.06, 0.13);
  for (let i = 0; i < 3; i++) makeBox(bench, paleWood, 0, 0.75 + i * 0.12, -0.22, 1.75, 0.10, 0.045);
  group.add(bench);
  colliders.push({ x: 18.5, z: 52, radius: 0.9 });
  const pergola = new THREE.Group();
  pergola.position.set(pathCenter(-62), groundHeight(pathCenter(-62), -62), -62);
  for (const x of [-3.4, 3.4]) {
    for (const z of [-2, 2]) makeBox(pergola, timber, x, 1.9, z, 0.18, 3.8, 0.18);
    makeBox(pergola, paleWood, x, 3.82, 0, 0.2, 0.2, 5.1);
  }
  for (let i = 0; i < 10; i++) makeBox(pergola, paleWood, 0, 3.97, -2.4 + i * 0.53, 7.6, 0.16, 0.15);
  group.add(pergola);
  for (const x of [-3.4, 3.4]) for (const z of [-2, 2]) colliders.push({ x: pathCenter(-62) + x, z: -62 + z, radius: 0.2 });

  const butterflies: THREE.Group[] = [];
  const wingMaterial = material('#ecc585');
  wingMaterial.side = THREE.DoubleSide;
  const wingGeometry = new THREE.CircleGeometry(0.075, 7);
  for (let i = 0; i < 13; i++) {
    const butterfly = new THREE.Group();
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      const wing = mesh(wingGeometry, wingMaterial, pivot);
      wing.scale.set(0.75, 1.25, 1);
      wing.position.x = side * 0.048;
      pivot.rotation.y = side * 0.5;
      butterfly.add(pivot);
    }
    group.add(butterfly);
    butterflies.push(butterfly);
  }
  const motes = new Float32Array(190 * 3);
  for (let i = 0; i < motes.length; i += 3) {
    motes[i] = (random() - 0.5) * 75;
    motes[i + 1] = 0.7 + random() * 8;
    motes[i + 2] = (random() - 0.5) * 160;
  }
  const motesGeometry = new THREE.BufferGeometry();
  motesGeometry.setAttribute('position', new THREE.BufferAttribute(motes, 3));
  ownGeometries.add(motesGeometry);
  const motesMaterial = new THREE.PointsMaterial({ color: '#fff4c3', size: 0.045, transparent: true, opacity: 0.65, depthWrite: false });
  ownMaterials.add(motesMaterial);
  const fireflies = new THREE.Points(motesGeometry, motesMaterial);
  group.add(fireflies);

  const sky = new Sky();
  sky.scale.setScalar(450000);
  const uniforms = sky.material.uniforms;
  uniforms.turbidity.value = 3.8;
  uniforms.rayleigh.value = 1.35;
  uniforms.mieCoefficient.value = 0.004;
  uniforms.mieDirectionalG.value = 0.82;
  scene.add(sky);
  const ambient = new THREE.HemisphereLight('#d5e7e5', '#858a61', 1.45);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight('#fff0d2', 3.1);
  sun.position.set(-30, 45, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -26;
  sun.shadow.camera.right = sun.shadow.camera.top = 26;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 120;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 2;
  scene.add(sun, sun.target);
  scene.fog = new THREE.FogExp2('#b8ccbb', 0.0085);
  const setGolden = (golden: boolean) => {
    const direction = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(golden ? 71 : 47), THREE.MathUtils.degToRad(-42));
    uniforms.sunPosition.value.copy(direction);
    sun.color.set(golden ? '#ffe3b2' : '#fff1d9');
    sun.intensity = golden ? 2.7 : 2.8;
    ambient.intensity = golden ? 1.3 : 1.45;
    const fog = scene.fog;
    if (fog instanceof THREE.FogExp2) fog.color.set(golden ? '#d4c8ae' : '#b8ccbb');
  };
  setGolden(false);
  return {
    group, lods, colliders, sky, sun, ambient, butterflies, fireflies, setGolden,
    dispose: () => {
      ownGeometries.forEach(g => g.dispose());
      ownMaterials.forEach(m => m.dispose());
      ownTextures.forEach(t => t.dispose());
      sky.geometry.dispose();
      sky.material.dispose();
      sun.shadow.dispose();
    },
  };
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export function createPortraits(library: PlantLibrary): Record<string, string> {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(240, 260);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#a0a386', 3));
  const light = new THREE.DirectionalLight('#fff4df', 3.5);
  light.position.set(-3, 5, 5);
  scene.add(light);
  const camera = new THREE.PerspectiveCamera(31, 240 / 260, 0.01, 100);
  const result: Record<string, string> = {};
  for (const species of catalog) {
    const model = library.model(species.id, species.kind === 'tree' ? 1 : 0);
    scene.add(model);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const distance = Math.max(size.y, size.x) * 2.15;
    camera.position.set(center.x + distance * 0.08, center.y + distance * 0.11, center.z + distance);
    camera.lookAt(center);
    renderer.render(scene, camera);
    result[species.id] = renderer.domElement.toDataURL('image/webp', 0.9);
    scene.remove(model);
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return result;
}
