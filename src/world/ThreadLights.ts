import * as THREE from 'three';
import type { Sky, ThreadGame } from './threadGame';
import { RING_RISE } from './navik';

export const THREAD_COLORS = { dawn: '#ffbf42', evening: '#54f7ed' };

function silkGate(sky: Sky) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const ink = THREAD_COLORS[sky];
  const glow = ctx.createLinearGradient(0, 85, 0, 512);
  glow.addColorStop(0, ink + '68');
  glow.addColorStop(0.46, ink + '09');
  glow.addColorStop(0.90, ink + '14');
  glow.addColorStop(1, ink + 'b0');
  ctx.beginPath();
  ctx.moveTo(64, 512);
  ctx.lineTo(64, 171);
  ctx.quadraticCurveTo(384, -5, 704, 171);
  ctx.lineTo(704, 512);
  ctx.fillStyle = glow;
  ctx.fill();
  ctx.shadowColor = ink;
  ctx.shadowBlur = 18;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 13;
  ctx.stroke();
  ctx.strokeStyle = '#fffbe0';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.shadowBlur = 0;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(384 + side * 320, 0);
    ctx.scale(-side, 1);
    ctx.fillStyle = '#0b2936';
    ctx.fillRect(-18, 146, 36, 366);
    ctx.fillStyle = ink;
    ctx.fillRect(-12, 142, 24, 370);
    ctx.fillRect(0, 500, 320, 9);
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      const y = 200 + 49 * i;
      ctx.moveTo(-13, y);
      ctx.lineTo(16, y + 16);
      ctx.lineTo(-13, y + 32);
      ctx.lineWidth = 9;
      ctx.strokeStyle = '#10283b';
      ctx.stroke();
    }
    ctx.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false });
}

function motif(sky: Sky): THREE.SpriteMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  const sun = sky === 'dawn';
  const ink = THREAD_COLORS[sky];
  ctx.translate(96, 96);
  const glow = ctx.createRadialGradient(0, 0, 22, 0, 0, 93);
  glow.addColorStop(0, ink);
  glow.addColorStop(1, ink + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(-96, -96, 192, 192);
  ctx.strokeStyle = ink;
  ctx.fillStyle = '#071e29';
  ctx.save();
  ctx.rotate(Math.PI / 4);
  ctx.lineWidth = 3;
  ctx.strokeRect(-44, -44, 88, 88);
  ctx.fillRect(-37, -37, 74, 74);
  ctx.lineWidth = 5;
  ctx.strokeRect(-37, -37, 74, 74);
  ctx.restore();
  ctx.fillStyle = ink;
  ctx.beginPath();
  if (sun) {
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-2, 18, 4, 8);
    }
  } else {
    ctx.arc(0, 0, 23, 0.28, 4.48);
    ctx.bezierCurveTo(-11, 0, 5, 11, 22, 6);
  }
  ctx.fill();
  for (const side of [-1, 1]) {
    ctx.fillRect(-2, side * 73 - 2, 4, 4);
    ctx.fillRect(side * 73 - 2, -2, 4, 4);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
}

