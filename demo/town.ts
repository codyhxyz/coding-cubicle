import { Seating } from "../bridge/seating.ts";
import type { Manner } from "../bridge/aloud.ts";
import type { Opening } from "../bridge/staff.ts";
import { OFFICE as GENERAL, type Address, type Reception, type Shown, type Town, type Usage, type Vitals, type Worker } from "../bridge/types.ts";
import { totalOf } from "../bridge/usage.ts";
import { digestOf, OFFICE } from "./office.ts";

/** The invented office, and what everything you can do there changes. Runs in a server or in the page itself. */
export function invent(changed: () => void) {
  const seating = new Seating();
  const people = OFFICE.flatMap(({ name, hires }) => hires.map((hire, i) => ({ id: `${name}:${i}`, sectionId: name, hire })));
  seating.update(OFFICE.map(({ name }) => name), new Map(people.map(({ id, sectionId }) => [id, sectionId])));

  const town: Town = {
    error: null,
    sections: OFFICE.map(({ name }) => seating.section({ id: name, name })),
    workers: people.map(({ id, sectionId, hire }): Worker => {
      const { area, desk, look } = seating.seats[id]!;
      return {
        paneId: id, sectionId, area, desk, look,
        role: "employee",
        hostsOffice: false,
        agent: hire.agent,
        mood: hire.mood,
        activity: hire.activity ?? "think",
        prompt: hire.prompt ?? null,
        digest: digestOf(hire),
        digestError: null,
        reading: false,
        lastPrompt: hire.asked ?? "",
        lastSaid: hire.said ?? "",
        spoken: null,
        shown: null,
        since: Date.now() - hire.quiet * 60_000,
        helpers: hire.helpers ?? [],
      };
    }),
    layout: seating.layout,
    speaker: null,
  };

  /** Whatever you tell the assistant manager, they tell everyone. */
  const takePodium = (paneId: string, text: string) => {
    const mine = (town.speaker = { paneId, text });
    setTimeout(() => {
      if (town.speaker !== mine) return;
      town.speaker = null;
      changed();
    }, 10_000);
  };

  /** Whoever you talk to gets back to work on what you said. */
  const SAY = ["Got it, starting on that now.", "Oh, good idea. Give me a minute.", "Sure, I'll do that first and then show you.", "On it!"];
  let replies = 0;
  const hear = (paneId: string, said: string, { show, ...manner }: Manner = {}) => {
    if (show) setTimeout(() => {
      const maker = town.workers.find((w) => w.paneId === paneId);
      if (!maker) return;
      Object.assign(maker, { mood: "finished", since: Date.now(), digest: { ...maker.digest!, needs: "check", ask: "Round up, or leave the eggs as they are?", heldUp: "" }, shown: { id: `eggs-${++replies}`, title: "What happens to the eggs?", kind: "page", seen: false } satisfies Shown });
      changed();
    }, 6000);
    if (show || Object.values(manner).some(Boolean)) setTimeout(() => {
      const speaker = town.workers.find((w) => w.paneId === paneId);
      if (!speaker) return;
      speaker.spoken = { id: String(++replies), text: SAY[replies % SAY.length]! };
      changed();
    }, 1500 + Math.random() * 1500);
    const worker = town.workers.find((w) => w.paneId === paneId)!;
    Object.assign(worker, { mood: "working", activity: "build", now: "Working on what you said", prompt: null, lastPrompt: said, since: Date.now() });
    if (worker.sectionId === GENERAL) takePodium(paneId, said);
    // Whoever is new has to be read first, which takes a moment here too.
    if (!worker.digest) setTimeout(() => {
      const hired = town.workers.find((w) => w.paneId === paneId);
      if (!hired) return;
      hired.digest = { goal: said.length > 45 ? `${said.slice(0, 44)}…` : said, needs: "nothing", ask: "", heldUp: "", facts: [], tasks: [{ text: "Take a first look", state: "doing" }] };
      changed();
    }, 4000);
    changed();
    return {};
  };

  /** Hires are as invented as everyone else. */
  let hired = 0;
  const change = (workers: Worker[]) => {
    const sections = [...new Set(workers.map((w) => w.sectionId))];
    seating.update(sections, new Map(workers.map((w) => [w.paneId, w.sectionId])), new Set(workers.filter((w) => w.role === "manager").map((w) => w.paneId)));
    town.sections = sections.map((id) => seating.section({ id, name: id === GENERAL ? "General office" : id }));
    town.workers = workers.map((w) => ({ ...w, ...seating.seats[w.paneId]! }));
    if (!workers.some((w) => w.paneId === town.speaker?.paneId)) town.speaker = null;
    changed();
  };
  const hire = ({ role, sectionId, name }: Opening) => {
    const paneId = `hire:${++hired}`;
    change([...town.workers, {
      paneId, sectionId: sectionId ?? (role === "manager" ? GENERAL : name!), area: 0, desk: 0, look: 0, role, hostsOffice: false, agent: "claude",
      mood: "resting", activity: "think", prompt: null, digest: null, digestError: null, reading: false, lastPrompt: "", lastSaid: "", spoken: null, shown: null, since: null, helpers: [],
    }]);
    return { paneId };
  };

  /** What the page asks the bridge, and how this office answers. */
  const answers: Record<string, (body: any) => object> = {
    "/tell": ({ paneId, text, ...manner }) => hear(paneId, text, manner),
    "/answer": ({ paneId, label, typed, show }) => hear(paneId, typed ?? label, { show }),
    "/seen": ({ id }) => {
      for (const { shown } of town.workers) if (shown?.id === id) shown!.seen = true;
      changed();
      return {};
    },
    "/looked": ({ paneId }) => {
      const worker = town.workers.find((w) => w.paneId === paneId)!;
      if (worker.mood === "finished" && worker.shown?.seen !== false) worker.mood = "resting";
      changed();
      return {};
    },
    "/address": ({ to, text, aloud, podium }: Address): Reception => {
      to!.forEach((paneId) => hear(paneId, text, { aloud, podium }));
      return { heard: to!.length, missed: 0, why: "" };
    },
    "/talking": () => ({}),
    "/hire": hire,
    "/place": ({ area, thing, place }) => {
      try {
        seating.move(area, thing, place);
      } catch (error) {
        return { error: (error as Error).message };
      }
      changed();
      return {};
    },
    "/arrange": ({ area, places }) => {
      try {
        seating.arrange(area, places);
      } catch (error) {
        return { error: (error as Error).message };
      }
      changed();
      return {};
    },
    "/fire": ({ paneId }) => {
      change(town.workers.filter((w) => w.paneId !== paneId));
      return {};
    },
    "/branch": ({ name }) => ({ name, path: `~/code/${name}`, exists: false, taken: town.sections.some((s) => s.name === name) }),
    "/open": () => ({ error: "there's no herdr behind the demo" }),
  };
  return { town, answers, vitals: () => vitalsOf(town) };
}

