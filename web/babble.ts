import { coatOf } from "../bridge/looks.ts";
import { lookOf } from "./animals.ts";
import { popsAt } from "./chatter.ts";
import { speakers } from "./sounds.ts";

/** What someone's sentence sounds like while it pops up in their bubble: not words, just a little voice of their own. Like the other sounds, it's made up on the spot. */

/** Metres: as loud as it gets up to here, and from there on nothing at all. When you talk to someone you stand 2.7 away, and the next desk is 2.3 further along. */
const CLOSE = 2.5, SILENT = 4.5;
/** How many you hear at once. The rest only have their bubble. */
const MOST = 2;
/** A word pops up too fast to say, so there's a sound for every other one. */
const EVERY = 2;
/** Seconds one lasts, and the last one, which is drawn out. */
const SHORT = 0.1, DRAWN_OUT = 0.19;
/** Well under the radio, and no louder than a pop. */
const LEVEL = 0.09;
/** How far to one side it goes, for someone right beside you. */
const WIDE = 0.7;

/** Hertz: the two that make a vowel what it is. */
const VOWELS = { a: [780, 1250], e: [520, 1850], i: [340, 2250], o: [500, 900], u: [360, 780] } as const;
type Vowel = keyof typeof VOWELS;

/** `at` is in seconds from when the bubble is there. `step` is in semitones from their own pitch, and `slide` is how many it goes up or down. */
export type Blip = { at: number; seconds: number; vowel: Vowel; step: number; slide: number };
/** The same sentence is always the same sound. A reply is a dozen words, and so it's over in a second. */
export function blipsOf(text: string): Blip[] {
  const words = text.toLowerCase().split(" ");
  return words.flatMap((word, n) => {
    if (n % EVERY) return [];
    const last = n + EVERY >= words.length;
    const vowel = (word.replaceAll("y", "i").match(/[aeiou]/)?.[0] ?? "e") as Vowel;
    const step = ([...word].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 5) - 2;
    return [{ at: popsAt(n), seconds: last ? DRAWN_OUT : SHORT, vowel, step, slide: last ? (/[?!]\W*$/.test(text) ? 4 : -3) : 0 }];
  });
}

/** Their pitch, and how much smaller their mouth is than most. */
export function voiceOf(look: number) {
  const hertz = lookOf(look).species.voice * [1, 1.1, 0.92][coatOf(look)]!;
  return { hertz, small: (hertz / 280) ** 0.35 };
}

export const volumeAt = (away: number) => Math.min(1, Math.max(0, (SILENT - away) / (SILENT - CLOSE))) ** 2;

/** `age` is how many seconds their words have been popping up. `side` is from -1, on your left, to 1. */
export type Speaker = { look: number; text: string; age: number; away: number; side: number };
/** Whoever you hear. */
export const heard = <S extends Pick<Speaker, "away">>(speakers: S[]) => speakers.filter(({ away }) => volumeAt(away) > 0).sort((a, b) => a.away - b.away).slice(0, MOST);

/** One of them, out loud. */
export function utter(c: BaseAudioContext, out: AudioNode, start: number, look: number, { seconds, vowel, step, slide }: Blip, volume: number, side: number) {
  const { hertz, small } = voiceOf(look);
  const [low, high] = VOWELS[vowel];
  const pitch = hertz * 2 ** (step / 12), end = start + seconds;
  const throat = new OscillatorNode(c, { type: "sawtooth", frequency: pitch });
  throat.frequency.setValueAtTime(pitch * 0.94, start);
  throat.frequency.linearRampToValueAtTime(pitch, start + 0.03);
  throat.frequency.exponentialRampToValueAtTime(pitch * 2 ** (slide / 12), end);
  const breath = new GainNode(c, { gain: 0 });
  breath.gain.setValueAtTime(0, start);
  breath.gain.linearRampToValueAtTime(LEVEL * volume, start + 0.018);
  breath.gain.setTargetAtTime(0, start + seconds * 0.45, seconds * 0.1);
  // The mouth opens into the vowel, which is what makes it a "ba" and not a beep.
  for (const [formant, closed, Q, gain] of [[low, 0.5, 4, 1], [high, 0.7, 7, 0.6]] as const) {
    const mouth = new BiquadFilterNode(c, { type: "bandpass", frequency: formant * small * closed, Q });
    mouth.frequency.setValueAtTime(formant * small * closed, start);
    mouth.frequency.exponentialRampToValueAtTime(formant * small, start + 0.04);
    throat.connect(mouth).connect(new GainNode(c, { gain })).connect(breath);
  }
  breath.connect(new StereoPannerNode(c, { pan: side * WIDE })).connect(out);
  throat.start(start);
  throat.stop(end);
}

export class Babble {
  private out: GainNode | null = null;
  private muted = false;

  /** Silent while you record, or it's in what the agents get to hear. */
  mute(muted: boolean) {
    this.muted = muted;
    this.out?.gain.setTargetAtTime(muted ? 0 : 1, this.out.context.currentTime, 0.02);
  }

  /** Everyone whose sentence is on your screen. */
  frame(dt: number, saying: Speaker[]) {
    if (this.muted || !navigator.userActivation.hasBeenActive) return; // browsers allow no sound until you've clicked or pressed something
    for (const { look, text, age, away, side } of heard(saying)) {
      const blip = blipsOf(text).find(({ at }) => at <= age && at > age - dt);
      if (!blip) continue;
      const c = speakers();
      if (!this.out) (this.out = new GainNode(c)).connect(c.destination);
      utter(c, this.out, c.currentTime, look, blip, volumeAt(away), side);
    }
  }
}
