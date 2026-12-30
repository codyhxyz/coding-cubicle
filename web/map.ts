import { AREA, areaAt, areaNear, AREAS, FRONT_DESK, hallFor } from "../bridge/floor.ts";
import type { Town } from "../bridge/types.ts";
import { areasOf } from "./areas.ts";
import { el, goalOf, MOODS, needsYou, roleTag, span } from "./words.ts";

type Handlers = { portraitOf: (emblem: number) => string; enter: (area: number) => void; podium: () => void; visit: (paneId: string) => void };
type You = { x: number; z: number; yaw: number };
const AISLE = "26px";

/** The floor on one page, elevator at the bottom. The only place that shows everyone, and only while you hold it open. */
export class FloorMap {
  constructor(private readonly el: HTMLElement, private readonly on: Handlers) {}

  get open() {
    return !this.el.hidden;
  }

  close() {
    this.el.hidden = true;
  }

  show(town: Town, you: You) {
    const areas = areasOf(town);
    const used = areas.map(({ area }) => area);
    const at = areaNear(you.x, you.z, used);
    const hall = hallFor(used);
    const middles = (of: "x" | "z") => [...new Set(AREAS.map((_, area) => areaAt(area)).filter(({ x, z }) => x > hall.x0 && x < hall.x1 && z > hall.z0).map((a) => a[of]))].sort((a, b) => a - b);
    const [xs, zs] = [middles("x"), middles("z")];

    // Aisle, area, aisle, area, aisle, both ways, and then the front, by the elevator.
    const grid = el("div", { className: "plan" });
    grid.style.gridTemplateColumns = `${AISLE} ${xs.map(() => `minmax(0, 1fr) ${AISLE}`).join(" ")}`;
    grid.style.gridTemplateRows = `${AISLE} ${zs.map(() => `auto ${AISLE}`).join(" ")} minmax(40px, auto)`;
    const marker = () => {
      const pointer = el("span", { className: "heading" }, "▲");
      pointer.style.rotate = `${you.yaw}rad`;
      return el("span", { className: "you" }, pointer, "You");
    };
    for (const { area, section, members } of areas) {
      const cell = el("section", { className: "area" },
        el("button", { className: "enter", onclick: () => this.on.enter(area) },
          el("img", { src: this.on.portraitOf(section.emblem), alt: "" }), el("b", {}, section.name), ...(area === at ? [marker()] : [])),
        ...members.map((worker) => {
          const button = el("button", { className: "person", onclick: () => this.on.visit(worker.paneId) },
            el("i", { ariaLabel: MOODS[worker.mood].state }, MOODS[worker.mood].mark),
            el("span", {}, ...roleTag(worker), goalOf(worker), ...(needsYou(worker) && worker.since ? [" ", el("small", {}, `waiting ${span(worker.since)}`)] : [])));
          button.dataset.mood = worker.mood;
          return button;
        }));
      const { x, z } = areaAt(area === FRONT_DESK ? 0 : area);
      cell.style.gridColumn = String(xs.indexOf(x) * 2 + 2);
      cell.style.gridRow = String(zs.indexOf(z) * 2 + (area === FRONT_DESK ? 4 : 2));
      grid.append(cell);
    }
    const front = String(zs.length * 2 + 2);
    const west = xs.filter((x) => x < 0).length * 2; // the column of areas just west of the middle aisle
    const podium = el("button", { className: "podium", onclick: this.on.podium }, "Podium");
    Object.assign(podium.style, { gridRow: front, gridColumn: String(west) });
    grid.append(podium);
    const elevator = el("div", { className: "elevator" }, "Elevator");
    elevator.style.gridRow = front;
    elevator.style.gridColumn = `1 / ${west + 2}`; // up to the middle aisle, clear of the general office
    grid.append(elevator);
    if (at === null) {
      const edges = (at: number[], size: number) => at.flatMap((middle) => [middle - size / 2, middle + size / 2]);
      const [column, left] = place(you.x, [hall.x0, ...edges(xs, AREA.w), hall.x1]);
      const [row, top] = place(you.z, [hall.z0, ...edges(zs, AREA.d), areaAt(FRONT_DESK).floor.z0, hall.z1]);
      const dot = marker();
      dot.classList.add("afoot");
      Object.assign(dot.style, { gridColumn: String(column), gridRow: String(row), left: `${left * 100}%`, top: `${top * 100}%` });
      grid.append(dot);
    }
    this.el.replaceChildren(grid);
    if (this.open) return;
    this.el.hidden = false;
    grid.querySelector(".you")!.scrollIntoView({ block: "center" });
  }
}

/** Which track of the grid a point is in, and how far along it. */
function place(at: number, lines: number[]): [track: number, along: number] {
  const track = lines.findLastIndex((line) => line <= at);
  return [track + 1, (at - lines[track]!) / (lines[track + 1]! - lines[track]!)];
}
