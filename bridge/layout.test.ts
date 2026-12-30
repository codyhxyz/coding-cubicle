import { expect, test } from "bun:test";
import { AREAS, areaAt, DESKS, FRONT_DESK, inside, MANAGER } from "./floor.ts";
import { fits, footprint, from, into, keyOf, onDesk, onFloor, placeOf, slide, standing, tidy, turn, type Layout, type Plan } from "./layout.ts";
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
      if (random() < 0.3) layout[key] = turn(plan, thing) ?? placeOf(layout, area, thing);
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
