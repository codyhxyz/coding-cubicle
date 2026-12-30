/**
 * Speech to text in a worker, so the office keeps moving meanwhile. It's Moonshine, run by Transformers.js, and about 70 MB that the browser keeps.
 * The library comes from its CDN: installed, it would bring a few hundred MB of Node binaries that nothing here uses.
 */
const LIBRARY: string = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0/dist/transformers.min.js";
const MODEL = "onnx-community/moonshine-base-ONNX";
const REVISION = "b1e9b6aae3c3c7298f10c3798393fdf38e8fbbad";

/** In order: how much has been downloaded, then ready, then what was said each time. */
export type Heard = { part: number } | { ready: true } | { text: string } | { error: string };

const reply = (heard: Heard) => (postMessage as (message: Heard) => void)(heard);
const failed = (error: unknown) => reply({ error: (error as Error).message });

try {
  const { pipeline } = await import(LIBRARY);
  const transcribe: (samples: Float32Array) => Promise<{ text: string }> = await pipeline("automatic-speech-recognition", MODEL, {
    revision: REVISION,
    device: "wasm",
    dtype: "q8",
    progress_callback: (event: { status: string; progress: number }) => event.status === "progress_total" && reply({ part: event.progress / 100 }),
  });
  onmessage = ({ data }: MessageEvent<Float32Array>) => transcribe(data).then(({ text }) => reply({ text: text.trim() }), failed);
  reply({ ready: true });
} catch (error) {
  failed(error);
}
