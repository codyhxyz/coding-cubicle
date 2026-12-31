import * as THREE from "three";
import { merge, piece, shapes, snap, solid, type Vec } from "./kit.ts";
import type { Grip } from "./furniture.ts";
import type { Gesture } from "./reactions.ts";

/**
 * Your own paws, for the moment they're making a gesture. Drawn over the room from a camera of their own,
 * so they never sink into a desk.
 *
 * A hand's own frame: fingers up +y, palm away from you at -z, and on the right hand the thumb at -x.
 * The left one is the same hand in a mirror.
 */

const { ball, capsule, rod } = shapes;
const FUR = "#d3a46f", DIGIT = "#deb380";
const FOV = 50;
/** Metres. How far off you hold them. */
const REACH = 0.62;
const IN = 0.24, OUT = 0.22;

const palm = () => merge([
  piece(ball, { color: FUR, on: "fur" }, { at: [0, 0.055, 0], size: [0.056, 0.062, 0.031] }),
  piece(ball, { color: FUR, on: "fur" }, { at: [0, 0.012, 0], size: [0.04, 0.04, 0.03] }),
]);
const sleeve = () => merge([
  piece(rod, { color: "#e9efec", on: "weave", tile: 2 }, { at: [0, -0.034, 0], size: [0.058, 0.026, 0.052] }),
  piece(capsule, { color: ["#3f5a78", "#5f7f9f"], on: "weave", tile: 2 }, { at: [0, -0.31, 0], size: [0.052, 0.19, 0.046] }),
]);
const bone = (length: number, thick: number) => () => piece(new THREE.CapsuleGeometry(thick, length, 5, 12), { color: DIGIT, on: "fur" }, { at: [0, length / 2, 0] });

/** 0 is straight, 1 is all the way into the palm. */
type Fist = {
  fingers: [index: number, middle: number, ring: number];
  spread?: number;
  /** How far the thumb stands off the hand, in radians, how far it's folded over the palm, and how far its tip straightens out again. */
  thumb: [out: number, fold: number, hook?: number];
};
/** `elbowTo` is which way the arm goes from the wrist, if it isn't straight on from the hand. */
type Hold = Fist & { at: Vec; fingersTo: Vec; palmTo: Vec; elbowTo?: Vec };
/** `both` hands, and how many metres to each side they need. */
type Move = { seconds: number; both?: number; hold: Hold | ((t: number) => Hold); act: (t: number, hand: THREE.Object3D) => void };

const FIST: Fist["fingers"] = [1, 1, 1];
const OPEN: Fist["fingers"] = [0.04, 0, 0.04];
/** A few quick pushes that die down. */
const pulse = (t: number, times: number) => Math.max(0, Math.sin(t * Math.PI * 2 * times)) * (1 - t * 0.45);

