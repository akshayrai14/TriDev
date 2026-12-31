export class SteadyCameraHeight {
  height = 0;
  private velocity = 0;
  private initialized = false;

  update(target: number, dt: number, snap = false, deadZone = 0.72): number {
    if (snap || !this.initialized) {
      this.initialized = true;
      this.height = target;
      this.velocity = 0;
      return this.height;
    }
    const error = target - this.height;
    const outside = Math.sign(error) * Math.max(0, Math.abs(error) - deadZone);
    const desiredVelocity = Math.max(-1.15, Math.min(1.15, outside * 2.6));
    this.velocity += (desiredVelocity - this.velocity) * (1 - Math.exp(-5 * dt));
    const change = this.velocity * dt;
    if (outside === 0 || Math.sign(change) === Math.sign(outside) && Math.abs(change) > Math.abs(outside)) {
      this.height += outside;
      this.velocity = 0;
    } else this.height += change;
    return this.height;
  }
}

/**
 * A critically damped spring. It closes on the target without ever overshooting,
 * which is what a hand-held follow camera does and what a plain exponential lerp
 * does not: the lerp snaps hardest at the start, where a real rig is still
 * building up speed.
 */
export class CameraSpring {
  value = 0;
  velocity = 0;

  set(value: number): void {
    this.value = value;
    this.velocity = 0;
  }

  update(target: number, dt: number, response: number): number {
    if (dt <= 0) return this.value;
    const omega = Math.max(0.0001, response);
    const x = omega * dt;
    // Stable critically damped integration: no overshoot at any frame time.
    const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = this.value - target;
    const step = (this.velocity + omega * change) * dt;
    this.velocity = (this.velocity - omega * step) * decay;
    this.value = target + (change + step) * decay;
    return this.value;
  }
}

/**
 * Widens the lens as the traveller speeds up. A few degrees is enough to read as
 * effort without making the architecture bend.
 */
export function speedFieldOfView(base: number, speed: number, topSpeed: number, kick = 5): number {
  if (topSpeed <= 0) return base;
  const amount = Math.min(1, Math.max(0, speed / topSpeed));
  return base + kick * amount * amount;
}

/**
 * Shifts the focus point ahead of the traveller so the view leads the walk
 * instead of trailing it. The offset grows with speed and settles smoothly.
 */
export class LookAhead {
  x = 0;
  z = 0;

  reset(): void {
    this.x = this.z = 0;
  }

  update(dt: number, velocityX: number, velocityZ: number, topSpeed: number, reach = 1.6): { x: number; z: number } {
    const speed = Math.hypot(velocityX, velocityZ);
    const scale = speed > 0.001 && topSpeed > 0 ? Math.min(1, speed / topSpeed) * reach / speed : 0;
    const targetX = velocityX * scale;
    const targetZ = velocityZ * scale;
    const blend = dt > 0 ? 1 - Math.exp(-3.2 * dt) : 0;
    this.x += (targetX - this.x) * blend;
    this.z += (targetZ - this.z) * blend;
    return { x: this.x, z: this.z };
  }
}

/** A short downward dip when the traveller lands, recovering on a spring. */
export class LandingDip {
  offset = 0;
  private velocity = 0;

  strike(fallSpeed: number): void {
    this.velocity -= Math.min(0.55, Math.abs(fallSpeed) * 0.06);
  }

  update(dt: number): number {
    if (dt <= 0) return this.offset;
    this.velocity += (-this.offset * 130 - this.velocity * 17) * dt;
    this.offset += this.velocity * dt;
    if (Math.abs(this.offset) < 0.0005 && Math.abs(this.velocity) < 0.0005) this.offset = this.velocity = 0;
    return this.offset;
  }
}

