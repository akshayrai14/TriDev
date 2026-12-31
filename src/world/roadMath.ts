import { MathUtils } from 'three';
import { BRIDGE_CURRENT, cutwaterEdge, RIVER_PIER } from './bridgeRiver';
import { RING_ROAD, roadYaw } from './edgeMath';
import type { TrafficLane } from './edgeMath';
import { ROUTE_LENGTH, shoreX } from './ghatMath';
import { BRIDGE, bridgeBend, CRACK, FORK, FREIGHT, freightPose, SHOULDERS, SPAN } from './navik';
import type { WaterSurface } from './swimMath';
import { RAJ_BRIDGE, TRAIN } from './trainMath';
import { sandHeight, WATER_LEVEL } from './waterMath';

export type RoadVehicle = 'car' | 'rickshaw';
export type JumpPhase = 'approach' | 'armed' | 'soar' | 'aboard' | 'switch' | 'transfer' | 'land' | 'tunnel'
  | 'fall' | 'splash' | 'wreck' | 'caught';
export const CAR_TOP_SPEED = 200 / 3.6;
const LIMIT = 3.5;
const TRACK = 0.71;
const { clamp, damp, lerp, smoothstep } = MathUtils;
const handling = {
  car: { top: CAR_TOP_SPEED, drive: 10.3, brake: 26, reverse: 8, grip: 12.5, wheelbase: 2.374, mass: 1120, width: 1.94, length: 3.82 },
  rickshaw: { top: 65 / 3.6, drive: 5.3, brake: 12, reverse: 4, grip: 9.4, wheelbase: 2, mass: 410, width: 1.32, length: 2.66 },
};

export function roadCenter(direction: number): number {
  return direction < 0 ? (RING_ROAD.medianTo + RING_ROAD.carriageTo) / 2
    : (RING_ROAD.medianFrom + RING_ROAD.carriageFrom) / 2;
}

export interface RoadContacts {
  step(car: CarMotion, dt: number): void;
}

// Clip the tyre-plane footprint against all four edges in wagon coordinates.
// Suspension roll tilts the shell, not the area available to catch the car.
function roofSupport(dx: number, dz: number, yaw: number, length: number, width: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const corner = (x: number, z: number) => ({ x: dx + x * c + z * s, z: dz - x * s + z * c });
  const l = length / 2, w = width / 2;
  let polygon = [corner(-l, -w), corner(l, -w), corner(l, w), corner(-l, w)];
  for (const [axis, extent] of [['x', FREIGHT.length / 2], ['z', FREIGHT.width / 2]] as const) {
    for (const side of [-1, 1]) {
      const clipped: typeof polygon = [];
      let a = polygon[polygon.length - 1];
      for (const b of polygon) {
        const from = a[axis] * side - extent, to = b[axis] * side - extent;
        if ((from > 0) !== (to > 0)) {
          const t = from / (from - to);
          clipped.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
        }
        if (to <= 0) clipped.push(b);
        a = b;
      }
      if (clipped.length < 3) return 0;
      polygon = clipped;
    }
  }
  let twiceArea = 0;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    twiceArea += a.x * b.z - a.z * b.x;
  }
  return Math.abs(twiceArea) / (2 * length * width);
}

// Distances are measured along and across the curved carriageway, in metres.
export class CarMotion {
  readonly spec;
  direction: -1 | 1;
  speed = 0;
  offset = 0;
  lateral = 0;
  steer = 0;
  yaw = 0;
  roll = 0;
  pitch = 0;
  impact = 0;
  slip = 0;
  tipped = false;
  jump: JumpPhase = 'approach';
  jumpSide = 1;
  jumpTime = 0;
  crossingTime = 0;
  herdX = BRIDGE.start + BRIDGE.lead;
  wagonX = FREIGHT.start;
  trainSpeed = FREIGHT.speed;
  private height = 0;
  private vertical = 0;
  private carrierOffset = 0;
  private carrierSide = 0;
  private carrierYaw = 0;
  private carrierSlip = 0;
  private takeoff = { x: 0, z: 0, yaw: 0, speed: 0 };
  solidImpact = false;
  private along: number;
  private rollRate = 0;
  private impactPitch = 0;

  constructor(z: number, readonly kind: RoadVehicle = 'car', readonly bridge = false) {
    this.spec = handling[kind];
    this.along = bridge ? 0 : clamp(z, -ROUTE_LENGTH + LIMIT, -LIMIT);
    if (bridge) this.speed = BRIDGE.rollIn;
    this.direction = bridge || z < -ROUTE_LENGTH + 45 ? 1 : -1;
  }

