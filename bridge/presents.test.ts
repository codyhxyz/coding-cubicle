import { expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Presents } from "./presents.ts";

test("a present stays open until there's something new in it, also when the office restarts", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "presents-")), "presents.json");
  const presents = await Presents.open(path);
  expect(presents.unwrapped("p1", "Done.")).toBe(false);

  await presents.unwrap("p1", "Done.");
  await presents.keep(["p1"]);
  expect((await Presents.open(path)).unwrapped("p1", "Done.")).toBe(true);
  expect(presents.unwrapped("p1", "Done, and tested.")).toBe(false);

  await presents.keep([]); // back at work, and then the same words again
  expect((await Presents.open(path)).unwrapped("p1", "Done.")).toBe(false);
});
