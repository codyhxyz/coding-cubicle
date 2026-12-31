import * as THREE from "three";

/** Something small you can point at and press. */
export type Gadget = {
  /** May move. */
  at: THREE.Vector3;
  /** Metres: how far beside it you may point, and how far away you may stand. */
  size: number;
  reach: number;
  /** On a wall that faces north, so there's nothing to press from behind. */
  wall?: boolean;
  /** Furniture that you can also grab. */
  movable?: boolean;
  /** The pane id of whoever it's from, if they'd like you to know. */
  from?: string;
  /** What pressing it does, or null while it does nothing. */
  word: () => string | null;
  use: () => void;
};

/** The one you're pointing at most squarely. */
export function pointedAt(gadgets: Gadget[], ray: THREE.Ray): Gadget | null {
  let best: Gadget | null = null, off = 1;
  for (const gadget of gadgets) {
    const { at, size, reach, wall } = gadget;
    if (at.distanceToSquared(ray.origin) > reach * reach || (wall && ray.origin.z > at.z)) continue;
    const away = ray.distanceToPoint(at) / size;
    if (away < off && gadget.word()) [best, off] = [gadget, away];
  }
  return best;
}
