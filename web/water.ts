import * as THREE from "three";
import { groundAt } from "../bridge/floor.ts";
import type { Gadget } from "./gadget.ts";
import { cup, HOLD, pawRound, type Gifts } from "./gifts.ts";
import { merge, piece, shapes, type Cast, type Part } from "./kit.ts";
import { TAP } from "./office.ts";
import { sounds } from "./sounds.ts";

/** A paper cup from the water cooler: it fills under the tap, comes to your paw, and goes down in three gulps. Every cooler does it. */

/** A cooler's middle, and which way it's turned. Its taps are on its -z side. */
export type Cooler = { x: number; z: number; angle: number };

/** Seconds: for the cup to fill and to get to you, to drink it, and for the empty one to lie on the floor. */
const POUR = 1.5, HAND = 0.28, DRINK = 2, LITTER = 1.6;
const GULPS = [0.32, 0.5, 0.68];
/** How full a cup looks inside, from its bottom. */
const level = (full: number) => 0.012 + full * 0.074;

const surface = () => piece(shapes.rod, { color: "#8fd0ea", gloss: 1, glow: 0.3 }, { size: [0.034, 0.002, 0.034] });
const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

type Hot = { cup: Part; water: Part };

export class Water {
  readonly gadgets: Gadget[] = [];
  /** At the cooler, with its cup under the tap. */
  private readonly stand = new THREE.Object3D();
  private pouring: number | null = null;
  private drinking: number | null = null;
  private litter: { age: number; at: THREE.Vector3; by: THREE.Vector3 } | null = null;
  private parts: { filling: Hot; mine: Hot; stream: Part; bubbles: Part[]; wad: Part } | null = null;

  constructor(private readonly cast: Cast, private readonly scene: THREE.Object3D, private readonly gifts: Gifts) {
    scene.add(this.stand);
  }

  /** You have a full cup, and nothing better to do with it than drink. */
  get full() {
    return this.gifts.carrying === "water";
  }

  /** Where all the coolers are now. */
  place(coolers: Cooler[]) {
    this.gadgets.splice(0, Infinity, ...coolers.map((cooler): Gadget => ({
      at: new THREE.Vector3(cooler.x - Math.sin(cooler.angle) * 0.12, 1.05, cooler.z - Math.cos(cooler.angle) * 0.12),
      size: 0.42, reach: 2.4, movable: true,
      word: () => (this.pouring !== null || this.drinking !== null ? null : this.full ? "Drink" : "Fill a cup"),
      use: () => (this.full ? this.drink() : this.pour(cooler)),
    })));
  }

  /** Made the first time you're thirsty. */
  private get kit() {
    if (this.parts) return this.parts;
    const { cast, scene, stand } = this;
    /** Out of sight until it's used. */
    const add = (key: string, make: () => THREE.BufferGeometry, parent: THREE.Object3D) => {
      const part = cast.add(key, make, parent);
      part.show(false);
      return part;
    };
    const hot = (key: string, make: () => THREE.BufferGeometry, parent: THREE.Object3D): Hot => {
      const cup = add(key, make, parent);
      return { cup, water: add("cupWater", surface, cup.node) };
    };
    return (this.parts = {
      filling: hot("cup", () => merge(cup()), stand),
      mine: hot("cupInPaw", () => merge([...cup(), ...pawRound()]), scene),
      stream: add("stream", () => piece(shapes.rod, { color: "#b5e2f2", gloss: 1, glow: 0.4 }, { at: [0, -0.5, 0], size: [0.006, 1, 0.006] }), stand),
      bubbles: [0, 1, 2, 3, 4].map(() => add("bubble", () => piece(shapes.bead, { color: "#ffffff", glow: 0.7, gloss: 1 }), stand)),
      wad: add("wad", () => piece(shapes.clump, { color: ["#cfd8d5", "#ffffff"], on: "leaves" }, { size: [0.045, 0.036, 0.04] }), scene),
    });
  }