/** Positions are from the middle of the bottom edge of what you can see. */
const MOVES: Record<Gesture, Move> = {
  up: {
    seconds: 1.15,
    hold: { fingers: FIST, thumb: [1.5, 0], at: [0.07, 0.2, 0], fingersTo: [-0.86, 0.1, -0.5], palmTo: [-0.5, 0, 0.86] },
    act: (t, hand) => { hand.position.y += pulse(t, 2) * 0.035; hand.rotateX(-pulse(t, 2) * 0.12); },
  },
  down: {
    seconds: 1.15,
    hold: { fingers: FIST, thumb: [1.5, 0], at: [0.07, 0.27, 0], fingersTo: [-0.86, 0.1, -0.5], palmTo: [0.5, 0, -0.86] },
    act: (t, hand) => { hand.position.y -= pulse(t, 2) * 0.045; },
  },
  clap: {
    seconds: 1.3, both: 0.17,
    hold: { fingers: OPEN, thumb: [0.5, 0], at: [0.035, 0.17, 0], fingersTo: [-0.12, 0.86, -0.5], palmTo: [-1, 0, 0.1] },
    act: (t, hand) => { hand.position.x += Math.abs(Math.cos(t * Math.PI * 4.5)) * 0.085; },
  },
  point: {
    seconds: 1.1,
    hold: { fingers: [0, 1, 1], thumb: [0.2, 1.1], at: [0.1, 0.17, 0], fingersTo: [-0.5, 0.55, -0.65], palmTo: [-0.5, -0.8, -0.3] },
    act: (t, hand) => { hand.position.add(new THREE.Vector3(-0.03, 0.035, -0.07).multiplyScalar(pulse(t, 2))); },
  },
  you: {
    seconds: 1.15,
    hold: { fingers: [0, 1, 1], thumb: [-0.35, 0.75], at: [0.06, 0.19, 0.04], fingersTo: [-0.2, 0.66, -0.72], palmTo: [0, -0.72, -0.66] },
    act: (t, hand) => { hand.position.z -= pulse(t, 2) * 0.12; },
  },
  shrug: {
    seconds: 1.3, both: 0.38,
    hold: { fingers: [0.18, 0.14, 0.2], spread: 0.16, thumb: [0.9, 0], at: [0.19, 0.14, 0], fingersTo: [0.62, 0.42, -0.62], palmTo: [-0.1, 0.9, 0.5], elbowTo: [0.05, -0.8, 0.6] },
    act: (t, hand) => { const lift = Math.sin(Math.min(1, t * 1.6) * Math.PI) ; hand.position.y += lift * 0.05; hand.position.x += lift * 0.02; },
  },
  pinch: {
    seconds: 1.25,
    hold: (t) => {
      const shut = 0.5 - Math.cos(t * Math.PI * 4) / 2;
      return { fingers: [0.3 + shut * 0.08, 1, 1], thumb: [0.12, 0.85 - shut * 0.12, 0.75], at: [0.1, 0.21, 0], fingersTo: [-0.9, 0.35, -0.1], palmTo: [-0.35, -0.9, 0.22] };
    },
    act: () => {},
  },
  stop: {
    seconds: 1.2,
    hold: { fingers: OPEN, thumb: [0.45, 0.1], at: [0.04, 0.17, 0.05], fingersTo: [0, 1, -0.05], palmTo: [0, -0.05, -1] },
    act: (t, hand) => { hand.position.z -= Math.min(1, t * 5) * 0.12; },
  },
  /** A thumb jerked over your shoulder. */
  out: {
    seconds: 1.2,
    hold: { fingers: FIST, thumb: [1.5, 0], at: [0.05, 0.19, 0], fingersTo: [-0.36, 0.93, -0.05], palmTo: [-0.42, -0.12, 0.9] },
    act: (t, hand) => {
      const jerk = pulse(t, 2);
      hand.position.add(new THREE.Vector3(0.075, 0.02, 0.07).multiplyScalar(jerk));
      hand.rotateZ(jerk * 0.3);
      hand.rotateY(-jerk * 0.6);
    },
  },
  /** Palm up, and the fingers say come on. */
  show: {
    seconds: 1.4,
    hold: (t) => {
      const curl = 0.16 + (0.5 - Math.cos(t * Math.PI * 6) / 2) * 0.62;
      return { fingers: [curl, curl * 1.05, curl * 0.95], spread: 0.1, thumb: [1, 0], at: [0.08, 0.1, 0.02], fingersTo: [-0.86, 0.2, -0.42], palmTo: [0.14, 0.86, 0.48], elbowTo: [0.8, -0.5, 0.35] };
    },
    act: (t, hand) => { hand.position.y += pulse(t, 3) * 0.012; },
  },
  wave: {
    seconds: 1.4,
    hold: { fingers: OPEN, spread: 0.2, thumb: [0.8, 0], at: [0.06, 0.16, 0], fingersTo: [0, 1, -0.1], palmTo: [0, -0.1, -1] },
    act: (t, hand) => { hand.rotateZ(Math.sin(t * Math.PI * 6) * 0.38); },
  },
};

