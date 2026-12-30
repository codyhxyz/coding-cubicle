import { el, post } from "./words.ts";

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
      el("p", {}, "Hold ", el("kbd", {}, "Shift"), el("kbd", {}, "V"), " and every agent in range hears you. ", el("kbd", {}, "V"), " alone is for one agent."),
      this.invite());
    this.el.hidden = false;
    range.focus();
  }

  /** The office has a lock when it's reached from elsewhere, and this is how another device gets a key. */
  private invite() {
    const result = el("small", { role: "status" });
    const button = el("button", { type: "button" }, "Copy a link for another device");
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText((await post<{ link: string }>("/invite", {})).link);
        result.textContent = "Copied. It works for 10 minutes. Whoever opens it can talk to your agents.";
      } catch (error) {
        result.textContent = `No link: ${(error as Error).message}`;
      }
    };
    return el("div", { className: "invite" }, button, result);
  }
}
