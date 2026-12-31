import { AREA, areaAt, around, BIN, CART, COLUMN, COOLER, DESKS, FRONT_DESK, grow, LECTERN, MANAGER, RADIO, type Rect, type Solid, type Spot } from "./floor.ts";

/**
 * What stands where, and what you may do about it. Everything in an area can be moved and turned, and nothing ever leaves:
 * furniture stays on its area's carpet, and what's on a desk stays on that desk.
 */

/** Metres from the middle of the area, or of the desk it's on, to the middle of what it takes up. `turn` is in quarters; 0 faces the elevator. */
export type Place = { x: number; z: number; turn: number };
/** Only what isn't where it was put at first. Keys are from `keyOf`. */
export type Layout = Record<string, Place>;
/** An area, the desks that are in use there, and where everything is. */
export type Plan = { area: number; desks: number[]; layout: Layout };

/** What it takes up, across and deep. A desk's has the walls round it and the chair in it. */
const SIZES = { desk: [1.96, 1.84], board: [1.36, 0.3], emblem: [0.66, 0.66], corner: [0.9, 0.9], keepsake: [0.3, 0.3], mug: [0.18, 0.18] } as const;
export type Kind = keyof typeof SIZES;

export const keyOf = (area: number, thing: string) => `${area}/${thing}`;
/** What it is, and which one: a desk number for a desk and what's on it. */
export const kindOf = (thing: string) => thing.replace(/\d+$/, "") as Kind;
export const numberOf = (thing: string) => Number(thing.match(/\d+$/)?.[0] ?? 0);
export const onDesk = (thing: string) => kindOf(thing) === "keepsake" || kindOf(thing) === "mug";

/** From the middle of what a desk takes up back to its chair, which is where whoever sits there measures from. */
export const CHAIR = 0.47;
/** What you can put things on, in the desk's own frame, and what's in the way there: the monitor and the keyboard. */
const DESK_TOP: Rect = { x0: -0.9, z0: 0.06, x1: 0.9, z1: 0.84 };
const FIXED: Rect[] = [{ x0: -1, z0: 0.28, x1: -0.16, z1: 0.89 }, { x0: -0.05, z0: 0.08, x1: 0.49, z1: 0.34 }];

/** Sine and cosine of a quarter turn, exactly. */
const TURNS = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
export const angleOf = ({ turn }: Place) => (turn * Math.PI) / 2;
/** A point in something's own frame, in the frame it stands in. */
export function from({ x, z, turn }: Place, across: number, ahead: number) {
  const [sin, cos] = TURNS[turn]!;
  return { x: x + cos * across + sin * ahead, z: z - sin * across + cos * ahead };
}
/** The other way round: a point in the frame it stands in, in its own. */
export function into({ x, z, turn }: Place, px: number, pz: number) {
  const [sin, cos] = TURNS[turn]!;
  const [dx, dz] = [px - x, pz - z];
  return { across: cos * dx - sin * dz, ahead: sin * dx + cos * dz };
}
const turned = (place: Place, { x0, z0, x1, z1 }: Rect): Rect => {
  const [a, b] = [from(place, x0, z0), from(place, x1, z1)];
  return { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) };
};

/** One cubicle each, standing together with a gap all round, a little to the west to leave room for a manager. */
const APART = { x: 2.3, z: 1.1, west: 0.4 };

/** Where everything is until you move it. */
function firstPlace(area: number, thing: string): Place {
  const [kind, n] = [kindOf(thing), numberOf(thing)];
  if (kind === "keepsake") return { x: 0.68, z: 0.65, turn: 2 };
  if (kind === "mug") return { x: 0.8, z: 0.25, turn: 0 };
  const front = area === FRONT_DESK;
  const { column, floor } = areaAt(area);
  const [w, d] = [(floor.x1 - floor.x0) / 2, (floor.z1 - floor.z0) / 2];
  if (kind === "desk") {
    if (front) return { x: 0, z: -1.12, turn: 2 };
    if (n === MANAGER) return { x: 4.08, z: 0, turn: 3 };
    const { near, column } = DESKS[n]!;
    return { x: column * APART.x - APART.west, z: near ? APART.z : -APART.z, turn: near ? 2 : 0 };
  }
  if (kind === "corner") return front ? { x: w - 0.6, z: d - 0.6, turn: 2 } : { x: (n ? 1 : -1) * (w - 0.6), z: 0.6 - d, turn: 2 };
  // The front corner on the side you come from.
  if (front) return kind === "board" ? { x: w - 0.75, z: 0.4 - d, turn: 0 } : { x: 0.42 - w, z: 0.42 - d, turn: 0 };
  const inward = -Math.sign(column);
  return kind === "board" ? { x: inward * (AREA.w / 2 - 1.42), z: d - 0.2, turn: 0 } : { x: inward * (AREA.w / 2 - 0.36), z: d - 0.36, turn: 0 };
}

