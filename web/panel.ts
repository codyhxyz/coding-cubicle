import type { Prompt, Section, Task, Worker } from "../bridge/types.ts";
import { fingers } from "./touch.ts";
import { ago, el, goalOf, letter, post, roleTag, stateOf } from "./words.ts";

/** One conversation, beside the villager you're talking to. */
export class Panel {
  /** Half-written messages, kept per villager until they're sent. */
  private readonly drafts = new Map<string, string>();
  private paneId: string | null = null;
  private prompt: Prompt | null = null;
  private readonly result = el("p", { className: "result", role: "status" });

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
      // Left alone until it changes, or a click could land on a button that was just replaced.
      if (JSON.stringify(worker.prompt) !== JSON.stringify(this.prompt)) this.el.children[1]!.replaceWith(this.question(worker));
    } else {
      this.paneId = worker.paneId;
      this.result.textContent = "";
      const { form, text } = this.form(worker);
      this.el.replaceChildren(details, this.question(worker), form);
      if (!fingers) text.focus({ preventScroll: true }); // or a keyboard covers them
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
      el("header", {}, el("img", { src: portrait, alt: "" }), el("span", {}, section.name), ...roleTag(worker), el("button", { className: "close", onclick: this.close }, "Walk away ", el("kbd", {}, "Esc"))),
      el("h1", {}, goalOf(worker)),
      el("p", { className: "state" }, stateOf(worker) + (worker.since ? `, last active ${ago(worker.since)}` : "")),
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

  private async send(path: string, body: object, success: string) {
    this.result.textContent = "Sending…";
    const problem = await post(path, body).then(() => "", (error: Error) => error.message);
    this.result.textContent = problem ? `Not sent: ${problem}` : success;
    return !problem;
  }

  /** What their terminal is asking, with its options as buttons. The one you fill in is the message box. */
  private question({ paneId, prompt }: Worker) {
    this.prompt = prompt;
    if (!prompt) return el("div", { hidden: true });
    const { text, options } = prompt;
    return el("div", { className: "prompt" },
      el("p", {}, text),
      ...options.filter((option) => !option.typed).map(({ label, detail, checked }) =>
        el("button", { type: "button", onclick: () => this.send("/answer", { paneId, text, label }, "They got it") },
          ...(checked === null ? [] : [checked ? "☑ " : "☐ "]), label, ...(detail ? [el("small", {}, detail)] : []))),
      ...(options.some((option) => option.typed) ? [el("small", {}, "Or answer in your own words below.")] : []),
      ...(options.length ? [] : [el("small", {}, "This one can only be answered in herdr.")]));
  }

  private form({ paneId, role, lastPrompt }: Worker) {
    const invite = lastPrompt ? "Tell them something" : role === "manager" ? "What should they take care of?" : "What should they work on?";
    const text = el("textarea", { placeholder: invite, ariaLabel: "Message", value: this.drafts.get(paneId) ?? "" });
    const form = el("form", {}, text,
      el("div", { className: "buttons" },
        el("button", { type: "button", onclick: () => this.send("/open", { paneId }, "Opened in herdr") }, "Open in herdr"),
        el("button", { type: "submit" }, "Tell them")),
      this.result);
    text.oninput = () => this.drafts.set(paneId, text.value);
    form.onsubmit = async (event: SubmitEvent) => {
      event.preventDefault();
      const message = text.value.trim();
      if (!message) return;
      if (!(await this.send(...letter(paneId, this.prompt, message), "They got it"))) return;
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
