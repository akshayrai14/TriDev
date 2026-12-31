import * as THREE from 'three';
import { createShipInBottle } from './Galleon';
import { GeometryBatch, type WorldAssets } from './geometry';
import { BOTTLES } from './relics';

/** A macro insert on the game's own canvas, with one brass cradle per hit target. */
export class BottleCabinet {
  private readonly scene = new THREE.Scene();
  private readonly lens = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 15);
  private readonly stock = BOTTLES.map(kind => createShipInBottle(kind));
  private readonly bays: THREE.Group[] = [];
  private readonly back;
  private readonly wood;
  private time = 0;
  private aspect = 0;

  constructor(private readonly assets: WorldAssets) {
    this.lens.position.z = 3;
    const grain = assets.materialMaps('wood');
    this.wood = new THREE.MeshStandardMaterial({ color: '#9b5031', map: grain.color, bumpMap: grain.height, bumpScale: 0.024, roughness: 0.66 });
    this.back = new THREE.Mesh(assets.box, this.wood);
    this.back.position.z = -0.25;
    const key = new THREE.DirectionalLight('#ffe6b6', 2.4);
    key.position.set(-1.3, 2.4, 0.97);
    const rim = new THREE.DirectionalLight('#e5f7ff', 2.8);
    rim.position.set(1.62, 0.86, -1.37);
    this.scene.add(this.back, new THREE.HemisphereLight('#ffeabc', '#aa6343', 1.18), key, rim);
    const brass = assets.material('#d8a14b'), velvet = assets.material('#6d1221');
    for (const { group } of this.stock) {
      const bay = new THREE.Group();
      const b = new GeometryBatch(assets);
      b.box(this.wood, 0, -0.094, 0, 0.443, 0.025, 0.18);
      b.box(brass, 0, -0.084, 0.093, 0.444, 0.003, 0.012);
      b.box(velvet, -0.032, -0.075, 0, 0.333, 0.014, 0.13);
      for (const side of [-1, 1]) {
        const x = -0.049 + 0.09 * side;
        b.box(brass, x, -0.062, 0, 0.027, 0.013, 0.105);
        b.box(velvet, x, -0.051, 0.046, 0.024, 0.017, 0.016);
        b.ball(brass, x, -0.057, 0.055, 0.004);
      }
      b.finish(bay, false);
      const lantern = new THREE.PointLight('#ffa650', 0.19, 0.51, 2);
      lantern.position.set(-0.033, 0.088, -0.11);
      bay.add(lantern, group);
      this.bays.push(bay);
      this.scene.add(bay);
    }
  }

  render(renderer: THREE.WebGLRenderer, dt: number) {
    const { clientWidth, clientHeight } = renderer.domElement;
    const aspect = clientWidth / Math.max(1, clientHeight);
    // The horizontal counter folds into three shelves in portrait, matching the button grid.
    const stacked = aspect <= 1;
    const width = stacked ? 0.5 : Math.max(1.49, 0.58 * aspect);
    const height = width / aspect;
    if (aspect !== this.aspect) {
      this.aspect = aspect;
      this.lens.left = -width / 2; this.lens.right = width / 2;
      this.lens.top = height / 2; this.lens.bottom = -height / 2;
      this.lens.updateProjectionMatrix();
      this.back.scale.set(width, height, 0.02);
      for (const [i, bay] of this.bays.entries()) {
        bay.position.set(stacked ? 0 : (i - 1) * width * 0.304,
          height * (stacked ? 0.031 + (1 - i) * 0.222 : 0.031), 0);
        bay.scale.setScalar(stacked ? Math.min(1, height * 0.86) : 1);
      }
    }
    this.time += dt;
    for (const [i, bottle] of this.stock.entries()) {
      const t = this.time + i * 1.63;
      bottle.rock(t);
      bottle.group.rotation.set(0.047 * Math.cos(t * 0.84), 0.2 * Math.sin(0.88 * t), 0, 'YXZ');
      bottle.group.position.x = -0.045;
    }
    renderer.render(this.scene, this.lens);
  }

  dispose() {
    for (const bottle of this.stock) bottle.dispose();
    this.wood.dispose();
    this.assets.disposeBatches(this.scene);
  }
}
