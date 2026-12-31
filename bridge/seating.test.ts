import { expect, test } from "bun:test";
import { clear, GIRTH, keepClear, standingOn } from "../web/walk.ts";
import { CAVE, LAKE, AREAS, areaAt, areaNear, BIN, CART, COLUMN, COOLER, DESKS, doorsOf, ELEVATOR, FRONT_DESK, groundAt, hallFor, inside, MANAGER, MIC, onPodium, PODIUM, PARAPET, ROOF, STREET, wallsOf, around, carOf, ceilingAt, LEVELS, levelAt, shaftOf, STEPS, type Level, type Rect } from "./floor.ts";
import { besides, furniture, roomAround } from "./layout.ts";
import { COATS, coatOf, LOOKS, SPECIES, speciesOf } from "./looks.ts";
import { Seating } from "./seating.ts";
import { OFFICE } from "./types.ts";

const herd = (sections: Record<string, string[]>) =>
  [Object.keys(sections), new Map(Object.entries(sections).flatMap(([id, panes]) => panes.map((pane) => [pane, id] as const)))] as const;
const team = (id: string, size: number) => Array.from({ length: size }, (_, i) => `${id}-${i}`);

test("every section has an area to itself, nearest the elevator first", () => {
  const seating = new Seating();
  seating.update(...herd({ a: team("a", 5), b: team("b", 1), c: team("c", 2) }));
  expect(Object.values(seating.homes).map((home) => home.area)).toEqual([0, 1, 2]);
  for (const seat of Object.values(seating.seats)) expect(seat.area).toBe(seating.homes[seat.sectionId]!.area);
});

test("nobody moves when someone leaves or a section closes, and a hire takes the free desk", () => {
  const seating = new Seating();
  seating.update(...herd({ a: ["a1"], b: ["b1", "b2", "b3"], c: ["c1"] }));
  const before = structuredClone(seating.toJSON());
  seating.update(...herd({ b: ["b1", "b3"], c: ["c1"] }));
  expect(seating.homes).toEqual({ b: before.homes.b!, c: before.homes.c! });
  expect(seating.seats).toEqual({ b1: before.seats.b1!, b3: before.seats.b3!, c1: before.seats.c1! });
  seating.update(...herd({ b: ["b1", "b3", "b4"], c: ["c1"], d: ["d1"] }));
  expect(seating.seats.b4!.desk).toBe(before.seats.b2!.desk);
  expect(seating.homes.d!.area).toBe(before.homes.a!.area);
});

test("a section that outgrows its area gets a second one, not somebody else's", () => {
  const seating = new Seating();
  seating.update(...herd({ a: team("a", DESKS.length + 2), b: team("b", 1) }));
  const areas = (id: string) => [...new Set(Object.values(seating.seats).filter((seat) => seat.sectionId === id).map((seat) => seat.area))];
  expect(areas("a")).toHaveLength(2);
  expect(areas("a")).not.toContain(areas("b")[0]);
});

test("a manager sits at the head of their area, and the assistant manager by the elevator", () => {
  const seating = new Seating();
  const sections = { a: ["a1", "a2"], b: ["b1"], [OFFICE]: ["boss"] };
  seating.update(...herd(sections), new Set(["a2", "boss"]));
  expect(seating.seats).toMatchObject({ a1: { area: 0, desk: 0 }, a2: { area: 0, desk: MANAGER }, b1: { area: 1, desk: 0 }, boss: { area: FRONT_DESK, desk: MANAGER } });
  // Promoted, and back again. Everyone else stays put.
  seating.update(...herd(sections), new Set(["b1", "boss"]));
  expect(seating.seats).toMatchObject({ a1: { area: 0, desk: 0 }, a2: { area: 0, desk: 1 }, b1: { area: 1, desk: MANAGER } });
  // One head of the table: a second manager takes an ordinary desk, and nothing moves on the next look.
  seating.update(...herd(sections), new Set(["a1", "a2", "b1", "boss"]));
  const settled = structuredClone(seating.toJSON());
  expect(seating.update(...herd(sections), new Set(["a1", "a2", "b1", "boss"]))).toBe(false);
  expect(seating.toJSON()).toEqual(settled);
  expect([seating.seats.a1!.desk, seating.seats.a2!.desk].sort()).toEqual([1, MANAGER]);
});

