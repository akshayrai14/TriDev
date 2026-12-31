import * as THREE from 'three';
import type { FlowerId, GardenStation, PlantedFlower, SpeciesId } from '../data/catalog';
import { speciesById } from '../data/catalog';
import {
  groundHeight, isInPond, MAX_PLANTED, nearestStation, normaliseMovement,
  pathCenter, plantingError, PLAYER_START_Z, resolveMovement, stationForSpecies,
} from './math';
import { PlantLibrary } from './plants';
import { createLandscape, createPortraits } from './landscape';
import type { Landscape } from './landscape';
import { Traveler } from './Traveler';

export type Quality = 'auto' | 'high' | 'balanced' | 'performance';
export interface WorldSnapshot {
  x: number;
  z: number;
  heading: number;
  walking: boolean;
  nearby: SpeciesId | null;
  nearDistance: number;
  fps: number;
  drawCalls: number;
  triangles: number;
  locked: boolean;
  distanceWalked: number;
  waypointDistance: number | null;
}
export const initialSnapshot: WorldSnapshot = {
  x: pathCenter(PLAYER_START_Z), z: PLAYER_START_Z, heading: Math.PI, walking: false,
  nearby: null, nearDistance: 1000, fps: 60, drawCalls: 0, triangles: 0,
  locked: false, distanceWalked: 0, waypointDistance: null,
};
interface EngineCallbacks {
  onSnapshot: (snapshot: WorldSnapshot) => void;
  onInteract: (id: SpeciesId) => void;
  onPlant: (plant: PlantedFlower) => void;
  onShortcut: (key: 'guide' | 'plant' | 'photo') => void;
  onMessage: (message: string) => void;
  onError: (message: string) => void;
  onProgress: (text: string) => void;
}

