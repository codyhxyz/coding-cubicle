import * as THREE from "three";
import type { Load, Town, Usage, Vitals } from "../bridge/types.ts";
import { areasOf } from "./areas.ts";
import { trimOf } from "./building.ts";
import { merge, piece, picture, shapes, solid } from "./kit.ts";
import { cpuShare, cpuText, extend, HOG, memoryShare, memoryText, type Trend } from "./load.ts";

/** The clipboard: hold it and you see what everyone costs this machine. Nothing is measured while it's put away. */

const { ball, block, capsule, rod } = shapes;
const FONT = `"Archivo Variable"`;
const INK = "#17302f", QUIET = "#4d6863", RED = "#c23c1c";
/** Listing paper from a machine room: every other line green, and holes down both sides for the printer to pull on. */
const PAPER = "#fbfcf7", GREEN = "#d5ecdc", HOLE = "#1f4a46", MARKER = "#ffe04a";
const TOP = 58, ROW = 40, TRACTOR = 40;

/** Metres. How far off you hold it, and how big it is. */
const REACH = 0.62, FOV = 62;
const BOARD = { w: 0.31, h: 0.42 };
const SHEET = { w: 0.28, h: 0.37 };
const PX = { w: 620, h: 819 }, SHARP = 1.5;
/** Lines that fit under the two totals, shared between workspaces and processes. */
const LINES = 11, MOST_WORKSPACES = 7;