  // The same wheel and suspension solver runs in the road's own frame.
  // On the upper span positive travel is west (-x), driver left is south (+z).
  get x(): number { return this.bridge ? BRIDGE.start - this.along : shoreX(this.z) + roadCenter(this.direction) + this.offset; }
  get z(): number { return this.bridge ? BRIDGE.z + bridgeBend(this.x) + this.offset : this.along; }
  set z(value: number) {
    if (this.bridge) this.offset = value - BRIDGE.z - bridgeBend(this.x);
    else this.along = value;
  }
  get heading(): number {
    if (!this.bridge) return roadYaw(this.z, this.direction) + this.yaw;
    return -Math.PI / 2 + Math.atan(this.grade) + this.yaw;
  }
  private get grade() { return TRACK * (bridgeBend(this.x - 1) - bridgeBend(this.x + 1)) / 2; }
  // Negative time is the filmed run-in. Skipping and replaying sample the
  // same road, wheel and pursuit positions without advancing the race.
  rollIn(seconds: number) {
    this.crossingTime = seconds;
    this.along = seconds * BRIDGE.rollIn;
    this.herdX = BRIDGE.start + BRIDGE.lead - seconds * BRIDGE.herdSpeed;
    this.wagonX = FREIGHT.start - seconds * FREIGHT.speed;
  }

  get crossingLost() {
    return this.jump === 'caught' || this.jump === 'splash' || this.jump === 'wreck';
  }
  get carried() { return this.jump === 'aboard' || this.jump === 'switch'; }
  get inTunnel() { return this.jump === 'land' || this.jump === 'tunnel'; }
  get grounded() {
    return this.jump === 'approach' || this.jump === 'armed' || this.carried || this.inTunnel
      || this.jump === 'caught' || this.jump === 'wreck';
  }
  get fallingSpeed() { return this.jump === 'fall' ? Math.max(0, -this.vertical) : 0; }

  private moveTrain(dt: number) {
    // Match the approach, never the airborne car. Brake for the points only after touchdown.
    if (this.carried) {
      const distance = Math.max(0, this.wagonX - FORK.hold);
      this.trainSpeed = Math.min(this.trainSpeed, Math.sqrt(2 * 10.5 * distance), distance / dt);
    } else {
      const ratio = FREIGHT.speed / CAR_TOP_SPEED;
      const aim = SPAN.east - 18 + (this.x - SPAN.east) * ratio;
      const target = this.jump === 'approach' || this.jump === 'armed'
        ? clamp(this.speed * ratio + 0.9 * (this.wagonX - aim), 9, 38) : FREIGHT.speed;
      this.trainSpeed += clamp(target - this.trainSpeed, -5 * dt, 5 * dt);
    }
    this.wagonX -= this.trainSpeed * dt;
  }
  collapse(panel: typeof SHOULDERS[number]) {
    return MathUtils.smoothstep(panel.east + CRACK.reach - this.herdX, 0, CRACK.drop);
  }
  get surface(): number { return this.bridge ? BRIDGE.surface + this.height : RING_ROAD.surface; }
  get jumpReady(): boolean {
    return this.bridge && this.jump === 'approach' && this.speed >= SPAN.speed &&
      this.x <= SPAN.east + SPAN.runup && this.x > SPAN.east;
  }
  get jumpScale(): number {
    if (!this.bridge) return 1;
    if (this.jump === 'soar') return 0.38;
    if (this.jump === 'aboard') return 0.48 + 0.4 * smoothstep(this.jumpTime, 0.05, 0.74);
    if (this.jump === 'transfer') return 0.55;
    if (this.jump === 'land') return 0.55 + 0.45 * smoothstep(this.jumpTime, 0, FORK.settle);
    if (this.jump === 'switch' || this.jump === 'tunnel') return 1;
    if (this.jump === 'fall') return 0.48;
    if (this.jump === 'splash') return 0.48 + 0.52 * MathUtils.smoothstep(this.jumpTime, 0.08, 0.48);
    return 1 - 0.5 * MathUtils.smoothstep(this.speed, 16, SPAN.speed) *
      (1 - MathUtils.smoothstep(this.x - SPAN.east, SPAN.runup, SPAN.runup + 15));
  }
  get airPitch(): number {
    if (this.jump === 'soar') {
      // The flight path follows the midpoint between axles. Ease the pitch
      // near each deck so the trailing or leading tyres cannot dip through it.
      const overRoof = this.vertical <= 0 && this.x < SPAN.east;
      const clearance = this.surface - (overRoof ? FREIGHT.roof : BRIDGE.surface);
      return -Math.atan2(this.vertical, this.speed) * MathUtils.smoothstep(clearance, 0, this.spec.wheelbase / 4);
    }
    if (this.jump === 'transfer') {
      const p = this.jumpTime / FORK.flight;
      return Math.sin(Math.PI * p) * lerp(-0.23, 0.42, p);
    }
    if (this.jump === 'fall') return 0.82 * MathUtils.smoothstep(this.jumpTime, 0, 1.75);
    if (this.jump === 'wreck') return this.impactPitch * (1 - MathUtils.smoothstep(this.jumpTime, 0, 0.34));
    return this.jump === 'splash' ? this.impactPitch : 0;
  }

