import { expect, test } from "bun:test";
import { arrange, stack } from "./labels.ts";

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
