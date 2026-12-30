import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import page from "../web/index.html";
import { writeDigest } from "./digest.ts";
import { herdr, snapshot, type HerdrAgent } from "./herdr.ts";
import { Seating } from "./seating.ts";
import { Transcript } from "./transcript.ts";
import { transcribe } from "./voice.ts";
import type { Digest, Mood, Town, Worker } from "./types.ts";

const PORT = Number(process.env.PORT ?? 4747);
const HOSTS = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
const TICK_MS = 1000;
/** A working agent talks constantly; refresh its sign at most this often. */
const WORKING_REFRESH_MS = 2 * 60_000;
const DIGESTS_AT_ONCE = 4;

const DATA = join(import.meta.dir, "../data");
const SEATING_FILE = join(DATA, "seating.json");
const DIGEST_FILE = join(DATA, "digests.json");

type Desk = {
  transcript: Transcript;
  digest: Digest | null;
  digestKey: string;
  digestError: string | null;
  digestAt: number;
  busy: boolean;
};

await mkdir(DATA, { recursive: true });
const load = async (path: string) => ((await Bun.file(path).exists()) ? Bun.file(path).json() : {});
const savedSeating = await load(SEATING_FILE);
const seating = new Seating(savedSeating.homes, savedSeating.seats);
const savedDigests: Record<string, { key: string; digest: Digest }> = await load(DIGEST_FILE);

const desks = new Map<string, Desk>();
const listeners = new Set<ReadableStreamDefaultController<string>>();
let latest = "";
let digestsRunning = 0;

async function deskFor(session: NonNullable<HerdrAgent["agent_session"]>): Promise<Desk | null> {
  const known = desks.get(session.value);
  if (known) return known;
  const transcript = await Transcript.find(session);
  if (!transcript) return null; // a session has no file until its first message
  const saved = savedDigests[session.value];
  const desk: Desk = {
    transcript,
    digest: saved?.digest ?? null,
    digestKey: saved?.key ?? "",
    digestError: null,
    digestAt: 0,
    busy: false,
  };
  desks.set(session.value, desk);
  return desk;
}

function refreshDigest(desk: Desk, agent: HerdrAgent) {
  const { turns, recap } = desk.transcript;
  if (!turns.length || desk.busy || digestsRunning >= DIGESTS_AT_ONCE) return;
  const working = agent.agent_status === "working";
  const key = String(Bun.hash(JSON.stringify([working, turns])));
  if (key === desk.digestKey) return;
  const youJustSpoke = turns.at(-1)!.who === "user";
  if (working && desk.digest && !youJustSpoke && Date.now() - desk.digestAt < WORKING_REFRESH_MS) return;

  desk.busy = true;
  digestsRunning++;
  writeDigest({ title: agent.terminal_title_stripped ?? "", recap, turns, working })
    .then(async (digest) => {
      desk.digest = digest;
      desk.digestError = null;
      savedDigests[agent.agent_session!.value] = { key, digest };
      await Bun.write(DIGEST_FILE, JSON.stringify(savedDigests, null, 1));
    })
    .catch((error: Error) => {
      desk.digestError = error.message;
      console.error(`Goal for ${agent.pane_id} failed: ${error.message}`);
    })
    .finally(() => {
      desk.digestKey = key;
      desk.digestAt = Date.now();
      desk.busy = false;
      digestsRunning--;
    });
}

function moodOf(status: HerdrAgent["agent_status"], digest: Digest | null): Mood {
  if (status === "blocked" || status === "working" || status === "unknown") return status;
  if (digest?.needs === "answer") return "asking";
  if (status === "done" && digest?.needs !== "nothing") return "finished";
  return "resting";
}

async function workerFor(agent: HerdrAgent): Promise<Worker> {
  const seat = seating.seats[agent.pane_id]!;
  const desk = agent.agent_session ? await deskFor(agent.agent_session) : null;
  const transcript = desk?.transcript;
  await transcript?.poll();
  if (desk) refreshDigest(desk, agent);
  const working = agent.agent_status === "working";
  return {
    paneId: agent.pane_id,
    sectionId: agent.workspace_id,
    area: seat.area,
    desk: seat.desk,
    look: seat.look,
    agent: agent.agent,
    mood: moodOf(agent.agent_status, desk?.digest ?? null),
    activity: transcript?.activity ?? "think",
    now: working ? (transcript?.now ?? "") : "",
    digest: desk?.digest ?? null,
    digestError: desk?.digestError ?? null,
    lastPrompt: transcript?.last("user") ?? "",
    lastSaid: transcript?.last("agent") ?? "",
    since: transcript?.since ?? null,
    helpers: (await transcript?.helpers()) ?? [],
  };
}

async function look(): Promise<Town> {
  const { agents, workspaces } = await snapshot();
  const occupied = workspaces.filter((w) => agents.some((a) => a.workspace_id === w.workspace_id));
  const moved = seating.update(
    occupied.map((w) => w.workspace_id),
    new Map(agents.map((a) => [a.pane_id, a.workspace_id])),
  );
  if (moved) await Bun.write(SEATING_FILE, JSON.stringify(seating, null, 1));
  return {
    error: null,
    sections: occupied.map((w) =>
      // The automatic-rename plugin prefixes labels with "[3] ", and those numbers shift as workspaces close.
      seating.section({ id: w.workspace_id, name: w.label.replace(/^\[\d+\] /, "") }),
    ),
    workers: await Promise.all(agents.map(workerFor)),
  };
}

async function tick() {
  const town = await look().catch((error: Error): Town => {
    console.error(error);
    return { error: error.message, sections: [], workers: [] };
  });
  const next = JSON.stringify(town);
  if (next !== latest) {
    latest = next;
    for (const listener of listeners) listener.enqueue(`data: ${latest}\n\n`);
  }
  setTimeout(tick, TICK_MS);
}

/** This page can type into every agent, so only the page itself may call it. */
function guard(request: Request): Response | null {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  const ok = HOSTS.includes(host) && (request.method === "GET" || origin === `http://${host}`);
  return ok ? null : new Response("Forbidden", { status: 403 });
}

const act = <Body = { paneId: string; text: string }>(run: (body: Body) => Promise<object | void>, read = (request: Request): Promise<any> => request.json()) => async (request: Request) => {
  const refused = guard(request);
  if (refused) return refused;
  try {
    return Response.json((await run(await read(request))) ?? {});
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 502 });
  }
};

Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  idleTimeout: 0,
  routes: {
    "/": page,
    "/events": (request) => {
      const refused = guard(request);
      if (refused) return refused;
      let mine: ReadableStreamDefaultController<string>;
      const stream = new ReadableStream<string>({
        start(controller) {
          mine = controller;
          listeners.add(controller);
          if (latest) controller.enqueue(`data: ${latest}\n\n`);
        },
        cancel() {
          listeners.delete(mine);
        },
      });
      return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
    },
    "/tell": { POST: act(({ paneId, text }) => herdr("agent.prompt", { target: paneId, text })) },
    "/hear": { POST: act(async (wav: ArrayBuffer) => ({ text: await transcribe(wav) }), (request) => request.arrayBuffer()) },
    "/open": {
      POST: act(async ({ paneId }) => {
        await herdr("agent.focus", { target: paneId });
        await Bun.$`open -a Ghostty`.quiet();
      }),
    },
  },
});

console.log(`http://localhost:${PORT}`);
tick();
