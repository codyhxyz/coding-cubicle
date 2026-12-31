import * as THREE from "three";
import { areaAt, around, CAVE, ELEVATOR, grow, hallFor, inside, LAKE, LEVELS, MEADOW, ROOF, STEPS, type Level, type Rect } from "../bridge/floor.ts";
import type { Town } from "../bridge/types.ts";
import type { Area } from "./areas.ts";
import { trimOf } from "./building.ts";
import { DECK } from "./floors.ts";
import { colorOf } from "./signage.ts";
import { needsYou } from "./words.ts";
import type { World } from "./world.ts";

type You = { x: number; z: number; yaw: number; camera: THREE.PerspectiveCamera };
export type Going = { visit: (paneId: string) => void; enter: (area: number) => void; podium: () => void };

/** Pixels. */
type Size = { w: number; h: number };
/** The round one in the corner: across, never more than this much of the screen's width, and the metres from its middle to its rim. */
const ROUND = { across: 172, share: 0.36, reach: 14 };
/** Metres it shows of what's past the walls, so that in a corner you still see mostly office, and how close to the rim you can get. */
const PAST = 4, KEEP = 0.75;
/** Metres: the walls and a bit of paper round them, how big a head is, and how far you can see on here. */
const EDGE = 1, HEAD = 2.5, SIGHT = 9;
/** And the dot for someone who's too far away for the round one. */
const DOT = 1.15;

/** The other floors: as far as they go, what's past that, what you walk on, and what to know them by. Measured like the floors themselves. */
type Chart = { hall: Rect; past: string; floor: string; marks: { color: string; at: Rect; round: number }[] };
const OFFICE = { past: "#bccac5", floor: "#dfe8e4" };
const CHARTS: Record<Exclude<Level, "office">, Chart> = {
  roof: { hall: ROOF, past: "#7d6a86", floor: "#cfc3c4", marks: [{ color: "#b07a48", at: DECK, round: 0.3 }] },
  meadow: { hall: MEADOW, past: "#bccac5", floor: "#9ccf6a", marks: [{ color: "#dfe8e4", at: { ...MEADOW, z0: MEADOW.grass }, round: 0 }] },
  basement: { hall: CAVE, past: "#141a33", floor: "#47517f", marks: [{ color: "#4aa3dd", at: around(LAKE.x, LAKE.z, LAKE.w * 2, LAKE.d * 2), round: LAKE.d }] },
};
const south = (r: Rect, by: number): Rect => ({ ...r, z0: r.z0 + by, z1: r.z1 + by });

/**
 * From above, elevator at the bottom: who sits where, where you are and which way you're looking.
 * With `most` it's the entire office, as large as fits in there. Without, it's round and shows what's near you, on whatever floor you're on.
 */
export class Minimap {
  private readonly g: CanvasRenderingContext2D;
  /** The floor and the furniture, painted again only when they change. */
  private readonly floor = document.createElement("canvas");
  private painted = "";
  private hall: Rect = hallFor([]);
  /** What's on here now: the hall, or the square round the part of it near you. */
  private view: Rect = this.hall;
  /** Pixels in a metre. */
  scale = 1;

  constructor(private readonly el: HTMLCanvasElement, private readonly world: World, on: Going, private readonly most?: () => Size) {
    this.g = el.getContext("2d")!;
    el.onclick = ({ offsetX, offsetY }) => {
      const x = offsetX / this.scale + this.view.x0, z = offsetY / this.scale + this.view.z0;
      const [closest] = world.everyone().map((one) => ({ ...one, away: Math.hypot(one.x - x, one.z - z) })).sort((a, b) => a.away - b.away);
      if (closest && closest.away < HEAD / 2) return on.visit(closest.paneId);
      const area = world.areaBy({ x, z });
      if (area !== null) on.enter(area);
      else if (inside(STEPS[0]!, x, z)) on.podium();
    };
  }

