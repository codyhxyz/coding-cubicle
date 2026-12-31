import { createHash, timingSafeEqual } from "node:crypto";
import { writeFile } from "node:fs/promises";

/**
 * Your office at an address of its own, for a tunnel to bring people to. Whoever gets through can type into every agent,
 * so nothing at all gets through without the key, and only the office itself hands that out.
 */
const COOKIE = "__Host-office";
const YEAR_S = 365 * 24 * 60 * 60;
const INVITE_MS = 10 * 60_000;

const secret = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
const digest = (text: string) => createHash("sha256").update(text).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

type Line = { path: string; office?: WebSocket; early: (string | Buffer<ArrayBuffer>)[] };

/** `keyFile` keeps browsers let in across restarts. Delete it to lock everyone out. */
export async function openGate({ host, port, office, keyFile }: { host: string; port: number; office: number; keyFile: string }) {
  if (!(await Bun.file(keyFile).exists())) await writeFile(keyFile, secret(), { mode: 0o600 });
  const key = await Bun.file(keyFile).text();
  const invites = new Map<string, number>();
  const home = `http://localhost:${office}`;

  const knows = (request: Request) => same(new Bun.CookieMap(request.headers.get("cookie") ?? "").get(COOKIE) ?? "", key);

  async function enter(request: Request) {
    const code = await request.text();
    if ((invites.get(code) ?? 0) < Date.now()) return new Response("Expired", { status: 403 });
    return new Response(null, { status: 204, headers: { "set-cookie": `${COOKIE}=${key}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${YEAR_S}` } });
  }

  const gate = Bun.serve<Line>({
    hostname: "127.0.0.1",
    port,
    development: false, // or a mistake in here is shown as a page with the code around it
    idleTimeout: 0,
    async fetch(request, server) {
      const { pathname, search } = new URL(request.url);
      const origin = request.headers.get("origin");
      if (request.headers.get("host") !== host || (origin ? origin !== `https://${host}` : request.method !== "GET")) return new Response("Forbidden", { status: 403 });
      if (request.headers.get("x-forwarded-proto") === "http") return Response.redirect(`https://${host}${pathname}${search}`, 301);
      if (pathname === "/enter" && request.method === "POST") return enter(request);
      if (pathname === "/enter" || !knows(request)) {
        return new Response(door(home), { status: pathname === "/enter" ? 200 : 401, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
      }
      if (request.headers.get("upgrade") === "websocket") {
        return server.upgrade(request, { data: { path: pathname + search, early: [] } }) ? undefined : new Response("Expected a WebSocket", { status: 400 });
      }
      const headers = new Headers(request.headers);
      headers.delete("cookie");
      headers.set("host", `localhost:${office}`);
      if (origin) headers.set("origin", home);
      const reply = await fetch(home + pathname + search, { method: request.method, headers, body: request.body, signal: request.signal, redirect: "manual", decompress: false });
      // The tunnel's owner may keep copies of scripts and pictures otherwise, and give them to anyone.
      if (reply.headers.get("cache-control") !== "no-store") reply.headers.set("cache-control", "private, no-cache");
      return reply;
    },
    websocket: {
      open(line) {
        const { path, early } = line.data;
        const inside = (line.data.office = new WebSocket(`ws://localhost:${office}${path}`, { headers: { origin: home } } as object as string[])); // Bun takes headers, the DOM's types don't
        inside.binaryType = "arraybuffer";
        inside.onopen = () => early.splice(0).forEach((message) => inside.send(message));
        inside.onmessage = ({ data }) => line.send(data);
        inside.onclose = () => line.close();
      },
      message({ data: { office, early } }, message) {
        if (office!.readyState === WebSocket.OPEN) office!.send(message);
        else early.push(message);
      },
      close: ({ data }) => data.office?.close(),
    },
  });

  return {
    gate,
    /** A link that lets a browser in. The code sits behind the #, so it's never in a request anyone could log. */
    invite() {
      const code = secret();
      for (const [old, until] of invites) if (until < Date.now()) invites.delete(old);
      invites.set(code, Date.now() + INVITE_MS);
      return `https://${host}/enter#${code}`;
    },
  };
}

const door = (home: string) => `<!doctype html>
<html lang="en">
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Coding Cubicle</title>
<style>
  body { display: grid; place-content: center; box-sizing: border-box; min-height: 100vh; margin: 0; padding: 24px; background: #e4ebe8; color: #17302f; font: 500 17px/1.45 system-ui, sans-serif; text-align: center; }
  h1 { margin: 0 0 14px; font-size: 28px; }
  p { max-width: 420px; margin: 0 auto 12px; }
  a { display: inline-block; padding: 11px 18px 12px; border-radius: 6px; background: #17302f; color: #fff; font-weight: 650; text-decoration: none; }
</style>
<h1>This office is private</h1>
<p><a href="${home}/enter">Let this browser in</a></p>
<p id="else">That works on the Mac the office runs on. For another device, open Settings in the office and copy a link.</p>
<script>
  const code = location.hash.slice(1);
  if (code) fetch("/enter", { method: "POST", body: code }).then(({ ok }) => {
    if (ok) location.replace("/");
    else document.getElementById("else").textContent = "That link has expired. Get a new one from Settings in the office.";
  });
</script>
</html>
`;
