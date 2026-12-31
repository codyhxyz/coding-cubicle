import type { Level } from "../bridge/floor.ts";
import { noise, sounds, speakers } from "./sounds.ts";

/** What you hear on a floor when nothing happens. The office has its radio, so there it's nothing. Like the other sounds, it's made up on the spot. */

/** A steady rush of air or traffic: which part of the noise you hear, how loud, and how much of that comes and goes with the wind. */
type Rush = { type: BiquadFilterType; frequency: number; Q?: number; level: number; gusts: number };
/** Something in the distance, every so many seconds. */
type Call = { every: [least: number, most: number]; make: (out: AudioNode) => void };
const FLOORS: Partial<Record<Level, { rushes: Rush[]; calls: Call[] }>> = {
  roof: {
    rushes: [
      { type: "lowpass", frequency: 420, level: 0.16, gusts: 0.7 },
      { type: "bandpass", frequency: 950, Q: 2.5, level: 0.05, gusts: 1 },
      { type: "lowpass", frequency: 120, level: 0.34, gusts: 0.1 }, // the streets
    ],
    calls: [{ every: [9, 24], make: sounds.horn }, { every: [6, 17], make: sounds.coo }],
  },
  meadow: {
    rushes: [
      { type: "lowpass", frequency: 500, level: 0.13, gusts: 0.8 },
      { type: "bandpass", frequency: 2600, Q: 0.6, level: 0.045, gusts: 0.9 }, // the grass
    ],
    calls: [{ every: [1.5, 5], make: sounds.chirp }, { every: [5, 13], make: sounds.warble }, { every: [18, 40], make: sounds.bleatFarOff }],
  },
  basement: {
    rushes: [
      { type: "lowpass", frequency: 140, level: 0.3, gusts: 0.35 },
      { type: "bandpass", frequency: 420, Q: 3, level: 0.035, gusts: 0.9 },
    ],
    calls: [{ every: [0.7, 3.6], make: sounds.drip }, { every: [5, 5.1], make: sounds.snore }, { every: [16, 40], make: sounds.creak }],
  },
};
/** Seconds it takes to follow you from one place to another, more or less. */
const EASE = 0.5;

type Bed = { level: Level; out: GainNode; winds: { volume: GainNode; rush: Rush }[]; calls: { call: Call; wait: number }[] };
const between = ([least, most]: [number, number]) => least + Math.random() * (most - least);

export class Ambience {
  private readonly beds = new Map<Level, Bed>();
  private muted = false;

  /** Silent while you record, or it's in what the agents get to hear. */
  mute(muted: boolean) {
    this.muted = muted;
    if (muted) for (const { out } of this.beds.values()) out.gain.setTargetAtTime(0, out.context.currentTime, 0.05);
  }

  /** `heard` is how much of the floor you're on gets through to you, from 0 to 1. */
  frame(dt: number, level: Level, heard: number) {
    if (!this.beds.has(level) && FLOORS[level]) this.beds.set(level, this.lay(level));
    for (const bed of this.beds.values()) {
      const loud = bed.level === level && !this.muted ? heard : 0;
      const now = bed.out.context.currentTime;
      bed.out.gain.setTargetAtTime(loud, now, this.muted ? 0.05 : EASE);
      if (!loud) continue;
      const gust = 0.5 + 0.28 * Math.sin(now * 0.41) + 0.22 * Math.sin(now * 0.97 + 1);
      for (const { volume, rush } of bed.winds) volume.gain.setTargetAtTime(rush.level * (1 - rush.gusts * (1 - gust)), now, 0.3);
      for (const next of bed.calls) {
        if ((next.wait -= dt) > 0) continue;
        next.wait = between(next.call.every);
        next.call.make(bed.out);
      }
    }
  }

  private lay(level: Level): Bed {
    const { rushes, calls } = FLOORS[level]!;
    const c = speakers();
    const out = new GainNode(c, { gain: 0 });
    out.connect(c.destination);
    const winds = rushes.map((rush, i) => {
      const source = noise(c), volume = new GainNode(c, { gain: 0 });
      source.playbackRate.value = 1 - i * 0.13; // so you never hear it start over
      source.connect(new BiquadFilterNode(c, { type: rush.type, frequency: rush.frequency, Q: rush.Q ?? 0.7 })).connect(volume).connect(out);
      source.start(0, i * 0.6);
      return { volume, rush };
    });
    return { level, out, winds, calls: calls.map((call) => ({ call, wait: between(call.every) / 2 })) };
  }
}