  /** Where an area is on here, in pixels. */
  placeOf(area: number): Rect {
    const { x0, z0, x1, z1 } = areaAt(area).floor, { hall, scale } = this;
    return { x0: (x0 - hall.x0) * scale, x1: (x1 - hall.x0) * scale, z0: (z0 - hall.z0) * scale, z1: (z1 - hall.z0) * scale };
  }

  /** Everything that stays put: carpets with their emblems, and all you can bump into. */
  private paint(areas: Area[], level: Level) {
    const { hall, floor, world } = this;
    const g = floor.getContext("2d")!;
    const fill = (color: string, { x0, z0, x1, z1 }: Rect, round = 0) => {
      g.fillStyle = color;
      g.beginPath();
      g.roundRect(x0, z0, x1 - x0, z1 - z0, round);
      g.fill();
    };
    const door = (z: number) => fill("#f8fbf9", { x0: ELEVATOR.x - 1.1, x1: ELEVATOR.x + 1.1, z0: z - 0.4, z1: z });
    this.frame(g, hall);
    if (level !== "office") {
      const { floor, marks } = CHARTS[level], { z } = LEVELS[level];
      fill(floor, grow(hall, -EDGE));
      for (const { color, at, round } of marks) fill(color, south(at, z), round);
      for (const solid of world.footing) fill("#f3eee4", solid, 0.15);
      return door(ELEVATOR.z + z);
    }
    fill(OFFICE.floor, grow(hall, -EDGE));
    door(ELEVATOR.z);
    STEPS.forEach((step, n) => fill(n ? "#a8754f" : "#8d5c3a", step, 0.2));
    for (const { area, section } of areas) fill(trimOf(section.emblem), areaAt(area).floor, 0.4);
    for (const solid of world.solids) fill("#f3eee4", solid, 0.15);
    for (const { area, section } of areas) {
      // On the corner you come in by, half off the carpet, or it's behind whoever sits there.
      const { column, floor: { x0, x1, z1 } } = areaAt(area), size = 3.6;
      g.drawImage(world.emblemOf(section.emblem), (column > 0 ? x0 : x1) - size / 2, z1 - size * 0.66, size, size);
    }
  }

  /** A clean sheet, measured in metres from here on. */
  private frame(g: CanvasRenderingContext2D, { x0, z0 }: Rect) {
    const sharp = this.scale * devicePixelRatio;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    g.imageSmoothingQuality = "high"; // these pictures are made for something ten times the size
    g.setTransform(sharp, 0, 0, sharp, -x0 * sharp, -z0 * sharp);
  }

  private fit(areas: Area[], level: Level) {
    const hall = (this.hall = grow(level === "office" ? hallFor(areas.map(({ area }) => area)) : south(CHARTS[level].hall, LEVELS[level].z), EDGE));
    const [w, h] = [hall.x1 - hall.x0, hall.z1 - hall.z0];
    const most = this.most?.(), across = 2 * ROUND.reach;
    this.scale = most ? Math.min(most.w / w, most.h / h) : this.across() / across;
    const size = (canvas: HTMLCanvasElement, w: number, h: number) => Object.assign(canvas, { width: Math.round(w * this.scale * devicePixelRatio), height: Math.round(h * this.scale * devicePixelRatio) });
    const [wide, high] = most ? [w, h] : [across, across];
    Object.assign(this.el.style, { width: `${wide * this.scale}px`, height: `${high * this.scale}px` });
    size(this.el, wide, high);
    size(this.floor, w, h);
  }

  private across = () => Math.min(ROUND.across, innerWidth * ROUND.share);

  /** You in the middle, except near a wall: what's behind it is nothing to look at. */
  private near({ x, z }: You): Rect {
    const { x0, x1, z0, z1 } = this.hall, r = ROUND.reach;
    const along = (you: number, from: number, to: number) => {
      const [low, high] = [from + r - PAST, to - r + PAST];
      return low > high ? (from + to) / 2 : Math.max(low, Math.min(high, you));
    };
    let [mx, mz] = [along(x, x0, x1), along(z, z0, z1)];
    const off = Math.hypot(x - mx, z - mz), over = Math.max(0, off - r * KEEP);
    if (over) [mx, mz] = [mx + ((x - mx) / off) * over, mz + ((z - mz) / off) * over];
    return around(mx, mz, 2 * r, 2 * r);
  }

