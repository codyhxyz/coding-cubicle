import * as THREE from "three";
import { around, CEILING, doorsOf, DOORWAY, ELEVATOR, grow, hillAt, LEVELS, MEADOW, PARAPET, ROOF, shaftOf, STREET, WALL, type Level, type Rect, type Solid } from "../bridge/floor.ts";
import { BUTTON, pedestal } from "./fixtures.ts";
import type { Gadget } from "./gadget.ts";
import { both, DAYLIGHT, merge, piece, placed, shapes, solid, type Cast, type Light, type Paint, type Part, type Piece } from "./kit.ts";
import { elevator } from "./lift.ts";
import { corner } from "./office.ts";
import type { Poofs } from "./poof.ts";
import { sounds } from "./sounds.ts";

/**
 * The floors above and below the office. Each is made the first time you go there, and it's so far off that nothing of it is drawn from anywhere else.
 * Everything here is measured from the same place as the office's floor plan, and then moved to its own floor as a whole.
 */

const { ball, bead, block, box, cone, plane, rod } = shapes;

const LIGHTS: Record<Level, Light> = {
  office: DAYLIGHT,
  /** Always about half an hour before sunset. */
  roof: { haze: "#a5748c", sunlight: "#6b4526", above: "#e6c6bb", below: "#a58a9f" },
  meadow: { haze: "#eef3ea", sunlight: "#3e4034", above: "#dfe3da", below: "#bccdb6" },
};
export const lightOf = (level: Level) => LIGHTS[level];

/** The same every time. */
function dice(seed: number) {
  return (from = 0, to = 1) => from + ((seed = (seed * 16807) % 2147483647) / 2147483647) * (to - from);
}
const slab = ({ x0, z0, x1, z1 }: Rect, from: number, to: number, paint: Paint): Piece =>
  piece(box, paint, { at: [(x0 + x1) / 2, (from + to) / 2, (z0 + z1) / 2], size: [x1 - x0, to - from, z1 - z0] });
const flat = ({ x0, z0, x1, z1 }: Rect, y: number, paint: Paint, texel: number, down = false): Piece =>
  piece(plane, { ...paint, tile: [(x1 - x0) / texel, (z1 - z0) / texel] }, { at: [(x0 + x1) / 2, y, (z0 + z1) / 2], size: [x1 - x0, z1 - z0, 1], turn: [down ? Math.PI / 2 : -Math.PI / 2, 0, 0] });

/** `solids` come without the elevator, and `z` like everything else here from the office's floor plan. */
type Plan = { pieces: () => Piece[]; solids: Solid[]; extras?: () => THREE.Object3D[] };

const Z = ELEVATOR.z;

/* The roof. */
const HOUSE = 2.7;
const DECK: Rect = { x0: -4.5, x1: 4.5, z0: -3.5, z1: 5.5 };
const FUSE = { x: 6.6, z: 1 };
const POSTS = [[DECK.x0, DECK.z0], [DECK.x1, DECK.z0], [DECK.x1, DECK.z1], [DECK.x0, DECK.z1]] as const;
const PLANTS = [[-5.4, 6.4], [5.4, 6.4], [-5.4, -4.4], [5.4, -4.4]] as const;
const BENCHES = [[-2.2, -2.4], [2.2, -2.4]] as const;
const OUTER = grow(ROOF, PARAPET.d);
const parapet: Rect[] = [{ ...OUTER, z1: ROOF.z0 }, { ...OUTER, z0: ROOF.z1 }, { ...ROOF, x0: OUTER.x0, x1: ROOF.x0 }, { ...ROOF, x0: ROOF.x1, x1: OUTER.x1 }];
/** The little house the elevator comes up in, on both sides of its doors. */
const jambs = (out: number): Rect[] => [{ x0: -out, x1: -DOORWAY.w / 2, z0: Z, z1: Z + WALL }, { x0: DOORWAY.w / 2, x1: out, z0: Z, z1: Z + WALL }];
const tank = { x: -8.6, z: 11.5 }, vent = { x: 8, z: 11 };

