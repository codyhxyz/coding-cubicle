import * as THREE from "three";
import { areaAt, ELEVATOR, grow, hallFor, inside, STEPS, type Rect } from "../bridge/floor.ts";
import type { Mood, Town } from "../bridge/types.ts";
import type { Area } from "./areas.ts";
import { trimOf } from "./building.ts";
import { colorOf } from "./signage.ts";
import type { World } from "./world.ts";

type You = { x: number; z: number; yaw: number; camera: THREE.PerspectiveCamera };
export type Going = { visit: (paneId: string) => void; enter: (area: number) => void; podium: () => void };

/** Pixels. */
type Size = { w: number; h: number };
/** In the corner, and never more than this much of the screen's width. */
const CORNER = { w: 300, h: 230, share: 0.4 };
const inCorner = (): Size => ({ w: Math.min(CORNER.w, innerWidth * CORNER.share), h: CORNER.h });
/** Metres: the walls and a bit of paper round them, how big a head is, and how far you can see on here. */
const EDGE = 1, HEAD = 2.5, SIGHT = 9;

/** The office from above, elevator at the bottom: who sits where, where you are and which way you're looking. */
export class Minimap {
  private readonly g: CanvasRenderingContext2D;
  /** The floor and the furniture, painted again only when they change. */
  private readonly floor = document.createElement("canvas");
  private painted = "";
  private hall: Rect = hallFor([]);
  /** Pixels in a metre. */
  scale = 1;

  constructor(private readonly el: HTMLCanvasElement, private readonly world: World, on: Going, /** The most room it can take. */ private readonly most = inCorner) {
    this.g = el.getContext("2d")!;
    el.onclick = ({ offsetX, offsetY }) => {
      const x = offsetX / this.scale + this.hall.x0, z = offsetY / this.scale + this.hall.z0;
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
  private paint(areas: Area[]) {
    const { hall, floor, world } = this;
    const g = floor.getContext("2d")!;
    const fill = (color: string, { x0, z0, x1, z1 }: Rect, round = 0) => {
      g.fillStyle = color;
      g.beginPath();
      g.roundRect(x0, z0, x1 - x0, z1 - z0, round);
      g.fill();
    };
    this.frame(g);
    fill("#dfe8e4", grow(hall, -EDGE));
    fill("#f8fbf9", { x0: ELEVATOR.x - 1.1, x1: ELEVATOR.x + 1.1, z0: ELEVATOR.z - 0.4, z1: ELEVATOR.z });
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
  private frame(g: CanvasRenderingContext2D) {
    const sharp = this.scale * devicePixelRatio;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    g.imageSmoothingQuality = "high"; // these pictures are made for something ten times the size
    g.setTransform(sharp, 0, 0, sharp, -this.hall.x0 * sharp, -this.hall.z0 * sharp);
  }

  private fit(areas: Area[]) {
    const hall = (this.hall = grow(hallFor(areas.map(({ area }) => area)), EDGE));
    const [w, h] = [hall.x1 - hall.x0, hall.z1 - hall.z0];
    const most = this.most();
    this.scale = Math.min(most.w / w, most.h / h);
    Object.assign(this.el.style, { width: `${w * this.scale}px`, height: `${h * this.scale}px` });
    for (const canvas of [this.el, this.floor]) Object.assign(canvas, { width: Math.round(w * this.scale * devicePixelRatio), height: Math.round(h * this.scale * devicePixelRatio) });
  }

  /** Returns true if it was laid out anew. */
  draw({ workers }: Town, areas: Area[], you: You): boolean {
    const { g, world } = this;
    const now = JSON.stringify([this.most(), devicePixelRatio, areas.map(({ area, section }) => [area, section.emblem]), world.solids]);
    const anew = now !== this.painted;
    if (anew) {
      this.painted = now;
      this.fit(areas);
      this.paint(areas);
    }
    this.frame(g);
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

    const moods = new Map<string, Mood>(workers.map((w) => [w.paneId, w.mood]));
    const disc = (color: string, x: number, z: number, radius: number) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc(x, z, radius, 0, 2 * Math.PI);
      g.fill();
    };
    for (const { paneId, x, z, face, chicks } of world.everyone()) {
      for (const chick of chicks) disc("#ffd23e", chick.x, chick.z, 0.3);
      disc(colorOf(moods.get(paneId)!), x, z, HEAD / 2);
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
