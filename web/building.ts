import * as THREE from "three";
import { areaAt, clusterAt, cornersOf, deskAt, DESK_WIDTH, ELEVATOR, frontOf, FRONT_DESK, groundAt, hallFor, LECTERN, MANAGER, PODIUM, RADIO, STEPS, wallsOf, type Rect } from "../bridge/floor.ts";
import type { Area } from "./areas.ts";
import { emblemShape, EMBLEMS } from "./emblems.ts";
import { merge, piece, picture, placed, shapes, solid, type Paint, type Piece } from "./kit.ts";
import { corner, desk } from "./office.ts";
import { radio } from "./radio.ts";

/** Everything that holds still. Rebuilt only when someone arrives or leaves. */

const { block, box, plane, rod } = shapes;
const WHITE: [string, string] = ["#ccd4d2", "#f3f6f5"];
export const CEILING = 3.35;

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
const HEAD = { x: LECTERN.x, y: groundAt(LECTERN.x, LECTERN.z) + 1.25, z: LECTERN.z + 0.12 };
/** The ring round the microphone, lit while somebody uses it. */
export const onAir = () => piece(shapes.ring, { color: "#ff3b1f", glow: 1 }, { at: [HEAD.x, HEAD.y - 0.075, HEAD.z], size: [0.043, 0.043, 0.09], turn: [Math.PI / 2, 0, 0] });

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
    piece(rod, { color: "#1d2a30", gloss: 0.6 }, { at: [x, (base + 0.93 + HEAD.y) / 2, HEAD.z - 0.02], size: [0.011, HEAD.y - base - 0.93, 0.011] }),
    piece(shapes.capsule, { color: ["#1d2a30", "#5a666b"], on: "check", tile: [6, 3], gloss: 0.7 }, { at: [HEAD.x, HEAD.y, HEAD.z], size: [0.042, 0.04, 0.042] }),
  ];
}

/** The dividers of one cluster: a long one down the middle and a short one between neighbours. High enough to hide faces across the desk. Square and down to the floor, or the desk's pale side flickers through at the edges. */
function cluster(index: number, desks: number[], trim: string): Piece[] {
  const { x0, x1, z } = clusterAt(index, desks);
  const cloth: Paint = { color: trim, on: "weave" };
  const cap: Paint = { color: "#edf1ee" };
  const columns = Math.round((x1 - x0) / DESK_WIDTH);
  return [
    piece(box, { ...cloth, tile: [(x1 - x0) * 1.5, 2] }, { at: [(x0 + x1) / 2, 0.73, z], size: [x1 - x0, 1.46, 0.07] }),
    piece(block, cap, { at: [(x0 + x1) / 2, 1.48, z], size: [x1 - x0 + 0.04, 0.05, 0.1] }),
    ...Array.from({ length: columns + 1 }, (_, i) => x0 + i * DESK_WIDTH).flatMap((x) => [-1, 1].flatMap((s) => {
      const beside = desks.some((d) => {
        const at = deskAt({ area: index, desk: d });
        return Math.abs(Math.abs(at.x - x) - DESK_WIDTH / 2) < 0.01 && Math.sign(at.z - z) === s;
      });
      return beside ? [
        piece(box, { ...cloth, tile: [1.2, 2] }, { at: [x, 0.55, z + s * 0.44], size: [0.06, 1.1, 0.84] }),
        piece(block, cap, { at: [x, 1.12, z + s * 0.44], size: [0.09, 0.045, 0.88] }),
      ] : [];
    })),
  ];
}

/** What signage.ts letters: a sign over each cluster with the name on all four sides, and a low board at the corner with the goals. */
export function signsAt(index: number) {
  const { x, z } = areaAt(index);
  const { board } = frontOf(index);
  return {
    hanging: { x, y: 2.95, z: index === FRONT_DESK ? z - 1 : z, w: 2.3, h: 0.5 },
    board: { ...board, y: 0.88, h: 1.02, tilt: -0.22 },
  };
}