function city(): Piece[] {
  const roll = dice(99);
  return Array.from({ length: 84 }, (_, n) => {
    const a = (n / 84) * Math.PI * 2 + roll(0, 0.06), away = roll(38, 100);
    const [x, z] = [Math.sin(a) * away, Math.cos(a) * away];
    const [w, d, top] = [roll(6, 13), roll(6, 13), roll(-16, 4) + away * 0.12];
    const shade = ["#5b4a6b", "#6b5470", "#4d4663", "#7a5a6e"][n % 4]!;
    const windows = Array.from({ length: 9 }, () => {
      // On the side that faces you.
      const north = Math.abs(z) / d > Math.abs(x) / w;
      const [along, up] = [roll(-0.42, 0.42), top - roll(1, 14)];
      const at: [number, number, number] = north ? [x + along * w, up, z - Math.sign(z) * (d / 2 + 0.05)] : [x - Math.sign(x) * (w / 2 + 0.05), up, z + along * d];
      return piece(plane, { color: roll() < 0.7 ? "#ffd98a" : "#ffb36b", glow: 1 }, { at, size: [0.8, 1.1, 1], turn: [0, north ? (z > 0 ? Math.PI : 0) : x > 0 ? -Math.PI / 2 : Math.PI / 2, 0] });
    });
    const tall = top - STREET;
    return [piece(box, { color: ["#463d5c", shade], on: "check", tile: [w / 3, tall / 6] }, { at: [x, top - tall / 2, z], size: [w, tall, d] }), ...windows];
  }).flat();
}