/** Only nearby pieces need a marker; the same sprites serve every district and every replay. */
export class ThreadLights {
  readonly group = new THREE.Group();
  private materials = { dawn: motif('dawn'), evening: motif('evening') };
  private pool = Array.from({ length: 6 }, () => new THREE.Sprite(this.materials.dawn));
  private silk = { dawn: silkGate('dawn'), evening: silkGate('evening') };
  private arch = new THREE.Mesh(new THREE.PlaneGeometry(), this.silk.dawn);
  private ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.028, 8, 64),
    new THREE.MeshBasicMaterial({ color: 0xffcf46, toneMapped: false }));
  private gem = new THREE.Mesh(new THREE.OctahedronGeometry(1),
    new THREE.MeshStandardMaterial({ flatShading: true, metalness: 0.77, roughness: 0.18, emissiveIntensity: 0.72 }));
  private string = new THREE.InstancedMesh(this.gem.geometry, this.gem.material, 10);
  private facet = new THREE.Object3D();

  constructor() {
    this.group.add(...this.pool, this.arch, this.gem, this.ring, this.string);
    this.string.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.arch.renderOrder = -1;
    this.group.visible = false;
  }

  update(run: ThreadGame, player: THREE.Vector3, time: number, depthOffset = 0): void {
    this.group.position.y = depthOffset;
    this.group.visible = !run.complete && run.leg?.id !== 'shadow' && run.leg?.id !== 'bridge' && !run.errand;
    if (!this.group.visible) return;
    const gate = run.gate;
    const flight = gate?.vehicle === 'carpet';
    const navik = run.mode === 'navik';
    this.ring.visible = flight;
    this.arch.visible = !!gate && !flight && !navik;
    this.string.visible = navik && gate?.vehicle === 'ship';
    this.gem.visible = navik && !this.string.visible;
    if (this.string.visible && gate) {
      this.gem.material.emissive.set(THREAD_COLORS[gate.sky]);
      this.string.position.set(gate.x, gate.y + 3.1, gate.z);
      for (let i = 0; i < this.string.count; i++) {
        const u = (2 * i / (this.string.count - 1)) - 1;
        this.facet.position.set(u * gate.halfWidth, 3.2 * (1 - u * u) + 0.24 * Math.sin(time * 2 + i), 0);
        this.facet.rotation.y = time * 1.52 + i * 0.7;
        this.facet.scale.set(0.71, 1.12, 0.71);
        this.facet.updateMatrix();
        this.string.setMatrixAt(i, this.facet.matrix);
      }
      this.string.instanceMatrix.needsUpdate = true;
      this.string.computeBoundingSphere();
    }
    if (this.gem.visible && run.next) {
      const piece = run.next;
      const size = flight ? 0.82 : gate ? 0.68 : 0.33;
      this.gem.scale.set(size * 0.78, size, size * 0.78);
      this.gem.material.emissive.set(THREAD_COLORS[piece.sky]);
      this.gem.rotation.y = time * 1.98;
      this.gem.position.set(piece.x, piece.y + (flight ? 0 : gate ? 1.72 : 1.24 + 0.09 * Math.sin(time * 3)), piece.z);
    }
    if (gate) {
      const height = gate.vehicle === 'ship' ? 23 : gate.vehicle === 'boat' ? 7 : 4.4;
      this.arch.rotation.y = gate.site === 'Malviya Bridge' ? Math.PI / 2 : 0;
      this.arch.material = this.silk[gate.sky];
      this.arch.position.set(gate.x, gate.y + height / 2, gate.z);
      this.arch.scale.set(gate.halfWidth * 2.4, height, 1);
      const badge = this.pool[0];
      badge.visible = this.arch.visible;
      badge.material = this.materials[gate.sky];
      badge.position.set(gate.x, gate.y + height * 0.83, gate.z);
      badge.scale.setScalar(height * (gate.sky === run.sky ? 0.55 : 0.47));
      if (flight) {
        this.ring.position.set(gate.x, gate.y, gate.z);
        this.ring.scale.set(gate.halfWidth, RING_RISE, RING_RISE);
      }
      for (let i = 1; i < this.pool.length; i++) {
        const next = run.course[run.count + i];
        const dot = this.pool[i];
        dot.visible = !!next && flight && i <= 3 && next.site === 'sky';
        if (dot.visible) {
          dot.material = this.materials.dawn;
          dot.position.set(next.x, next.y, next.z);
          dot.scale.setScalar(3.8);
        }
      }
      return;
    }
    let count = 0;
    for (const piece of run.course) {
      if (count >= this.pool.length) break;
      if (run.leg && (piece.site !== run.next?.site || piece === run.next)) continue;
      if (Math.abs(player.z - piece.z) > 70 || !run.at(piece.id)) continue;
      const beacon = this.pool[count++];
      beacon.visible = true;
      beacon.material = this.materials[piece.sky];
      const distance = Math.hypot(player.x - piece.x, player.z - piece.z);
      const height = 1.35 + Math.min(2.8, distance * 0.045) + 0.1 * Math.sin(time * 2.7);
      beacon.position.set(piece.x, piece.y + height, piece.z);
      beacon.scale.setScalar((piece.sky === run.sky ? 1.65 : 1.35) + distance * 0.055);
    }
    for (; count < this.pool.length; count++) this.pool[count].visible = false;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.arch.geometry.dispose();
    this.ring.geometry.dispose();
    this.ring.material.dispose();
    this.string.dispose();
    this.gem.geometry.dispose();
    this.gem.material.dispose();
    for (const material of [...Object.values(this.materials), ...Object.values(this.silk)]) {
      material.map?.dispose();
      material.dispose();
    }
  }
}
