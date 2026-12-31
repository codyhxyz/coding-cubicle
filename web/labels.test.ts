import { expect, test } from "bun:test";
import { arrange, stack, type Box } from "./labels.ts";

test("goals never cover each other, and stay between the sides of the screen", () => {
  let seed = 3;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 300; round++) {
    const boxes = stack(Array.from({ length: 1 + Math.floor(random() * 10) }, () => ({ x: random() * 1300 - 100, y: 200 + random() * 200, w: 90 + random() * 100, h: 24 + random() * 60 })), 1141);
    boxes.forEach((a, i) => {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.x + a.w).toBeLessThanOrEqual(1141);
      for (const b of boxes.slice(i + 1)) expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false);
    });
  }
});

test("the first one asked for gets exactly the place it wanted", () => {
  const [first, second] = stack([{ x: 100, y: 100, w: 80, h: 30 }, { x: 110, y: 110, w: 80, h: 30 }], 800);
  expect(first).toEqual({ x: 100, y: 100, w: 80, h: 30 });
  expect(second!.y).toBeLessThan(100);
});

test("an open bubble stays on the screen, however close you are", () => {
  const { now } = arrange([{ x: 300, y: 40, small: { w: 100, h: 30 }, open: { w: 200, h: 90 } }], 600)[0]!;
  expect(now.y).toBeGreaterThan(0);
  expect(now.h).toBe(90);
});

const meet = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test("no bubble goes over or under what somebody is saying, wherever that is", () => {
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 500; round++) {
    const said = { x: 10 + random() * 700, y: 10 + random() * 300, w: 90 + random() * 240, h: 50 + random() * 60 };
    const people = Array.from({ length: 1 + Math.floor(random() * 6) }, (_, n) => ({ x: random() * 1100, y: 40 + random() * 350, small: { w: 90 + random() * 100, h: 24 + random() * 30 }, open: n === 0 && round % 2 ? { w: 290, h: 90 } : null }));
    const places = arrange(people, 1141, [said]);
    places.forEach(({ now }, i) => {
      expect(meet(now, said)).toBe(false);
      if (people[i]!.open) expect([now.x > 0, now.x + now.w < 1141, now.y > 0]).toEqual([true, true, true]);
      for (const other of places.slice(i + 1)) expect(meet(now, other.now)).toBe(false);
    });
  }
});

test("an answer elsewhere on the screen moves nobody's bubble", () => {
  const people = [{ x: 300, y: 200, small: { w: 100, h: 30 }, open: { w: 200, h: 90 } }];
  expect(arrange(people, 1000, [{ x: 700, y: 120, w: 200, h: 60 }])).toEqual(arrange(people, 1000));
});
