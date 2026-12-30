import { REACTIONS, type Gesture, type Reaction } from "./reactions.ts";
import { el } from "./words.ts";

/**
 * The reaction wheel. Closed, it's a pinwheel turning by itself, in your line of a conversation or else in a corner. Open, it blooms where you're looking and you
 * pick by direction, like a buy wheel: with the mouse given to your head it's a flick, otherwise you point.
 */

type Spot = { x: number; y: number; scale: number };
type Handlers = {
  pictureOf: (gesture: Gesture) => string;
  /** Who it's for and what each reaction would tell them, or null when nobody's looking. */
  audience: () => { goal: string; wordsOf: (reaction: Reaction) => string | null } | null;
  pick: (reaction: Reaction) => void;
};

const SIZE = 500;
const INNER = 116, OUTER = 246, GAP = 5, CORNER = 9;
/** Where each one is, clockwise from the top. Yes is straight up and no straight down, however many are on either side. */
const NO = REACTIONS.findIndex(({ id }) => id === "down");
const ANGLES = REACTIONS.map((_, i) => (i <= NO ? (i / NO) * 180 : 180 + ((i - NO) / (REACTIONS.length - NO)) * 180));
/** The short way round from one angle to another. */
const between = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;
/** Pixels of flick before it counts, and as far out as the cursor goes: onto the pictures, never off the wheel. */
const DEAD = 26, LEASH = 184;
/** Holding the key this long means letting go picks. */
const HOLD_MS = 220;
const TURN_MS = 16_000;

const svg = <K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number>, ...children: (Node | string)[]) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  node.append(...children);
  return node;
};

/** One slice, pointing up, with straight gaps between it and its neighbours. It reaches halfway to each. */
function slice(i: number) {
  const reach = (side: 1 | -1) => Math.abs(between(ANGLES[i]!, ANGLES.at((i + side) % ANGLES.length)!)) / 2;
  const point = (r: number, side: 1 | -1) => {
    const a = reach(side) * (Math.PI / 180) - Math.asin((GAP / 2 + CORNER / 2) / r);
    return `${(Math.sin(a) * r * side).toFixed(2)} ${(-Math.cos(a) * r).toFixed(2)}`;
  };
  const [near, far] = [INNER + CORNER / 2, OUTER - CORNER / 2];
  return `M${point(near, -1)} L${point(far, -1)} A${far} ${far} 0 0 1 ${point(far, 1)} L${point(near, 1)} A${near} ${near} 0 0 0 ${point(near, -1)}Z`;
}

export class Wheel {
  open = false;
  private readonly spokes: SVGGElement[];
  private readonly disc: SVGGElement;
  private readonly needle: SVGPathElement;
  private readonly hole = el("div", { className: "hole", ariaLive: "polite" });
  private readonly hub = el("button", { className: "hub", ariaLabel: "React", onclick: () => this.show() }, el("kbd", {}, "R"));
  private readonly still = matchMedia("(prefers-reduced-motion: reduce)");
  private spin: Animation;
  private picked: number | null = null;
  /** While the mouse is your head the browser hides its cursor, so the wheel draws one. */
  private readonly cursor = svg("svg", { class: "cursor", viewBox: "0 0 24 30", "aria-hidden": "true" }, svg("path", { d: "M2 2 L2 23 L7.4 18.2 L11.2 27 L15.4 25.2 L11.6 16.6 L19 16.2Z" }));
  /** Where the cursor has got to, from the middle. */
  private readonly flick = { x: 0, y: 0 };
  private travelled = 0;
  private pressed = 0;
  private bearing = 0;
  private dock: Spot = { x: 0, y: 0, scale: 0 };
  private stage: Spot = { x: 0, y: 0, scale: 1 };

