import * as THREE from "three";
import { CAR, carOf, CEILING, doorsOf, DOORWAY, ELEVATOR, grow, inside, LEVELS, WALL, type Level } from "../bridge/floor.ts";
import type { Gadget } from "./gadget.ts";
import { both, picture, piece, shapes, type Cast, type Paint, type Part, type Piece } from "./kit.ts";
import { sounds } from "./sounds.ts";

/** The elevator. Every floor has the same car behind the same doors, and you're moved from one to the other while they're shut. */

const { bead, box, plane, rod } = shapes;
const STEEL: Paint = { color: ["#9aa6a4", "#c8d1ce"], gloss: 0.5 };
const FRAME: Paint = { color: "#6f7f7b" };
/** Seconds: for the doors, to wait for you before they shut again, and from one floor to the next. */
const SLIDE = 0.8, LINGER = 4, RIDE = 2.2;
/** Past this many floors it only goes faster. */
const FAR = 3.5;
/** Where the call button is, and the panel in the car, from the elevator's place on its floor. */
const CALL = { x: 1.6, y: 1.18, z: -0.05 };
const PANEL = { w: 0.72, h: 1.32, y: 1.29, z: WALL + CAR.d - 0.012 };
/** Top to bottom, as they are in the building. */
const FLOORS = (Object.keys(LEVELS) as Level[]).sort((a, b) => LEVELS[b].number - LEVELS[a].number);
const rowOf = (level: Level) => PANEL.y + 0.28 - FLOORS.indexOf(level) * 0.26;

/** All of it that holds still. Every floor builds it into its own walls. */
export function elevator(level: Level): Piece[] {
  const z = ELEVATOR.z + LEVELS[level].z;
  const car = carOf(level), middle = (car.z0 + car.z1) / 2;
  const panelling: Paint = { color: ["#7d5234", "#a06b45"], on: "wood", tile: [1, 2] };
  return [
    ...both((s) => piece(box, FRAME, { at: [s * 1.2, 1.14, z - 0.05], size: [0.16, 2.28, 0.12] })),
    piece(box, FRAME, { at: [0, 2.28, z - 0.05], size: [2.56, 0.16, 0.12] }),
    piece(box, { color: ["#ccd4d2", "#f3f6f5"] }, { at: [0, (DOORWAY.h + CEILING) / 2, z + WALL / 2], size: [DOORWAY.w, CEILING - DOORWAY.h, WALL] }),
    piece(box, { color: "#2b3a39" }, { at: [CALL.x, 1.15, z - 0.02], size: [0.14, 0.24, 0.04] }),
    piece(bead, { color: "#ffd98a", glow: 1 }, { at: [CALL.x, CALL.y, z - 0.045], size: 0.028 }),
    // The car.
    piece(plane, { color: "#4d5f5c", on: "tiles", tile: 3 }, { at: [0, 0.006, z + (WALL + CAR.d) / 2], size: [CAR.w, CAR.d + WALL, 1], turn: [-Math.PI / 2, 0, 0] }),
    piece(box, { color: "#e9eeec" }, { at: [0, 2.46, middle], size: [CAR.w, 0.06, CAR.d] }),
    piece(plane, { color: "#fff6e0", glow: 1 }, { at: [0, 2.425, middle], size: [1.5, 1.1, 1], turn: [Math.PI / 2, 0, 0] }),
    ...both((s) => [
      piece(box, panelling, { at: [s * (CAR.w / 2 - 0.02), 1.23, middle], size: [0.04, 2.46, CAR.d] }),
      piece(rod, { color: "#d9a441", gloss: 1 }, { at: [s * (CAR.w / 2 - 0.09), 0.95, middle], size: [0.02, CAR.d - 0.3, 0.02], turn: [Math.PI / 2, 0, 0] }),
      piece(box, { color: "#e9eeec" }, { at: [s * (DOORWAY.w / 2 + 0.07), 1.23, car.z0 + 0.02], size: [0.14, 2.46, 0.04] }),
    ]),
    piece(box, panelling, { at: [0, 1.23, car.z1 - 0.02], size: [CAR.w, 2.46, 0.04] }),
    piece(box, { color: "#2b3a39" }, { at: [0, PANEL.y, car.z1 - 0.045], size: [PANEL.w + 0.05, PANEL.h + 0.05, 0.05] }),
  ];
}

