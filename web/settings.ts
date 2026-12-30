import { el } from "./words.ts";

/** Metres. Starts as far as from the edge of someone's carpet to their desk, so whoever hears you is in the area you're at. */
const [LEAST, NORMAL, MOST] = [2, 5, 30];
const KEY = "hearingRange";

/** Kept in this browser. */
export class Settings {
  /** How close someone has to be to hear you. */
  hearing = Number(localStorage.getItem(KEY) ?? NORMAL);

  constructor(private readonly el: HTMLElement, private readonly close: () => void) {}

  get open() {
    return !this.el.hidden;
  }

  hide() {
    this.el.hidden = true;
  }

  show() {
    const range = el("input", { type: "range", min: LEAST, max: MOST });
    range.value = String(this.hearing); // after min and max, or it's held to 100
    const metres = el("output", {}, `${this.hearing} m`);
    range.oninput = () => {
      this.hearing = range.valueAsNumber;
      localStorage.setItem(KEY, range.value);
      metres.textContent = `${this.hearing} m`;
    };
    this.el.replaceChildren(
      el("header", {}, el("h1", {}, "Settings"), el("button", { className: "close", onclick: this.close }, "Close ", el("kbd", {}, "Esc"))),
      el("label", {}, el("b", {}, "Hearing range"), range, metres),
      el("p", {}, "Hold ", el("kbd", {}, "Shift"), el("kbd", {}, "V"), " and every agent in range hears you. ", el("kbd", {}, "V"), " alone is for one agent."));
    this.el.hidden = false;
    range.focus();
  }
}
