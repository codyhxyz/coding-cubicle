import * as THREE from "three";
import type { Activity, Mood } from "../bridge/types.ts";
import { chance, type Attention } from "./attention.ts";
import { armShape, bodyShape, FACE_GRID, FACES, faceShape, headShape, lookOf, paintFace, tailShape, type Face } from "./animals.ts";
import { Gaze } from "./gaze.ts";
import { chair, DESK_TOP } from "./office.ts";
import { both, merge, piece, picture, shapes, solid, type Cast, type Part, type Vec } from "./kit.ts";
import { PUFF } from "./poof.ts";

/**
 * One villager at their desk. Shape says who they are and never changes;
 * pose says what they're doing and is only ever driven by a real signal.
 * They mind their own work until you're near or talk to them; see gaze.ts.
 * They never walk. Whoever has to be somewhere else goes up in a poof here and comes out of one there.
 */

/** In the chair. See office.ts for the desk's frame: they face +z. */
export const SEAT: Vec = [0.4, 0.2, 0];
/** Top of the head, where the goal floats. */
export const TALL = 2.12;
const JOB: Vec = [0.52, DESK_TOP, 0.98];
const PARCEL: Vec = [1.02, 0, -0.12];
/** All of it, from the floor up, with room to miss it by a little. */
export const PRESENT = new THREE.Box3(new THREE.Vector3(-0.32, 0, -0.3), new THREE.Vector3(0.32, 0.62, 0.3));
/** Seconds the lid is in the air, how high it goes, and how far in front of the box it lands. */
const FLIGHT = 0.55, TOSS = 0.7, LANDS = 0.6;
const MOST_HELPERS = 6;

const { ball, bead, block, box, cone, ring, rod } = shapes;
const WOOD = "#a8703f", STEEL = "#97a1b3", BRASS = "#d9a441", PAPER = "#fdfaf0";

/** How high the box with their finished work is, without its lid. */
const LID = 0.3;