  // The front tyre or bumper strikes the ground before the centre of the chassis.
  // Pivot the wreck about that contact as the rear suspension comes down.
  get crashClearance(): number {
    const pitch = this.airPitch;
    const fore = Math.sin(pitch), side = Math.abs(Math.sin(this.roll)) * Math.cos(pitch);
    const up = Math.cos(pitch) * Math.cos(this.roll);
    return Math.max(this.spec.wheelbase * 0.5 * fore + this.halfWidth * side,
      this.spec.length * 0.5 * fore + 0.82 * side - 0.24 * up,
      1.62 * fore + 0.61 * side - 0.13 * up);
  }

  armJump(): boolean {
    if (!this.jumpReady) return false;
    this.jump = 'armed';
    return true;
  }
  get halfWidth(): number {
    return this.spec.width * 0.5 + Math.abs(Math.sin(this.yaw)) * this.spec.length * 0.5
      + (this.kind === 'rickshaw' ? Math.abs(Math.sin(this.roll)) * 0.36 : 0);
  }
  get wheelAngle(): number {
    if (this.kind === 'rickshaw') return this.steer * 0.48 / (1 + (this.speed / 8) ** 2);
    // Keep the full lock for parking. At speed, map keyboard travel to a
    // fraction of available lateral grip instead of clipping half the input.
    const lock = Math.tan(0.48);
    return Math.atan(this.steer * lock / (1 + this.speed ** 2 * lock / (this.spec.wheelbase * this.spec.grip * 0.93)));
  }

  recover(): void {
    this.speed = this.steer = this.lateral = this.yaw = this.roll = this.rollRate = 0;
    this.pitch = this.impact = this.slip = 0;
    this.tipped = false;
  }

  turnAround(): void {
    if (this.bridge) return;
    this.direction = this.direction === 1 ? -1 : 1;
    this.offset = 0;
    this.recover();
  }

  strike(speed: number): void {
    this.impact = Math.max(this.impact, Math.min(1, Math.abs(speed) / 12));
  }