function boards(index: number): Piece[] {
  const { hanging: h, board: b } = signsAt(index);
  const white: Paint = { color: "#f7faf8" };
  return [
    ...[-1, 1].flatMap((s) => [
      piece(box, white, { at: [h.x, h.y, h.z + s * (h.w / 2 - 0.03)], size: [h.w, h.h, 0.05] }),
      piece(box, white, { at: [h.x + s * (h.w / 2 - 0.03), h.y, h.z], size: [0.05, h.h, h.w] }),
      ...[-1, 1].map((t) => piece(rod, { color: "#9aa8a4" }, { at: [h.x + s * (h.w / 2 - 0.06), (h.y + CEILING) / 2, h.z + t * (h.w / 2 - 0.06)], size: [0.012, CEILING - h.y, 0.012] })),
      piece(box, { color: "#9aa8a4" }, { at: [b.x + s * 0.5, 0.3, b.z - 0.04], size: [0.05, 0.6, 0.05] }),
    ]),
    piece(box, { color: "#c4cfca" }, { at: [b.x, b.y, b.z], size: [b.w + 0.06, b.h + 0.06, 0.05], turn: [b.tilt, 0, 0] }),
  ];
}

export class Building {
  readonly root = new THREE.Group();
  /** You see over the desk dividers, but what's on the other side is the other side's business. */
  dividers: Rect[] = [];
  private readonly solids = new THREE.Mesh(new THREE.BufferGeometry(), solid);
  private readonly shadows = new THREE.Mesh(new THREE.BufferGeometry(), picture(softSpot(), { glow: 1 }));

  constructor() {
    (this.shadows.material as THREE.Material).depthWrite = false; // they overlap
    this.root.add(this.solids, this.shadows);
  }

  rebuild(areas: Area[]) {
    const hall = hallFor(areas.map(({ area }) => area));
    const clusters = areas
      .map(({ area, section, members }) => ({ area, desks: members.map((m) => m.desk).filter((d) => d !== MANAGER), trim: trimOf(section.emblem) }))
      .filter(({ desks }) => desks.length);
    this.dividers = clusters.map(({ area, desks }) => {
      const { x0, x1, z } = clusterAt(area, desks);
      return { x0, x1, z0: z - 0.04, z1: z + 0.04 };
    });

    this.fill(this.solids, [
      flat(hall, 0, { color: "#c3cdca", on: "tiles" }, 0.9),
      ...overhead(hall),
      ...elevator(),
      radio(),
      ...podium(),
      ...wallsOf(hall).flatMap((w) => [
        slab(w, 0, CEILING, { color: WHITE, tile: [Math.max(w.x1 - w.x0, w.z1 - w.z0), CEILING] }),
        slab(w, 0, 0.11, { color: "#8fa09b" }, 0.012),
      ]),
      ...clusters.flatMap(({ area, desks, trim }) => cluster(area, desks, trim)),
      ...areas.flatMap(({ area, section, members }) => {
        const trim = trimOf(section.emblem);
        const { emblem } = frontOf(area);
        return [
          flat(areaAt(area).floor, 0.012, { color: trim, on: "carpet" }, 1.5),
          ...cornersOf(area).map(({ x, z }, i) => placed(corner(Math.abs(area) * 2 + i + (area % 4 > 1 ? 1 : 0), trim), [x, 0, z], Math.PI)),
          ...members.map((w) => { const { x, z, angle } = deskAt(w); return placed(desk(w.look, trim, w.desk === MANAGER), [x, 0, z], angle); }),
          piece(block, { color: ["#d5dcd9", "#ffffff"] }, { at: [emblem.x, 0.35, emblem.z], size: [0.6, 0.7, 0.6] }),
          piece(rod, { color: "#b9c3bf" }, { at: [emblem.x, 0.74, emblem.z], size: [0.05, 0.1, 0.05] }),
          placed(emblemShape(section.emblem), [emblem.x, 1.18, emblem.z], 0, 0.36),
          ...boards(area),
        ];
      }),
    ]);
    this.fill(this.shadows, [spot(RADIO.x, RADIO.z, 2.6, 1.6), ...areas.flatMap(({ area, members }) => {
      const { emblem } = frontOf(area);
      return [
        ...members.map((w) => { const { x, z, angle } = deskAt(w); return spot(x + Math.sin(angle) * 0.6, z + Math.cos(angle) * 0.6, 3, 3); }),
        ...[emblem, ...cornersOf(area)].map(({ x, z }) => spot(x, z, 1.5, 1.5)),
      ];
    })]);
  }

  private fill(mesh: THREE.Mesh, pieces: THREE.BufferGeometry[]) {
    mesh.geometry.dispose();
    mesh.geometry = merge(pieces);
  }
}

const spot = (x: number, z: number, w: number, d: number) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0.02, z);

function softSpot() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d")!;
  const fade = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  fade.addColorStop(0, "rgba(16, 34, 34, 0.42)");
  fade.addColorStop(1, "rgba(16, 34, 34, 0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  return canvas;
}
