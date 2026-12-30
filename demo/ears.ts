import type { Heard } from "./listen.ts";

/** web/ears.ts for the public site: the page itself turns speech into text, so nothing you say leaves your computer. */
let part: number | null = null;
let listener: Promise<Worker> | null = null;

export const loading = () => part;

export function load() {
  if (listener) return;
  part = 0;
  listener = new Promise<Worker>((done, reject) => {
    const worker = new Worker("/listen.js", { type: "module" });
    const fail = (error: Error) => {
      worker.terminate();
      reject(error);
    };
    worker.onerror = ({ message }) => fail(new Error(message || "speech to text didn't start"));
    worker.onmessage = ({ data }: MessageEvent<Heard>) => {
      if ("error" in data) fail(new Error(data.error));
      else if ("part" in data) part = data.part;
      else done(worker);
    };
  });
  // Whoever is waiting in hear() gets to say what went wrong, and the next try starts over.
  listener.catch(() => (listener = null)).finally(() => (part = null));
}

export async function hear(sound: Blob) {
  load();
  const worker = await listener!;
  const samples = Float32Array.from(new Int16Array(await sound.arrayBuffer(), 44), (s) => s / 0x8000); // 44 bytes of WAV header
  return new Promise<string>((done, fail) => {
    worker.onerror = ({ message }) => fail(new Error(message));
    worker.onmessage = ({ data }: MessageEvent<Heard>) => {
      if ("error" in data) fail(new Error(data.error));
      if ("text" in data) done(data.text);
    };
    worker.postMessage(samples, [samples.buffer]);
  });
}
