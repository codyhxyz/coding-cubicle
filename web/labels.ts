import type { Worker } from "../bridge/types.ts";
import { el, goalOf, lineFor, MOODS, needsYou, roleTag, span } from "./words.ts";

/** Someone in plain view, and where the top of their head is on screen. */
export type Sighting = { paneId: string; area: number; x: number; y: number; away: number };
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

type Label = { el: HTMLElement; key: string; at: { x: number; y: number } | null };

/** Goals over people's heads. main.ts decides whose. */
export class Labels {
  private readonly labels = new Map<string, Label>();

  constructor(private readonly layer: HTMLElement) {}

  /** `aimed` is whoever you're looking straight at; theirs opens up. */
  frame(dt: number, seen: Sighting[], workers: Worker[], aimed: string | null, width: number) {
    for (const [paneId, label] of this.labels) {
      if (seen.some((s) => s.paneId === paneId)) continue;
      label.el.remove();
      this.labels.delete(paneId);
    }
    const shown = seen.sort((a, b) => Number(b.paneId === aimed) - Number(a.paneId === aimed) || a.away - b.away).map((sighting) => {
      const worker = workers.find((w) => w.paneId === sighting.paneId)!;
      return { sighting, label: this.write(worker, worker.paneId === aimed) };
    });
    const sizes = shown.map(({ label }) => ({ w: label.el.offsetWidth, h: label.el.offsetHeight }));
    const boxes = stack(shown.map(({ sighting: { x, y } }, i) => ({ x: x - sizes[i]!.w / 2, y: y - sizes[i]!.h, ...sizes[i]! })), width);
    shown.forEach(({ sighting, label }, i) => {
      // Glued to the head while you move; only shuffling past each other is eased.
      const offset = { x: boxes[i]!.x - sighting.x, y: boxes[i]!.y - sighting.y };
      const k = label.at ? 1 - Math.exp(-dt * 16) : 1;
      label.at ??= offset;
      label.at = { x: label.at.x + (offset.x - label.at.x) * k, y: label.at.y + (offset.y - label.at.y) * k };
      label.el.style.transform = `translate(${Math.round(sighting.x + label.at.x)}px, ${Math.round(sighting.y + label.at.y)}px)`;
      label.el.style.zIndex = String(shown.length - i);
    });
  }

  private write(worker: Worker, open: boolean): Label {
    let label = this.labels.get(worker.paneId);
    if (!label) {
      label = { el: el("div", { className: "label" }), key: "", at: null };
      this.labels.set(worker.paneId, label);
      this.layer.append(label.el);
    }
    const waited = needsYou(worker) && worker.since ? `waiting ${span(worker.since)}` : "";
    const key = JSON.stringify([goalOf(worker), worker.role, worker.mood, waited, open && lineFor(worker)]);
    if (key === label.key) return label;
    label.key = key;
    label.el.dataset.mood = worker.mood;
    const line = open ? lineFor(worker) : "";
    label.el.replaceChildren(
      el("i", { ariaLabel: MOODS[worker.mood].state }, MOODS[worker.mood].mark),
      el("b", {}, ...roleTag(worker), goalOf(worker), ...(waited ? [" ", el("small", {}, waited)] : [])),
      ...(line ? [el("p", {}, line)] : []),
      ...(open ? [el("p", { className: "how" }, "Click to talk")] : []),
    );
    return label;
  }
}