const FLOOR = 4, KERB = 5, ROAD = 9;
/** What you only see on your way down: the front of every floor under this one, and the street. */
function below(): Piece[] {
  const roll = dice(41);
  const [w, d, cx, cz] = [OUTER.x1 - OUTER.x0, OUTER.z1 - OUTER.z0, (OUTER.x0 + OUTER.x1) / 2, (OUTER.z0 + OUTER.z1) / 2];
  const stories = Array.from({ length: -STREET / FLOOR }, (_, n) => STREET + n * FLOOR);
  const pavement = grow(OUTER, KERB), far = grow(pavement, ROAD);
  const lane = grow(pavement, ROAD / 2);
  /** All four sides of something square: each gives a place along it, from -0.5 to 0.5, and which way is out. */
  const sides = [0, 1, 2, 3].map((n) => (n * Math.PI) / 2);
  const on = (r: Rect, turn: number, along: number, out = 0): [number, number] => {
    const [half, deep] = [(n: number) => (n * (r.x1 - r.x0)) / 2, (r.z1 - r.z0) / 2 + out];
    return [cx + Math.sin(turn) * deep + Math.cos(turn) * half(along * 2), cz + Math.cos(turn) * deep - Math.sin(turn) * half(along * 2)];
  };
  const car = (x: number, z: number, turn: number, color: string) => placed(merge([
    piece(block, { color, gloss: 0.7 }, { at: [0, 0.62, 0], size: [4, 0.7, 1.75] }),
    piece(block, { color: ["#2b3140", "#56607a"], gloss: 0.9 }, { at: [-0.2, 1.2, 0], size: [2.1, 0.6, 1.5] }),
    ...both((s) => [
      piece(bead, { color: "#fff1c4", glow: 1 }, { at: [2, 0.65, s * 0.6], size: 0.16 }),
      piece(bead, { color: "#ff4a3a", glow: 1 }, { at: [-2, 0.65, s * 0.6], size: 0.13 }),
      ...both((t) => piece(rod, { color: "#1d1b24" }, { at: [t * 1.25, 0.34, s * 0.8], size: [0.34, 0.2, 0.34], turn: [Math.PI / 2, 0, 0] })),
    ]),
  ]), [x, STREET, z], turn);
  const paint = ["#d3202f", "#ffd84d", "#e9edec", "#1aa595", "#46607e", "#ffd84d"];
  return [
    slab(OUTER, STREET, 0, { color: ["#6d5f70", "#b9a9a8"], on: "tiles", tile: [12, 30] }),
    ...stories.flatMap((y, story) => [
      slab(grow(OUTER, 0.12), y + FLOOR - 0.3, y + FLOOR - 0.05, { color: "#d8c9c6" }),
      ...sides.flatMap((turn) => Array.from({ length: 8 }, (_, n) => {
        const [x, z] = on(OUTER, turn, (n - 3.5) / 8.4, 0.02);
        const lit = roll() < 0.45;
        return piece(plane, lit ? { color: ["#ffb36b", "#ffe0a0"], glow: 1 } : { color: ["#4b4a68", "#8a7f9c"], gloss: 0.8 }, { at: [x, y + (story ? 1.9 : 1.75), z], size: [1.9, story ? 2.3 : 3, 1], turn: [0, turn, 0] });
      })),
    ]),
    flat(around(cx, cz, 230, 230), STREET - 0.02, { color: "#6a6076", on: "tiles" }, 6),
    flat(far, STREET, { color: "#3f3b4a", on: "carpet" }, 3),
    slab(pavement, STREET, STREET + 0.16, { color: "#a99fa6" }),
    flat(pavement, STREET + 0.17, { color: "#b8adb2", on: "tiles" }, 1.5),
    ...sides.flatMap((turn, side) => [
      ...Array.from({ length: 12 }, (_, n) => {
        const [x, z] = on(lane, turn, (n - 5.5) / 12.5);
        return piece(box, { color: "#ffe9a3", glow: 0.5 }, { at: [x, STREET + 0.01, z], size: [1.7, 0.02, 0.2], turn: [0, turn, 0] });
      }),
      // A crossing, right outside the front door on every side.
      ...Array.from({ length: 8 }, (_, n) => {
        const [x, z] = on(pavement, turn, (n - 3.5) * 0.024, ROAD / 2);
        return piece(box, { color: "#f3eeee" }, { at: [x, STREET + 0.02, z], size: [0.45, 0.02, ROAD - 1], turn: [0, turn, 0] });
      }),
      ...[-0.33, -0.17, 0.2, 0.34].map((along, n) => {
        const near = (n + side) % 2 === 0;
        const [x, z] = on(lane, turn, along + roll(-0.03, 0.03), near ? -2.2 : 2.2);
        return car(x, z, turn + (near ? 0 : Math.PI), paint[(n + side * 3) % paint.length]!);
      }),
      ...[-0.4, -0.24, 0.24, 0.4].flatMap((along) => {
        const [x, z] = on(pavement, turn, along, -1.3), tall = roll(2.4, 3.2);
        return [
          piece(rod, { color: "#5b4038" }, { at: [x, STREET + tall / 2, z], size: [0.14, tall, 0.14] }),
          piece(shapes.clump, { color: ["#4a6b45", "#8fae5c"], on: "leaves", tile: 3 }, { at: [x, STREET + tall + 0.9, z], size: [1.5, 1.4, 1.5], turn: [0, roll(0, 3), 0] }),
        ];
      }),
      ...[-0.32, -0.1, 0.1, 0.32].flatMap((along) => {
        const [x, z] = on(pavement, turn, along, -0.5);
        return [piece(rod, { color: "#3a3540" }, { at: [x, STREET + 2.2, z], size: [0.07, 4.4, 0.07] }), piece(bead, { color: "#ffe2a0", glow: 1 }, { at: [x, STREET + 4.5, z], size: 0.32 })];
      }),
    ]),
  ];
}

/** Lamps on a wire that hangs through a little. */
const garland = ([ax, az]: readonly [number, number], [bx, bz]: readonly [number, number]) => Array.from({ length: 11 }, (_, n) => {
  const t = (n + 0.5) / 11;
  return piece(bead, { color: ["#ffe9a3", "#ffc46b"][n % 2]!, glow: 1 }, { at: [ax + (bx - ax) * t, 2.75 - Math.sin(t * Math.PI) * 0.5, az + (bz - az) * t], size: 0.055 });
});

