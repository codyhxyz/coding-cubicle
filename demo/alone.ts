import { invent } from "./town.ts";

/** Puts the invented office inside the page, for the public site: no server, and everyone who visits gets an office of their own. */
const pages = new Set<Alone>();
const { town, answers } = invent(() => pages.forEach((page) => page.show()));

class Alone extends EventTarget {
  onmessage: ((event: { data: string }) => void) | null = null;
  constructor() {
    super();
    pages.add(this);
    queueMicrotask(() => this.show());
  }
  show = () => this.onmessage?.({ data: JSON.stringify(town) });
}

Object.assign(globalThis, {
  EventSource: Alone,
  fetch: async (path: string, { body }: { body: string }) => Response.json(answers[path]!(JSON.parse(body))),
});
// Nothing here can listen, so don't ask for the microphone either.
Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: () => Promise.reject(new Error("Push-to-talk works in your own office, not in this demo")) } });
