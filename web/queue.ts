import type { Section, Town, Worker } from "../bridge/types.ts";
import { briefOf, el, goalOf, goneQuiet, MOODS, needsYou, span, taskOf } from "./words.ts";

type Handlers = { portraitOf: (emblem: number) => string; visit: (paneId: string) => void; close: () => void };

/** Longest wait first. */
export const byWait = (a: Worker, b: Worker) => (a.since ?? 0) - (b.since ?? 0);

/** Everyone who could use you, in the order they're listed. */
export const lineUp = ({ workers }: Town) => {
  const pick = (test: (worker: Worker) => boolean) => workers.filter(test).sort(byWait);
  return { blocked: pick(needsYou), quiet: pick(goneQuiet), finished: pick(({ mood }) => mood === "finished") };
};

/** Who is stuck and what that holds up, on one sheet, so you can pick who to see first. */
export class Queue {
  private order: string[] = [];

  constructor(private readonly el: HTMLElement, private readonly on: Handlers) {}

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

  show(town: Town) {
    const { blocked, quiet, finished } = lineUp(town);
    this.order = [...blocked, ...quiet, ...finished].map(({ paneId }) => paneId);
    const row = (worker: Worker, title: string, line: string) => {
      const section = town.sections.find(({ id }) => id === worker.sectionId) as Section;
      const tasks = worker.digest?.tasks ?? [];
      const place = this.order.indexOf(worker.paneId) + 1;
      const steps = el("span", { className: "steps", title: `${tasks.filter(({ state }) => state === "done").length} of ${tasks.length} steps done` }, ...tasks.map(({ state }) => {
        const step = el("i");
        step.dataset.state = state;
        return step;
      }));
      const button = el("button", { className: "row", onclick: () => this.on.visit(worker.paneId) },
        el("kbd", {}, place < 10 ? String(place) : ""),
        el("img", { src: this.on.portraitOf(section.emblem), alt: section.name, title: section.name }),
        el("span", {}, el("b", {}, title), ...(line ? [el("small", {}, line)] : [])),
        el("span", { className: "wait" }, worker.since ? span(worker.since) : "", steps));
      button.dataset.mood = worker.mood;
      return button;
    };
    const group = (name: string, workers: Worker[], describe: (worker: Worker) => [title: string, line: string]) =>
      workers.length ? [el("h2", {}, name), ...workers.map((worker) => row(worker, ...describe(worker)))] : [];
    const { scrollTop } = this.el;
    const focused = [...this.el.querySelectorAll("button")].indexOf(document.activeElement as HTMLButtonElement);
    this.el.replaceChildren(
      el("header", {}, el("h1", {}, blocked.length ? `${blocked.length} waiting for you` : "Nobody is waiting for you"), el("button", { className: "close", onclick: this.on.close }, "Close ", el("kbd", {}, "Esc"))),
      ...group("Held up, longest wait first", blocked, (worker) => {
        const { heldUp, ask } = briefOf(worker);
        return [heldUp || goalOf(worker), ask || MOODS[worker.mood].state];
      }),
      ...group("Working, but gone quiet", quiet, (worker) => [goalOf(worker), taskOf(worker)]),
      ...group("Finished, not looked at yet", finished, (worker) => [goalOf(worker), briefOf(worker).ask]));
    this.el.hidden = false;
    this.el.scrollTop = scrollTop;
    this.el.querySelectorAll("button")[focused]?.focus();
  }
}