type Spot = { x: number; z: number };

export class Lift {
  /** The floor you're on. */
  level: Level = "office";
  /** What you can press, on the floor you're on. */
  readonly gadgets: Gadget[];
  /** 0 is shut and 1 is open. */
  private gap = 0;
  private open = false;
  private waited = 0;
  private trip: { to: Level; from: Level; t: number; under?: boolean } | null = null;
  private inCar = false;
  private readonly doors: Part[];
  private readonly panel: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly canvas = document.createElement("canvas");
  private painted = "";

  /** `moved` is called when the car, and you in it, should be this much further south. `changed` when you can go through the doors, or can't any more. */
  constructor(cast: Cast, scene: THREE.Object3D, private readonly on: { moved: (z: number) => void; changed: () => void }) {
    this.doors = [-1, 1].map(() => cast.add("liftDoor", () => piece(box, STEEL, { at: [0, DOORWAY.h / 2, 0], size: [DOORWAY.w / 2, DOORWAY.h, 0.06] }), scene));
    [this.canvas.width, this.canvas.height] = [288, 528];
    this.panel = new THREE.Mesh(new THREE.PlaneGeometry(PANEL.w, PANEL.h), picture(this.canvas, { glow: 1 }));
    this.panel.rotation.y = Math.PI;
    scene.add(this.panel);
    const open = () => { this.open = true; this.waited = 0; sounds.ding(); sounds.doors(); };
    const calling = { wall: true, reach: 3, word: () => (this.open || this.trip ? null : "Take elevator"), use: open };
    this.gadgets = [
      { ...calling, at: new THREE.Vector3(CALL.x, CALL.y, CALL.z), size: 0.2 },
      { ...calling, at: new THREE.Vector3(0, 1.2, 0), size: 0.85 }, // the doors themselves
      ...FLOORS.map((to): Gadget => ({
        at: new THREE.Vector3(0, rowOf(to), PANEL.z), size: 0.2, reach: 2.2, wall: true,
        word: () => (this.trip || to === this.level || !this.inCar ? null : LEVELS[to].name),
        use: () => { this.trip = { from: this.level, to, t: 0 }; this.open = false; sounds.click(); sounds.doors(); },
      })),
    ];
    this.arrive();
  }

  /** How much gets through to you of the floor you're on, from 0 to 1. Less in the car, less again behind its doors, and nothing halfway to another floor. */
  get heard() {
    if (!this.inCar) return 1;
    return (0.3 + 0.4 * this.gap) * Math.abs(1 - 2 * (this.trip?.t ?? 0));
  }

  /** Whether the doors are still in your way. */
  get shut() {
    return this.gap < 0.75;
  }

  /** Everything over to the floor you're on. */
  private arrive() {
    const z = ELEVATOR.z + LEVELS[this.level].z;
    const heights = [CALL.z, 0, ...FLOORS.map(() => PANEL.z)];
    this.gadgets.forEach(({ at }, i) => (at.z = z + heights[i]!));
    this.panel.position.set(0, PANEL.y, z + WALL + CAR.d - 0.075);
    for (const door of this.doors) door.node.position.z = z + WALL / 2;
  }

  /** You turned up on another floor without riding there. */
  goTo(level: Level) {
    this.level = level;
    this.trip = null;
    this.open = false;
    this.gap = 0;
    this.arrive();
    this.on.changed();
  }

