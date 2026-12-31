import type { Section, Worker } from "../bridge/types.ts";
import { fingers } from "./touch.ts";
import { briefOf, comingOf, cross, el, failureOf, goalOf, letter, lineFor, own, post, roleTag, stateOf, steps, waitOf } from "./words.ts";

type Handlers = {
  close: () => void;
  say: (text: string) => void;
  /** Up close, at what they have on their monitor. */
  look: (paneId: string) => void;
  /** For as long as the button is down. */
  talk: (event: PointerEvent) => void;
};

const MIC = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2.5" width="6" height="11.5" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5" /></svg>`;
const SEND = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19.5V5M5.5 11.5 12 5l6.5 6.5" /></svg>`;
const WORDS = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6.5h14M5 12h14M5 17.5h8" /></svg>`;
const TERMINAL = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 7 5 5-5 5M12.5 17.5H19" /></svg>`;

/** Where text will be, once it has been read: a soft bar for every line. */
const bars = (...widths: string[]) => widths.map((width) => {
  const bar = el("span", { className: "bar" });
  bar.style.width = width;
  return bar;
});

type Picture = { file: Blob; url: string };
/** Copying words can put a picture of them along, and copying a file its name. What you meant is the words, or the file. */
function picturesIn({ files, getData }: { files: FileList; getData: (type: string) => string }) {
  const words = getData("text/plain");
  return [...files].filter(({ type, name }) => type.startsWith("image/") && (!words || words.includes(name)));
}

const still = matchMedia("(prefers-reduced-motion: reduce)");
/** Everything in the bubble that can turn up later. */
const TEXT = ".words > :is(h1, p:not(.state)), .know > .facts";

/**
 * A conversation with whoever you're with: what they say in a bubble, and under it a line of yours that is already listening.
 * There is nothing to open first. You walk up, and you type. Talking and reacting are in that same line.
 */
export class Panel {
  /** Half-written messages, kept per villager until they're sent. */
  private readonly drafts = new Map<string, string>();
  /** And the pictures that go with them. */
  private readonly pictures = new Map<string, Picture[]>();
  private worker: Worker | null = null;
  private bubble = el("div");
  /** Whether the bubble has their own words in it, instead of what they come down to. */
  private whole = false;
  /** Draws it again, once you've let go of a button. */
  private late: (() => void) | null = null;
  private pressing = false;
  private readonly text = el("textarea", { ariaLabel: "Message", rows: 1 });
  private readonly voice = el("span");
  private readonly mic = el("button", { type: "button", className: "mic", ariaLabel: "Hold to talk", innerHTML: MIC }, el("kbd", {}, "V"), this.voice);
  /** Where the reaction wheel rests while you're with someone. */
  private readonly spot = el("span", { className: "spot" });
  private readonly album = el("div", { className: "pictures" });
  private readonly line = el("form", {}, this.album, this.text, this.mic, this.spot, el("button", { type: "submit", ariaLabel: "Send", innerHTML: SEND }));

  constructor(readonly el: HTMLElement, private readonly on: Handlers) {
    this.mic.onpointerdown = on.talk;
    el.append(this.bubble, this.line);
    this.text.oninput = () => this.worker && this.drafts.set(this.worker.paneId, this.text.value);
    this.text.onkeydown = (event) => {
      if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      this.line.requestSubmit();
    };
    this.line.onsubmit = (event) => {
      event.preventDefault();
      this.send();
    };
    el.addEventListener("paste", (event) => {
      const { clipboardData: held } = event;
      if (this.add(picturesIn({ files: held!.files, getData: (type) => held!.getData(type) }))) event.preventDefault();
    });
    // Anywhere on the page, or the browser would leave the office to open what you drop.
    document.addEventListener("dragover", (event) => event.preventDefault());
    document.addEventListener("drop", (event) => {
      event.preventDefault();
      this.add([...event.dataTransfer!.files].filter(({ type }) => type.startsWith("image/")));
    });
    // Nothing changes under a click, from when you press until it has landed.
    el.addEventListener("pointerdown", (event) => (this.pressing = Boolean((event.target as Element).closest(".bubble button"))));
    for (const over of ["pointerup", "pointercancel"]) addEventListener(over, () => setTimeout(() => {
      this.pressing = false;
      this.late?.();
    }));
    // And while you point at a button up there, the bubble stays as tall as it was.
    el.addEventListener("pointerout", ({ target }) => (target as Element).closest(".tools") && setTimeout(() => {
      if (this.held && !this.pointed) this.resize(this.height, false);
    }));
    // Whatever you click here, you can go on typing. Only a selection keeps the keyboard, so you can copy it, until you type.
    el.addEventListener("mousedown", (event) => {
      if ((event.target as Element).closest("button")) event.preventDefault();
    });
    el.addEventListener("mouseup", () => {
      if (getSelection()!.isCollapsed) this.focus();
    });
    el.addEventListener("keydown", ({ key, metaKey, ctrlKey }) => {
      if (key.length === 1 && !metaKey && !ctrlKey) this.focus();
    });
  }

