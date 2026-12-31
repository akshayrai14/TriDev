import * as THREE from 'three';
import type { Solid } from './ghatMath';
import { insideSolid, ROUTE_LENGTH } from './ghatMath';
import { isDryLand, landHeight, landRegion, resolveLandWalk } from './landMath';
import { sandEdge } from './waterMath';

export const sandCamps = Array.from({ length: Math.ceil((ROUTE_LENGTH - 30) / 168) }, (_, index) => {
  const z = -26 - index * 168;
  return { x: sandEdge(z) + 35, z };
});

export type AnimalKind = 'horse' | 'camel';
export type AnimalId = `${AnimalKind}-${number}`;
export interface AnimalSpecs {
  walk: number;
  run: number;
  acceleration: number;
  radius: number;
  bodyY: number;
  hipY: number;
  upperLeg: number;
  lowerLeg: number;
  shoulderZ: number;
  width: number;
  saddleY: number;
  saddleZ: number;
}
export const animalSpecs: Record<AnimalKind, AnimalSpecs> = {
  horse: { walk: 4.8, run: 12, acceleration: 3.8, radius: 1.60, bodyY: 1.38, hipY: 1.20,
    upperLeg: 0.59, lowerLeg: 0.59, shoulderZ: 0.72, width: 0.28, saddleY: 1.92, saddleZ: -0.16 },
  camel: { walk: 3.6, run: 7.4, acceleration: 2.5, radius: 2.08, bodyY: 1.84, hipY: 1.55,
    upperLeg: 0.78, lowerLeg: 0.75, shoulderZ: 0.92, width: 0.37, saddleY: 2.64, saddleZ: -0.52 },
};

export interface AnimalBody {
  id: AnimalId;
  kind: AnimalKind;
  name: string;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  phase: number;
  travelled: number;
  blocked: boolean;
}
export interface AnimalInput { forward: number; steer: number; running: boolean; brake: boolean }
export const idleAnimalInput: AnimalInput = { forward: 0, steer: 0, running: false, brake: false };
export interface NearbyAnimal { id: AnimalId; kind: AnimalKind; name: string; distance: number }
/** The beat of getting on or off: walking up, a camel kneeling or rising, and each move of the climb. */
export type MountStage = 'walk' | 'couch' | 'stirrup' | 'spring' | 'swing' | 'settle' | 'step' | 'land' | 'rise';
export interface AnimalRideSnapshot {
  id: AnimalId;
  kind: AnimalKind;
  name: string;
  phase: 'mounting' | 'riding' | 'dismounting';
  stage: MountStage | null;
  speed: number;
  heading: number;
  distance: number;
  canDismount: boolean;
  blocked: boolean;
  gait: string;
}

export function animalGait(body: AnimalBody): string {
  if (Math.abs(body.speed) < 0.15) return 'Resting';
  if (body.speed < 0) return 'Backing up';
  if (body.kind === 'camel') return body.speed > 4.1 ? 'Loping' : 'Pacing';
  return body.speed > 7 ? 'Cantering' : body.speed > 2.7 ? 'Trotting' : 'Walking';
}

export function animalSolids(body: AnimalBody): Solid[] {
  const specs = animalSpecs[body.kind];
  const radius = body.kind === 'camel' ? 0.53 : 0.44;
  const y = landHeight(body.x, body.z);
  return [-specs.shoulderZ, 0, specs.shoulderZ].map(along => {
    const x = body.x + Math.sin(body.yaw) * along;
    const z = body.z + Math.cos(body.yaw) * along;
    return { minX: x - radius, maxX: x + radius, minZ: z - radius, maxZ: z + radius, minY: y, maxY: y + specs.saddleY + 0.2 };
  });
}

export function animalMountPoint(body: AnimalBody, from: { x: number; z: number }, solids: readonly Solid[]): THREE.Vector3 | null {
  const specs = animalSpecs[body.kind];
  const points = [-1, 1].map(side => {
    const across = side * (body.kind === 'camel' ? 1.38 : 1.12);
    const x = body.x + Math.cos(body.yaw) * across + Math.sin(body.yaw) * specs.saddleZ;
    const z = body.z - Math.sin(body.yaw) * across + Math.cos(body.yaw) * specs.saddleZ;
    return new THREE.Vector3(x, landHeight(x, z) + 0.016, z);
  });
  return points.filter(point => isDryLand(point.x, point.z, 0.36)
    && !solids.some(solid => insideSolid(point.x, point.z, solid, 0.36)))
    .sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))[0] ?? null;
}

