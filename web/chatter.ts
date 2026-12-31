import type { Worker } from "../bridge/types.ts";
import { stack, type Box, type Sighting } from "./labels.ts";
import type { Manner } from "./villager.ts";
import { el } from "./words.ts";

/** Seconds: how long someone thinks about it in front of you before they get back to work, and how long you get to see their nod. What they say later still pops up. */
const PATIENCE = 25, NOD = 1.1;
/** Seconds a sentence stays, and more for every letter. If you never look their way, it's gone after a while. */
const STAYS = 2.6, PER_LETTER = 0.055, UNSEEN = 60;
/** Seconds that comes to for the sentence you usually get, of 80 letters. */
export const USUAL = STAYS + 80 * PER_LETTER;
/** Pixels: between a head and its bubble, and between bubbles and the edge of the screen. */
const GAP = 14, EDGE = 10;
/** Metres from the middle of a head to beside it, and from its top down to its mouth. */
const CHEEK = 0.55, MOUTH = 0.45;
/** And from its top down to under the chin. */
const CHIN = 1.06;
/** Seconds between two words. */
const WORD = 0.055;
/** And from when the bubble is there until its nth word is, from 0. */
export const popsAt = (n: number) => 0.12 + n * WORD;
const LEAVE_MS = 170;

type Talk = { phase: "thinking" | "saying" | "nodding"; age: number; seen: number; stays: number; text: string; el: HTMLElement | null };

/** Text that wraps leaves its box as wide as it could have been, so make it as wide as its longest line. */
function hug(bubble: HTMLElement) {
  const text = bubble.querySelector("p");
  if (!text) return;
  const words = [...text.children] as HTMLElement[];
  const left = Math.min(...words.map((word) => word.offsetLeft));
  text.style.width = `${Math.max(...words.map((word) => word.offsetLeft + word.offsetWidth)) - left + 1}px`;
}

/** What agents do once you've spoken to them or reacted: think about it, and then say one sentence back in a speech bubble, or just nod. */
export class Chatter {
  private readonly talks = new Map<string, Talk>();
  /** The last thing everyone has said, so only what's new pops up. */
  private readonly said = new Map<string, string | null>();
  /** Whoever you spoke to alone. They reach you wherever you look. */
  private confidant: string | null = null;

  constructor(private readonly layer: HTMLElement, private readonly faceOf: (paneId: string) => string, /** Seconds you want the usual sentence to stay. */ private readonly wanted: () => number) {}

  get busy() {
    return this.talks.size > 0;
  }

  /** They've heard you, and they're thinking of what to say. */
  think(paneIds: string[], alone: boolean) {
    this.confidant = alone ? paneIds[0]! : null;
    for (const paneId of paneIds) this.start(paneId, "thinking", PATIENCE);
  }

  /** They got it, and that's all there is to it. */
  nod(paneIds: string[]) {
    for (const paneId of paneIds) this.start(paneId, "nodding", NOD);
  }

  /** It never got to them. */
  drop(paneIds: string[]) {
    paneIds.forEach((paneId) => this.end(paneId));
  }

  /** Looks for anything new that somebody said back. */
  arrive(workers: Worker[]) {
    for (const { paneId, spoken } of workers) {
      const id = spoken?.id ?? null;
      const news = this.said.has(paneId) && this.said.get(paneId) !== id;
      this.said.set(paneId, id);
      if (news && spoken && !spoken.text) this.nod([paneId]);
      else if (news && spoken) this.start(paneId, "saying", (STAYS + spoken.text.length * PER_LETTER) * (this.wanted() / USUAL), spoken.text);
    }
    for (const paneId of this.said.keys()) {
      if (workers.some((worker) => worker.paneId === paneId)) continue;
      this.said.delete(paneId);
      this.end(paneId);
    }
  }

  mannerOf(paneId: string): Manner | null {
    return this.talks.get(paneId)?.phase ?? null;
  }

  /** Whoever has their sentence on your screen right now, and for how long already. */
  get saying() {
    return [...this.talks].flatMap(([paneId, { phase, el, text, seen }]) => (phase === "saying" && el && !el.hidden ? [{ paneId, text, age: seen }] : []));
  }