const model = () => merge([
  piece(block, { color: ["#193f3c", "#2b5a55"], gloss: 0.4 }, { at: [0, 0, -0.008], size: [BOARD.w, BOARD.h, 0.012] }),
  // The clip: a jaw across the paper, the spring, and the lever you'd push.
  piece(block, { color: ["#8f9c9f", "#c9d2d4"], gloss: 1 }, { at: [0, BOARD.h / 2 - 0.036, 0.004], size: [0.17, 0.02, 0.012] }),
  piece(rod, { color: "#7b898c", gloss: 1 }, { at: [0, BOARD.h / 2 - 0.023, 0.009], size: [0.012, 0.12, 0.012], turn: [0, 0, Math.PI / 2] }),
  piece(block, { color: ["#aab5b8", "#e3e9ea"], gloss: 1 }, { at: [0, BOARD.h / 2 - 0.012, 0.012], size: [0.094, 0.026, 0.01], turn: [-0.3, 0, 0] }),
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
    Object.assign(this.sheet, { width: PX.w * SHARP, height: PX.h * SHARP });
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
    const [left, right] = [TRACTOR + 20, PX.w - TRACTOR - 20];
    g.reset();
    g.scale(SHARP, SHARP);
    this.paper.uniforms.map!.value.needsUpdate = true;
    g.fillStyle = PAPER;
    g.fillRect(0, 0, PX.w, PX.h);
    g.fillStyle = GREEN;
    for (let y = TOP + ROW; y < PX.h; y += 2 * ROW) g.fillRect(TRACTOR, y, PX.w - 2 * TRACTOR, ROW);
    g.fillStyle = HOLE;
    for (let y = TOP - ROW / 2; y < PX.h; y += ROW) for (const x of [TRACTOR / 2, PX.w - TRACTOR / 2]) {
      g.beginPath();
      g.arc(x, y, 7.5, 0, 7);
      g.fill();
    }
    // Where you'd tear those off.
    g.strokeStyle = "#a9bdb4";
    g.lineWidth = 2;
    g.setLineDash([5, 6]);
    for (const x of [TRACTOR, PX.w - TRACTOR]) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, PX.h);
      g.stroke();
    }

    /** Which line of the paper is next. */
    let row = 0;
    const base = () => TOP + row * ROW + 29;
    const text = (words: string, x: number, { size = 27, weight = 600, color = INK, align = "left" as CanvasTextAlign, wide = "semi-condensed", width = Infinity } = {}) => {
      g.font = `${weight} ${wide} ${size}px ${FONT}`;
      g.fillStyle = color;
      g.textAlign = align;
      if (g.measureText(words).width > width) {
        while (g.measureText(`${words}…`).width > width) words = words.slice(0, -1);
        words = `${words.trimEnd()}…`;
      }
      g.fillText(words, x, base());
    };
    text("This Mac", left, { size: 33, weight: 800, wide: "expanded" });
    row++;
    if (!vitals) return text("Measuring…", left, { color: QUIET });

    const { machine } = vitals;
    const here = areasOf(town).find(({ area }) => area === at)?.section.id;
    const sections = town.sections.flatMap((section) => (vitals.sections[section.id] ? [{ ...section, load: vitals.sections[section.id]! }] : [])).sort((a, b) => b.load.memory - a.load.memory);
    // Never leave out the one you're standing in.
    const listed = sections.length > MOST_WORKSPACES ? sections.filter(({ id }, i) => i < MOST_WORKSPACES - 1 || id === here).slice(0, MOST_WORKSPACES) : sections;

    /** All of the machine, with every workspace's part of it in its own colour, and in grey what isn't on the list. */
    const gauge = (name: string, value: string, shareOf: (load: Load) => number, steps: number) => {
      const all = Math.min(1, shareOf(machine));
      text(name, left, { weight: 750 });
      text(value, right, { align: "right", weight: 750, color: all > 0.85 ? RED : INK });
      row++;
      const [y, h, w] = [TOP + row * ROW + 5, ROW - 12, right - left];
      g.fillStyle = "#fff";
      g.fillRect(left, y, w, h);
      let from = 0;
      for (const { share, color } of [...listed.map(({ emblem, load }) => ({ share: shareOf(load), color: trimOf(emblem) })), { share: 1, color: "#a3b3ae" }]) {
        const to = Math.min(all, from + share);
        g.fillStyle = color;
        g.fillRect(left + from * w, y, Math.max(0, (to - from) * w - 2), h);
        from = to;
      }
      g.fillStyle = INK;
      for (let i = 1; i < steps; i++) g.fillRect(left + (i / steps) * w - 1, y + h - 7, 2, 7);
      g.strokeStyle = INK;
      g.setLineDash([]);
      g.lineWidth = 3;
      g.strokeRect(left, y, w, h);
      row++;
    };
    gauge("CPU", `${Math.round(machine.cpu / machine.cores)}% of ${machine.cores} cores`, (load) => cpuShare(load, machine), machine.cores);
    gauge("Memory", `${memoryText(machine)} of ${Math.round(machine.total / 2 ** 30)} GB`, (load) => memoryShare(load, machine), 4);

    const heading = (name: string, columns: boolean) => {
      row++;
      text(name, left, { size: 25, weight: 800 });
      if (columns) {
        text("CPU", right - 124, { size: 25, weight: 800, align: "right" });
        text("Memory", right, { size: 25, weight: 800, align: "right" });
      }
      row++;
    };
    const line = (name: string, load: Load, color: string, marked = false) => {
      const y = TOP + row * ROW;
      if (marked) {
        // By hand, with a marker.
        g.fillStyle = MARKER;
        g.beginPath();
        for (const [x, dy] of [[left - 13, 7], [right + 8, 3], [right + 13, 33], [left - 8, 37]] as const) g.lineTo(x, y + dy);
        g.fill();
      }
      g.fillStyle = color;
      g.fillRect(left, y + 10, 20, 20);
      text(name, left + 32, { weight: marked ? 750 : 600, width: right - left - 262 });
      text(cpuText(load), right - 124, { weight: 700, align: "right", color: cpuShare(load, machine) >= HOG ? RED : INK });
      text(memoryText(load), right, { weight: 700, align: "right", color: memoryShare(load, machine) >= HOG ? RED : INK });
      row++;
    };

    heading(listed.length < sections.length ? `Top ${listed.length} of ${sections.length} workspaces` : "Workspaces", true);
    for (const { id, name, emblem, load } of listed) line(name, load, trimOf(emblem), id === here);

    heading("Biggest processes", false);
    const share = (load: Load) => Math.max(cpuShare(load, machine), memoryShare(load, machine));
    const programs = sections.flatMap(({ emblem, load }) => load.programs.map((program) => ({ ...program, dot: trimOf(emblem) }))).sort((a, b) => share(b) - share(a));
    for (const { name, count, dot, ...load } of programs.slice(0, LINES - listed.length)) line(name + (count > 1 ? ` ×${count}` : ""), load, dot);
  }
}
