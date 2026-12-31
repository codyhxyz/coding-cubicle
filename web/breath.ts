/** Your breathing while you stand still or sit: up and down and nothing else, and no two breaths alike. Any drift to the side and you'd look drunk. */

/** Metres your eyes go up with a breath, and the seconds it takes. Then how much one breath differs from the next, as a share of that. */
const LIFT = 0.012, SECONDS = 2.6, VARIES = 0.18;
/** How much of a breath is going in, and by when it's out again: out takes nearly twice as long as in. The rest of it nothing happens. */
const IN = 0.33, OUT = 0.92;

const ease = (t: number) => t * t * (3 - 2 * t);

export class Breath {
  /** In metres, from where your eyes would be if you were a statue. */
  up = 0;
  private t = 0;
  private seconds = SECONDS;
  private depth = 1;

  constructor(private readonly random: () => number = Math.random) {}

  update(dt: number) {
    const other = () => 1 + (this.random() * 2 - 1) * VARIES;
    this.t += dt / this.seconds;
    if (this.t >= 1) {
      this.t %= 1;
      this.seconds = SECONDS * other();
      this.depth = other();
    }
    this.up = LIFT * this.depth * (this.t < IN ? ease(this.t / IN) : this.t < OUT ? 1 - ease((this.t - IN) / (OUT - IN)) : 0);
  }
}
