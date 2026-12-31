/**
 * What your voice does to whoever listens. Their head rests, and moves only because of something you said: a nod where you pause, a small one at a
 * word you lean on or when you go on for long. No two nods are the same, because that and any motion that repeats by itself is what looks wrong.
 *
 * The numbers are from people. Half of all nods go down once, a third twice, the rest more often, each time less far, and a quarter start with a
 * little lift (Kato et al. 2026, arxiv.org/abs/2607.12329). Going down once takes half a second, every further time a third of one (Włodarczak et al.
 * 2012). A blink starts with the nod and is short: a long one tells you to wrap up (Hömke et al. 2018, doi.org/10.1371/journal.pone.0208030).
 */

/** Decibels: anything this far above the room is you, and a stressed word is this far above how you've been talking. */
const VOICE = 9, STRESS = 7;
/** The part of the way from the room to your voice where a word ends. */
const DIP = 0.35;
/** Seconds of quiet between two words, and of quiet that make a pause, and of talk before one is worth a nod. */
const GAP = 0.06, PAUSE = 0.22, PHRASE = 0.7;
/** Seconds between two nods, before a word gets one, and before you get one anyway. */
const APART = 0.7, RARELY = 2.6, OVERDUE = 4;
/** Seconds: a little lift, going down and up once, and every time after that. */
const LIFT = 0.24, NOD = 0.5, AGAIN = 0.32;
/** How far down, in radians, for the lightest and what the most adds, and what's left of it each time. */
const LEAST = 0.05, MORE = 0.09, FADES = 0.6;
const BLINK = 0.21;
/** Nobody takes longer than this to notice. */
const SLOWEST = 0.45;
/** Decibels a second: how fast it gets used to a louder room, and forgets how loud you were. */
const SETTLE = 3, FORGET = 5;

/** A reason to nod, from 0 to 1. */
type Cue = { id: number; age: number; weight: number };

/** Looks random and is the same every time you ask, from 0 to 1. */
export const chance = (...from: number[]) => {
  const x = Math.sin(from.reduce((sum, one, i) => sum + one * (12.9898 + i * 65.233), 0)) * 43758.5453;
  return x - Math.floor(x);
};

/** Down and up once, down faster than up, over a time from 0 to 1. */
const once = (t: number) => (t > 0 && t < 1 ? Math.sin(Math.PI * t ** 0.8) ** 2 : 0);

/** Someone's own nod for a cue: how far down their head is after this many seconds, in radians, and whether their eyes are shut. */
export function nodFor(id: number, weight: number, who: number, age: number) {
  const [often, far, lifts, late] = [1, 2, 3, 4].map((n) => chance(id, who, n)) as [number, number, number, number];
  const times = weight < 0.5 || often < 0.51 ? 1 : often < 0.84 ? 2 : 3;
  const depth = (LEAST + MORE * weight) * (0.7 + far * 0.6);
  const lift = weight >= 0.5 && lifts < 0.24 ? LIFT : 0;
  const t = age - late * SLOWEST;
  let down = lift ? -0.35 * once(t / lift) : 0;
  for (let n = 0, from = lift; n < times; from += n++ ? AGAIN : NOD) down += FADES ** n * once((t - from) / (n ? AGAIN : NOD));
  return { down: down * depth, shut: weight >= 0.5 && t > lift && t < lift + BLINK };
}
/** By then the longest is over. */
const OVER = SLOWEST + LIFT + NOD + 2 * AGAIN;

export class Attention {
  private room = -60;
  private loudest = -60;
  private usual = -60;
  private talked = 0;
  private quiet = 0;
  private since = APART;
  private count = 0;
  private cues: Cue[] = [];

  reset() {
    Object.assign(this, { room: -60, loudest: -60, usual: -60, talked: 0, quiet: 0, since: APART, cues: [] });
  }

  /** How loud it is right now, for this many seconds. */
  hear(level: number, dt: number) {
    this.cues = this.cues.map((cue) => ({ ...cue, age: cue.age + dt })).filter(({ age }) => age < OVER);
    this.since += dt;
    this.room = level < this.room ? level : Math.min(level, this.room + SETTLE * dt);
    this.loudest = Math.max(level, this.room, this.loudest - FORGET * dt);
    if (level > this.room + Math.max(VOICE, (this.loudest - this.room) * DIP)) {
      if (!this.talked) this.usual = level;
      this.talked += dt;
      this.quiet = 0;
      if (this.talked > PHRASE && level > this.usual + STRESS) this.cue(0.2, RARELY);
      this.usual += (level - this.usual) * (1 - Math.exp(-dt / 0.6));
      return;
    }
    this.quiet += dt;
    if (this.quiet >= GAP && this.talked > OVERDUE) this.cue(0.3, OVERDUE);
    if (this.quiet < PAUSE) return;
    // The more you said, the deeper.
    if (this.talked > PHRASE) this.cue(Math.min(1, 0.5 + this.talked * 0.1), APART);
    this.talked = 0;
  }

  private cue(weight: number, apart: number) {
    if (this.since < apart) return;
    this.since = 0;
    this.cues.push({ id: this.count++, age: 0, weight });
  }

  /** What it does to someone, who has their own number. */
  nod(who: number) {
    const nods = this.cues.map(({ id, weight, age }) => nodFor(id, weight, who, age));
    return { down: nods.reduce((sum, { down }) => sum + down, 0), shut: nods.some(({ shut }) => shut) };
  }
}

/** How loud it is, in decibels. */
export function loudness(voice: AnalyserNode, samples: Float32Array<ArrayBuffer>) {
  voice.getFloatTimeDomainData(samples);
  const power = samples.reduce((sum, one) => sum + one * one, 0) / samples.length;
  return Math.max(-90, 10 * Math.log10(power + 1e-12));
}
