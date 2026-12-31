import { FRONT_DESK } from "../bridge/floor.ts";
import type { Town } from "../bridge/types.ts";
import type { Area } from "./areas.ts";
import { Minimap, type Going } from "./minimap.ts";
import { cross, el } from "./words.ts";
import type { World } from "./world.ts";

/** One key for every area: the numbers, and then the letters that do nothing else in the office, so W still walks you off. */
const KEYS = [..."123456789TYUIOPJKLBNX"];
/** An area keeps its key for good, whoever else comes or goes. Past the last key you still have Tab and the mouse. */
export const keyOf = (area: number) => (area === FRONT_DESK ? "0" : (KEYS[area] ?? null));

/** Pixels round the big map: the sheet's own edge and title, and the bar under it. */
const ROUND = { w: 80, h: 180 };
/** Metres: how tall a name is, which has to fit in the aisle behind its area, and in pixels the least and the most of it. */
const NAME = 1.9, SMALLEST = 20, BIGGEST = 34;
/** Metres a long name can be wider than its area, which leaves a gap to the next one. */
const SPILL = 2;

/** The office from above, as large as it goes, with a key on every area that takes you there. */
export class FastTravel {
  private readonly map: Minimap;
  private readonly names = el("div", { className: "names" });
  private areas: Area[] = [];
  private named = "";

  constructor(private readonly sheet: HTMLElement, world: World, private readonly on: Going & { close: () => void }) {
    const canvas = el("canvas", { role: "img", ariaLabel: "Who sits where, and where you are" });
    this.map = new Minimap(canvas, world, on, () => ({ w: innerWidth - ROUND.w, h: innerHeight - ROUND.h }));
    this.sheet.append(el("header", {}, el("h1", {}, "Fast-travel Map"), cross(on.close)), el("div", { className: "floor" }, canvas, this.names));
  }

  get open() {
    return !this.sheet.hidden;
  }

  /** With the areas already, because a quick key comes before the first picture. */
  show(areas: Area[]) {
    this.areas = areas;
    this.sheet.hidden = false;
    this.sheet.focus();
  }

  hide() {
    this.sheet.hidden = true;
  }

  /** Returns false if no area has this key. */
  press(key: string): boolean {
    const there = this.areas.find(({ area }) => keyOf(area) === key);
    if (there) this.on.enter(there.area);
    return there !== undefined;
  }

  draw(town: Town, areas: Area[], you: Parameters<Minimap["draw"]>[2]) {
    this.areas = areas;
    const anew = this.map.draw(town, areas, you);
    const named = JSON.stringify(areas.map(({ area, section }) => [area, section.name]));
    if (!anew && named === this.named) return;
    this.named = named;
    this.names.replaceChildren(...[...areas].sort((a, b) => a.area - b.area).map(({ area, section }) => {
      const { x0, x1, z0 } = this.map.placeOf(area);
      const key = keyOf(area);
      const button = el("button", { onclick: () => this.on.enter(area) }, ...(key ? [el("kbd", {}, key)] : []), el("span", {}, section.name));
      const tall = Math.min(BIGGEST, Math.max(SMALLEST, NAME * this.map.scale));
      Object.assign(button.style, { left: `${(x0 + x1) / 2}px`, top: `${z0}px`, maxWidth: `${x1 - x0 + SPILL * this.map.scale}px`, height: `${tall}px`, fontSize: `${tall / 2}px` });
      return button;
    }));
  }
}
