import { expect, test } from "bun:test";
import type { Worker } from "../bridge/types.ts";
import { audience, briefOf, comingOf, failureOf, glanceOf, goalOf, lineFor, needsYou, post, stateOf, taskOf, waitOf } from "./words.ts";

const worker = (paneId: string, prompt: object | null = null) => ({ paneId, prompt }) as Worker;
const everyone = [worker("cat"), worker("dog"), worker("frog", { text: "Run it?", options: [] }), worker("bear")];
const names = (list: Worker[]) => list.map((w) => w.paneId);

test("one agent hears you, however far you've walked", () => {
  expect(names(audience(everyone, { to: "bear", crowd: false }, ["cat"]))).toEqual(["bear"]);
});

test("everyone in range hears you, except whoever is at a prompt", () => {
  expect(names(audience(everyone, { to: "bear", crowd: true }, ["cat", "dog", "frog"]))).toEqual(["cat", "dog"]);
});

test("one agent at a prompt still hears you, because that may be the answer", () => {
  expect(names(audience(everyone, { to: "frog", crowd: false }, []))).toEqual(["frog"]);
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

test("a placeholder only shows for what is really on its way", () => {
  const is = (facts: object) => comingOf({ ...worker("cat"), digest: null, digestError: null, reading: false, lastPrompt: "Go", lastSaid: "", ...facts } as unknown as Worker);
  const [nothing, needs, goal, both] = [{ needs: false, goal: false }, { needs: true, goal: false }, { needs: false, goal: true }, { needs: true, goal: true }];
  expect(is({ mood: "reading", reading: true, digest })).toEqual(needs);
  expect(is({ mood: "reading", reading: true })).toEqual(both);
  expect(is({ mood: "blocked", reading: true, digest })).toEqual(needs);
  expect(is({ mood: "blocked", digest })).toEqual(nothing);
  expect(is({ mood: "working" })).toEqual(goal);
  expect(is({ mood: "working", digest })).toEqual(nothing);
  expect(is({ mood: "working", digestError: "Haiku is down" })).toEqual(nothing);
  expect(is({ mood: "resting", digest })).toEqual(nothing);
  expect(is({ mood: "resting", digestError: "Haiku is down" })).toEqual(nothing);
  expect(is({ mood: "resting", lastPrompt: "" })).toEqual(nothing); // hired a moment ago
  expect(is({ mood: "working", lastPrompt: "" })).toEqual(nothing); // nothing to read yet
  expect(is({ mood: "unknown", digest, reading: true })).toEqual(nothing);
});

test("being read again after it failed isn't a failure any more", () => {
  const again = { ...worker("cat"), mood: "reading", digest: null, digestError: "Haiku is down", reading: true, lastPrompt: "Go" } as unknown as Worker;
  expect([stateOf(again), goalOf(again), failureOf(again)]).toEqual(["Reading what they need", "Reading their goal…", null]);
  const failed = { ...again, mood: "resting", reading: false } as Worker;
  expect([stateOf(failed), goalOf(failed), failureOf(failed)]).toEqual(["Couldn't read what they need", "Couldn't read their goal", "Haiku is down"]);
});

test("a web page where the office's answer should be is told in plain words, and the office's own reason comes through", async () => {
  const page = (status: number) => new Response("<!DOCTYPE html>", { status, headers: { "content-type": "text/html" } });
  using server = Bun.serve({
    port: 0,
    routes: {
      "/tunnel": page(502),
      "/door": page(401),
      "/full": Response.json({ error: "There's a manager there already" }, { status: 500 }),
      "/fine": Response.json({ paneId: "cat" }),
    },
  });
  const why = (path: string) => post(server.url.origin + path, {}).then(() => "", (error: Error) => error.message);
  expect(await why("/tunnel")).toBe("the office didn't answer. Try again in a moment");
  expect(await why("/door")).toBe("this browser isn't let in any more. Reload the page");
  expect(await why("/full")).toBe("There's a manager there already");
  expect(await post(`${server.url.origin}/fine`, {})).toEqual({ paneId: "cat" });
});

test("a look at someone gives one sentence: what they ask of you, or else what they're on", () => {
  const line = (facts: object) => glanceOf({ ...worker("cat"), digestError: null, reading: false, shown: null, since: null, lastPrompt: "Go", lastSaid: "", digest: { ...digest, tasks: [{ text: "Step 1", state: "doing" }] }, ...facts } as unknown as Worker).line;
  expect(line({ mood: "finished" })).toBe("An old question");
  expect(line({ mood: "asking" })).toBe("An old question");
  expect(line({ mood: "working" })).toBe("Ship it");
  expect(line({ mood: "resting" })).toBe("Ship it");
  expect(line({ mood: "resting", digest: null, lastPrompt: "" })).toBe(""); // "Needs a first task" says it all
});