  advance(dt: number, throttle: number, steer: number, brake: boolean, contacts?: RoadContacts, water?: WaterSurface): void {
    const count = Math.ceil(dt * 120);
    for (let i = 0; i < count; i++) {
      const step = dt / count;
      this.impact *= Math.exp(-step * 6);
      if (this.bridge) {
        this.jumpTime += step;
        this.crossingTime += step;
        this.moveTrain(step);
        if (this.jump === 'caught') continue;
        if (this.jump === 'wreck') {
          this.roll = damp(this.roll, 0, 16, step);
          continue;
        }
        const pace = Math.min(52, BRIDGE.herdSpeed + 7.5 * Math.max(0, this.crossingTime - 0.9));
        this.herdX = Math.max(SPAN.east + 6, this.herdX - pace * step);
        if (this.jump === 'splash') {
          this.plunge(step, water);
          continue;
        }
        if (this.jump === 'soar' || this.jump === 'fall') {
          this.airborne(step, water);
          continue;
        }
        if (this.carried) {
          this.rideTrain(step, steer < 0 && throttle > 0);
          continue;
        }
        if (this.jump === 'transfer') {
          this.jumpToRamp();
          continue;
        }
        if (this.inTunnel) {
          this.driveTunnel(step, throttle, steer, brake);
          continue;
        }
      }
      const bend = this.bridge ? bridgeBend(this.x) : 0;
      this.integrate(step, throttle, steer, brake);
      contacts?.step(this, step);
      if (this.bridge) {
        // The wheels track part of the turn; momentum still carries the car
        // towards the outer railing unless the driver steers into the bend.
        this.offset += (bend - bridgeBend(this.x)) * (1 - TRACK);
        if (this.herdX - this.x < 3.45) {
          this.strike(12);
          this.jump = 'caught';
          this.speed = this.lateral = this.jumpTime = 0;
          continue;
        }
        // The centre line must cross the lip: an outside tyre can overhang.
        if (SHOULDERS.some(panel => this.x >= panel.west && this.x <= panel.east && this.collapse(panel) >= 0.45
          && this.offset * panel.side > BRIDGE.halfWidth - CRACK.width)) {
          this.drop();
          this.speed *= 0.54;
          this.lateral = clamp(this.lateral * 0.3, -1, 1);
          continue;
        }
      }
      const edge = (this.bridge ? BRIDGE.halfWidth : (RING_ROAD.carriageFrom - RING_ROAD.medianFrom) * 0.5) - this.halfWidth;
      if (Math.abs(this.offset) > edge) {
        const normal = Math.sign(this.offset) * this.direction;
        const hit = Math.max(0, this.lateral * normal);
        this.offset = edge * Math.sign(this.offset);
        this.lateral -= normal * hit * 1.14;
        this.speed *= Math.max(0.6, 1 - hit * (hit > 0.5 ? 0.046 : 0.012));
        this.strike(hit);
      }
      const bound = this.bridge ? clamp(this.along, -5, BRIDGE.start - BRIDGE.finish)
        : clamp(this.along, -ROUTE_LENGTH + LIMIT, -LIMIT);
      if (this.along !== bound) {
        this.strike(this.speed);
        this.along = bound;
        this.speed = 0;
      }
      if (this.bridge) {
        const aligned = this.speed >= SPAN.assist && Math.abs(this.offset) <= FREIGHT.width / 2;
        if (this.jump === 'armed' && this.speed >= SPAN.speed || aligned && this.x <= SPAN.east + 14) {
          this.jump = 'soar';
          this.jumpTime = 0;
          const clearLip = (this.x - SPAN.east + this.spec.length / 2) / this.speed;
          this.vertical = Math.max(this.speed * 0.072, 4.905 * clearLip);
          // Track the side of the projected touchdown, not every crossing of the centre line.
          const flight = (this.vertical + Math.sqrt(this.vertical ** 2 + 19.62 * (BRIDGE.surface - FREIGHT.roof))) / 9.81;
          if (aligned && (!steer || Math.abs(this.lateral) < 1)) {
            const margin = FREIGHT.width / 2 - 0.08;
            this.lateral = clamp(this.lateral, (-margin - this.offset) / flight, (margin - this.offset) / flight);
          }
          this.jumpSide = Math.sign(this.offset + this.lateral * flight) || 1;
          this.slip = 0;
        } else if (this.x <= SPAN.east) this.drop();
        else this.jump = 'approach';
      }
    }
  }

  private drop() {
    this.jumpSide = Math.sign(this.z - BRIDGE.z) || Math.sign(this.lateral) || this.jumpSide;
    this.jump = 'fall';
    this.jumpTime = 0;
    this.vertical = Math.min(this.vertical, -1.35);
  }

  private rideTrain(dt: number, launch: boolean) {
    const t = this.jumpTime;
    const wagon = freightPose(this.wagonX);
    if (this.jump === 'aboard') {
      // Scrub the landing velocity with a short slide, then countersteer in the wagon's frame.
      this.carrierSlip = damp(this.carrierSlip, 0, 5, dt);
      this.carrierOffset = damp(this.carrierOffset - this.carrierSlip * dt, 0, 2.2 * smoothstep(t, 0, 0.5), dt);
      this.carrierSide = damp(this.carrierSide, 0, 4, dt);
      this.carrierYaw = damp(this.carrierYaw, 0, 6, dt);
      this.slip = smoothstep(t, 0, 0.21) - smoothstep(t, 0.36, 0.94);
      this.steer = this.jumpSide * (smoothstep(t, 0, 0.17) - 1.9 * smoothstep(t, 0.17, 0.38) + 0.9 * smoothstep(t, 0.45, 0.85));
      this.pitch = damp(this.pitch, 0, 10, dt);
      this.roll = damp(this.roll, this.jumpSide * 0.053 * this.slip, 10, dt);
      if (this.wagonX <= FORK.prompt) {
        this.jump = 'switch';
        this.jumpTime = 0;
      }
    }
    const c = Math.cos(wagon.yaw), s = Math.sin(wagon.yaw);
    const side = this.carrierSide - this.jumpSide * this.slip * 0.49;
    this.along = BRIDGE.start - this.wagonX - this.carrierOffset * c - side * s;
    this.offset = wagon.offset - this.carrierOffset * s + side * c;
    this.yaw = wagon.yaw + this.carrierYaw + this.jumpSide * 0.37 * this.slip;
    this.speed = this.trainSpeed + this.carrierSlip;
    if (this.jump === 'switch' && launch) {
      this.takeoff = { x: this.x, z: this.offset, yaw: this.yaw, speed: this.speed };
      this.jump = 'transfer';
      this.jumpTime = 0;
    }
  }

