import * as THREE from "three";
import { BIN, CART } from "../bridge/floor.ts";
import { CHAIR } from "../bridge/layout.ts";
import type { Balloons } from "./balloons.ts";
import type { Gadget } from "./gadget.ts";
import { both, merge, piece, placed, shapes, type Cast, type Paint, type Part, type Piece, type Vec } from "./kit.ts";
import type { Litter } from "./litter.ts";
import { DESK_TOP } from "./office.ts";
import { add, without, type Row } from "./row.ts";
import { sounds } from "./sounds.ts";

/**
 * The cart with treats by the podium. You take one and put it on somebody's desk, or take it off again. The bin next to the cart takes them off every desk.
 * It's a treat and not a message: the agent never reads about it.
 */

const { ball, bead, block, box, capsule, cone, ring, rod } = shapes;
const PLATE: Piece = piece(rod, { color: "#f8fbf9", gloss: 0.6 }, { at: [0, 0.008, 0], size: [0.105, 0.016, 0.105] });
/** A half circle, round side down. */
const wedge = (r: number, thick: number, paint: Paint, y: number) => [
  piece(new THREE.CylinderGeometry(1, 1, 1, 14, 1, false, -Math.PI / 2, Math.PI), paint, { at: [0, y, 0], size: [r, thick, r], turn: [Math.PI / 2, 0, 0] }),
  piece(box, paint, { at: [0, y, 0], size: [r * 2, 0.004, thick] }),
];
const balloon = (color: string, x = 0, y = 0.62, z = 0): Piece[] => [
  piece(ball, { color, gloss: 0.9 }, { at: [x, y, z], size: [0.12, 0.145, 0.12] }),
  piece(cone, { color }, { at: [x, y - 0.155, z], size: [0.022, 0.035, 0.022] }),
];

/** Paper, with a stripe round it, and open at the top. */
export const cup = (): Piece[] => [
  piece(shapes.lathe([[0, 0.004], [0.027, 0], [0.037, 0.096], [0.0395, 0.098], [0.038, 0.101], [0.0355, 0.097], [0.0255, 0.008], [0, 0.008]], 16), { color: ["#e3ebe8", "#ffffff"] }),
  piece(new THREE.CylinderGeometry(0.0352, 0.0322, 0.026, 16, 1, true), { color: "#3f8fd0" }, { at: [0, 0.058, 0] }),
];

const ONE = () => [...balloon("#e4572e"), piece(rod, { color: "#f8fbf9" }, { at: [0, 0.24, 0], size: [0.004, 0.46, 0.004] })];
/** Without this it wouldn't stay on a desk. */
const WEIGHT = () => piece(block, { color: "#3f7fb8" }, { at: [0, 0.02, 0], size: [0.06, 0.04, 0.06] });

