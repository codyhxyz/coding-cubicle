/**
 * What your voice does to whoever listens. People nod where you pause, once you've said something, and now and then a little where you lean on a word;
 * while you say nothing, they keep still. So this follows how loud you are, in decibels, and says when to nod and how deeply.
 */

/** Decibels: anything this far above the room is you, and a stressed word is this far above how you've been talking. */
const VOICE = 9, STRESS = 7;
/** The part of the way from the room to your voice where a word ends. */
const DIP = 0.35;
/** Seconds of quiet that make a pause, and of talk before one is worth a nod. */
const PAUSE = 0.22, PHRASE = 0.7;
/** Seconds between two nods, and before a word gets one, or it turns into bobbing along. */
const APART = 0.7, RARELY = 2.6;
/** Seconds a nod takes. */
const NOD = 0.62;
/** Nobody takes longer than this to notice. */
const SLOWEST = 0.5;
/** Decibels a second: how fast it gets used to a louder room, and forgets how loud you were. */
const SETTLE = 3, FORGET = 5;

type Nod = { age: number; depth: number };

export class Attention {
  private room = -60;
  private loudest = -60;
  private usual = -60;
  private talked = 0;
  private quiet = 0;
  private since = APART;
  private nods: Nod[] = [];

  reset() {
    Object.assign(this, { room: -60, loudest: -60, usual: -60, talked: 0, quiet: 0, since: APART, nods: [] });
  }

  /** How loud it is right now, for this many seconds. */
  hear(level: number, dt: number) {
    this.nods = this.nods.map(({ age, depth }) => ({ age: age + dt, depth })).filter(({ age }) => age < NOD + SLOWEST);
    this.since += dt;
    this.room = level < this.room ? level : Math.min(level, this.room + SETTLE * dt);
    this.loudest = Math.max(level, this.room, this.loudest - FORGET * dt);
    if (level > this.room + Math.max(VOICE, (this.loudest - this.room) * DIP)) {
      if (!this.talked) this.usual = level;
      this.talked += dt;
      this.quiet = 0;
      if (this.talked > PHRASE && level > this.usual + STRESS) this.nod(0.35, RARELY);
      this.usual += (level - this.usual) * (1 - Math.exp(-dt / 0.6));
      return;
    }
    this.quiet += dt;
    if (this.quiet < PAUSE) return;
    // The more you said, the deeper.
    if (this.talked > PHRASE) this.nod(Math.min(1, 0.55 + this.talked * 0.12));
    this.talked = 0;
  }

  private nod(depth: number, apart = APART) {
    if (this.since < apart) return;
    this.since = 0;
    this.nods.push({ age: 0, depth });
  }

  /** How far down a head is, from 0 to 1, for someone who takes this long to notice, from 0 to 1. */
  depth(slowness: number) {
    return this.nods.reduce((sum, { age, depth }) => {
      const t = (age - slowness * SLOWEST) / NOD;
      return t > 0 && t < 1 ? sum + depth * Math.sin(Math.PI * t ** 0.75) ** 2 : sum; // down faster than up
    }, 0);
  }
}

/** How loud it is, in decibels. */
export function loudness(voice: AnalyserNode, samples: Float32Array<ArrayBuffer>) {
  voice.getFloatTimeDomainData(samples);
  const power = samples.reduce((sum, one) => sum + one * one, 0) / samples.length;
  return Math.max(-90, 10 * Math.log10(power + 1e-12));
}
