import * as THREE from "three";
import { CEILING, COLUMN, COOLER, ELEVATOR } from "../bridge/floor.ts";
import type { Gadget } from "./gadget.ts";
import { merge, piece, placed, shapes, switches, type Cast, type Paint, type Part, type Piece } from "./kit.ts";
import { corner, keepsake } from "./office.ts";
import { sounds } from "./sounds.ts";

/** What there is to press in the office: the light switches, the chime, the water cooler and the red button. */

const { bead, block, box, rod } = shapes;
const WALL = ELEVATOR.z;
/** Along the elevator's wall, going west. */
const ROCKERS = { front: -1.6, back: -1.8, tape: -2 };
const CHIME = -2.75;
const BRASS: Paint = { color: "#d9a441", gloss: 1 };
const KEY = "lights";

/** A column with a big button on it. */
export const pedestal = (x: number, z: number, color: string, y = 0): Piece[] => [
  piece(block, { color: ["#5b6b69", "#8fa09b"] }, { at: [x, y + 0.45, z], size: [0.34, 0.9, 0.34] }),
  piece(block, { color: "#26302f" }, { at: [x, y + 0.92, z], size: [0.44, 0.06, 0.44] }),
  piece(rod, { color: "#ffd84d", on: "stripes", tile: [6, 1] }, { at: [x, y + 0.96, z], size: [0.17, 0.03, 0.17] }),
  piece(shapes.ball, { color, gloss: 0.9, glow: 0.35 }, { at: [x, y + 0.975, z], size: [0.13, 0.085, 0.13] }),
];
export const BUTTON = 1.02;

export const fixtures = (): Piece[] => [
  piece(block, { color: "#f8fbf9" }, { at: [-1.8, 1.2, WALL - 0.012], size: [0.66, 0.26, 0.024] }),
  piece(box, { color: "#c3cac5" }, { at: [-1.8, 1.2, WALL - 0.004], size: [0.7, 0.3, 0.008] }),
  ...[0.75, -0.75].map((turn) => piece(box, { color: "#ffd84d", on: "plain" }, { at: [ROCKERS.tape, 1.2, WALL - 0.05], size: [0.24, 0.035, 0.004], turn: [0, 0, turn] })),
  piece(rod, { color: "#6d452b", on: "wood" }, { at: [CHIME, 1.35, WALL - 0.015], size: [0.15, 0.03, 0.15], turn: [Math.PI / 2, 0, 0] }),
  piece(shapes.ball, BRASS, { at: [CHIME, 1.35, WALL - 0.03], size: [0.12, 0.12, 0.05] }),
  piece(bead, { color: "#6d452b" }, { at: [CHIME, 1.35, WALL - 0.085], size: 0.022 }),
  placed(corner(1, "#46607e"), [COOLER.x, 0, COOLER.z], Math.PI),
  ...pedestal(COLUMN.x, COLUMN.z, "#d3202f"),
];

/** Ducks from the ceiling, for whoever's code needs explaining to one. */
const DUCKS = 36, WET = 7;
type Duck = { part: Part; x: number; z: number; y: number; up: number; dx: number; dz: number; wait: number };

export class Fixtures {
  readonly gadgets: Gadget[];
  private readonly rockers: Part[];
  private readonly bubbles: Part[];
  private lit: { front: boolean; back: boolean } = JSON.parse(localStorage.getItem(KEY) ?? '{"front":true,"back":true}');
  private drunk = Infinity;
  private ducks: Duck[] = [];
  private rained = 0;