const PROPS = {
  hammer: () => merge([
    piece(rod, { color: WOOD }, { at: [0, 0, 0.2], size: [0.028, 0.5, 0.028], turn: [Math.PI / 2, 0, 0] }),
    piece(block, { color: STEEL, gloss: 0.8 }, { at: [0, -0.02, 0.44], size: [0.12, 0.27, 0.12] }),
  ]),
  /** A little machine that grows on the desk while they build. */
  job: () => merge([
    piece(block, { color: "#d9854a", on: "wood" }, { at: [0, 0.09, 0], size: [0.42, 0.18, 0.4] }),
    piece(block, { color: "#4f8fc0" }, { at: [-0.05, 0.26, 0.02], size: [0.24, 0.16, 0.24], turn: [0, 0.4, 0] }),
    piece(rod, { color: BRASS, gloss: 0.8 }, { at: [0.12, 0.24, 0.1], size: [0.07, 0.12, 0.07] }),
  ]),
  book: () => merge(both((s) => [
    piece(box, { color: "#b8443a" }, { at: [0.15 * s, 0, -0.02], size: [0.3, 0.38, 0.02], turn: [0, -0.32 * s, 0] }),
    piece(box, { color: PAPER, on: "stripes", tile: [1, 2] }, { at: [0.14 * s, 0, 0.005], size: [0.26, 0.34, 0.03], turn: [0, -0.32 * s, 0] }),
  ])),
  spyglass: () => merge([
    piece(rod, { color: BRASS, gloss: 0.9 }, { at: [0, 0, 0.09], size: [0.055, 0.2, 0.055], turn: [Math.PI / 2, 0, 0] }),
    piece(rod, { color: "#7a4a2c", on: "wood" }, { at: [0, 0, 0.3], size: [0.075, 0.26, 0.075], turn: [Math.PI / 2, 0, 0] }),
    piece(rod, { color: BRASS, gloss: 0.9 }, { at: [0, 0, 0.45], size: [0.095, 0.06, 0.095], turn: [Math.PI / 2, 0, 0] }),
    piece(rod, { color: "#bfe4f2", glow: 0.5 }, { at: [0, 0, 0.482], size: [0.075, 0.01, 0.075], turn: [Math.PI / 2, 0, 0] }),
  ]),
  megaphone: () => merge([
    piece(new THREE.CylinderGeometry(0.2, 0.06, 0.4, 12, 1, true), { color: "#f5f0e4" }, { at: [0, 0, 0.24], turn: [Math.PI / 2, 0, 0] }),
    piece(new THREE.CylinderGeometry(0.06, 0.195, 0.4, 12, 1, true).scale(-1, 1, 1), { color: "#b8443a" }, { at: [0, 0, 0.24], turn: [-Math.PI / 2, 0, 0] }),
    piece(ring, { color: "#d5523f" }, { at: [0, 0, 0.43], size: [0.195, 0.195, 0.09] }),
  ]),
  letter: () => merge([
    piece(block, { color: PAPER }, { at: [0, 0.12, 0], size: [0.56, 0.38, 0.04] }),
    ...both((s) => piece(box, { color: "#cfc6b2" }, { at: [0.135 * s, 0.18, 0.022], size: [0.33, 0.018, 0.006], turn: [0, 0, 0.62 * s] })),
    piece(ball, { color: "#dc3a55", gloss: 0.6 }, { at: [0, 0.1, 0.025], size: [0.06, 0.06, 0.03] }),
  ]),
  /** A stop sign: nothing moves until you approve. */
  paddle: () => merge([
    piece(rod, { color: WOOD }, { at: [0, 0.12, 0], size: [0.026, 0.5, 0.026] }),
    piece(new THREE.CylinderGeometry(1, 1, 1, 8).rotateY(Math.PI / 8), { color: "#ffffff" }, { at: [0, 0.6, 0], size: [0.36, 0.05, 0.36], turn: [Math.PI / 2, 0, 0] }),
    piece(new THREE.CylinderGeometry(1, 1, 1, 8).rotateY(Math.PI / 8), { color: "#cf2f49", glow: 0.35 }, { at: [0, 0.6, 0], size: [0.32, 0.07, 0.32], turn: [Math.PI / 2, 0, 0] }),
    piece(block, { color: "#ffffff", glow: 0.5 }, { at: [0, 0.67, 0], size: [0.08, 0.24, 0.1] }),
    piece(block, { color: "#ffffff", glow: 0.5 }, { at: [0, 0.47, 0], size: [0.08, 0.075, 0.1] }),
  ]),
  /** What they've finished, wrapped up for you. */
  parcel: () => merge([
    piece(block, { color: ["#cf9a5c", "#eec48a"] }, { at: [0, LID / 2, 0], size: [0.48, LID, 0.42] }),
    piece(box, { color: "#5a3d22" }, { at: [0, LID + 0.001, 0], size: [0.43, 0.004, 0.37] }),
    piece(box, { color: "#1aa595", gloss: 0.4 }, { at: [0, LID / 2 - 0.004, 0], size: [0.1, LID - 0.008, 0.435] }),
    piece(box, { color: "#1aa595", gloss: 0.4 }, { at: [0, LID / 2 - 0.004, 0], size: [0.495, LID - 0.008, 0.09] }),
  ]),
  lid: () => merge([
    piece(block, { color: ["#d9a668", "#f3cd97"] }, { at: [0, 0.05, 0], size: [0.52, 0.1, 0.46] }),
    piece(box, { color: "#1aa595", gloss: 0.4 }, { at: [0, 0.05, 0], size: [0.1, 0.112, 0.472] }),
    piece(box, { color: "#1aa595", gloss: 0.4 }, { at: [0, 0.05, 0], size: [0.532, 0.112, 0.09] }),
    ...both((s) => piece(ring, { color: "#4fc4b5", gloss: 0.4 }, { at: [0.09 * s, 0.16, 0], size: [0.09, 0.06, 0.12], turn: [0, 0, 0.5 * s] })),
  ]),
} satisfies Record<string, () => THREE.BufferGeometry>;
type Prop = keyof typeof PROPS;

