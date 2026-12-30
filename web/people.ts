import type { Town, Worker } from "../bridge/types.ts";
import { cross, el, goalOf, goneQuiet, lineFor, needsYou, roleTag, span, stateOf } from "./words.ts";

type Handlers = { faceOf: (look: number) => string; visit: (paneId: string) => void; close: () => void };

/** Longest wait first. */
const byWait = (a: Worker, b: Worker) => (a.since ?? 0) - (b.since ?? 0);
/** Where they sit, so whoever you're after is where you saw them last. */
const bySeat = (a: Worker, b: Worker) => a.area - b.area || a.desk - b.desk;

/** Everyone, once: whoever could use you first, and then the rest. */
export function lineUp({ workers }: Town) {
  const pick = (test: (worker: Worker) => boolean, order = byWait) => workers.filter(test).sort(order);
  return {
    needing: pick(needsYou),
    stuck: pick(goneQuiet),
    finished: pick(({ mood }) => mood === "finished"),
    working: pick((worker) => ["working", "reading", "unknown"].includes(worker.mood) && !goneQuiet(worker), bySeat),
    resting: pick(({ mood }) => mood === "resting", bySeat),
  };
}

export const needing = (count: number, more = "") => `${count} ${more}need${count === 1 ? "s" : ""} you`;

/** Everyone in the office on one sheet, whoever needs you on top, to go from one to the other. Up, down and Tab move, Enter goes there. */
export class People {
  private order: string[] = [];
  /** Who you were with when you opened it. */
  private from: string | null = null;

  constructor(private readonly el: HTMLElement, private readonly on: Handlers) {
    // Kept from your feet, or an arrow walks you off.
    el.addEventListener("keydown", (event) => {
      if (event.code !== "ArrowDown" && event.code !== "ArrowUp") return;
      event.preventDefault();
      event.stopPropagation();
      this.move(event.code === "ArrowDown" ? 1 : -1);
    });
  }

  get open() {
    return !this.el.hidden;
  }

  hide() {
    this.el.hidden = true;
  }

  /** The nth on the sheet, from 1. */
  press(digit: number) {
    const paneId = this.order[digit - 1];
    if (paneId) this.on.visit(paneId);
  }

  move(by: 1 | -1) {
    const at = this.order.indexOf(this.chosen ?? "");
    const { length } = this.order;
    if (length) this.choose(this.order[at < 0 ? (by > 0 ? 0 : length - 1) : (at + by + length) % length]!);
  }

  private get rows() {
    return [...this.el.querySelectorAll<HTMLButtonElement>(".row")];
  }
  private get chosen() {
    return this.rows.find((row) => row === document.activeElement)?.dataset.pane ?? null;
  }
  private choose(paneId: string | null, preventScroll = false) {
    this.rows.find((row) => row.dataset.pane === paneId)?.focus({ preventScroll });
  }

  /** Whoever is on top is chosen already, unless that's who you were with. */
  start(town: Town, from: string | null) {
    this.from = from;
    this.el.hidden = false;
    this.show(town);
    this.el.scrollTop = 0;
    this.choose(this.order.find((paneId) => paneId !== from) ?? null);
  }

  show(town: Town) {
    const { needing: waiting, stuck, finished, working, resting } = lineUp(town);
    this.order = [...waiting, ...stuck, ...finished, ...working, ...resting].map(({ paneId }) => paneId);
    const row = (worker: Worker, line: string, wait: boolean) => {
      const { paneId, sectionId, look, mood, since } = worker;
      const place = this.order.indexOf(paneId) + 1;
      const button = el("button", { className: "row", onclick: () => this.on.visit(paneId), onpointermove: () => this.choose(paneId, true) },
        el("kbd", {}, place < 10 ? String(place) : ""),
        el("img", { src: this.on.faceOf(look), alt: "" }),
        el("span", {}, el("b", {}, ...roleTag(worker), goalOf(worker)), ...(line ? [el("small", {}, line)] : [])),
        el("span", { className: "where" }, town.sections.find(({ id }) => id === sectionId)!.name, ...(paneId === this.from ? [el("small", {}, "You're with them")] : wait && since ? [el("small", {}, span(since))] : [])));
      Object.assign(button.dataset, { mood, pane: paneId });
      return button;
    };
    const group = (name: string, workers: Worker[], describe: (worker: Worker) => string, wait = false) =>
      workers.length ? [el("h2", {}, name), ...workers.map((worker) => row(worker, describe(worker), wait))] : [];
    const says = (worker: Worker) => lineFor(worker) || stateOf(worker);
    const { scrollTop } = this.el;
    const { chosen } = this;
    this.el.replaceChildren(
      el("header", {}, el("h1", {}, waiting.length ? needing(waiting.length) : "Nobody needs you"), cross(this.on.close)),
      ...group("Waiting for you", waiting, says, true),
      ...group("May be stuck", stuck, says, true),
      ...group("Finished, ready to check", finished, says, true),
      ...group("Working, nothing needed", working, (worker) => (worker.mood === "working" ? lineFor(worker) : stateOf(worker))),
      ...group("Asleep", resting, stateOf));
    this.el.scrollTop = scrollTop;
    this.choose(chosen, true);
  }
}
