import type { Section, Task, Worker } from "../bridge/types.ts";
import { ago, el, goalOf, MOODS } from "./words.ts";

/** One conversation, beside the villager you're talking to. */
export class Panel {
  /** Half-written messages, kept per villager until they're sent. */
  private readonly drafts = new Map<string, string>();
  private paneId: string | null = null;

  constructor(readonly el: HTMLElement, private readonly close: () => void) {}

  get box() {
    const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = this.el;
    return { x, y, w, h };
  }

  show(worker: Worker | null, section: Section | null, portrait: string) {
    this.el.hidden = !worker;
    if (!worker) {
      this.paneId = null;
      return;
    }
    const details = this.details(worker, section!, portrait);
    if (this.paneId === worker.paneId) {
      // Only the details are replaced on live updates, so a half-written message is never touched.
      const top = this.el.firstElementChild!.scrollTop;
      this.el.firstElementChild!.replaceWith(details);
      details.scrollTop = top;
    } else {
      this.paneId = worker.paneId;
      const { form, text } = this.form(worker.paneId);
      this.el.replaceChildren(details, form);
      text.focus({ preventScroll: true });
    }
    this.el.dataset.mood = worker.mood;
  }

  private details(worker: Worker, section: Section, portrait: string) {
    const { digest, mood } = worker;
    const part = (title: string, ...body: Node[]) => el("section", {}, el("h2", {}, title), ...body);
    const list = (items: { text: string; state: Task["state"] }[]) =>
      el("ul", {}, ...items.map(({ text, state }) => {
        const item = el("li", {}, text);
        item.dataset.state = state;
        return item;
      }));
    const said = worker.lastSaid ? [part("They last said", el("p", { className: "said" }, ...marked(worker.lastSaid)))] : [];
    const waiting = mood === "asking" || mood === "blocked" || mood === "finished";
    return el("div", { className: "details" },
      el("header", {}, el("img", { src: portrait, alt: "" }), el("span", {}, section.name), el("button", { className: "close", onclick: this.close }, "Walk away ", el("kbd", {}, "Esc"))),
      el("h1", {}, goalOf(worker)),
      el("p", { className: "state" }, MOODS[mood].state + (worker.since ? `, last active ${ago(worker.since)}` : "")),
      ...(worker.digestError ? [el("p", {}, worker.digestError)] : []),
      ...(digest?.ask && (mood === "asking" || mood === "finished") ? [el("p", { className: "ask" }, digest.ask)] : []),
      ...(worker.now ? [part("Right now", el("p", {}, worker.now))] : []),
      // To answer someone you need their words; to check on them you need their list.
      ...(waiting ? said : []),
      ...(worker.helpers.length ? [part("Helpers", list(worker.helpers.map((text) => ({ text, state: "doing" }))))] : []),
      ...(digest?.tasks.length ? [part("Tasks", list(digest.tasks))] : []),
      ...(waiting ? [] : said),
      ...(worker.lastPrompt ? [part("You last said", el("p", { className: "said" }, worker.lastPrompt))] : []));
  }

  private form(paneId: string) {
    const text = el("textarea", { placeholder: "Tell them something", ariaLabel: "Message", value: this.drafts.get(paneId) ?? "" });
    const result = el("p", { className: "result", role: "status" });
    const send = async (path: string, body: object, success: string) => {
      result.textContent = "Sending…";
      const response = await fetch(path, { method: "POST", body: JSON.stringify(body) });
      const reply = await response.json();
      result.textContent = reply.error ? `Not sent: ${reply.error}` : success;
      return !reply.error;
    };
    const form = el("form", {}, text,
      el("div", { className: "buttons" },
        el("button", { type: "button", onclick: () => send("/open", { paneId }, "Opened in herdr") }, "Open in herdr"),
        el("button", { type: "submit" }, "Tell them")),
      result);
    text.oninput = () => this.drafts.set(paneId, text.value);
    form.onsubmit = async (event: SubmitEvent) => {
      event.preventDefault();
      const message = text.value.trim();
      if (!message || !(await send("/tell", { paneId, text: message }, "They got it"))) return;
      // Anything typed while it was sending is the next message.
      text.value = text.value.trim() === message ? "" : text.value;
      this.drafts.set(paneId, text.value);
    };
    text.onkeydown = (event: KeyboardEvent) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        form.requestSubmit();
      }
    };
    return { form, text };
  }
}

/** Agents write Markdown. Tables, bold, code and links are worth showing; the rest reads fine as it is. */
function marked(text: string): (Node | string)[] {
  return text.split(/(\n*(?:^\|.*\|[ \t]*\n?){2,}\n*|^```[^\n]*\n[\s\S]*?^```|\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:[^)\s]+\)|^#+ .+$)/m).map((bit) => {
    if (/^\s*\|.*\|\s*\n\|/.test(bit)) return table(bit);
    const block = bit.match(/^```.*\n([\s\S]*?)\n?```$/);
    if (block) return el("pre", {}, block[1]!);
    const link = bit.match(/^\[(.+)\]\((https?:.+)\)$/);
    if (link) return el("a", { href: link[2], target: "_blank", rel: "noreferrer" }, link[1]!);
    if (/^\*\*.+\*\*$/.test(bit)) return el("strong", {}, ...marked(bit.slice(2, -2)));
    if (/^`.+`$/.test(bit)) return el("code", {}, bit.slice(1, -1));
    if (/^#+ /.test(bit)) return el("strong", {}, bit.replace(/^#+ /, ""));
    return bit;
  });
}

function table(text: string): HTMLElement {
  const rows = text.trim().split("\n").map((row) => row.trim().slice(1, -1).split(/(?<!\\)\|/).map((cell) => cell.trim()));
  const [head, ...body] = rows.filter((cells) => !cells.every((cell) => /^:?-+:?$/.test(cell)));
  const line = (cells: string[], tag: "th" | "td") => el("tr", {}, ...cells.map((cell) => el(tag, {}, ...marked(cell))));
  return el("table", {}, el("thead", {}, line(head!, "th")), el("tbody", {}, ...body.map((cells) => line(cells, "td"))));
}
