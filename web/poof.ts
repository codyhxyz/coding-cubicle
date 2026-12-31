import * as THREE from "three";
import { merge, piece, shapes, type Cast, type Part } from "./kit.ts";

/** What you see when somebody goes somewhere in no time: a puff of smoke, and sparkles that hang in the air a moment longer. */

const SECONDS = 1.25;
const SPARKLES = 40, PUFFS = 9;
const COLORS = ["#ffc832", "#ff7eb6", "#45b8e8", "#ffe9a3"];

export const PUFF = () => piece(shapes.ball, { color: ["#e4e8f4", "#ffffff"], glow: 0.35 });
/** Four long points and two short ones. */
const sparkle = (color: string) => () => {
  const point = new THREE.OctahedronGeometry(1);
  return merge([[0.2, 1, 0.2], [1, 0.2, 0.2], [0.2, 0.2, 0.5]].map((size) => piece(point, { color, glow: 1 }, { size: size as [number, number, number] })));
};

type Bit = { part: Part; way: THREE.Vector3; size: number; smoke: boolean; spin: number };

export class Poofs {
  private readonly live = new Set<{ at: THREE.Vector3; age: number; bits: Bit[]; big: number }>();

  constructor(private readonly cast: Cast, private readonly scene: THREE.Object3D) {}

  /** `at` is the middle of whoever it is. Many times as `big`, it's fireworks. Those have no smoke, and nor does anything you want to see come out of it. */
  burst(at: THREE.Vector3, big = 1, smoke = big === 1) {
    // Spread evenly over a ball, so there's no side it looks thin from.
    const bit = (n: number, of: number, smoke = false): Bit => {
      const up = 1 - (2 * (n + 0.5)) / of, a = n * 2.4;
      const flat = Math.sqrt(1 - up * up);
      const part = smoke ? this.cast.add("puff", PUFF, this.scene) : this.cast.add(`sparkle${n % COLORS.length}`, sparkle(COLORS[n % COLORS.length]!), this.scene);
      return { part, smoke, way: new THREE.Vector3(Math.sin(a) * flat, up, Math.cos(a) * flat), size: 0.75 + ((n * 7) % 5) * 0.14, spin: n % 2 ? 3 : -3 };
    };
    this.live.add({ at: at.clone(), age: 0, big, bits: [...Array.from({ length: smoke ? PUFFS : 0 }, (_, n) => bit(n, PUFFS, true)), ...Array.from({ length: SPARKLES }, (_, n) => bit(n, SPARKLES))] });
  }

  animate(dt: number) {
    for (const poof of this.live) {
      const { big } = poof;
      poof.age += dt / SECONDS / Math.sqrt(big);
      if (poof.age >= 1) {
        for (const { part } of poof.bits) part.remove();
        this.live.delete(poof);
        continue;
      }
      const out = 1 - (1 - poof.age) ** 3;
      for (const { part: { node }, way, size, smoke, spin } of poof.bits) {
        node.position.copy(poof.at).addScaledVector(way, (smoke ? 0.2 : 0.35) + out * (smoke ? 0.45 : 1) * size * big);
        node.position.y += smoke ? out * 0.2 : -poof.age * poof.age * 0.35 * big;
        node.rotation.z = poof.age * spin;
        // Smoke covers them at once and is gone first. Sparkles twinkle out.
        const smokeAge = Math.min(1, poof.age * 2.6);
        node.scale.setScalar(smoke ? 0.33 * size * Math.sin(Math.PI * Math.sqrt(smokeAge)) + 0.001 : 0.17 * big * size * (1 - poof.age) * (0.75 + 0.25 * Math.sin(poof.age * 26 + size * 20)));
      }
    }
  }
}
