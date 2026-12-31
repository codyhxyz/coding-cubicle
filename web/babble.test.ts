import { expect, test } from "bun:test";
import { LOOKS } from "../bridge/looks.ts";
import { blipsOf, heard, voiceOf, volumeAt } from "./babble.ts";

test("nothing gets through from further off, and it only gets quieter on the way there", () => {
  const steps = Array.from({ length: 100 }, (_, i) => volumeAt(i / 10));
  expect(steps).toEqual(steps.toSorted((a, b) => b - a));
  expect(steps[0]).toBe(1);
  expect(volumeAt(3.5)).toBeLessThan(0.3); // the next desk
  expect(volumeAt(4.5)).toBe(0);
  expect(volumeAt(30)).toBe(0);
});

test("when everyone answers at once, you hear the two nearest", () => {
  expect(heard([4, 1, 9, 3, 2].map((away) => ({ away })))).toEqual([{ away: 1 }, { away: 2 }]);
  expect(heard([{ away: 9 }, { away: 4 }])).toEqual([{ away: 4 }]);
  expect(heard([{ away: 9 }])).toEqual([]);
});

test("a sentence always sounds the same, and is over soon after its last word", () => {
  const text = "Sure, I'll fix the login page first and then show you.";
  expect(blipsOf(text)).toEqual(blipsOf(text));
  expect(blipsOf(text).map(({ at }) => at)).toEqual(blipsOf(text).map(({ at }) => at).toSorted((a, b) => a - b));
  const { at, seconds } = blipsOf(Array(28).fill("word").join(" ")).at(-1)!; // as long as a reply gets
  expect(at + seconds).toBeLessThan(2);
});

test("it ends on the way up for a question, and down for the rest", () => {
  const end = (text: string) => blipsOf(text).at(-1)!.slide;
  expect(end("Which one do you mean?")).toBeGreaterThan(0);
  expect(end("On it.")).toBeLessThan(0);
});

test("everyone has a voice, and it's one you can hear", () => {
  for (let look = 0; look < LOOKS; look++) {
    const { hertz } = voiceOf(look);
    expect(hertz).toBeGreaterThan(120);
    expect(hertz).toBeLessThan(500);
  }
});