  private pour({ x, z, angle }: Cooler) {
    this.stand.position.set(x, 0, z);
    this.stand.rotation.y = angle;
    this.gifts.carrying = null;
    this.pouring = 0;
    sounds.pour(POUR);
    sounds.glug();
  }

  drink() {
    this.gifts.carrying = null;
    this.drinking = 0;
  }

  animate(dt: number, camera: THREE.Camera, visible: boolean) {
    if (this.pouring === null && this.drinking === null && !this.litter) return;
    const { filling, mine, stream, bubbles, wad } = this.kit;
    const show = ({ cup, water }: Hot, on: boolean, full: number) => {
      cup.show(on);
      water.show(on && full > 0.02);
      water.node.position.y = level(full);
      water.node.scale.setScalar(0.76 + full * 0.24); // narrower further down
    };

    if (this.pouring !== null) {
      const t = (this.pouring += dt);
      const full = Math.min(1, Math.max(0, t - 0.15) / (POUR - 0.3));
      const over = smooth((t - POUR) / HAND);
      const running = t > 0.1 && t < POUR - 0.1;
      const node = filling.cup.node;
      // Off the tray and over to where you hold it.
      node.position.set(TAP.x, TAP.tray, TAP.z);
      node.rotation.set(0, 0, 0);
      if (over > 0) node.position.lerp(this.stand.worldToLocal(new THREE.Vector3(...HOLD).applyMatrix4(camera.matrixWorld)), over);
      const done = t >= POUR + HAND;
      show(filling, !done, full);
      stream.show(running);
      const down = TAP.y - TAP.tray - level(full);
      stream.node.position.set(TAP.x, TAP.y, TAP.z);
      stream.node.scale.set(1, down, 1);
      bubbles.forEach(({ node, show }, n) => {
        const up = t * 1.1 - n * 0.24;
        show(!done && up > 0 && up < 1);
        node.position.set(Math.sin(n * 2.2) * 0.07, 1.2 + up * 0.26, -0.152);
        node.scale.setScalar(0.014 + (n % 3) * 0.006);
      });
      if (done) {
        this.pouring = null;
        this.gifts.carrying = "water";
      }
    }

    if (this.drinking !== null) {
      const before = this.drinking / DRINK, t = (this.drinking += dt) / DRINK;
      if (GULPS.some((at) => before < at && t >= at)) sounds.gulp();
      const up = smooth(t / 0.22) * (1 - smooth((t - 0.8) / 0.2));
      const gulp = GULPS.reduce((sum, at) => sum + Math.max(0, 1 - Math.abs(t - at) / 0.07), 0);
      const empty = smooth((t - 0.25) / 0.5);
      const { node } = mine.cup;
      node.position.set(...HOLD).lerp(new THREE.Vector3(-0.012, -0.118 + gulp * 0.004, -0.17), up).applyMatrix4(camera.matrixWorld);
      node.quaternion.copy(camera.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(up * (0.35 + empty * 0.75), 0, 0)));
      const done = t >= 1;
      show(mine, visible && !done, 1 - empty);
      if (done) {
        // Crumpled, and over your shoulder is bad manners, so ahead of you.
        this.drinking = null;
        const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize();
        this.litter = { age: 0, at: new THREE.Vector3(...HOLD).applyMatrix4(camera.matrixWorld), by: ahead.multiplyScalar(1.7).setY(1.6) };
        sounds.crumple();
      }
    }

    if (this.litter) {
      const { at, by } = this.litter;
      const age = (this.litter.age += dt);
      const floor = groundAt(at.x, at.z) + 0.03;
      by.y -= 9.8 * dt;
      at.addScaledVector(by, Math.min(dt, 0.1));
      if (at.y < floor) {
        at.y = floor;
        by.set(by.x * 0.45, by.y < -1 ? -by.y * 0.3 : 0, by.z * 0.45);
      }
      wad.show(age < LITTER);
      wad.node.position.copy(at);
      wad.node.rotation.set(at.x * 9, 0, at.z * 9);
      wad.node.scale.setScalar(Math.max(0.001, Math.min(1, (LITTER - age) / 0.25)));
      if (age >= LITTER) this.litter = null;
    }
  }
}