  private start(paneId: string, phase: Talk["phase"], stays: number, text = "") {
    this.end(paneId);
    this.talks.set(paneId, { phase, stays, text, age: 0, seen: 0, el: null });
  }

  private end(paneId: string) {
    const talk = this.talks.get(paneId);
    this.talks.delete(paneId);
    if (!talk?.el) return;
    talk.el.classList.add("leaving");
    setTimeout(() => talk.el!.remove(), LEAVE_MS);
  }

  private bubble(paneId: string, { phase, text }: Talk) {
    const words = text.split(" ").map((word, n) => {
      const span = el("span", {}, `${word} `);
      span.style.animationDelay = `${popsAt(n)}s`;
      return span;
    });
    // The face is only there when you can't see who's talking.
    const inside = phase === "thinking" ? [el("i"), el("i"), el("i")] : [el("img", { src: this.faceOf(paneId), alt: "" }), el("p", {}, ...words)];
    return el("div", { className: `speech ${phase}` }, el("div", {}, ...inside));
  }

  /** `space` is what's left of the screen. Someone you can't see speaks up at the top of it, if it was only them you spoke to. Returns where all the bubbles are. */
  frame(dt: number, seen: Sighting[], space: Box): Box[] {
    const taken: Box[] = [];
    let top = space.y + EDGE;
    for (const [paneId, talk] of [...this.talks]) {
      const sighting = seen.find((one) => one.paneId === paneId && !one.behind);
      const aside = !sighting && talk.phase === "saying" && paneId === this.confidant;
      talk.age += dt;
      if (sighting || aside || talk.phase !== "saying") talk.seen += dt;
      if (talk.seen > talk.stays || talk.age > UNSEEN + talk.stays) {
        this.end(paneId);
        continue;
      }
      if (talk.phase === "nodding") continue;
      if (!talk.el) {
        this.layer.append((talk.el = this.bubble(paneId, talk)));
        hug(talk.el);
      }
      talk.el.hidden = !sighting && !aside;
      if (talk.el.hidden) continue;
      const { offsetWidth: w, offsetHeight: h } = talk.el;
      const across = (x: number) => Math.min(space.w - w - EDGE, Math.max(EDGE, x));
      let place: { side: string; x: number; y: number; tail: number };
      if (!sighting) {
        place = { side: "aside", x: (space.w - w) / 2, y: top, tail: 0 };
        top += h + EDGE;
      } else {
        const { x, y, metre } = sighting;
        const over = y - GAP - h;
        if (over >= EDGE) {
          // Whoever spoke first keeps their place.
          const { x: left, y: top } = stack([{ x: across(x - w / 2), y: over, w, h }], space.w, taken)[0]!;
          place = { side: "over", x: left, y: top, tail: Math.min(w - 26, Math.max(26, x - left)) };
        } else if (!this.confidant) {
          // No room over their head, and next to it is somebody else who's answering.
          const { x: left, y: top } = stack([{ x: across(x - w / 2), y: y + CHIN * metre + GAP, w, h }], space.w, taken)[0]!;
          place = { side: "under", x: left, y: top, tail: Math.min(w - 26, Math.max(26, x - left)) };
        } else {
          // No room over their head, so next to it.
          const right = x + CHEEK * metre + GAP + w <= space.w - EDGE;
          const beside = right ? x + CHEEK * metre + GAP : x - CHEEK * metre - GAP - w;
          const y0 = Math.max(EDGE, Math.min(space.h - h - EDGE, y + MOUTH * metre - h / 2));
          place = { side: right ? "right" : "left", x: across(beside), y: y0, tail: 0 };
        }
      }
      talk.el.dataset.side = place.side;
      talk.el.style.setProperty("--tail", `${Math.round(place.tail)}px`);
      talk.el.style.transform = `translate(${Math.round(place.x)}px, ${Math.round(place.y)}px)`;
      taken.push({ x: place.x, y: place.y, w, h });
    }
    return taken;
  }
}