const HAT = () => merge([
  piece(cone, { color: "#e4572e", on: "stripes", tile: [1, 2] }, { at: [0, 0.16, 0], size: [0.13, 0.34, 0.13] }),
  piece(ball, { color: "#ffd84d", on: "fur" }, { at: [0, 0.34, 0], size: 0.05 }),
]);
const FOG = () => piece(ball, { color: ["#8f8d9d", "#c6c4d0"], glow: 0.15 });
const ZED = () => merge([
  piece(box, { color: "#5b678f", glow: 0.5 }, { at: [0, 0.4, 0], size: [1, 0.2, 0.2] }),
  piece(box, { color: "#5b678f", glow: 0.5 }, { at: [0, -0.4, 0], size: [1, 0.2, 0.2] }),
  piece(box, { color: "#5b678f", glow: 0.5 }, { size: [0.2, 1, 0.2], turn: [0, 0, -0.75] }),
]);
const SPARK = () => piece(new THREE.OctahedronGeometry(1), { color: "#ffd95a", glow: 1 });
const CHICK = () => merge([
  piece(ball, { color: ["#f1c33f", "#ffe37a"], on: "fur" }, { at: [0, 0.16, 0], size: [0.17, 0.15, 0.18] }),
  piece(ball, { color: "#ffe37a", on: "fur" }, { at: [0, 0.37, 0.05], size: [0.13, 0.12, 0.125] }),
  piece(cone, { color: "#ef8b2c" }, { at: [0, 0.35, 0.19], size: [0.035, 0.09, 0.035], turn: [Math.PI / 2, 0, 0] }),
  ...both((s) => [
    piece(bead, { color: "#23202e" }, { at: [0.06 * s, 0.4, 0.152], size: [0.017, 0.024, 0.014] }),
    piece(ball, { color: "#f1c33f", on: "fur" }, { at: [0.165 * s, 0.17, -0.01], size: [0.04, 0.09, 0.11] }),
    piece(bead, { color: "#ef8b2c" }, { at: [0.07 * s, 0.015, 0.05], size: [0.045, 0.018, 0.07] }),
  ]),
]);

/** Somewhere to stand on the floor, or above it. */
export type Stand = { x: number; y: number; z: number; angle: number };
/** Seconds to disappear, and to be all there again. */
const OUT = 0.16, IN = 0.38;
/** A little too big before they settle. */
const swell = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Joint angles in radians. Right and left are the villager's own. */
type Pose = { turn: number; lean: number; head: Vec; right: Vec; left: Vec; tail: number; face: Face };

/** Once every few seconds, but never on the beat. */
const blinks = (t: number) => {
  const turn = Math.floor(t / 4.3), since = t - turn * 4.3 - chance(turn, 7) * 4.1;
  return since > 0 && since < 0.15;
};

/** What someone does when they're turned to you: just look at you, listen, think of what to say, say it, or nod because they got it. */
export type Manner = "attending" | "listening" | "thinking" | "saying" | "nodding";

export class Villager {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly chair: Part;
  private readonly head = new THREE.Group();
  private readonly right = new THREE.Group();
  private readonly left = new THREE.Group();
  private readonly tail = new THREE.Group();
  private readonly parts: Part[] = [];
  private readonly props: Record<Prop, Part>;
  private readonly puffs: Part[];
  private readonly fog: Part[];
  private readonly zeds: Part[];
  private readonly sparks: Part[];
  private readonly chicks: Part[];
  private readonly face: THREE.ShaderMaterial;
  private mood: Mood = "unknown";
  private activity: Activity = "think";
  private helpers = 0;
  private engaged = false;
  /** There's a party on. */
  private dancing = false;
  /** Something nice, for a few seconds. */
  private treat: { how: "cheer" | "stretch"; left: number } | null = null;
  /** How far off the lid of what they left for you is, from 0 to 1, or null while it's wrapped. The box stays until the office says you've looked. */
  private unwrapped: number | null = null;
  private hat: Part | null = null;
  /** You've fired them, and any moment now they'll be gone. */
  doomed = false;
  /** You're moving their desk, with them at it. */
  carried = false;
  private readonly phase: number;
  private readonly gaze = new Gaze();
  /** How far down a nod has their head now. */
  private nod = 0;
  /** How far their head is turned to you, past where the chair has them. */
  private glance = 0;
  private readonly toYou = new THREE.Vector3();
  /** Where they are and where they should be. Null is their chair. */
  private at: Stand | null = null;
  private bound: Stand | null = null;
  private leaving = false;
  /** How much of them there is, from 0 to 1. */
  private here = 1;

