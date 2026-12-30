import { AREAS, DESKS, FRONT_DESK, MANAGER, type Spot } from "./floor.ts";
import { OFFICE, type Section } from "./types.ts";

/** How many the page can draw: twelve species in three coats, and the shapes in emblems.ts. */
const LOOKS = 36;
const EMBLEMS = 20;

type Home = { area: number; emblem: number };
type Seat = Spot & { sectionId: string; look: number };

/** Where everyone sits. Each section has its own area, and nobody changes desks unless you move them. */
export class Seating {
  constructor(
    readonly homes: Record<string, Home> = {},
    readonly seats: Record<string, Seat> = {},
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
    return JSON.stringify(this) !== before;
  }

  section(section: { id: string; name: string }): Section {
    return { ...section, ...this.homes[section.id]! };
  }

  /** The first area from the elevator that nobody has. */
  private emptyArea(): number {
    const taken = new Set([...Object.values(this.homes), ...Object.values(this.seats)].map((held) => held.area));
    const area = AREAS.findIndex((_, index) => !taken.has(index));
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
    return { homes: this.homes, seats: this.seats };
  }
}

function leastUsed(count: number, used: number[]): number {
  const uses = (n: number) => used.filter((other) => other === n).length;
  return Array.from({ length: count }, (_, n) => n).sort((a, b) => uses(a) - uses(b) || a - b)[0]!;
}
