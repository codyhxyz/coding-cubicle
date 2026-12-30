/**
 * The floor plan, without the furniture, which is in layout.ts: one open floor, an area of carpet for every section, and straight aisles between them.
 * Metres; north is -z and east is +x. You come out of the elevator in the south wall, at the end of the middle aisle.
 */

export const AREA = { w: 10.4, d: 8.4 };
export const WALL = 0.2;
export const CEILING = 3.35;
/** The aisle you arrive in, the ones between other areas, and the open floor in front of the elevator. */
const MIDDLE = 3.6, AISLE = 2.6, FRONT = 7.4;
/** This close to an area's carpet, you're at that area. In the middle of any aisle you're at none. */
const AT = 1.1;

export type Rect = { x0: number; z0: number; x1: number; z1: number };
/** Something you bump into. With a `top` you can get on it, that high up. */
export type Solid = Rect & { top?: number };
export type Spot = { area: number; desk: number };

export const ELEVATOR = { x: 0, z: AREA.d / 2 + FRONT };
/** The area by the elevator, for whoever manages the entire office. It has the one desk. */
export const FRONT_DESK = -1;
/** The sideboard with the radio on it: on your left as you come out of the elevator, where no area ever goes. */
export const RADIO = { x: -3.8, z: 5.9, w: 1.5, d: 0.5 };

/**
 * The stage, in the open floor west of the elevator, where no area ever goes. Whoever stands at `mic` faces everyone and is heard by all of them.
 * One step up, and another.
 */
export const PODIUM = { x: -8.2, z: 7.9, w: 4.2, d: 2.6, step: 0.15, rim: 0.35 };
export const MIC = { x: PODIUM.x, z: PODIUM.z + 0.05, angle: Math.PI };
export const LECTERN = { x: PODIUM.x, z: PODIUM.z - 0.85 };

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * Every area there could be. Row 0 is the front one; column 1 is just east of the middle aisle and -1 just west.
 * They fill outwards from the elevator and keep the floor about square. Seats are saved as indexes into this, so its order must never change.
 */
const ring = ({ row, column }: { row: number; column: number }) => Math.max(row, Math.abs(column) - 1);
export const AREAS = range(0, 5)
  .flatMap((row) => range(1, 6).flatMap((away) => [away, -away].map((column) => ({ row, column }))))
  .sort((a, b) => ring(a) - ring(b) || Math.abs(a.column) - Math.abs(b.column) || a.row - b.row);

/** Desks in the order they fill. The near row has its back to the elevator, so you walk up behind people and not into their faces. */
export const DESKS = [true, false].flatMap((near) => [0, 1, -1].map((column) => ({ near, column })));

/** The desk number of an area's manager: at the east end, facing the team. */
export const MANAGER = DESKS.length;

export const around = (x: number, z: number, w: number, d: number): Rect => ({ x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2 });
export const grow = (r: Rect, by: number): Rect => ({ x0: r.x0 - by, z0: r.z0 - by, x1: r.x1 + by, z1: r.z1 + by });
export const inside = (r: Rect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;

/** The podium's two levels, the lower one first. */
export const STEPS = [PODIUM.rim, 0].map((by) => grow(around(PODIUM.x, PODIUM.z, PODIUM.w, PODIUM.d), by));
/** How high the floor is where you're standing. */
export const groundAt = (x: number, z: number) => STEPS.filter((step) => inside(step, x, z)).length * PODIUM.step;
export const onPodium = ({ x, z }: { x: number; z: number }) => inside(STEPS[1]!, x, z);

export function areaAt(area: number) {
  if (area === FRONT_DESK) {
    const [w, d] = [5.2, FRONT - AISLE + 0.1];
    const [x, z] = [MIDDLE / 2 + w / 2, ELEVATOR.z - d / 2];
    return { x, z, row: -1, column: 1, floor: around(x, z, w, d) };
  }
  const { row, column } = AREAS[area]!;
  const x = Math.sign(column) * (MIDDLE / 2 + AREA.w / 2 + (Math.abs(column) - 1) * (AREA.w + AISLE));
  const z = -row * (AREA.d + AISLE);
  return { x, z, row, column, floor: around(x, z, AREA.w, AREA.d) };
}

/** The area you're standing at, if any. */
export const areaNear = (x: number, z: number, areas: number[]) => areas.find((area) => inside(grow(areaAt(area).floor, AT), x, z)) ?? null;

/** The whole floor, only as big as the areas in use. The elevator end never moves. */
export function hallFor(areas: number[]): Rect {
  const floors = [0, 1, ...areas].map((area) => areaAt(area).floor);
  return {
    x0: Math.min(...floors.map((f) => f.x0)) - AISLE,
    x1: Math.max(...floors.map((f) => f.x1)) + AISLE,
    z0: Math.min(...floors.map((f) => f.z0)) - AISLE,
    z1: ELEVATOR.z,
  };
}

/** The only walls there are. */
export const wallsOf = ({ x0, z0, x1, z1 }: Rect): Rect[] => [
  { x0: x0 - WALL, x1: x1 + WALL, z0: z0 - WALL, z1: z0 },
  { x0: x0 - WALL, x1: x1 + WALL, z0: z1, z1: z1 + WALL },
  { x0: x0 - WALL, x1: x0, z0, z1 },
  { x0: x1, x1: x1 + WALL, z0, z1 },
];