  /** Whoever needs you never drops off the round one: they're a dot on its rim, in the direction where they sit. Null if you see them on it anyway. */
  private onRim(x: number, z: number) {
    const { x0, x1, z0, z1 } = this.view;
    const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    const off = Math.hypot(x - mx, z - mz), rim = ROUND.reach - DOT;
    return off < ROUND.reach - HEAD / 2 ? null : { x: mx + ((x - mx) / off) * rim, z: mz + ((z - mz) / off) * rim };
  }

  /** Returns true if it was laid out anew. */
  draw({ workers }: Town, areas: Area[], you: You): boolean {
    const { g, world } = this;
    const whole = this.most !== undefined, level = whole ? "office" : world.around.level;
    const now = JSON.stringify([this.most?.() ?? this.across(), devicePixelRatio, level, areas.map(({ area, section }) => [area, section.emblem]), level === "office" ? world.solids : world.footing]);
    const anew = now !== this.painted;
    if (anew) {
      this.painted = now;
      this.fit(areas, level);
      this.paint(areas, level);
    }
    const view = (this.view = whole ? this.hall : this.near(you));
    this.frame(g, view);
    if (!whole) {
      g.fillStyle = (level === "office" ? OFFICE : CHARTS[level]).past;
      g.fillRect(view.x0, view.z0, view.x1 - view.x0, view.z1 - view.z0);
    }
    g.drawImage(this.floor, this.hall.x0, this.hall.z0, this.hall.x1 - this.hall.x0, this.hall.z1 - this.hall.z0);

    // What you can see from here, narrower when you zoom in.
    const { camera, x, z, yaw } = you;
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV() / 2)) * camera.aspect);
    const north = -Math.PI / 2;
    const light = g.createRadialGradient(x, z, 0, x, z, SIGHT);
    light.addColorStop(0, "rgb(255 216 77 / 0.95)");
    light.addColorStop(1, "rgb(255 216 77 / 0)");
    g.fillStyle = light;
    g.beginPath();
    g.moveTo(x, z);
    g.arc(x, z, SIGHT, north + yaw - half, north + yaw + half);
    g.fill();

    const theirs = new Map(workers.map((w) => [w.paneId, w]));
    const disc = (color: string, x: number, z: number, radius: number) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc(x, z, radius, 0, 2 * Math.PI);
      g.fill();
    };
    if (level !== "office") for (const { x, z } of world.neighbours()) {
      disc("#17302f", x, z, 0.75);
      disc("#fffaf0", x, z, 0.5);
    }
    else for (const { paneId, x, z, face, chicks } of world.everyone()) {
      const worker = theirs.get(paneId)!;
      const rim = whole || !needsYou(worker) ? null : this.onRim(x, z);
      if (rim) {
        disc("#f8fbf9", rim.x, rim.z, DOT);
        disc(colorOf(worker.mood), rim.x, rim.z, DOT - 0.3);
        continue;
      }
      for (const chick of chicks) disc("#ffd23e", chick.x, chick.z, 0.3);
      disc(colorOf(worker.mood), x, z, HEAD / 2);
      disc("#f8fbf9", x, z, HEAD / 2 - 0.3);
      g.drawImage(face, x - HEAD / 2 + 0.2, z - HEAD / 2 + 0.2, HEAD - 0.4, HEAD - 0.4);
    }

    g.save();
    g.translate(x, z);
    g.rotate(yaw);
    g.beginPath();
    g.moveTo(0, -1.5);
    g.lineTo(1.1, 1.2);
    g.lineTo(0, 0.6);
    g.lineTo(-1.1, 1.2);
    g.closePath();
    g.lineJoin = "round";
    g.lineWidth = 0.8;
    g.strokeStyle = "#fff";
    g.stroke();
    g.fillStyle = "#17302f";
    g.fill();
    g.restore();
    return anew;
  }
}
