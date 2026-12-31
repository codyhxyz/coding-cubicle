const RATE = 16_000;
/** Shorter than this is a tap, not a sentence. */
const TAP_MS = 300;
/** People let go of the key on their last syllable. */
const TAIL_MS = 200;

/** Records until `released`, as the WAV that whisper takes. `onAir` gets something to measure your voice with and your voice itself, for as long as it lasts. The microphone is off the rest of the time. Null for a tap, or if you let go before it was on. */
export async function record(released: AbortSignal, onAir: (voice: AnalyserNode, stream: MediaStream) => void): Promise<Blob | null> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const context = new AudioContext();
  try {
    if (released.aborted) return null;
    const voice = new AnalyserNode(context, { fftSize: 2048, smoothingTimeConstant: 0.35 });
    new MediaStreamAudioSourceNode(context, { mediaStream: stream }).connect(voice);
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    let started = 0;
    const stopped = new Promise((done) => (recorder.onstop = done));
    recorder.ondataavailable = ({ data }) => chunks.push(data);
    recorder.onstart = () => {
      started = performance.now();
      if (!released.aborted) onAir(voice, stream);
    };
    let held = 0;
    released.addEventListener("abort", () => {
      held = started && performance.now() - started;
      setTimeout(() => recorder.stop(), TAIL_MS);
    });
    recorder.start();
    await stopped;
    return held < TAP_MS ? null : wav(await new Blob(chunks).arrayBuffer());
  } finally {
    for (const track of stream.getTracks()) track.stop();
    void context.close();
  }
}

async function wav(recording: ArrayBuffer): Promise<Blob> {
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(recording); // resamples too
  const samples = Int16Array.from(sound.getChannelData(0), (s) => Math.max(-1, Math.min(1, s)) * 0x7fff);
  const head = new DataView(new ArrayBuffer(44));
  const word = (at: number, text: string) => [...text].forEach((letter, i) => head.setUint8(at + i, letter.charCodeAt(0)));
  word(0, "RIFF");
  head.setUint32(4, 36 + samples.byteLength, true);
  word(8, "WAVEfmt ");
  head.setUint32(16, 16, true);
  head.setUint16(20, 1, true); // PCM
  head.setUint16(22, 1, true); // mono
  head.setUint32(24, RATE, true);
  head.setUint32(28, RATE * 2, true);
  head.setUint16(32, 2, true);
  head.setUint16(34, 16, true);
  word(36, "data");
  head.setUint32(40, samples.byteLength, true);
  return new Blob([head, samples], { type: "audio/wav" });
}
