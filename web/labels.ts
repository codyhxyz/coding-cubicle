import type { Town, Usage, Vitals, Worker } from "../bridge/types.ts";
import { cpuShare, cpuText, HOG, memoryShare, memoryText } from "./load.ts";
import { el, glanceOf, goalOf, MOODS, needsYou, roleTag, waitOf } from "./words.ts";

/** Someone you can see, and where the top of their head is on screen. `behind` a divider, that's all of them there is to see. `metre` is how many pixels one is over there. */
export type Sighting = { paneId: string; area: number; x: number; y: number; metre: number; away: number; behind: boolean };
type Size = { w: number; h: number };
export type Box = Size & { x: number; y: number };
/** `small` is where someone's bubble is when you aren't looking at them; null if there is none then. `open` is where it is because you are. */
export type Bubble = { paneId: string; small: Box | null; open: Box | null };

const GAP = 5;

/** Pixels under the bubble you point at, for what you can press. */
const HINTS = 38;

const meets = (a: Box, b: Box) => a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;

/** Goals sit over their owners. Nearer ones get their place first, and the rest move up out of the way. `taken` is what they all stay clear of: where that leaves no room above, they go beside it, or else under it. */
export function stack(wanted: Box[], width: number, taken: Box[] = []): Box[] {
  const placed = [...taken];
  for (const { x, y, w, h } of wanted) {
    const start = { x: Math.max(GAP, Math.min(width - w - GAP, x)), y, w, h };
    let box = { ...start };
    // Lowest obstacle first, so one trip up past them all is enough.
    for (const p of placed.toSorted((a, b) => b.y - a.y)) if (meets(box, p)) box.y = p.y - h - GAP;
    if (box.y < GAP && taken.some((one) => meets(start, one))) {
      const free = (at: Box) => at.x >= GAP && at.x <= width - w - GAP && !placed.some((p) => meets(at, p));
      const beside = placed.flatMap((p) => [Math.floor(p.x - w - GAP), Math.ceil(p.x + p.w + GAP)]).map((left) => ({ ...start, x: left })).filter(free);
      const under = placed.map((p) => ({ ...start, y: Math.ceil(p.y + p.h + GAP) })).filter(free);
      const off = (at: Box) => Math.hypot(at.x - start.x, at.y - start.y);
      box = (beside.length ? beside : under).toSorted((a, b) => off(a) - off(b))[0]!;
    }
    placed.push(box);
  }
  return placed.slice(taken.length);
}

/** Where bubbles go over heads at x and y, nearest first, clear of what's being said. One that opens grows up and out from its closed place, and only the others make way: if it moved itself, it could slip out from under where you point. */
export function arrange(people: { x: number; y: number; small: Size | null; open: Size | null }[], width: number, taken: Box[] = []): { small: Box | null; now: Box }[] {
  const over = (x: number, bottom: number, { w, h }: Size): Box => ({ x: x - w / 2, y: bottom - h, w, h });
  const closed = people.filter(({ small }) => small);
  const places = stack(closed.map(({ x, y, small }) => over(x, y, small!)), width, taken);
  const smallOf = (person: (typeof people)[number]) => places[closed.indexOf(person)] ?? null;
  const opened = people.find(({ open }) => open);
  if (!opened) return people.map((person) => ({ small: smallOf(person), now: smallOf(person)! }));
  const from = smallOf(opened);
  const others = closed.filter((person) => person !== opened);
  const size = opened.open!;
  const wanted = from ? over(from.x + from.w / 2, from.y + from.h, size) : over(opened.x, opened.y, size);
  // Up close, their head is near the top of the screen.
  const [room] = stack([{ ...wanted, y: Math.max(GAP, wanted.y), h: size.h + HINTS }], width, taken);
  const big = { ...room!, h: size.h };
  const moved = stack(others.map(({ x, y, small }) => over(x, y, small!)), width, [...taken, big]);
  return people.map((person) => (person === opened ? { small: from, now: big } : { small: moved[others.indexOf(person)]!, now: moved[others.indexOf(person)]! }));
}

/** Whoever you point at. `full` is with everything they need from you. `passing` is when they'd have no bubble otherwise. */
type Aim = { paneId: string; full: boolean; passing: boolean };

/** How many of someone's processes open up when you look at them. */
const PROGRAMS = 5;

type Costs = { usageOf: (paneId: string) => Usage | undefined; machine: Vitals["machine"] | undefined };
/** `size` is what it was when it was last closed. `small` and `open` are where it belongs, from the top of their head. */
type Label = { el: HTMLElement; key: string; at: { x: number; y: number } | null; size: Size | null; small: Box | null; open: Box | null };

/** Goals over people's heads. main.ts decides whose. */
export class Labels {
  private readonly labels = new Map<string, Label>();

  constructor(private readonly layer: HTMLElement) {}

