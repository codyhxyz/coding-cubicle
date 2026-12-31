import { OFFICE, type Mood, type Prompt, type Worker } from "../bridge/types.ts";

/** Most urgent first. */
export const MOODS: Record<Mood, { count: string; state: string; mark: string }> = {
  blocked: { count: "need a decision", state: "Needs your decision", mark: "!" },
  asking: { count: "asking", state: "Needs your answer", mark: "?" },
  finished: { count: "finished", state: "Finished, ready to check", mark: "✓" },
  reading: { count: "just stopped", state: "Reading what they need", mark: "…" },
  working: { count: "working", state: "Nothing needed, still working", mark: "" },
  resting: { count: "resting", state: "Nothing needed from you", mark: "" },
  unknown: { count: "unclear", state: "Can't tell what they need", mark: "~" },
};

export const needsYou = (worker: Worker) => worker.mood === "blocked" || worker.mood === "asking";

/** What's being read right now and will be here in a moment: what they need from you, and their goal if nobody has ever read it. Never true for someone with nothing coming, or once reading failed. */
export const comingOf = ({ mood, digest, digestError, reading, lastPrompt, lastSaid }: Worker) => ({
  needs: reading && (mood === "reading" || mood === "blocked"),
  // Whoever is at work gets a first goal as soon as there's something to read.
  goal: !digest && (reading || (mood === "working" && !digestError && Boolean(lastPrompt || lastSaid))),
});

/** Why their session couldn't be read. Being read again, that's over. */
export const failureOf = ({ digestError, reading }: Worker) => (reading ? null : digestError);

/** What they need from you, in a few words. Everyone has an answer to that, also when it's nothing. */
export function stateOf(worker: Worker) {
  const { mood, prompt, digest, lastPrompt } = worker;
  if (goneQuiet(worker)) return "May be stuck";
  // Without their session read, "nothing" would be a guess. A prompt speaks for itself.
  if (failureOf(worker) && !prompt && mood !== "working" && mood !== "unknown") return "Couldn't read what they need";
  if (mood === "resting" && !lastPrompt && !digest) return "Needs a first task";
  return MOODS[mood].state;
}

export const goalOf = (worker: Worker) =>
  worker.digest?.goal ?? (comingOf(worker).goal ? "Reading their goal…" : worker.digestError ? "Couldn't read their goal" : "No goal yet");

/** Goes beside a goal, wherever goals are listed. */
export const roleTag = ({ role, sectionId }: Worker) =>
  role !== "manager" ? [] : [sectionId === OFFICE ? el("span", { className: "role assistant" }, ASSISTANT) : el("span", { className: "role" }, "Manager")];
/** Runs the entire office, and reports to you. */
export const ASSISTANT = "Assistant manager";

export const typing = () => document.activeElement?.matches("input, textarea") ?? false;

const AWAY = "the office didn't answer. Try again in a moment";
/** Ask the bridge to do something. Throws what went wrong, in words. */
export async function post<Reply = object>(path: string, body: object): Promise<Reply> {
  const response = await fetch(path, { method: "POST", body: body instanceof Blob ? body : JSON.stringify(body) }).catch(() => {
    throw new Error(AWAY);
  });
  // The office itself always answers in JSON. Anything else is from the lock on its door, or from the tunnel when nobody's there.
  if (!response.headers.get("content-type")?.startsWith("application/json")) throw new Error([401, 403].includes(response.status) ? "this browser isn't let in any more. Reload the page" : AWAY);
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
export const audience = (workers: Worker[], { to, crowd }: Speech, inRange: string[]) =>
  workers.filter(({ paneId, prompt }) => (crowd ? inRange.includes(paneId) && !prompt : paneId === to));
export const agents = (count: number) => `${count} agent${count === 1 ? "" : "s"}`;

export function span(since: number) {
  const minutes = Math.round((Date.now() - since) / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} hr`;
  return `${Math.round(minutes / 1440)} days`;
}
export const ago = (since: number) => (Date.now() - since < 60_000 ? "just now" : `${span(since)} ago`);

/** Whether what they've put on their monitor is what's on it now. It has to be seen once. After that it makes way for anything they're doing or need. */
export const onScreen = ({ shown, mood }: Worker) => shown !== null && (!shown.seen || mood === "resting" || mood === "finished");

/** What someone who has stopped wants from you: the one thing to do, what waits for it, and what you have to know. All empty while they're busy. */
export function briefOf(worker: Worker): { ask: string; heldUp: string; facts: string[] } {
  const { mood, prompt, digest, digestError, reading, shown } = worker;
  if (!needsYou(worker) && mood !== "finished") return { ask: "", heldUp: "", facts: [] };
  if (mood === "finished" && shown?.seen === false) return { ask: `Look at “${shown.title}” on their monitor`, heldUp: "", facts: digest?.facts ?? [] };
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

/** What goes with stateOf: the very thing they ask, or the step they're on. That one says so, or "Decide on the eggs" sounds like it's for you. */
export function lineFor(worker: Worker) {
  if (worker.mood !== "working") return briefOf(worker).ask;
  const task = taskOf(worker);
  return task && `Now: ${task}`;
}

/** How long it has been like that, if that matters to you. */
export function waitOf(worker: Worker) {
  if (!worker.since) return "";
  return needsYou(worker) ? `waiting ${span(worker.since)}` : goneQuiet(worker) ? `quiet for ${span(worker.since)}` : "";
}

/** All that's over someone's head once you look at them: how it is with them, and one sentence. That's what they ask of you, or else what they're on. */
export const glanceOf = (worker: Worker) => ({
  state: stateOf(worker),
  wait: waitOf(worker),
  line: briefOf(worker).ask || (worker.digest || comingOf(worker).goal ? goalOf(worker) : ""),
});

/** How far along they are: a little bar for every step. */
export function steps({ digest }: Worker) {
  const tasks = digest?.tasks ?? [];
  return el("span", { className: "steps", title: `${tasks.filter(({ state }) => state === "done").length} of ${tasks.length} steps done` }, ...tasks.map(({ state }) => {
    const step = el("i");
    step.dataset.state = state;
    return step;
  }));
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]) {
  const node: HTMLElementTagNameMap[K] = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

/** The little X in a corner. */
export const cross = (onclick: () => void) => el("button", { className: "close", ariaLabel: "Close", onclick });
