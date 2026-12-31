import type * as THREE from "three";
import { DOORWAY, ELEVATOR, WALL, type Rect, type Solid } from "../bridge/floor.ts";
import { piece, shapes, type Paint, type Piece } from "./kit.ts";

/** What the floors above and below the office are made with. */

/** `solids` come without the elevator, and `z` like everything else from the office's floor plan. */
export type Plan = { pieces: () => Piece[]; solids: Solid[]; extras?: () => THREE.Object3D[] };

/** The same every time. */
export function dice(seed: number) {
  return (from = 0, to = 1) => from + ((seed = (seed * 16807) % 2147483647) / 2147483647) * (to - from);
}
export const slab = ({ x0, z0, x1, z1 }: Rect, from: number, to: number, paint: Paint): Piece =>
  piece(shapes.box, paint, { at: [(x0 + x1) / 2, (from + to) / 2, (z0 + z1) / 2], size: [x1 - x0, to - from, z1 - z0] });
export const flat = ({ x0, z0, x1, z1 }: Rect, y: number, paint: Paint, texel: number, down = false): Piece =>
  piece(shapes.plane, { ...paint, tile: [(x1 - x0) / texel, (z1 - z0) / texel] }, { at: [(x0 + x1) / 2, y, (z0 + z1) / 2], size: [x1 - x0, z1 - z0, 1], turn: [down ? Math.PI / 2 : -Math.PI / 2, 0, 0] });
/** The wall on both sides of the elevator's doors, as far out as you like. */
export const jambs = (out: number): Rect[] => [{ x0: -out, x1: -DOORWAY.w / 2, z0: ELEVATOR.z, z1: ELEVATOR.z + WALL }, { x0: DOORWAY.w / 2, x1: out, z0: ELEVATOR.z, z1: ELEVATOR.z + WALL }];
