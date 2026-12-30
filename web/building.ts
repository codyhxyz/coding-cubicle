import * as THREE from "three";
import { areaAt, CEILING, ELEVATOR, FRONT_DESK, groundAt, hallFor, LECTERN, PODIUM, RADIO, STEPS, wallsOf, type Rect } from "../bridge/floor.ts";
import type { Area } from "./areas.ts";
import { EMBLEMS } from "./emblems.ts";
import { Furniture, softSpot } from "./furniture.ts";
import { merge, piece, picture, shapes, solid, type Paint, type Piece } from "./kit.ts";
import { radio } from "./radio.ts";

const { block, box, plane, rod } = shapes;
const WHITE: [string, string] = ["#ccd4d2", "#f3f6f5"];

/** A section's colour, taken down to something you could paint an office. */
export const trimOf = (emblem: number) => {
  const { h, s, l } = new THREE.Color(EMBLEMS[emblem]!.color).getHSL({ h: 0, s: 0, l: 0 });
  return `#${new THREE.Color().setHSL(h, s * 0.52, Math.min(l, 0.52) * 0.7).getHexString()}`;
};

const slab = ({ x0, z0, x1, z1 }: Rect, from: number, to: number, paint: Paint, grow = 0): Piece =>
  piece(box, paint, { at: [(x0 + x1) / 2, (from + to) / 2, (z0 + z1) / 2], size: [x1 - x0 + grow * 2, to - from, z1 - z0 + grow * 2] });

const flat = ({ x0, z0, x1, z1 }: Rect, y: number, paint: Paint, texel: number, down = false): Piece =>
  piece(plane, { ...paint, tile: [(x1 - x0) / texel, (z1 - z0) / texel] }, { at: [(x0 + x1) / 2, y, (z0 + z1) / 2], size: [x1 - x0, z1 - z0, 1], turn: [down ? Math.PI / 2 : -Math.PI / 2, 0, 0] });

/** Ceiling and its lights, on a grid that starts from the middle. */
function overhead(hall: Rect): Piece[] {
  const [everyX, everyZ] = [2.4, 2.1];
  const [cx, cz] = [(hall.x0 + hall.x1) / 2, (hall.z0 + hall.z1) / 2];
  const [nx, nz] = [Math.floor((hall.x1 - hall.x0) / everyX), Math.floor((hall.z1 - hall.z0) / everyZ)];
  const lights = Array.from({ length: nx * nz }, (_, i) => {
    const [x, z] = [cx + ((i % nx) - (nx - 1) / 2) * everyX, cz + (Math.floor(i / nx) - (nz - 1) / 2) * everyZ];
    return piece(plane, { color: "#ffffff", glow: 1 }, { at: [x, CEILING - 0.012, z], size: [1.5, 0.75, 1], turn: [Math.PI / 2, 0, 0] });
  });
  return [flat(hall, CEILING, { color: "#dfe6e3", on: "tiles", glow: 0.8 }, 1.2, true), ...lights];
}

/** Behind you when you arrive, and the one thing on the walls, so you always know which way is the front. */
function elevator(): Piece[] {
  const { x, z } = ELEVATOR;
  const steel: Paint = { color: ["#9aa6a4", "#c8d1ce"], gloss: 0.5 };
  return [
    ...[-0.56, 0.56].map((dx) => piece(box, steel, { at: [x + dx, 1.1, z - 0.02], size: [1.1, 2.2, 0.05] })),
    ...[-1.2, 1.2].map((dx) => piece(box, { color: "#6f7f7b" }, { at: [x + dx, 1.14, z - 0.05], size: [0.16, 2.28, 0.12] })),
    piece(box, { color: "#6f7f7b" }, { at: [x, 2.28, z - 0.05], size: [2.56, 0.16, 0.12] }),
    piece(box, { color: "#2b3a39" }, { at: [x + 1.6, 1.15, z - 0.02], size: [0.14, 0.24, 0.04] }),
    piece(shapes.bead, { color: "#ffd98a", glow: 1 }, { at: [x + 1.6, 1.18, z - 0.045], size: 0.028 }),
  ];
}

/** Where the microphone's own head is: between the lectern and whoever speaks, below their chin. */
export const MOUTHPIECE = { x: LECTERN.x, y: groundAt(LECTERN.x, LECTERN.z) + 1.25, z: LECTERN.z + 0.12 };
/** The ring round the microphone, lit while somebody uses it. */
export const onAir = () => piece(shapes.ring, { color: "#ff3b1f", glow: 1 }, { at: [MOUTHPIECE.x, MOUTHPIECE.y - 0.075, MOUTHPIECE.z], size: [0.043, 0.043, 0.09], turn: [Math.PI / 2, 0, 0] });

