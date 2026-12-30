import type { Branch, Opening } from "../bridge/staff.ts";
import { OFFICE, type Section, type Town, type Worker } from "../bridge/types.ts";
import { areasOf } from "./areas.ts";
import { ASSISTANT, el, goalOf, post, roleTag, stateOf } from "./words.ts";

type Pictures = { portraitOf: (emblem: number) => string; faceOf: (look: number) => string; deskOf: (manager: boolean) => string };
type Handlers = Pictures & { hire: (opening: Opening, where: string) => void; fire: (worker: Worker) => void; close: () => void };
type Card = { key: string; picture?: string; title: (Node | string)[]; note?: string; mood?: Worker["mood"]; off?: boolean; /** Not about anybody, so nobody leaving crosses it off. */ always?: boolean; pick: () => void };

/** Cards to hire or fire with, each with its number. Hiring and firing are always about where you're standing. */
export class Menu {
  kind: "hire" | "fire" | null = null;
  private cards: Card[] = [];
  /** One step back, if there is one. */
  private up: (() => void) | null = null;

  constructor(private readonly el: HTMLElement, private readonly on: Handlers) {}

  close() {
    this.kind = null;
    this.el.hidden = true;
  }

  /** Returns false if this was the first step. */
  back(): boolean {
    const up = this.up;
    up?.();
    return up !== null;
  }

  /** Number keys. */
  press(digit: number) {
    const card = this.cards[digit - 1];
    if (card && !card.off) card.pick();
  }

  hire(town: Town, section: Section | null) {
    this.kind = "hire";
    const zone = section?.id === OFFICE ? null : section;
    const managed = town.workers.some((w) => w.role === "manager" && w.sectionId === (zone?.id ?? OFFICE));
    const sectionId = zone?.id ?? null;
    const where = zone?.name ?? "the general office";
    this.show(zone, "Hire", [
      { key: "manager", picture: this.on.deskOf(true), title: [zone ? "Manager" : ASSISTANT], off: managed, note: managed ? "There's one here already" : zone ? "Runs this area" : "Runs the entire office and reports to you", pick: () => this.on.hire({ role: "manager", sectionId }, where) },
      { key: "employee", picture: this.on.deskOf(false), title: ["Employee"], note: zone ? "Takes a desk here" : "Starts a new branch", pick: () => (zone ? this.on.hire({ role: "employee", sectionId }, where) : this.nameBranch(() => this.hire(town, section))) },
    ]);
  }

  /** Whoever you were looking at when you asked, so there's only yes or no left to say. */
  confirm(worker: Worker, section: Section) {
    this.kind = "fire";
    const about = el("div", { className: "about" },
      el("img", { src: this.on.faceOf(worker.look), alt: "" }),
      el("b", {}, ...roleTag(worker), goalOf(worker)),
      el("small", {}, stateOf(worker)));
    about.dataset.mood = worker.mood;
    this.show(section.id === OFFICE ? null : section, "Fire", [
      { key: worker.paneId, title: ["Yes, fire them"], note: worker.hostsOffice ? "This office closes with them" : "Ends their session now", pick: () => this.on.fire(worker) },
      { key: "no", title: ["No"], note: "They can stay", always: true, pick: this.on.close },
    ], { about });
  }

  /** In an area: everyone there. In the general office: the assistant manager, and the areas to choose from. */
  fire(town: Town, section: Section | null) {
    this.kind = "fire";
    const person = (worker: Worker): Card => ({
      key: worker.paneId,
      picture: this.on.faceOf(worker.look),
      title: [...roleTag(worker), goalOf(worker)],
      note: worker.hostsOffice ? "This office closes with them" : stateOf(worker),
      mood: worker.mood,
      pick: () => this.on.fire(worker),
    });
    const inSection = (id: string) => areasOf(town).filter((a) => a.section.id === id).flatMap((a) => a.members).map(person);
    const warning = "This will immediately terminate the session you select. Post-mortems will be reviewed by any managers.";
    if (section && section.id !== OFFICE) return this.show(section, "Fire", inSection(section.id), { warning });
    this.show(null, "Fire", [
      ...inSection(OFFICE),
      ...town.sections.filter(({ id }) => id !== OFFICE).map((s): Card => {
        const people = inSection(s.id);
        return {
          key: s.id,
          picture: this.on.portraitOf(s.emblem),
          title: [s.name],
          note: people.length === 1 ? "1 agent" : `${people.length} agents`,
          pick: () => this.show(s, "Fire", people, { warning, up: () => this.fire(town, section) }),
        };
      }),
    ], { warning });
  }

