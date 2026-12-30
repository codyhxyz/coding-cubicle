import { groundAt, type Rect, type Solid } from "../bridge/floor.ts";

/** How much room you take up. */
export const GIRTH = 0.32;

/** Your feet are over something once they're this close to its top, and on it once you're this much further than touching it. */
const TOE = 0.02, HOLD = 0.03;
const under = ({ top = Infinity }: Solid, feet: number) => top <= feet + TOE;

/** Slide out of anything you've walked into. What your feet are above isn't in your way. */
export function keepClear(x: number, z: number, solids: Solid[], feet = 0): { x: number; z: number } {
  for (const solid of solids) {
    if (under(solid, feet)) continue;
    const { x0, z0, x1, z1 } = solid;
    const [nx, nz] = [Math.max(x0, Math.min(x, x1)), Math.max(z0, Math.min(z, z1))];
    const [dx, dz] = [x - nx, z - nz];
    const away = Math.hypot(dx, dz);
    if (away >= GIRTH) continue;
    if (away > 0) {
      x = nx + (dx / away) * GIRTH;
      z = nz + (dz / away) * GIRTH;
      continue;
    }
    // Right inside it: leave by the nearest side.
    const ways = [[x - x0, x0 - GIRTH, z], [x1 - x, x1 + GIRTH, z], [z - z0, x, z0 - GIRTH], [z1 - z, x, z1 + GIRTH]] as const;
    const [, outX, outZ] = ways.reduce((best, way) => (way[0] < best[0] ? way : best));
    x = outX;
    z = outZ;
  }
  return { x, z };
}

/** How high what you're standing on is, or what you'd land on. */
export function standingOn(x: number, z: number, solids: Solid[], feet: number) {
  const tops = solids.filter((solid) => under(solid, feet) && Math.hypot(x - Math.max(solid.x0, Math.min(x, solid.x1)), z - Math.max(solid.z0, Math.min(z, solid.z1))) < GIRTH - HOLD);
  return Math.max(groundAt(x, z), ...tops.map(({ top }) => top!));
}

/** Whether a straight line meets nothing. `margin` widens everything, to ask if a person fits and not just a glance. */
export function clear(ax: number, az: number, bx: number, bz: number, solids: Rect[], margin = 0): boolean {
  const [dx, dz] = [bx - ax, bz - az];
  return !solids.some(({ x0, z0, x1, z1 }) => {
    let [enter, leave] = [0, 1];
    for (const [from, by, low, high] of [[ax, dx, x0 - margin, x1 + margin], [az, dz, z0 - margin, z1 + margin]] as const) {
      if (by === 0) {
        if (from <= low || from >= high) return false;
        continue;
      }
      const [a, b] = [(low - from) / by, (high - from) / by];
      enter = Math.max(enter, Math.min(a, b));
      leave = Math.min(leave, Math.max(a, b));
    }
    return enter < leave;
  });
}