  /** `poof` is called with the middle of them, wherever they come or go. */
  constructor(private readonly cast: Cast, readonly look: number, trim: string, manager: boolean, private readonly poof: (at: THREE.Vector3) => void) {
    this.phase = look * 1.7;
    const who = lookOf(look);
    const put = (key: string, make: () => THREE.BufferGeometry, parent: THREE.Object3D, at: Vec = [0, 0, 0], turn: Vec = [0, 0, 0]) => {
      const part = cast.add(key, make, parent);
      part.node.position.set(...at);
      part.node.rotation.set(...turn);
      this.parts.push(part);
      return part;
    };
    this.root.add(this.body);
    this.chair = put(`chair${trim}${manager}`, () => chair(trim, manager), this.root, [SEAT[0], 0, SEAT[2]]);
    this.body.add(this.head, this.right, this.left, this.tail);
    this.head.position.y = 1.1;
    this.right.position.set(-0.23, 0.63, 0.03);
    this.left.position.set(0.23, 0.63, 0.03);
    this.tail.position.set(0, 0.24, -0.27);
    put(`body${look}`, () => bodyShape(who), this.body);
    put(`head${look}`, () => headShape(who), this.head);
    put(`arm${look}`, () => armShape(who), this.right);
    put(`arm${look}`, () => armShape(who), this.left);
    const tail = tailShape(who);
    if (tail) put(`tail${look}`, () => tail, this.tail);

    this.face = picture(paintFace(who), { frames: FACE_GRID });
    this.head.add(new THREE.Mesh(faceShape(who), this.face));

    const prop = (name: Prop, parent: THREE.Object3D, at: Vec, turn?: Vec) => put(name, PROPS[name], parent, at, turn);
    this.props = {
      hammer: prop("hammer", this.right, [0, -0.39, 0], [0.75, 0, 0]),
      job: prop("job", this.root, JOB, [0, 0.3, 0]),
      book: prop("book", this.body, [0, 0.62, 0.42], [-0.75, 0, 0]),
      spyglass: prop("spyglass", this.head, [-0.17, 0.05, 0.42]),
      megaphone: prop("megaphone", this.head, [0, -0.2, 0.44], [-0.12, 0, 0]),
      letter: prop("letter", this.right, [0, -0.42, 0.02], [0, 0, Math.PI]),
      paddle: prop("paddle", this.right, [0, -0.4, 0.04], [0, 0, Math.PI]),
      parcel: prop("parcel", this.root, PARCEL, [0, -0.3, 0]),
      lid: prop("lid", this.root, PARCEL),
    };
    const several = (n: number, key: string, make: () => THREE.BufferGeometry) => Array.from({ length: n }, () => put(key, make, this.root));
    this.puffs = several(3, "puff", PUFF);
    this.fog = several(7, "fog", FOG);
    this.zeds = several(3, "zed", ZED);
    this.sparks = several(4, "spark", SPARK);
    this.chicks = several(MOST_HELPERS, "chick", CHICK);
    this.chicks.forEach((chick, n) => {
      chick.node.position.set(0.86 + (n % 3) * 0.34, 0, -0.5 - Math.floor(n / 3) * 0.36);
      chick.node.rotation.y = -0.6 - (n % 3) * 0.2;
    });
  }

  /** Where their helpers are. */
  get brood() {
    return this.chicks.slice(0, this.helpers).map(({ node }) => node.getWorldPosition(new THREE.Vector3()));
  }

  set(mood: Mood, activity: Activity, helpers: number) {
    Object.assign(this, { mood, activity, helpers });
    if (mood !== "finished") this.unwrapped = null;
    this.dress();
  }

  /** What stands by their chair when they've finished something, until you've opened it. */
  get present() {
    return this.mood === "finished" && this.unwrapped === null && !this.leaving ? this.props.parcel.node : null;
  }
  /** They've been looking forward to this. */
  open() {
    this.unwrapped = 0;
    this.enjoy("cheer", 3);
  }
  wrap() {
    this.unwrapped = null;
  }

  /** Be there, or with null, back in their chair. */
  go(to: Stand | null) {
    if (to === this.bound) return;
    this.bound = to;
    this.dress();
  }

  /** Come out of nowhere, instead of having been here all along. */
  appear() {
    this.here = 0;
    this.burst();
  }

  /** Go for good. Everything of theirs goes at once, and they're `gone` when the poof has covered them. */
  vanish() {
    this.leaving = true;
    this.chair.show(false);
    this.dress();
  }
  /** Not in their chair, or not for long. */
  get away() {
    return this.at !== null || this.bound !== null || this.here < 1;
  }
  get gone() {
    return this.leaving && this.here === 0;
  }

  carry(carried: boolean) {
    if (carried === this.carried) return;
    this.carried = carried;
    this.dress();
  }

  /** A hat on, and off you go. */
  dance(on: boolean) {
    if (on === this.dancing) return;
    this.dancing = on;
    if (on && !this.hat) {
      this.hat = this.cast.add("hat", HAT, this.head);
      this.hat.node.position.set(0.05, 0.435, 0);
      this.hat.node.rotation.z = -0.16;
      this.parts.push(this.hat);
    }
    this.hat!.show(on);
    this.dress();
  }

