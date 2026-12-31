import { blocksBody, groundAt, insideSolid, PLAYER_RADIUS, resolveWalk, RIVER_EDGE, ROUTE_LENGTH, shoreX, STEP_UP, WALK_EDGE } from './ghatMath';
import type { Solid, WalkStep } from './ghatMath';
import { sandEdge, sandHeight } from './waterMath';

export type LandRegion = 'ghats' | 'sand';
export const FOOT_OFFSET = 0.016;
export const CHARACTER_HEIGHT = 1.72;
export const WALK_SPEED = 4.2;
export const RUN_SPEED = 8.0;
export const SAND_DRY_OFFSET = 2;
export const SAND_INLAND_LIMIT = 110;
export const JUMP_SPEED = 5.6;
export const GRAVITY = 14;
/** Reaching a walk takes about a sixth of a second, a jog a little longer. */
export const GAIT_ACCELERATION = 26;
export const GAIT_BRAKING = 32;
/** Once airborne, a traveller can only nudge the direction of travel. */
export const AIR_CONTROL = 0.3;

export function landRegion(x: number, z: number): LandRegion {
  return x >= sandEdge(z) - 24 ? 'sand' : 'ghats';
}

export function landHeight(x: number, z: number): number {
  return landRegion(x, z) === 'sand' ? sandHeight(x, z) : groundAt(x, z);
}

export function isDryLand(x: number, z: number, radius = PLAYER_RADIUS): boolean {
  if (z > -0.6 - radius || z < -ROUTE_LENGTH + 0.6 + radius) return false;
  const inland = x - sandEdge(z);
  if (inland >= SAND_DRY_OFFSET + radius && inland <= SAND_INLAND_LIMIT - radius) return true;
  const city = x - shoreX(z);
  return city >= WALK_EDGE + radius && city <= RIVER_EDGE - radius;
}

export function resolveLandWalk(
  x: number, z: number, dx: number, dz: number, solids: readonly Solid[], feetY?: number, radius = PLAYER_RADIUS,
  clearance = CHARACTER_HEIGHT,
): WalkStep {
  if (![x, z, dx, dz, radius].every(Number.isFinite) || radius <= 0 || feetY !== undefined && !Number.isFinite(feetY)) {
    throw new Error('Land movement must have finite coordinates and a positive footprint.');
  }
  if (landRegion(x, z) === 'ghats') return resolveWalk(x, z, dx, dz, solids, feetY);
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12));
  let nx = x;
  let nz = z;
  let hit: Solid | undefined;
  const allowed = (tx: number, tz: number) => {
    const ground = sandHeight(tx, tz);
    const feet = Math.max(ground, feetY ?? ground);
    if (landRegion(tx, tz) !== 'sand' || !isDryLand(tx, tz, radius) || ground - (feetY ?? sandHeight(nx, nz)) > 0.25) return false;
    const obstacle = solids.find(solid => blocksBody(solid, feet, clearance) && insideSolid(tx, tz, solid, radius));
    if (obstacle) hit ??= obstacle;
    return !obstacle;
  };
  for (let step = 0; step < steps; step++) {
    if (allowed(nx + dx / steps, nz)) nx += dx / steps;
    if (allowed(nx, nz + dz / steps)) nz += dz / steps;
  }
  return { x: nx, z: nz, hit };
}

/** The surface under the feet: ground, anything already beneath them, or a step low enough to walk up. */
export function supportHeight(x: number, z: number, feetY: number, solids: readonly Solid[]): number {
  let height = landHeight(x, z) + FOOT_OFFSET;
  for (const solid of solids) {
    if (insideSolid(x, z, solid, PLAYER_RADIUS * 0.5) && solid.maxY + FOOT_OFFSET <= feetY + (solid.step ? STEP_UP : 0.025)) {
      height = Math.max(height, solid.maxY + FOOT_OFFSET);
    }
  }
  return height;
}

