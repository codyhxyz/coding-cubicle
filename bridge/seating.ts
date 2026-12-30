import { AREAS, DESKS, FRONT_DESK, MANAGER, type Spot } from "./floor.ts";
import { fits, keyOf, kindOf, numberOf, placeOf, roomFor, standing, onDesk, type Layout, type Place, type Plan } from "./layout.ts";
import { OFFICE, type Section } from "./types.ts";

/** How many the page can draw: twelve species in three coats, and the shapes in emblems.ts. */
const LOOKS = 36;
const EMBLEMS = 20;

type Home = { area: number; emblem: number };
type Seat = Spot & { sectionId: string; look: number };

/** Where everyone sits. Each section has its own area, and nobody changes desks. `layout` is what you've moved. */
export class Seating {
  constructor(
    readonly homes: Record<string, Home> = {},
    readonly seats: Record<string, Seat> = {},
    readonly layout: Layout = {},
  ) {}

  /**
   * `workers` maps pane id to section id, in display order; `managers` are the pane ids of those who manage theirs.
   * Returns true if anything changed.
   * herdr issues a new pane id when a pane changes workspace, so a pane's section never changes here.
   */
  update(sectionIds: string[], workers: Map<string, string>, managers = new Set<string>()): boolean {
    const before = JSON.stringify(this);
    for (const id of Object.keys(this.homes)) if (!sectionIds.includes(id)) delete this.homes[id];
    for (const id of Object.keys(this.seats)) if (!workers.has(id)) delete this.seats[id];
    for (const id of sectionIds) this.homes[id] ??= { area: id === OFFICE ? FRONT_DESK : this.emptyArea(), emblem: leastUsed(EMBLEMS, Object.values(this.homes).map((home) => home.emblem)) };
    for (const [id, sectionId] of workers) {
      const seat = this.seats[id];
      const { area } = this.homes[sectionId]!;
      const vacant = !Object.values(this.seats).some((s) => s.area === area && s.desk === MANAGER);
      // The one reason to change desks: becoming the manager, or stopping.
      if (seat && managers.has(id) && vacant) Object.assign(seat, { area, desk: MANAGER });
      if (seat && !managers.has(id) && seat.desk === MANAGER) Object.assign(seat, this.freeDesk(sectionId));
      this.seats[id] ??= { ...(managers.has(id) && vacant ? { area, desk: MANAGER } : this.freeDesk(sectionId)), sectionId, look: leastUsed(LOOKS, Object.values(this.seats).map((seat) => seat.look)) };
    }
    this.clearUp();
    return JSON.stringify(this) !== before;
  }

  private plan(area: number): Plan {
    return { area, desks: Object.values(this.seats).filter((seat) => seat.area === area).map((seat) => seat.desk), layout: this.layout };
  }

  /** You move something. It has to be there, and to fit. */
  move(area: number, thing: string, { x, z, turn }: Place) {
    const plan = this.plan(area);
    const there = this.used.has(area) && (onDesk(thing) ? plan.desks.includes(numberOf(thing)) && [`keepsake${numberOf(thing)}`, `mug${numberOf(thing)}`].includes(thing) : standing(area, plan.desks).includes(thing));
    if (!there) throw new Error("it isn't there any more");
    if (![x, z].every(Number.isFinite) || ![0, 1, 2, 3].includes(turn) || !fits(plan, thing, { x, z, turn })) throw new Error("it doesn't fit there");
    this.layout[keyOf(area, thing)] = { x, z, turn };
  }

  /** What you moved is forgotten along with the area or the desk it was at. A new desk goes where there's room. */
  private clearUp() {
    for (const key of Object.keys(this.layout)) {
      const [area, thing] = [Number(key.split("/")[0]), key.split("/")[1]!];
      const itsDesk = kindOf(thing) === "desk" || onDesk(thing);
      if (!this.used.has(area) || (itsDesk && !this.plan(area).desks.includes(numberOf(thing)))) delete this.layout[key];
    }
    for (const { area, desk } of Object.values(this.seats)) {
      const [plan, key] = [this.plan(area), keyOf(area, `desk${desk}`)];
      if (this.layout[key] || fits(plan, `desk${desk}`, placeOf(this.layout, area, `desk${desk}`))) continue;
      const room = roomFor(plan, desk);
      if (room) this.layout[key] = room;
      // Not a gap left anywhere: everything goes back to how it was at first, when there was room for all.
      else for (const other of Object.keys(this.layout)) if (other.startsWith(`${area}/`)) delete this.layout[other];
    }
  }

  private get used() {
    return new Set([...Object.values(this.homes), ...Object.values(this.seats)].map((held) => held.area));
  }

  section(section: { id: string; name: string }): Section {
    return { ...section, ...this.homes[section.id]! };
  }

  /** The first area from the elevator that nobody has. */
  private emptyArea(): number {
    const { used } = this;
    const area = AREAS.findIndex((_, index) => !used.has(index));
    if (area < 0) throw new Error(`All ${AREAS.length} areas are taken`);
    return area;
  }

  /** The first free desk in the section's area. A section that outgrows its area gets another. */
  private freeDesk(sectionId: string): Spot {
    const team = Object.values(this.seats).filter((seat) => seat.sectionId === sectionId);
    for (const area of new Set([this.homes[sectionId]!.area, ...team.map((seat) => seat.area)])) {
      const desk = DESKS.findIndex((_, index) => !team.some((seat) => seat.area === area && seat.desk === index));
      if (desk >= 0) return { area, desk };
    }
    return { area: this.emptyArea(), desk: 0 };
  }

  toJSON() {
    return { homes: this.homes, seats: this.seats, layout: this.layout };
  }
}

function leastUsed(count: number, used: number[]): number {
  const uses = (n: number) => used.filter((other) => other === n).length;
  return Array.from({ length: count }, (_, n) => n).sort((a, b) => uses(a) - uses(b) || a - b)[0]!;
}
