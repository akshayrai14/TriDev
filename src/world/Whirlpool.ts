import * as THREE from 'three';
import type { BoatFleet } from './BoatFleet';
import { isShip, type BoatBody } from './boatMath';
import { GeometryBatch } from './geometry';
import type { WorldAssets } from './geometry';
import { seededRandom } from './math';
import type { Thread } from './threadGame';
import { vortexNoise, vortexProfile, vortexStreaks, WATER_LEVEL } from './waterMath';
import type { WaveField } from './waterMath';
import { Undertow } from './undertow';

const { smoothstep } = THREE.MathUtils;

/** A shallow, rounded hull with a covered passenger deck and a raised wheelhouse. */
function ferry(assets: WorldAssets, body: BoatBody, red: boolean) {
  const model = new THREE.Group();
  model.name = 'Ganga crossing ferry';
  const batch = new GeometryBatch(assets);
  const paint = assets.material(red ? '#9b3726' : '#125765');
  const roof = assets.material(red ? '#e69428' : '#43a18c');
  const cream = assets.material('#eadcba');
  const metal = assets.material('#29414a');
  const tyre = assets.material('#171e23');
  const lamp = assets.material('#ffb561', 'plain', true);
  const r = body.specs.beam / 2;
  const end = body.specs.length / 2 - r;
  const outline = new THREE.Shape();
  outline.absarc(0, end, r, Math.PI, 0, true);
  outline.lineTo(r, -end);
  outline.absarc(0, -end, r, 0, -Math.PI, true);
  outline.closePath();
  const hull = new THREE.ExtrudeGeometry(outline, { depth: 1.7, bevelEnabled: false, curveSegments: 5 });
  hull.rotateX(Math.PI / 2);
  batch.add(hull, paint, 0, 1.04, 0);
  batch.add(hull, cream, 0, 1.1, 0, 1.01, 0.12, 1.01);
  hull.dispose();
  batch.box(roof, 0, 3.3, 0, 4.56, 0.24, 10.9);
  batch.box(cream, 0, 3.54, 0, 2.85, 0.4, 3.6);
  batch.box(metal, 0, 4.1, 0, 2.72, 0.86, 3.46);
  batch.box(cream, 0, 4.6, 0, 3.06, 0.16, 3.9);
  batch.cylinder(metal, 0, 5.33, 0, 0.06, 1.4);
  batch.ball(lamp, 0, 6.03, 0, 0.18);
  for (const side of [-1, 1]) {
    batch.box(cream, side * 2.04, 1.43, 0, 0.14, 0.68, 10.2);
    batch.box(metal, side * 1.45, 1.34, 0, 0.65, 0.45, 9.2);
    batch.box(lamp, side * 1.4, 4.1, 0, 0.08, 0.65, 1.84);
    batch.box(lamp, 0, 3.1, side * 5.1, 0.48, 0.24, 0.22);
    for (let j = -2; j <= 2; j++) {
      batch.cylinder(cream, side * 2.04, 2.14, j * 2.5, 0.064, 2.2);
      batch.add(assets.ring, tyre, side * (r + 0.04), 0.83, j * 2.45, 0.43, 0.43, 1, Math.PI / 2);
      const z = j * 2.04;
      batch.add(assets.pebble, j % 2 ? roof : paint, side * 1.45, 1.91, z, 0.21, 0.39, 0.25);
      batch.add(assets.pebble, assets.material('#a77555'), side * 1.45, 2.38, z, 0.16, 0.2, 0.16);
    }
  }
  for (const mesh of batch.finish(model, false)) mesh.matrixAutoUpdate = false;
  return model;
}

/** A closed volume seen only from below the waterline. The real hull, rigging,
 * rider and gate keep their depth occlusion as the camera crosses the surface. */
