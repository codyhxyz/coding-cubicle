import type { Town, Usage, Vitals, Worker } from "../bridge/types.ts";
import { cpuShare, cpuText, HOG, memoryShare, memoryText } from "./load.ts";
import { el, goalOf, lineFor, MOODS, needsYou, roleTag, stateOf, waitOf } from "./words.ts";

/** Someone you can see, and where the top of their head is on screen. `behind` a divider, that's all of them there is to see. `metre` is how many pixels one is over there. */
export type Sighting = { paneId: string; area: number; x: number; y: number; metre: number; away: number; behind: boolean };
export type Box = { x: number; y: number; w: number; h: number };

const GAP = 5;

/** Goals sit over their owners. Nearer ones get their place first, and the rest move up out of the way. */
export function stack(wanted: Box[], width: number): Box[] {
  const placed: Box[] = [];
  for (const { x, y, w, h } of wanted) {
    const box = { x: Math.max(GAP, Math.min(width - w - GAP, x)), y, w, h };
    // Lowest obstacle first, so one trip up past them all is enough.
    for (const p of placed.toSorted((a, b) => b.y - a.y)) {
      const meets = box.x < p.x + p.w + GAP && p.x < box.x + w + GAP && box.y < p.y + p.h + GAP && p.y < box.y + h + GAP;
      if (meets) box.y = p.y - h - GAP;
    }
    placed.push(box);
  }
  return placed;
}

/** How many of someone's processes open up when you look at them. */
const PROGRAMS = 5;

type Costs = { usageOf: (paneId: string) => Usage | undefined; machine: Vitals["machine"] | undefined };
type Label = { el: HTMLElement; key: string; at: { x: number; y: number } | null };

/** Goals over people's heads. main.ts decides whose. */
export class Labels {
  private readonly labels = new Map<string, Label>();

  constructor(private readonly layer: HTMLElement) {}

  /** `aimed` is whoever you're looking straight at; theirs opens up and says what they need. `hears` is whoever gets what you're saying; theirs light up. Whoever is on the podium has what they're saying under their goal. `costs` has what everyone costs, while you hold the clipboard. */
  frame(dt: number, seen: Sighting[], { workers, speaker }: Town, aimed: string | null, hears: string[], width: number, costs: Costs) {
    for (const [paneId, label] of this.labels) {
      if (seen.some((s) => s.paneId === paneId)) continue;
      label.el.remove();
      this.labels.delete(paneId);
    }
    const shown = seen.sort((a, b) => Number(b.paneId === aimed) - Number(a.paneId === aimed) || a.away - b.away).map((sighting) => {
      const worker = workers.find((w) => w.paneId === sighting.paneId)!;
      return { sighting, label: this.write(worker, worker.paneId === aimed, speaker?.paneId === worker.paneId ? speaker.text : "", costs) };
    });
    const sizes = shown.map(({ label }) => ({ w: label.el.offsetWidth, h: label.el.offsetHeight }));
    const boxes = stack(shown.map(({ sighting: { x, y } }, i) => ({ x: x - sizes[i]!.w / 2, y: y - sizes[i]!.h, ...sizes[i]! })), width);
    shown.forEach(({ sighting, label }, i) => {
      label.el.classList.toggle("hears", hears.includes(sighting.paneId));
      // Glued to the head while you move; only shuffling past each other is eased.
      const offset = { x: boxes[i]!.x - sighting.x, y: boxes[i]!.y - sighting.y };
      const k = label.at ? 1 - Math.exp(-dt * 16) : 1;
      label.at ??= offset;
      label.at = { x: label.at.x + (offset.x - label.at.x) * k, y: label.at.y + (offset.y - label.at.y) * k };
      label.el.style.transform = `translate(${Math.round(sighting.x + label.at.x)}px, ${Math.round(sighting.y + label.at.y)}px)`;
      label.el.style.zIndex = String(shown.length - i);
    });
  }

  private write(worker: Worker, open: boolean, speech: string, { usageOf, machine }: Costs): Label {
    let label = this.labels.get(worker.paneId);
    if (!label) {
      label = { el: el("div", { className: "label" }), key: "", at: null };
      this.labels.set(worker.paneId, label);
      this.layer.append(label.el);
    }
    // Look at someone and the first thing you read is what they need from you, with their goal under it, where it was.
    const need = open ? { state: stateOf(worker), wait: waitOf(worker), line: lineFor(worker) } : null;
    const waited = !open && needsYou(worker) ? waitOf(worker) : "";
    const usage = usageOf(worker.paneId);
    const load = usage && machine ? [usage, ...(open ? usage.programs.slice(0, PROGRAMS) : [])].map((one) => ({
      name: "name" in one ? one.name + (one.count > 1 ? ` ×${one.count}` : "") : "",
      cpu: cpuText(one), memory: memoryText(one), busy: cpuShare(one, machine) >= HOG, heavy: memoryShare(one, machine) >= HOG,
    })) : [];
    const key = JSON.stringify([goalOf(worker), worker.role, worker.mood, waited, need, speech, load]);
    if (key === label.key) return label;
    label.key = key;
    label.el.dataset.mood = worker.mood;
    label.el.classList.toggle("speaking", speech !== "");
    label.el.classList.toggle("open", open);
    label.el.replaceChildren(
      el("i", { ariaLabel: MOODS[worker.mood].state }, MOODS[worker.mood].mark),
      ...(need ? [el("div", { className: "need" }, el("strong", {}, need.state), ...(need.wait ? [" ", el("small", {}, need.wait)] : []), ...(need.line ? [el("p", {}, need.line)] : []))] : []),
      el("b", {}, ...roleTag(worker), goalOf(worker), ...(waited ? [" ", el("small", {}, waited)] : [])),
      ...load.map(({ name, cpu, memory, busy, heavy }) => el("div", { className: "load" }, el("span", {}, name || "CPU"), el("em", { className: busy ? "hog" : "" }, cpu), ...(name ? [] : [el("span", {}, "Memory")]), el("em", { className: heavy ? "hog" : "" }, memory))),
      ...(speech ? [el("p", {}, `“${speech}”`)] : []),
    );
    return label;
  }
}
