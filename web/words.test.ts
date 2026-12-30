import { expect, test } from "bun:test";
import type { Worker } from "../bridge/types.ts";
import { audience, briefOf, lineFor, needsYou, taskOf } from "./words.ts";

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
  expect(lineFor(stopped)).toBe("Reading what they need…");
});

test("someone at a prompt shows its question at once, before their session has been read", () => {
  const stuck = { ...worker("frog", { text: "rm -r old\nRun it?", options: [] }), mood: "blocked", reading: true, digest } as unknown as Worker;
  expect(needsYou(stuck)).toBe(true);
  expect(briefOf(stuck)).toEqual({ ask: "Run it?", heldUp: "", facts: [] });
});

test("someone at work shows the latest step they've got to", () => {
  const steps = (...states: string[]) => ({ ...worker("cat"), mood: "working", since: Date.now(), digest: { ...digest, tasks: states.map((state, i) => ({ text: `Step ${i + 1}`, state })) } }) as unknown as Worker;
  expect(lineFor(steps("done", "doing", "todo"))).toBe("Step 2");
  expect(lineFor(steps("doing", "doing", "todo"))).toBe("Step 2");
  expect(lineFor(steps("done", "done", "todo"))).toBe("Step 2");
  expect(taskOf(steps())).toBe("");
});