export const placeOf = (layout: Layout, area: number, thing: string) => layout[keyOf(area, thing)] ?? firstPlace(area, thing);

/** What stands on an area's carpet. */
export const standing = (area: number, desks: number[]) => ["board", "emblem", "corner0", ...(area === FRONT_DESK ? [] : ["corner1"]), ...desks.map((desk) => `desk${desk}`)];

/** What it takes up in the frame it stands in. */
export function footprint(thing: string, place: Place): Rect {
  const [w, d] = SIZES[kindOf(thing)];
  return turned(place, around(0, 0, w, d));
}

/** Where it may be: all of its area's carpet, or of its desk. */
function boundsOf(area: number, thing: string): Rect {
  if (onDesk(thing)) return DESK_TOP;
  const { floor } = areaAt(area);
  return around(0, 0, floor.x1 - floor.x0, floor.z1 - floor.z0);
}

function inTheWay({ area, desks, layout }: Plan, thing: string): Rect[] {
  const others = onDesk(thing) ? [`keepsake${numberOf(thing)}`, `mug${numberOf(thing)}`] : standing(area, desks);
  return [...(onDesk(thing) ? FIXED : []), ...others.filter((other) => other !== thing).map((other) => footprint(other, placeOf(layout, area, other)))];
}

/** Things may touch, and rounding may make that a hair more. */
const HAIR = 0.004;
const within = (r: Rect, all: Rect) => r.x0 >= all.x0 - HAIR && r.x1 <= all.x1 + HAIR && r.z0 >= all.z0 - HAIR && r.z1 <= all.z1 + HAIR;
const meet = (a: Rect, b: Rect) => a.x0 < b.x1 - HAIR && b.x0 < a.x1 - HAIR && a.z0 < b.z1 - HAIR && b.z0 < a.z1 - HAIR;

/** Answers for many places of one thing, while nothing else moves. */
function fitting(plan: Plan, thing: string) {
  const [bounds, others] = [boundsOf(plan.area, thing), inTheWay(plan, thing)];
  return (place: Place) => {
    const mine = footprint(thing, place);
    return within(mine, bounds) && !others.some((other) => meet(mine, other));
  };
}
export const fits = (plan: Plan, thing: string, place: Place) => fitting(plan, thing)(place);

/** As far from where it is to where you want it as it gets, sliding along whatever is in the way. */
export function slide(plan: Plan, thing: string, to: { x: number; z: number }): Place {
  const free = fitting(plan, thing);
  let place = placeOf(plan.layout, plan.area, thing);
  const [bounds, now] = [boundsOf(plan.area, thing), footprint(thing, place)];
  const [w, d] = [(now.x1 - now.x0) / 2, (now.z1 - now.z0) / 2];
  const x = Math.max(bounds.x0 + w, Math.min(bounds.x1 - w, to.x)), z = Math.max(bounds.z0 + d, Math.min(bounds.z1 - d, to.z));
  const steps = Math.ceil(Math.max(Math.abs(x - place.x), Math.abs(z - place.z)) / 0.04);
  const by = { x: (x - place.x) / steps, z: (z - place.z) / steps };
  for (let i = 0; i < steps; i++) {
    for (const axis of ["x", "z"] as const) {
      const next = { ...place, [axis]: place[axis] + by[axis] };
      if (free(next)) place = next;
    }
  }
  return place;
}

