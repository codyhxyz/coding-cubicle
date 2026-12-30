/**
 * The floor plan: one open floor, an area of carpet for every section, and straight aisles between them.
 * Metres; north is -z and east is +x. You come out of the elevator in the south wall, at the end of the middle aisle.
 */

export const AREA = { w: 10.4, d: 8.4 };
export const WALL = 0.2;
/** The aisle you arrive in, the ones between other areas, and the open floor in front of the elevator. */
const MIDDLE = 3.6, AISLE = 2.6, FRONT = 7.4;
/** From the middle of a cluster to each chair, and from one desk to the next. */
export const REACH = 1.35;
export const DESK_WIDTH = 1.9;
/** This close to an area's carpet, you're at that area. In the middle of any aisle you're at none. */
const AT = 1.1;

export type Rect = { x0: number; z0: number; x1: number; z1: number };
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

/** The desk number of an area's manager: at the east end of the table, facing the team. */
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

/** A desk's own frame: its chair is at the origin and whoever sits there faces +z. */
export function deskAt({ area, desk }: Spot) {
  const { x, z } = areaAt(area);
  if (area === FRONT_DESK) return { x, z: ELEVATOR.z - 3.1, angle: Math.PI };
  if (desk === MANAGER) return { x: x + 4.55, z, angle: -Math.PI / 2 };
  const { near, column } = DESKS[desk]!;
  return { x: x + column * DESK_WIDTH, z: z + (near ? REACH : -REACH), angle: near ? Math.PI : 0 };
}

export function fromDesk(spot: Spot, across: number, ahead: number) {
  const { x, z, angle } = deskAt(spot);
  return { x: x + Math.cos(angle) * across + Math.sin(angle) * ahead, z: z - Math.sin(angle) * across + Math.cos(angle) * ahead };
}

/** Where you stand to talk to someone: behind their chair, or beside a manager, whose back is to the edge of the carpet, on the side their thoughts don't float. */
export const besides = (spot: Spot) => (spot.desk === MANAGER && spot.area !== FRONT_DESK ? fromDesk(spot, -2.2, -1.7) : fromDesk(spot, 0.05, -2.7));

/** The divider down the middle of a cluster, end to end. */
export function clusterAt(area: number, desks: number[]) {
  const { x, z } = areaAt(area);
  const columns = desks.map((desk) => DESKS[desk]!.column);
  return { z, x0: x + (Math.min(...columns) - 0.5) * DESK_WIDTH, x1: x + (Math.max(...columns) + 0.5) * DESK_WIDTH };
}

/** The front corner on the side you come from: the emblem, and the goal board beside it. */
export function frontOf(area: number) {
  const { x, z, column, floor } = areaAt(area);
  if (area === FRONT_DESK) return { board: { x: floor.x1 - 0.75, z: floor.z0 + 0.4, w: 1.3 }, emblem: { x: floor.x0 + 0.42, z: floor.z0 + 0.42 } };
  const inward = -Math.sign(column);
  return {
    board: { x: x + inward * (AREA.w / 2 - 1.32), z: z + AREA.d / 2 - 0.1, w: 1.3 },
    emblem: { x: x + inward * (AREA.w / 2 - 0.32), z: z + AREA.d / 2 - 0.32 },
  };
}

/** The back corners, for furniture. */
export const cornersOf = (area: number) => {
  const { x, z, floor } = areaAt(area);
  if (area === FRONT_DESK) return [{ x: floor.x1 - 0.6, z: floor.z1 - 0.6 }];
  return [-1, 1].map((side) => ({ x: x + side * (AREA.w / 2 - 0.6), z: z - AREA.d / 2 + 0.6 }));
};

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

/** Everything else you can bump into. */
export function furniture(areas: number[], spots: Spot[]): Rect[] {
  return [
    around(RADIO.x, RADIO.z, RADIO.w, RADIO.d),
    around(LECTERN.x, LECTERN.z, 0.8, 0.5),
    ...areas.flatMap((area) => {
      const { board, emblem } = frontOf(area);
      return [around(board.x, board.z, board.w, 0.3), around(emblem.x, emblem.z, 0.7, 0.7), ...cornersOf(area).map(({ x, z }) => around(x, z, 0.9, 0.9))];
    }),
    ...[...Map.groupBy(spots.filter((spot) => spot.desk !== MANAGER), (spot) => spot.area)].map(([area, members]) => {
      const { x0, x1, z } = clusterAt(area, members.map((m) => m.desk));
      return { x0, x1, z0: z - 0.85, z1: z + 0.85 };
    }),
    ...spots.filter((spot) => spot.desk === MANAGER).map((spot) => {
      const { x, z } = fromDesk(spot, 0, 0.94);
      return spot.area === FRONT_DESK ? around(x, z, 1.9, 0.9) : around(x, z, 0.9, 1.9);
    }),
    ...spots.map((spot) => { const { x, z } = fromDesk(spot, 0.4, -0.05); return around(x, z, 0.7, 0.8); }),
  ];
}