  enjoy(how: "cheer" | "stretch", seconds: number) {
    this.treat = { how, left: seconds };
    this.dress();
  }

  /** What they hold. Tools go down while they talk to you, and stay behind when they go somewhere. */
  private dress() {
    const seated = !this.at && !this.bound && !this.leaving;
    const busy = seated && !this.engaged && !this.carried && !this.dancing && !this.treat;
    const doing = (which: Activity) => this.mood === "working" && this.activity === which;
    this.props.hammer.show(doing("build") && busy);
    this.props.job.show(doing("build") && !this.leaving);
    this.props.book.show(doing("read") && busy);
    this.props.spyglass.show(doing("browse") && busy);
    this.props.megaphone.show(doing("delegate") && busy);
    this.props.letter.show(this.mood === "asking" && seated);
    this.props.paddle.show(this.mood === "blocked" && seated);
    for (const part of [this.props.parcel, this.props.lid]) part.show(this.mood === "finished" && !this.leaving);
    const show = (parts: Part[], visible: boolean) => parts.forEach((part) => part.show(visible));
    show(this.puffs, doing("think") && busy);
    show(this.sparks, doing("build") && busy);
    show(this.zeds, this.mood === "resting" && busy);
    show(this.fog, this.mood === "unknown" && seated);
    this.chicks.forEach((chick, n) => chick.show(n < this.helpers && !this.leaving));
  }

  private burst() {
    this.root.updateWorldMatrix(true, false);
    this.poof(this.root.localToWorld(this.spot().add(new THREE.Vector3(0, 0.75, 0))));
  }

  /** Where they stand or sit, from their desk. */
  private spot() {
    return this.at ? this.root.worldToLocal(new THREE.Vector3(this.at.x, this.at.y, this.at.z)) : new THREE.Vector3(...SEAT);
  }

  /** A step of being gone from one place, or of being back in another. */
  private travel(dt: number) {
    const off = this.leaving || this.bound !== this.at;
    if (off && this.here === 1) this.burst();
    this.here = THREE.MathUtils.clamp(this.here + (off ? -dt / OUT : dt / IN), 0, 1);
    if (!off || this.leaving || this.here > 0) return;
    this.at = this.bound;
    this.gaze.face(this.ahead);
    this.dress();
    this.burst();
  }

  /** The way they face when they aren't turned to anyone. */
  private get ahead() {
    return this.at ? wrapAngle(this.at.angle - this.root.rotation.y) : 0;
  }