const DOWN = new THREE.Vector3(0, -1, 0);
class Hand {
  readonly root = new THREE.Group();
  readonly sleeve = new THREE.Mesh(sleeve(), solid);
  private readonly fingers: { base: THREE.Group; tip: THREE.Group }[];
  private readonly thumb: { base: THREE.Group; tip: THREE.Group };

  constructor() {
    this.root.add(new THREE.Mesh(palm(), solid), this.sleeve);
    this.fingers = [-0.034, 0, 0.034].map((x, i) => this.digit([x, 0.098 + (i === 1 ? 0.006 : 0), 0], 0.042 + (i === 1 ? 0.005 : 0), 0.0165));
    this.thumb = this.digit([-0.036, 0.036, -0.008], 0.042, 0.0185);
  }

  private digit(at: Vec, length: number, thick: number) {
    const [base, tip] = [new THREE.Group(), new THREE.Group()];
    base.position.set(...at);
    tip.position.y = length;
    base.add(new THREE.Mesh(bone(length, thick)(), solid), tip);
    tip.add(new THREE.Mesh(bone(length * 0.85, thick * 0.94)(), solid));
    this.root.add(base);
    return { base, tip };
  }

  take({ fingers, spread = 0, thumb: [out, fold, hook = 0], at, fingersTo, palmTo, elbowTo }: Hold) {
    this.fingers.forEach(({ base, tip }, i) => {
      base.rotation.set(-fingers[i]! * 1.62, 0, (1 - i) * spread);
      tip.rotation.x = -fingers[i]! * 1.7;
    });
    this.thumb.base.rotation.set(-fold, 0, out);
    this.thumb.tip.rotation.set(-fold * 0.8 + hook, 0, 0);
    const y = new THREE.Vector3(...fingersTo).normalize();
    const x = new THREE.Vector3().crossVectors(y, new THREE.Vector3(...palmTo).negate()).normalize();
    this.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
    this.root.position.set(...at);
    const elbow = elbowTo ? new THREE.Vector3(...elbowTo).normalize().applyQuaternion(this.root.quaternion.clone().invert()) : DOWN;
    this.sleeve.quaternion.setFromUnitVectors(DOWN, elbow);
  }
}

class Pair {
  readonly root = new THREE.Group();
  readonly right = new Hand();
  readonly left = new Hand();
  private readonly mirror = new THREE.Group();

  constructor() {
    this.mirror.scale.x = -1;
    this.mirror.add(this.left.root);
    this.root.add(this.right.root, this.mirror);
  }

  pose(gesture: Gesture, t: number) {
    const { hold, act, both } = MOVES[gesture];
    this.mirror.visible = Boolean(both);
    for (const hand of [this.right, this.left]) {
      hand.take(typeof hold === "function" ? hold(t) : hold);
      act(t, hand.root);
    }
  }
}

/** Bigger than for a gesture, because these are further away. */
const BIG = 1.75;
/** Your shoulders, from your eyes: to the side, down, and ahead. And how long your arms are, as far as they show a bend. */
const SHOULDER = { side: 0.3, down: 0.5, ahead: 0.06 }, ARM = 1.5, BEND = 0.2;
const UP = new THREE.Vector3(0, 1, 0);
const QUARTER = Math.PI / 2;
/**
 * How far a paw goes along with what it turns, in radians, before it takes the next side: one pushes away, the other pulls towards you and holds on for longer.
 * Something small you twist with both at once.
 */
const PUSH = 0.4, PULL = 0.85, TWIST = 0.7;
/** No further than this, even if the other paw is off it too: when you turn something twice in a row it swings on by itself for a moment. */
const LET_GO = 1.1;
/** Seconds from one side to the next, how much of what's left of a turn is over by then, how far along the other paw may leave too, and how far a paw stays off the thing on its way. */
const REGRIP = 0.24, SOON = 0.75, SHARE = 0.55, WIDE = 0.12;
/** Metres nearer another side has to be before your paws go there, so they don't dither at a corner. */
const SURE = 0.12;

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t: number) => t * t * (3 - 2 * t);

