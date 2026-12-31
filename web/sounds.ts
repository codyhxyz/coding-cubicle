/** Everything that clicks, dings and quacks. Made up on the spot, so there's nothing to load. */

let context: AudioContext | undefined;
/** The first one always follows something you pressed, so the browser allows it. */
export const speakers = () => (context ??= new AudioContext());

type Tone = { at?: number; seconds: number; level?: number; type?: OscillatorType; /** Where it slides to. */ to?: number; wobble?: number; /** What it goes through on its way to the speakers. */ out?: AudioNode };
function tone(frequency: number, { at = 0, seconds, level = 0.08, type = "sine", to = frequency, wobble = 0, out }: Tone) {
  const c = speakers(), start = c.currentTime + at;
  const voice = new OscillatorNode(c, { type, frequency });
  voice.frequency.setValueAtTime(frequency, start);
  voice.frequency.exponentialRampToValueAtTime(to, start + seconds);
  const volume = new GainNode(c, { gain: 0 });
  volume.gain.setValueAtTime(0, start);
  volume.gain.linearRampToValueAtTime(level, start + 0.008);
  volume.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  voice.connect(volume).connect(out ?? c.destination);
  if (wobble) {
    const shake = new OscillatorNode(c, { frequency: 11 });
    shake.connect(new GainNode(c, { gain: wobble })).connect(voice.frequency);
    shake.start(start);
    shake.stop(start + seconds);
  }
  voice.start(start);
  voice.stop(start + seconds);
}

let hiss: AudioBuffer | undefined;
export function noise(c: AudioContext) {
  if (!hiss) {
    hiss = new AudioBuffer({ length: c.sampleRate * 2, sampleRate: c.sampleRate });
    hiss.getChannelData(0).forEach((_, i, samples) => (samples[i] = Math.random() * 2 - 1));
  }
  return new AudioBufferSourceNode(c, { buffer: hiss, loop: true });
}
function rush(frequency: number, seconds: number, level: number, at = 0) {
  const c = speakers(), start = c.currentTime + at;
  const volume = new GainNode(c, { gain: level });
  volume.gain.setValueAtTime(level, start);
  volume.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  const source = noise(c);
  source.connect(new BiquadFilterNode(c, { type: "lowpass", frequency })).connect(volume).connect(c.destination);
  source.start(start);
  source.stop(start + seconds);
}

let gale: { source: AudioBufferSourceNode; roar: BiquadFilterNode; whistle: BiquadFilterNode; volume: GainNode } | null = null;
/** Past your ears, from 0 to 1. Say it every frame: it dies down by itself once you don't. Null and it's gone at once. */
function wind(speed: number | null) {
  if (speed === null) {
    gale?.source.stop();
    gale = null;
    return;
  }
  const c = speakers(), now = c.currentTime;
  if (!gale) {
    const source = noise(c), volume = new GainNode(c, { gain: 0 });
    const roar = new BiquadFilterNode(c, { type: "lowpass", frequency: 200 }), whistle = new BiquadFilterNode(c, { type: "bandpass", frequency: 600, Q: 9 });
    source.connect(roar).connect(volume);
    source.connect(whistle).connect(volume).connect(c.destination);
    source.start();
    const mine = (gale = { source, roar, whistle, volume });
    source.onended = () => gale === mine && (gale = null);
  }
  const gust = 1 + Math.sin(now * 9) * 0.12 + Math.sin(now * 23) * 0.08;
  gale.volume.gain.setTargetAtTime(0.6 * speed ** 1.5 * gust, now, 0.05);
  gale.roar.frequency.setTargetAtTime(200 + 2600 * speed, now, 0.05);
  gale.whistle.frequency.setTargetAtTime((500 + 900 * speed) * gust, now, 0.08);
  gale.source.stop(now + 0.5);
}

