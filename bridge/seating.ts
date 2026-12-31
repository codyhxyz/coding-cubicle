import { AREAS, DESKS, FRONT_DESK, MANAGER, type Spot } from "./floor.ts";
import { fits, keyOf, kindOf, numberOf, placeOf, roomFor, standing, onDesk, type Layout, type Place, type Plan } from "./layout.ts";
import { LOOKS, speciesOf } from "./looks.ts";
import { OFFICE, type Section } from "./types.ts";

/** How many shapes there are in emblems.ts. */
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
      this.seats[id] ??= { ...(managers.has(id) && vacant ? { area, desk: MANAGER } : this.freeDesk(sectionId)), sectionId, look: this.newLook(id) };
    }
    this.clearUp();
    return JSON.stringify(this) !== before;
  }

  private plan(area: number): Plan {
    return { area, desks: Object.values(this.seats).filter((seat) => seat.area === area).map((seat) => seat.desk), layout: this.layout };
  }

  /** You move something. It has to be there, and to fit. */
  move(area: number, thing: string, place: Place) {
    this.layout[keyOf(area, thing)] = this.checked(this.plan(area), thing, place);
  }

  /** You put a whole area some way at once: these things here, and the rest where it was at first. */
  arrange(area: number, places: Record<string, Place>) {
    if (!this.used.has(area)) throw new Error("it isn't there any more");
    const plan = { ...this.plan(area), layout: Object.fromEntries(Object.entries(places).map(([thing, place]) => [keyOf(area, thing), place])) };
    const next = Object.entries(places).map(([thing, place]) => [keyOf(area, thing), this.checked(plan, thing, place)] as const);
    // Somebody new may sit where one of these would go.
    for (const desk of plan.desks) if (!fits(plan, `desk${desk}`, placeOf(plan.layout, area, `desk${desk}`))) throw new Error("it doesn't fit there");
    for (const key of Object.keys(this.layout)) if (key.startsWith(`${area}/`)) delete this.layout[key];
    Object.assign(this.layout, Object.fromEntries(next));
  }

  private checked(plan: Plan, thing: string, { x, z, turn }: Place): Place {
    const { area } = plan;
    const there = this.used.has(area) && (onDesk(thing) ? plan.desks.includes(numberOf(thing)) && [`keepsake${numberOf(thing)}`, `mug${numberOf(thing)}`].includes(thing) : standing(area, plan.desks).includes(thing));
    if (!there) throw new Error("it isn't there any more");
    if (![x, z].every(Number.isFinite) || ![0, 1, 2, 3].includes(turn) || !fits(plan, thing, { x, z, turn })) throw new Error("it doesn't fit there");
    return { x, z, turn };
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

  /** A species there are fewest of here. Which one goes by who they are, so every office gets a mix of its own. */
  private newLook(id: string): number {
    const taken = Object.values(this.seats).map((seat) => seat.look);
    const alike = (look: number) => taken.filter((other) => speciesOf(other) === speciesOf(look)).length;
    const same = (look: number) => taken.filter((other) => other === look).length;
    return Array.from({ length: LOOKS }, (_, look) => ({ look, alike: alike(look), same: same(look), draw: scramble(`${id} ${look}`) }))
      .sort((a, b) => a.alike - b.alike || a.same - b.same || a.draw - b.draw)[0]!.look;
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

/** The same text always gives the same number, and a slightly different one gives another altogether. */
function scramble(text: string): number {
  let n = 2166136261;
  for (const letter of text) n = Math.imul(n ^ letter.codePointAt(0)!, 16777619);
  n = Math.imul(n ^ (n >>> 15), 2246822507);
  return (n ^ (n >>> 13)) >>> 0;
}
