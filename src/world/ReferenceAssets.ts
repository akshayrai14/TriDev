import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { azimuthOf, rollColumnsFor, rollEquirect, sampleSky } from './skyMath';
import type { SkyImage, SkySample } from './skyMath';
import type { Atmosphere } from './GhatWorld';

/**
 * Photographic references bundled with the app: three captured skies that light
 * the world through image-based lighting, and scanned CC0 props that stand in
 * for objects too small and irregular to build convincingly out of boxes.
 *
 * Everything here is optional. If a file is missing or a decode fails the world
 * keeps its procedural sky and hand-built geometry, so the walk still runs.
 */

export const PROP_SLUGS = [
  'brass_diya_lantern', 'brass_pot_01', 'brass_vase_02', 'metal_jug',
  'planter_pot_clay', 'ceramic_pot', 'wicker_basket_01', 'wicker_basket_02',
  'wooden_bucket_01', 'wooden_crate_01', 'folding_wooden_stool', 'wooden_stool_01',
  'tea_set_01', 'painted_wooden_bench', 'shrub_01', 'shrub_03',
  'boulder_01', 'rock_moss_set_01',
] as const;
export type PropSlug = typeof PROP_SLUGS[number];

export interface SkyEnvironment {
  /**
   * Prefiltered radiance, for `scene.environment` and as the visible sky: three
   * draws a (lightly blurred) background straight from a prefiltered map.
   */
  texture: THREE.Texture;
  /** Where the captured sun ended up once the image was aligned. */
  sun: SkySample;
}

interface PropTemplate {
  object: THREE.Object3D;
  /** Footprint radius and height, measured from the scanned mesh. */
  radius: number;
  height: number;
}

/** Bearings the world wants light to arrive from, per mood. */
const SUN_BEARING: Record<Atmosphere, THREE.Vector3> = {
  dawn: new THREE.Vector3(0.65, 0.29, -0.8),
  day: new THREE.Vector3(0.6, 0.9, -0.4),
  evening: new THREE.Vector3(-0.8, 0.25, -0.4),
};

