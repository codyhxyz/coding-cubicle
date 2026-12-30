import { expect, test } from "bun:test";
import type { Worker } from "../bridge/types.ts";
import { audience, briefOf, lineFor, needsYou, stateOf, taskOf, waitOf } from "./words.ts";

const worker = (paneId: string, prompt: object | null = null) => ({ paneId, prompt }) as Worker;
const everyone = [worker("cat"), worker("dog"), worker("frog", { text: "Run it?", options: [] }), worker("bear")];
const names = (list: Worker[]) => list.map((w) => w.paneId);

test("one agent hears you, however far you've walked", () => {
  const { hears, busy } = audience(everyone, { to: "bear", crowd: false }, ["cat"]);
  expect([names(hears), busy]).toEqual([["bear"], []]);
});

test("everyone in range hears you, except whoever is at a prompt", () => {
  const { hears, busy } = audience(everyone, { to: "bear", crowd: true }, ["cat", "dog", "frog"]);
  expect([names(hears), names(busy)]).toEqual([["cat", "dog"], ["frog"]]);
});

test("one agent at a prompt still hears you, because that may be the answer", () => {
  expect(names(audience(everyone, { to: "frog", crowd: false }, []).hears)).toEqual(["frog"]);
});

const digest = { goal: "Ship it", needs: "answer", ask: "An old question", heldUp: "A page", facts: ["An old fact"], tasks: [] };

test("someone who just stopped doesn't count as needing you, and doesn't repeat an old question", () => {
  const stopped = { ...worker("cat"), mood: "reading", reading: true, digest } as unknown as Worker;
  expect(needsYou(stopped)).toBe(false);
  expect(briefOf(stopped).ask).toBe("");
  expect(lineFor(stopped)).toBe("");
  expect(stateOf(stopped)).toBe("Reading what they need");
});

test("someone at a prompt shows its question at once, before their session has been read", () => {
  const stuck = { ...worker("frog", { text: "rm -r old\nRun it?", options: [] }), mood: "blocked", reading: true, digest } as unknown as Worker;
  expect(needsYou(stuck)).toBe(true);
  expect(briefOf(stuck)).toEqual({ ask: "Run it?", heldUp: "", facts: [] });
});

test("someone at work shows the latest step they've got to", () => {
  const steps = (...states: string[]) => ({ ...worker("cat"), mood: "working", since: Date.now(), digest: { ...digest, tasks: states.map((state, i) => ({ text: `Step ${i + 1}`, state })) } }) as unknown as Worker;
  expect(lineFor(steps("done", "doing", "todo"))).toBe("Now: Step 2");
  expect(lineFor(steps("doing", "doing", "todo"))).toBe("Now: Step 2");
  expect(lineFor(steps("done", "done", "todo"))).toBe("Now: Step 2");
  expect(taskOf(steps())).toBe("");
});

test("everyone says what they need from you, also when it's nothing", () => {
  const says = (facts: object) => stateOf({ ...worker("cat"), digest, lastPrompt: "Go", since: Date.now(), ...facts } as unknown as Worker);
  expect(says({ mood: "blocked" })).toBe("Needs your decision");
  expect(says({ mood: "asking" })).toBe("Needs your answer");
  expect(says({ mood: "finished" })).toBe("Finished, ready to check");
  expect(says({ mood: "working" })).toBe("Nothing needed, still working");
  expect(says({ mood: "resting" })).toBe("Nothing needed from you");
  expect(says({ mood: "resting", digest: null, lastPrompt: "" })).toBe("Needs a first task");
  expect(says({ mood: "unknown" })).toBe("Can't tell what they need");
});

test("nobody claims to need nothing when that isn't known", () => {
  const quiet = { ...worker("cat"), mood: "working", digest, since: Date.now() - 8 * 60_000 } as unknown as Worker;
  expect([stateOf(quiet), waitOf(quiet)]).toEqual(["May be stuck", "quiet for 8 min"]);
  const unread = { ...worker("dog"), mood: "resting", digest, digestError: "Haiku is down", lastPrompt: "Go" } as unknown as Worker;
  expect(stateOf(unread)).toBe("Couldn't read what they need");
  expect(stateOf({ ...unread, mood: "blocked", prompt: { text: "Run it?", options: [] } })).toBe("Needs your decision");
});
