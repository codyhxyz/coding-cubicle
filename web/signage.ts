import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Mood, Vitals } from "../bridge/types.ts";
import type { Area } from "./areas.ts";
import { signAt, trimOf } from "./building.ts";
import { picture } from "./kit.ts";
import { COOL, cpuShare, cpuText, GLASS, HOG, HOT, memoryShare, memoryText, sparkline, WARM, type Trend } from "./load.ts";
import { BOARD, wrap } from "./office.ts";
import { goalOf, MOODS, needsYou } from "./words.ts";

const FONT = `"Archivo Variable"`;
const INK = "#17302f";
/** The same colours as everywhere else on the page. */
export const colorOf = (mood: Mood) => getComputedStyle(document.documentElement).getPropertyValue(`--${mood}`);

/** The lettering for one area: its name overhead, readable from every side, what it costs under that, and its goals on a board at the corner. */
export class Signage {
  readonly root = new THREE.Group();
  private readonly hanging = board(810, 176);
  private readonly goals = board(700, 525);
  /** What the area costs, floating under its name while you hold the clipboard. */
  private readonly load = board(810, 120);
  private key = "";

  constructor() {
    // One picture on all four sides.
    for (const { mesh } of [this.hanging, this.load]) {
      mesh.geometry.dispose();
      mesh.geometry = mergeGeometries([0, 1, 2, 3].map((side) => new THREE.PlaneGeometry(1, 1).translate(0, 0, 0.5).rotateY((side * Math.PI) / 2)));
    }
    this.load.mesh.visible = false;
    this.goals.mesh.position.set(0, BOARD.y - Math.sin(BOARD.tilt) * 0.03, Math.cos(BOARD.tilt) * 0.03);
    this.goals.mesh.scale.set(BOARD.w, BOARD.h, 1);
    this.goals.mesh.rotation.x = BOARD.tilt;
    this.root.add(this.hanging.mesh, this.load.mesh);
  }

  /** Its goals go wherever the board goes. */
  hangOn(board: THREE.Object3D) {
    board.add(this.goals.mesh);
  }

  /** Null puts it away. */
  measure(trend: Trend | null, machine: Vitals["machine"] | undefined) {
    this.load.mesh.visible = Boolean(trend && machine);
    if (!trend || !machine) return;
    this.load.draw((g, w, h) => {
      g.fillStyle = GLASS;
      g.fillRect(0, 0, w, h);
      const gauge = (x: number, name: string, value: string, hot: boolean, line: number[], full: number) => {
        sparkline(g, line, full, { x: x + 218, y: 18, w: w / 2 - 244, h: h - 36 }, hot ? HOT : COOL);
        g.fillStyle = COOL;
        g.font = `650 24px ${FONT}`;
        g.fillText(name, x, 38);
        g.fillStyle = hot ? HOT : WARM;
        g.font = `750 56px ${FONT}`;
        g.fillText(value, x, 94);
      };
      gauge(24, "CPU", cpuText(trend), cpuShare(trend, machine) >= HOG, trend.cpus, 100);
      gauge(w / 2 + 16, "Memory", memoryText(trend), memoryShare(trend, machine) >= HOG, trend.memories, machine.total / 16);
    });
  }