const grid = (half: number, step: number) => Array.from({ length: 2 * Math.round(half / step) + 1 }, (_, i) => (i - Math.round(half / step)) * step);
/** The nearest place to this one where it fits, a step at a time, no more than `reach` away in either direction. */
function nearest(plan: Plan, thing: string, place: Place, reach: number, step: number, turns = [place.turn]): Place | null {
  const free = fitting(plan, thing);
  const spots = grid(reach, step).flatMap((dx) => grid(reach, step).map((dz) => ({ dx, dz, away: Math.hypot(dx, dz) }))).sort((a, b) => a.away - b.away);
  for (const turn of turns) for (const { dx, dz } of spots) {
    const next = { x: place.x + dx, z: place.z + dz, turn };
    if (free(next)) return next;
  }
  return null;
}

/** A quarter turn, 1 to the left and -1 to the right, moved over a little if it has to be. Null if there's no room for it. */
export function turn(plan: Plan, thing: string, by: 1 | -1): Place | null {
  const place = placeOf(plan.layout, plan.area, thing);
  const next = { ...place, turn: (place.turn + by + 4) % 4 };
  return onDesk(thing) ? nearest(plan, thing, next, 0.3, 0.02) : nearest(plan, thing, next, 1, 0.05);
}

/** Straight with everything else, if there's room for that. */
export function tidy(plan: Plan, thing: string): Place {
  const place = placeOf(plan.layout, plan.area, thing);
  const near = (value: number, step: number) => Number((Math.round(value / step) * step).toFixed(3));
  const step = onDesk(thing) ? 0.01 : 0.05;
  const neat = { ...place, x: near(place.x, step), z: near(place.z, step) };
  return fits(plan, thing, neat) ? neat : place;
}

/** For a desk nobody had yet: where it goes at first, or else the nearest room there is. Null if you've filled the whole carpet. */
export function roomFor(plan: Plan, desk: number): Place | null {
  const first = firstPlace(plan.area, `desk${desk}`);
  return nearest(plan, `desk${desk}`, first, AREA.w, 0.2, [0, 2, 1, 3].map((quarter) => (first.turn + quarter) % 4));
}

/** The same place, on the floor of the office. */
export function onFloor(area: number, { x, z, turn }: Place): Place {
  const middle = areaAt(area);
  return { x: middle.x + x, z: middle.z + z, turn };
}
/** A place in the frame of a desk's chair, on the floor of the office. */
export function fromDesk({ area, desk }: Spot, layout: Layout, across: number, ahead: number) {
  return from(onFloor(area, placeOf(layout, area, `desk${desk}`)), across, ahead - CHAIR);
}
/** A desk's own frame: its chair is at the origin and whoever sits there faces +z. */
export function deskAt(spot: Spot, layout: Layout) {
  return { ...fromDesk(spot, layout, 0, 0), angle: angleOf(placeOf(layout, spot.area, `desk${spot.desk}`)) };
}

/** The back wall of a cubicle, high enough to hide who's behind it. A manager has none. */
const BACK: Rect = { x0: -0.98, z0: 0.85, x1: 0.98, z1: 0.92 };
export const dividersOf = ({ area, desks, layout }: Plan) =>
  area === FRONT_DESK ? [] : desks.filter((desk) => desk !== MANAGER).map((desk) => turned(onFloor(area, placeOf(layout, area, `desk${desk}`)), BACK));

/** What's in a corner: a plant, a water cooler, filing cabinets or an armchair, as in office.ts. Two areas next to each other never match. */
export const varietyOf = (area: number, n: number) => (Math.abs(area) * 2 + n + (area % 4 > 1 ? 1 : 0)) % 4;
const WATER = 1, CABINETS = 2, ARMCHAIR = 3;