  private jumpToRamp() {
    const p = Math.min(1, this.jumpTime / FORK.flight);
    const start = this.takeoff;
    // Match the moving roof at release and the tunnel road speed at tyre contact.
    const exit = 31;
    const distance = start.x - FORK.landing;
    const travel = distance * smoothstep(p, 0, 1) + FORK.flight * p * (1 - p) * ((1 - p) * start.speed - p * exit);
    this.along = BRIDGE.start - start.x + travel;
    this.speed = 6 * p * (1 - p) * distance / FORK.flight + start.speed * (1 - p) * (1 - 3 * p) + exit * p * (3 * p - 2);
    const turn = smoothstep(p, 0, 0.36);
    this.offset = lerp(start.z, 0, smoothstep(p, 0.08, 0.94));
    this.yaw = lerp(start.yaw, 0.46, turn) - 0.54 * smoothstep(p, 0.42, 1);
    this.steer = 0.92 * (smoothstep(p, 0, 0.13) - smoothstep(p, 0.3, 0.69));
    this.roll = 0.082 * Math.sin(2 * Math.PI * p);
    const air = Math.max(0, (p - 0.16) / 0.84);
    this.height = lerp(FREIGHT.roof, FORK.floor, air * air) + 4.1 * air * (1 - air) - BRIDGE.surface;
    if (p === 1) {
      this.jump = 'land';
      this.jumpTime = 0;
      this.pitch = 0.06;
      this.strike(6);
    }
  }

  private driveTunnel(dt: number, throttle: number, steer: number, brake: boolean) {
    if (this.jump === 'land') {
      this.along += this.speed * dt;
      this.yaw = damp(this.yaw, 0, 9, dt);
      this.pitch = damp(this.pitch, 0, 11, dt);
      if (this.jumpTime >= FORK.settle) {
        this.jump = 'tunnel';
        this.jumpTime = 0;
      }
      return;
    }
    this.integrate(dt, throttle, steer, brake);
    const edge = FORK.halfWidth - this.halfWidth;
    if (Math.abs(this.offset) > edge) {
      this.offset = Math.sign(this.offset) * edge;
      this.strike(this.lateral);
      this.lateral = 0;
    }
    if (this.x > FORK.landing || this.x < BRIDGE.finish) {
      this.along = BRIDGE.start - clamp(this.x, BRIDGE.finish, FORK.landing);
      this.speed = 0;
    }
  }