const MB = 2 ** 20;
/** What everyone costs, as invented as they are: hammering is hard work, and sleeping is nearly free. */
function vitalsOf({ sections, workers }: Town): Vitals {
  const t = Date.now() / 1000;
  const usageOf = ({ paneId, mood, activity, helpers }: Worker): Usage => {
    const luck = [...paneId].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 997, 7) / 997;
    const wave = 0.7 + 0.3 * Math.sin(t / 3 + luck * 40) + 0.15 * Math.sin(t * 1.3 + luck * 90);
    const busy = mood === "working";
    const programs = [
      { name: "claude", count: 1, cpu: (busy ? 14 : 0.4) * wave, memory: (180 + luck * 240 + helpers.length * 90) * MB },
      { name: "node language-server.js", count: 1, cpu: (busy ? 6 : 0) * wave, memory: (90 + luck * 60) * MB },
      ...(busy && activity === "build" ? [{ name: "node vite", count: 1, cpu: (60 + luck * 130) * wave, memory: (500 + luck * 1400) * MB }] : []),
      { name: "zsh", count: 2, cpu: 0, memory: 9 * MB },
    ];
    return totalOf(programs);
  };
  const theirs = new Map(workers.map((worker) => [worker, usageOf(worker)]));
  const everyone = totalOf([...theirs.values()].flatMap(({ programs }) => programs));
  return {
    machine: { cores: 10, total: 32 * 1024 * MB, cpu: everyone.cpu + 60, memory: everyone.memory + 9 * 1024 * MB },
    workers: Object.fromEntries([...theirs].map(([{ paneId }, usage]) => [paneId, usage])),
    sections: Object.fromEntries(sections.map(({ id }) => [id, totalOf(workers.filter((w) => w.sectionId === id).flatMap((w) => theirs.get(w)!.programs))])),
  };
}
