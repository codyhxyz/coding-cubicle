import type { Mood, Worker } from "../bridge/types.ts";

/** Most urgent first; also the order of the queue. */
export const MOODS: Record<Mood, { count: string; state: string; mark: string }> = {
  blocked: { count: "need approval", state: "Waiting for your approval", mark: "!" },
  asking: { count: "asking", state: "Waiting for your answer", mark: "?" },
  finished: { count: "finished", state: "Finished, not looked at yet", mark: "✓" },
  working: { count: "working", state: "Working", mark: "" },
  resting: { count: "resting", state: "Nothing needed from you", mark: "z" },
  unknown: { count: "unclear", state: "herdr can't tell what they're doing", mark: "~" },
};

export const needsYou = (worker: Worker) => worker.mood === "blocked" || worker.mood === "asking";

export const goalOf = (worker: Worker) =>
  worker.digest?.goal ?? (worker.digestError ? "Couldn't read their goal" : worker.lastPrompt ? "Reading their goal…" : "No goal yet");

export const typing = () => document.activeElement?.matches("input, textarea") ?? false;

/** Ask the bridge to do something. Throws what went wrong, in words. */
export async function post<Reply = object>(path: string, body: object): Promise<Reply> {
  const response = await fetch(path, { method: "POST", body: body instanceof Blob ? body : JSON.stringify(body) });
  const reply = await response.json();
  if (reply.error) throw new Error(reply.error);
  return reply;
}

export function span(since: number) {
  const minutes = Math.round((Date.now() - since) / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} hr`;
  return `${Math.round(minutes / 1440)} days`;
}
export const ago = (since: number) => (Date.now() - since < 60_000 ? "just now" : `${span(since)} ago`);

/** A worker that herdr calls working but whose transcript hasn't moved may be stuck, so say so. */
const QUIET_MS = 5 * 60_000;

export function lineFor(worker: Worker) {
  if (worker.mood === "working") return worker.since && Date.now() - worker.since > QUIET_MS ? `Quiet for ${span(worker.since)}` : worker.now;
  if (worker.mood === "blocked") return "Needs your approval in herdr";
  if (worker.mood === "unknown") return "herdr can't tell";
  return worker.mood === "resting" ? "" : (worker.digest?.ask ?? "");
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]) {
  const node: HTMLElementTagNameMap[K] = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}