  /** `you` is where your eyes are. `manner` is for when they're turned to you, and null when they aren't. */
  animate(seconds: number, dt: number, you: THREE.Vector3, manner: Manner | null, attention?: Attention) {
    const engaged = manner !== null;
    if (engaged !== this.engaged) {
      this.engaged = engaged;
      this.dress();
    }
    this.travel(dt);
    if (this.treat && (this.treat.left -= dt) <= 0) {
      this.treat = null;
      this.dress();
    }
    const t = seconds + this.phase;
    this.body.position.copy(this.spot());
    this.body.scale.setScalar(Math.max(0.001, swell(this.here)));
    this.root.worldToLocal(this.toYou.copy(you)).sub(this.body.position);
    const facing = Math.atan2(this.toYou.x, this.toYou.z);
    // You being there is no reason to stop having fun. You saying something is.
    const fun = !this.at && (this.treat !== null || this.dancing) && (!manner || manner === "attending");
    const riding = this.carried && !this.at;
    const pose = this.doomed ? this.dreading(t, facing) : riding ? this.riding(t) : fun ? this.having(t, manner && this.treat ? facing : 0) : manner ? this.talking(t, facing, manner) : this.at ? this.speaking(t) : this.pose(t);
    if (this.dancing && fun) this.body.position.y += Math.abs(Math.sin(t * 5.2)) * 0.09;

    const k = 1 - Math.exp(-dt * 9);
    const ease = (euler: THREE.Euler, [x, y, z]: Vec) => euler.set(euler.x + (x - euler.x) * k, euler.y + (y - euler.y) * k, euler.z + (z - euler.z) * k);
    const { chair, head } = this.doomed || (manner && !riding && !(fun && !this.treat)) ? this.gaze.follow(pose.turn, dt) : this.gaze.settle(pose.turn, dt, fun ? 14 : undefined);
    ease(this.body.rotation, [pose.lean, chair, 0]);
    this.body.rotation.y = chair;
    // A nod comes on top. Eased along with the rest, a quick one would hardly show.
    this.head.rotation.x -= this.nod;
    this.head.rotation.y -= this.glance;
    ease(this.head.rotation, pose.head);
    this.glance = head;
    this.head.rotation.y += head;
    const heard = manner === "listening" && attention ? attention.nod(this.look) : null;
    this.nod = heard ? heard.down : this.nod * Math.exp(-dt * 10);
    this.head.rotation.x += this.nod;
    ease(this.right.rotation, pose.right);
    ease(this.left.rotation, pose.left);
    if (this.doomed) this.body.position.x += Math.sin(t * 75) * 0.014;
    if (!this.at) this.chair.node.rotation.y = this.body.rotation.y;
    this.tail.rotation.z = pose.tail;
    const frame = FACES.indexOf(heard?.shut ? "blink" : pose.face);
    // The picture's first row is at the top, but its coordinates start at the bottom.
    (this.face.uniforms.frame!.value as THREE.Vector2).set(frame % FACE_GRID[0], FACE_GRID[1] - 1 - Math.floor(frame / FACE_GRID[0]));

    this.puffs.forEach(({ node }, n) => {
      const swell = 1 + Math.sin(t * 2.2 - n * 0.9) * 0.14;
      node.position.set(SEAT[0] + 0.42 + n * 0.17, 1.72 + n * 0.2, 0);
      node.scale.setScalar([0.05, 0.085, 0.15][n]! * swell);
    });
    this.fog.forEach(({ node }, n) => {
      const a = t * 0.35 + (n / 7) * Math.PI * 2;
      const swell = 0.34 + (n % 3) * 0.05 + Math.sin(t + n) * 0.03;
      node.position.set(SEAT[0] + Math.sin(a) * 0.45, 0.5 + (n % 3) * 0.3, SEAT[2] + Math.cos(a) * 0.45);
      node.scale.set(swell * 1.15, swell * 0.8, swell * 1.15);
    });
    this.zeds.forEach(({ node }, n) => {
      const rise = (t * 0.22 + n / 3) % 1;
      node.position.set(SEAT[0] + 0.4 + rise * 0.25, 1.5 + rise * 0.6, SEAT[2]);
      node.rotation.y = Math.PI;
      node.scale.setScalar(0.12 * Math.sin(rise * Math.PI) * (0.6 + rise * 0.6));
    });
    if (this.unwrapped !== null) this.unwrapped = Math.min(1, this.unwrapped + dt / FLIGHT);
    const off = this.unwrapped ?? 0;
    this.props.lid.node.position.set(PARCEL[0], LID * (1 - off) + Math.sin(off * Math.PI) * TOSS, PARCEL[2] - off * LANDS);
    this.props.lid.node.rotation.set(-off * Math.PI * 2, off * 0.5 - 0.3, 0);
    const sinceHit = (t * 1.2) % 1;
    this.sparks.forEach(({ node }, n) => {
      const a = n * 1.7 + 0.4;
      node.position.set(JOB[0] + Math.sin(a) * sinceHit * 0.4, JOB[1] + 0.42 + sinceHit * 0.4 - sinceHit * sinceHit * 0.5, JOB[2] + Math.cos(a) * sinceHit * 0.3);
      node.scale.setScalar(0.045 * Math.max(0, 1 - sinceHit * 2.2));
    });
    this.chicks.forEach(({ node }, n) => (node.position.y = Math.abs(Math.sin(t * 3 + n * 1.3)) * 0.06));
  }

  private rest(t: number): Pose {
    return { turn: 0, lean: 0, head: [0, 0, 0], right: [-0.35, 0, -0.12], left: [-0.35, 0, 0.12], tail: Math.sin(t * 1.5) * 0.12, face: blinks(t) ? "blink" : "open" };
  }