/** Two carpeted steps up, and a lectern with a microphone that looks out over the whole floor. */
function podium(): Piece[] {
  const wood = ["#6d452b", "#8d5c3a"] as [string, string];
  const brass: Paint = { color: "#d9a441", gloss: 1 };
  const base = groundAt(LECTERN.x, LECTERN.z);
  const { x, z } = LECTERN;
  return [
    ...STEPS.flatMap((step, i) => [
      slab(step, i * PODIUM.step, (i + 1) * PODIUM.step, { color: wood, on: "wood", tile: [4, 1] }),
      flat(step, (i + 1) * PODIUM.step + 0.004, { color: "#34586a", on: "carpet" }, 1.5),
    ]),
    piece(block, { color: wood, on: "wood", tile: [1, 1] }, { at: [x, base + 0.45, z], size: [0.62, 0.9, 0.38] }),
    piece(block, { color: wood, on: "wood", tile: [2, 1], gloss: 0.5 }, { at: [x, base + 0.93, z + 0.02], size: [0.8, 0.05, 0.52], turn: [0.2, 0, 0] }),
    piece(block, brass, { at: [x, base + 0.56, z - 0.19], size: [0.34, 0.34, 0.03], turn: [0, 0, Math.PI / 4] }),
    piece(rod, { color: "#1d2a30", gloss: 0.6 }, { at: [x, (base + 0.93 + MOUTHPIECE.y) / 2, MOUTHPIECE.z - 0.02], size: [0.011, MOUTHPIECE.y - base - 0.93, 0.011] }),
    piece(shapes.capsule, { color: ["#1d2a30", "#5a666b"], on: "check", tile: [6, 3], gloss: 0.7 }, { at: [MOUTHPIECE.x, MOUTHPIECE.y, MOUTHPIECE.z], size: [0.042, 0.04, 0.042] }),
  ];
}

/** The sign over each area, with its name on all four sides. signage.ts letters it. */
export function signAt(index: number) {
  const { x, z } = areaAt(index);
  return { x, y: 2.95, z: index === FRONT_DESK ? z - 1 : z, w: 2.3, h: 0.5 };
}

function hanging(index: number): Piece[] {
  const h = signAt(index);
  const white: Paint = { color: "#f7faf8" };
  return [-1, 1].flatMap((s) => [
    piece(box, white, { at: [h.x, h.y, h.z + s * (h.w / 2 - 0.03)], size: [h.w, h.h, 0.05] }),
    piece(box, white, { at: [h.x + s * (h.w / 2 - 0.03), h.y, h.z], size: [0.05, h.h, h.w] }),
    ...[-1, 1].map((t) => piece(rod, { color: "#9aa8a4" }, { at: [h.x + s * (h.w / 2 - 0.06), (h.y + CEILING) / 2, h.z + t * (h.w / 2 - 0.06)], size: [0.012, CEILING - h.y, 0.012] })),
  ]);
}

/** Everything that holds still, rebuilt only when someone arrives or leaves, and the furniture. */
export class Building {
  readonly root = new THREE.Group();
  readonly furniture = new Furniture();
  private readonly solids = new THREE.Mesh(new THREE.BufferGeometry(), solid);

  constructor() {
    const shadow = picture(softSpot(), { glow: 1 });
    shadow.depthWrite = false; // it lies on the carpet of whatever is near
    const radios = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.6).rotateX(-Math.PI / 2).translate(RADIO.x, 0.02, RADIO.z), shadow);
    this.root.add(this.solids, radios, this.furniture.root);
  }

  rebuild(areas: Area[]) {
    const hall = hallFor(areas.map(({ area }) => area));
    this.solids.geometry.dispose();
    this.solids.geometry = merge([
      flat(hall, 0, { color: "#c3cdca", on: "tiles" }, 0.9),
      ...overhead(hall),
      ...elevator(),
      radio(),
      ...podium(),
      ...wallsOf(hall).flatMap((w) => [
        slab(w, 0, CEILING, { color: WHITE, tile: [Math.max(w.x1 - w.x0, w.z1 - w.z0), CEILING] }),
        slab(w, 0, 0.11, { color: "#8fa09b" }, 0.012),
      ]),
      ...areas.flatMap(({ area, section }) => [flat(areaAt(area).floor, 0.012, { color: trimOf(section.emblem), on: "carpet" }, 1.5), ...hanging(area)]),
    ]);
  }
}

/** A line round an area's carpet: as far as its furniture goes. */
export function fence(area: number): Piece[] {
  const { x0, z0, x1, z1 } = areaAt(area).floor;
  const line: Paint = { color: "#ffd84d", glow: 1 };
  return [z0, z1].map((z) => slab({ x0: x0 - 0.03, x1: x1 + 0.03, z0: z - 0.03, z1: z + 0.03 }, 0.013, 0.05, line))
    .concat([x0, x1].map((x) => slab({ x0: x - 0.03, x1: x + 0.03, z0: z0 - 0.03, z1: z1 + 0.03 }, 0.013, 0.05, line)));
}