  constructor(private readonly el: HTMLElement, private readonly on: Handlers) {
    this.spokes = REACTIONS.map((reaction, i) => {
      const face = svg("g", { class: "face", transform: `translate(0 ${-(INNER + OUTER) / 2}) rotate(${-ANGLES[i]!})` },
        svg("image", { href: on.pictureOf(reaction.id), x: -32, y: -42, width: 66, height: 66 }),
        svg("text", { "text-anchor": "middle" }, ...reaction.label.split(/(?<=;) /).map((line, n, { length }) => svg("tspan", { x: 0, y: 42 - (length - 1 - n) * 18 }, line))));
      const wedge = svg("g", { class: "wedge", style: `--color: ${reaction.color}; --i: ${i}` }, svg("path", { d: slice(i), "stroke-width": CORNER }), face);
      return svg("g", { transform: `rotate(${ANGLES[i]!})` }, wedge);
    });
    this.needle = svg("path", { class: "needle", d: `M-9 ${-INNER + 14} L0 ${-INNER + 2} L9 ${-INNER + 14}Z` });
    this.disc = svg("g", { class: "disc" }, ...this.spokes);
    el.append(svg("svg", { viewBox: `${-SIZE / 2} ${-SIZE / 2} ${SIZE} ${SIZE}`, "aria-hidden": "true" }, this.disc, this.needle), this.hole, this.cursor, this.hub);
    this.spin = this.turn();
    this.hub.onpointerenter = () => (this.spin.playbackRate = 5);
    this.hub.onpointerleave = () => (this.spin.playbackRate = 1);
    this.hub.onmousedown = (event) => event.preventDefault(); // you may be in the middle of typing
    this.listen();
  }

  private turn() {
    const spin = this.disc.animate({ rotate: ["0deg", "360deg"] }, { duration: TURN_MS, iterations: Infinity });
    if (this.still.matches) spin.pause();
    return spin;
  }

  /** Where it rests and how wide it is there, and where it would open. */
  place(dock: { x: number; y: number; size: number }, free: { x: number; y: number; w: number; h: number }) {
    this.dock = { x: dock.x, y: dock.y, scale: dock.size / SIZE };
    this.stage = { x: free.x + free.w / 2, y: free.y + free.h / 2, scale: Math.min(1, (Math.min(free.w, free.h) - 12) / (OUTER * 2 + 24)) };
    this.move();
  }

  private move() {
    const { x, y, scale } = this.open ? this.stage : this.dock;
    this.el.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  }