  constructor(private readonly cast: Cast, private readonly scene: THREE.Object3D, private readonly party: { on: boolean }, on: { party: () => void; stretch: () => void }) {
    this.rockers = Object.values(ROCKERS).map((x) => {
      const part = cast.add("rocker", () => merge([
        piece(block, { color: "#ffffff" }, { size: [0.09, 0.15, 0.03] }),
        piece(box, { color: "#1aa595", glow: 0.6 }, { at: [0, 0.045, 0.016], size: [0.035, 0.012, 0.004] }),
      ]), scene);
      part.node.position.set(x, 1.2, WALL - 0.03);
      return part;
    });
    this.bubbles = [0, 1, 2, 3].map(() => cast.add("bubble", () => piece(bead, { color: "#ffffff", glow: 0.7, gloss: 1 }), scene));
    const flip = (half: "front" | "back") => () => {
      this.lit[half] = !this.lit[half];
      localStorage.setItem(KEY, JSON.stringify(this.lit));
      this.tilt();
      sounds.click();
    };
    const rocker = (x: number) => ({ at: new THREE.Vector3(x, 1.2, WALL - 0.03), size: 0.12, reach: 2.6, wall: true });
    this.gadgets = [
      { ...rocker(ROCKERS.front), word: () => "Front lights", use: flip("front") },
      { ...rocker(ROCKERS.back), word: () => "Back lights", use: flip("back") },
      { ...rocker(ROCKERS.tape), word: () => (party.on ? "Stop" : "?"), use: () => { sounds.click(); on.party(); this.tilt(); } },
      { at: new THREE.Vector3(CHIME, 1.35, WALL - 0.05), size: 0.2, reach: 2.6, wall: true, word: () => "Stretch", use: () => { sounds.chime(); on.stretch(); } },
      { at: new THREE.Vector3(COOLER.x, 0.9, COOLER.z), size: 0.4, reach: 2.4, word: () => "Drink", use: () => { sounds.glug(); this.drunk = 0; } },
      { at: new THREE.Vector3(COLUMN.x, BUTTON, COLUMN.z), size: 0.22, reach: 2.4, word: () => (this.ducks.length ? null : "Press"), use: () => this.rain() },
    ];
    this.tilt();
    this.animate(9);
  }

  private tilt() {
    [this.lit.front, this.lit.back, this.party.on].forEach((on, n) => this.rockers[n]!.node.rotation.set(on ? 0.16 : -0.16, Math.PI, 0));
  }

  private rain() {
    sounds.click();
    this.rained = 0;
    this.ducks = Array.from({ length: DUCKS }, (_, n) => {
      const a = n * 2.4, out = 0.7 + Math.sqrt(n / DUCKS) * 3.2;
      const part = this.cast.add("duck", () => merge(keepsake(3)), this.scene);
      return { part, x: COLUMN.x + Math.sin(a) * out, z: Math.min(WALL - 0.3, COLUMN.z + Math.cos(a) * out), y: CEILING - 0.35, up: 0, dx: Math.sin(a * 3) * 0.5, dz: Math.cos(a * 5) * 0.3, wait: 0.15 + n * 0.045 };
    });
  }

  /** Whether the office looks any different from an ordinary day. */
  animate(dt: number) {
    const { lamps } = switches;
    const k = 1 - Math.exp(-dt * 16);
    const [front, back] = [Number(this.lit.front), Number(this.lit.back)];
    lamps.set(lamps.x + (front - lamps.x) * k, lamps.y + (back - lamps.y) * k);

    if (this.drunk < 1.4) {
      this.drunk += dt;
      this.bubbles.forEach(({ node, show }, n) => {
        const t = this.drunk * 1.5 - n * 0.22;
        show(t > 0 && t < 1);
        node.position.set(COOLER.x + Math.sin(n * 2.2) * 0.06, 0.92 + t * 0.3, COOLER.z - 0.17);
        node.scale.setScalar(0.022 + (n % 2) * 0.01);
      });
    } else if (this.drunk === Infinity) {
      for (const { show } of this.bubbles) show(false);
      this.drunk = 2;
    }

    if (!this.ducks.length) return;
    this.rained += dt;
    this.ducks.forEach((duck, n) => {
      const { node, show } = duck.part;
      const falling = this.rained > duck.wait;
      show(falling);
      if (falling) {
        duck.up -= 9.8 * dt;
        duck.y += duck.up * dt;
        if (duck.y < 0) {
          if (duck.up < -4) sounds.quack();
          duck.y = 0;
          duck.up = duck.up < -1 ? -duck.up * 0.45 : 0;
        }
        const rolling = duck.y > 0 || duck.up > 0 ? dt : 0;
        duck.x += duck.dx * rolling;
        duck.z = Math.min(WALL - 0.25, duck.z + duck.dz * rolling);
      }
      node.position.set(duck.x, duck.y, duck.z);
      node.rotation.set(duck.y * 1.6, n * 1.3, 0);
      node.scale.setScalar(1.3 * Math.max(0.001, Math.min(1, (WET - this.rained) / 0.4)));
    });
    if (this.rained < WET) return;
    for (const { part } of this.ducks) part.remove();
    this.ducks = [];
  }
}
