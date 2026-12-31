import { expect, test } from "bun:test";
import * as THREE from "three";
import { CEILING, DOORWAY, ELEVATOR, LEVELS } from "../bridge/floor.ts";
import { APART, Balloons, LONG } from "./balloons.ts";
import { sounds } from "./sounds.ts";

sounds.bump = sounds.pop = () => {};

/** Let go of this many here, a moment apart, and wait. */
function letGo(many: number, x: number, z: number, seconds: number, fps = 60) {
  const balloons = new Balloons(), camera = new THREE.Object3D() as unknown as THREE.Camera;
  let removed = 0;
  camera.position.set(x, 1.5, z);
  camera.updateMatrixWorld();
  for (let n = 0; n < many; n++) {
    balloons.release({ node: new THREE.Object3D(), show() {}, remove: () => void removed++ }, camera, [0, 0, -0.3], 0.36);
    for (let i = 0; i < fps / 2; i++) balloons.animate(1 / fps);
  }
  for (let i = 0; i < seconds * fps; i++) balloons.animate(1 / fps);
  return { tops: balloons.loose.map(({ at }) => at.y + LONG), at: balloons.loose.map(({ at }) => at), removed };
}

test("a balloon goes up to the ceiling and stays there", () => {
  for (const fps of [30, 60, 120]) for (const seconds of [6, 600 / fps]) {
    const { tops, removed } = letGo(1, 3, 4, seconds, fps);
    expect(tops).toHaveLength(1);
    expect(tops[0]!).toBeCloseTo(CEILING, 1);
    expect(tops[0]!).toBeLessThanOrEqual(CEILING);
    expect(removed).toBe(0);
  }
});

test("in the elevator that's a lower one, and in the open air there's none", () => {
  expect(letGo(1, 0, ELEVATOR.z + 1.8, 6).tops[0]!).toBeCloseTo(DOORWAY.h, 1);
  expect(letGo(1, 3, LEVELS.roof.z + 4, 60)).toMatchObject({ tops: [], removed: 1 });
});

test("a bunch of them ends up side by side, not in one place", () => {
  const { at } = letGo(8, 3, 4, 12);
  at.forEach((a, i) => at.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(APART * 0.85)));
});
