import * as THREE from 'three';
import { GeometryBatch } from './geometry';
import type { WorldAssets } from './geometry';
import type { B2 } from './B2';
import type { Playback, Shot } from './screenplay';
import { Traveler } from './Traveler';

export type Interior = Extract<Shot, 'desk' | 'invite' | 'alarm' | 'sleep' | 'door' | 'home'>;

/** Built on the first flashback. This set replaces the river draw, never a second canvas or render pass. */
export class Study {
  private readonly room = new THREE.Scene();
  private readonly lens = new THREE.PerspectiveCamera(42, 1, 0.012, 12);
  private readonly adi = new Traveler();
  private readonly furniture = new THREE.Group();
  private readonly fill = new THREE.HemisphereLight('#bfd6ff', '#cf8865', 0.8);
  private readonly windowLight = new THREE.DirectionalLight('#81bfff', 1.45);
  private readonly lamp = new THREE.PointLight('#ffb25c', 1.65, 2.5);
  private readonly glow = new THREE.PointLight('#74deff', 0.42, 1.6);
  private readonly lane = new Image();
  private readonly screen: THREE.CanvasTexture;
  private readonly paper: THREE.CanvasTexture;
  private readonly window: THREE.CanvasTexture;
  private readonly left = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private shot?: Interior;

  constructor(assets: WorldAssets) {
    const set = new GeometryBatch(assets);
    const wood = assets.material('#835334', 'wood');
    const trim = assets.material('#442925', 'wood');
    const brass = assets.material('#cf9141');
    const iron = assets.material('#19202a');
    const jade = assets.material('#156361');
    const paper = assets.material('#ece0bf');
    const wall = assets.material('#567978', 'plaster');
    const plane = new THREE.PlaneGeometry(1, 1);
    const panel = (width: number, height: number, lit: boolean) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      const mat = lit ? new THREE.MeshBasicMaterial({ map, toneMapped: false }) : new THREE.MeshStandardMaterial({ map });
      assets.materials.add(mat);
      assets.textures.add(map);
      return { mat, map };
    };

    set.box(wood, 0, 0.71, 0.605, 1.89, 0.06, 0.78);
    set.box(trim, 0, 0.644, 0.27, 1.8, 0.09, 0.08);
    set.box(wood, 0, 0.36, -0.12, 0.47, 0.08, 0.45);
    set.box(trim, 0, 0.69, -0.34, 0.46, 0.65, 0.053);
    const house = new GeometryBatch(assets);
    house.box(wall, -1.55, 1.55, 0, 0.08, 3.1, 4.4);
    house.box(wall, 0, 1.55, 1.32, 3.4, 3.1, 0.08);
    house.box(wall, 0, 1.55, -1.47, 3.4, 3.1, 0.08);
    house.box(trim, 0, -0.025, 0, 3.4, 0.05, 4);
    const window = panel(768, 576, true);
    this.window = window.map;
    house.add(plane, window.mat, -0.42, 1.26, -1.36, 1.84, 1.38, 1);
    for (const x of [-1.36, 0.52]) house.box(wood, x, 1.26, -1.31, 0.082, 2.52, 0.095);
    for (const x of [-1.36, 0.27]) {
      for (let i = 0; i < 5; i++) house.cylinder(i % 2 ? jade : assets.material('#1c4747'), x + i * 0.07, 1.15, -1.16, 0.05, 1.92);
      for (let i = 0; i < 18; i++) {
        const flower = assets.material(i % 5 === 2 ? '#c12c16' : i % 2 ? '#ff9021' : '#ffc02f');
        house.ball(flower, x + 0.14, 1.91 - 0.056 * i, -1.077, 0.037);
      }
    }
    house.finish(this.room);
    for (let shelf = 0; shelf < 2; shelf++) {
      const y = 0.99 + shelf * 0.41;
      set.box(wood, -1.38, y, 0.12, 0.32, 0.045, 1.45);
      for (let i = 0; i < 14; i++) {
        const height = 0.19 + (i * 7 + shelf) % 5 * 0.026;
        const z = -0.49 + i * 0.054;
        set.box([jade, iron, brass, trim, paper][(i + shelf) % 5], -1.36, y + 0.02 + height / 2, z, 0.19, height, 0.049);
        set.box(paper, -1.263, y + height - 0.018, z, 0.003, 0.01, 0.045);
      }
    }

