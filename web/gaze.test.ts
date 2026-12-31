import { expect, test } from "bun:test";
import { FAR, Gaze, LINGER, NEAR, Notice, PASSING } from "./gaze.ts";

const DT = 1 / 60;
/** What it comes to after this long. */
const after = (notice: Notice, seconds: number, away: number, asleep = false, spokenTo = false) => {
  let on = false;
  for (let t = 0; t < seconds; t += DT) on = notice.step(DT, away, asleep, spokenTo);
  return on;
};

test("someone near minds you, and walking past isn't a visit", () => {
  const notice = new Notice();
  expect(after(notice, PASSING / 2, NEAR - 0.1)).toBe(false);
  expect(after(notice, 1, NEAR + 0.1)).toBe(false);
  expect(after(notice, 1, NEAR - 0.1)).toBe(true);
  // A step back changes nothing, and neither does going just past the edge and coming back.
  expect(after(notice, 60, FAR - 0.1)).toBe(true);
  expect(after(notice, LINGER / 2, FAR + 0.1)).toBe(true);
  expect(after(notice, 10, FAR - 0.1)).toBe(true);
  expect(after(notice, LINGER * 2, FAR + 0.1)).toBe(false);
});

test("whoever sleeps sleeps on, until you talk to them, and then stays up while you're there", () => {
  const notice = new Notice();
  expect(after(notice, 60, 1, true)).toBe(false);
  expect(after(notice, DT, 1, true, true)).toBe(true);
  expect(after(notice, 60, 1, true)).toBe(true);
  expect(after(notice, LINGER * 2, 9, true)).toBe(false);
  expect(after(notice, 60, 1, true)).toBe(false);
});

test("the head finds you first, and the chair comes after without a jolt or going past you", () => {
  const gaze = new Gaze();
  let was = 0, fastest = 0;
  for (let t = 0; t < 3; t += DT) {
    const { chair, head } = gaze.follow(2.8, DT);
    if (t < DT) expect(chair).toBeLessThan(0.05);
    if (Math.abs(t - 0.25) < DT / 2) expect(head).toBeGreaterThan(0.6);
    expect(chair).toBeGreaterThanOrEqual(was);
    expect(chair).toBeLessThanOrEqual(2.8 + 1e-6);
    fastest = Math.max(fastest, chair - was);
    was = chair;
  }
  expect(fastest / DT).toBeLessThan(6);
  expect(was).toBeCloseTo(2.8, 2);
  // Small steps of yours only turn the head.
  for (let t = 0; t < 2; t += DT) gaze.follow(3.1, DT);
  const { chair, head } = gaze.follow(3.1, DT);
  expect(chair).toBeCloseTo(2.8, 2);
  expect(head).toBeCloseTo(0.3, 2);
});

test("they turn the short way, and one long step gets there too", () => {
  const gaze = new Gaze();
  gaze.face(3);
  let least = 3;
  for (let t = 0; t < 3; t += DT) least = Math.min(least, gaze.follow(-3, DT).chair);
  expect(least).toBeGreaterThan(2.99);
  const { chair, head } = new Gaze().follow(2, 9);
  expect(chair).toBeCloseTo(2, 3);
  expect(head).toBeCloseTo(0, 3);
});
