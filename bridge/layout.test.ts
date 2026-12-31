import { expect, test } from "bun:test";
import { GIRTH, keepClear, standingOn } from "../web/walk.ts";
import { AREAS, areaAt, DESKS, doorsOf, FRONT_DESK, hallFor, inside, MANAGER, wallsOf } from "./floor.ts";
import { fits, footprint, from, furniture, into, keyOf, onDesk, onFloor, placeOf, roomAround, seatsOf, slide, solidsOf, standing, tidy, turn, type Layout, type Plan } from "./layout.ts";
import { Seating } from "./seating.ts";

const FULL = [...DESKS.map((_, desk) => desk), MANAGER];
const planOf = (area: number, layout: Layout = {}): Plan => ({ area, desks: area === FRONT_DESK ? [MANAGER] : FULL, layout });
const everything = ({ area, desks }: Plan) => [...standing(area, desks), ...desks.flatMap((desk) => [`keepsake${desk}`, `mug${desk}`])];

let seed = 11;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

test("to begin with, everything has its own place in every area, and no two cubicles touch", () => {
  for (const area of [FRONT_DESK, ...AREAS.keys()]) {
    const plan = planOf(area);
    for (const thing of everything(plan)) expect([area, thing, fits(plan, thing, placeOf({}, area, thing))]).toEqual([area, thing, true]);
    const booths = plan.desks.map((desk) => footprint(`desk${desk}`, placeOf({}, area, `desk${desk}`)));
    booths.forEach((a, i) => booths.slice(i + 1).forEach((b) => expect(Math.max(a.x0 - b.x1, b.x0 - a.x1, a.z0 - b.z1, b.z0 - a.z1)).toBeGreaterThan(0.2)));
  }
});

test("however you push, turn and put things down, nothing leaves its area or ends up in anything else", () => {
  for (const area of [FRONT_DESK, 0, 1, 7]) {
    const layout: Layout = {};
    const plan = planOf(area, layout);
    const things = everything(plan);
    const { floor } = areaAt(area);
    for (let round = 0; round < 1500; round++) {
      const thing = things[Math.floor(random() * things.length)]!;
      const key = keyOf(area, thing);
      const reach = onDesk(thing) ? 3 : 20;
      if (random() < 0.3) layout[key] = turn(plan, thing, random() < 0.5 ? 1 : -1) ?? placeOf(layout, area, thing);
      else layout[key] = slide(plan, thing, { x: (random() - 0.5) * reach, z: (random() - 0.5) * reach });
      layout[key] = tidy(plan, thing);
      expect(fits(plan, thing, layout[key]!)).toBe(true);
      if (onDesk(thing)) continue;
      const r = footprint(thing, onFloor(area, layout[key]!));
      for (const [x, z] of [[r.x0 + 0.01, r.z0 + 0.01], [r.x1 - 0.01, r.z1 - 0.01]] as const) expect(inside(floor, x, z)).toBe(true);
    }
    for (const thing of things) expect(fits(plan, thing, placeOf(layout, area, thing))).toBe(true);
  }
});

test("a point in something's own frame is the same point again when you come back", () => {
  for (const quarter of [0, 1, 2, 3]) {
    const place = { x: 2, z: -3, turn: quarter };
    const { x, z } = from(place, 0.4, 1.1);
    const back = into(place, x, z);
    expect([back.across, back.ahead].map((n) => Number(n.toFixed(6)))).toEqual([0.4, 1.1]);
  }
});

const crew = (n: number): [string[], Map<string, string>] => [["a"], new Map(Array.from({ length: n }, (_, i) => [`p${i}`, "a"]))];

