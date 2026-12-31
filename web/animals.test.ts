import { expect, test } from "bun:test";
import * as THREE from "three";
import { LOOKS, SPECIES } from "../bridge/looks.ts";
import { armShape, bodyShape, headShape, lookOf, outlineShape, tailShape } from "./animals.ts";
import { Cast } from "./kit.ts";

const everyone = Array.from({ length: LOOKS }, (_, look) => lookOf(look));

test("every look is someone, and no two are the same", () => {
  expect(new Set(everyone.map(({ species }) => species)).size).toBe(SPECIES);
  expect(new Set(everyone.map(({ coat }) => coat)).size).toBe(LOOKS);
});

test("all of them fit in one office, with the holes they leave in the ceiling", () => {
  const cast = new Cast(), root = new THREE.Group();
  everyone.forEach((who, look) => {
    const shapes = { head: headShape(who), body: bodyShape(who), arm: armShape(who), tail: tailShape(who), hole: outlineShape(who, { color: "#000000" }) };
    for (const [name, shape] of Object.entries(shapes)) {
      if (!shape) continue;
      expect((shape.attributes.position!.array as Float32Array).every(Number.isFinite)).toBe(true);
      cast.add(`${name}${look}`, () => shape, root);
    }
  });
});
