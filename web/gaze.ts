/**
 * Whether someone minds you, and how they turn to you. It's about how near you are, never about where you look: people who look away the moment
 * you do are puppets. Whoever is asleep sleeps on, until you talk to them.
 */

/** Metres. They notice you this close, and it takes more than a step back to be gone again. */
export const NEAR = 2.8, FAR = 3.6;
/** Seconds: walking past isn't a visit, and nobody turns their back the moment you leave. */
export const PASSING = 0.25, LINGER = 1.4;

export class Notice {
  private on = false;
  /** How long it's been otherwise. */
  private since = 0;

  /** `away` is how far you are, Infinity if they can't see you. Falling asleep in your face would be rude, so sleep only keeps them from starting. */
  step(dt: number, away: number, asleep: boolean, spokenTo: boolean): boolean {
    if (spokenTo) {
      [this.on, this.since] = [true, 0];
      return true;
    }
    const turning = this.on ? away > FAR : away < NEAR && !asleep;
    this.since = turning ? this.since + dt : 0;
    if (this.since > (this.on ? LINGER : PASSING)) [this.on, this.since] = [!this.on, 0];
    return this.on;
  }
}

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Something that turns: slow to start, slow to stop, the short way round and never past where it's going. */
export class Swivel {
  private speed = 0;
  constructor(public angle = 0) {}

  /** `pace` is how quick: it's nearly there after 4 / pace seconds. Exact, however long the step. */
  toward(target: number, pace: number, dt: number) {
    const off = -wrapAngle(target - this.angle);
    const push = (this.speed + pace * off) * dt, left = Math.exp(-pace * dt);
    this.speed = (this.speed - pace * push) * left;
    return (this.angle = this.angle - off + (off + push) * left);
  }
}

/** Radians: how far a head turns on its shoulders, and how far off you can be before the chair comes along. */
const TWIST = 1, SLACK = 0.5;
/** Their head is quicker than their chair, and they're in no hurry to get back to work. */
const HEAD = 12, CHAIR = 5, BACK = 3.5;

/** Someone in a swivel chair. Their head finds you first and the chair comes after; small steps of yours only move the head. */
export class Gaze {
  private readonly chair = new Swivel();
  private readonly head = new Swivel();
  private aim: number | null = null;

  /** At once, for whoever turns up somewhere else. */
  face(angle: number) {
    Object.assign(this.chair, new Swivel(angle));
    Object.assign(this.head, new Swivel());
    this.aim = null;
  }

  /** Eyes on whatever is at this angle. */
  follow(angle: number, dt: number) {
    if (this.aim === null || Math.abs(wrapAngle(angle - this.aim)) > SLACK) this.aim = angle;
    return this.turn(this.aim, CHAIR, dt, angle);
  }

  /** Eyes ahead. `pace` is for whoever has rhythm. */
  settle(angle: number, dt: number, pace = BACK) {
    this.aim = null;
    return this.turn(angle, pace, dt, null);
  }

  private turn(to: number, pace: number, dt: number, at: number | null) {
    const chair = this.chair.toward(to, pace, dt);
    const off = at === null ? 0 : wrapAngle(at - chair);
    return { chair, head: this.head.toward(Math.max(-TWIST, Math.min(TWIST, off)), HEAD, dt) };
  }
}