test("an area's furniture goes back to how it was at first, and that can be undone, without touching the others", () => {
  const seating = new Seating();
  seating.update(...herd({ a: team("a", 4), b: team("b", 2) }));
  seating.move(1, "corner0", { x: -4.3, z: -1.25, turn: 2 });
  seating.move(0, "corner0", { x: -4.3, z: -1.25, turn: 2 });
  seating.move(0, "mug0", { x: 0.7, z: 0.4, turn: 0 });
  const [before, other] = [structuredClone(seating.layout), structuredClone(seating.layout["1/corner0"])];
  seating.arrange(0, {});
  expect(seating.layout).toEqual({ "1/corner0": other! });
  seating.arrange(0, { corner0: before["0/corner0"]!, mug0: before["0/mug0"]! });
  expect(seating.layout).toEqual(before);
  // All or nothing.
  expect(() => seating.arrange(0, { corner0: { x: 0, z: 0, turn: 0 }, corner1: { x: 0, z: 0, turn: 0 } })).toThrow();
  expect(() => seating.arrange(0, { corner0: { x: 90, z: 0, turn: 0 } })).toThrow();
  expect(() => seating.arrange(7, {})).toThrow();
  expect(seating.layout).toEqual(before);
});

test("you can walk from the elevator to everyone, and the walls hold", () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 12; round++) {
    const seating = new Seating();
    const sizes = Array.from({ length: 1 + Math.floor(random() * 18) }, () => 1 + Math.floor(random() * 7));
    const sections = { ...Object.fromEntries(sizes.map((size, i) => [`s${i}`, team(`s${i}`, size)])), [OFFICE]: ["office-0"] };
    // About half the areas have a manager.
    seating.update(...herd(sections), new Set(["office-0", ...sizes.flatMap((_, i) => (random() < 0.5 ? [`s${i}-0`] : []))]));
    const seats = Object.values(seating.seats);
    const areas = [...new Set([...Object.values(seating.homes), ...seats].map((held) => held.area))];
    const hall = hallFor(areas);
    const plans = areas.map((area) => ({ area, desks: seats.filter((seat) => seat.area === area).map((seat) => seat.desk), layout: seating.layout }));
    const solids = [...wallsOf(hall), doorsOf("office"), ...furniture(plans)];

    // Flood the floor in steps of 30 cm.
    const step = 0.3;
    const key = (i: number, j: number) => `${i},${j}`;
    const start: [number, number] = [0, Math.round((ELEVATOR.z - 1) / step)];
    const reached = new Set([key(...start)]);
    const queue = [start];
    while (queue.length) {
      const [i, j] = queue.pop()!;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const [x, z] = [(i + di) * step, (j + dj) * step];
        if (reached.has(key(i + di, j + dj)) || solids.some((s) => inside({ x0: s.x0 - GIRTH, x1: s.x1 + GIRTH, z0: s.z0 - GIRTH, z1: s.z1 + GIRTH }, x, z))) continue;
        if (!inside(hall, x, z)) throw new Error(`Outside at ${x}, ${z}`);
        reached.add(key(i + di, j + dj));
        queue.push([i + di, j + dj]);
      }
    }
    expect(reached.has(key(Math.round(MIC.x / step), Math.round(MIC.z / step)))).toBe(true);
    for (const seat of seats) {
      const visit = besides(seat, seating.layout)[0]!;
      expect(roomAround(solids, GIRTH, visit)).toBe(true);
      const corners = [Math.floor, Math.ceil].flatMap((i) => [Math.floor, Math.ceil].map((j) => key(i(visit.x / step), j(visit.z / step))));
      expect(corners.some((corner) => reached.has(corner))).toBe(true);
      expect(areaNear(visit.x, visit.z, areas)).toBe(seat.area);
    }
  }
});

test("you're at one area at most, and at none in the middle of an aisle", () => {
  const all = [FRONT_DESK, ...AREAS.map((_, area) => area)];
  expect(areaNear(ELEVATOR.x, ELEVATOR.z - 1, all)).toBeNull();
  for (const a of all.slice(1)) for (const b of all.slice(1)) {
    const [from, to] = [areaAt(a), areaAt(b)];
    if (a === b || Math.abs(from.row - to.row) + Math.abs(from.x - to.x) / 14.1 > 1) continue;
    expect(areaNear((from.x + to.x) / 2, (from.z + to.z) / 2, all)).toBeNull();
  }
});

test("the podium is two steps up, belongs to no area, and has the whole floor in front of it", () => {
  expect([groundAt(ELEVATOR.x, ELEVATOR.z - 1), groundAt(PODIUM.x + PODIUM.w / 2 + 0.1, PODIUM.z), groundAt(MIC.x, MIC.z)]).toEqual([0, 0.15, 0.3]);
  expect([onPodium(MIC), onPodium({ x: ELEVATOR.x, z: ELEVATOR.z - 1 })]).toEqual([true, false]);
  const all = [FRONT_DESK, ...AREAS.map((_, area) => area)];
  expect(areaNear(MIC.x, MIC.z, all)).toBeNull();
  for (const area of all.slice(1)) expect(areaAt(area).floor.z1).toBeLessThan(PODIUM.z - PODIUM.d / 2 - PODIUM.rim);
});

