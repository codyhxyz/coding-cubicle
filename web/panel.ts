import type { Prompt, Section, Worker } from "../bridge/types.ts";
import { fingers } from "./touch.ts";
import { ago, briefOf, el, goalOf, letter, lineFor, needsYou, own, post, roleTag, span, stateOf } from "./words.ts";

/**
 * Beside whoever you're talking to. First a card: what they're after, what's in the way, how far along they are.
 * Their words and a box for yours only come once you have a word with them.
 */
export class Panel {
  /** Half-written messages, kept per villager until they're sent. */
  private readonly drafts = new Map<string, string>();
  private worker: Worker | null = null;
  private prompt: Prompt | null = null;
  private body = el("div");
  private asked = el("div");
  /** Whether their whole message is folded out. */
  private unfolded = false;
  private readonly result = el("p", { className: "result", role: "status" });
  /** Having a word, instead of only looking at their card. */
  chatting = false;

  constructor(readonly el: HTMLElement, private readonly on: { close: () => void; word: () => void }) {}

  get box() {
    const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = this.el;
    return { x, y, w, h };
  }

  show(worker: Worker | null, section: Section | null, portrait: string) {
    this.el.hidden = !worker;
    const same = this.worker?.paneId === worker?.paneId;
    this.worker = worker;
    if (!same) this.chatting = this.unfolded = false;
    if (!worker) return;
    this.el.dataset.mood = worker.mood;
    if (!same) {
      this.build(worker, section!, portrait);
      this.el.focus({ preventScroll: true });
      return;
    }
    // Only what they say is replaced on live updates, so a half-written message is never touched.
    const body = this.bodyOf(worker);
    const top = this.body.scrollTop;
    this.body.replaceWith(body);
    this.body = body;
    body.scrollTop = top;
    // Left alone until it changes, or a click could land on a button that was just replaced.
    if (!this.chatting || JSON.stringify(worker.prompt) === JSON.stringify(this.prompt)) return;
    const asked = this.question(worker);
    this.asked.replaceWith(asked);
    this.asked = asked;
  }

  /** From their card to a conversation. */
  chat() {
    const worker = this.worker!;
    this.chatting = true;
    const { form, text } = this.form(worker);
    const [body, asked] = [this.bodyOf(worker), this.question(worker)];
    this.body.replaceWith(body, asked);
    this.el.lastElementChild!.replaceWith(form);
    Object.assign(this, { body, asked });
    this.el.dataset.view = "chat";
    this.result.textContent = "";
    if (!fingers) text.focus({ preventScroll: true }); // or a keyboard covers them
  }

  private build(worker: Worker, section: Section, portrait: string) {
    this.body = this.bodyOf(worker);
    this.el.dataset.view = "card";
    this.el.replaceChildren(
      el("header", {}, el("img", { src: portrait, alt: "" }), el("span", {}, section.name), ...roleTag(worker), el("button", { className: "close", onclick: this.on.close }, "Walk away ", el("kbd", {}, "Esc"))),
      this.body,
      el("button", { className: "word", onclick: this.on.word }, "Have a word ", el("kbd", {}, "Enter")));
  }

  private bodyOf = (worker: Worker) => el("div", { className: "body" }, ...(this.chatting ? this.theirWords(worker) : this.card(worker)));

  /** Enough to decide whether they're worth your time now, and nothing to read. */
  private card(worker: Worker) {
    const { digest, digestError, mood, helpers } = worker;
    const { ask, heldUp } = briefOf(worker);
    const waited = worker.since ? `, ${needsYou(worker) ? span(worker.since) : `last active ${ago(worker.since)}`}` : "";
    const now = mood === "working" ? lineFor(worker) : "";
    return [
      el("h1", {}, goalOf(worker)),
      el("p", { className: "state" }, stateOf(worker) + waited),
      ...(digestError ? [el("p", {}, digestError)] : []),
      ...(ask ? [el("div", { className: "ask" }, el("p", {}, ask), ...(heldUp ? [el("small", {}, "Holding up"), el("b", {}, heldUp)] : []))] : []),
      ...(now ? [el("p", {}, now)] : []),
      ...(helpers.length ? [el("p", {}, `${helpers.length} ${helpers.length > 1 ? "helpers" : "helper"} at work`)] : []),
      ...(digest?.tasks.length ? [el("ul", { className: "tasks" }, ...digest.tasks.map(({ text, state }) => {
        const item = el("li", {}, text);
        item.dataset.state = state;
        return item;
      }))] : []),
    ];
  }

  /** What you need to answer them. The rest of what they said stays folded away. */
  private theirWords(worker: Worker) {
    const { lastSaid, lastPrompt } = worker;
    const { ask, facts } = briefOf(worker);
    const whole = el("details", { open: this.unfolded },
      el("summary", {}, "Everything they said"),
      el("p", { className: "said" }, ...marked(lastSaid)),
      ...(lastPrompt ? [el("p", { className: "yours" }, el("b", {}, "You said "), lastPrompt)] : []));
    whole.ontoggle = () => (this.unfolded = whole.open);
    return [
      el("h1", {}, ask || goalOf(worker)),
      ...(facts.length ? [el("ul", { className: "facts" }, ...facts.map((fact) => el("li", {}, fact)))] : []),
      ...(lastSaid ? [whole] : []),
    ];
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
    // Words typed at a menu that takes none would press its keys.
    this.el.classList.toggle("wordless", prompt !== null && !own(prompt));
    if (!prompt) return el("div", { hidden: true });
    const { text, options } = prompt;
    return el("div", { className: "prompt" },
      el("p", {}, text),
      ...options.filter((option) => !option.typed).map(({ label, detail, checked }) =>
        el("button", { type: "button", onclick: () => this.send("/answer", { paneId, text, label }, "They got it") },
          ...(checked === null ? [] : [checked ? "☑ " : "☐ "]), label, ...(detail ? [el("small", {}, detail)] : []))),
      ...(options.length ? [] : [el("small", {}, "This one can only be answered in herdr.")]));
  }

  private form({ paneId, role, lastPrompt }: Worker) {
    const invite = lastPrompt ? "Tell them something" : role === "manager" ? "What should they take care of?" : "What should they work on?";
    const text = el("textarea", { placeholder: invite, ariaLabel: "Message", value: this.drafts.get(paneId) ?? "", rows: 2 });
    const form = el("form", {}, text,
      el("div", { className: "buttons" },
        el("button", { type: "button", onclick: () => this.send("/open", { paneId }, "Opened in herdr") }, "Open in herdr"),
        this.result,
        el("button", { type: "submit" }, "Send")));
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
