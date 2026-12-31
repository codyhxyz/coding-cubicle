import { speakers } from "./sounds.ts";

/** The office's loudspeakers: what's said into the podium's microphone comes back from all over the floor. */

/** Hertz: a small speaker in a ceiling has no lows and no highs. */
const LOWS = 280, HIGHS = 3600;
/** The nearest speakers first, and then the ones further away: how many seconds later, and how loud. */
const ROWS = [[0.09, 0.6], [0.21, 0.42], [0.36, 0.26], [0.55, 0.14]] as const;
/** Seconds the room rings on. */
const RING = 1.9;
/** How loud all of that is, next to your own voice. */
const LEVEL = 0.5;

/** How a big room answers a single clap: noise that dies away. */
function clap(c: BaseAudioContext) {
  const answer = new AudioBuffer({ numberOfChannels: 2, length: c.sampleRate * RING, sampleRate: c.sampleRate });
  for (const side of [0, 1]) answer.getChannelData(side).forEach((_, i, samples) => (samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 3.5));
  return answer;
}

/** Put something in, and the room does the rest. There's only the echo, never the sound itself: you've already heard that. */
export function room(c: BaseAudioContext): AudioNode {
  const input = new BiquadFilterNode(c, { type: "highpass", frequency: LOWS });
  const tinny = new BiquadFilterNode(c, { type: "lowpass", frequency: HIGHS });
  const ring = new ConvolverNode(c, { buffer: clap(c) });
  const out = new GainNode(c, { gain: LEVEL });
  input.connect(tinny);
  for (const [delayTime, gain] of ROWS) {
    const row = new GainNode(c, { gain });
    tinny.connect(new DelayNode(c, { delayTime, maxDelayTime: 1 })).connect(row).connect(out);
    row.connect(ring);
  }
  ring.connect(out).connect(new DynamicsCompressorNode(c, { threshold: -18, ratio: 12 })).connect(c.destination);
  return input;
}

let built: AudioNode | undefined;
export const hall = () => (built ??= room(speakers()));

/** Your voice through the loudspeakers, until you call what this returns. The room rings on a little after that. */
export function amplify(stream: MediaStream) {
  const voice = new MediaStreamAudioSourceNode(speakers(), { mediaStream: stream });
  voice.connect(hall());
  return () => voice.disconnect();
}