test("what stands in the open floor is on nobody's carpet, and leaves the podium free", () => {
  const all = [FRONT_DESK, ...AREAS.map((_, area) => area)].map((area) => areaAt(area).floor);
  const meet = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
  for (const { x, z, w, d } of [COOLER, CART, BIN, COLUMN]) expect([...all, ...STEPS].some((other) => meet(around(x, z, w, d), other))).toBe(false);
});

test("every floor has its elevator in the same place, and the meadow and the basement aren't flat", () => {
  for (const level of Object.keys(LEVELS) as Level[]) {
    const car = carOf(level), [x, z] = [(car.x0 + car.x1) / 2, (car.z0 + car.z1) / 2];
    expect(levelAt(z)).toBe(level);
    expect(z - LEVELS[level].z).toBeCloseTo(carOf("office").z0 + (car.z1 - car.z0) / 2);
    expect(groundAt(x, z)).toBe(0);
    expect(ceilingAt(x, z)).toBeLessThan(ceilingAt(x, z - 4));
    expect(roomAround([...shaftOf(level), doorsOf(level)], GIRTH, { x, z })).toBe(true);
  }
  expect(groundAt(0, LEVELS.meadow.z)).toBeGreaterThan(0.1);
  const down = LEVELS.basement.z;
  expect(groundAt(LAKE.x, down + LAKE.z)).toBeLessThan(LAKE.y - 0.2);
  // Above the water everywhere else, or the lake would be bigger than it looks.
  for (let x = CAVE.x0; x <= CAVE.x1; x += 0.3) for (let z = CAVE.z0; z <= CAVE.z1; z += 0.3) {
    if (Math.hypot((x - LAKE.x) / LAKE.w, (z - LAKE.z) / LAKE.d) > 1.02) expect(groundAt(x, down + z)).toBeGreaterThan(LAKE.y);
  }
});

test("you can get up on the wall round the roof, and past it there's nothing until the street", () => {
  const z = LEVELS.roof.z, edge = ROOF.x1 + PARAPET.d;
  const wall = { x0: ROOF.x1, x1: edge, z0: z + ROOF.z0, z1: z + ROOF.z1, top: PARAPET.top };
  expect(keepClear(ROOF.x1 - 0.1, z, [wall]).x).toBeCloseTo(ROOF.x1 - GIRTH);
  expect(standingOn(ROOF.x1 + 0.1, z, [wall], 1.2)).toBe(PARAPET.top);
  expect(standingOn(edge + 0.1, z, [wall], 1.2)).toBe(PARAPET.top);
  expect(standingOn(edge + GIRTH, z, [wall], 1.2)).toBe(STREET);
  expect(standingOn(edge + GIRTH, 0, [], 0)).toBe(0);
});

test("walking into things slides you along them and never through", () => {
  const wall = [{ x0: 0, z0: 0, x1: 4, z1: 0.2 }];
  expect(keepClear(2, -0.1, wall)).toEqual({ x: 2, z: -GIRTH });
  expect(keepClear(2, -1, wall)).toEqual({ x: 2, z: -1 });
  expect(keepClear(2, 0.15, wall).z).toBeCloseTo(0.2 + GIRTH);
  expect(clear(2, -1, 2, 1, wall)).toBe(false);
  expect(clear(5, -1, 5, 1, wall)).toBe(true);
});

test("a species comes back only once every other has a desk", () => {
  const seating = new Seating();
  const ids = Array.from({ length: SPECIES }, (_, n) => `w${n % 6}:p${n}`);
  const seat = (count: number) => seating.update(["w0", "w1", "w2", "w3", "w4", "w5"], new Map(ids.slice(0, count).map((id) => [id, id.split(":")[0]!])));
  seat(9);
  const before = structuredClone(seating.seats);
  seat(SPECIES);
  expect(new Set(Object.values(seating.seats).map(({ look }) => speciesOf(look))).size).toBe(SPECIES);
  for (const id of Object.keys(before)) expect(seating.seats[id]!.look).toBe(before[id]!.look);
});

test("whoever was here before there were more species is still who they were", () => {
  for (let look = 0; look < 36; look++) expect([speciesOf(look), coatOf(look)]).toEqual([look % 12, Math.floor(look / 12)]);
  expect(new Set(Array.from({ length: LOOKS }, (_, look) => speciesOf(look) * COATS + coatOf(look))).size).toBe(LOOKS);
});