  update({ area, section, members: workers }: Area, emblem: HTMLCanvasElement) {
    const waiting = workers.filter(needsYou).length;
    const key = JSON.stringify([area, section, workers.map((w) => [w.mood, goalOf(w)])]);
    if (key === this.key) return;
    this.key = key;
    const trim = trimOf(section.emblem);
    const hanging = signAt(area);

    this.hanging.mesh.position.set(hanging.x, hanging.y, hanging.z);
    this.hanging.mesh.scale.set(hanging.w, hanging.h, hanging.w);
    this.load.mesh.position.set(hanging.x, hanging.y - hanging.h / 2 - 0.23, hanging.z);
    this.load.mesh.scale.set(hanging.w, 0.34, hanging.w);
    this.hanging.draw((g, w, h) => {
      g.fillStyle = "#fbfdfc";
      g.fillRect(0, 0, w, h);
      g.fillStyle = trim;
      g.fillRect(0, h - 14, w, 14);
      g.drawImage(emblem, 6, 4, h - 22, h - 22);
      const right = waiting ? w - 92 : w - 18;
      if (waiting) {
        g.fillStyle = colorOf("blocked");
        g.beginPath();
        g.arc(w - 50, h / 2 - 7, 36, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#fff";
        g.font = `800 48px ${FONT}`;
        g.textAlign = "center";
        g.fillText(String(waiting), w - 50, h / 2 + 10);
        g.textAlign = "left";
      }
      g.fillStyle = INK;
      title(g, section.name, h - 8, (h - 14) / 2, right - h + 8, 62);
    });

    this.goals.draw((g, w, h) => {
      g.fillStyle = "#f9fbfa";
      g.fillRect(0, 0, w, h);
      g.fillStyle = trim;
      g.fillRect(0, 0, w, 108);
      g.fillStyle = "#fff";
      title(g, section.name, 28, 54, w - 56, 50);
      // Everyone's goal, as big as the board allows.
      const size = [48, 48, 48, 40, 34, 29][workers.length] ?? 24;
      g.font = `600 ${size}px ${FONT}`;
      let y = 108 + size * 1.45;
      for (const worker of workers) {
        // Nothing on their hands: a ring, as in herdr.
        const ring = worker.mood === "resting" ? size * 0.15 : 0;
        g.fillStyle = g.strokeStyle = colorOf(worker.mood);
        g.lineWidth = ring;
        g.beginPath();
        g.arc(28 + size * 0.45, y - size * 0.34, size * 0.45 - ring / 2, 0, Math.PI * 2);
        if (ring) g.stroke();
        else g.fill();
        g.fillStyle = "#fff";
        g.textAlign = "center";
        g.font = `800 ${size * 0.68}px ${FONT}`;
        g.fillText(MOODS[worker.mood].mark, 28 + size * 0.45, y - size * 0.1);
        g.textAlign = "left";
        g.font = `600 ${size}px ${FONT}`;
        g.fillStyle = INK;
        for (const line of wrap(g, goalOf(worker), w - 70 - size).slice(0, workers.length < 3 ? 3 : 2)) {
          g.fillText(line, 42 + size, y);
          y += size * 1.14;
        }
        y += size * 0.5;
      }
    });
  }

  leave() {
    this.root.removeFromParent();
    this.goals.mesh.removeFromParent();
    for (const { mesh } of [this.hanging, this.goals, this.load]) {
      mesh.material.uniforms.map!.value.dispose();
      mesh.material.dispose();
      mesh.geometry.dispose();
    }
  }
}

function board(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const material = picture(canvas, { glow: 1 });
  return {
    mesh: new THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>(new THREE.PlaneGeometry(1, 1), material),
    draw(paint: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
      const g = canvas.getContext("2d")!;
      g.reset();
      paint(g, w, h);
      material.uniforms.map!.value.needsUpdate = true;
    },
  };
}

/** A name centred on a height, on one line if it fits, otherwise broken at its hyphens and shrunk until two lines do. */
function title(g: CanvasRenderingContext2D, name: string, x: number, middle: number, width: number, size: number) {
  const parts = name.split(/(?<=-)/);
  const fits = (lines: string[], px: number) => {
    g.font = `750 ${px}px ${FONT}`;
    return lines.every((line) => g.measureText(line).width <= width);
  };
  if (fits([name], size * 0.8) || parts.length === 1) {
    while (!fits([name], size)) size -= 2;
    return g.fillText(name, x, middle + size * 0.34);
  }
  const breaks = parts.slice(1).map((_, i) => [parts.slice(0, i + 1).join(""), parts.slice(i + 1).join("")]);
  let px = Math.min(size, 50);
  let lines: string[] | undefined;
  while (!(lines = breaks.find((pair) => fits(pair, px)))) px -= 2;
  lines.forEach((line, i) => g.fillText(line, x, middle + px * (0.34 + (i - 0.5) * 1.04)));
}