  /** Turned round in the chair, with their full attention. */
  private talking(t: number, facing: number, manner: Manner): Pose {
    const p: Pose = { ...this.rest(t), turn: facing, head: [-0.05, 0, 0.05], tail: Math.sin(t * 4) * 0.25 };
    // Face to face, a head that sways by itself is unnerving. It rests, and what you say moves it; see attention.ts.
    if (manner === "listening") return { ...p, lean: 0.1, head: [-0.05, 0, 0.12], tail: Math.sin(t * 1.5) * 0.12 };
    if (manner === "thinking") {
      const pondering = { ...p, turn: facing + 0.12, head: [-0.17, 0.22, 0.12] satisfies Vec };
      return this.mood === "asking" || this.mood === "blocked" ? pondering : { ...pondering, right: [-2, 0, 0.42] }; // a paw to their chin, unless there's something in it
    }
    if (manner === "nodding") return { ...p, head: [Math.max(0, Math.sin(t * 11)) * 0.3 - 0.04, 0, 0], face: "happy" };
    if (manner === "saying") {
      const beat = Math.sin(t * 5.2) * 0.5 + Math.sin(t * 3.1) * 0.5;
      return { ...p, lean: 0.05, head: [beat * 0.08 - 0.05, 0, 0.05], right: [-1.15 - beat * 0.3, 0, -0.4], face: Math.sin(t * 11) > 0 ? "happy" : "open" };
    }
    if (this.mood === "asking") return { ...p, face: p.face === "blink" ? "blink" : "asking", right: [-1.25, 0, -0.5] };
    if (this.mood === "blocked") return { ...p, face: p.face === "blink" ? "blink" : "asking", right: [0, 0, -2.8] };
    if (this.mood === "finished") return { ...p, face: "happy" };
    return this.mood === "unknown" ? { ...p, face: "blank" } : p;
  }

  /** At the microphone: to everyone, with both paws. */
  private speaking(t: number): Pose {
    const beat = Math.sin(t * 5.2) * 0.5 + Math.sin(t * 3.1) * 0.5;
    return {
      ...this.rest(t), turn: this.ahead + Math.sin(t * 0.7) * 0.35, lean: 0.05,
      head: [-0.06 + beat * 0.07, 0, Math.sin(t * 1.9) * 0.05], right: [-1.1 - beat * 0.35, 0, -0.45], left: [-1.1 + beat * 0.35, 0, 0.45],
      face: blinks(t) ? "blink" : Math.sin(t * 11) > 0 ? "happy" : "open",
    };
  }

  private pose(t: number): Pose {
    const p = this.rest(t);
    if (this.mood === "working") {
      if (this.activity === "build") {
        // One swing per spark, slow up and fast down.
        const beat = (t * 1.2) % 1;
        const raised = beat < 0.7 ? Math.sin((beat / 0.7) * Math.PI * 0.5) : Math.cos(((beat - 0.7) / 0.3) * Math.PI * 0.5);
        return { ...p, turn: 0.15, lean: 0.12 - raised * 0.08, head: [0.16, 0, 0], right: [-0.95 - raised * 0.95, 0, -0.1], left: [-0.95, 0, -0.1] };
      }
      if (this.activity === "read") return { ...p, turn: 1.35, head: [0.3, Math.sin(t * 0.9) * 0.15, 0], right: [-1.15, 0, 0.18], left: [-1.15, 0, -0.18] };
      if (this.activity === "browse") return { ...p, turn: -0.75 + Math.sin(t * 0.4) * 0.25, head: [-0.02, 0, 0.05], right: [-2.05, 0, 0.12], left: [-1.2, 0, -0.3] };
      if (this.activity === "delegate") return { ...p, turn: 2.15, lean: 0.06, head: [0.22 + Math.sin(t * 4) * 0.03, 0, 0], right: [-1.75, 0, 0.5], left: [-1.1 + Math.sin(t * 2) * 0.25, 0, 0.5] };
      return { ...p, turn: -0.3, head: [-0.16, 0.2, 0.14 + Math.sin(t * 0.7) * 0.05], right: [-2.0, 0, 0.42], left: [-0.6, 0, 0] };
    }
    // One raised hand is enough to find them by.
    if (this.mood === "asking") return { ...p, turn: -0.3, right: [0, 0, -2.75 + Math.sin(t * 1.6) * 0.1] };
    if (this.mood === "blocked") return { ...p, turn: -0.3, right: [0, 0, -2.85] };
    if (this.mood === "finished") return { ...p, turn: -0.3, head: [-0.05, 0, 0.08], face: "happy" };
    if (this.mood === "resting") return { ...p, lean: 0.16, head: [0.42 + Math.sin(t * 0.9) * 0.03, 0, 0.16], face: "asleep" };
    return this.mood === "reading" ? p : { ...p, face: "blank" };
  }

