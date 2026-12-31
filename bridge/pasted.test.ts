import { expect, test } from "bun:test";
import { mkdtemp, readdir, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { illustrated } from "./aloud.ts";
import { Pasted } from "./pasted.ts";

test("a picture is kept for a week, and only by a name it was given here", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pasted-"));
  const pasted = new Pasted(dir);
  const { id } = await pasted.keep(new Blob(["one"], { type: "image/png" }));
  expect(pasted.paths([id])).toEqual([join(dir, id)]);
  expect(await Bun.file(join(dir, id)).text()).toBe("one");
  expect(() => pasted.paths(["../key"])).toThrow();
  expect(pasted.keep(new Blob(["<svg/>"], { type: "image/svg+xml" }))).rejects.toThrow("PNG");

  const old = new Date(Date.now() - 8 * 24 * 3600_000);
  await utimes(join(dir, id), old, old);
  const next = await pasted.keep(new Blob(["two"], { type: "image/jpeg" }));
  expect(await readdir(dir)).toEqual([next.id]);
  await rm(dir, { recursive: true });
});

test("every picture has its own line, also without words", () => {
  expect(illustrated("Look", ["/a.png", "/b.png"])).toBe("Look\n/a.png\n/b.png");
  expect(illustrated("", ["/a.png"])).toBe("/a.png");
});
