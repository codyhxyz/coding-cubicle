import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HerdrAgent } from "./herdr.ts";
import { Looked } from "./looked.ts";

const agent = (pane_id: string, completion_seq?: number) => ({ pane_id, agent_status: completion_seq ? "done" : "working", completion_seq }) as HerdrAgent;

test("what you've looked at stays looked at, until they finish something else", async () => {
  const dir = await mkdtemp(join(tmpdir(), "looked-"));
  const path = join(dir, "looked.json");
  const looked = await Looked.open(path);
  await looked.note("a", [agent("a", 7), agent("b", 8), agent("c")]);
  expect([agent("a", 7), agent("a", 9), agent("a"), agent("b", 8), agent("c")].map(looked.at)).toEqual([true, false, false, false, false]);

  const later = await Looked.open(path);
  await later.note("b", [agent("a", 7), agent("b", 8)]);
  expect([agent("a", 7), agent("b", 8)].map(later.at)).toEqual([true, true]);
  await later.note("b", [agent("b", 8)]);
  expect(later.at(agent("a", 7))).toBe(false);
  await rm(dir, { recursive: true });
});
