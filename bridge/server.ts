import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import page from "../web/index.html";
import { illustrated, worded, type Manner } from "./aloud.ts";
import { digestKey, writeDigest } from "./digest.ts";
import { Exhibits } from "./exhibits.ts";
import { herdr, nameOf, snapshot, type HerdrAgent } from "./herdr.ts";
import { Pasted } from "./pasted.ts";
import { Presents } from "./presents.ts";
import { answer, promptOf, type Answer } from "./prompt.ts";
import type { Place } from "./layout.ts";
import { Seating } from "./seating.ts";
import { branchFor, fromPodium, hire, reviewRequest, roleOf, runsOffice, sectionOf, short, showOf, speakerOf, writePostMortem, type Opening } from "./staff.ts";
import { Transcript } from "./transcript.ts";
import { Meter } from "./vitals.ts";
import { transcribe } from "./voice.ts";
import { OFFICE, type Address, type Digest, type Mood, type Prompt, type Reception, type Town, type Worker } from "./types.ts";

const PORT = Number(process.env.PORT ?? 4747);
const HOME = `http://localhost:${PORT}`;
const HOSTS = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
const TICK_MS = 1000;
/** How often the clipboard is brought up to date, and how soon after you pick it up it has something on it. */
const MEASURE_MS = 2000, FIRST_MEASURE_MS = 400;
/** A working agent talks constantly; refresh its sign at most this often. */
const WORKING_REFRESH_MS = 2 * 60_000;
const DIGESTS_AT_ONCE = 4;
/** An agent stays on the podium for as long as it takes to read what they said. */
const speechMs = (text: string) => Math.min(25_000, 7000 + text.length * 50);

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
const seating = new Seating(savedSeating.homes, savedSeating.seats, savedSeating.layout);
/** Without the ones from before digests had facts in them. */
const savedDigests: Record<string, { key: string; digest: Digest }> = Object.fromEntries(
  Object.entries<{ key: string; digest: Digest }>(await load(DIGEST_FILE)).filter(([, { digest }]) => digest.facts));

const exhibits = await Exhibits.open(join(DATA, "shown"));
const pasted = new Pasted(join(DATA, "pasted"));
const presents = await Presents.open(join(DATA, "presents.json"));

const desks = new Map<string, Desk>();
type Listeners = Set<ReadableStreamDefaultController<string>>;
const listeners: Listeners = new Set();
/** Whoever is holding the clipboard. */
const readers: Listeners = new Set();
/** Pages where somebody is talking out loud, from the moment they press the key until their words have been delivered, and until when that holds if they say nothing more. */
const talkers = new Map<string, number>();
/** They repeat it more often than this, so a page that went away in the middle of a sentence soon stops counting. */
const TALKING_MS = 5000;
/** A page that has seen another one is older than this office, and gets itself a new copy. */
const OPENED = String(Date.now());
let latest = "";
/** What managers still have to be told. Kept until they can be typed to, so an approval prompt never swallows it. */
let mail: { to: string; text: string }[] = [];
let digestsRunning = 0;
let speaker: Town["speaker"] = null;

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

/** Returns whether they've stopped on something the digest doesn't know about yet. */
function refreshDigest(desk: Desk, agent: HerdrAgent, prompt: string): boolean {
  const { turns } = desk.transcript;
  const working = agent.agent_status === "working";
  const key = digestKey({ turns, working, prompt });
  if (!turns.length || key === desk.digestKey) return false;
  startDigest(desk, agent, { key, working, prompt });
  return !working;
}

