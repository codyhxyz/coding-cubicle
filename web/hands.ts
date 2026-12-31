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
/** Your shoulders, from your eyes: to the side, down, and ahead. */
const SHOULDER = { side: 0.3, down: 0.5, ahead: 0.06 };
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Your arms while you have hold of something. They're in the room itself, so what you hold hides the fingers behind it.
 * Their frame is the side of the thing that's nearest you: x to your right, -z away from you.
 */
export class Arms {
  readonly root = new THREE.Group();
  private readonly pair = new Pair();
  private readonly arms: { hand: Hand; arm: THREE.Mesh; side: 1 | -1 }[];
  /** 0 is at your sides, 1 is all the way there. */
  private out = 0;

  constructor() {
    this.arms = ([[this.pair.right, 1], [this.pair.left, -1]] as const).map(([hand, side]) => {
      hand.sleeve.removeFromParent();
      hand.root.scale.setScalar(BIG);
      const arm = new THREE.Mesh(merge([
        piece(rod, { color: ["#5f7f9f", "#3f5a78"], on: "weave", tile: [2, 6] }, { at: [0, 0.5, 0], size: [0.085, 1, 0.085] }),
      ]), solid);
      const cuff = new THREE.Mesh(piece(rod, { color: "#e9efec", on: "weave", tile: 2 }, { size: [0.098, 0.05, 0.09] }), solid);
      arm.add(cuff);
      hand.root.parent!.add(arm);
      return { hand, arm, side };
    });
    this.root.add(this.pair.root);
    this.root.visible = false;
  }

  /** Nothing in your paws. */
  rest() {
    this.out = 0;
    this.root.visible = false;
  }

  /** By the sides of a box in the frame of `thing`, from wherever you are. */
  take(dt: number, thing: THREE.Object3D, { w, d, ahead, y }: Grip, camera: THREE.Camera) {
    this.root.visible = true;
    this.out = Math.min(1, this.out + dt / 0.22);
    const eased = 1 - (1 - this.out) ** 3;
    thing.updateWorldMatrix(true, false);
    const you = thing.worldToLocal(camera.position.clone());
    const [x, z] = [you.x, you.z - ahead];
    const along = Math.abs(x) - w / 2 > Math.abs(z) - d / 2;
    const near = along ? new THREE.Vector3(Math.sign(x), 0, 0) : new THREE.Vector3(0, 0, Math.sign(z) || -1);
    const [half, deep] = along ? [d / 2, w / 2] : [w / 2, d / 2];
    const face = near.clone().multiplyScalar(deep).add(new THREE.Vector3(0, y, ahead));
    const { root } = this.pair;
    thing.localToWorld(root.position.copy(face));
    root.quaternion.copy(thing.getWorldQuaternion(new THREE.Quaternion())).multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(near.x, near.z)));
    root.updateWorldMatrix(true, false);

    const yaw = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize();
    const right = new THREE.Vector3().crossVectors(yaw, UP);
    for (const { hand, arm, side } of this.arms) {
      const shoulder = root.worldToLocal(camera.position.clone().addScaledVector(right, SHOULDER.side * side).addScaledVector(yaw, SHOULDER.ahead).addScaledVector(UP, -SHOULDER.down));
      shoulder.x *= side; // the left one is in a mirror
      const palm = half + 0.05;
      hand.take({ fingers: [0.32, 0.3, 0.32], thumb: [0.35, 0.5, 0.2], at: [palm, 0, 0.03], fingersTo: [-0.12, 0.12, -1], palmTo: [-1, 0, 0] });
      hand.root.position.lerpVectors(shoulder, hand.root.position.clone(), eased);
      const wrist = hand.root.position.clone().add(new THREE.Vector3(0, -0.01, 0.03));
      const reach = shoulder.clone().sub(wrist);
      arm.position.copy(wrist);
      arm.quaternion.setFromUnitVectors(UP, reach.clone().normalize());
      const length = Math.max(0.01, reach.length());
      arm.scale.set(1, length, 1);
      arm.children[0]!.scale.set(1, 1 / length, 1);
      arm.children[0]!.position.set(0, 0.025 / length, 0);
    }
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
