import type { Shown, Worker } from "../bridge/types.ts";
import { cross, el } from "./words.ts";

/** Where something is on your screen. */
type Rect = { x: number; y: number; w: number; h: number };

const TAB = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 5h6v6M19 5l-9 9M10 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4" /></svg>`;

/** What an agent has on their monitor, up close. It's their work and not the office's, so a page is kept in a box it can't get out of; see exhibits.ts. */
export class Viewer {
  /** Whose monitor you're at. */
  paneId: string | null = null;
  private shown: Shown | null = null;
  private readonly still = matchMedia("(prefers-reduced-motion: reduce)");

  constructor(private readonly sheet: HTMLElement, private readonly on: { faceOf: (look: number) => string; close: () => void; seen: (id: string) => void }) {
    addEventListener("message", ({ source, data }) => {
      const frame = this.sheet.querySelector("iframe");
      if (frame && source === frame.contentWindow && data === "close") on.close();
    });
  }

  get open() {
    return !this.sheet.hidden;
  }

  /** `from` is where their monitor is, so it seems to come out of that. */
  start(worker: Worker, from: Rect | null) {
    this.paneId = worker.paneId;
    this.sheet.hidden = false;
    this.show(worker);
    this.sheet.focus();
    if (!from || this.still.matches) return;
    const { x, y, width, height } = this.sheet.getBoundingClientRect();
    const small = `translate(${from.x + from.w / 2 - x - width / 2}px, ${from.y + from.h / 2 - y - height / 2}px) scale(${from.w / width}, ${from.h / height})`;
    this.sheet.animate({ transform: [small, "none"], opacity: [0.4, 1] }, { duration: 300, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
  }

  hide() {
    this.sheet.hidden = true;
    this.sheet.replaceChildren(); // or a page goes on running
    this.paneId = this.shown = null;
  }

  /** If they put up something else while you're looking, that's what you see. */
  show({ shown, look }: Worker) {
    if (!shown || shown.id === this.shown?.id) return;
    this.shown = shown;
    const { id, title, kind } = shown;
    const src = `/shown/${id}`;
    const page = () => {
      const frame = el("iframe", { title });
      frame.setAttribute("sandbox", "allow-scripts allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox");
      frame.src = src;
      return frame;
    };
    this.sheet.replaceChildren(
      el("header", {},
        el("img", { src: this.on.faceOf(look), alt: "" }),
        el("h1", {}, title),
        el("a", { href: src, target: "_blank", rel: "noreferrer", ariaLabel: "Open in a tab of its own", innerHTML: TAB }),
        cross(this.on.close)),
      el("div", { className: "exhibit" }, kind === "page" ? page() : el("img", { src, alt: title })));
    this.on.seen(id);
  }
}