test("a hire gets a desk where there's room, wherever you've put everything", () => {
  const seating = new Seating();
  seating.update(...crew(1));
  // Their only neighbour stands right where the next one would go.
  const { x, z, turn } = placeOf({}, 0, "desk1");
  seating.move(0, "desk0", { x: x - 0.5, z, turn });
  for (let n = 2; n <= DESKS.length; n++) {
    seating.update(...crew(n));
    const plan = { area: 0, desks: Object.values(seating.seats).map((seat) => seat.desk), layout: seating.layout };
    expect(plan.desks).toHaveLength(n);
    for (const thing of standing(0, plan.desks)) expect(fits(plan, thing, placeOf(seating.layout, 0, thing))).toBe(true);
  }
  expect(seating.layout["0/desk0"]).toEqual({ x: x - 0.5, z, turn });
  expect(seating.update(...crew(DESKS.length))).toBe(false);
});

test("what you moved is kept, until the desk or the area it was at is gone", () => {
  const seating = new Seating();
  seating.update(...crew(2));
  seating.move(0, "corner0", { x: -4.5, z: 0, turn: 1 });
  seating.move(0, "mug1", { x: 0.7, z: 0.2, turn: 1 });
  const again = new Seating(seating.homes, seating.seats, structuredClone(seating.toJSON().layout));
  expect(Object.keys(again.layout)).toEqual(["0/corner0", "0/mug1"]);
  again.update(...crew(1));
  expect(Object.keys(again.layout)).toEqual(["0/corner0"]);
  again.update([], new Map());
  expect(again.layout).toEqual({});
});

test("the office turns down what isn't there, what doesn't fit and what isn't a place", () => {
  const seating = new Seating();
  seating.update(...crew(1));
  const at = { x: 0, z: 0, turn: 0 };
  for (const [area, thing, place] of [[0, "desk4", at], [3, "board", at], [0, "piano", at], [0, "keepsake9", at], [0, "corner0", { ...at, x: 6 }], [0, "corner0", placeOf({}, 0, "desk0")], [0, "corner0", { ...at, x: NaN }], [0, "corner0", { ...at, x: 4, turn: 0.5 }]] as const)
    expect(() => seating.move(area, thing, place)).toThrow();
  expect(seating.layout).toEqual({});
});

test("you land on furniture from above, bump into it from below, and get off anywhere", () => {
  const desk = solidsOf(0, "desk0", placeOf({}, 0, "desk0")).find(({ top }) => top === 0.62)!;
  const [x, z] = [(desk.x0 + desk.x1) / 2, (desk.z0 + desk.z1) / 2];
  expect(standingOn(x, z, [desk], 0)).toBe(0);
  expect(standingOn(x, z, [desk], 0.62)).toBe(0.62);
  expect(standingOn(x, desk.z1 + 1, [desk], 0.62)).toBe(0);
  expect(keepClear(x, z, [desk], 0.62)).toEqual({ x, z });
  expect(keepClear(x, z, [desk], 0.3)).not.toEqual({ x, z });
  // Touching it isn't being on it, or jumping beside it would put you up there.
  expect(standingOn(x, desk.z1 + GIRTH - 1e-9, [desk], 1)).toBe(0);
  // Nobody stands on whoever works there.
  expect(solidsOf(0, "desk0", placeOf({}, 0, "desk0")).filter(({ top }) => top === undefined)).toHaveLength(1);
});

test("you can sit in every armchair and get up again, whichever way it's turned", () => {
  let chairs = 0;
  for (const area of [FRONT_DESK, ...AREAS.keys()]) for (const quarter of [0, 1, 2, 3]) {
    const layout: Layout = {};
    for (const thing of ["corner0", "corner1"]) layout[keyOf(area, thing)] = { ...placeOf({}, area, thing), turn: quarter };
    const plan = planOf(area, layout);
    const solids = [...wallsOf(hallFor([area])), doorsOf("office"), ...furniture([plan])];
    for (const { x, z, yaw, top, exits } of seatsOf(plan)) {
      chairs++;
      expect(standingOn(x, z, solids, top)).toBe(top);
      expect(exits.some((exit) => roomAround(solids, GIRTH * 0.95, exit))).toBe(true);
      // The first way out is straight ahead of you.
      expect((exits[0]!.x - x) * Math.sin(yaw) - (exits[0]!.z - z) * Math.cos(yaw)).toBeCloseTo(0.8);
    }
  }
  expect(chairs).toBeGreaterThan(100);
});