  /** `aim` is whoever you're looking straight at. `hears` is whoever gets what you're saying; theirs light up. Whoever is on the podium has what they're saying under their goal. `costs` has what everyone costs, while you hold the clipboard. `taken` is where people's answers to you are. */
  frame(dt: number, seen: Sighting[], { workers, speaker }: Town, aim: Aim | null, hears: string[], width: number, costs: Costs, taken: Box[]) {
    for (const [paneId, label] of this.labels) {
      if (seen.some((s) => s.paneId === paneId)) continue;
      label.el.remove();
      this.labels.delete(paneId);
    }
    const shown = seen.toSorted((a, b) => a.away - b.away).map((sighting) => {
      const worker = workers.find((w) => w.paneId === sighting.paneId)!;
      return { sighting, label: this.write(worker, aim?.paneId === worker.paneId && aim.full, speaker?.paneId === worker.paneId ? speaker.text : "", costs) };
    });
    const sizes = shown.map(({ sighting, label }) => {
      const size = { w: label.el.offsetWidth, h: label.el.offsetHeight };
      if (sighting.paneId === aim?.paneId && aim.passing) return { small: null, open: size };
      if (sighting.paneId === aim?.paneId && aim.full) return { small: label.size, open: size };
      label.size = size;
      return { small: size, open: null };
    });
    const places = arrange(shown.map(({ sighting: { x, y } }, i) => ({ x, y, ...sizes[i]! })), width, taken);
    shown.forEach(({ sighting, label }, i) => {
      const { small, now } = places[i]!;
      const from = (box: Box) => ({ ...box, x: box.x - sighting.x, y: box.y - sighting.y });
      label.small = small && from(small);
      label.open = sizes[i]!.open && from(now);
      label.el.classList.toggle("hears", hears.includes(sighting.paneId));
      // Glued to the head while you move; only shuffling past each other is eased. It's held by the middle of its underside, so it opens up and out from where it was.
      const offset = { x: now.x + now.w / 2 - sighting.x, y: now.y + now.h - sighting.y };
      const k = label.at ? 1 - Math.exp(-dt * 16) : 1;
      label.at ??= offset;
      label.at = { x: label.at.x + (offset.x - label.at.x) * k, y: label.at.y + (offset.y - label.at.y) * k };
      label.el.style.transform = `translate(${Math.round(sighting.x + label.at.x - now.w / 2)}px, ${Math.round(sighting.y + label.at.y - now.h)}px)`;
      label.el.style.zIndex = String(label.open ? shown.length + 1 : shown.length - i);
    });
  }

  /** Where everyone's bubble is, now that their heads are here. */
  bubbles(seen: Sighting[]): Bubble[] {
    return seen.flatMap(({ paneId, x, y }) => {
      const label = this.labels.get(paneId);
      const at = (box: Box | null) => box && { ...box, x: box.x + x, y: box.y + y };
      return label ? [{ paneId, small: at(label.small), open: at(label.open) }] : [];
    });
  }

  private write(worker: Worker, open: boolean, speech: string, { usageOf, machine }: Costs): Label {
    let label = this.labels.get(worker.paneId);
    if (!label) {
      label = { el: el("div", { className: "label" }), key: "", at: null, size: null, small: null, open: null };
      this.labels.set(worker.paneId, label);
      this.layer.append(label.el);
    }
    const glance = open ? glanceOf(worker) : null;
    const waited = !open && needsYou(worker) ? waitOf(worker) : "";
    const usage = usageOf(worker.paneId);
    const load = usage && machine ? [usage, ...(open ? usage.programs.slice(0, PROGRAMS) : [])].map((one) => ({
      name: "name" in one ? one.name + (one.count > 1 ? ` ×${one.count}` : "") : "",
      cpu: cpuText(one), memory: memoryText(one), busy: cpuShare(one, machine) >= HOG, heavy: memoryShare(one, machine) >= HOG,
    })) : [];
    const key = JSON.stringify([goalOf(worker), worker.role, worker.mood, waited, glance, speech, load]);
    if (key === label.key) return label;
    label.key = key;
    label.el.dataset.mood = worker.mood;
    label.el.classList.toggle("speaking", speech !== "");
    label.el.classList.toggle("open", open);
    label.el.replaceChildren(
      el("i", { ariaLabel: MOODS[worker.mood].state }, MOODS[worker.mood].mark),
      ...(glance
        ? [el("p", { className: "state" }, glance.state, ...(glance.wait ? [`, ${glance.wait}`] : [])), ...(glance.line ? [el("b", {}, glance.line)] : [])]
        : [el("b", {}, ...roleTag(worker), goalOf(worker), ...(waited ? [" ", el("small", {}, waited)] : []))]),
      ...load.map(({ name, cpu, memory, busy, heavy }) => el("div", { className: "load" }, el("span", {}, name || "CPU"), el("em", { className: busy ? "hog" : "" }, cpu), ...(name ? [] : [el("span", {}, "Memory")]), el("em", { className: heavy ? "hog" : "" }, memory))),
      ...(speech ? [el("p", {}, `“${speech}”`)] : []),
    );
    return label;
  }
}
