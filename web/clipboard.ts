import * as THREE from "three";
import type { Load, Town, Usage, Vitals } from "../bridge/types.ts";
import { areasOf } from "./areas.ts";
import { trimOf } from "./building.ts";
import { merge, piece, picture, shapes, solid } from "./kit.ts";
import { cpuShare, cpuText, extend, HOG, memoryShare, memoryText, type Trend } from "./load.ts";

/** The clipboard: hold it and you see what everyone costs this machine. Nothing is measured while it's put away. */

const { ball, block, capsule, rod } = shapes;
const FONT = `"Archivo Variable"`;
const INK = "#17302f", QUIET = "#5d7471", RED = "#c23c1c", BAR = "#2e7d5b", TRACK = "#dde6e2";

/** Metres. How far off you hold it, and how big it is. */
const REACH = 0.62, FOV = 62;
const BOARD = { w: 0.31, h: 0.42 };
const SHEET = { w: 0.28, h: 0.37 };
const PX = { w: 620, h: 819 };
/** Lines that fit under the two bars, shared between workspaces and processes. */
const LINES = 11, MOST_WORKSPACES = 7;

const model = () => merge([
  piece(block, { color: ["#6f4a30", "#96683f"], on: "wood", tile: [1, 2] }, { at: [0, 0, -0.008], size: [BOARD.w, BOARD.h, 0.012] }),
  piece(block, { color: "#a3adb0", gloss: 1 }, { at: [0, BOARD.h / 2 - 0.016, 0.006], size: [0.12, 0.034, 0.016] }),
  piece(rod, { color: "#c7ced0", gloss: 1 }, { at: [0, BOARD.h / 2 - 0.004, 0.014], size: [0.006, 0.1, 0.006], turn: [0, 0, Math.PI / 2] }),
  // Your paw, round the lower left edge.
  piece(ball, { color: ["#b98a5a", "#d9ac78"], on: "fur" }, { at: [-BOARD.w / 2 - 0.012, -0.1, -0.03], size: [0.045, 0.055, 0.04] }),
  piece(capsule, { color: ["#c49461", "#e2b885"], on: "fur" }, { at: [-BOARD.w / 2 - 0.008, -0.085, 0.006], size: [0.014, 0.016, 0.012], turn: [0, 0, 1.15] }),
  piece(capsule, { color: ["#3f5a78", "#5f7f9f"], on: "weave", tile: 2 }, { at: [-BOARD.w / 2 - 0.045, -0.24, -0.05], size: [0.045, 0.2, 0.045], turn: [0, 0, -0.28] }),
]);