  get box() {
    const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = this.el;
    return { x, y, w, h };
  }

  /** The middle of the wheel's place in your line. */
  get dock() {
    const { x, y, width, height } = this.spot.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2, size: width };
  }

  /** You could type now, and haven't. */
  get blank() {
    return document.activeElement === this.text && !this.text.value;
  }

  private focus() {
    if (!fingers) (this.text.disabled ? this.el : this.text).focus({ preventScroll: true }); // or a keyboard covers them
  }

  show(worker: Worker | null, section: Section | null, portrait: string) {
    const arriving = worker?.paneId !== this.worker?.paneId;
    this.late = null;
    this.worker = worker;
    this.el.hidden = !worker;
    if (!worker) return;
    if (!arriving && this.pressing) {
      this.late = () => this.show(worker, section, portrait);
      return;
    }
    this.el.dataset.mood = failureOf(worker) && !worker.prompt && worker.mood !== "working" ? "unknown" : worker.mood; // or it looks like nothing is needed
    if (arriving) {
      this.whole = false;
      this.text.value = this.drafts.get(worker.paneId) ?? "";
      this.lay();
    }
    // Words typed at a menu that takes none would press its keys.
    const deaf = worker.prompt !== null && !own(worker.prompt);
    const freed = this.text.disabled && !deaf;
    this.text.disabled = deaf;
    this.text.placeholder = deaf ? "Pick one of these first" : this.invite(worker);
    // Left alone until it changes, or a click could land on a button that was just replaced.
    const turn = () => {
      this.whole = !this.whole;
      this.show(this.worker, section, portrait);
    };
    const bubble = this.says(worker, section!, portrait, turn);
    if (!bubble.isEqualNode(this.bubble)) {
      const turned = bubble.classList.contains("whole") !== this.bubble.classList.contains("whole");
      const fresh = arriving || turned;
      const top = fresh ? 0 : (this.bubble.querySelector(".words")?.scrollTop ?? 0);
      const before = { height: fresh ? 0 : this.height, texts: [...this.bubble.querySelectorAll(TEXT)], pointed: this.pointed };
      const choosing = this.bubble.querySelector(".options:hover")?.getBoundingClientRect().top;
      this.bubble.replaceWith(bubble);
      this.bubble = bubble;
      const words = bubble.querySelector(".words")!;
      words.scrollTop = top;
      // What you're about to pick stays where it is, even when there's so much to say that it scrolls.
      const options = bubble.querySelector(".options");
      if (choosing !== undefined && options) words.scrollTop += options.getBoundingClientRect().top - choosing;
      if (fresh) this.held = false;
      else this.settle(before);
    }
    if (arriving || freed) this.focus();
  }

  /** Whether you're pointing at a button in its corner. A new bubble doesn't know that yet, so ask before it's there. */
  private get pointed() {
    return this.bubble.querySelector(".tools:hover") !== null;
  }

  private get height() {
    return this.bubble.querySelector<HTMLElement>(".words")?.offsetHeight ?? 0;
  }

  /** Whether the bubble is kept at the height it had. It's written outside the bubble, which is compared with the next one. */
  private get held() {
    return this.el.style.getPropertyValue("--held") !== "";
  }
  private set held(on: boolean) {
    if (on) this.el.style.setProperty("--held", `${this.height}px`);
    else this.el.style.removeProperty("--held");
  }

  /** What has turned up comes in softly, and the bubble grows to fit instead of jumping. */
  private settle({ height, texts, pointed }: { height: number; texts: Element[]; pointed: boolean }) {
    this.resize(height, pointed);
    if (still.matches) return;
    for (const text of this.bubble.querySelectorAll(TEXT)) {
      if (texts.some((old) => old.isEqualNode(text))) continue;
      text.animate({ opacity: [0, 1], transform: ["translateY(5px)", "none"] }, { duration: 420, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" });
    }
  }

  /** From this height to what the words need, or only once `hold` is over. */
  private resize(from: number, hold: boolean) {
    this.held = false;
    const words = this.bubble.querySelector<HTMLElement>(".words")!;
    const to = this.height;
    if (to === from) return;
    if (hold) this.el.style.setProperty("--held", `${from}px`);
    // It opens upwards. What you can pick is at the bottom, and stays there.
    else if (!still.matches) words.animate({ height: [`${from}px`, `${to}px`], overflowY: ["hidden", "hidden"], ...(words.querySelector(".options") && { alignContent: ["end", "end"] }) }, { duration: 320, easing: "cubic-bezier(0.3, 0, 0.2, 1)" });
  }

  private invite(worker: Worker) {
    if (briefOf(worker).ask) return "Answer them";
    if (worker.lastPrompt) return "Tell them something";
    return worker.role === "manager" ? "Say what they should take care of" : "Say what they should work on";
  }

  /** Your voice, while you talk out loud. */
  hear(voice: (Node | string)[]) {
    this.mic.classList.toggle("on", voice.length > 0);
    this.voice.replaceChildren(...voice);
  }

  /** Takes back the letter you held down. */
  clear() {
    this.text.value = "";
    this.drafts.delete(this.worker!.paneId);
  }

  /** Puts pictures in your line. Returns whether it took any. */
  private add(files: Blob[]) {
    if (!files.length || !this.worker || this.text.disabled) return false;
    const { paneId } = this.worker;
    this.pictures.set(paneId, [...(this.pictures.get(paneId) ?? []), ...files.map((file) => ({ file, url: URL.createObjectURL(file) }))]);
    this.lay();
    this.focus();
    return true;
  }

  private drop(paneId: string, gone: Picture[]) {
    this.pictures.set(paneId, this.pictures.get(paneId)!.filter((one) => !gone.includes(one)));
    gone.forEach(({ url }) => URL.revokeObjectURL(url));
    if (this.worker?.paneId === paneId) this.lay();
  }

  private lay() {
    const { paneId } = this.worker!;
    this.album.replaceChildren(...(this.pictures.get(paneId) ?? []).map((one) =>
      el("figure", {}, el("img", { src: one.url, alt: "Picture to send" }), el("button", { type: "button", className: "close", ariaLabel: "Take it out", onclick: () => this.drop(paneId, [one]) }))));
  }

  /** Gives them what you say, along with the pictures in your line. */
  async give(paneId: string, path: string, body: object) {
    const mine = this.pictures.get(paneId) ?? [];
    const pictures = await Promise.all(mine.map(({ file }) => post<{ id: string }>("/picture", file).then(({ id }) => id)));
    await post(path, { ...body, pictures });
    if (mine.length) this.drop(paneId, mine);
  }

  private async send() {
    const { paneId, prompt } = this.worker!;
    const message = this.text.value.trim();
    if (!message && !this.pictures.get(paneId)?.length) return;
    if (!(await this.tried(this.give(paneId, ...letter(paneId, prompt, message)), "They got it"))) return;
    // Anything typed while it was sending is the next message, and by now you may be with someone else.
    if (this.drafts.get(paneId)?.trim() === message) this.drafts.delete(paneId);
    if (this.worker?.paneId === paneId) this.text.value = this.drafts.get(paneId) ?? "";
  }

  private ask = (path: string, body: object, success = "They got it") => this.tried(post(path, body), success);
  private async tried(sending: Promise<unknown>, success: string) {
    const problem = await sending.then(() => "", (error: Error) => error.message);
    this.on.say(problem ? `Not sent: ${problem}` : success);
    return !problem;
  }

  /** Their side of it: the one thing they want and what you have to know, or, turned over, what was really said. */
  private says(worker: Worker, section: Section, portrait: string, turn: () => void) {
    const { paneId, digest, helpers, lastSaid, lastPrompt, mood, prompt, shown } = worker;
    const { ask, facts, heldUp } = briefOf(worker);
    const coming = comingOf(worker);
    const failure = failureOf(worker);
    const wait = waitOf(worker);
    const now = ask ? "" : lineFor(worker);
    const tasks = digest?.tasks ?? [];
    const more = Boolean(lastSaid || tasks.length);
    const whole = this.whole && more;
    // On both sides, or you'd say Yes without seeing to what.
    const asked = prompt ? [el("p", { className: "prompt" }, prompt.text.replace(/\n{2,}/g, "\n"))] : [];
    const tool = (ariaLabel: string, innerHTML: string, onclick: () => void) => el("button", { type: "button", ariaLabel, innerHTML, onclick });
    const turner = tool(whole ? "In short" : lastSaid ? "Full message" : "All steps", WORDS, turn);
    turner.ariaPressed = String(whole);
    return el("div", { className: whole ? "bubble whole" : "bubble" },
      el("header", {}, el("img", { src: portrait, alt: "" }), el("span", {}, section.name), ...roleTag(worker), ...(whole || (ask || coming.needs) && !coming.goal ? [el("b", {}, goalOf(worker))] : [])),
      el("div", { className: "words", ariaBusy: String(coming.needs || coming.goal) },
        el("p", { className: "state" }, stateOf(worker) + (wait && `, ${wait}`), steps(worker)),
        ...(whole ? [el("div", { className: "talk" },
          ...(lastPrompt ? [el("p", { className: "yours" }, lastPrompt)] : []),
          ...(tasks.length ? [el("ul", { className: "tasks" }, ...tasks.map(({ text, state }) => {
            const item = el("li", {}, text);
            item.dataset.state = state;
            return item;
          }))] : []),
          ...(lastSaid ? [el("div", { className: "said" }, ...marked(lastSaid))] : [])),
          ...asked] : [
          !ask && (coming.needs || coming.goal) ? el("h1", { ariaLabel: `${coming.needs ? stateOf(worker) : goalOf(worker)}` }, ...bars("62%")) : el("h1", {}, ask || goalOf(worker)),
          ...(failure ? [el("p", {}, failure)] : []),
          ...(facts.length || heldUp || prompt || coming.needs ? [el("div", { className: "know" },
            el("ul", { className: "facts" }, ...(coming.needs ? ["74%", "52%"].map((width) => el("li", {}, ...bars(width))) : facts.map((fact) => el("li", {}, fact))), ...(heldUp ? [el("li", { className: "held" }, "Holding up ", el("b", {}, heldUp))] : [])),
            ...asked)] : []),
          ...(now ? [el("p", {}, now)] : coming.goal && mood === "working" ? [el("p", {}, ...bars("34%"))] : []),
          ...(helpers.length ? [el("p", {}, `${helpers.length} ${helpers.length > 1 ? "helpers" : "helper"} at work`)] : []),
          ...(mood === "working" && lastPrompt ? [el("p", { className: "short" }, el("b", {}, "You said "), lastPrompt)] : []),
        ]),
        ...(shown ? [el("button", { type: "button", className: "shown", onclick: () => this.on.look(paneId) },
          el("img", { src: `/shown/${shown.id}/still`, alt: "" }), el("span", {}, el("b", {}, shown.title), el("small", {}, shown.seen ? "Look again" : "Look at it")))] : []),
        ...this.options(worker)),
      el("div", { className: "tools" },
        ...(more ? [turner] : []),
        tool("Open in herdr", TERMINAL, () => this.ask("/open", { paneId }, "Opened in herdr")),
        cross(this.on.close)));
  }

  /** What you can pick in their terminal. The one you fill in is your line. */
  private options({ paneId, prompt }: Worker) {
    if (!prompt) return [];
    const { text, options } = prompt;
    return [
      el("div", { className: "options" }, ...options.filter((option) => !option.typed).map(({ label, detail, checked }) =>
        el("button", { type: "button", onclick: () => this.ask("/answer", { paneId, text, label }) },
          ...(checked === null ? [] : [checked ? "☑ " : "☐ "]), label, ...(detail ? [el("small", {}, detail)] : [])))),
      ...(options.length ? [] : [el("p", {}, "This one can only be answered in herdr.")]),
    ];
  }
}

/** Agents write Markdown. Tables, bold, code and links are worth showing; the rest reads fine as it is. */
function marked(text: string): (Node | string)[] {
  return text.split(/(\n*(?:^\|.*\|[ \t]*\n?){2,}\n*|\n*^```[^\n]*\n[\s\S]*?^```\n*|\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:[^)\s]+\)|^#+ .+$)/m).map((bit) => {
    if (/^\s*\|.*\|\s*\n\|/.test(bit)) return table(bit);
    const block = bit.trim().match(/^```.*\n([\s\S]*?)\n?```$/);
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