/** Each stands on its own bottom. */
const TREATS = {
  balloon: { name: "Balloon", make: () => [...ONE(), WEIGHT()] },
  waffle: { name: "Waffle", make: () => [
    PLATE,
    ...[0, 1].map((n) => piece(rod, { color: ["#b9742c", "#eab25c"], on: "check", tile: [6, 1.5] }, { at: [n * 0.012, 0.03 + n * 0.026, 0], size: [0.085, 0.026, 0.085] })),
    piece(block, { color: "#ffe9a3" }, { at: [0.012, 0.08, 0], size: [0.04, 0.02, 0.04], turn: [0, 0.5, 0] }),
  ] },
  melon: { name: "Melon", make: () => [
    PLATE,
    ...wedge(0.11, 0.05, { color: "#3f8f4e", on: "gores" }, 0.128),
    ...wedge(0.095, 0.056, { color: ["#ff6b6b", "#ff8f86"] }, 0.13),
    ...both((s) => [-0.045, 0, 0.045].map((x, n) => piece(bead, { color: "#26302f" }, { at: [x, 0.095 - (n === 1 ? 0.03 : 0), s * 0.028], size: [0.006, 0.01, 0.004] }))),
  ] },
  egg: { name: "Egg", make: () => [
    PLATE,
    ...[[-0.045, 0.03], [0.045, 0.03], [0, -0.05]].flatMap(([x, z]) => [
      piece(ball, { color: "#ffffff", gloss: 0.4 }, { at: [x!, 0.026, z!], size: [0.036, 0.022, 0.046] }),
      piece(bead, { color: "#ffc832" }, { at: [x!, 0.046, z!], size: [0.021, 0.018, 0.021] }),
    ]),
  ] },
  water: { name: "Water", make: () => [...cup(), piece(rod, { color: "#8fd0ea", gloss: 1, glow: 0.3 }, { at: [0, 0.086, 0], size: [0.034, 0.002, 0.034] })] },
  trap: { name: "Finger trap", make: () => [
    ...[0, 1, 2, 3, 4, 5].map((n) => piece(rod, { color: n % 2 ? "#ffd84d" : "#1aa595", on: "weave", tile: [4, 1] }, { at: [-0.0875 + n * 0.035, 0.034, 0], size: [0.03, 0.035, 0.03], turn: [0, 0, Math.PI / 2] })),
    ...both((s) => piece(ring, { color: "#c23c1c" }, { at: [s * 0.108, 0.034, 0], size: [0.027, 0.027, 0.03], turn: [0, Math.PI / 2, 0] })),
  ] },
} satisfies Record<string, { name: string; make: () => Piece[] }>;
type Treat = keyof typeof TREATS;
const ALL = Object.keys(TREATS) as Treat[];
/** Water comes from the cooler. */
const ON_CART = ALL.filter((treat) => treat !== "water");

const TOP = 0.9;
/** Along the cart, from its west end. */
const placeOn = (n: number) => -0.75 + n * 0.32;
const BELL = 0.85;

export function cart(): Piece[] {
  const steel: Paint = { color: ["#8b999c", "#c8d1ce"], gloss: 0.7 };
  const [w, d] = [CART.w - 0.1, CART.d - 0.06];
  return [placed(merge([
    piece(block, { color: "#f8fbf9" }, { at: [0, TOP - 0.02, 0], size: [w, 0.04, d] }),
    piece(box, { color: "#2f6f6a", on: "stripes", tile: [1, 1] }, { at: [0, TOP - 0.11, -d / 2], size: [w, 0.16, 0.012] }),
    piece(block, steel, { at: [0, 0.3, 0], size: [w, 0.03, d] }),
    ...both((s) => both((t) => [
      piece(rod, steel, { at: [s * (w / 2 - 0.04), 0.5, t * (d / 2 - 0.04)], size: [0.017, 0.82, 0.017] }),
      piece(rod, { color: "#26302f" }, { at: [s * (w / 2 - 0.04), 0.055, t * (d / 2 - 0.04)], size: [0.055, 0.035, 0.055], turn: [0, 0, Math.PI / 2] }),
    ])),
    ...ON_CART.map((treat, n) => placed(merge(TREATS[treat].make()), [placeOn(n), TOP, -0.08], 0, 1.15)),
    // More balloons, so you see it from anywhere.
    ...balloon("#ffd84d", -0.86, TOP + 0.98, 0.12), ...balloon("#1aa595", -0.6, TOP + 0.86, 0.17), ...balloon("#3f7fb8", -0.98, TOP + 0.72, 0.05),
    ...[[-0.86, 0.82], [-0.6, 0.7], [-0.98, 0.56]].map(([x, long]) => piece(rod, { color: "#f8fbf9" }, { at: [(x! - 0.8) / 2, TOP + long! / 2, 0.14], size: [0.004, long!, 0.004], turn: [0, 0, (-0.8 - x!) / long!] })),
    // Below: presents, and the hats.
    ...([[-0.62, "#c23c1c", 0.3], [-0.24, "#6d55a0", 0.22]] as const).flatMap(([x, color, size]) => [
      piece(block, { color }, { at: [x, 0.32 + size / 2, 0], size }),
      piece(box, { color: "#ffd84d" }, { at: [x, 0.32 + size / 2, 0], size: [size * 0.2, size * 1.02, size * 1.02] }),
      piece(box, { color: "#ffd84d" }, { at: [x, 0.32 + size / 2, 0], size: [size * 1.02, size * 1.02, size * 0.2] }),
    ]),
    ...[0, 1, 2].map((n) => piece(cone, { color: ["#e4572e", "#1aa595", "#ffd84d"][n]!, on: "stripes", tile: [1, 2] }, { at: [0.25 + n * 0.22, 0.45, 0], size: [0.09, 0.26, 0.09] })),
    piece(shapes.lathe([[0.075, 0], [0.07, 0.02], [0.045, 0.075], [0, 0.085]], 14), { color: "#d9a441", gloss: 1 }, { at: [BELL, TOP + 0.012, -0.08] }),
    piece(rod, { color: "#4a2a12" }, { at: [BELL, TOP + 0.006, -0.08], size: [0.09, 0.012, 0.09] }),
    piece(bead, { color: "#d9a441", gloss: 1 }, { at: [BELL, TOP + 0.108, -0.08], size: 0.015 }),
  ]), [CART.x, 0, CART.z])];
}

