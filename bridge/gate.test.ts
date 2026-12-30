import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openGate } from "./gate.ts";

const HOST = "office.example";
const got: { path: string; host: string | null; origin: string | null; cookie: string | null; body: string }[] = [];
let folder: string, door: Awaited<ReturnType<typeof openGate>>, office: Bun.Server<undefined>, cookie: string;

/** As the tunnel would bring it. */
const ask = (path: string, { method = "GET", body, ...headers }: Record<string, string> = {}) =>
  fetch(`http://127.0.0.1:${door.gate.port}${path}`, { method, body, headers: { host: HOST, ...headers } });
const codeOf = (link: string) => link.split("#")[1]!;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "gate-"));
  office = Bun.serve({
    port: 0,
    async fetch(request, server) {
      const { headers } = request;
      if (headers.get("upgrade") && server.upgrade(request)) return;
      got.push({ path: new URL(request.url).pathname, host: headers.get("host"), origin: headers.get("origin"), cookie: headers.get("cookie"), body: await request.text() });
      return new Response("the office");
    },
    websocket: { message: (ws, message) => void ws.send(`heard ${message}`) },
  });
  door = await openGate({ host: HOST, port: 0, office: office.port!, keyFile: join(folder, "key") });
  const entered = await ask("/enter", { method: "POST", body: codeOf(door.invite()), origin: `https://${HOST}` });
  cookie = entered.headers.get("set-cookie")!.split(";")[0]!;
});
afterAll(async () => {
  await Promise.all([office.stop(true), door.gate.stop(true), rm(folder, { recursive: true })]);
});

test("nothing reaches the office without the key", async () => {
  got.length = 0;
  for (const path of ["/", "/events", "/vitals", "/_bun/client/index.js", "/enter", "/invite", "//events", "/enter/../events"]) {
    for (const headers of [{}, { cookie: "__Host-office=guess" }, { cookie: "__Host-office=" }, { origin: `https://${HOST}` }] as Record<string, string>[]) {
      expect((await ask(path, headers)).headers.get("content-type")).toStartWith("text/html"); // the door, not the office
    }
  }
  for (const path of ["/tell", "/hire", "/fire", "/invite"]) {
    expect((await ask(path, { method: "POST", body: "{}", origin: `https://${HOST}` })).status).toBe(401);
  }
  expect((await ask("/_bun/hmr", { upgrade: "websocket", connection: "upgrade" })).status).toBe(401);
  expect(got).toEqual([]);
});

test("only a fresh code from the office opens it", async () => {
  for (const body of ["", "guess", codeOf(door.invite()) + "x"]) {
    const refused = await ask("/enter", { method: "POST", body, origin: `https://${HOST}` });
    expect([refused.status, refused.headers.get("set-cookie")]).toEqual([403, null]);
  }
  expect((await stat(join(folder, "key"))).mode & 0o777).toBe(0o600);
});

test("with the key you're in, and the office never sees it", async () => {
  got.length = 0;
  expect(await (await ask("/events", { cookie })).text()).toBe("the office");
  await ask("/tell", { cookie, method: "POST", body: "hello", origin: `https://${HOST}` });
  const home = `localhost:${office.port}`;
  expect(got).toEqual([
    { path: "/events", host: home, origin: null, cookie: null, body: "" },
    { path: "/tell", host: home, origin: `http://${home}`, cookie: null, body: "hello" },
  ]);
});

test("another site can't use your key, and another name isn't let in", async () => {
  got.length = 0;
  for (const headers of [{ origin: "https://evil.example" }, { origin: "null" }, {}] as Record<string, string>[]) {
    expect((await ask("/tell", { cookie, method: "POST", body: "{}", ...headers })).status).toBe(403);
  }
  expect((await ask("/events", { cookie, origin: "https://evil.example" })).status).toBe(403);
  expect((await ask("/events", { cookie, host: `localhost:${office.port}` })).status).toBe(403);
  expect(got).toEqual([]);
});

test("the key never travels in the open", async () => {
  const sent = await fetch(`http://127.0.0.1:${door.gate.port}/?a=1`, { redirect: "manual", headers: { host: HOST, cookie, "x-forwarded-proto": "http" } });
  expect([sent.status, sent.headers.get("location")]).toEqual([301, `https://${HOST}/?a=1`]);
});

test("live updates of the page itself get through too", async () => {
  const socket = new WebSocket(`ws://127.0.0.1:${door.gate.port}/_bun/hmr`, { headers: { host: HOST, cookie, origin: `https://${HOST}` } } as object as string[]);
  const reply = new Promise((done) => (socket.onmessage = ({ data }) => done(data)));
  socket.onopen = () => socket.send("hi");
  expect(await reply).toBe("heard hi");
  socket.close();
});