  private airborne(dt: number, water?: WaterSurface): void {
    const z = this.z;
    const previous = this.surface;
    if (this.jump === 'fall' && this.x <= SPAN.east) {
      // The tumbling chassis sheds forward speed; a clean jump has no such drag.
      this.speed /= 1 + 0.011 * Math.abs(this.speed) * dt;
      this.roll = damp(this.roll, -this.jumpSide * 0.52, 2.5, dt);
    }
    this.along += this.speed * dt;
    this.z = z + this.lateral * dt;
    this.height += (this.vertical - 4.905 * dt) * dt;
    this.vertical -= 9.81 * dt;
    if (this.jump === 'soar' && this.height <= 0 && this.x >= SPAN.east) {
      this.jump = 'approach';
      this.strike(this.vertical);
      this.jumpTime = this.height = this.vertical = 0;
      return;
    }
    if (this.x <= SPAN.east && previous > FREIGHT.roof && this.surface <= FREIGHT.roof) {
      // Rewind both bodies to the ballistic intercept, not the end of the frame.
      const below = FREIGHT.roof - this.surface;
      const back = 2 * below / (Math.sqrt(this.vertical ** 2 - 19.62 * below) - this.vertical);
      const dx = this.x - this.wagonX + (this.speed - this.trainSpeed) * back;
      const dz = this.offset - this.lateral * back;
      const support = roofSupport(dx, dz, this.yaw, this.spec.length, this.spec.width);
      if (support >= 0.5 - 1e-10) {
        this.jump = 'aboard';
        this.strike(this.vertical);
        this.jumpTime = this.lateral = this.vertical = this.steer = 0;
        this.height = FREIGHT.roof - BRIDGE.surface;
        this.carrierOffset = dx;
        this.carrierSide = dz;
        this.carrierYaw = this.yaw;
        this.carrierSlip = clamp(this.speed - this.trainSpeed, -3, 12) * smoothstep(dx, -FREIGHT.length / 2, -10);
        this.speed = this.trainSpeed + this.carrierSlip;
        this.along = BRIDGE.start - this.wagonX - dx;
        this.offset = dz;
        this.pitch = 0.042;
        return;
      }
      if (this.jump === 'soar') this.drop();
      if (support > 0) {
        this.strike(this.vertical);
        this.speed *= 0.7;
        this.vertical *= 0.4;
        this.lateral = this.jumpSide * 8.5;
      }
    }
    const bottom = this.surface - this.crashClearance;
    if (this.jump === 'fall' && this.hitBridge(bottom, dt)) return;
    const ground = sandHeight(this.x, this.z);
    if (ground > WATER_LEVEL && bottom <= ground) {
      this.wreck(ground);
      return;
    }
    const level = water?.height(this.x, this.z) ?? WATER_LEVEL;
    if (this.surface <= level) {
      this.impactPitch = this.airPitch;
      this.jump = 'splash';
      this.jumpTime = 0;
      this.height = level - BRIDGE.surface;
      this.speed *= 0.36;
      this.vertical *= 0.37;
      this.lateral *= 0.55;
    }
  }

  private wreck(floor: number) {
    this.impactPitch = this.airPitch;
    this.jump = 'wreck';
    this.strike(Math.hypot(this.speed, this.vertical));
    this.jumpTime = this.speed = this.lateral = this.vertical = this.pitch = this.slip = 0;
    this.height = floor - BRIDGE.surface;
    return true;
  }

  private hitBridge(bottom: number, dt: number) {
    // The road bends by over seven metres, but the lower steelwork does not.
    const rail = RAJ_BRIDGE;
    const side = this.z - BRIDGE.z;
    const across = Math.abs(side);
    const width = this.halfWidth;
    const foot = rail.footway - rail.track;
    const walkway = this.x >= TRAIN.bridgeStart && this.x <= TRAIN.bridgeEnd && Math.abs(side - foot) <= rail.footwayHalf + width;
    const deck = across <= rail.deckHalf + width;
    const floor = across < 0.9 + width ? TRAIN.railTopY : deck ? rail.deckTop : rail.footwayTop;
    if ((deck || walkway) && bottom <= floor && bottom >= rail.deckBottom) {
      this.solidImpact = true;
      // A wheel grazing the outside of the truss can slide off, never through it.
      const edge = side > 0 && walkway ? foot + rail.footwayHalf : rail.deckHalf;
      if (across <= edge || side * this.lateral <= 0) return this.wreck(floor);
      this.height = floor + this.crashClearance - BRIDGE.surface;
      this.strike(this.vertical);
      this.vertical = 0;
      this.lateral = Math.sign(side) * 9.6;
    }

    const { first, spacing } = RIVER_PIER;
    const nose = this.x - this.spec.length / 2;
    const support = first + Math.round((nose - first) * 2 / spacing) * spacing / 2;
    const bend = bridgeBend(support);
    const outer = bend + Math.sign(bend) * 2.8;
    const cap = rail.girderBottom - 0.34;
    let face = 0;
    let top = 0;
    if (Math.abs(bend) > 4 && Math.abs(side - outer) < width + (bottom > 17.23 ? 2.175 : 1.1)) {
      face = support + (bottom > 17.23 ? 0.9 : 0.665);
      top = 18.15;
    } else if (bottom <= cap && support > TRAIN.bridgeEnd && (support - first) % spacing === 0
      && across < width + (bottom > cap - 0.68 ? 4.135 : 3.5)) {
      face = support + (bottom > cap - 0.68 ? 2.125 : 1.6);
      top = cap;
    }
    if (top && bottom <= top && nose <= face && nose >= 2 * support - face) {
      this.solidImpact = true;
      if (nose + this.speed * dt < face - 0.001) return this.wreck(top);
      // A frontal strike arrests the car against the column; gravity still acts.
      this.strike(this.speed);
      this.along -= face - nose + 0.001;
      this.speed = this.lateral = 0;
    }
    if (this.x < TRAIN.bridgeEnd && bottom <= cap) {
      const edge = cutwaterEdge(this.x, this.spec.length);
      if (edge && across < edge + width) {
        this.solidImpact = true;
        if (bottom > cap - 0.3) return this.wreck(cap);
        this.along -= this.speed * dt;
        this.strike(this.speed);
        this.speed = 0;
        this.lateral = this.jumpSide * 9.6;
      }
    }
    return false;
  }

