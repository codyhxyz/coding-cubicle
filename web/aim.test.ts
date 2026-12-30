import { expect, test } from "bun:test";
import { FINGERTIP, whoIsMeant } from "./aim.ts";
import type { Sighting } from "./labels.ts";

const [HEIGHT, FOCAL] = [900, 749];
/** Someone this many metres away, with the top of their head here on screen. */
const at = (paneId: string, away: number, x: number, behind = false): Sighting => ({ paneId, area: 0, x, y: 400, metre: FOCAL / away, away, behind });
const look = (seen: Sighting[], x: number, held: string | null = null, share?: number) => whoIsMeant(seen, { x, y: 450 }, HEIGHT, held, share);

test("looking beside someone is enough", () => {
  expect(look([at("a", 3, 700)], 700 + 270)).toBe("a");
  expect(look([at("a", 10, 700)], 700 + 110)).toBe("a");
});

test("looking somewhere else is not", () => {
  expect(look([at("a", 3, 700)], 700 + 320)).toBeNull();
  expect(look([at("a", 15, 700)], 700 + 100)).toBeNull();
});

test("between two it's whoever you're clearly nearer to, however near the other is", () => {
  const two = [at("a", 3, 400), at("b", 8, 700)];
  expect(look(two, 700)).toBe("b");
  expect(look(two, 550)).toBe("a");
});

test("halfway between two neighbours it's neither, whoever it was before", () => {
  for (const away of [2, 3, 6, 10]) {
    const apart = (1.9 * FOCAL) / away;
    const two = [at("a", away, 700 - apart / 2), at("b", away, 700 + apart / 2)];
    for (const held of [null, "a", "b"]) expect(look(two, 700, held)).toBeNull();
    expect(look(two, 700 - apart * 0.35)).toBe("a");
    expect(look(two, 700 + apart * 0.35)).toBe("b");
  }
});

test("right on two at once, it's the nearer one", () => {
  expect(look([at("far", 6, 700), at("near", 3, 700)], 700)).toBe("near");
});

test("it doesn't flicker where someone stops being who you mean, and lets go once you're on the other", () => {
  const two = [at("a", 6, 500), at("b", 6, 760)];
  expect(look(two, 598)).toBeNull();
  expect(look(two, 598, "a")).toBe("a");
  expect(look(two, 760, "a")).toBe("b");
});

test("a head over a divider doesn't take you from someone in plain view", () => {
  expect(look([at("hidden", 6, 760, true), at("a", 6, 500)], 630)).toBe("a");
});

test("a finger can still tap the floor beside someone", () => {
  expect(look([at("a", 4, 700)], 700 + 110, null, FINGERTIP)).toBe("a");
  expect(look([at("a", 4, 700)], 700 + 160, null, FINGERTIP)).toBeNull();
});
