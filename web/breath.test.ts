import { expect, test } from "bun:test";
import { Breath } from "./breath.ts";

/** The same dice every time. */
function dice(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
function stand(seconds: number, fps: number) {
  const breath = new Breath(dice(7));
  return Array.from({ length: seconds * fps }, () => {
    breath.update(1 / fps);
    return breath.up;
  });
}
/** When each breath is at its fullest, in seconds. */
const fullest = (ups: number[], fps: number) => ups.flatMap((up, i) => (i && up > 0.006 && up >= ups[i - 1]! && up > (ups[i + 1] ?? Infinity) ? [i / fps] : []));

test("you breathe about as often at any frame rate, and no two breaths take as long", () => {
  for (const fps of [30, 60, 120]) {
    const peaks = fullest(stand(120, fps), fps);
    const gaps = peaks.slice(1).map((at, i) => at - peaks[i]!);
    const mean = gaps.reduce((a, b) => a + b) / gaps.length;
    expect(mean).toBeGreaterThan(2.3);
    expect(mean).toBeLessThan(2.9);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.4);
  }
});

test("a breath lifts you a centimetre or so, and never jumps", () => {
  const ups = stand(120, 60);
  ups.forEach((up, i) => {
    expect(up).toBeWithin(0, 0.015);
    if (i) expect(Math.abs(up - ups[i - 1]!)).toBeLessThan(0.0006);
  });
});