export class ReferenceAssets {
  private gltf?: Promise<import('three/addons/loaders/GLTFLoader.js').GLTFLoader>;
  private hdr = new HDRLoader();
  private pmrem: THREE.PMREMGenerator;
  private environments = new Map<Atmosphere, SkyEnvironment | null>();
  private environmentRequests = new Map<Atmosphere, Promise<SkyEnvironment | null>>();
  private props = new Map<PropSlug, PropTemplate | null>();
  private propRequests = new Map<PropSlug, Promise<PropTemplate | null>>();
  private owned = new Set<THREE.Texture | THREE.Material | THREE.BufferGeometry>();
  private targets = new Set<THREE.WebGLRenderTarget>();
  private disposed = false;

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
  }

  private url(path: string): string {
    return `${import.meta.env.BASE_URL}${path}`;
  }

  /** Prefiltered lighting for a mood, loaded once and cached. */
  environment(mood: Atmosphere): Promise<SkyEnvironment | null> {
    const ready = this.environments.get(mood);
    if (ready !== undefined) return Promise.resolve(ready);
    const pending = this.environmentRequests.get(mood);
    if (pending) return pending;
    const request = this.loadEnvironment(mood).catch(error => {
      console.warn(`The ${mood} sky capture could not be used; keeping the procedural sky.`, error);
      return null;
    }).then(result => {
      if (!this.disposed) this.environments.set(mood, result);
      this.environmentRequests.delete(mood);
      return result;
    });
    this.environmentRequests.set(mood, request);
    return request;
  }

  private async loadEnvironment(mood: Atmosphere): Promise<SkyEnvironment | null> {
    const texture = await this.hdr.loadAsync(this.url(`hdri/${mood}.hdr`));
    if (this.disposed) { texture.dispose(); return null; }
    const image = texture.image as { data: Float32Array; width: number; height: number };
    const sky: SkyImage = { data: image.data, width: image.width, height: image.height, stride: 4 };
    // Align the captured sun with the bearing the mood already lights from, so
    // shadows, water glints and the reflected sky all agree.
    const measured = sampleSky(sky, 2);
    const wanted = SUN_BEARING[mood];
    rollEquirect(sky, rollColumnsFor(measured.azimuth, azimuthOf(wanted), image.width));
    texture.needsUpdate = true;
    texture.mapping = THREE.EquirectangularReflectionMapping;
    const sun = sampleSky(sky, 2);
    const target = this.pmrem.fromEquirectangular(texture);
    this.targets.add(target);
    // Everything is read from the prefiltered map from here on, the sky included, so the full-size capture is let go
    // on the graphics card at once. Shown as the background itself, three would filter it a second time, mid-frame.
    texture.dispose();
    return { texture: target.texture, sun };
  }

  /** A cached prop template, or null while it loads or if it is unavailable. */
  prop(slug: PropSlug): PropTemplate | null {
    return this.props.get(slug) ?? null;
  }

  /** Loads props in the background; resolves once every request has settled. */
  async loadProps(slugs: readonly PropSlug[]): Promise<void> {
    for (let i = 0; i < slugs.length && !this.disposed; i += 3) {
      await Promise.all(slugs.slice(i, i + 3).map(slug => this.requestProp(slug)));
    }
  }

  private requestProp(slug: PropSlug): Promise<PropTemplate | null> {
    const ready = this.props.get(slug);
    if (ready !== undefined) return Promise.resolve(ready);
    const pending = this.propRequests.get(slug);
    if (pending) return pending;
    const request = this.loadProp(slug).catch(error => {
      console.warn(`The ${slug} reference model could not be used; keeping the built geometry.`, error);
      return null;
    }).then(result => {
      if (!this.disposed) this.props.set(slug, result);
      this.propRequests.delete(slug);
      return result;
    });
    this.propRequests.set(slug, request);
    return request;
  }

  private async loadProp(slug: PropSlug): Promise<PropTemplate | null> {
    this.gltf ??= Promise.all([
      import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js'),
    ]).then(([{ GLTFLoader }, { MeshoptDecoder }]) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));
    const loaded = await (await this.gltf).loadAsync(this.url(`props/${slug}.glb`));
    if (this.disposed) return null;
    const object = loaded.scene;
    object.name = slug;
    object.traverse(item => {
      if (!(item instanceof THREE.Mesh)) return;
      item.castShadow = true;
      item.receiveShadow = true;
      this.owned.add(item.geometry);
      for (const material of Array.isArray(item.material) ? item.material : [item.material]) {
        if (material instanceof THREE.MeshStandardMaterial) {
          material.envMapIntensity = 1;
          // Scanned foliage is authored as double-sided cut-outs.
          if (material.alphaTest > 0 || material.transparent) material.side = THREE.DoubleSide;
        }
        this.owned.add(material);
        for (const value of Object.values(material)) {
          if (value instanceof THREE.Texture) this.owned.add(value);
        }
      }
    });
    // Scans are exported in metres with an arbitrary origin; rest them on y = 0.
    const box = new THREE.Box3().setFromObject(object);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    object.position.set(-center.x, -box.min.y, -center.z);
    const holder = new THREE.Group();
    holder.add(object);
    return { object: holder, radius: Math.max(size.x, size.z) / 2, height: size.y };
  }

  /** An independent copy of a loaded prop, sharing its geometry and materials. */
  instance(slug: PropSlug): THREE.Object3D | null {
    const template = this.props.get(slug);
    return template ? template.object.clone(true) : null;
  }

  /** Measured footprint of a prop, for keeping placements clear of each other. */
  footprint(slug: PropSlug): { radius: number; height: number } | null {
    const template = this.props.get(slug);
    return template ? { radius: template.radius, height: template.height } : null;
  }

  dispose(): void {
    this.disposed = true;
    for (const target of this.targets) target.dispose();
    for (const item of this.owned) item.dispose();
    this.targets.clear();
    this.owned.clear();
    this.environments.clear();
    this.props.clear();
    this.pmrem.dispose();
  }
}