  /** Paws up, and enjoying it. */
  private riding(t: number): Pose {
    return { ...this.rest(t), lean: -0.06, head: [-0.1, 0, Math.sin(t * 5) * 0.08], right: [0, 0, -2.5 + Math.sin(t * 9) * 0.18], left: [0, 0, 2.5 + Math.sin(t * 8) * 0.18], tail: Math.sin(t * 9) * 0.3, face: "happy" };
  }

  /** Fun, and at whoever brought it. Whoever needs you keeps their hand up, or you'd never know. */
  private having(t: number, turn: number): Pose {
    const p: Pose = { ...this.rest(t), turn, face: "happy", tail: Math.sin(t * 9) * 0.3 };
    if (this.mood === "asking" || this.mood === "blocked") return { ...this.pose(t), left: [0, 0, 0.6 + Math.sin(t * 5.2) * 0.4], tail: p.tail };
    if (this.treat?.how === "stretch") return { ...p, face: "asleep", lean: -0.12, head: [-0.25, 0, Math.sin(t * 1.4) * 0.22], right: [0, 0, -2.95], left: [0, 0, 2.95] };
    if (this.treat) return { ...this.riding(t), turn };
    const beat = Math.sin(t * 5.2);
    return [
      { ...p, turn: beat * 0.5, head: [0, 0, beat * 0.2] as Vec, right: [0, 0, -2.2 - beat * 0.6] as Vec, left: [0, 0, 2.2 - beat * 0.6] as Vec },
      { ...p, turn: Math.sin(t * 2.6) * 0.9, lean: 0.08, head: [beat * 0.15, 0, 0] as Vec, right: [-1.5 + beat * 0.7, 0, -0.2] as Vec, left: [-1.5 - beat * 0.7, 0, 0.2] as Vec },
      { ...p, turn: 0.3 + Math.sin(t * 1.3) * 0.4, head: [0, beat * 0.3, 0.1] as Vec, right: [0, 0, beat > 0 ? -2.7 : -0.5] as Vec, left: [0, 0, beat > 0 ? 0.5 : 2.7] as Vec },
    ][this.look % 3]!;
  }

  /** They know. */
  private dreading(t: number, facing: number): Pose {
    return { ...this.rest(t), turn: facing, head: [-0.12, Math.sin(t * 9) * 0.25, 0], right: [0, 0, -2.6 + Math.sin(t * 21) * 0.3], left: [0, 0, 2.6 + Math.sin(t * 24) * 0.3], tail: Math.sin(t * 30) * 0.4, face: "asking" };
  }

  /** Nothing goes with them but the chair. */
  strap() {
    const theirs = new Set<THREE.Object3D>([this.body, this.head, this.right, this.left, this.tail]);
    const held = new Set(Object.values(this.props));
    for (const part of this.parts) part.show(part === this.chair || (!held.has(part) && theirs.has(part.node.parent!)));
  }

  /** On the way up, in the chair. `squash` is the moment before, from 0 to 1. */
  fly(t: number, height: number, squash: number) {
    const flat = height ? 1 + Math.min(0.25, height * 0.3) : 1 - squash * 0.22;
    const spin = height * 2.6;
    const shake = height ? 0 : Math.sin(t * 90) * 0.03;
    this.body.position.set(SEAT[0] + shake, SEAT[1] + height, SEAT[2]);
    this.body.scale.y = flat;
    this.chair.node.position.set(SEAT[0] + shake, height, SEAT[2]);
    this.right.rotation.set(0, 0, -2.6 + Math.sin(t * 40) * 0.5);
    this.left.rotation.set(0, 0, 2.6 + Math.sin(t * 46) * 0.5);
    this.body.rotation.y += (spin - this.spun);
    this.chair.node.rotation.y = this.body.rotation.y;
    this.spun = spin;
  }
  private spun = 0;

  leave() {
    for (const part of this.parts) part.remove();
    this.root.removeFromParent();
    this.face.uniforms.map!.value.dispose();
    this.face.dispose();
  }
}

/** Head and shoulders, for their card. */
export function bust(look: number) {
  const who = lookOf(look);
  const face = picture(paintFace(who), { frames: FACE_GRID });
  (face.uniforms.frame!.value as THREE.Vector2).set(0, FACE_GRID[1] - 1);
  const head = new THREE.Group();
  head.position.y = 1.1;
  head.add(new THREE.Mesh(headShape(who), solid), new THREE.Mesh(faceShape(who), face));
  return new THREE.Group().add(new THREE.Mesh(bodyShape(who), solid), head);
}