function startDigest(desk: Desk, agent: HerdrAgent, { key, working, prompt }: { key: string; working: boolean; prompt: string }) {
  const { turns, recap } = desk.transcript;
  if (desk.busy || digestsRunning >= DIGESTS_AT_ONCE) return;
  const youJustSpoke = turns.at(-1)!.who === "user";
  if (working && desk.digest && !youJustSpoke && Date.now() - desk.digestAt < WORKING_REFRESH_MS) return;

  desk.busy = true;
  digestsRunning++;
  writeDigest({ title: agent.terminal_title_stripped ?? "", recap, turns, working, prompt })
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

function moodOf(status: HerdrAgent["agent_status"], digest: Digest | null, reading: boolean, showing: boolean, unwrapped: boolean): Mood {
  if (status === "blocked" || status === "working" || status === "unknown") return status;
  if (reading) return "reading"; // or they'd still look the way they did before
  if (digest?.needs === "answer") return "asking";
  if (showing) return "finished";
  if (status === "done" && digest?.needs !== "nothing" && !unwrapped) return "finished";
  return "resting";
}

/** Whatever each stopped agent has on screen to answer. herdr calls some of them idle, like a question with checkboxes, so this corrects it. */
async function findPrompts(agents: HerdrAgent[]) {
  const prompts = new Map<string, Prompt>();
  await Promise.all(agents.map(async (agent) => {
    if (agent.agent_status === "working" || agent.agent_status === "unknown") return;
    const prompt = await promptOf(agent.pane_id);
    if (agent.agent_status !== "blocked" && !prompt.options.length) return;
    agent.agent_status = "blocked";
    prompts.set(agent.pane_id, prompt);
  }));
  return prompts;
}

async function workerFor(agent: HerdrAgent, prompt: Prompt | null): Promise<Worker> {
  const seat = seating.seats[agent.pane_id]!;
  const desk = agent.agent_session ? await deskFor(agent.agent_session) : null;
  const transcript = desk?.transcript;
  await transcript?.poll();
  const reading = desk ? refreshDigest(desk, agent, prompt?.text ?? "") : false;
  // herdr has nothing to go on for the first seconds after a hire.
  const settlingIn = agent.agent_status === "unknown" && agent.name && !transcript?.turns.length;
  const shown = exhibits.of(agent.pane_id);
  const lastSaid = transcript?.last("agent") ?? "";
  return {
    paneId: agent.pane_id,
    sectionId: sectionOf(agent),
    role: roleOf(agent),
    hostsOffice: agent.pane_id === process.env.HERDR_PANE_ID,
    area: seat.area,
    desk: seat.desk,
    look: seat.look,
    agent: agent.agent,
    mood: settlingIn ? "resting" : moodOf(agent.agent_status, desk?.digest ?? null, reading, shown?.seen === false, presents.unwrapped(agent.pane_id, lastSaid)),
    activity: transcript?.activity ?? "think",
    prompt,
    digest: desk?.digest ?? null,
    digestError: desk?.digestError ?? null,
    reading,
    lastPrompt: transcript?.last("user") ?? "",
    lastSaid,
    spoken: transcript?.spoken ?? null,
    shown,
    since: transcript?.since ?? null,
    helpers: (await transcript?.helpers()) ?? [],
  };
}

async function look(): Promise<Town> {
  const { agents, workspaces } = await snapshot();
  const prompts = await findPrompts(agents);
  await deliverMail(agents);
  await exhibits.keep(agents.map((agent) => agent.pane_id));
  await presents.keep(agents.filter((agent) => agent.agent_status !== "working").map((agent) => agent.pane_id));
  const sections = [
    ...workspaces.map((w) => ({ id: w.workspace_id, name: nameOf(w) })),
    { id: OFFICE, name: "General office" },
  ].filter(({ id }) => agents.some((agent) => sectionOf(agent) === id));
  const moved = seating.update(
    sections.map(({ id }) => id),
    new Map(agents.map((agent) => [agent.pane_id, sectionOf(agent)])),
    new Set(agents.filter((agent) => roleOf(agent) === "manager").map((agent) => agent.pane_id)),
  );
  if (moved) await saveSeating();
  return {
    error: null,
    sections: sections.map((section) => seating.section(section)),
    workers: await Promise.all(agents.map((agent) => workerFor(agent, prompts.get(agent.pane_id) ?? null))),
    layout: seating.layout,
    speaker: agents.some((agent) => agent.pane_id === speaker?.paneId) ? speaker : null,
  };
}

const saveSeating = () => Bun.write(SEATING_FILE, JSON.stringify(seating, null, 1));

async function deliverMail(agents: HerdrAgent[]) {
  mail = mail.filter(({ to }) => agents.some((agent) => agent.pane_id === to));
  for (const letter of mail) {
    const { agent_status } = agents.find((agent) => agent.pane_id === letter.to)!;
    if (agent_status === "blocked" || agent_status === "unknown") continue;
    mail = mail.filter((other) => other !== letter);
    await herdr("agent.prompt", { target: letter.to, text: letter.text }).catch((error: Error) => announce(`A manager didn't get their post-mortem: ${error.message}`));
  }
}

/** A line for whoever has the page open. */
function announce(text: string) {
  for (const listener of listeners) listener.enqueue(`event: news\ndata: ${JSON.stringify(text)}\n\n`);
}

const say = (text: string, manner: Manner, pictures: string[] = []) => illustrated(worded(text, manner, showOf(HOME)), pasted.paths(pictures));

/** An agent puts something on their own monitor. */
async function show({ from, path, title }: { from: string; path: string; title: string }) {
  const { agents, workspaces } = await snapshot();
  const agent = agents.find((a) => a.pane_id === from);
  if (!agent) throw new Error(`Nobody in the office has pane ${from}`);
  await exhibits.put(from, path, title, HOME);
  announce(`“${title}” is on a monitor in ${runsOffice(agent) ? "the general office" : nameOf(workspaces.find((w) => w.workspace_id === agent.workspace_id)!)}`);
}

/** Tells many agents the same thing. Whoever is at a prompt is left out, because this isn't an answer to it. */
async function address({ from, to, text, aloud, podium }: Address): Promise<Reception> {
  const { agents, workspaces } = await snapshot();
  const prompts = await findPrompts(agents);
  let words = say(text, { aloud, podium });
  if (from) {
    const agent = agents.find((a) => a.pane_id === from);
    if (!agent) throw new Error(`Nobody in the office has pane ${from}`);
    const who = speakerOf(agent, nameOf(workspaces.find((w) => w.workspace_id === agent.workspace_id)!));
    words = fromPodium(who, from, text);
    const mine = (speaker = { paneId: from, text });
    setTimeout(() => speaker === mine && (speaker = null), speechMs(text));
    announce(`On the podium: ${who}`);
  }
  const wanted = to ?? agents.map((agent) => agent.pane_id).filter((paneId) => paneId !== from);
  const free = agents.filter(({ pane_id }) => wanted.includes(pane_id) && !prompts.has(pane_id));
  const sent = await Promise.allSettled(free.map(({ pane_id }) => herdr("agent.prompt", { target: pane_id, text: words })));
  const lost = sent.filter((one) => one.status === "rejected");
  const heard = free.length - lost.length;
  return { heard, missed: wanted.length - heard, why: lost.length ? (lost[0]!.reason as Error).message : "they're at a prompt, or they left" };
}

/** Ends the session at once. The post-mortem comes after, from the transcript, which stays. */
async function fire(paneId: string) {
  const { agents, workspaces } = await snapshot();
  const agent = agents.find((a) => a.pane_id === paneId);
  if (!agent) throw new Error("They already left");
  const desk = agent.agent_session ? await deskFor(agent.agent_session) : null;
  await desk?.transcript.poll();
  await herdr("pane.close", { pane_id: paneId });
  if (!desk?.transcript.turns.length) return; // they never did anything

  const goal = desk.digest?.goal ?? agent.terminal_title_stripped ?? "No goal";
  const section = runsOffice(agent) ? "the general office" : nameOf(workspaces.find((w) => w.workspace_id === agent.workspace_id)!);
  const managers = agents.filter((a) => a.pane_id !== paneId && roleOf(a) === "manager" && (runsOffice(a) || a.workspace_id === agent.workspace_id));
  writePostMortem({ agent, transcript: desk.transcript, goal, section })
    .then((path) => {
      mail.push(...managers.map(({ pane_id }) => ({ to: pane_id, text: reviewRequest(goal, section, path) })));
      announce(`Post-mortem ${managers.length ? "sent to " + (managers.length > 1 ? "both managers" : "the manager") : "written"}: ${short(path)}`);
    })
    .catch((error: Error) => {
      console.error(error);
      announce(`Couldn't write the post-mortem for “${goal}”: ${error.message}`);
    });
}

async function tick() {
  const town = await look().catch((error: Error): Town => {
    console.error(error);
    return { error: error.message, sections: [], workers: [], layout: {}, speaker: null };
  });
  const next = JSON.stringify(town);
  if (next !== latest) {
    latest = next;
    for (const listener of listeners) listener.enqueue(`data: ${latest}\n\n`);
  }
  setTimeout(tick, TICK_MS);
}

let measuring = false;
/** Reads what everyone costs for as long as somebody holds the clipboard, and does nothing otherwise. */
async function measure() {
  if (measuring) return;
  measuring = true;
  const send = (message: string) => readers.forEach((reader) => reader.enqueue(message));
  let meter: Meter | null = null;
  while (readers.size) {
    let wait = MEASURE_MS;
    try {
      meter ??= new Meter();
      const vitals = await meter.read(await snapshot());
      if (vitals) send(`data: ${JSON.stringify(vitals)}\n\n`);
      else wait = FIRST_MEASURE_MS;
    } catch (error) {
      console.error(error);
      send(`event: news\ndata: ${JSON.stringify(`Can't read CPU and memory: ${(error as Error).message}`)}\n\n`);
    }
    await Bun.sleep(wait);
  }
  measuring = false;
}

/** This page can type into every agent, so only the page itself may call it. */
function guard(request: Request): Response | null {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  const ok = HOSTS.includes(host) && (request.method === "GET" || origin === `http://${host}`);
  return ok ? null : new Response("Forbidden", { status: 403 });
}

/** Keeps a page up to date until it goes away. */
const listen = (to: Listeners, joined: (mine: ReadableStreamDefaultController<string>) => void) => (request: Request) => {
  const refused = guard(request);
  if (refused) return refused;
  let mine: ReadableStreamDefaultController<string>;
  const stream = new ReadableStream<string>({
    start(controller) {
      mine = controller;
      to.add(controller);
      joined(controller);
    },
    cancel() {
      to.delete(mine);
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
};

/** Things being done for a page that hasn't heard back yet. */
let underway = 0;
const act = <Body>(run: (body: Body) => Promise<object | void>, read = (request: Request): Promise<any> => request.json()) => async (request: Request) => {
  const refused = guard(request);
  if (refused) return refused;
  underway++;
  try {
    return Response.json((await run(await read(request))) ?? {});
  } catch (error) {
    console.error(`${new URL(request.url).pathname}: ${(error as Error).message}`);
    return Response.json({ error: (error as Error).message }, { status: 500 }); // not 502: Cloudflare puts a page of its own in place of those
  } finally {
    underway--;
  }
};
type Who = { paneId: string };
/** By the names they were kept under, see pasted.ts. */
type Pictures = { pictures?: string[] };

Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  development: false, // or every page reloads the moment a file changes, also in the middle of a sentence
  idleTimeout: 0,
  routes: {
    "/": page,
    "/events": listen(listeners, (mine) => {
      mine.enqueue(`event: opened\ndata: ${OPENED}\n\n`);
      if (latest) mine.enqueue(`data: ${latest}\n\n`);
    }),
    "/talking": { POST: act(async ({ page, on }: { page: string; on: boolean }) => void (on ? talkers.set(page, Date.now() + TALKING_MS) : talkers.delete(page))) },
    "/vitals": listen(readers, () => void measure()),
    "/tell": { POST: act(({ paneId, text, pictures, ...manner }: Who & Manner & Pictures & { text: string }) => herdr("agent.prompt", { target: paneId, text: say(text, manner, pictures) })) },
    "/picture": { POST: act((picture: Blob) => pasted.keep(picture), async (request) => new Blob([await request.arrayBuffer()], { type: request.headers.get("content-type") ?? "" })) }, // Bun's own blob() says it's text
    "/hear": { POST: act(async (wav: ArrayBuffer) => ({ text: await transcribe(wav) }), (request) => request.arrayBuffer()) },
    "/answer": { POST: act(({ show, pictures, ...one }: Answer & Manner & Pictures) => answer(one.typed !== undefined ? { ...one, typed: say(one.typed, { show }, pictures) } : one)) },
    "/show": { POST: act(show) },
    "/shown/:id": async (request) => guard(request) ?? exhibits.reply(request.params.id),
    "/shown/:id/still": async (request) => guard(request) ?? exhibits.reply(request.params.id, true),
    "/seen": { POST: act(({ id }: { id: string }) => exhibits.see(id)) },
    "/unwrap": { POST: act(({ paneId, said }: Who & { said: string }) => presents.unwrap(paneId, said)) },
    "/address": { POST: act(address) },
    "/hire": { POST: act((opening: Opening) => hire(opening, HOME)) },
    "/place": {
      POST: act(async ({ area, thing, place }: { area: number; thing: string; place: Place }) => {
        seating.move(area, thing, place);
        await saveSeating();
      }),
    },
    "/arrange": {
      POST: act(async ({ area, places }: { area: number; places: Record<string, Place> }) => {
        seating.arrange(area, places);
        await saveSeating();
      }),
    },
    "/fire": { POST: act(({ paneId }: Who) => fire(paneId)) },
    "/branch": {
      POST: act(async ({ name }: { name: string }) => {
        const branch = await branchFor(name);
        return { ...branch, path: short(branch.path) };
      }),
    },
    "/open": {
      POST: act(async ({ paneId }: Who) => {
        await herdr("agent.focus", { target: paneId });
        await Bun.$`open -a Ghostty`.quiet();
      }),
    },
  },
});

/** Asked to stop, which is also how launchd restarts it, the office lets you finish what you're saying first, and finishes what it's doing, like hiring somebody. */
process.on("SIGTERM", async () => {
  const talking = () => [...talkers.values()].some((until) => until > Date.now());
  if (talking()) console.log("Stopping as soon as nobody is talking");
  while (talking() || underway) await Bun.sleep(50);
  await Bun.sleep(100); // for the last reply to get out
  process.exit();
});

console.log(HOME);
tick();