  show() {
    if (this.open) return;
    this.open = true;
    this.el.classList.toggle("steered", document.pointerLockElement !== null);
    this.steer(0, 0);
    this.travelled = 0;
    // The last of its turning carries into the bloom.
    const angle = ((Number(this.spin.currentTime) / TURN_MS) % 1) * 360;
    this.spin.cancel();
    if (!this.still.matches) this.disc.animate({ rotate: [`${angle - 360}deg`, "0deg"] }, { duration: 460, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
    const audience = this.on.audience();
    this.spokes.forEach((spoke, i) => spoke.classList.toggle("off", audience !== null && audience.wordsOf(REACTIONS[i]!) === null));
    this.el.classList.add("open");
    document.body.classList.add("wheeling");
    this.move();
    this.say();
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    this.select(null);
    for (const spoke of this.spokes) spoke.classList.remove("off");
    this.spin = this.turn();
    this.el.classList.remove("open");
    document.body.classList.remove("wheeling");
    this.move();
  }

  private say() {
    const audience = this.on.audience();
    const reaction = this.picked === null ? null : REACTIONS[this.picked]!;
    const to = audience ? audience.goal : "Nobody is looking";
    const words = reaction && audience ? (audience.wordsOf(reaction) ?? "They need you to pick an option") : (reaction?.label ?? "");
    this.hole.replaceChildren(...(words ? [el("b", {}, words)] : []), el("small", {}, to));
  }

  /** Puts the cursor somewhere, in pixels from the middle. */
  private steer(x: number, y: number) {
    const { scale } = this.stage;
    const over = Math.max(1, Math.hypot(x, y) / (LEASH * scale));
    Object.assign(this.flick, { x: x / over, y: y / over });
    // The wheel may be shrunk to fit; the cursor moves and looks the same regardless.
    this.cursor.style.transform = `translate(${this.flick.x / scale}px, ${this.flick.y / scale}px) scale(${1 / scale})`;
  }

  private select(index: number | null) {
    if (index === this.picked) return;
    this.picked = index;
    this.spokes.forEach((spoke, i) => spoke.classList.toggle("on", i === index));
    this.el.classList.toggle("aiming", index !== null);
    if (index !== null) this.el.style.setProperty("--color", REACTIONS[index]!.color);
    this.say();
  }

  private point(x: number, y: number, dead: number) {
    if (Math.hypot(x, y) < dead) return this.select(null);
    const angle = (Math.atan2(x, -y) * 180) / Math.PI;
    this.bearing += between(this.bearing, angle);
    this.needle.style.rotate = `${this.bearing}deg`;
    const off = ANGLES.map((at) => Math.abs(between(at, angle)));
    this.select(off.indexOf(Math.min(...off)));
  }

  private choose() {
    const index = this.picked;
    if (index === null) return this.hide();
    if (this.spokes[index]!.classList.contains("off")) return;
    this.hide();
    this.on.pick(REACTIONS[index]!);
  }

  /** While it's open it hears everything first, so a click here never lands on whoever is behind it. */
  private listen() {
    let swallow = false;
    const take = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener("pointermove", (event) => {
      if (!this.open) return;
      this.travelled += Math.hypot(event.movementX, event.movementY);
      if (document.pointerLockElement) {
        this.steer(this.flick.x + event.movementX, this.flick.y + event.movementY);
        this.point(this.flick.x, this.flick.y, DEAD);
      } else this.point(event.clientX - this.stage.x, event.clientY - this.stage.y, INNER * 0.55 * this.stage.scale);
    }, true);
    window.addEventListener("pointerdown", (event) => {
      swallow = this.open;
      if (!this.open) return;
      take(event);
      if (!document.pointerLockElement) {
        const [x, y] = [event.clientX - this.stage.x, event.clientY - this.stage.y];
        this.point(x, y, INNER * 0.55 * this.stage.scale);
        if (Math.hypot(x, y) > (OUTER + 30) * this.stage.scale) return this.hide(); // clicked away from it
      }
      this.choose();
    }, true);
    // The click that follows would press whatever is under the wheel.
    window.addEventListener("click", (event) => {
      if (swallow) take(event);
      swallow = false;
    }, true);
    window.addEventListener("keydown", (event) => {
      if (!this.open) return;
      const turn = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (turn) {
        take(event);
        const next = this.picked === null ? 0 : (this.picked + turn + REACTIONS.length) % REACTIONS.length;
        const a = ANGLES[next]! * (Math.PI / 180);
        this.steer(Math.sin(a) * LEASH, -Math.cos(a) * LEASH);
        this.point(Math.sin(a), -Math.cos(a), 0);
      }
      if (event.key === "Enter" || event.key === " ") {
        take(event);
        this.choose();
      }
      if (event.key === "Escape" || (event.code === "KeyR" && !event.repeat)) {
        take(event);
        this.hide();
      }
    }, true);
    window.addEventListener("keyup", (event) => {
      if (event.code !== "KeyR" || !this.open || !this.pressed) return;
      const held = performance.now() - this.pressed;
      this.pressed = 0;
      // Tapped, it stays open. Held, letting go is the answer, but only if you moved to say so.
      if (this.picked !== null && this.travelled > DEAD && (held > HOLD_MS || document.pointerLockElement)) this.choose();
      else if (held > HOLD_MS) this.hide();
    }, true);
  }

  /** Opened with its key, which is still down. */
  press() {
    this.pressed = performance.now();
    this.show();
  }
}