export function nearestAnimal(position: { x: number; y: number; z: number }, animals: readonly AnimalBody[]): NearbyAnimal | null {
  if (landRegion(position.x, position.z) !== 'sand' || Math.abs(position.y - landHeight(position.x, position.z)) > 0.25) return null;
  const nearest = animals.map(body => ({ body, distance: Math.hypot(body.x - position.x, body.z - position.z) }))
    .filter(item => item.distance < 3.5 && Math.abs(item.body.speed) < 0.2).sort((a, b) => a.distance - b.distance)[0];
  return nearest ? { id: nearest.body.id, kind: nearest.body.kind, name: nearest.body.name, distance: nearest.distance } : null;
}

export function advanceAnimal(body: AnimalBody, input: AnimalInput, dt: number, solids: readonly Solid[]): void {
  if (![dt, input.forward, input.steer].every(Number.isFinite) || dt < 0) throw new Error('Animal controls and time must be finite.');
  if (dt === 0) return;
  const specs = animalSpecs[body.kind];
  let remaining = dt;
  body.blocked = false;
  while (remaining > 1e-8) {
    const step = Math.min(remaining, 1 / 120);
    remaining -= step;
    const direction = THREE.MathUtils.clamp(input.forward, -1, 1);
    const target = input.brake ? 0 : direction * (direction < 0 ? 1.7 : input.running ? specs.run : specs.walk);
    const acceleration = input.brake || target === 0 ? 7 : specs.acceleration;
    body.speed += THREE.MathUtils.clamp(target - body.speed, -acceleration * step, acceleration * step);
    const turn = -THREE.MathUtils.clamp(input.steer, -1, 1) * (body.kind === 'camel' ? 0.95 : 1.25)
      / (1 + Math.abs(body.speed) * 0.07) * (body.speed < -0.05 ? -1 : 1) * step;
    body.yaw += turn;
    const dx = Math.sin(body.yaw) * body.speed * step;
    const dz = Math.cos(body.yaw) * body.speed * step;
    const next = resolveLandWalk(body.x, body.z, dx, dz, solids, undefined, specs.radius, specs.saddleY + 0.9);
    const distance = Math.hypot(next.x - body.x, next.z - body.z);
    if (Math.hypot(dx, dz) > 1e-6 && distance < Math.hypot(dx, dz) * 0.65) {
      body.speed *= Math.exp(-10 * step);
      body.blocked = true;
    }
    body.x = next.x;
    body.z = next.z;
    body.travelled += distance;
    body.phase += distance * (body.kind === 'horse' ? 2.7 : 2.05);
  }
}

export function legStride(kind: AnimalKind, phase: number, index: number, speed: number) {
  const pace = Math.abs(speed);
  const canter = kind === 'horse' ? THREE.MathUtils.smoothstep(pace, 6, 8.5) : 0;
  const walking = kind === 'horse' ? 1 - THREE.MathUtils.smoothstep(pace, 1.2, 3) : 0;
  let offset = kind === 'camel' ? index % 2 * 0.5 : index === 1 || index === 2 ? 0.5 : 0;
  if (kind === 'horse') {
    offset = THREE.MathUtils.lerp(offset, [0.25, 0.75, 0, 0.5][index], walking);
    offset = THREE.MathUtils.lerp(offset, [0.15, 0.4, 0.4, -0.17][index], canter);
  }
  const t = ((phase / (Math.PI * 2) + offset) % 1 + 1) % 1;
  const stride = Math.min(kind === 'horse' ? 1.02 : 0.94, Math.abs(speed) * 0.12 + 0.28);
  const blend = Math.min(1, Math.abs(speed) / 0.65);
  const stance = THREE.MathUtils.lerp(0.62, 0.44, canter);
  const swing = Math.max(0, (t - stance) / (1 - stance));
  return {
    z: (t < stance ? 0.5 - t / stance : -0.5 + swing) * stride * blend * (speed < 0 ? -1 : 1),
    lift: t < stance ? 0 : Math.sin(swing * Math.PI) * (kind === 'horse' ? 0.23 : 0.21) * blend,
  };
}

export function legAngles(down: number, forward: number, upper: number, lower: number, bend: number) {
  const distance = THREE.MathUtils.clamp(Math.hypot(down, forward), Math.abs(upper - lower) + 0.01, upper + lower - 0.006);
  const hip = Math.atan2(-forward, down) - bend * Math.acos(THREE.MathUtils.clamp((upper * upper + distance * distance - lower * lower) / (2 * upper * distance), -1, 1));
  const knee = bend * (Math.PI - Math.acos(THREE.MathUtils.clamp((upper * upper + lower * lower - distance * distance) / (2 * upper * lower), -1, 1)));
  return { hip, knee };
}
