import { expect, test } from "bun:test";
import { Poise } from "./poise.ts";

/** The same dice every time. */
function dice(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
function stand(seconds: number, fps: number) {
  const poise = new Poise(dice(7));
  return Array.from({ length: seconds * fps }, () => {
    poise.update(1 / fps);
    return { up: poise.up, side: poise.side, ahead: poise.ahead };
  });
}
/** When each breath is at its fullest, in seconds. */
const fullest = (ups: number[], fps: number) => ups.flatMap((up, i) => (i && up > 0.004 && up >= ups[i - 1]! && up > (ups[i + 1] ?? Infinity) ? [i / fps] : []));

test("you breathe about as often as a person, and no two breaths take as long", () => {
  for (const fps of [30, 60, 120]) {
    const peaks = fullest(stand(120, fps).map(({ up }) => up), fps);
    const gaps = peaks.slice(1).map((at, i) => at - peaks[i]!);
    const mean = gaps.reduce((a, b) => a + b) / gaps.length;
    expect(mean).toBeGreaterThan(2.3);
    expect(mean).toBeLessThan(2.9);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.4);
  }
});

test("you never move more than a centimetre, or jump from one place to another", () => {
  const poses = stand(120, 60);
  poses.forEach(({ up, side, ahead }, i) => {
    expect(up).toBeWithin(0, 0.01);
    expect(Math.hypot(side, ahead)).toBeLessThan(0.007);
    const last = poses[i - 1];
    if (last) expect(Math.hypot(up - last.up, side - last.side, ahead - last.ahead)).toBeLessThan(0.0006);
  });
});
