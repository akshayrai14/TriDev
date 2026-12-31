import * as THREE from 'three';
import { ghats } from '../data/ghats';
import type { BoatBody, RiverPhysics } from './boatMath';
import { GeometryBatch } from './geometry';
import type { WorldAssets } from './geometry';
import { ghatCenter, RIVER_EDGE, shoreX } from './ghatMath';
import { seededRandom } from './math';
import { markReflected } from './riverMirror';
import type { RiverMirror } from './riverMirror';
import { WATER_LEVEL } from './waterMath';

/** Lamps afloat at once; however many there are, they cost three draw calls. */
const COUNT = 56;
/** Seconds a lamp floats, from being set down to sinking some fifty metres down the river. */
const LIFE = 210;
/** How far up or down the river from an aarti ghat its lamps are still drawn. */
const REACH = 190;
/** The glow's size, in the units three's point-size attenuation works in. */
const HALO = 1.3;
/** Lamps are set down from the boats moored for the aarti, which ride 8 to 15 metres out, so they start just past them. */
const SET_DOWN = RIVER_EDGE + 17;
/** Bright enough at its core to bloom against an evening sky. */
const GLOW = new THREE.Color(2.6, 1.15, 0.26);

/** One lamp's course: where it is set down, how the current takes it, and how far boats have pushed it aside. */
interface Diya {
  /** Along the river from the ghat's centre. */
  start: number;
  /** How far past the moored boats. */
  out: number;
  /** Metres a second the current carries it. */
  speed: number;
  /** How quickly it works out into the stream. */
  spread: number;
  /** Seconds into its drift at time zero, so the lamps string out down the whole trail. */
  offset: number;
  phase: number;
  spin: number;
  size: number;
  /** How far passing boats have pushed it off its course; the water eases it back. */
  dx: number;
  dz: number;
}

const lathe = (points: readonly (readonly [number, number])[], segments: number) =>
  new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments);

