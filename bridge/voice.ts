import { mkdir, rename } from "node:fs/promises";
import { join } from "node:path";

/** Speech to text on this machine, with whisper.cpp. Recordings are only ever in memory. `bun run voice` gets the two models. */

const MODELS = join(import.meta.dir, "../data/models");
const SPEECH = {
  file: join(MODELS, "ggml-large-v3-turbo-q5_0.bin"),
  url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-large-v3-turbo-q5_0.bin",
  sha256: "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2",
};
/** Finds the talking. Without it, whisper turns silence into "Okay.", which is an answer. */
const TALKING = {
  file: join(MODELS, "ggml-silero-v5.1.2.bin"),
  url: "https://huggingface.co/ggml-org/whisper-vad/resolve/9ffd54a1e1ee413ddf265af9913beaf518d1639b/ggml-silero-v5.1.2.bin",
  sha256: "29940d98d42b91fbd05ce489f3ecf7c72f0a42f027e4875919a28fb4c04ea2cf",
};
/** Whisper spells the way its prompt does. */
const HINT = "A developer is talking to a coding agent about TypeScript, Bun, React, git and pull requests.";

/** What was said in a 16 kHz WAV, or "" if nobody spoke. */
export async function transcribe(wav: ArrayBuffer): Promise<string> {
  if (!Bun.which("whisper-cli")) throw new Error("voice needs whisper.cpp: brew install whisper-cpp");
  for (const { file } of [SPEECH, TALKING]) if (!(await Bun.file(file).exists())) throw new Error("voice isn't set up yet: bun run voice");
  const child = Bun.spawn(
    [
      "whisper-cli", "--model", SPEECH.file, "--vad", "--vad-model", TALKING.file,
      "--language", "en", "--prompt", HINT, "--suppress-nst", "--no-timestamps", "--no-prints",
      "--file", "-", "--output-file", "unused", // or it takes stdout for a file and prints nothing
    ],
    { stdin: new Blob([wav]), stdout: "pipe", stderr: "pipe", timeout: 60_000 },
  );
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  if (code !== 0) throw new Error(err.trim().split("\n").at(-1) || `whisper-cli exited with ${code}`);
  return out.trim().replace(/\s*\n\s*/g, " ");
}

async function download({ file, url, sha256 }: typeof SPEECH) {
  if (await Bun.file(file).exists()) return console.log(`Already here: ${file}`);
  console.log(`Downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const part = `${file}.part`;
  await Bun.write(part, response);
  const hash = new Bun.CryptoHasher("sha256");
  for await (const chunk of Bun.file(part).stream()) hash.update(chunk);
  if (hash.digest("hex") !== sha256) throw new Error(`${part} isn't the file it should be`);
  await rename(part, file);
}

if (import.meta.main) {
  await mkdir(MODELS, { recursive: true });
  await Promise.all([SPEECH, TALKING].map(download));
  console.log(Bun.which("whisper-cli") ? "Ready. Hold V in the office to talk." : "One more thing: brew install whisper-cpp");
}
