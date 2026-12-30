import { lookOf, outlineShape } from "./animals.ts";
import { CEILING } from "../bridge/floor.ts";
import { merge, piece, shapes, type Cast, type Part } from "./kit.ts";
import { SEAT, type Villager } from "./villager.ts";

/** Being fired: the chair turns out to be an ejector seat. Everything here is in the frame of their desk. */

const { ball, box, cone, rod } = shapes;

/** Seconds: when it goes off, when their head meets the ceiling, when the paperwork is on the floor, and when it's all tidied away. */
const IGNITION = 0.35, LANDED = 4.2, OVER = 6;
const THRUST = 9;
/** From the top of their head to the ceiling. */
const HEADROOM = CEILING - 2.12;
const IMPACT = IGNITION + Math.sqrt((2 * HEADROOM) / THRUST);

const BURST = 9, TRAIL = 7, CHIPS = 6;
const INK = { color: "#26302f", glow: 1 };

const SMOKE = () => piece(ball, { color: ["#c9ced6", "#ffffff"], glow: 0.35 });
const FLAME = () => merge([
  piece(cone, { color: "#ff8a2b", glow: 1 }, { at: [0, -0.3, 0], size: [0.15, 0.6, 0.15], turn: [Math.PI, 0, 0] }),
  piece(cone, { color: "#ffe27a", glow: 1 }, { at: [0, -0.2, 0], size: [0.09, 0.42, 0.09], turn: [Math.PI, 0, 0] }),
]);
const CHIP = () => piece(box, { color: "#dfe6e3", glow: 0.4 }, { size: [0.17, 0.03, 0.12] });
const SLIP = () => merge([
  piece(box, { color: "#f78fb3", glow: 0.45 }, { size: [0.44, 0.012, 0.32] }),
  ...[-0.07, 0, 0.07].map((z) => piece(box, { color: "#a83e66", glow: 0.45 }, { at: [0, 0, z], size: [0.3, 0.016, 0.018] })),
]);

const span = (t: number, from: number, to: number) => Math.max(0, Math.min(1, (t - from) / (to - from)));
const heightAt = (t: number) => (THRUST / 2) * Math.max(0, t - IGNITION) ** 2;

export class Ejection {
  private t = 0;
  private readonly burst: Part[];
  private readonly trail: Part[];
  private readonly chips: Part[];
  private readonly flame: Part;
  private readonly hole: Part;
  private readonly slip: Part;

  constructor(cast: Cast, private readonly villager: Villager) {
    const put = (key: string, make: () => ReturnType<typeof merge>) => cast.add(key, make, villager.root);
    const several = (count: number, key: string, make: () => ReturnType<typeof merge>) => Array.from({ length: count }, () => put(key, make));
    this.burst = several(BURST, "smoke", SMOKE);
    this.trail = several(TRAIL, "smoke", SMOKE);
    this.chips = several(CHIPS, "chip", CHIP);
    this.flame = put("flame", FLAME);
    this.hole = put(`hole${villager.look}`, () => outlineShape(lookOf(villager.look), INK)); // what they leave in the ceiling
    this.slip = put("slip", SLIP);
    this.hole.node.position.set(SEAT[0], CEILING - 0.03, SEAT[2]);
    villager.strap();
  }

  /** Returns false once there's nothing left to see. */
  animate(dt: number): boolean {
    const t = (this.t += dt);
    if (t >= OVER) {
      for (const part of [...this.burst, ...this.trail, ...this.chips, this.flame, this.hole, this.slip]) part.remove();
      this.villager.leave();
      return false;
    }
    const height = heightAt(t);
    const flying = t > IGNITION && height < CEILING;
    this.villager.fly(t, height, span(t, 0, IGNITION));
    this.flame.show(flying);
    this.flame.node.position.set(SEAT[0], height + 0.12, SEAT[2]);
    this.flame.node.scale.set(1, 1 + Math.sin(t * 90) * 0.3, 1);

    // One cloud where the desk was, and one behind them all the way up.
    this.burst.forEach(({ node }, n) => {
      const age = span(t, 0, 1.3);
      const a = (n / BURST) * Math.PI * 2;
      const out = 0.35 + Math.sqrt(age) * (0.9 + (n % 3) * 0.2);
      node.position.set(SEAT[0] + Math.sin(a) * out, 0.35 + (n % 2) * 0.35 + age * 0.3, 0.5 + Math.cos(a) * out);
      node.scale.setScalar(0.5 * Math.sin(Math.PI * Math.sqrt(age)));
    });
    this.trail.forEach(({ node }, n) => {
      const born = IGNITION + n * 0.11;
      const age = span(t, born, born + 1);
      node.position.set(SEAT[0] + Math.sin(n * 2.4) * 0.16 * (1 + age), Math.min(CEILING - 0.3, heightAt(born) + 0.1), SEAT[2] + Math.cos(n * 2.4) * 0.16 * (1 + age));
      node.scale.setScalar(0.3 * Math.sin(Math.PI * Math.sqrt(age)));
    });

    this.hole.show(t > IMPACT);
    this.hole.node.scale.setScalar(1 - span(t, OVER - 0.4, OVER) * 0.999);
    this.chips.forEach(({ node, show }, n) => {
      const fall = Math.max(0, t - IMPACT);
      const y = CEILING - 0.05 - 4.9 * fall * fall;
      show(fall > 0 && y > 0);
      const a = n * 1.9;
      node.position.set(SEAT[0] + Math.sin(a) * (0.35 + fall * 0.9), y, SEAT[2] + Math.cos(a) * (0.35 + fall * 0.9));
      node.rotation.set(fall * (5 + n), a, fall * 7);
    });

    // Their paperwork catches up with them.
    const down = span(t, IMPACT + 0.5, LANDED);
    const sway = Math.sin(down * Math.PI * 5) * (1 - down);
    this.slip.show(down > 0);
    this.slip.node.position.set(SEAT[0] + sway * 0.45, 0.02 + (CEILING - 0.1) * (1 - down), SEAT[2] - down * 0.5);
    this.slip.node.rotation.set(Math.min(1, (1 - down) * 5) * 0.9, down * 2.4, -sway * 0.7); // tilted, or you'd only see its edge
    this.slip.node.scale.setScalar(1 - span(t, OVER - 0.4, OVER) * 0.999);
    return true;
  }
}