  private plunge(dt: number, water?: WaterSurface) {
    this.speed = damp(this.speed, 0, 3.6, dt);
    this.lateral = damp(this.lateral, BRIDGE_CURRENT, 2.8, dt);
    this.along += this.speed * dt;
    this.offset += this.lateral * dt;
    const edge = cutwaterEdge(this.x, this.spec.length);
    if (edge && this.offset * this.jumpSide < edge + this.halfWidth) {
      this.offset = this.jumpSide * (edge + this.halfWidth);
      this.lateral = 0;
    }
    // The bow dives, rebounds on trapped air and settles lower as water comes in.
    const level = water?.height(this.x, this.z) ?? WATER_LEVEL;
    const draft = 0.45 + 0.32 * MathUtils.smoothstep(this.jumpTime, 0.55, 1.55);
    this.vertical += (62 * (level - draft - this.surface) - 7.5 * this.vertical) * dt;
    this.height += this.vertical * dt;
    this.impactPitch = damp(this.impactPitch, 0.19 - 0.035 * this.vertical, 4, dt);
    this.roll = damp(this.roll, -this.jumpSide * 0.18, 2.9, dt);
    this.yaw = damp(this.yaw, -0.4, 0.9, dt);
  }

  private integrate(dt: number, throttle: number, input: number, brake: boolean): void {
    const s = this.spec;
    const auto = this.kind === 'rickshaw';
    const before = this.speed;
    const v = Math.abs(before);
    const drift = !auto && brake && v > 9 && Math.abs(this.steer) > 0.24;
    const target = this.tipped || brake ? 0 : throttle * (throttle < 0 ? s.reverse : s.top);
    const traction = auto ? 1 : 1 - 0.09 * this.steer ** 2 * MathUtils.smoothstep(v, 0, 18);
    const force = this.tipped ? 8.8 : this.bridge && drift ? 6.8 : brake ? s.brake : before * throttle < 0 ? s.brake * 0.8
      : throttle ? s.drive * traction * (1 - 0.56 * (v / s.top) ** 2) : 1.65 + v * v * 0.0026;
    this.speed += clamp(target - before, -force * dt, force * dt);
    this.pitch = damp(this.pitch, this.tipped ? 0 : clamp((before - this.speed) / dt * 0.0035, -0.04, 0.068), 10, dt);
    const cruise = auto ? 0 : MathUtils.smoothstep(v, 12, 43);
    const response = !input ? 15 + 2 * cruise : this.steer * input > 0 ? 11 + 4 * cruise : 11 - 2.6 * cruise;
    this.steer = damp(this.steer, this.tipped ? 0 : -input, response, dt);

    // A bicycle steering model with limited tyre grip. Let the rear slide under a turning handbrake.
    const requested = this.speed ** 2 * Math.tan(this.wheelAngle) / s.wheelbase;
    const grip = s.grip * (drift ? 0.72 : 1 - (throttle * before < 0 ? cruise * 0.25 : 0));
    const corner = this.tipped ? 0 : clamp(requested, -grip, grip);
    const resistance = this.tipped ? 4 : drift ? 0.92 : !input ? 6.4 + cruise * 1.4 : 1.9 + 10 / (v + 1) + 0.52 * cruise;
    const forceSide = Math.sign(this.speed) * corner - this.lateral * resistance;
    this.lateral += (auto ? forceSide : clamp(forceSide, -grip, grip)) * dt;
    this.offset += this.direction * this.lateral * dt;
    const sideways = clamp(this.lateral / Math.max(4, v), -0.34, 0.34);
    const grade = this.bridge ? this.grade : 0;
    const side = sideways * Math.sign(this.speed);
    // Project the wheel speed onto the road. A bend must not add kinetic energy.
    this.along += this.direction * this.speed * (Math.sqrt(1 + grade * grade - side * side) - grade * side) / (1 + grade * grade) * dt;
    this.yaw = damp(this.yaw, this.tipped ? 0 : side + (drift ? 0.22 : 0.045 - 0.026 * cruise) * this.steer * Math.min(1, v / 5), 11, dt);
    this.slip = damp(this.slip, drift ? 1 : Math.min(1, Math.max(0, Math.abs(requested) - grip) / 18), 9, dt);
    if (auto) this.lean(dt, corner);
    else {
      const curvature = this.bridge ? (bridgeBend(this.x - 5) + bridgeBend(this.x + 5) - 2 * bridgeBend(this.x)) * TRACK / 25 : 0;
      const load = clamp(curvature * v * v + 0.64 * corner + 0.36 * forceSide, -s.grip, s.grip);
      this.roll = damp(this.roll, load * 0.0046, 7.5, dt);
    }
  }

