import { expect, test } from "bun:test";
import type { Worker } from "../bridge/types.ts";
import { audience } from "./words.ts";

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
