import { invent } from "./town.ts";

/** Puts the invented office inside the page, for the public site: no server, and everyone who visits gets an office of their own. */
const pages = new Set<Alone>();
const { town, answers, vitals } = invent(() => pages.forEach((page) => page.show()));

/** Stands in for both streams: the office itself, and what everyone costs while you hold the clipboard. */
class Alone extends EventTarget {
  onmessage: ((event: { data: string }) => void) | null = null;
  private readonly timer: Timer | undefined;
  constructor(private readonly path: string) {
    super();
    if (path === "/vitals") this.timer = setInterval(this.show, 2000);
    else pages.add(this);
    queueMicrotask(this.show);
  }
  show = () => this.onmessage?.({ data: JSON.stringify(this.path === "/vitals" ? vitals() : town) });
  close() {
    clearInterval(this.timer);
    pages.delete(this);
  }
}

Object.assign(globalThis, {
  EventSource: Alone,
  fetch: async (path: string, { body }: { body: string }) => Response.json(answers[path]!(JSON.parse(body))),
});