/** One of the four sides of a box, a quarter turn apart. 0 faces +z. */
type Side = 0 | 1 | 2 | 3;
const SIDES: Side[] = [0, 1, 2, 3];
const sideAt = (n: number) => (((n % 4) + 4) % 4) as Side;
const outOf = (side: Side) => new THREE.Vector3(Math.round(Math.sin(side * QUARTER)), 0, Math.round(Math.cos(side * QUARTER)));
/** From the middle of the box to a side, and from the middle of that side to its ends. */
const spanOf = ({ w, d }: Grip, side: Side) => (side % 2 ? { deep: w / 2, half: d / 2 } : { deep: d / 2, half: w / 2 });

const sleeving = (thick: number) => piece(rod, { color: ["#5f7f9f", "#3f5a78"], on: "weave", tile: [2, 3] }, { at: [0, 0.5, 0], size: [thick, 1, thick] });
/** `side` is what it has hold of. It got there from `by` sides further on, and is `t` of the way. */
type Limb = { hand: Hand; frame: THREE.Group; fore: THREE.Mesh; upper: THREE.Mesh; elbow: THREE.Mesh; cuff: THREE.Mesh; right: 1 | -1; side: Side; by: number; t: number };

/**
 * Your arms while you have hold of something. They're in the room itself, so what you hold hides the fingers behind it.
 * Each paw keeps the side it has until that's turned too far away, and then takes the next one.
 */
export class Arms {
  readonly root = new THREE.Group();
  private readonly limbs: Limb[];
  /** 0 is at your sides, 1 is all the way there. */
  private out = 0;
  /** The side that's nearest you, or will be once it's round. */
  private near: Side = 0;

  constructor() {
    this.limbs = ([1, -1] as const).map((right) => {
      const hand = new Hand();
      hand.sleeve.removeFromParent();
      hand.root.scale.setScalar(BIG);
      const fore = new THREE.Mesh(sleeving(0.085), solid), upper = new THREE.Mesh(sleeving(0.092), solid);
      const elbow = new THREE.Mesh(piece(ball, { color: "#4f6d8c", on: "weave", tile: 2 }, { size: 0.092 }), solid);
      const cuff = new THREE.Mesh(piece(rod, { color: "#e9efec", on: "weave", tile: 2 }, { size: [0.098, 0.05, 0.09] }), solid);
      const [frame, mirror] = [new THREE.Group(), new THREE.Group()];
      mirror.scale.x = right;
      mirror.add(hand.root, fore, upper, elbow, cuff);
      this.root.add(frame.add(mirror));
      return { hand, frame, fore, upper, elbow, cuff, right, side: 0, by: 0, t: 1 };
    });
    this.root.visible = false;
  }

  /** Nothing in your paws. */
  rest() {
    this.out = 0;
    this.root.visible = false;
  }

