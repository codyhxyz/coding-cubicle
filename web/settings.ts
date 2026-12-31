import { USUAL } from "./chatter.ts";
import { cross, el, post } from "./words.ts";

type Range = { key: string; least: number; normal: number; most: number; unit: string };
/** Starts as far as from the edge of someone's carpet to their desk, so whoever hears you is in the area you're at. */
const HEARING: Range = { key: "hearingRange", least: 2, normal: 5, most: 30, unit: "m" };
const REPLY: Range = { key: "replySeconds", least: 3, normal: USUAL, most: 30, unit: "s" };

const kept = ({ key, normal }: Range) => Number(localStorage.getItem(key) ?? normal);

function slider(name: string, range: Range, now: number, set: (value: number) => void) {
  const { key, least, most, unit } = range;
  const input = el("input", { type: "range", min: String(least), max: String(most) });
  input.value = String(now); // after min and max, or it's held to 100
  const shown = el("output", {}, `${input.value} ${unit}`);
  input.oninput = () => {
    set(input.valueAsNumber);
    localStorage.setItem(key, input.value);
    shown.textContent = `${input.value} ${unit}`;
  };
  return el("label", {}, el("b", {}, name), input, shown);
}

/** Kept in this browser. */
export class Settings {
  /** How close someone has to be to hear you. */
  hearing = kept(HEARING);
  /** How many seconds what someone says back to you stays up. */
  reply = kept(REPLY);

  constructor(private readonly el: HTMLElement, private readonly close: () => void) {}

  get open() {
    return !this.el.hidden;
  }

  hide() {
    this.el.hidden = true;
  }

  show() {
    this.el.replaceChildren(
      el("header", {}, el("h1", {}, "Settings"), cross(this.close)),
      slider("Hearing range", HEARING, this.hearing, (metres) => (this.hearing = metres)),
      el("p", {}, "Hold ", el("kbd", {}, "Shift"), el("kbd", {}, "V"), " and every agent in range hears you. ", el("kbd", {}, "V"), " alone is for one agent."),
      slider("How long replies stay", REPLY, this.reply, (seconds) => (this.reply = seconds)),
      el("p", {}, "The bubble over someone's head after you talk to them out loud. A long sentence stays a bit longer."),
      this.invite());
    this.el.hidden = false;
    this.el.querySelector("input")!.focus();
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