/** Not lit and never hazy, unlike everything else. */
function sky(): THREE.Object3D[] {
  const dome = new THREE.SphereGeometry(140, 24, 24);
  const stops = [[-1, "#a5748c"], [-0.06, "#c98a86"], [0.03, "#ffb884"], [0.16, "#f08f7f"], [0.4, "#8a6596"], [1, "#2f3f73"]] as const;
  const colors = new Float32Array(dome.attributes.position!.count * 3);
  for (let i = 0; i < colors.length / 3; i++) {
    const up = dome.attributes.position!.getY(i) / 140;
    const next = Math.max(1, stops.findIndex(([at]) => up <= at));
    const [[low, from], [high, to]] = [stops[next - 1]!, stops[next]!];
    new THREE.Color(from).lerp(new THREE.Color(to), Math.max(0, (up - low) / (high - low))).toArray(colors, i * 3);
  }
  dome.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const sun = new THREE.Mesh(new THREE.CircleGeometry(9, 28), new THREE.MeshBasicMaterial({ color: "#fff0c0" }));
  sun.position.set(-26, 20, -128);
  sun.lookAt(0, 0, 0);
  return [new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })), sun];
}

const roof: Plan = {
  solids: [
    ...parapet.map((wall) => ({ ...wall, top: PARAPET.top })), ...jambs(1.45), ...PLANTS.map(([x, z]) => around(x, z, 0.7, 0.7)), ...POSTS.map(([x, z]) => around(x, z, 0.12, 0.12)),
    ...BENCHES.map(([x, z]) => ({ ...around(x, z, 2, 0.5), top: 0.45 })), around(FUSE.x, FUSE.z, 0.5, 0.5), around(tank.x, tank.z, 2.6, 2.6), around(vent.x, vent.z, 1.8, 1.4),
  ],
  pieces: () => [
    flat(ROOF, 0, { color: "#a39a9c", on: "tiles" }, 1.2),
    flat(DECK, 0.012, { color: "#a8703f", on: "wood" }, 1.6),
    ...parapet.flatMap((wall) => [slab(wall, 0, 1, { color: ["#8d7f86", "#b3a3a6"] }), slab({ x0: wall.x0 - 0.05, x1: wall.x1 + 0.05, z0: wall.z0 - 0.05, z1: wall.z1 + 0.05 }, 1, PARAPET.top, { color: "#d8c9c6" })]),
    // The elevator's house.
    ...jambs(1.6).map((r) => slab(r, 0, HOUSE, { color: ["#b9a9a8", "#dccdc8"] })),
    ...shaftOf("office").map((r) => slab(r, 0, HOUSE, { color: ["#b9a9a8", "#dccdc8"] })),
    slab({ x0: -1.8, x1: 1.8, z0: Z - 0.5, z1: Z + 2.9 }, HOUSE - 0.02, HOUSE + 0.14, { color: "#6f5f6b" }),
    ...POSTS.map(([x, z]) => piece(rod, { color: "#4a3a3a" }, { at: [x, 1.4, z], size: [0.04, 2.8, 0.04] })),
    ...POSTS.flatMap((post, n) => garland(post, POSTS[(n + 1) % 4]!)),
    ...garland(POSTS[0], POSTS[2]), ...garland(POSTS[1], POSTS[3]),
    ...BENCHES.flatMap(([x, z]) => [
      piece(block, { color: "#8d5c3a", on: "wood", tile: [2, 1] }, { at: [x, 0.42, z], size: [2, 0.07, 0.5] }),
      ...both((s) => piece(block, { color: "#4a3a3a" }, { at: [x + s * 0.8, 0.2, z], size: [0.08, 0.4, 0.42] })),
    ]),
    ...PLANTS.map(([x, z]) => corner(0, "#7a3b34").translate(x, 0, z)),
    // A water tank on legs, and what keeps the office cool.
    ...both((s) => both((t) => piece(rod, { color: "#4a3a3a" }, { at: [tank.x + s * 0.9, 0.8, tank.z + t * 0.9], size: [0.06, 1.6, 0.06] }))),
    piece(rod, { color: ["#6b4a3a", "#a8764f"], on: "stripes", tile: [1, 3] }, { at: [tank.x, 2.7, tank.z], size: [1.3, 2.2, 1.3] }),
    piece(cone, { color: "#5b4a55" }, { at: [tank.x, 4.2, tank.z], size: [1.45, 0.8, 1.45] }),
    piece(block, { color: ["#8b8f98", "#c3c0c2"], on: "stripes", tile: [1, 3] }, { at: [vent.x, 0.6, vent.z], size: [1.8, 1.2, 1.4] }),
    piece(rod, { color: "#3a3540" }, { at: [vent.x, 1.22, vent.z], size: [0.5, 0.04, 0.5] }),
    ...pedestal(FUSE.x, FUSE.z, "#ff8a2b"),
    ...city(),
    ...below(),
  ],
  extras: sky,
};

