import { expect, test } from "bun:test";
import { Legs } from "./legs.ts";

/** Runs until you're down: how high, how long, and how hard you landed. */
function fly(legs: Legs, fps: number) {
  let top = 0, seconds = 0, landed = 0;
  while (!landed && seconds < 3) {
    landed = legs.update(1 / fps, 9);
    top = Math.max(top, legs.air);
    seconds += 1 / fps;
  }
  return { top, seconds, landed };
}

test("a jump is as high and as long on a slow screen as on a fast one", () => {
  for (const fps of [20, 30, 60, 144]) {
    const legs = new Legs();
    legs.jump();
    expect(legs.airborne).toBe(true); // at once
    const { top, seconds, landed } = fly(legs, fps);
    expect(top).toBeGreaterThan(1.22);
    expect(top).toBeLessThan(1.31);
    expect(Math.abs(seconds - 0.55)).toBeLessThan(0.03 + 1 / fps);
    expect(landed).toBeCloseTo(1, 1);
  }
});

test("you land, your knees give, and only then can you jump again", () => {
  const legs = new Legs();
  legs.jump();
  fly(legs, 60);
  let deepest = 0, waited = 0;
  legs.jump(); // too soon, but not forgotten
  while (!legs.airborne) {
    legs.update(1 / 60, 9);
    deepest = Math.max(deepest, legs.dip);
    waited += 1 / 60;
  }
  expect(waited).toBeGreaterThan(0.15);
  expect(waited).toBeLessThan(0.25);
  expect(deepest).toBeGreaterThan(0.09);
  expect(deepest).toBeLessThan(0.12);
});

test("one jump for every time you ask, and none in mid-air", () => {
  const legs = new Legs();
  legs.jump();
  legs.update(0.2, 9);
  legs.jump(); // forgotten by the time you land
  const before = legs.rise;
  legs.update(1 / 240, 9);
  expect(legs.rise).toBeLessThan(before);
  fly(legs, 60);
  for (let i = 0; i < 60; i++) legs.update(1 / 60, 9);
  expect([legs.airborne, legs.dip]).toEqual([false, 0]);
});

test("just past an edge you can still jump, a moment later you can't", () => {
  for (const [late, jumps] of [[0.04, true], [0.15, false]] as const) {
    const legs = new Legs();
    legs.air = 1.5;
    legs.slip();
    legs.update(late, 9);
    legs.jump();
    expect(legs.rise > 0).toBe(jumps);
  }
});
