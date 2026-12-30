import { expect, test } from "bun:test";
import type { Mood, Town, Worker } from "../bridge/types.ts";
import { lineUp, needing } from "./people.ts";

const now = Date.now();
const worker = (paneId: string, mood: Mood, minutes = 0, desk = 0) => ({ paneId, mood, since: now - minutes * 60_000, area: 0, desk }) as Worker;
const names = (workers: Worker[]) => workers.map(({ paneId }) => paneId);

test("everyone is on the sheet exactly once, whatever they're up to", () => {
  const moods: Mood[] = ["blocked", "asking", "finished", "reading", "working", "resting", "unknown"];
  const workers = [...moods.map((mood) => worker(mood, mood)), worker("quiet", "working", 9)];
  const sheet = Object.values(lineUp({ workers } as Town)).flat();
  expect(names(sheet).sort()).toEqual(names(workers).sort());
});

test("whoever has waited longest comes first, and the rest stay in the order they sit in", () => {
  const { needing, working } = lineUp({ workers: [worker("b", "asking", 2), worker("a", "blocked", 9), worker("d", "working", 1, 4), worker("c", "working", 0, 2)] } as Town);
  expect([names(needing), names(working)]).toEqual([["a", "b"], ["c", "d"]]);
});

test("how many need you", () => {
  expect([needing(1), needing(2), needing(1, "more ")]).toEqual(["1 needs you", "2 need you", "1 more needs you"]);
});