export class Clipboard {
  held = false;
  /** The area the sheet was last written for. */
  at: number | null = null;
  private vitals: Vitals | null = null;
  private trends = new Map<string, Trend>();
  private stream: EventSource | null = null;
  private readonly scene = new THREE.Scene();
  /** Your hands are drawn on top of the room, from a camera of their own, so the board never sinks into a desk. */
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 5);
  private readonly hand = new THREE.Group();
  private readonly sheet = document.createElement("canvas");
  private readonly paper: THREE.ShaderMaterial;
  /** 0 is put away, 1 is held up. */
  private raised = 0;
  private size = { w: 1, h: 1 };

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly on: { changed: () => void; say: (text: string) => void }) {
    Object.assign(this.sheet, { width: PX.w, height: PX.h });
    this.paper = picture(this.sheet, { glow: 1 });
    const page = new THREE.Mesh(new THREE.PlaneGeometry(SHEET.w, SHEET.h), this.paper);
    page.position.set(0, -0.014, 0);
    this.hand.add(new THREE.Mesh(model(), solid), page);
    this.hand.rotation.set(-0.08, -0.07, -0.02);
    this.scene.add(this.hand);
  }

  toggle() {
    this.held = !this.held;
    this.stream?.close();
    this.stream = null;
    if (this.held) {
      this.stream = new EventSource("/vitals");
      this.stream.onmessage = ({ data }) => this.read(JSON.parse(data));
      // It comes back by itself after a hiccup. Closed means the bridge turned it down.
      this.stream.onerror = ({ target }) => (target as EventSource).readyState === EventSource.CLOSED && this.on.say("Can't read CPU and memory: the bridge is older than this page. Stop it and run bun start again");
      this.stream.addEventListener("news", ({ data }) => this.on.say(JSON.parse(data)));
    } else {
      this.vitals = null;
      this.trends.clear();
    }
    this.on.changed();
  }

  private read(vitals: Vitals) {
    this.vitals = vitals;
    this.trends = new Map(Object.entries(vitals.sections).map(([id, usage]) => [id, extend(this.trends.get(id), usage)]));
    this.on.changed();
  }

  trendOf = (sectionId: string): Trend | null => this.trends.get(sectionId) ?? null;
  usageOf = (paneId: string): Usage | undefined => this.vitals?.workers[paneId];
  get machine() {
    return this.vitals?.machine;
  }

  resize(w: number, h: number) {
    this.size = { w, h };
    this.camera.aspect = w / h;
    // On a tall screen you hold it further off, so it's never wider than three fifths of what you see.
    this.camera.fov = Math.max(FOV, 2 * THREE.MathUtils.radToDeg(Math.atan(BOARD.w / 1.2 / REACH / this.camera.aspect)));
    this.camera.updateProjectionMatrix();
  }

  /** Half of what you can see at arm's length, in metres. */
  private get reach() {
    const h = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * REACH;
    return { w: h * this.camera.aspect, h };
  }

  /** How much higher you hold it on a tall screen, to clear the buttons, which take two rows on a phone. */
  private get lift() {
    return this.camera.aspect < 0.8 ? this.reach.h * 0.3 : 0;
  }

  /** Where its top edge is on screen, or the bottom of the screen while it's put away. */
  get top() {
    return this.held ? this.size.h - ((BOARD.h + 0.02 + this.lift) * this.size.h) / 2 / this.reach.h : this.size.h;
  }

  /** Whether something on screen would be written across the board. */
  covers({ x, y }: { x: number; y: number }) {
    if (!this.held) return false;
    const metre = this.size.h / 2 / this.reach.h;
    return x > this.size.w - (BOARD.w + 0.14) * metre && y > this.size.h - (BOARD.h + 0.04) * metre;
  }

  /** `up` is whether you have a hand free for it. */
  draw(dt: number, up: boolean) {
    const to = this.held && up ? 1 : 0;
    this.raised += (to - this.raised) * (1 - Math.exp(-dt * 14));
    if (this.raised < 0.01) return;
    const { w, h } = this.reach;
    const { lift } = this;
    this.hand.position.set(w - BOARD.w / 2 - 0.02, -h + BOARD.h / 2 + 0.012 + lift - (1 - this.raised) * (BOARD.h + 0.1 + lift), -REACH);
    this.renderer.autoClear = false;
    this.renderer.clearDepth();
    this.renderer.render(this.scene, this.camera);
    this.renderer.autoClear = true;
  }

  /** The sheet: this machine, every workspace, and whatever is biggest. */
  write(town: Town, at: number | null) {
    this.at = at;
    const g = this.sheet.getContext("2d")!;
    const { vitals } = this;
    const [left, right] = [34, PX.w - 34];
    g.reset();
    g.fillStyle = "#fdfdf9";
    g.fillRect(0, 0, PX.w, PX.h);
    this.paper.uniforms.map!.value.needsUpdate = true;

    const text = (words: string, x: number, y: number, { size = 27, weight = 550, color = INK, align = "left" as CanvasTextAlign, width = Infinity } = {}) => {
      g.font = `${weight} ${size}px ${FONT}`;
      g.fillStyle = color;
      g.textAlign = align;
      if (g.measureText(words).width > width) {
        while (g.measureText(`${words}…`).width > width) words = words.slice(0, -1);
        words = `${words.trimEnd()}…`;
      }
      g.fillText(words, x, y);
    };
    text("This Mac", left, 84, { size: 34, weight: 750 });
    if (!vitals) return text("Measuring…", left, 130, { color: QUIET });

    const { machine } = vitals;
    const gauge = (y: number, name: string, value: string, share: number) => {
      text(name, left, y, { weight: 650 });
      text(value, right, y, { align: "right" });
      g.fillStyle = TRACK;
      g.fillRect(left, y + 12, right - left, 14);
      g.fillStyle = share > 0.85 ? RED : BAR;
      g.fillRect(left, y + 12, (right - left) * Math.min(1, share), 14);
    };
    gauge(128, "CPU", `${Math.round(machine.cpu / machine.cores)}% of ${machine.cores} cores`, cpuShare(machine, machine));
    gauge(194, "Memory", `${memoryText(machine)} of ${Math.round(machine.total / 2 ** 30)} GB`, memoryShare(machine, machine));

    let y = 268;
    const heading = (name: string, columns: boolean) => {
      text(name, left, y, { size: 24, weight: 650, color: QUIET });
      if (columns) {
        text("CPU", right - 130, y, { size: 24, weight: 650, color: QUIET, align: "right" });
        text("Memory", right, y, { size: 24, weight: 650, color: QUIET, align: "right" });
      }
      g.fillStyle = TRACK;
      g.fillRect(left, y + 10, right - left, 2);
      y += 43;
    };
    const line = (name: string, load: Load, dot: string, here = false) => {
      if (here) {
        g.fillStyle = "#e2ede8";
        g.fillRect(left - 14, y - 29, right - left + 28, 40);
      }
      g.fillStyle = dot;
      g.fillRect(left, y - 19, 18, 18);
      text(name, left + 30, y, { weight: here ? 750 : 550, width: right - left - 252 });
      text(cpuText(load), right - 130, y, { weight: 650, align: "right", color: cpuShare(load, machine) >= HOG ? RED : INK });
      text(memoryText(load), right, y, { weight: 650, align: "right", color: memoryShare(load, machine) >= HOG ? RED : INK });
      y += 40;
    };

    const here = areasOf(town).find(({ area }) => area === at)?.section.id;
    const sections = town.sections.flatMap((section) => (vitals.sections[section.id] ? [{ ...section, load: vitals.sections[section.id]! }] : [])).sort((a, b) => b.load.memory - a.load.memory);
    // Never leave out the one you're standing in.
    const listed = sections.length > MOST_WORKSPACES ? sections.filter(({ id }, i) => i < MOST_WORKSPACES - 1 || id === here).slice(0, MOST_WORKSPACES) : sections;
    heading(listed.length < sections.length ? `Top ${listed.length} of ${sections.length} workspaces` : "Workspaces", true);
    for (const { id, name, emblem, load } of listed) line(name, load, trimOf(emblem), id === here);

    y += 30;
    heading("Biggest processes", false);
    const share = (load: Load) => Math.max(cpuShare(load, machine), memoryShare(load, machine));
    const programs = sections.flatMap(({ emblem, load }) => load.programs.map((program) => ({ ...program, dot: trimOf(emblem) }))).sort((a, b) => share(b) - share(a));
    for (const { name, count, dot, ...load } of programs.slice(0, LINES - listed.length)) line(name + (count > 1 ? ` ×${count}` : ""), load, dot);
  }
}