export class GardenEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(53, 1, 0.1, 330);
  readonly library = new PlantLibrary();
  readonly traveler = new Traveler();
  private landscape: Landscape | null = null;
  private frame = 0;
  private disposed = false;
  private active = false;
  private started = false;
  private keys = new Set<string>();
  private resizeObserver: ResizeObserver;
  private yaw = 0.045;
  private pitch = 0.21;
  private distance = 5.1;
  private dragging = false;
  private lastPointer = new THREE.Vector2();
  private pointer = new THREE.Vector2();
  private targetCamera = new THREE.Vector3();
  private focus = new THREE.Vector3();
  private forward = new THREE.Vector3();
  private quaternion = new THREE.Quaternion();
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private groundPoint = new THREE.Vector3();
  private ghost: THREE.Group | null = null;
  private ghostMaterials: THREE.Material[] = [];
  private planting: FlowerId | null = null;
  private prePlantDistance: number | null = null;
  private planted: PlantedFlower[] = [];
  private plantedGroups = new Map<string, THREE.Group>();
  private extraStations: GardenStation[] = [];
  private waypoint: SpeciesId | null = null;
  private waypointMesh: THREE.Mesh;
  private quality: Quality = 'auto';
  private qualityScale = 1;
  private baseLodDistances: number[][] = [];
  private previousTime = 0;
  private time = 0;
  private tickAt = 0;
  private fpsTime = 0;
  private fpsFrames = 0;
  private qualityAt = 0;
  private smoothFps = 60;
  private walked = 0;
  private moving = false;
  private frameDuration = 16.67;
  private environment: THREE.WebGLRenderTarget | null = null;
  private snapshot = { ...initialSnapshot };
  private warnedPointerLock = false;
  private golden = false;
  private softwareRenderer = false;
  private cleanupEvents: (() => void)[] = [];

  constructor(private container: HTMLElement, private callbacks: EngineCallbacks) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true, powerPreference: 'high-performance', alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.07;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const gl = this.renderer.getContext();
    const gpuInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const gpuName = gpuInfo ? String(gl.getParameter(gpuInfo.UNMASKED_RENDERER_WEBGL)) : '';
    this.softwareRenderer = /swiftshader|llvmpipe|software|basic render/i.test(gpuName);
    if (this.softwareRenderer) this.qualityScale = 0.62;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.softwareRenderer ? 0.7 : 1.35));
    this.renderer.shadowMap.enabled = !this.softwareRenderer;
    this.renderer.domElement.setAttribute('aria-label', 'Interactive 3D botanical garden. Arrow keys to move, mouse to look, E to discover.');
    this.renderer.domElement.tabIndex = 0;
    container.appendChild(this.renderer.domElement);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.traveler.group.position.set(initialSnapshot.x, groundHeight(initialSnapshot.x, initialSnapshot.z) + 0.04, initialSnapshot.z);
    this.scene.add(this.traveler.group);
    this.waypointMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.25, 0.025, 6, 30),
      new THREE.MeshBasicMaterial({ color: '#f4d48b', transparent: true, opacity: 0.9, depthTest: false }),
    );
    this.waypointMesh.visible = false;
    this.waypointMesh.renderOrder = 2;
    this.scene.add(this.waypointMesh);
    this.bindEvents();
  }

  async initialize(planted: PlantedFlower[]): Promise<Record<string, string>> {
    this.callbacks.onProgress('Laying a trail through the meadow');
    await new Promise<void>(resolve => window.setTimeout(resolve, 40));
    if (this.disposed) return {};
    this.landscape = createLandscape(this.scene, this.library);
    this.baseLodDistances = this.landscape.lods.map(lod => lod.levels.map(level => level.distance));
    this.applyQuality();
    this.callbacks.onProgress('Growing petals, leaves, and a little possibility');
    await new Promise<void>(resolve => window.setTimeout(resolve, 40));
    if (this.disposed) return {};
    const environmentScene = new THREE.Scene();
    environmentScene.add(this.landscape.sky.clone());
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.environment = pmrem.fromScene(environmentScene, 0.04, 0.1, 1000);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.34;
    pmrem.dispose();
    planted.forEach(plant => this.addPlant(plant));
    this.callbacks.onProgress('Pressing a few flowers for your field guide');
    await new Promise<void>(resolve => window.setTimeout(resolve, 40));
    if (this.disposed) return {};
    const portraits = createPortraits(this.library);
    this.updateCamera(1, true);
    this.renderer.compile(this.scene, this.camera);
    this.frame = requestAnimationFrame(this.animate);
    if (this.softwareRenderer) this.callbacks.onMessage('Software graphics detected. Detail has been reduced for this device; enable browser hardware acceleration for the smoothest garden.');
    if (import.meta.env.DEV) {
      window.__verdant = { getState: () => ({ ...this.snapshot }), getPlants: () => this.planted.map(p => ({ ...p })) };
    }
    return portraits;
  }

  private listen(target: EventTarget, name: string, fn: EventListener, options?: AddEventListenerOptions): void {
    target.addEventListener(name, fn, options);
    this.cleanupEvents.push(() => target.removeEventListener(name, fn, options));
  }

  private bindEvents(): void {
    this.listen(window, 'keydown', event => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.code === 'Escape') {
        this.keys.clear();
        this.dragging = false;
        if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
        return;
      }
      if (event.target instanceof HTMLElement && (event.target.matches('input, textarea, select') || event.target.isContentEditable)) return;
      if (!this.active || this.planting) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
      this.keys.add(event.code);
      if (!event.repeat) {
        if (event.code === 'KeyE' && this.snapshot.nearby) this.callbacks.onInteract(this.snapshot.nearby);
        if (event.code === 'KeyJ') this.callbacks.onShortcut('guide');
        if (event.code === 'KeyP') this.callbacks.onShortcut('plant');
        if (event.code === 'KeyH') this.callbacks.onShortcut('photo');
      }
    });
    this.listen(window, 'keyup', event => {
      if (event instanceof KeyboardEvent) this.keys.delete(event.code);
    });
    this.listen(window, 'blur', () => { this.keys.clear(); this.dragging = false; });
    this.listen(document, 'visibilitychange', () => {
      this.keys.clear();
      this.previousTime = 0;
      if (!document.hidden && this.frame === 0 && !this.disposed && this.landscape) this.frame = requestAnimationFrame(this.animate);
    });
    this.listen(document, 'pointerlockchange', () => {
      this.keys.clear();
      this.dragging = false;
      this.emitSnapshot();
    });
    this.listen(this.renderer.domElement, 'pointerdown', event => {
      if (!(event instanceof PointerEvent)) return;
      if (this.planting) {
        if (event.button === 0) this.placeAtPointer(event);
        return;
      }
      if (!this.active) return;
      this.lastPointer.set(event.clientX, event.clientY);
      this.dragging = true;
      if (event.pointerType === 'mouse' && document.pointerLockElement !== this.renderer.domElement) this.requestLook();
    });
    this.listen(document, 'pointerup', () => { this.dragging = false; });
    this.listen(document, 'pointermove', event => {
      if (!(event instanceof PointerEvent)) return;
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
      if (!this.active || this.planting) return;
      if (document.pointerLockElement === this.renderer.domElement) {
        this.yaw -= event.movementX * 0.0027;
        this.pitch = THREE.MathUtils.clamp(this.pitch + event.movementY * 0.0024, -0.15, 0.92);
      } else if (this.dragging) {
        this.yaw -= (event.clientX - this.lastPointer.x) * 0.004;
        this.pitch = THREE.MathUtils.clamp(this.pitch + (event.clientY - this.lastPointer.y) * 0.004, -0.15, 0.92);
      }
      this.lastPointer.set(event.clientX, event.clientY);
    });
    this.listen(this.renderer.domElement, 'wheel', event => {
      if (!(event instanceof WheelEvent) || !this.started) return;
      event.preventDefault();
      this.distance = THREE.MathUtils.clamp(this.distance + event.deltaY * 0.005, 2.25, 9.5);
    }, { passive: false });
    this.listen(this.renderer.domElement, 'contextmenu', event => event.preventDefault());
    this.listen(this.renderer.domElement, 'webglcontextlost', event => {
      event.preventDefault();
      this.keys.clear();
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.callbacks.onError('The graphics connection was interrupted. Reload the garden to reconnect to your GPU. Your saved plants are safe.');
    });
  }

  start(): void {
    this.started = true;
    this.active = true;
    this.requestLook();
  }

  setActive(active: boolean): void {
    this.active = active;
    this.keys.clear();
    if (!active && document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
  }

  setInput(code: string, down: boolean): void {
    if (down && this.active) this.keys.add(code);
    else this.keys.delete(code);
  }

  requestLook(): void {
    if (!this.active || this.planting || navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches) return;
    const warn = () => {
      if (!this.warnedPointerLock) {
        this.warnedPointerLock = true;
        this.callbacks.onMessage('Mouse capture is unavailable. Hold and drag the scene to look around; arrow keys still move you.');
      }
    };
    if (!this.renderer.domElement.requestPointerLock) { warn(); return; }
    try {
      const request = this.renderer.domElement.requestPointerLock();
      if (request) request.catch(warn);
    } catch (error) {
      console.warn('Pointer lock is unavailable:', error);
      warn();
    }
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
    this.qualityScale = quality === 'high' ? 1.12 : quality === 'balanced' ? 0.86 : quality === 'performance' ? 0.62 : this.softwareRenderer ? 0.62 : 1;
    this.applyQuality();
  }

  private applyQuality(): void {
    const ratio = this.quality === 'high' ? 1.6 : this.quality === 'balanced' ? 1.15 : this.quality === 'performance' ? 0.85 : 1.35 * this.qualityScale;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, ratio));
    this.resize();
    this.renderer.shadowMap.enabled = this.quality !== 'performance' && this.qualityScale > 0.65;
    this.landscape?.lods.forEach((lod, i) => {
      lod.levels.forEach((level, j) => { level.distance = this.baseLodDistances[i][j] * this.qualityScale; });
    });
  }

  setGolden(golden: boolean): void {
    this.golden = golden;
    this.landscape?.setGolden(golden);
  }

  setWaypoint(id: SpeciesId | null): void {
    this.waypoint = id;
    this.waypointMesh.visible = id !== null;
    const station = id ? stationForSpecies(id) : undefined;
    if (station) this.waypointMesh.position.set(station.x, groundHeight(station.x, station.z) + 2.5, station.z);
    this.emitSnapshot();
  }

  setPlanting(species: FlowerId | null): void {
    if (species && !this.planting && this.camera.aspect < 0.8) {
      this.prePlantDistance = this.distance;
      this.distance = Math.max(this.distance, 7.5);
    } else if (!species && this.prePlantDistance !== null) {
      this.distance = this.prePlantDistance;
      this.prePlantDistance = null;
    }
    if (this.ghost) this.scene.remove(this.ghost);
    this.ghostMaterials.forEach(m => m.dispose());
    this.ghostMaterials = [];
    this.ghost = null;
    this.planting = species;
    this.renderer.domElement.style.cursor = species ? 'crosshair' : '';
    if (!species) return;
    if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
    this.keys.clear();
    this.ghost = this.library.model(species, 1);
    this.ghost.traverse(item => {
      if (!(item instanceof THREE.Mesh) || Array.isArray(item.material)) return;
      const material = item.material.clone();
      material.transparent = true;
      material.opacity = 0.58;
      material.depthWrite = false;
      this.ghostMaterials.push(material);
      item.material = material;
      item.castShadow = false;
    });
    this.ghost.visible = false;
    this.scene.add(this.ghost);
  }

  private findGround(): THREE.Vector3 | null {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.groundPlane.constant = 0;
    for (let i = 0; i < 3; i++) {
      if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.groundPoint)) return null;
      this.groundPlane.constant = -groundHeight(this.groundPoint.x, this.groundPoint.z);
    }
    return this.groundPoint.distanceTo(this.traveler.group.position) <= 24 ? this.groundPoint : null;
  }

  private placeAtPointer(event: PointerEvent): void {
    if (!this.planting || !this.landscape) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
    const point = this.findGround();
    if (!point) { this.callbacks.onMessage('Choose a patch of grass within a short walk of Mira.'); return; }
    const error = plantingError(point.x, point.z, this.landscape.colliders);
    if (error) { this.callbacks.onMessage(error); return; }
    if (this.planted.length >= MAX_PLANTED) { this.callbacks.onMessage(`Your garden has reached ${MAX_PLANTED} additions. Undo a planting to make room.`); return; }
    if (this.planted.some(p => Math.hypot(p.x - point.x, p.z - point.z) < 0.7)) {
      this.callbacks.onMessage('Give your new flower a little more room to grow.');
      return;
    }
    const plant: PlantedFlower = {
      id: crypto.randomUUID(), species: this.planting,
      x: Math.round(point.x * 100) / 100, z: Math.round(point.z * 100) / 100,
    };
    this.addPlant(plant);
    this.callbacks.onPlant(plant);
  }

  private addPlant(plant: PlantedFlower): void {
    const model = this.library.model(plant.species, 1);
    model.position.set(plant.x, groundHeight(plant.x, plant.z) + 0.035, plant.z);
    model.rotation.y = this.yaw;
    this.scene.add(model);
    this.plantedGroups.set(plant.id, model);
    this.planted.push(plant);
    this.extraStations.push({
      id: plant.id, species: plant.species, x: plant.x, z: plant.z,
      radius: 0.4, count: 1, label: `Your ${speciesById[plant.species].name.toLowerCase()}`,
    });
  }

  undoPlant(id: string): void {
    const model = this.plantedGroups.get(id);
    if (!model) return;
    this.scene.remove(model);
    this.plantedGroups.delete(id);
    this.planted = this.planted.filter(plant => plant.id !== id);
    this.extraStations = this.extraStations.filter(station => station.id !== id);
  }

  resetPosition(): void {
    this.traveler.group.position.set(initialSnapshot.x, groundHeight(initialSnapshot.x, initialSnapshot.z) + 0.04, initialSnapshot.z);
    this.traveler.group.rotation.y = Math.PI;
    this.yaw = 0.045;
    this.pitch = 0.21;
    this.keys.clear();
    this.updateCamera(1, true);
    this.emitSnapshot();
  }

  async takePhoto(): Promise<void> {
    this.renderer.render(this.scene, this.camera);
    const blob = await new Promise<Blob>((resolve, reject) => {
      this.renderer.domElement.toBlob(value => value ? resolve(value) : reject(new Error('Unable to capture this view.')), 'image/png');
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'a-postcard-from-verdant.png';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  private resize(): void {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (!width || !height) return;
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.fov = this.camera.aspect < 0.8 ? 68 : 53;
    this.camera.updateProjectionMatrix();
  }

  private updateMovement(dt: number): void {
    let mx = 0;
    let mz = 0;
    if (this.active && !this.planting) {
      if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) mz += 1;
      if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) mz -= 1;
      if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) mx += 1;
      if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) mx -= 1;
    }
    const axis = normaliseMovement(mx, mz);
    const running = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const speed = running ? 6.4 : 3.35;
    const dx = (-Math.sin(this.yaw) * axis.z + Math.cos(this.yaw) * axis.x) * speed * dt;
    const dz = (-Math.cos(this.yaw) * axis.z - Math.sin(this.yaw) * axis.x) * speed * dt;
    const player = this.traveler.group;
    this.moving = Math.hypot(axis.x, axis.z) > 0;
    if (this.moving) {
      const next = resolveMovement(player.position.x, player.position.z, dx, dz, this.landscape?.colliders ?? []);
      if (!isInPond(next.x, next.z)) {
        this.walked += Math.hypot(next.x - player.position.x, next.z - player.position.z);
        player.position.set(next.x, groundHeight(next.x, next.z) + 0.04, next.z);
      }
      this.quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.atan2(dx, dz));
      player.quaternion.slerp(this.quaternion, 1 - Math.exp(-12 * dt));
    }
    this.traveler.update(dt, this.moving ? 1 : 0, running, this.time);
  }

  private updateCamera(dt: number, snap = false): void {
    const player = this.traveler.group.position;
    this.focus.set(player.x, player.y + 1.43, player.z);
    this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.targetCamera.copy(this.focus).addScaledVector(this.forward, this.distance * Math.cos(this.pitch));
    this.targetCamera.y += this.distance * Math.sin(this.pitch) + 0.17;
    this.targetCamera.y = Math.max(this.targetCamera.y, groundHeight(this.targetCamera.x, this.targetCamera.z) + 0.4);
    for (const collider of this.landscape?.colliders ?? []) {
      if (Math.hypot(this.targetCamera.x - collider.x, this.targetCamera.z - collider.z) < collider.radius + 0.5) {
        this.targetCamera.lerp(this.focus, 0.25);
      }
    }
    if (snap) this.camera.position.copy(this.targetCamera);
    else this.camera.position.lerp(this.targetCamera, 1 - Math.exp(-8 * dt));
    this.camera.lookAt(this.focus.x, this.focus.y + 0.20, this.focus.z);
    if (this.landscape) {
      this.landscape.sun.target.position.copy(player);
      this.landscape.sun.position.set(player.x - 26, player.y + (this.golden ? 25 : 45), player.z + 30);
      this.landscape.lods.forEach(lod => lod.update(this.camera));
    }
  }

  private emitSnapshot(): void {
    const { x, z } = this.traveler.group.position;
    const natural = nearestStation(x, z);
    const added = nearestStation(x, z, this.extraStations);
    const nearest = added && (!natural || added.distance < natural.distance) ? added : natural;
    const waypoint = this.waypoint ? stationForSpecies(this.waypoint) : undefined;
    this.snapshot = {
      x, z, heading: this.yaw + Math.PI, walking: this.moving,
      nearby: nearest && nearest.distance <= 3.6 ? nearest.station.species : null,
      nearDistance: nearest?.distance ?? 1000,
      fps: Math.round(this.smoothFps),
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      locked: document.pointerLockElement === this.renderer.domElement,
      distanceWalked: this.walked,
      waypointDistance: waypoint ? Math.round(Math.hypot(x - waypoint.x, z - waypoint.z)) : null,
    };
    this.callbacks.onSnapshot(this.snapshot);
  }

  private animate = (timestamp: number): void => {
    if (this.disposed || document.hidden) { this.frame = 0; return; }
    const elapsed = this.previousTime ? timestamp - this.previousTime : 16.67;
    this.previousTime = timestamp;
    const dt = Math.min(elapsed / 1000, 0.05);
    this.frameDuration += (elapsed - this.frameDuration) * 0.04;
    this.time += dt;
    this.library.windTime.value = this.time;
    this.updateMovement(dt);
    this.updateCamera(dt);
    if (this.landscape) {
      this.landscape.butterflies.forEach((butterfly, i) => {
        const t = this.time * 0.6 + i * 5;
        const z = 42 - i * 7;
        butterfly.position.set(pathCenter(z) + Math.sin(t * 0.7) * 8, groundHeight(pathCenter(z), z) + 1.1 + Math.sin(t * 1.3) * 0.4, z + Math.cos(t) * 2.2);
        butterfly.rotation.y = -t * 0.7;
        butterfly.children.forEach((wing, j) => { wing.rotation.y = Math.sin(this.time * 19 + i) * (j ? 1 : -1) * 0.85; });
      });
      this.landscape.fireflies.rotation.y = Math.sin(this.time * 0.05) * 0.08;
    }
    if (this.ghost) {
      const point = this.findGround();
      this.ghost.visible = point !== null;
      if (point) this.ghost.position.copy(point);
    }
    if (this.waypointMesh.visible) {
      this.waypointMesh.rotation.y = this.time * 0.4;
      this.waypointMesh.scale.setScalar(1 + Math.sin(this.time * 2) * 0.1);
    }
    this.renderer.render(this.scene, this.camera);
    this.fpsFrames++;
    this.fpsTime += elapsed;
    if (this.fpsTime >= 1000) {
      this.smoothFps = Math.min(144, 1000 * this.fpsFrames / this.fpsTime);
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
    if (timestamp - this.qualityAt > 7000) {
      this.qualityAt = timestamp;
      if (this.quality === 'auto') {
        const measuredFps = 1000 / Math.max(1, this.frameDuration);
        if (measuredFps < 38 && this.qualityScale > 0.58) {
          this.qualityScale = Math.max(0.58, this.qualityScale - 0.16);
          this.applyQuality();
        } else if (measuredFps > 58 && this.qualityScale < 1) {
          this.qualityScale = Math.min(1, this.qualityScale + 0.04);
          this.applyQuality();
        }
      }
    }
    if (timestamp - this.tickAt > 140) {
      this.tickAt = timestamp;
      this.emitSnapshot();
    }
    this.frame = requestAnimationFrame(this.animate);
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.cleanupEvents.forEach(cleanup => cleanup());
    if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
    this.setPlanting(null);
    this.landscape?.dispose();
    this.library.dispose();
    this.traveler.dispose();
    this.environment?.dispose();
    this.waypointMesh.geometry.dispose();
    if (this.waypointMesh.material instanceof THREE.Material) this.waypointMesh.material.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    if (import.meta.env.DEV) delete window.__verdant;
  }
}
