import * as THREE from 'three';

/** The layer of everything the river mirrors: stone, houses, boats, the sky, and the lights falling on them. */
export const REFLECTED_LAYER = 5;

const UP = new THREE.Vector3(0, 1, 0);
const BIAS = new THREE.Matrix4().set(
  0.5, 0, 0, 0.5,
  0, 0.5, 0, 0.5,
  0, 0, 0.5, 0.5,
  0, 0, 0, 1,
);

/** Puts `root` and everything under it, except the branches in `skip`, into the river's reflection. */
export function markReflected(root: THREE.Object3D, skip: readonly (THREE.Object3D | null)[] = []): void {
  if (skip.includes(root)) return;
  root.layers.enable(REFLECTED_LAYER);
  for (const child of root.children) markReflected(child, skip);
}

/**
 * The Ganga's reflection. A camera mirrored under the surface draws only what
 * carries the reflected layer into a small target, its near plane tilted onto
 * the water so nothing below the surface leaks in. It reuses the frame's
 * shadow map and the very shaders the frame draws with, so it costs draw
 * calls but never a shadow pass or a compile. The lights must carry the layer
 * too: a pass that saw fewer lights would rebuild every shader for them.
 */
export class RiverMirror {
  readonly target: THREE.WebGLRenderTarget;
  /** Maps a world position on the water to coordinates in `target`. */
  readonly matrix = new THREE.Matrix4();
  /** How much of the reflection the water shows: zero whenever the mirror was not drawn for this frame. */
  readonly strength = { value: 0 };
  /** The target's size against the drawing buffer. */
  scale = 0.5;
  /** Draw calls and triangles of the last reflection drawn. */
  readonly drawn = { calls: 0, triangles: 0 };
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly frustum = new THREE.Frustum();
  private readonly viewProjection = new THREE.Matrix4();
  private readonly buffer = new THREE.Vector2();
  private readonly eye = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private readonly rotation = new THREE.Matrix4();
  private readonly plane = new THREE.Plane();
  private readonly clip = new THREE.Vector4();
  private readonly corner = new THREE.Vector4();

  /** `reach` limits how far the mirror camera draws; the water mists anything past it into the sky anyway. */
  constructor(private readonly level: number, private readonly reach = 240) {
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true });
    this.target.texture.generateMipmaps = false;
    this.target.texture.name = 'River reflection';
    this.camera.layers.set(REFLECTED_LAYER);
  }

  /** Draws the reflection of `camera`'s view, or fades it out when `wanted` is false or the eye is under the water.
   * Unless `refresh` is set, the last reflection is kept: it is pinned to the world through `matrix`, so a frame old it
   * still lines up. `hidden` lists branches that carry nothing reflected; they are switched off for the pass so the
   * renderer does not walk them. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, wanted: boolean,
    refresh = true, hidden: readonly THREE.Object3D[] = []): void {
    camera.updateMatrixWorld();
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    if (!wanted || this.eye.y < this.level + 0.04) {
      this.strength.value = 0;
      return;
    }
    if (!refresh && this.strength.value > 0) return;
    renderer.getDrawingBufferSize(this.buffer);
    const width = Math.max(1, Math.round(this.buffer.x * this.scale));
    const height = Math.max(1, Math.round(this.buffer.y * this.scale));
    if (this.target.width !== width || this.target.height !== height) this.target.setSize(width, height);

    const mirror = this.camera;
    this.rotation.extractRotation(camera.matrixWorld);
    this.ahead.set(0, 0, -1).applyMatrix4(this.rotation).add(this.eye);
    mirror.position.set(this.eye.x, 2 * this.level - this.eye.y, this.eye.z);
    mirror.up.set(0, 1, 0).applyMatrix4(this.rotation).reflect(UP);
    mirror.lookAt(this.ahead.x, 2 * this.level - this.ahead.y, this.ahead.z);
    mirror.fov = camera.fov;
    mirror.aspect = camera.aspect;
    mirror.zoom = camera.zoom;
    mirror.near = camera.near;
    mirror.far = Math.min(camera.far, this.reach);
    mirror.updateProjectionMatrix();
    mirror.updateMatrixWorld();
    this.matrix.copy(BIAS).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);

    // Lengyel's oblique near plane: the camera's near plane becomes the water surface.
    this.plane.set(UP, -this.level).applyMatrix4(mirror.matrixWorldInverse);
    this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const projection = mirror.projectionMatrix.elements;
    this.corner.set(
      (Math.sign(this.clip.x) + projection[8]) / projection[0],
      (Math.sign(this.clip.y) + projection[9]) / projection[5],
      -1,
      (1 + projection[10]) / projection[14],
    );
    this.clip.multiplyScalar(2 / this.clip.dot(this.corner));
    projection[2] = this.clip.x;
    projection[6] = this.clip.y;
    projection[10] = this.clip.z + 1;
    projection[14] = this.clip.w;
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();

    // The shadow map is the frame's own; redrawn from this camera it would hold only what the river mirrors.
    const shadows = renderer.shadowMap.needsUpdate;
    const previous = renderer.getRenderTarget();
    renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.state.buffers.depth.setMask(true);
    if (!renderer.autoClear) renderer.clear();
    const calls = renderer.info.render.calls;
    const triangles = renderer.info.render.triangles;
    for (const item of hidden) item.visible = false;
    try {
      renderer.render(scene, mirror);
    } finally {
      for (const item of hidden) item.visible = true;
      renderer.setRenderTarget(previous);
      renderer.shadowMap.needsUpdate = shadows;
    }
    this.drawn.calls = renderer.info.render.calls - calls;
    this.drawn.triangles = renderer.info.render.triangles - triangles;
    this.strength.value = 1;
  }

  /** Counts, under `key`, the meshes the last reflection could have drawn. A debugging aid. */
  census(scene: THREE.Object3D, key: (mesh: THREE.Mesh) => string): Record<string, number> {
    const counts: Record<string, number> = {};
    if (this.strength.value === 0) return counts;
    this.viewProjection.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.viewProjection);
    scene.traverseVisible(item => {
      if (!(item instanceof THREE.Mesh) || !item.layers.test(this.camera.layers)) return;
      if (item.frustumCulled && !this.frustum.intersectsObject(item)) return;
      const name = key(item);
      counts[name] = (counts[name] ?? 0) + 1;
    });
    return counts;
  }

  dispose(): void {
    this.target.dispose();
  }
}
