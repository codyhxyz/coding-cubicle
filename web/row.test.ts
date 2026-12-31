import { expect, test } from "bun:test";
import { add, without } from "./row.ts";

test("a desk holds three gifts, and a fourth takes the oldest one's place", () => {
  const row = ["a", "b", "c", "d"].reduce<(string | null)[]>((row, one) => add(row, one, 3), []);
  expect(row).toEqual(["b", "c", "d"]);
});

test("taking one away leaves the others where they are, and the next one fills the gap", () => {
  const left = without(["a", "b", "c"], 1)!;
  expect(left).toEqual(["a", null, "c"]);
  expect(add(left, "d", 3)).toEqual(["a", "d", "c"]);
});

test("a desk you've cleared has nothing left to remember", () => {
  expect(without([null, "b", null], 1)).toBeNull();
});
