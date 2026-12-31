/**
 * What your body does while you stand still. You breathe, and no two breaths are alike. And you keep your balance: always tipping over a hair, and putting it right
 * in small quick steps. Never a wave, or you'd be floating.
 */

/** Metres your eyes go up with a breath, and the seconds it takes. Then how much one breath differs from the next, as a share of that. */
const LIFT = 0.008, SECONDS = 2.6, VARIES = 0.22;
/** How much of a breath is going in, and by when it's out again. The rest of it nothing happens. */
const IN = 0.38, OUT = 0.86;
/** Metres you're off balance at most, to the side and ahead. How often you put it right, in seconds from and to, and how quickly. */
const SIDE = 0.0055, AHEAD = 0.004, OFTEN = [0.35, 0.95] as const, QUICK = 5.5;

const ease = (t: number) => t * t * (3 - 2 * t);

export class Poise {
  /** In metres, from where your eyes would be if you were a statue. */
  up = 0;
  side = 0;
  ahead = 0;
  private breath = { t: 0, seconds: SECONDS, depth: 1 };
  private balance = [{ to: 0, speed: 0 }, { to: 0, speed: 0 }];
  private next = 0;

  constructor(private readonly random: () => number = Math.random) {}

  update(dt: number) {
    const { breath, random } = this;
    const other = () => 1 + (random() * 2 - 1) * VARIES;
    breath.t += dt / breath.seconds;
    if (breath.t >= 1) this.breath = { t: breath.t % 1, seconds: SECONDS * other(), depth: other() };
    const { t, depth } = this.breath;
    this.up = LIFT * depth * (t < IN ? ease(t / IN) : t < OUT ? 1 - ease((t - IN) / (OUT - IN)) : 0);

    this.next -= dt;
    if (this.next <= 0) {
      this.next = OFTEN[0] + random() * (OFTEN[1] - OFTEN[0]);
      this.balance[0]!.to = (random() * 2 - 1) * SIDE;
      this.balance[1]!.to = (random() * 2 - 1) * AHEAD;
    }
    this.side = this.settle(this.side, this.balance[0]!, dt);
    this.ahead = this.settle(this.ahead, this.balance[1]!, dt);
  }

  /** A spring that never overshoots, worked out exactly. */
  private settle(at: number, balance: { to: number; speed: number }, dt: number) {
    const off = at - balance.to, push = balance.speed + QUICK * off, fade = Math.exp(-QUICK * dt);
    balance.speed = (balance.speed - QUICK * push * dt) * fade;
    return balance.to + (off + push * dt) * fade;
  }
}