/* The meadow. */
const HIGH = 4.8;
const TROUGH = { x: 0.6, z: 2.4 }, FEEDER = { x: 1.9, z: 9.5 };
const BALES = [[-6, 3.6], [-5.1, 4.1], [7.4, -4]] as const;
const trough = hillAt(TROUGH.x, TROUGH.z);

/** Folded over the same hills you walk on. */
function grass(): Piece {
  const [w, d] = [MEADOW.x1 - MEADOW.x0, MEADOW.grass - MEADOW.z0];
  const z = (MEADOW.grass + MEADOW.z0) / 2;
  const g = new THREE.PlaneGeometry(w, d, 52, 46).rotateX(-Math.PI / 2);
  const { position } = g.attributes;
  for (let i = 0; i < position!.count; i++) position!.setY(i, hillAt(position!.getX(i), position!.getZ(i) + z));
  g.computeVertexNormals();
  return piece(g, { color: ["#5b9a4a", "#9ccf6a"], on: "leaves", tile: [w / 2.6, d / 2.6] }, { at: [0, 0.004, z] });
}

const meadowWalls: Rect[] = [
  { x0: MEADOW.x0 - WALL, x1: MEADOW.x1 + WALL, z0: MEADOW.z0 - WALL, z1: MEADOW.z0 }, { x0: MEADOW.x0 - WALL, x1: MEADOW.x0, z0: MEADOW.z0, z1: MEADOW.z1 },
  { x0: MEADOW.x1, x1: MEADOW.x1 + WALL, z0: MEADOW.z0, z1: MEADOW.z1 }, ...jambs(MEADOW.x1 + WALL),
];
const meadow: Plan = {
  solids: [...meadowWalls, around(TROUGH.x, TROUGH.z, 1.7, 0.6), around(FEEDER.x, FEEDER.z, 0.5, 0.5), ...BALES.map(([x, z]) => ({ ...around(x, z, 1, 0.7), top: hillAt(x, z) + 0.62 }))],
  pieces() {
    const roll = dice(5);
    const all: Rect = { x0: MEADOW.x0, x1: MEADOW.x1, z0: MEADOW.z0, z1: MEADOW.z1 };
    const anywhere = () => { const [x, z] = [roll(MEADOW.x0 + 0.3, MEADOW.x1 - 0.3), roll(MEADOW.z0 + 0.3, MEADOW.grass - 0.6)]; return [x, hillAt(x, z), z] as const; };
    return [
      flat({ ...all, z0: MEADOW.grass - 0.05 }, 0, { color: "#c3cdca", on: "tiles" }, 0.9),
      grass(),
      flat(all, HIGH, { color: "#dfe6e3", on: "tiles", glow: 0.8 }, 1.2, true),
      ...Array.from({ length: 50 }, (_, n) => piece(plane, { color: "#ffffff", glow: 1 }, { at: [((n % 10) - 4.5) * 2.5, HIGH - 0.012, -11.5 + Math.floor(n / 10) * 5.2], size: [1.6, 0.8, 1], turn: [Math.PI / 2, 0, 0] })),
      ...meadowWalls.map((r) => slab(r, 0, HIGH, { color: ["#ccd4d2", "#f3f6f5"], tile: 4 })),
      slab({ x0: -DOORWAY.w / 2, x1: DOORWAY.w / 2, z0: Z, z1: Z + WALL }, CEILING, HIGH, { color: "#f3f6f5" }),
      ...Array.from({ length: 260 }, () => {
        const [x, y, z] = anywhere();
        return piece(cone, { color: ["#4f8d42", "#a9d977"] }, { at: [x, y + 0.07, z], size: [0.035, roll(0.12, 0.3), 0.035], turn: [roll(-0.3, 0.3), 0, roll(-0.3, 0.3)] });
      }),
      ...Array.from({ length: 80 }, (_, n) => {
        const [x, y, z] = anywhere();
        return [piece(bead, { color: ["#ffffff", "#ffd84d", "#f78fb3"][n % 3]! }, { at: [x, y + 0.14, z], size: [0.05, 0.022, 0.05] }), piece(rod, { color: "#4f8d42" }, { at: [x, y + 0.06, z], size: [0.006, 0.14, 0.006] })];
      }).flat(),
      ...BALES.flatMap(([x, z]) => [
        piece(block, { color: ["#c9a040", "#ecca6a"], on: "stripes", tile: [1, 3] }, { at: [x, hillAt(x, z) + 0.29, z], size: [1, 0.66, 0.7] }),
        ...both((s) => piece(box, { color: "#8d5c3a" }, { at: [x + s * 0.25, hillAt(x, z) + 0.29, z], size: [0.03, 0.68, 0.72] })),
      ]),
      ...both((s) => [
        piece(block, { color: "#8d5c3a", on: "wood", tile: [2, 1] }, { at: [TROUGH.x, trough + 0.28, TROUGH.z + s * 0.24], size: [1.6, 0.3, 0.05] }),
        piece(block, { color: "#8d5c3a", on: "wood" }, { at: [TROUGH.x + s * 0.78, trough + 0.16, TROUGH.z], size: [0.06, 0.6, 0.52] }),
      ]),
      piece(box, { color: "#6d452b" }, { at: [TROUGH.x, trough + 0.18, TROUGH.z], size: [1.55, 0.05, 0.46] }),
      ...pedestal(FEEDER.x, FEEDER.z, "#58ad52"),
    ];
  },
};

