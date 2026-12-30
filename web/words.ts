import { OFFICE, type Mood, type Prompt, type Worker } from "../bridge/types.ts";

/** Most urgent first; also the order of the queue. */
export const MOODS: Record<Mood, { count: string; state: string; mark: string }> = {
  blocked: { count: "need a decision", state: "Waiting for your decision", mark: "!" },
  asking: { count: "asking", state: "Waiting for your answer", mark: "?" },
  finished: { count: "finished", state: "Finished, not looked at yet", mark: "✓" },
  reading: { count: "just stopped", state: "Reading what they need", mark: "…" },
  working: { count: "working", state: "Working", mark: "" },
  resting: { count: "resting", state: "Nothing needed from you", mark: "z" },
  unknown: { count: "unclear", state: "herdr can't tell what they're doing", mark: "~" },
};

export const needsYou = (worker: Worker) => worker.mood === "blocked" || worker.mood === "asking";

export const stateOf = ({ mood, lastPrompt }: Worker) => (mood === "resting" && !lastPrompt ? "Waiting for their first task" : MOODS[mood].state);

export const goalOf = (worker: Worker) =>
  worker.digest?.goal ?? (worker.digestError ? "Couldn't read their goal" : worker.lastPrompt ? "Reading their goal…" : "No goal yet");

/** Goes beside a goal, wherever goals are listed. */
export const roleTag = ({ role, sectionId }: Worker) =>
  role !== "manager" ? [] : [sectionId === OFFICE ? el("span", { className: "role assistant" }, ASSISTANT) : el("span", { className: "role" }, "Manager")];
/** Runs the entire office, and reports to you. */
export const ASSISTANT = "Assistant manager";

export const typing = () => document.activeElement?.matches("input, textarea") ?? false;

/** Ask the bridge to do something. Throws what went wrong, in words. */
export async function post<Reply = object>(path: string, body: object): Promise<Reply> {
  const response = await fetch(path, { method: "POST", body: body instanceof Blob ? body : JSON.stringify(body) });
  const reply = await response.json();
  if (reply.error) throw new Error(reply.error);
  return reply;
}

/** Where your words go: into the answer they're waiting for, if it takes your own words. */
export const own = (prompt: Prompt | null) => prompt?.options.find((option) => option.typed);
export const letter = (paneId: string, prompt: Prompt | null, text: string): [path: string, body: object] => {
  const option = own(prompt);
  return option ? ["/answer", { paneId, text: prompt!.text, label: option.label, typed: text }] : ["/tell", { paneId, text }];
};

type Speech = { to: string; crowd: boolean };
/** Who gets what you say out loud. In a crowd, whoever is at a prompt is left out: what you tell everyone isn't an answer to it. */
export function audience(workers: Worker[], { to, crowd }: Speech, inRange: string[]) {
  const near = workers.filter(({ paneId }) => (crowd ? inRange.includes(paneId) : paneId === to));
  return { hears: near.filter((w) => !crowd || !w.prompt), busy: near.filter((w) => crowd && w.prompt) };
}
export const agents = (count: number) => `${count} agent${count === 1 ? "" : "s"}`;

export function span(since: number) {
  const minutes = Math.round((Date.now() - since) / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} hr`;
  return `${Math.round(minutes / 1440)} days`;
}
export const ago = (since: number) => (Date.now() - since < 60_000 ? "just now" : `${span(since)} ago`);

/** What someone who has stopped wants from you: the one thing to do, what waits for it, and what you have to know. All empty while they're busy. */
export function briefOf(worker: Worker): { ask: string; heldUp: string; facts: string[] } {
  const { mood, prompt, digest, digestError, reading } = worker;
  if (!needsYou(worker) && mood !== "finished") return { ask: "", heldUp: "", facts: [] };
  // Terminals end with the question itself. It's all there is until their session has been read, and for good if it can't be.
  const question = prompt?.text.split("\n").at(-1) ?? "";
  if (!digest || digestError || reading) return { ask: question, heldUp: "", facts: [] };
  return { ask: digest.ask || question, heldUp: digest.heldUp, facts: digest.facts };
}

/** A worker that herdr calls working but whose transcript hasn't moved may be stuck, so say so. */
const QUIET_MS = 5 * 60_000;

export const goneQuiet = ({ mood, since }: Worker) => mood === "working" && since !== null && Date.now() - since > QUIET_MS;

/** The step they've got to, as their monitor has it: the job they're on, not the tool they happen to be using. */
export const taskOf = ({ digest }: Worker) => digest?.tasks.findLast(({ state }) => state !== "todo")?.text ?? "";

export function lineFor(worker: Worker) {
  if (worker.mood === "working") return goneQuiet(worker) ? `Quiet for ${span(worker.since!)}` : taskOf(worker);
  if (worker.mood === "reading") return `${MOODS.reading.state}…`;
  return worker.mood === "unknown" ? "herdr can't tell" : briefOf(worker).ask;
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]) {
  const node: HTMLElementTagNameMap[K] = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}