/** Someone has been through it already. */
export const bin = (): Piece[] => [placed(merge([
  piece(shapes.lathe([[0, 0.012], [0.12, 0], [0.155, 0.44], [0.166, 0.446], [0.163, 0.46], [0.146, 0.452], [0.114, 0.02], [0, 0.03]], 20), { color: ["#6f8086", "#a9b7b6"], gloss: 0.5 }),
  piece(new THREE.CylinderGeometry(0.147, 0.139, 0.07, 20, 1, true), { color: "#2f6f6a" }, { at: [0, 0.3, 0] }),
  ...([[-0.05, 0.4, 0.03], [0.06, 0.41, -0.02], [0, 0.42, -0.07], [0.02, 0.4, 0.08]] as const).map((at, n) => piece(shapes.clump, { color: ["#cfd8d5", n === 1 ? "#ffd84d" : "#ffffff"], on: "leaves" }, { at: [...at], size: [0.07, 0.055, 0.062], turn: [n, n * 2, 0] })),
]), [BIN.x, 0, BIN.z])];

/** Your own paw round a cup: the thumb is on your side, and the tips of the others come round from behind. */
export const pawRound = (): Piece[] => [
  piece(ball, { color: "#d3a46f", on: "fur" }, { at: [-0.052, 0.042, 0.004], size: [0.03, 0.044, 0.042] }),
  piece(capsule, { color: "#deb380", on: "fur" }, { at: [-0.018, 0.062, 0.043], size: [0.0135, 0.026, 0.0135], turn: [0, 0.35, -1.35] }),
  ...[0.022, 0.046, 0.07].map((y) => piece(capsule, { color: "#deb380", on: "fur" }, { at: [0.0375, y, -0.0375], size: [0.0125, 0.018, 0.0125], turn: [0, -0.8, Math.PI / 2] })),
  piece(rod, { color: "#e9efec", on: "weave", tile: 2 }, { at: [-0.086, 0.008, 0.032], size: [0.042, 0.026, 0.04], turn: [0.75, 0, -0.75] }),
  piece(capsule, { color: ["#3f5a78", "#5f7f9f"], on: "weave", tile: 2 }, { at: [-0.19, -0.1, 0.135], size: [0.043, 0.2, 0.041], turn: [0.75, 0, -0.75] }),
];
/** Where you hold what's in your paw, from your eyes. The clipboard goes on the right. */
export const HOLD: Vec = [-0.085, -0.15, -0.32];

/** Your own paw, palm up, with what's on it. */
const carried = (treat: Treat) => () => merge(treat === "water" ? [...TREATS.water.make(), ...pawRound()] : [
  ...TREATS[treat].make(),
  piece(ball, { color: "#d3a46f", on: "fur" }, { at: [0, -0.03, 0], size: [0.075, 0.032, 0.085] }),
  ...[-0.045, 0, 0.045].map((x) => piece(capsule, { color: "#deb380", on: "fur" }, { at: [x, -0.02, -0.085], size: [0.018, 0.03, 0.018], turn: [-1.35, 0, 0] })),
  piece(capsule, { color: "#deb380", on: "fur" }, { at: [0.085, -0.012, -0.01], size: [0.019, 0.028, 0.019], turn: [-1, -0.7, 0] }),
  piece(rod, { color: "#e9efec", on: "weave", tile: 2 }, { at: [-0.012, -0.05, 0.085], size: [0.058, 0.03, 0.052], turn: [1.2, 0.15, 0] }),
  piece(capsule, { color: ["#3f5a78", "#5f7f9f"], on: "weave", tile: 2 }, { at: [-0.05, -0.15, 0.32], size: [0.056, 0.2, 0.05], turn: [1.2, 0.15, 0] }),
]);

