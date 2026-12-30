/**
 * The floor plan: one open floor, an area of carpet for every section, and straight aisles between them.
 * Metres; north is -z and east is +x. You come out of the elevator in the south wall, at the end of the middle aisle.
 */

export const AREA = { w: 8.6, d: 8.4 };
export const WALL = 0.2;
/** The aisle you arrive in, the ones between other areas, and the open floor in front of the elevator. */
const MIDDLE = 3.6, AISLE = 2.6, FRONT = 5;
/** From the middle of a cluster to each chair, and from one desk to the next. */
export const REACH = 1.35;
export const DESK_WIDTH = 1.9;
/** This close to an area's carpet, you're at that area. In the middle of any aisle you're at none. */
const AT = 1.1;

export type Rect = { x0: number; z0: number; x1: number; z1: number };
export type Spot = { area: number; desk: number };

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

export const around = (x: number, z: number, w: number, d: number): Rect => ({ x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2 });
export const grow = (r: Rect, by: number): Rect => ({ x0: r.x0 - by, z0: r.z0 - by, x1: r.x1 + by, z1: r.z1 + by });
export const inside = (r: Rect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;

export function areaAt(area: number) {
  const { row, column } = AREAS[area]!;
  const x = Math.sign(column) * (MIDDLE / 2 + AREA.w / 2 + (Math.abs(column) - 1) * (AREA.w + AISLE));
  const z = -row * (AREA.d + AISLE);
  return { x, z, row, column, floor: around(x, z, AREA.w, AREA.d) };
}

/** The area you're standing at, if any. */
export const areaNear = (x: number, z: number, areas: number[]) => areas.find((area) => inside(grow(areaAt(area).floor, AT), x, z)) ?? null;

/** A desk's own frame: its chair is at the origin and whoever sits there faces +z. */
export function deskAt({ area, desk }: Spot) {
  const { x, z } = areaAt(area);
  const { near, column } = DESKS[desk]!;
  return { x: x + column * DESK_WIDTH, z: z + (near ? REACH : -REACH), angle: near ? Math.PI : 0 };
}

export function fromDesk(spot: Spot, across: number, ahead: number) {
  const { x, z, angle } = deskAt(spot);
  return { x: x + Math.cos(angle) * across + Math.sin(angle) * ahead, z: z - Math.sin(angle) * across + Math.cos(angle) * ahead };
}

/** The divider down the middle of a cluster, end to end. */
export function clusterAt(area: number, desks: number[]) {
  const { x, z } = areaAt(area);
  const columns = desks.map((desk) => DESKS[desk]!.column);
  return { z, x0: x + (Math.min(...columns) - 0.5) * DESK_WIDTH, x1: x + (Math.max(...columns) + 0.5) * DESK_WIDTH };
}

/** The front corner on the side you come from: the emblem, and the goal board beside it. */
export function frontOf(area: number) {
  const { x, z, column } = areaAt(area);
  const inward = -Math.sign(column);
  return {
    board: { x: x + inward * (AREA.w / 2 - 1.32), z: z + AREA.d / 2 - 0.1, w: 1.3 },
    emblem: { x: x + inward * (AREA.w / 2 - 0.32), z: z + AREA.d / 2 - 0.32 },
  };
}

/** The back corners, for furniture. */
export const cornersOf = (area: number) => {
  const { x, z } = areaAt(area);
  return [-1, 1].map((side) => ({ x: x + side * (AREA.w / 2 - 0.6), z: z - AREA.d / 2 + 0.6 }));
};

/** The whole floor, only as big as the areas in use. The elevator end never moves. */
export function hallFor(areas: number[]): Rect {
  const floors = [0, 1, ...areas].map((area) => areaAt(area).floor);
  return {
    x0: Math.min(...floors.map((f) => f.x0)) - AISLE,
    x1: Math.max(...floors.map((f) => f.x1)) + AISLE,
    z0: Math.min(...floors.map((f) => f.z0)) - AISLE,
    z1: AREA.d / 2 + FRONT,
  };
}
export const ELEVATOR = { x: 0, z: AREA.d / 2 + FRONT };

/** The only walls there are. */
export const wallsOf = ({ x0, z0, x1, z1 }: Rect): Rect[] => [
  { x0: x0 - WALL, x1: x1 + WALL, z0: z0 - WALL, z1: z0 },
  { x0: x0 - WALL, x1: x1 + WALL, z0: z1, z1: z1 + WALL },
  { x0: x0 - WALL, x1: x0, z0, z1 },
  { x0: x1, x1: x1 + WALL, z0, z1 },
];

/** Everything else you can bump into. */
export function furniture(areas: number[], spots: Spot[]): Rect[] {
  return [
    ...areas.flatMap((area) => {
      const { board, emblem } = frontOf(area);
      return [around(board.x, board.z, board.w, 0.3), around(emblem.x, emblem.z, 0.7, 0.7), ...cornersOf(area).map(({ x, z }) => around(x, z, 0.9, 0.9))];
    }),
    ...[...Map.groupBy(spots, (spot) => spot.area)].map(([area, members]) => {
      const { x0, x1, z } = clusterAt(area, members.map((m) => m.desk));
      return { x0, x1, z0: z - 0.85, z1: z + 0.85 };
    }),
    ...spots.map((spot) => { const { x, z } = fromDesk(spot, 0.4, -0.05); return around(x, z, 0.7, 0.8); }),
  ];
}
