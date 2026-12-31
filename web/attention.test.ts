import { expect, test } from "bun:test";
import { Attention, nodFor } from "./attention.ts";

const FPS = 60, ALWAYS = 1;
/** Plays loudness, second by second, and returns when a head starts to go down. */
function nodsTo(level: (t: number) => number, seconds: number) {
  const attention = new Attention();
  const nods: number[] = [];
  let before = 0;
  for (let i = 0; i < seconds * FPS; i++) {
    attention.hear(level(i / FPS), 1 / FPS);
    const now = attention.nod(ALWAYS).down;
    if (now > 0.004 && before <= 0.004 && i / FPS - (nods.at(-1) ?? -9) > 1.2) nods.push(i / FPS);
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
  expect(nods[0]).toBeWithin(3.1, 4);
  expect(nods[1]).toBeWithin(9.6, 10.5);
  expect(nodsTo((t) => (t > 1 && t < 1.3 ? talk(t) : HUM), 4)).toEqual([]); // a cough
});

test("and at a word you lean on", () => {
  const nods = nodsTo((t) => (t > 2.5 && t < 2.7 ? -20 : talk(t)), 4);
  expect(nods).toHaveLength(1);
  expect(nods[0]).toBeWithin(2.5, 3.3);
});

test("and now and then if you never stop", () => {
  const nods = nodsTo(talk, 15);
  expect(nods.length).toBeWithin(2, 5);
});

test("nods are as varied as people's: about half go down once, and hardly two are the same", () => {
  const dips = (id: number) => {
    const path = Array.from({ length: 240 }, (_, i) => nodFor(id, 1, 5, i / 100).down);
    return { times: path.filter((down, i) => down > 0.005 && down > path[i - 1]! && down >= path[i + 1]!).length, far: Math.max(...path) };
  };
  const all = Array.from({ length: 400 }, (_, id) => dips(id));
  const share = (times: number) => all.filter((nod) => nod.times === times).length / all.length;
  expect(share(1)).toBeWithin(0.42, 0.6);
  expect(share(2)).toBeWithin(0.25, 0.42);
  expect(share(3)).toBeWithin(0.08, 0.25);
  expect(new Set(all.map(({ far }) => far.toFixed(3))).size).toBeGreaterThan(60);
  expect(Math.max(...all.map(({ far }) => far))).toBeLessThan(0.23);
});

test("a head at rest is at rest", () => {
  const attention = new Attention();
  for (let i = 0; i < 600; i++) {
    attention.hear(HUM, 1 / FPS);
    expect(attention.nod(3)).toEqual({ down: 0, shut: false });
  }
});