/** From your eyes to what's on your palm, and how big it looks there: it's a lot closer than the desk. */
const palm = (treat: Treat): { at: Vec; size: number } =>
  treat === "water" ? { at: HOLD, size: 1 } : treat === "balloon" ? { at: [-0.085, -0.16, -0.34], size: 0.36 } : { at: [-0.085, -0.125, -0.34], size: 0.6 };

/** On the desk in front of the monitor, in the frame of their chair. After that a new one takes the oldest's place. */
const SPOTS: Vec[] = [[-0.28, DESK_TOP, 0.15 + CHAIR], [-0.54, DESK_TOP, 0.13 + CHAIR], [-0.79, DESK_TOP, 0.15 + CHAIR]];
const KEY = "treats";
/** How far beside something on a desk you may point. */
const SLACK = 0.03;
/** As far as you can be from furniture, or anything on it or next to it, and still take hold of it. You step up to it first. */
export const REACH = 4.2;

/** How far along this ray something is, if it hits the box around it. */
export function awayTo(ray: THREE.Ray, node: THREE.Object3D, box: THREE.Box3) {
  const local = ray.clone().applyMatrix4(node.matrixWorld.clone().invert());
  return local.intersectBox(box, new THREE.Vector3())?.distanceTo(local.origin) ?? Infinity;
}

export class Gifts {
  carrying: Treat | null = null;
  readonly gadgets: Gadget[];
  /** What everyone has been given. This browser remembers, and forgets whoever leaves. */
  private given: Record<string, Row<Treat>> = JSON.parse(localStorage.getItem(KEY) ?? "{}");
  private readonly shown = new Map<string, { root: THREE.Object3D; treats: string; parts: { treat: Treat; n: number; part: Part }[] }>();
  /** What was on all the desks before you cleared them, for as long as nobody has been given anything since. */
  private cleared: Record<string, Row<Treat>> | null = null;
  private readonly boxes: Partial<Record<Treat, THREE.Box3>> = {};
  private readonly held: Partial<Record<Treat, Part>> = {};

  constructor(private readonly cast: Cast, private readonly scene: THREE.Object3D, private readonly litter: Litter, private readonly balloons: Balloons, treatAll: () => void, changed: () => void) {
    const at = (x: number, up: number) => new THREE.Vector3(CART.x + x, TOP + up, CART.z - 0.08);
    this.gadgets = [
      ...ON_CART.map((treat, n): Gadget => ({
        at: at(placeOn(n), treat === "balloon" ? 0.6 : 0.07), size: 0.17, reach: 2.6, wall: true,
        word: () => (this.carrying === treat ? "Put back" : `Take ${TREATS[treat].name.toLowerCase()}`),
        use: () => { this.carrying = this.carrying === treat ? null : treat; sounds.pop(); },
      })),
      { at: at(BELL, 0.06), size: 0.13, reach: 2.6, wall: true, word: () => "Treat everyone", use: () => { sounds.bell(); treatAll(); } },
      {
        at: new THREE.Vector3(BIN.x, 0.42, BIN.z), size: 0.24, reach: 2.8, wall: true,
        word: () => (this.carrying ? "Throw away" : Object.keys(this.given).length ? "Clear all gifts" : this.cleared ? "Put the gifts back" : null),
        use: () => {
          if (this.carrying) this.carrying = null;
          else {
            const back = Object.keys(this.given).length ? null : this.cleared;
            this.cleared = back ? null : this.given;
            this.given = back ?? {};
            this.save();
            changed();
          }
          sounds.crumple();
        },
      },
    ];
  }

