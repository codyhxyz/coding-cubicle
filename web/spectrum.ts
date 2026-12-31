import { el } from "./words.ts";

/** How many bars, and the part of the sound a voice is in, in Hz. */
const BARS = 26, LOW = 170, HIGH = 6500;
/** Decibels: what counts as silence, and as loud. High sounds are softer, so they get this much help. */
const QUIET = -82, LOUD = -28, TILT = 16;
/** How fast a bar shoots up, and how slowly it sinks. */
const RISE = 38, FALL = 9;

/** Your voice, as you speak: low sounds in the middle and high ones at both ends. It's gone the moment you stop. */
export class Spectrum {
  readonly el = el("canvas", { className: "spectrum", ariaHidden: "true" });
  private readonly g = this.el.getContext("2d")!;
  private readonly bars = new Float32Array(BARS);
  private analyser: AnalyserNode | null = null;
  private bins = new Float32Array(0);

  /** Flat, until there's a voice. */
  reset() {
    this.analyser = null;
    this.bars.fill(0);
  }

  listen(analyser: AnalyserNode) {
    this.analyser = analyser;
    this.bins = new Float32Array(analyser.frequencyBinCount);
  }

  /** What hears you, for as long as you talk. */
  get voice() {
    return this.analyser;
  }

  /** How loud each band is, from 0 to 1. */
  private measure(analyser: AnalyserNode) {
    analyser.getFloatFrequencyData(this.bins);
    const perBin = analyser.context.sampleRate / analyser.fftSize;
    const edge = (n: number) => (LOW * (HIGH / LOW) ** (n / BARS)) / perBin;
    return (_: number, n: number) => {
      let peak = -Infinity;
      for (let bin = Math.floor(edge(n)); bin <= edge(n + 1); bin++) peak = Math.max(peak, this.bins[bin]!);
      return Math.min(1, Math.max(0, (peak + (n / BARS) * TILT - QUIET) / (LOUD - QUIET))) ** 1.6;
    };
  }

  draw(dt: number) {
    if (!this.el.isConnected) return;
    const { g, bars, analyser } = this;
    const wanted = analyser ? this.measure(analyser) : () => 0;
    bars.forEach((now, n) => {
      const to = wanted(now, n);
      bars[n] = now + (to - now) * (1 - Math.exp(-dt * (to > now ? RISE : FALL)));
    });

    const [w, h] = [this.el.clientWidth, this.el.clientHeight];
    const [wide, high] = [Math.round(w * devicePixelRatio), Math.round(h * devicePixelRatio)];
    if (this.el.width !== wide || this.el.height !== high) Object.assign(this.el, { width: wide, height: high });
    g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    g.clearRect(0, 0, w, h);
    const step = w / (BARS * 2 - 1), thick = Math.min(4, step * 0.62);
    g.fillStyle = "#ffd84d";
    g.beginPath();
    for (let n = 0; n < BARS; n++) {
      const tall = thick + bars[n]! * (h - thick);
      for (const side of n ? [-1, 1] : [1]) g.roundRect(w / 2 + side * n * step - thick / 2, (h - tall) / 2, thick, tall, thick / 2);
    }
    g.fill();
  }
}