  /** By the sides of a box in the frame of `thing`, from wherever you are. `left` is how much further it's going to turn. */
  take(dt: number, thing: THREE.Object3D, grip: Grip, left: number, camera: THREE.Camera) {
    thing.updateWorldMatrix(true, false);
    // Where you'll be from the middle of it once it's round.
    const you = thing.worldToLocal(camera.position.clone()).applyAxisAngle(UP, -left).sub(new THREE.Vector3(0, 0, grip.ahead));
    const beyond = (side: Side) => you.dot(outOf(side)) - spanOf(grip, side).deep;
    const best = SIDES.reduce((a, b) => (beyond(b) > beyond(a) ? b : a));
    if (!this.root.visible) for (const limb of this.limbs) Object.assign(limb, { side: best, by: 0, t: 1 });
    this.near = beyond(best) > beyond(this.near) + SURE || !this.root.visible ? best : this.near;
    this.root.visible = true;
    this.out = Math.min(1, this.out + dt / 0.22);
    const eased = 1 - (1 - this.out) ** 3;

    const towards = you.clone().applyAxisAngle(UP, left).setY(0).normalize();
    const turned = thing.getWorldQuaternion(new THREE.Quaternion());
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize();
    const across = new THREE.Vector3().crossVectors(ahead, UP);
    for (const limb of this.limbs) {
      this.regrip(limb, dt, left, grip);
      const { hand, frame, right } = limb;
      const t = ease(limb.t), off = Math.sin(t * Math.PI);
      const at = this.placeOn(sideAt(limb.side + limb.by), right, grip).lerp(this.placeOn(limb.side, right, grip), t);
      // Round the front of the thing, never through it.
      const [w, d] = [grip.w / 2 + off * WIDE, grip.d / 2 + off * WIDE];
      if (off > 0.001 && Math.abs(at.x) < w && Math.abs(at.z) < d) at.addScaledVector(towards, Math.min((Math.sign(towards.x) * w - at.x) / towards.x || Infinity, (Math.sign(towards.z) * d - at.z) / towards.z || Infinity));
      at.add(new THREE.Vector3(0, grip.y + off * WIDE * 0.5, grip.ahead));
      frame.position.copy(thing.localToWorld(at));
      frame.quaternion.copy(turned).multiply(new THREE.Quaternion().setFromAxisAngle(UP, (limb.side + limb.by * (1 - t)) * QUARTER));
      frame.updateWorldMatrix(true, true);

      const mirror = hand.root.parent!;
      const local = (point: THREE.Vector3) => mirror.worldToLocal(point);
      const shoulder = local(camera.position.clone().addScaledVector(across, SHOULDER.side * right).addScaledVector(ahead, SHOULDER.ahead).addScaledVector(UP, -SHOULDER.down));
      const curl = 0.32 - off * 0.24;
      hand.take({ fingers: [curl, curl - 0.02, curl], spread: off * 0.14, thumb: [0.35 + off * 0.4, 0.5 - off * 0.4, 0.2], at: [0, 0, 0.03], fingersTo: [-0.12, 0.12 + off * 0.3, -1], palmTo: [-1, 0, 0] });
      hand.root.position.lerpVectors(shoulder, hand.root.position.clone(), eased);
      const wrist = hand.root.position.clone().add(new THREE.Vector3(0, -0.01, 0.03));
      this.bend(limb, wrist, shoulder);
    }
  }

  /** Lets go of a side that has turned too far, and takes the next one round, or the one that's nearest you. */
  private regrip(limb: Limb, dt: number, left: number, grip: Grip) {
    const small = Math.max(grip.w, grip.d) < 0.4;
    if (limb.t === 1 && limb.side !== this.near) {
      // From facing the way the nearest will in the end, to how it's turned now.
      const swept = wrapAngle((limb.side - this.near) * QUARTER - left);
      const way = Math.sign(Math.abs(left) > 0.05 ? left : swept);
      const far = small ? TWIST : way === limb.right ? PUSH : PULL;
      const other = this.limbs.find((one) => one !== limb)!;
      if (swept * way >= far && (small || other.t > SHARE || swept * way > LET_GO)) {
        // The next side round that won't have gone too far as well by the time it gets there.
        const then = swept * way + Math.abs(left) * SOON;
        const by = way * Math.min(Math.round((swept * way + Math.abs(left)) / QUARTER), Math.max(1, Math.ceil((then - far) / QUARTER)));
        Object.assign(limb, { by, side: sideAt(limb.side - by), t: 0 });
      }
    }
    limb.t = Math.min(1, limb.t + dt / REGRIP);
  }

  /** Where a paw goes on a side, from the middle of the box. */
  private placeOn(side: Side, right: 1 | -1, grip: Grip) {
    const { deep, half } = spanOf(grip, side);
    return new THREE.Vector3(right * (half + 0.05), 0, deep).applyAxisAngle(UP, side * QUARTER);
  }