  private lean(dt: number, corner: number): void {
    // At the centre of mass the support triangle is narrower than the rear track.
    // Beyond the suspension travel, gravity and lateral force act about the outside tyres.
    const support = 0.57 * (1 - 0.34);
    const height = 0.74;
    const angle = Math.abs(this.roll);
    const side = Math.sign(this.roll);
    const travel = 0.105;
    const lift = Math.max(0, angle - travel);
    const load = corner * (height * Math.cos(lift) + support * Math.sin(lift));
    const restoring = 9.81 * side * (support * Math.cos(lift) - height * Math.sin(lift)) * Math.min(1, angle / travel);
    this.rollRate += ((load - restoring) / 0.7 - this.rollRate * (lift ? 3.4 : 9)) * dt;
    this.roll += this.rollRate * dt;
    if (lift > Math.atan(support / height)) this.tipped = true;
    if (Math.abs(this.roll) >= Math.PI / 2) {
      if (this.rollRate * side > 0.3) this.strike(this.rollRate * 2.6);
      this.roll = side * Math.PI / 2;
      this.rollRate = 0;
    }
  }
}

export interface TrafficBody {
  lane: TrafficLane;
  z: number;
  speed: number;
  length: number;
  width: number;
  mass: number;
}

export function contactTraffic(car: CarMotion, other: TrafficBody): void {
  const dz = (other.z - car.z) * car.direction;
  const depth = (car.spec.length + other.length) * 0.5 - Math.abs(dz);
  if (depth <= 0 || other.lane.heading !== car.direction) return;
  const dx = roadCenter(car.direction) + car.offset - other.lane.offset;
  const overlap = car.halfWidth + other.width * 0.5 - Math.abs(dx);
  if (overlap <= 0) return;
  if (overlap < depth) {
    const normal = Math.sign(dx) || 1;
    const hit = Math.max(0, -car.lateral * normal * car.direction);
    car.offset += normal * overlap;
    car.lateral += hit * normal * car.direction * 1.2;
    car.speed *= 1 - Math.min(0.25, hit * 0.05);
    car.strike(hit);
    return;
  }
  // Separate along the road, sharing the impulse with the other vehicle by mass.
  const sign = dz >= 0 ? 1 : -1;
  const share = other.mass / (car.spec.mass + other.mass);
  const approach = Math.max(0, sign * (car.speed - other.speed));
  car.z -= sign * car.direction * depth * share;
  other.z += sign * car.direction * depth * (1 - share);
  car.speed -= sign * approach * 1.12 * share;
  other.speed += sign * approach * 1.12 * (1 - share);
  car.strike(approach * share);
}

export interface RoadBlock {
  z: number;
  offset: number;
  width: number;
  broken: boolean;
}

export function hitBlock(car: CarMotion, block: RoadBlock): boolean {
  if (block.broken || Math.abs(block.z - car.z) > car.spec.length * 0.5 + 0.18) return false;
  const dx = car.offset - block.offset;
  const overlap = car.halfWidth + block.width * 0.5 - Math.abs(dx);
  if (overlap <= 0) return false;
  const strength = Math.hypot(car.speed, car.lateral);
  car.strike(strength * 0.55);
  if (strength > 4.2) {
    block.broken = true;
    car.speed *= car.kind === 'rickshaw' ? 0.62 : 0.8;
    return true;
  }
  const side = Math.sign(dx) || -Math.sign(block.offset);
  const depth = car.spec.length * 0.5 + 0.18 - Math.abs(block.z - car.z);
  if (overlap < depth) {
    car.offset += side * overlap;
    if (car.lateral * side * car.direction < 0) car.lateral = 0;
  } else {
    car.z += Math.sign(car.z - block.z) * depth;
    car.speed = 0;
  }
  return false;
}
