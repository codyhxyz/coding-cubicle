import { expect, test } from "bun:test";
import { AREAS, FRONT_DESK } from "../bridge/floor.ts";
import { keyOf } from "./travel.ts";

const keys = [FRONT_DESK, ...AREAS.keys()].map(keyOf).filter((key) => key !== null);

test("numbers first, and no two areas share a key", () => {
  expect(keys.slice(0, 11).join("")).toBe("0123456789T");
  expect(new Set(keys).size).toBe(keys.length);
});

test("no area takes a key that does something else in the office", () => {
  for (const key of "WASDQERVGCZHFM") expect(keys).not.toContain(key);
});