  /** Two halves of a sleeve, with the elbow down and out as far as there's arm to spare. */
  private bend({ fore, upper, elbow, cuff }: Limb, wrist: THREE.Vector3, shoulder: THREE.Vector3) {
    const away = wrist.distanceTo(shoulder);
    const spare = Math.min(BEND, Math.sqrt(Math.max(0, ARM ** 2 - away ** 2)) / 2);
    const joint = wrist.clone().lerp(shoulder, 0.5).add(new THREE.Vector3(0.5, -1, 0).normalize().multiplyScalar(spare));
    for (const [part, from, to] of [[fore, wrist, joint], [upper, joint, shoulder]] as const) {
      const reach = to.clone().sub(from);
      part.position.copy(from);
      part.scale.y = Math.max(0.01, reach.length());
      part.quaternion.setFromUnitVectors(UP, reach.normalize());
    }
    elbow.position.copy(joint);
    cuff.quaternion.copy(fore.quaternion);
    cuff.position.copy(wrist).addScaledVector(UP.clone().applyQuaternion(fore.quaternion), 0.025);
  }
}

export class Hands {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 5);
  private readonly pair = new Pair();
  private now: { gesture: Gesture; seconds: number } | null = null;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.scene.add(this.pair.root);
  }

  /** Whether there's anything to draw. */
  get busy() {
    return this.now !== null;
  }

  make(gesture: Gesture) {
    this.now = { gesture, seconds: 0 };
  }

  /** `free` is the part of the screen nothing covers, so your hands come up there. */
  draw(dt: number, still: boolean, screen: { w: number; h: number }, free: { x: number; w: number; h: number }) {
    if (!this.now) return;
    const { gesture } = this.now;
    const { seconds, both } = MOVES[gesture];
    const at = (this.now.seconds += dt);
    if (at >= IN + seconds + OUT) {
      this.now = null;
      return;
    }
    this.pair.pose(gesture, still ? 0 : Math.min(1, Math.max(0, at - IN) / seconds));
    const rise = Math.min(1, at / IN), fall = Math.max(0, (at - IN - seconds) / OUT);
    // Up a little too far and back, then straight down.
    const back = 1 + 2.7 * (rise - 1) ** 3 + 1.7 * (rise - 1) ** 2;
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * REACH;
    const metre = screen.h / 2 / half;
    this.pair.root.scale.setScalar(Math.min(1, (free.h / screen.h) * 1.3, both ? free.w / 2 / metre / both : 1));
    this.pair.root.position.set((free.x + free.w / 2 - screen.w / 2) / metre, (screen.h / 2 - free.h) / metre - (still ? 0 : (1 - back + fall * fall) * 0.42), -REACH);
    this.camera.aspect = screen.w / screen.h;
    this.camera.updateProjectionMatrix();
    this.renderer.autoClear = false;
    this.renderer.clearDepth();
    this.renderer.render(this.scene, this.camera);
    this.renderer.autoClear = true;
  }

  /** The same paws, as a picture for the wheel. */
  pictureOf(gesture: Gesture): string {
    const pair = new Pair();
    pair.pose(gesture, 0);
    pair.right.sleeve.removeFromParent();
    pair.left.sleeve.removeFromParent();
    const measure = (what: THREE.Object3D) => {
      pair.root.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(what, true);
    };
    // Two hands come close together, one stands alone, or the picture would mostly be the space between them.
    if (MOVES[gesture].both) {
      const apart = measure(pair.right.root).min.x - 0.008;
      for (const hand of [pair.right, pair.left]) hand.root.position.x -= apart;
    } else pair.left.root.removeFromParent();
    const box = measure(pair.root);
    const [middle, size] = [box.getCenter(new THREE.Vector3()), box.getSize(new THREE.Vector3())];
    return snap(this.renderer, pair.root, { at: middle.toArray(), from: [0, 0, 6], reach: Math.max(size.x, size.y) / 2 + 0.004, px: 192 }).toDataURL();
  }
}
