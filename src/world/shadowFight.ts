export const ARENA_HALF = 5.6;
export const FIGHT_HEALTH = 12;
export const ARROW_RELEASE = 0.5;
export const ARROW_CONTACT = 0.82;
export const WATER_IMPACT = 0.72;
export type ShadowPhase = 'warning' | 'swing' | 'recover' | 'hurt' | 'throw' | 'lost' | 'won';

const SHOT_DURATION = 1.15;
const CONTACT_TIME = SHOT_DURATION * ARROW_CONTACT;
const ATTACKS = {
  lash: {
    radius: 2.65, bias: 0.55,
    normal: { warning: 0.6, swing: 0.22, recover: 0.5 },
    rage: { warning: 0.5, swing: 0.19, recover: 0.4 },
  },
  sweep: {
    radius: 3.35, bias: 0.9,
    normal: { warning: 0.68, swing: 0.26, recover: 0.55 },
    rage: { warning: 0.57, swing: 0.22, recover: 0.45 },
  },
};

function lane(z: number) { return Math.max(-ARENA_HALF, Math.min(ARENA_HALF, z)); }

/** Positive Z is Adi's left. The tentacle and its hit zone lock when the warning starts. */
export class ShadowFight {
  phase: ShadowPhase = 'warning';
  attack: keyof typeof ATTACKS = 'lash';
  side: -1 | 1 = 1;
  health = FIGHT_HEALTH;
  hits = 0;
  position = 0;
  target = ATTACKS.lash.bias;
  elapsed = 0;
  clock = 0;
  private velocity = 0;
  private shotTime = -1;

  get enraged() { return this.hits >= FIGHT_HEALTH / 2; }
  get radius() { return ATTACKS[this.attack].radius; }
  get shot() { return Math.max(0, this.shotTime) / SHOT_DURATION; }
  get duration() {
    switch (this.phase) {
      case 'warning':
      case 'swing':
      case 'recover': return ATTACKS[this.attack][this.enraged ? 'rage' : 'normal'][this.phase];
      case 'hurt': return this.health ? 0.68 : 1.15;
      case 'throw': return 4.2;
      case 'won': return 1.75;
      case 'lost': return Infinity;
    }
  }
  get progress() { return Math.min(1, this.elapsed / this.duration); }
  get scale() { return this.phase === 'won' ? 0.33 : this.phase === 'throw' ? 0.6 : 1; }
  get finished() { return this.phase === 'won' && this.progress === 1; }
  get view() {
    return {
      phase: this.phase, progress: this.progress, attack: this.attack, side: this.side,
      health: this.health, hits: this.hits, enemyHealth: FIGHT_HEALTH - this.hits,
      position: this.position, target: this.target, radius: this.radius, shot: this.shot,
      enraged: this.enraged, slow: this.scale < 1, finished: this.finished,
    };
  }

  private get mobile() { return this.phase === 'warning' || this.phase === 'swing' || this.phase === 'recover'; }

  private enter(phase: ShadowPhase) {
    this.phase = phase;
    this.elapsed = 0;
    if (!this.mobile) this.velocity = 0;
    if (phase === 'warning') {
      this.attack = this.attack === 'lash' ? 'sweep' : 'lash';
      // Bias toward the outside so there's always room to dodge toward the centre.
      this.side = this.position > 0 || (this.position === 0 && this.attack === 'lash') ? 1 : -1;
      this.target = lane(this.position + this.side * ATTACKS[this.attack].bias);
    }
  }

  private endPhase() {
    switch (this.phase) {
      case 'warning': this.enter('swing'); break;
      case 'swing':
        if (Math.abs(this.position - this.target) <= this.radius) {
          this.health = Math.max(0, this.health - 3);
          if (!this.health) this.shotTime = -1;
          this.enter('hurt');
        } else this.enter('recover');
        break;
      case 'recover':
      case 'throw':
      case 'hurt': this.enter(this.health ? 'warning' : 'lost'); break;
    }
  }

  strike() {
    if (!this.mobile || this.shotTime >= 0) return false;
    this.shotTime = 0;
    return true;
  }

  private strafe(dt: number, steer: number) {
    const speed = Math.max(-1, Math.min(1, steer)) * 8.4;
    // Integrate the exponential acceleration, including when a frame straddles a hit.
    const change = (speed - this.velocity) * (1 - Math.exp(-14 * dt));
    this.position = lane(this.position + speed * dt - change / 14);
    this.velocity = Math.abs(this.position) === ARENA_HALF ? 0 : this.velocity + change;
  }

  advance(dt: number, steer: number, firing = false) {
    // Resolve the independent bow and melee clocks in contact order, even on long frames.
    while (dt > 0 && this.phase !== 'lost' && !this.finished) {
      if (firing) this.strike();
      const phase = this.phase;
      const before = this.progress;
      const phaseLeft = this.duration - this.elapsed;
      const bowEdge = this.shotTime < CONTACT_TIME ? CONTACT_TIME : SHOT_DURATION;
      const bowLeft = this.shotTime < 0 ? Infinity : bowEdge - this.shotTime;
      const step = Math.min(dt, phaseLeft, bowLeft);
      dt -= step;
      this.clock += step * this.scale;
      this.elapsed = step === phaseLeft ? this.duration : this.elapsed + step;
      if (this.mobile) this.strafe(step, steer);
      if (phase === 'throw' && before < WATER_IMPACT && this.progress >= WATER_IMPACT) {
        this.health = this.health * 4 / 10;
      }

      if (this.shotTime >= 0) {
        const pending = this.shotTime < CONTACT_TIME;
        this.shotTime = step === bowLeft ? bowEdge : this.shotTime + step;
        if (pending && this.shotTime >= CONTACT_TIME) {
          this.hits++;
          if (this.hits === FIGHT_HEALTH / 2) this.enter('throw');
          else if (this.hits === FIGHT_HEALTH) this.enter('won');
        }
        if (this.shotTime >= SHOT_DURATION) this.shotTime = -1;
      }
      if (this.phase === phase && step === phaseLeft) this.endPhase();
    }
  }
}

export type ShadowView = ShadowFight['view'];