/** What you bump into, and how high it is if you can get on it: for a desk, that, the walls round it, and whoever sits there. */
const SITTER: Solid = { x0: 0.05, z0: -0.92, x1: 0.75, z1: -0.12 };
const MANAGERS_DESK: Solid[] = [{ x0: -0.98, z0: 0.03, x1: 0.98, z1: 0.92, top: 0.62 }, SITTER];
const BOOTH: Solid[] = [...MANAGERS_DESK, { ...BACK, top: 1.5 }, ...[-0.95, 0.95].map((x) => ({ x0: x - 0.03, z0: 0.03, x1: x + 0.03, z1: 0.85, top: 1.14 }))];
const CORNERS: Record<number, Solid[]> = {
  [CABINETS]: [{ x0: -0.46, z0: -0.27, x1: -0.02, z1: 0.27, top: 1.2 }, { x0: -0.02, z0: -0.27, x1: 0.46, z1: 0.27, top: 0.92 }],
  [ARMCHAIR]: [{ x0: -0.43, z0: -0.38, x1: 0.43, z1: 0.4, top: 0.41 }],
};
function partsOf(area: number, thing: string): Solid[] | undefined {
  if (kindOf(thing) === "desk") return area === FRONT_DESK || numberOf(thing) === MANAGER ? MANAGERS_DESK : BOOTH;
  return kindOf(thing) === "corner" ? CORNERS[varietyOf(area, numberOf(thing))] : undefined;
}
export const solidsOf = (area: number, thing: string, place: Place): Solid[] => {
  const at = onFloor(area, place);
  return partsOf(area, thing)?.map((part) => ({ ...turned(at, part), top: part.top })) ?? [footprint(thing, at)];
};

/** A chair nobody works in. `yaw` is the way you look from it, `top` how high it is, and `exits` where you could put your feet when you get up, best first. */
export type Seat = { key: string; x: number; z: number; yaw: number; top: number; exits: { x: number; z: number }[] };
export const seatsOf = ({ area, desks, layout }: Plan, but: string | null = null): Seat[] =>
  standing(area, desks).filter((thing) => kindOf(thing) === "corner" && varietyOf(area, numberOf(thing)) === ARMCHAIR && keyOf(area, thing) !== but).map((thing) => {
    const at = onFloor(area, placeOf(layout, area, thing));
    const exits = [[0, -0.8], [-0.85, 0], [0.85, 0], [0, 0.82]].map(([across, ahead]) => from(at, across!, ahead!));
    return { key: keyOf(area, thing), x: at.x, z: at.z, yaw: -angleOf(at), top: CORNERS[ARMCHAIR]![0]!.top!, exits };
  });

/** The water coolers in an area, and which way they're turned. */
export const coolersOf = ({ area, desks, layout }: Plan) =>
  standing(area, desks).filter((thing) => kindOf(thing) === "corner" && varietyOf(area, numberOf(thing)) === WATER).map((thing) => {
    const at = onFloor(area, placeOf(layout, area, thing));
    return { x: at.x, z: at.z, angle: angleOf(at) };
  });

/** Everything you can bump into, besides walls. `but` is what you have in your paws. */
export const furniture = (plans: Plan[], but: string | null = null): Solid[] => [
  ...[RADIO, COOLER, CART, BIN, COLUMN].map(({ x, z, w, d }) => around(x, z, w, d)),
  around(LECTERN.x, LECTERN.z, 0.8, 0.5),
  ...plans.flatMap(({ area, desks, layout }) => standing(area, desks).filter((thing) => keyOf(area, thing) !== but).flatMap((thing) => solidsOf(area, thing, placeOf(layout, area, thing)))),
];

/**
 * Where you could stand to talk to someone, best first: behind their chair, or beside a manager, whose back is to the edge of the carpet,
 * on the side their thoughts don't float. Then closer, and further round.
 */
export function besides(spot: Spot, layout: Layout) {
  const best = spot.desk === MANAGER && spot.area !== FRONT_DESK ? [-2.2, -1.7] as const : [0.05, -2.7] as const;
  const round = [2.7, 2.2, 1.8, 1.5].flatMap((away) => [0, -0.4, 0.4, -0.8, 0.8, -1.2, 1.2, -1.6, 1.6].map((angle) => [0.4 + Math.sin(angle) * away, -Math.cos(angle) * away] as const));
  return [best, ...round].map(([across, ahead]) => fromDesk(spot, layout, across, ahead));
}
/** Room for you all round. */
export const roomAround = (solids: Rect[], girth: number, { x, z }: { x: number; z: number }) => !solids.some((s) => { const r = grow(s, girth); return x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1; });
