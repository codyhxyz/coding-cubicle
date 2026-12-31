import { expect, test } from "bun:test";
import { Attention } from "./attention.ts";

const FPS = 60;
/** Plays loudness, second by second, and returns when a head starts to go down. */
function nodsTo(level: (t: number) => number, seconds: number) {
  const attention = new Attention();
  const nods: number[] = [];
  let before = 0;
  for (let i = 0; i < seconds * FPS; i++) {
    attention.hear(level(i / FPS), 1 / FPS);
    const now = attention.depth(0);
    if (now > 0.01 && before <= 0.01) nods.push(i / FPS);
    before = now;
  }
  return nods;
}
/** Syllables: up and down five times a second. */
const talk = (t: number) => -30 - 5 * Math.abs(Math.sin(t * Math.PI * 5));
const HUM = -62;

test("nobody nods at silence, or at a noisy room", () => {
  expect(nodsTo(() => HUM, 10)).toEqual([]);
  expect(nodsTo((t) => HUM + 4 * Math.sin(t * 9), 10)).toEqual([]);
});

test("they nod when you pause, and not before you've said something", () => {
  const nods = nodsTo((t) => ((t > 1 && t < 3) || (t > 5 && t < 9.5) ? talk(t) : HUM), 12);
  expect(nods).toHaveLength(2);
  expect(nods[0]).toBeWithin(3.1, 3.5);
  expect(nods[1]).toBeWithin(9.6, 10);
  expect(nodsTo((t) => (t > 1 && t < 1.3 ? talk(t) : HUM), 4)).toEqual([]); // a cough
});

test("and at a word you lean on", () => {
  const nods = nodsTo((t) => (t > 2.5 && t < 2.7 ? -20 : talk(t)), 4);
  expect(nods).toHaveLength(1);
  expect(nods[0]).toBeWithin(2.5, 2.75);
});