    // Hinged laptop, ink on a ruled sheet, tea and a brass task lamp.
    set.box(iron, 0.116, 0.752, 0.506, 0.506, 0.023, 0.308);
    for (let row = 0; row < 5; row++) for (let key = 0; key < 14; key++)
      set.box(assets.material('#44515f'), -0.096 + key * 0.0325, 0.766, 0.504 + row * 0.029, 0.029, 0.006, 0.024);
    set.box(assets.material('#34414b'), 0.116, 0.765, 0.419, 0.151, 0.003, 0.09);
    set.add(assets.box, iron, 0.116, 0.909, 0.683, 0.507, 0.304, 0.016, 0, 0.15);
    const display = panel(1024, 576, true);
    this.screen = display.map;
    set.add(plane, display.mat, 0.116, 0.91, 0.674, 0.482, 0.271, 1, Math.PI, 0.15);
    set.box(assets.material('#87392a'), -0.25, 0.748, 0.42, 0.297, 0.014, 0.372, -0.11);
    const notes = panel(480, 600, false);
    this.paper = notes.map;
    set.add(plane, notes.mat, -0.25, 0.756, 0.42, 0.282, 0.357, 1, Math.PI, Math.PI / 2, -0.11);
    set.line(iron, new THREE.Vector3(-0.369, 0.762, 0.354), new THREE.Vector3(-0.363, 0.762, 0.52), 0.006);
    set.line(brass, new THREE.Vector3(-0.37, 0.762, 0.34), new THREE.Vector3(-0.369, 0.762, 0.354), 0.004);
    for (let i = 0; i < 3; i++) {
      const y = 0.743 + i * 0.05;
      const cover = [jade, trim, brass][i];
      set.box(cover, 0.59, y + 0.023, 0.57, 0.24, 0.05, 0.31, i * 0.13);
      set.box(paper, 0.593, y + 0.023, 0.565, 0.24, 0.037, 0.307, i * 0.13);
    }
    const cup = new THREE.CylinderGeometry(0.053, 0.035, 0.098, 24);
    set.add(cup, assets.material('#b55735'), -0.375, 0.789, 0.639);
    set.cylinder(trim, -0.375, 0.839, 0.639, 0.048, 0.002);
    set.cylinder(jade, -0.61, 0.759, 0.41, 0.11, 0.038);
    const elbow = new THREE.Vector3(-0.717, 1.105, 0.38);
    set.line(brass, new THREE.Vector3(-0.61, 0.766, 0.41), elbow, 0.014);
    set.line(brass, elbow, new THREE.Vector3(-0.453, 1.313, 0.392), 0.014);
    set.ball(jade, elbow.x, elbow.y, elbow.z, 0.035);
    const shade = new THREE.CylinderGeometry(0.055, 0.137, 0.155, 32);
    set.add(shade, jade, -0.43, 1.253, 0.39, 1, 1, 1, 0, 0, 0.34);
    set.add(assets.cylinder, assets.material('#fff3be', 'plain', true), -0.403, 1.178, 0.39, 0.135, 0.009, 0.135, 0, 0, 0.34);
    set.finish(this.furniture);
    for (const shape of [plane, cup, shade]) shape.dispose();
    this.windowLight.position.set(-1.2, 1.7, -1.8);
    this.lamp.position.set(-0.292, 1.13, 0.34);
    this.glow.position.set(0.13, 0.97, 0.54);
    this.adi.setStoryIdentity(true);
    this.adi.applyCloth(assets.materialMaps('linen'));
    this.adi.setPack(false);
    this.adi.setSeated(1);
    this.adi.group.position.set(0, -0.317, -0.1);
    this.adi.group.rotation.y = 0;
    this.room.add(this.furniture, this.adi.group, this.fill, this.windowLight, this.lamp, this.glow);
    this.lane.onload = () => { if (this.shot) this.paint(this.shot); };
    this.lane.src = import.meta.env.BASE_URL + 'textures/gali.webp';
  }

  private paint(shot: Interior) {
    const morning = shot === 'door' || shot === 'home';
    const pane = this.window.image.getContext('2d')!;
    pane.fillStyle = morning ? '#fdd495' : '#102443';
    pane.fillRect(0, 0, 768, 576);
    if (this.lane.naturalWidth) {
      pane.filter = morning ? 'blur(11px) brightness(1.65)' : 'blur(4px) brightness(.5)';
      pane.globalAlpha = morning ? 0.8 : 0.44;
      pane.drawImage(this.lane, -12, -12, 792, 600);
      pane.filter = 'none';
      pane.globalAlpha = 1;
    }
    this.window.needsUpdate = true;
    const book = this.paper.image.getContext('2d')!;
    book.fillStyle = '#fff3ce';
    book.fillRect(0, 0, 480, 600);
    book.fillStyle = '#98b2bb';
    for (let i = 0; i < 15; i++) book.fillRect(22, 67 + i * 35, 434, 1);
    book.fillStyle = '#293755';
    book.font = 'bold 25px monospace';
    book.fillText('IIT JEE   /   MOCK 08', 38, 52);
    book.font = 'italic 32px Georgia';
    book.fillText('12.  Find the roots', 36, 130);
    book.fillText('x² + 5x + 6 = 0', 69, 200);
    book.fillText('(x + 3)(x + 2) = 0', 69, 269);
    book.fillText('x =    3   or   x = -2', 69, 340);
    book.fillStyle = '#ba3725';
    if (morning) {
      book.fillRect(126, 329, 18, 4);
      book.strokeStyle = '#ba3725';
      book.lineWidth = 2;
      book.beginPath();
      book.ellipse(151, 330, 38, 26, -0.17, 0, Math.PI * 2);
      book.stroke();
    } else book.fillText('?', 365, 340);
    this.paper.needsUpdate = true;

    const c = this.screen.image.getContext('2d')!;
    c.fillStyle = '#052536';
    c.fillRect(0, 0, 1024, 576);
    if (shot === 'invite') {
      if (this.lane.naturalWidth) c.drawImage(this.lane, 225, 0, 799, 604);
      const shade = c.createLinearGradient(0, 0, 890, 0);
      shade.addColorStop(0.34, '#052536');
      shade.addColorStop(1, '#07334336');
      c.fillStyle = shade;
      c.fillRect(0, 0, 1024, 576);
      c.save();
      c.translate(811, 176);
      c.rotate(0.55);
      c.fillStyle = '#ffbd28';
      c.fillRect(-49, -49, 98, 98);
      c.fillStyle = '#ca5b20';
      c.fill(new Path2D('M-49 -49 L49 49 L-49 49Z'));
      c.strokeStyle = '#fff2b5';
      c.lineWidth = 3;
      c.stroke(new Path2D('M-49 -49L49 49M49 -49L-49 49Q-12 117 -53 200'));
      c.restore();
    }
    const [label, title, detail] = {
      desk: ['ADI   /   IIT JEE', 'Mock 08', 'Mathematics   /   Q.12'],
      invite: ['INVITATION   /   01 PLACE LEFT', 'Change', 'B2 is waiting in Assi'],
      alarm: ['ADI REGISTERED   /   P1', '05:40', 'Unlocks at sunrise'],
      sleep: ['INCOMING CALL', 'B2', 'No answer'],
      door: ['06:12   /   ASSI', 'Welcome home', 'Two players connected'],
      home: ['06:12', 'Banaras', 'Two players connected'],
    }[shot];
    c.fillStyle = '#83f1da';
    c.font = 'bold 32px monospace';
    c.fillText(label, 71, 107);
    c.fillStyle = '#fff8e2';
    c.font = shot === 'alarm' ? '192px Georgia' : '112px Georgia';
    c.fillText(title, 65, shot === 'invite' ? 248 : 335);
    if (shot === 'invite') {
      c.font = 'italic 105px Georgia';
      c.fillStyle = '#ffcf78';
      c.fillText('Your Reality', 65, 363);
    }
    c.font = '38px sans-serif';
    c.fillText(detail, 71, 485);
    this.screen.needsUpdate = true;
  }

  compose(shot: Interior, playback: Playback, t: number, aspect: number, b2: B2, still: boolean) {
    if (this.shot !== shot) {
      this.shot = shot;
      this.paint(shot);
    }
    const morning = shot === 'door' || shot === 'home';
    const time = still ? 0 : playback.seconds;
    const sleep = shot === 'sleep' ? THREE.MathUtils.smoothstep(t, 0, 0.67)
      : shot === 'door' ? 1 - THREE.MathUtils.smoothstep(t, 0, 0.4) : 0;
    this.furniture.visible = shot !== 'home';
    this.fill.intensity = morning ? 1.48 : 0.68;
    this.windowLight.color.set(morning ? '#ffe3b1' : '#74baff');
    this.windowLight.position.set(morning ? 1.25 : -1.2, 1.7, morning ? 1.3 : -1.8);
    this.windowLight.intensity = morning ? 2.7 : 1.7;
    this.lamp.intensity = morning ? 0.23 : shot === 'sleep' ? 1.3 - t * 1.2 : 1.3;
    this.glow.intensity = shot === 'sleep' ? 0.39 + 0.16 * Math.cos(time * 5) : morning ? 0.08 : 0.42;
    const lens = this.lens;
    const tall = aspect < 0.9;
    lens.aspect = aspect;
    lens.fov = 40;
    const paper = shot === 'door' && t < 0.42;
    this.adi.group.visible = shot === 'desk' || shot === 'sleep' || (shot === 'door' && !paper);
    if (paper) {
      // Widen the portrait lens rather than lifting it through the lampshade.
      lens.fov = Math.max(40, THREE.MathUtils.radToDeg(2 * Math.atan(0.44 / aspect)));
      lens.position.set(-0.269, 1.12 + 0.13 * t, 0.29);
      lens.lookAt(-0.25, 0.756, 0.411);
    } else if (this.adi.group.visible) {
      this.adi.seatedReach(this.left.set(-0.249, 1.104, 0.526), this.right.set(0.14, 1.113, 0.538),
        0.2 + 0.47 * sleep, (shot === 'desk' ? 0.28 - 0.17 * t : 0.13) + 0.41 * sleep);
      this.adi.update(0, 0, false, time);
      this.adi.speak(time, shot === 'sleep' ? 0 : playback.level, morning, still, sleep);
      const pull = tall ? 0.38 / aspect : 0;
      if (shot === 'door') {
        lens.position.set(1.19 + pull - t * 0.24, 1.235, 0.85 + t * 0.17);
        lens.lookAt(0, 1.105, 0.068);
      } else {
        lens.position.set(1.37 - t * 0.37 + pull, 1.27 - t * 0.1, 0.64 + t * 0.25 - sleep * 0.42);
        lens.lookAt(0, 1.047 - sleep * 0.045, (tall ? 0.21 : 0.284) - t * 0.12 + sleep * 0.17);
      }
    } else if (shot === 'home') {
      if (b2.group.parent !== this.room) this.room.add(b2.group);
      b2.group.position.set(-0.335, 0.54, -0.728);
      b2.group.rotation.set(0, 0.16, 0);
      b2.pose(time, playback.level, 'talk', still);
      lens.position.set(0.115 - t * 0.26, 1.3, (tall ? 1.14 : 0.83) - t * 0.18);
      lens.lookAt(-0.39, 1.18, -0.728);
      lens.fov = 37;
    } else {
      const alarm = shot === 'alarm';
      lens.position.set((alarm ? 0.18 : -0.062) + t * 0.065, 1.026, 0.064 + t * 0.06);
      lens.lookAt(0.116, 0.9, 0.674);
      lens.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(0.255, 0.325 / aspect) / 0.6));
    }
    lens.updateProjectionMatrix();
  }

  render(renderer: THREE.WebGLRenderer) {
    renderer.render(this.room, this.lens);
  }

  dispose() {
    this.lane.onload = null;
    this.adi.dispose();
  }
}