export function ceilingHeight(x: number, z: number, feetY: number, solids: readonly Solid[]): number {
  let ceiling = Infinity;
  for (const solid of solids) {
    if (solid.minY >= feetY + CHARACTER_HEIGHT - 0.04 && insideSolid(x, z, solid)) ceiling = Math.min(ceiling, solid.minY);
  }
  return ceiling;
}

/**
 * Ground speed with weight behind it. Keys set a direction, not a position: the
 * traveller builds up to the requested pace and coasts to a stop instead of
 * starting and stopping on the exact frame a key changes. Top speeds are
 * unchanged, so the measured walking and jogging pace still holds.
 */
export class GaitMotion {
  velocityX = 0;
  velocityZ = 0;

  get speed(): number {
    return Math.hypot(this.velocityX, this.velocityZ);
  }

  reset(): void {
    this.velocityX = this.velocityZ = 0;
  }

  /** Advances the gait and returns the step to attempt this frame. */
  advance(dt: number, directionX: number, directionZ: number, topSpeed: number, grounded = true): { dx: number; dz: number } {
    if (!Number.isFinite(dt) || dt < 0 || !Number.isFinite(topSpeed) || topSpeed < 0) {
      throw new Error('A gait step requires finite time and a positive top speed.');
    }
    if (dt === 0) return { dx: 0, dz: 0 };
    const length = Math.hypot(directionX, directionZ);
    const wantedX = length > 0 ? directionX / length * topSpeed : 0;
    const wantedZ = length > 0 ? directionZ / length * topSpeed : 0;
    const rate = (length > 0 ? GAIT_ACCELERATION : GAIT_BRAKING) * (grounded ? 1 : AIR_CONTROL);
    const gapX = wantedX - this.velocityX;
    const gapZ = wantedZ - this.velocityZ;
    const gap = Math.hypot(gapX, gapZ);
    const change = rate * dt;
    if (gap <= change || gap === 0) {
      this.velocityX = wantedX;
      this.velocityZ = wantedZ;
    } else {
      this.velocityX += gapX / gap * change;
      this.velocityZ += gapZ / gap * change;
    }
    return { dx: this.velocityX * dt, dz: this.velocityZ * dt };
  }

  /** Called when a wall or ledge stopped the step, so speed does not build up. */
  blocked(movedX: number, movedZ: number, dt: number): void {
    if (dt <= 0) return;
    // The collision solver slides along each free axis. Only the blocked component loses momentum.
    if (Math.abs(movedX) < Math.abs(this.velocityX * dt)) this.velocityX = movedX / dt;
    if (Math.abs(movedZ) < Math.abs(this.velocityZ * dt)) this.velocityZ = movedZ / dt;
  }
}

export class FootMotion {
  y = 0;
  velocity = 0;
  grounded = true;

  land(y: number): void {
    if (!Number.isFinite(y)) throw new Error('A landing height must be finite.');
    this.y = y;
    this.velocity = 0;
    this.grounded = true;
  }

  jump(): boolean {
    if (!this.grounded) return false;
    this.grounded = false;
    this.velocity = JUMP_SPEED;
    return true;
  }

  advance(dt: number, ground: number, ceiling = Infinity): number {
    if (!Number.isFinite(dt) || dt < 0 || !Number.isFinite(ground) || Number.isNaN(ceiling)) {
      throw new Error('Foot physics requires finite time and ground heights.');
    }
    if (dt === 0) return this.y;
    if (this.grounded && Math.abs(this.y - ground) < 0.26) {
      this.y = ground;
      return this.y;
    }
    this.grounded = false;
    this.y += this.velocity * dt - GRAVITY * dt * dt * 0.5;
    this.velocity -= GRAVITY * dt;
    if (this.y + CHARACTER_HEIGHT > ceiling) {
      this.y = ceiling - CHARACTER_HEIGHT - 0.005;
      this.velocity = Math.min(0, this.velocity);
    }
    if (this.y <= ground) this.land(ground);
    return this.y;
  }
}
