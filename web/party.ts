import * as THREE from "three";
import { CEILING } from "../bridge/floor.ts";
import { merge, piece, shapes, switches, type Cast, type Part } from "./kit.ts";

/** What the taped-over switch does: colours, a mirror ball, confetti, and everybody dances. Nothing of it exists until then, or afterwards. */

const COLORS = ["#ffc832", "#ff5d8f", "#45b8e8", "#5ed08a", "#f8fbf9"];
const PAPERS = 90;
/** Metres round you that it comes down in, and where the ball hangs. */
const AROUND = 9;
const BALL = { x: 0, z: 4.6, y: CEILING - 0.72 };

const mirrorBall = () => merge([
  piece(new THREE.IcosahedronGeometry(0.34, 2), { color: ["#aab6c4", "#ffffff"], on: "check", tile: [10, 6], gloss: 1, glow: 0.35 }),
  piece(shapes.rod, { color: "#26302f" }, { at: [0, 0.36, 0], size: [0.05, 0.07, 0.05] }),
  piece(shapes.rod, { color: "#9aa8a4" }, { at: [0, 1.2, 0], size: [0.01, 1.7, 0.01] }),
]);
const wrap = (n: number) => ((n % AROUND) + AROUND) % AROUND;

export class Party {
  on = false;
  private age = 0;
  private ball: Part | null = null;
  private papers: Part[] = [];

  constructor(private readonly cast: Cast, private readonly scene: THREE.Object3D) {}

  toggle() {
    this.on = !this.on;
    this.age = 0;
    switches.party.value = this.on ? 1 : 0;
    if (this.on) {
      this.ball = this.cast.add("mirrorBall", mirrorBall, this.scene);
      this.papers = Array.from({ length: PAPERS }, (_, n) =>
        this.cast.add(`paper${n % COLORS.length}`, () => piece(shapes.box, { color: COLORS[n % COLORS.length]!, glow: 0.7 }, { size: [0.05, 0.004, 0.035] }), this.scene));
    } else {
      for (const part of [this.ball!, ...this.papers]) part.remove();
      this.papers = [];
    }
  }

  /** `still` is for whoever asked for less motion: the colours stay, and hold still. */
  animate(dt: number, still: boolean, { x, z }: { x: number; z: number }) {
    if (!this.on) return;
    const t = (this.age += still ? 0 : dt);
    switches.beat.value = t * 1.5;
    const down = still ? 1 : 1 - (1 - Math.min(1, t / 1.6)) ** 3;
    this.ball!.node.position.set(BALL.x, BALL.y + (1 - down) * 1.1, BALL.z);
    this.ball!.node.rotation.y = t * 0.7;
    this.papers.forEach(({ node }, n) => {
      // Always round you, but each stays where it is while you walk past it.
      const [ax, az] = [n * 3.71, n * 5.93];
      const fallen = (t * (0.55 + (n % 5) * 0.09) + n * 0.61) % CEILING;
      node.position.set(x - AROUND / 2 + wrap(ax - x + Math.sin(t + n) * 0.2), CEILING - fallen, z - AROUND / 2 + wrap(az - z));
      node.rotation.set(t * (2 + (n % 3)), n, t * (1.4 + (n % 4) * 0.5));
    });
  }
}