function depths() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { clock: { value: 0 } },
    vertexShader: `varying vec3 world;
      void main() {
        world = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }`,
    fragmentShader: `varying vec3 world; uniform float clock;
      void main() {
        vec3 ray = normalize(world - cameraPosition);
        float up = smoothstep(-0.58, 0.77, ray.y);
        vec2 q = world.xz * 0.14;
        float caustic = sin(q.x + clock) + sin(q.y * 1.9 + sin(q.x * 1.8) - clock * 0.81);
        float stripe = dot(ray.xz, vec2(13.0, 22.0)) + ray.y * 4.6 + 0.34 * sin(clock + ray.y);
        float light = pow(abs(sin(stripe + 0.75 * sin(stripe * 1.24 + clock * 0.48))), 6.0);
        vec3 shade = mix(vec3(0.001, 0.009, 0.028), vec3(0.034, 0.57, 0.55), up * up);
        shade += vec3(0.042, 0.19, 0.18) * (light + 0.22 * caustic) * up;
        shade += vec3(0.26, 0.54, 0.47) * smoothstep(-1.0, 0.0, world.y) * exp(-abs(caustic) * 4.0);
        gl_FragColor = vec4(shade, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(new THREE.CylinderGeometry(105, 105, 84, 40), material);
}

function funnel() {
  const geometry = new THREE.CylinderGeometry(1.16, 0.025, 1, 56, 32, true);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.45, 0), 1.4);
  return new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true,
    uniforms: { clock: { value: 0 }, fade: { value: 0 } },
    vertexShader: `varying vec2 at; uniform float clock; uniform float fade;
      ${vortexProfile}
      void main() {
        at = position.xz;
        vec3 p = vec3(at.x, vortexHeight(at, clock) * fade, at.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `varying vec2 at; uniform float clock; uniform float fade;
      ${vortexStreaks}
      void main() {
        float r = length(at);
        vec3 lines = vortexLines(at, clock, 1.0);
        float froth = smoothstep(0.51, 0.82, dot(lines, vec3(0.44, 0.36, 0.20)));
        vec3 tint = mix(vec3(0.002, 0.025, 0.054), vec3(0.37, 0.90, 0.86), froth * (0.35 + lines.z * 0.6));
        float veil = smoothstep(0.025, 0.28, r) * (1.0 - smoothstep(0.89, 1.16, r));
        gl_FragColor = vec4(tint, veil * fade * (0.25 + 0.31 * lines.x + 0.32 * froth));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
}

/** One batch of airborne drops and wind-torn sheets. Reconstruct the launch
 * crest from each seed so rewinding the clock also rewinds the splash. */
function spindrift(water: WaveField) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.8);
  geometry.instanceCount = 480;
  const seeds = new Float32Array(geometry.instanceCount * 4);
  const random = seededRandom(408);
  for (let i = 0; i < seeds.length; i++) seeds[i] = random();
  geometry.setAttribute('launch', new THREE.InstancedBufferAttribute(seeds, 4));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { vortex: { value: water.vortex }, vortexLook: { value: water.vortexLook }, fade: { value: 0 } },
    vertexShader: `attribute vec4 launch; uniform vec4 vortex; uniform vec2 vortexLook; uniform float fade;
      varying vec2 at; varying vec3 plume;
      ${vortexProfile}
      void main() {
        float life = 0.77 + launch.w * 0.86;
        float age = fract(launch.y + vortex.w / life);
        float born = vortex.w - age * life;
        float radius = 0.98 + launch.z * 0.55;
        float angle = 6.283185 * launch.x + 0.26 * born;
        float crest = vortexLook.x * vortexHeight(radius * vec2(sin(angle), cos(angle)), born);
        float kick = smoothstep(-0.18, 1.42, crest);
        angle += age * life * (0.49 + 0.19 * age + 0.11 * launch.z);
        radius -= age * life * (0.11 + 0.086 * launch.z);
        vec2 radial = vec2(sin(angle), cos(angle));
        vec2 pos = radius * radial;
        float arc = 4.0 * age * (1.0 - age) * (0.64 + 1.96 * launch.w * launch.w);
        float y = vortexLook.y * (crest + arc * kick - age * age * (0.8 + 1.6 * launch.w));
        vec4 centre = modelViewMatrix * vec4(pos.x, y / vortexLook.x, pos.y, 1.0);
        vec2 axis = (viewMatrix * vec4(radial.y, 0.75 * (0.5 - age), -radial.x, 0.0)).xy;
        axis /= max(0.10, length(axis));
        float mist = step(0.58, fract(launch.z * 17.0 + launch.x));
        vec2 size = mix(vec2(0.21, 0.057), vec2(0.87, 0.41) * (0.77 + age), mist);
        centre.xy += mat2(axis, vec2(-axis.y, axis.x)) * (position.xy * size * (0.58 + launch.w));
        gl_Position = projectionMatrix * centre;
        at = position.xy;
        plume = vec3(fade * kick * smoothstep(0.0, 0.13, age) * (1.0 - smoothstep(0.48, 1.0, age)), mist, launch.z);
      }`,
    fragmentShader: `varying vec2 at; varying vec3 plume;
      ${vortexNoise}
      void main() {
        float density = 1.0 - smoothstep(0.03, 1.0, dot(at, at));
        if (plume.y > 0.5) {
          vec2 p = at * vec2(3.2, 4.7) + plume.z * 91.0;
          density *= 0.36 * smoothstep(0.18, 0.86, 0.68 * foamNoise(p) + 0.32 * foamNoise(p * 3.6));
        }
        gl_FragColor = vec4(vec3(0.95, 1.31, 1.37), density * plume.x);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(geometry, material);
}

export class Whirlpool extends Undertow {
  static readonly layer = 6;
  private readonly sheltered: string[] = [];
  private readonly deep = depths();
  private readonly throat = funnel();
  private readonly spray: ReturnType<typeof spindrift>;
  private readonly fill = new THREE.HemisphereLight('#acf7ff', '#316caa', 1.65);
  private readonly sun = new THREE.DirectionalLight('#9bf9f4', 2.1);
  private readonly bubbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1),
    new THREE.MeshBasicMaterial({ color: '#bbfff8', transparent: true, opacity: 0.58, depthWrite: false }), 210);
  private readonly drop = new THREE.Object3D();
  private readonly shot = new THREE.Vector3();
  private disposed = false;

  constructor(scene: THREE.Scene, body: BoatBody, course: readonly Thread[], count: number,
    private readonly water: WaveField, private readonly fleet: BoatFleet, private readonly assets: WorldAssets) {
    super(body, course, count);
    // The ferries take over the crossing while the eyes are open. Free-ranging
    // skiffs would otherwise row over the throat as if it were shallow water.
    for (const { body: skiff, target, hidden } of fleet.actors.values()) {
      if (!target || hidden || isShip(skiff.kind)) continue;
      this.sheltered.push(skiff.id);
      fleet.setHidden(skiff.id, true);
    }
    const models: THREE.Group[] = [];
    for (const { body: hull } of this.crossings) {
      const paint = models.length % 2;
      const model = models[paint]?.clone() ?? ferry(assets, hull, paint === 0);
      models.push(model);
      const actor = fleet.addShip(hull, model);
      actor.group.position.set(hull.x, 0, hull.z);
      actor.group.rotation.y = hull.yaw;
      fleet.setAfloat(hull.id, true);
    }
    this.bubbles.frustumCulled = false;
    this.bubbles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.spray = spindrift(water);
    scene.add(this.spray);
    this.sun.position.set(0.81, 1, -0.25);
    for (const item of [this.deep, this.throat, this.bubbles, this.fill, this.sun]) {
      item.layers.set(Whirlpool.layer);
      scene.add(item);
    }
    this.draw(0);
  }

  draw(clock: number) {
    const { eye, body: { x, z } } = this;
    const underwater = !this.caught && this.lift.y < -1;
    this.deep.visible = this.throat.visible = this.bubbles.visible = underwater && !!eye;
    this.spray.visible = false;
    if (!eye) {
      this.water.vortex.z = 0;
      this.water.vortexLook.set(0, 0);
      return;
    }
    const fade = 1 - smoothstep(z - eye.z, 31, 43);
    this.water.vortex.set(eye.x, eye.z, eye.radius * fade, clock);
    this.water.vortexLook.set(eye.radius, fade);
    const spray = fade * (1 - smoothstep(Math.hypot(eye.x - x, eye.z - z), 92, 118));
    this.spray.visible = spray > 0;
    this.spray.position.set(eye.x, WATER_LEVEL, eye.z);
    this.spray.scale.setScalar(eye.radius);
    this.spray.material.uniforms.fade.value = spray;
    if (!underwater) return;
    this.deep.position.set(x, -42, z);
    this.throat.position.set(eye.x, WATER_LEVEL, eye.z);
    this.throat.scale.setScalar(eye.radius);
    this.throat.visible = fade > 0;
    this.throat.material.uniforms.fade.value = fade;
    this.deep.material.uniforms.clock.value = this.throat.material.uniforms.clock.value = clock;
    for (let i = 0; i < this.bubbles.count; i++) {
      const v = (i * 0.618 + clock * (0.075 + (i % 7) * 0.014)) % 1;
      const r = 3.8 + (i % 13) * 1.8;
      this.drop.position.set(x + Math.cos(i * 3.72 + v) * r, -43 + v * 42, z + Math.sin(i * 2.45 + v) * r - v * 7);
      const size = (0.027 + i % 8 * 0.015) * Math.sin(v * Math.PI);
      this.drop.scale.set(size, size * 1.37, size);
      this.drop.updateMatrix();
      this.bubbles.setMatrixAt(i, this.drop.matrix);
    }
    this.bubbles.instanceMatrix.needsUpdate = true;
  }

  compose(camera: THREE.PerspectiveCamera, target: THREE.Vector3, still: boolean) {
    const { body, lift, shot } = this;
    const wide = Math.max(1, 0.76 / camera.aspect);
    if (this.caught && this.hull && this.eye) {
      const eye = this.eye;
      const t = this.sinkProgress;
      const reveal = smoothstep(t, 0, 0.27);
      const orbit = still ? 0 : smoothstep(t, 0.16, 0.93);
      const drop = smoothstep(t, 0.44, 0.92);
      const theta = 2.38 - 1.32 * orbit;
      const distance = (44 - 26 * orbit) * wide;
      const height = (33 + (still ? 5 : 14 * Math.sin(Math.PI * orbit) + 2 * orbit)) * Math.sqrt(wide);
      camera.position.lerp(shot.set(eye.x + Math.sin(theta) * distance, height, eye.z + Math.cos(theta) * distance), reveal);
      const follow = 0.58 * (1 - drop);
      target.lerp(shot.set(eye.x + (body.x - eye.x) * follow, 6 - 12 * drop, eye.z + (body.z - eye.z) * follow), reveal);
    } else if (this.caught) {
      const u = Math.max(smoothstep(Math.abs(lift.roll), 0.18, 0.47), smoothstep(-lift.y, 0, 4));
      camera.position.lerp(shot.set(body.x + 32 * wide, 31, body.z - 26 * wide), u);
      target.lerp(shot.set(body.x, Math.max(0, lift.y + 11), body.z), u);
    } else if (lift.y < 0) {
      const u = smoothstep(-lift.y, 0, 19);
      const angle = body.yaw + Math.PI - (still ? 0.81 : 0.97);
      const reach = 53 * wide;
      camera.position.lerp(shot.set(body.x + Math.sin(angle) * reach, lift.y + 16, body.z + Math.cos(angle) * reach), u);
      target.lerp(shot.set(body.x + Math.sin(body.yaw) * 4, lift.y + 14.6, body.z + Math.cos(body.yaw) * 4), u);
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    super.dispose();
    for (const { body } of this.crossings) {
      const actor = this.fleet.removeShip(body.id);
      this.assets.disposeBatches(actor.group);
    }
    for (const id of this.sheltered) this.fleet.setHidden(id, false);
    this.water.vortex.set(0, 0, 0, 0);
    this.water.vortexLook.set(0, 0);
    this.sun.removeFromParent();
    this.fill.removeFromParent();
    this.bubbles.dispose();
    for (const mesh of [this.deep, this.throat, this.bubbles, this.spray]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