/** A white disc fading out from a bright core; each lamp's colour comes from its vertex. */
function haloTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The browser could not draw the lamp glow.');
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.07, 'rgba(255, 255, 255, 0.85)');
  gradient.addColorStop(0.18, 'rgba(255, 255, 255, 0.42)');
  gradient.addColorStop(0.42, 'rgba(255, 255, 255, 0.1)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Leaf-bowl lamps floated after the evening aarti: a dona of marigolds round a small clay diya, carried down the
 * river and slowly out from the bank until the flame gutters and the bowl sinks. Only the aarti ghats float them,
 * and only in the evening. One set follows whichever of those ghats is nearest, so the whole river of lights is
 * three draw calls and a few dozen matrices, however long the walk.
 */
export class FloatingDiyas {
  readonly group = new THREE.Group();
  private readonly bowls: THREE.InstancedMesh;
  private readonly flames: THREE.InstancedMesh;
  private readonly halos: THREE.Points;
  private readonly diyas: Diya[] = [];
  private readonly sites = ghats.filter(ghat => ghat.style === 'aarti' || ghat.id === 'assi').map(ghatCenter);
  private readonly nearby: BoatBody[] = [];
  private readonly dummy = new THREE.Object3D();
  private evening = false;
  private last = -1;

  constructor(assets: WorldAssets, mirror: RiverMirror) {
    const random = seededRandom(4111);
    for (let i = 0; i < COUNT; i++) {
      this.diyas.push({
        start: -10 + random() * 22, out: random() * 3.5, speed: 0.18 + random() * 0.12, spread: 0.3 + random() * 0.6,
        offset: (i + random() * 0.8) / COUNT * LIFE, phase: random() * Math.PI * 2, spin: (random() - 0.5) * 0.24,
        size: 0.85 + random() * 0.3, dx: 0, dz: 0,
      });
    }
    this.bowls = this.createBowls(assets);
    this.flames = this.createFlames(assets);
    this.halos = this.createHalos(assets, mirror);
    this.group.name = 'Floating diyas';
    this.group.visible = false;
    this.group.add(this.bowls, this.flames, this.halos);
    // The flames and their glow shine in the river; the bowls are too small and dark to be missed there.
    markReflected(this.group, [this.bowls]);
  }

  setEvening(evening: boolean): void {
    this.evening = evening;
    if (!evening) this.group.visible = false;
  }

  update(time: number, player: THREE.Vector3, physics: RiverPhysics | null): void {
    if (!this.evening) return;
    let site = 0;
    let nearest = Infinity;
    for (const center of this.sites) {
      const distance = Math.abs(center - player.z);
      if (distance < nearest) {
        nearest = distance;
        site = center;
      }
    }
    this.group.visible = nearest < REACH;
    if (!this.group.visible) return;
    const dt = this.last < 0 ? 0 : THREE.MathUtils.clamp(time - this.last, 0, 0.1);
    this.last = time;
    const settle = Math.exp(-dt * 0.12);
    // The trail runs from just upstream of the ghat to some sixty metres below it.
    this.nearby.length = 0;
    if (physics) {
      for (const body of physics.boats) if (Math.abs(body.z - site + 25) < 45 + body.specs.length) this.nearby.push(body);
    }
    const positions = this.halos.geometry.getAttribute('position') as THREE.BufferAttribute;
    const colors = this.halos.geometry.getAttribute('color') as THREE.BufferAttribute;
    const dummy = this.dummy;
    for (let i = 0; i < COUNT; i++) {
      const diya = this.diyas[i];
      const age = (time + diya.offset) % LIFE;
      const travelled = age * diya.speed;
      const along = site + diya.start - travelled;
      diya.dx *= settle;
      diya.dz *= settle;
      let x = shoreX(along) + SET_DOWN + diya.out + diya.spread * Math.sqrt(travelled)
        + Math.sin(time * 0.11 + diya.phase) * 0.35 + diya.dx;
      let z = along + diya.dz;
      // A hull pushes lamps aside rather than sailing through them; they slide along it and drift back behind.
      for (const body of this.nearby) {
        const fx = Math.sin(body.yaw);
        const fz = Math.cos(body.yaw);
        const ox = x - body.x;
        const oz = z - body.z;
        const across = ox * fz - oz * fx;
        const halfBeam = body.specs.beam / 2 + 0.2;
        if (Math.abs(ox * fx + oz * fz) > body.specs.length / 2 + 0.3 || Math.abs(across) > halfBeam) continue;
        const push = (across < 0 ? -halfBeam : halfBeam) - across;
        x += fz * push;
        z -= fx * push;
        diya.dx += fz * push;
        diya.dz -= fx * push;
      }
      const life = age / LIFE;
      const grow = Math.min(1, age / 3);
      const flame = THREE.MathUtils.clamp((0.9 - life) * 25, 0, 1);
      const sink = THREE.MathUtils.clamp((life - 0.92) / 0.08, 0, 1);
      const y = (physics ? physics.waves.height(x, z) : WATER_LEVEL) - 0.012 - sink * 0.14;
      const scale = diya.size * grow;
      dummy.position.set(x, y, z);
      dummy.rotation.set(Math.sin(time * 1.3 + diya.phase) * 0.06 + sink * 0.45, diya.phase + time * diya.spin,
        Math.cos(time * 1.1 + diya.phase) * 0.06);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      this.bowls.setMatrixAt(i, dummy.matrix);

      const flicker = 1 + Math.sin(time * 12.7 + diya.phase * 3) * 0.16 + Math.sin(time * 23.1 + diya.phase) * 0.09;
      const lit = scale * flame;
      const width = lit * (1.3 - flicker * 0.3);
      dummy.position.y = y + 0.058 * scale;
      dummy.rotation.set(0, diya.phase, Math.sin(time * 2.3 + diya.phase) * 0.1);
      dummy.scale.set(width, lit * flicker, width);
      dummy.updateMatrix();
      this.flames.setMatrixAt(i, dummy.matrix);

      // Fog would tint an added glow toward its own colour, so the glow fades out with distance instead.
      const glow = grow * flame * (0.82 + flicker * 0.18)
        * (1 - THREE.MathUtils.smoothstep(Math.hypot(x - player.x, z - player.z), 110, REACH));
      positions.setXYZ(i, x, y + 0.08 * scale, z);
      colors.setXYZ(i, GLOW.r * glow, GLOW.g * glow, GLOW.b * glow);
    }
    this.bowls.instanceMatrix.needsUpdate = true;
    this.flames.instanceMatrix.needsUpdate = true;
    positions.needsUpdate = true;
    colors.needsUpdate = true;
  }

  dispose(): void {
    this.bowls.dispose();
    this.flames.dispose();
    this.group.removeFromParent();
  }

  /** A dona: leaves pinned into a pleated bowl, heaped with marigolds and a rose round a little clay lamp. */
  private createBowls(assets: WorldAssets): THREE.InstancedMesh {
    const leaves = lathe([[0.001, 0], [0.064, 0], [0.098, 0.028], [0.118, 0.058], [0.09, 0.048]], 10);
    // Every other leaf tip stands proud, so the rim reads as pinned leaves rather than a turned bowl.
    const rim = leaves.getAttribute('position');
    for (let i = 0; i <= 10; i++) {
      const index = i * 5 + 3;
      const pleat = i % 2 === 0 ? 1.1 : 0.93;
      rim.setXYZ(index, rim.getX(index) * pleat, rim.getY(index) + (i % 2 === 0 ? 0.008 : 0), rim.getZ(index) * pleat);
    }
    leaves.computeVertexNormals();
    const bed = new THREE.CircleGeometry(0.092, 10).rotateX(-Math.PI / 2);
    const lamp = lathe([[0.001, 0], [0.026, 0.004], [0.033, 0.016], [0.022, 0.014], [0.001, 0.01]], 8);
    const batch = new GeometryBatch(assets);
    batch.add(leaves, assets.material('#6b6d33'), 0, 0, 0);
    batch.add(bed, assets.material('#d8761b'), 0, 0.047, 0);
    const flowers = [[0.048, 0.018, 0.026, '#f1a41f'], [-0.036, 0.042, 0.024, '#e2701a'],
      [-0.012, -0.05, 0.025, '#f4c02c'], [0.034, -0.038, 0.018, '#a8243a']] as const;
    for (const [x, z, radius, color] of flowers) batch.add(assets.pebble, assets.material(color), x, 0.055, z, radius, radius * 0.7, radius);
    batch.add(lamp, assets.material('#9a4d2b'), 0, 0.046, 0);
    const [mesh] = batch.finish(new THREE.Group(), false);
    for (const geometry of [leaves, bed, lamp]) geometry.dispose();
    // Lit from within by its own flame: the glow takes each part's colour, so the petals warm and the leaves barely.
    const material = (mesh.material as THREE.MeshStandardMaterial).clone();
    material.emissive.setRGB(0.55, 0.32, 0.12);
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor.rgb;');
    };
    material.customProgramCacheKey = () => 'diya-bowl';
    assets.materials.add(material);
    const bowls = new THREE.InstancedMesh(mesh.geometry, material, COUNT);
    bowls.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    bowls.frustumCulled = false;
    return bowls;
  }

  /** A teardrop of flame, white-gold at the wick and orange at the tip, bright enough to bloom. */
  private createFlames(assets: WorldAssets): THREE.InstancedMesh {
    const geometry = assets.own(lathe([[0.001, 0], [0.0095, 0.008], [0.011, 0.019], [0.0065, 0.034], [0.001, 0.052]], 6));
    const position = geometry.getAttribute('position');
    const colors = new Float32Array(position.count * 3);
    const base = new THREE.Color(1, 0.92, 0.7);
    const tip = new THREE.Color(0.95, 0.42, 0.12);
    const color = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
      color.lerpColors(base, tip, position.getY(i) / 0.052);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.3, 1.5), vertexColors: true });
    assets.materials.add(material);
    const flames = new THREE.InstancedMesh(geometry, material, COUNT);
    flames.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    flames.frustumCulled = false;
    return flames;
  }

  /** A soft glow round each flame, drawn as one batch of sprites and mirrored in the water beneath. */
  private createHalos(assets: WorldAssets, mirror: RiverMirror): THREE.Points {
    const geometry = assets.own(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const texture = haloTexture();
    assets.textures.add(texture);
    const material = new THREE.PointsMaterial({
      size: HALO, map: texture, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      fog: false,
    });
    assets.materials.add(material);
    const halos = new THREE.Points(geometry, material);
    halos.frustumCulled = false;
    // Point sizes are worked out against the canvas, so the mirror's smaller target would blow each glow up.
    halos.onBeforeRender = renderer => {
      material.size = renderer.getRenderTarget() === mirror.target ? HALO * mirror.scale : HALO;
    };
    return halos;
  }
}