  /** The cards stay as they were when the menu opened, so a number never comes to mean somebody else. Who left is crossed off. */
  update(town: Town) {
    if (this.kind !== "fire") return;
    for (const card of this.cards) {
      if (card.always || town.workers.some((w) => w.paneId === card.key) || town.sections.some((s) => s.id === card.key)) continue;
      card.off = true;
      const button = this.el.querySelector<HTMLButtonElement>(`[data-key="${card.key}"]`)!;
      button.disabled = true;
      button.querySelector("small")!.textContent = "Already left";
    }
  }

  private show(zone: Section | null, verb: string, cards: Card[], { warning, about, up }: { warning?: string; about?: HTMLElement; up?: () => void } = {}) {
    this.cards = cards;
    this.up = up ?? null;
    this.el.replaceChildren(
      this.header(zone, verb),
      ...(warning ? [el("p", { className: "warning", role: "status" }, warning)] : []),
      ...(about ? [about] : []),
      el("div", { className: "cards" }, ...cards.map((card, i) => {
        const button = el("button", { className: "card", disabled: card.off ?? false, onclick: card.pick },
          ...(card.picture ? [el("img", { src: card.picture, alt: "" })] : []),
          el("b", {}, ...card.title),
          el("small", {}, card.note ?? ""),
          ...(i < 9 ? [el("kbd", {}, String(i + 1))] : []));
        button.dataset.key = card.key;
        if (card.mood) button.dataset.mood = card.mood;
        return button;
      })));
    this.el.dataset.kind = this.kind!;
    this.el.hidden = false;
  }

  private header(zone: Section | null, verb: string) {
    return el("header", {},
      ...(zone ? [el("img", { src: this.on.portraitOf(zone.emblem), alt: "" })] : []),
      el("h1", {}, zone?.name ?? "General office"),
      el("span", {}, verb),
      el("button", { className: "close", onclick: this.on.close }, "Close ", el("kbd", {}, "Esc")));
  }

  /** The last step of starting a branch: what it's called, and which folder that makes it. */
  private nameBranch(up: () => void) {
    this.cards = [];
    this.up = up;
    const input = el("input", { placeholder: "Name the new branch", ariaLabel: "Name of the new branch", autocomplete: "off", spellcheck: false, maxLength: 60 });
    const folder = el("p", { className: "folder", role: "status" });
    const button = el("button", { type: "submit", disabled: true }, "Hire");
    const form = el("form", {}, input, button, folder);
    input.oninput = async () => {
      const name = input.value;
      button.disabled = true;
      if (!name.trim()) return folder.replaceChildren();
      const [line, ok] = await post<Branch>("/branch", { name }).then(
        (branch) => [branch.taken ? `${branch.name} is already on the floor` : `${branch.exists ? "Works in" : "Makes a new folder,"} ${branch.path}`, !branch.taken] as const,
        (error: Error) => [error.message, false] as const,
      );
      if (name !== input.value) return; // an answer about something you've typed past
      folder.textContent = line;
      button.disabled = !ok;
    };
    form.onsubmit = (event: SubmitEvent) => {
      event.preventDefault();
      if (!button.disabled) this.on.hire({ role: "employee", sectionId: null, name: input.value }, input.value.trim());
    };
    this.el.replaceChildren(this.header(null, "Hire"), form);
    input.focus();
  }
}