  get name() {
    return this.carrying && TREATS[this.carrying].name;
  }

  /** What you're carrying, or for everyone at once, whatever comes to hand. */
  give(paneId: string, treat: Treat = ON_CART[Math.floor(Math.random() * ON_CART.length)]!) {
    this.given[paneId] = add(this.given[paneId] ?? [], treat, SPOTS.length);
    this.cleared = null;
    this.save();
  }

  private save() {
    localStorage.setItem(KEY, JSON.stringify(this.given));
  }

  /** What's on somebody's desk where this ray goes, and how far away it is. */
  onDesk(ray: THREE.Ray) {
    let best: { paneId: string; n: number; name: string; away: number } | null = null;
    for (const [paneId, { parts }] of this.shown) for (const { treat, n, part: { node } } of parts) {
      const away = awayTo(ray, node, this.boxOf(treat));
      if (away < (best?.away ?? REACH)) best = { paneId, n, name: TREATS[treat].name, away };
    }
    return best;
  }
  private boxOf(treat: Treat) {
    return (this.boxes[treat] ??= new THREE.Box3().setFromBufferAttribute(merge(TREATS[treat].make()).getAttribute("position") as THREE.BufferAttribute).expandByScalar(SLACK));
  }

  /** Off their desk and into your paw. Whatever you had in it goes over your shoulder. */
  take(paneId: string, n: number, camera: THREE.Camera) {
    const treat = this.given[paneId]![n]!;
    if (this.carrying) this.toss(camera);
    const left = without(this.given[paneId]!, n);
    if (left) this.given[paneId] = left;
    else delete this.given[paneId];
    this.save();
    this.carrying = treat;
    sounds.pop();
  }

  /** Over your shoulder, where there's no desk in the way. A balloon you let go of: it goes up, and its weight goes down. */
  toss(camera: THREE.Camera) {
    const treat = this.carrying!, { at, size } = palm(treat);
    this.carrying = null;
    if (treat === "balloon") {
      this.balloons.release(this.cast.add("balloon", () => merge(ONE()), this.scene), camera, at, size);
      return this.litter.throw(this.cast.add("balloonWeight", WEIGHT, this.scene), camera, { from: at, size, by: [0, 0, 0] });
    }
    this.litter.throw(this.cast.add(`treat-${treat}`, () => merge(TREATS[treat].make()), this.scene), camera, { from: at, size, by: [-1.7, 2.1, 0.5] });
    sounds.crumple();
  }

  /** Puts out what belongs on each desk, by whose it is. */
  serve(desks: Map<string, { villager: { root: THREE.Object3D } }>) {
    for (const [paneId, { root, treats, parts }] of this.shown) {
      if (desks.get(paneId)?.villager.root === root && treats === String(this.given[paneId])) continue;
      for (const { part } of parts) part.remove();
      this.shown.delete(paneId);
    }
    for (const paneId of Object.keys(this.given)) if (!desks.has(paneId)) delete this.given[paneId];
    for (const [paneId, { villager: { root } }] of desks) {
      const treats = this.given[paneId];
      if (!treats || this.shown.has(paneId)) continue;
      const parts = treats.flatMap((treat, n) => {
        if (!treat) return [];
        const part = this.cast.add(`treat-${treat}`, () => merge(TREATS[treat].make()), root);
        part.node.position.set(...SPOTS[n]!);
        return [{ treat, n, part }];
      });
      this.shown.set(paneId, { root, treats: String(treats), parts });
    }
  }

  /** In front of you, on the left. */
  hold(camera: THREE.Camera, visible: boolean) {
    const { carrying } = this;
    if (carrying) this.held[carrying] ??= this.cast.add(`carried-${carrying}`, carried(carrying), this.scene);
    for (const treat of ALL) {
      const part = this.held[treat];
      if (!part) continue;
      part.show(visible && treat === carrying);
      if (treat !== carrying) continue;
      const { at, size } = palm(treat);
      part.node.position.set(...at).applyMatrix4(camera.matrixWorld);
      part.node.quaternion.copy(camera.quaternion);
      part.node.scale.setScalar(size);
    }
  }
}
