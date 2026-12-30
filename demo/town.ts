import { Seating } from "../bridge/seating.ts";
import type { Opening } from "../bridge/staff.ts";
import { OFFICE as GENERAL, type Town, type Worker } from "../bridge/types.ts";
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
        now: hire.now ?? "",
        prompt: hire.prompt ?? null,
        digest: digestOf(hire),
        digestError: null,
        lastPrompt: hire.asked ?? "",
        lastSaid: hire.said ?? "",
        since: Date.now() - hire.quiet * 60_000,
        helpers: hire.helpers ?? [],
      };
    }),
  };

  /** Whoever you talk to gets back to work on what you said. */
  const hear = (paneId: string, said: string) => {
    const worker = town.workers.find((w) => w.paneId === paneId)!;
    Object.assign(worker, { mood: "working", activity: "build", now: "Working on what you said", prompt: null, lastPrompt: said, since: Date.now() });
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
    changed();
  };
  const hire = ({ role, sectionId, name }: Opening) => {
    const paneId = `hire:${++hired}`;
    change([...town.workers, {
      paneId, sectionId: sectionId ?? (role === "manager" ? GENERAL : name!), area: 0, desk: 0, look: 0, role, hostsOffice: false, agent: "claude",
      mood: "resting", activity: "think", now: "", prompt: null, digest: null, digestError: null, lastPrompt: "", lastSaid: "", since: null, helpers: [],
    }]);
    return { paneId };
  };

  /** What the page asks the bridge, and how this office answers. */
  const answers: Record<string, (body: any) => object> = {
    "/tell": ({ paneId, text }) => hear(paneId, text),
    "/answer": ({ paneId, label, typed }) => hear(paneId, typed ?? label),
    "/hire": hire,
    "/fire": ({ paneId }) => {
      change(town.workers.filter((w) => w.paneId !== paneId));
      return {};
    },
    "/branch": ({ name }) => ({ name, path: `~/code/${name}`, exists: false, taken: town.sections.some((s) => s.name === name) }),
    "/open": () => ({ error: "there's no herdr behind the demo" }),
  };
  return { town, answers };
}