export const sounds = {
  wind,
  click: () => tone(1900, { seconds: 0.03, level: 0.05, type: "square", to: 700 }),
  ding: () => { tone(1318, { seconds: 0.9 }); tone(1046, { at: 0.28, seconds: 1.3 }); },
  doors: () => rush(420, 0.9, 0.09),
  chime: () => [784, 988, 1175].forEach((note, i) => tone(note, { at: i * 0.32, seconds: 1.6, level: 0.06 })),
  bell: () => [2093, 2637].forEach((note) => tone(note, { seconds: 1.4, level: 0.04 })),
  glug: () => [0, 0.16, 0.34].forEach((at) => tone(180, { at, seconds: 0.13, level: 0.14, to: 420 })),
  pour: (seconds: number) => { rush(2600, seconds, 0.05, 0.1); tone(300, { at: 0.15, seconds: seconds - 0.2, level: 0.02, to: 900, wobble: 40 }); },
  gulp: () => tone(300, { seconds: 0.12, level: 0.13, to: 120 }),
  crumple: () => [0, 0.05, 0.11].forEach((at) => rush(6000, 0.06, 0.09, at)),
  bump: () => tone(190, { seconds: 0.11, level: 0.05, to: 130 }),
  unwrap: () => { rush(5200, 0.22, 0.08); [784, 988, 1318].forEach((note, i) => tone(note, { at: 0.12 + i * 0.09, seconds: 0.7, level: 0.05 })); },
  pop: () => tone(520, { seconds: 0.09, level: 0.09, to: 1100 }),
  quack: (at = 0) => tone(620 + Math.random() * 260, { at, seconds: 0.13, level: 0.025, type: "sawtooth", to: 380 }),
  bleat: () => tone(430 + Math.random() * 130, { seconds: 0.55, level: 0.04, type: "sawtooth", to: 360, wobble: 32 }),
  crystal: (note: number) => [1, 2, 3.01, 5.4].forEach((over, i) => tone(note * over, { seconds: 3.2 / (i + 1), level: 0.07 / (i + 1) ** 1.4 })),
  grunt: () => { tone(120, { seconds: 0.5, level: 0.13, type: "sawtooth", to: 82, wobble: 16 }); tone(210, { at: 0.55, seconds: 0.3, level: 0.05, type: "triangle", to: 330 }); },
  /** A long way in an elevator. */
  descend: (seconds: number) => { rush(150, seconds, 0.5); tone(74, { seconds, level: 0.05, type: "triangle", to: 52, wobble: 3 }); },
  /** A microphone that's just been switched on. */
  tap: (out: AudioNode) => { tone(820, { seconds: 0.05, level: 0.3, type: "triangle", to: 380, out }); tone(1300, { at: 0.05, seconds: 0.03, level: 0.12, type: "square", to: 700, out }); },
  // Far off, on the other floors.
  drip: (out: AudioNode) => { const high = 1100 + Math.random() * 900; [0, 0.19, 0.38].forEach((at, i) => tone(high, { at, seconds: 0.09, level: 0.03 / (i * 2 + 1), to: high * 1.7, out })); },
  snore: (out: AudioNode) => { tone(68, { seconds: 1.5, level: 0.05, type: "sawtooth", to: 92, wobble: 14, out }); tone(300, { at: 1.8, seconds: 1.1, level: 0.008, to: 210, out }); },
  creak: (out: AudioNode) => tone(95 + Math.random() * 40, { seconds: 2.4, level: 0.035, type: "triangle", to: 58, wobble: 9, out }),
  horn: (out: AudioNode) => { const low = 330 + Math.random() * 90; for (const at of Math.random() < 0.5 ? [0] : [0, 0.32]) for (const note of [low, low * 1.26]) tone(note, { at, seconds: at ? 0.7 : 0.26, level: 0.012, type: "triangle", out }); },
  coo: (out: AudioNode) => [0, 0.34, 0.85].forEach((at, i) => tone(i === 1 ? 470 : 400, { at, seconds: i === 1 ? 0.45 : 0.28, level: 0.02, to: 370, wobble: 14, out })),
  chirp: (out: AudioNode) => { const high = 3000 + Math.random() * 1400; for (let i = 0, n = 2 + Math.floor(Math.random() * 4); i < n; i++) tone(high, { at: i * 0.13, seconds: 0.08, level: 0.024, to: high * 1.3, out }); },
  warble: (out: AudioNode) => [2400, 3100, 2700, 3500, 2900].forEach((note, i) => tone(note * (0.95 + Math.random() * 0.1), { at: i * 0.16, seconds: 0.17, level: 0.018, to: note * 0.86, wobble: 90, out })),
  bleatFarOff: (out: AudioNode) => tone(430 + Math.random() * 130, { seconds: 0.6, level: 0.014, type: "sawtooth", to: 360, wobble: 32, out }),
  boom: () => rush(260, 1.4, 0.35),
};
