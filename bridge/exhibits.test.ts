import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Exhibits } from "./exhibits.ts";

let dir = "", exhibits: Exhibits, office: ReturnType<typeof Bun.serve>;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "exhibits-"));
  exhibits = await Exhibits.open(join(dir, "shown"));
  office = Bun.serve({ port: 0, routes: { "/shown/:id": (request) => exhibits.reply(request.params.id) } });
  await Bun.write(join(dir, "page.html"), "<h1>Hello</h1>");
  await Bun.write(join(dir, "dot.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
});
afterAll(async () => {
  await office.stop(true);
  await rm(dir, { recursive: true });
});
const put = (paneId: string, file: string) => exhibits.put(paneId, join(dir, file), "A thing", office.url.origin);

test("a page gets its picture taken, and never gets to be a page of the office", async () => {
  await put("a", "page.html");
  const { id, ...shown } = exhibits.of("a")!;
  expect(shown).toEqual({ title: "A thing", kind: "page", seen: false });
  const page = await exhibits.reply(id);
  expect(page.headers.get("content-security-policy")).toMatch(/^sandbox /);
  expect(page.headers.get("content-security-policy")).not.toContain("same-origin");
  expect(await page.text()).toStartWith("<h1>Hello</h1>");
  expect((await (await exhibits.reply(id, true)).bytes()).slice(1, 4)).toEqual(new TextEncoder().encode("PNG"));
});

test("it's kept until they show something else or leave, also over a restart", async () => {
  await exhibits.see(exhibits.of("a")!.id);
  expect((await Exhibits.open(join(dir, "shown"))).of("a")!.seen).toBe(true);
  const { id } = exhibits.of("a")!;
  await put("a", "dot.png");
  expect(exhibits.of("a")).toMatchObject({ kind: "picture", seen: false });
  expect((await exhibits.reply(id)).status).toBe(404);
  await exhibits.keep(["b"]);
  expect(exhibits.of("a")).toBeNull();
  expect(await readdir(join(dir, "shown"))).toEqual(["index.json"]);
});

test("it has to be something a monitor can show, and be there", async () => {
  expect(put("a", "notes.docx")).rejects.toThrow("Only a .html page or a picture");
  expect(put("a", "gone.png")).rejects.toThrow("There's no file");
});