const PLANS: Record<Exclude<Level, "office">, Plan> = { roof, meadow };

/** They face +z. The head hangs from where the neck starts, so it can go down to the grass. */
const COATS = [["#e9e2d3", "#fffaf0", "#8b7a68"], ["#8a6a4e", "#c39a72", "#4a3a30"], ["#5a5560", "#8f8a96", "#33303a"]] as const;
const goatBody = (coat: number) => () => {
  const [low, high, dark] = COATS[coat]!;
  return merge([
    piece(ball, { color: [low, high], on: "fur" }, { at: [0, 0.52, 0], size: [0.2, 0.2, 0.36] }),
    ...both((s) => both((t) => [
      piece(rod, { color: [dark, high], on: "fur" }, { at: [s * 0.11, 0.2, t * 0.22], size: [0.04, 0.4, 0.04] }),
      piece(rod, { color: "#2b2628" }, { at: [s * 0.11, 0.025, t * 0.22], size: [0.045, 0.05, 0.045] }),
    ])),
    piece(cone, { color: high, on: "fur" }, { at: [0, 0.68, -0.36], size: [0.05, 0.16, 0.04], turn: [-0.5, 0, 0] }),
  ]);
};
const goatHead = (coat: number) => () => {
  const [low, high, dark] = COATS[coat]!;
  return merge([
    piece(shapes.capsule, { color: high, on: "fur" }, { at: [0, 0.1, 0.05], size: [0.085, 0.09, 0.085], turn: [0.45, 0, 0] }),
    piece(ball, { color: high, on: "fur" }, { at: [0, 0.27, 0.14], size: [0.1, 0.105, 0.14] }),
    piece(ball, { color: low, on: "fur" }, { at: [0, 0.23, 0.27], size: [0.065, 0.06, 0.08] }),
    piece(bead, { color: dark }, { at: [0, 0.245, 0.345], size: [0.028, 0.016, 0.012] }),
    piece(cone, { color: low, on: "fur" }, { at: [0, 0.13, 0.27], size: [0.03, 0.12, 0.03], turn: [Math.PI, 0, 0] }),
    ...both((s) => [
      piece(bead, { color: "#23202e" }, { at: [s * 0.082, 0.3, 0.2], size: [0.016, 0.022, 0.018] }),
      piece(ball, { color: low, on: "fur" }, { at: [s * 0.14, 0.29, 0.09], size: [0.07, 0.024, 0.036], turn: [0, 0, -s * 0.35] }),
      piece(cone, { color: "#d8cbb0" }, { at: [s * 0.045, 0.42, 0.08], size: [0.022, 0.17, 0.022], turn: [-0.55, 0, 0] }),
    ]),
  ]);
};