  animate(dt: number, you: Spot) {
    const wasShut = this.shut;
    const doors = doorsOf(this.level);
    this.inCar = inside(grow(carOf(this.level), 0.05), you.x, you.z);
    const between = this.gap > 0 && inside(grow(doors, 0.36), you.x, you.z);
    if (this.trip) {
      // Never on somebody, and never without you.
      if (between) this.open = true;
      else if (this.open) { this.open = false; sounds.doors(); }
      if (this.gap === 0 && !this.inCar) this.trip = null;
      else if (this.gap === 0) this.ride(dt);
    } else if (this.inCar || between) {
      this.open = true;
      this.waited = 0;
    } else if (this.open && (this.waited += dt) > LINGER) {
      this.open = false;
      sounds.doors();
    }
    this.gap = Math.max(0, Math.min(1, this.gap + (this.open ? dt : -dt) / SLIDE));
    const eased = this.gap * this.gap * (3 - 2 * this.gap);
    this.doors.forEach(({ node }, i) => (node.position.x = (i ? 1 : -1) * (DOORWAY.w / 4 + eased * (DOORWAY.w / 2 - 0.02))));
    this.panel.visible = this.gap > 0 || this.inCar;
    if (this.panel.visible) this.paint();
    if (this.shut !== wasShut) this.on.changed();
  }

  private ride(dt: number) {
    const trip = this.trip!;
    const { from, to } = trip;
    const seconds = RIDE * Math.min(FAR, Math.abs(LEVELS[to].number - LEVELS[from].number));
    trip.t += dt / seconds;
    if (!trip.under) {
      trip.under = true;
      if (seconds === RIDE * FAR) sounds.descend(seconds);
    }
    if (trip.t >= 0.5 && this.level !== to) {
      this.level = to;
      this.arrive();
      this.on.moved(LEVELS[to].z - LEVELS[from].z);
    }
    if (trip.t < 1) return;
    this.trip = null;
    this.open = true;
    this.waited = 0;
    sounds.ding();
    sounds.doors();
  }

  /** The number of the floor you're passing, and a button for each. */
  private paint() {
    const { trip, level } = this;
    const [from, to] = trip ? [LEVELS[trip.from].number, LEVELS[trip.to].number] : [LEVELS[level].number, LEVELS[level].number];
    const t = Math.min(1, trip?.t ?? 1), eased = Math.abs(to - from) > FAR ? t * t * (3 - 2 * t) : t;
    const now = Math.round(from + (to - from) * eased);
    const key = [now, from, to, trip?.to ?? level].join();
    if (key === this.painted) return;
    this.painted = key;
    const g = this.canvas.getContext("2d")!;
    const { width: w, height: h } = this.canvas;
    const pixel = h / PANEL.h;
    const write = (text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign) => {
      g.fillStyle = color;
      g.font = `750 ${size}px "Archivo Variable"`;
      g.textAlign = align;
      g.textBaseline = "middle";
      g.fillText(text, x, y);
    };
    g.fillStyle = "#dfe6e3";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#17302f";
    g.fillRect(20, 18, w - 40, 72);
    write(String(now), w / 2, 57, 58, "#ffb648", "center");
    if (to !== now || trip) {
      const up = to > from ? -1 : 1;
      g.beginPath();
      g.moveTo(w / 2 + 40, 54 - up * 12);
      g.lineTo(w / 2 + 72, 54 - up * 12);
      g.lineTo(w / 2 + 56, 54 + up * 14);
      g.fill();
    }
    for (const floor of FLOORS) {
      const y = (PANEL.y + PANEL.h / 2 - rowOf(floor)) * pixel;
      const lit = floor === (trip?.to ?? level);
      g.fillStyle = "#8fa09b";
      g.beginPath();
      g.arc(64, y, 40, 0, 7);
      g.fill();
      g.fillStyle = lit ? "#ffd84d" : "#f8fbf9";
      g.beginPath();
      g.arc(64, y, 33, 0, 7);
      g.fill();
      write(String(LEVELS[floor].number), 64, y + 2, LEVELS[floor].number < 0 ? 32 : 40, "#17302f", "center");
      write(LEVELS[floor].name, 118, y + 2, 30, "#17302f", "left");
    }
    this.panel.material.uniforms.map!.value.needsUpdate = true;
  }
}