type Goat = { root: THREE.Object3D; head: Part; x: number; z: number; yaw: number; to: { x: number; z: number }; wait: number; hop: number; size: number; middle: THREE.Vector3 };
const HERD = 7;
/** Seconds they stay at the trough. */
const MEAL = 14;

export class Floors {
  readonly gadgets: Gadget[] = [];
  private readonly made = new Set<Level>();
  private goats: Goat[] = [];
  private fed = 0;
  private hay: Part | null = null;
  private rockets: { in: number; at: THREE.Vector3 }[] = [];

  constructor(private readonly cast: Cast, private readonly scene: THREE.Object3D, private readonly poofs: Poofs) {}

  /** What you bump into there, with or without the doors of the elevator. */
  solidsOf(level: Exclude<Level, "office">, shut: boolean): Solid[] {
    const down = LEVELS[level].z;
    return [...PLANS[level].solids.map((s) => ({ ...s, z0: s.z0 + down, z1: s.z1 + down })), ...shaftOf(level), ...(shut ? [doorsOf(level)] : [])];
  }

  /** There by the time the doors open. */
  prepare(level: Exclude<Level, "office">) {
    if (this.made.has(level)) return;
    this.made.add(level);
    const { pieces, extras } = PLANS[level];
    const down = LEVELS[level].z;
    const group = new THREE.Group();
    group.position.z = down;
    group.add(new THREE.Mesh(merge([...pieces(), ...elevator("office")]), solid), ...(extras?.() ?? []));
    this.scene.add(group);
    if (level === "roof") {
      this.gadgets.push({ at: new THREE.Vector3(FUSE.x, BUTTON, down + FUSE.z), size: 0.22, reach: 2.4, word: () => (this.rockets.length ? null : "Fireworks"), use: () => this.launch() });
      return;
    }
    this.hay = this.cast.add("hay", () => piece(shapes.clump, { color: ["#c9a040", "#ecca6a"], on: "leaves", tile: 3 }, { size: [0.7, 0.14, 0.2] }), this.scene);
    this.hay.node.position.set(TROUGH.x, trough + 0.3, down + TROUGH.z);
    this.hay.show(false);
    this.gadgets.push({ at: new THREE.Vector3(FEEDER.x, BUTTON, down + FEEDER.z), size: 0.22, reach: 2.4, word: () => (this.fed > 0 ? null : "Feed"), use: () => { sounds.bell(); this.fed = MEAL; this.hay!.show(true); } });
    this.goats = Array.from({ length: HERD }, (_, n) => {
      const root = new THREE.Object3D(), size = n > 4 ? 0.6 : 1 + (n % 3) * 0.08;
      const { node } = this.cast.add(`goat${n % 3}`, goatBody(n % 3), root);
      const head = this.cast.add(`goatHead${n % 3}`, goatHead(n % 3), node);
      head.node.position.set(0, 0.58, 0.27);
      root.scale.setScalar(size);
      this.scene.add(root);
      const [x, z] = [Math.sin(n * 2.4) * (2.5 + n), 0.5 - Math.abs(Math.cos(n * 2.4)) * 7];
      const goat: Goat = { root, head, x, z, yaw: n * 1.9, to: { x, z }, wait: n, hop: 0, size, middle: new THREE.Vector3() };
      this.gadgets.push({ at: goat.middle, size: 0.42 * size, reach: 2.6, word: () => "Pet", use: () => { goat.hop = 1; goat.wait = 2; goat.to = { x: goat.x, z: goat.z }; sounds.bleat(); } });
      return goat;
    });
  }

  private launch() {
    sounds.click();
    const roll = dice(1 + Math.floor(Math.random() * 1e6));
    this.rockets = Array.from({ length: 9 }, (_, n) => ({ in: 0.5 + n * 0.62 + roll(0, 0.3), at: new THREE.Vector3(roll(-16, 16), roll(11, 19), LEVELS.roof.z - roll(16, 30)) }));
  }

  animate(dt: number, level: Level, you: { x: number; z: number }) {
    if (this.rockets.length) this.rockets = this.rockets.filter((rocket) => {
      if ((rocket.in -= dt) > 0) return true;
      this.poofs.burst(rocket.at, 7);
      sounds.boom();
      return false;
    });
    if (level !== "meadow") return;
    if (this.fed > 0 && (this.fed -= dt) <= 0) this.hay!.show(false);
    const down = LEVELS.meadow.z;
    this.goats.forEach((goat, n) => {
      const eating = this.fed > 0;
      if (eating) goat.to = { x: TROUGH.x - 0.75 + (n % 4) * 0.5, z: TROUGH.z + (n < 4 ? -1.05 : 1.05) };
      else if ((goat.wait -= dt) <= 0) {
        goat.wait = 4 + Math.random() * 7;
        goat.to = { x: -10 + Math.random() * 20, z: -12 + Math.random() * 18 };
      }
      let [dx, dz] = [goat.to.x - goat.x, goat.to.z - goat.z];
      let left = Math.hypot(dx, dz);
      const [ox, oz] = [goat.x - you.x, goat.z - (you.z - down)], near = Math.hypot(ox, oz);
      const crowded = near < 0.75 && !goat.hop;
      if (crowded) [dx, dz, left] = [ox, oz, 1]; // out of your way
      const walking = left > 0.12;
      const facing = walking ? Math.atan2(dx, dz) : eating ? Math.atan2(0, TROUGH.z - goat.z) : goat.yaw;
      goat.yaw += Math.atan2(Math.sin(facing - goat.yaw), Math.cos(facing - goat.yaw)) * (1 - Math.exp(-dt * 5));
      if (walking) {
        const step = Math.min(left, dt * (eating || crowded ? 2.2 : 0.7));
        // Round the trough and the bales, not through them.
        let x = goat.x + (dx / left) * step, z = goat.z + (dz / left) * step;
        for (const [ax, az, r] of [[TROUGH.x, TROUGH.z, 0.95], ...BALES.map(([x, z]) => [x, z, 0.9] as const)] as const) {
          const away = Math.hypot(x - ax, z - az) || 1;
          if (away < r) [x, z] = [ax + ((x - ax) / away) * r + (dz / left) * step * 0.7, az + ((z - az) / away) * r - (dx / left) * step * 0.7];
        }
        goat.x = Math.max(-12.3, Math.min(12.3, x));
        goat.z = Math.max(-13.3, Math.min(8, z));
      }
      goat.hop = Math.max(0, goat.hop - dt * 1.6);
      const t = performance.now() / 1000 + n * 1.3;
      const y = hillAt(goat.x, goat.z) + Math.abs(Math.sin(goat.hop * Math.PI * 2)) * 0.28 + (walking ? Math.abs(Math.sin(t * 9)) * 0.035 : 0);
      goat.root.position.set(goat.x, y, down + goat.z);
      goat.root.rotation.set(0, goat.yaw, walking ? Math.sin(t * 9) * 0.03 : 0);
      const grazing = !walking && !goat.hop && (eating || Math.sin(t * 0.5) > -0.3);
      const nod = grazing ? (eating ? 0.95 : 1.5) + Math.sin(t * 7) * 0.06 : Math.sin(t * 1.7) * 0.06;
      const { rotation } = goat.head.node;
      rotation.x += (nod - rotation.x) * (1 - Math.exp(-dt * 6));
      goat.middle.set(goat.x, y + 0.6 * goat.size, down + goat.z);
    });
  }
}
