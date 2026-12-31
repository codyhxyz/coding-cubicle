import * as THREE from "three";
import { around, CAVE, caveAt, CEILING, DOORWAY, ELEVATOR, LAKE, WALL, type Rect } from "../bridge/floor.ts";
import type { Gadget } from "./gadget.ts";
import { both, merge, picture, piece, placed, shapes, type Cast, type Part, type Piece } from "./kit.ts";
import { sounds } from "./sounds.ts";
import { dice, flat, jambs, type Plan } from "./storey.ts";

/** The cave under everything else. Nobody knows who put the elevator there. Measured like the other floors, from the same place as the office's floor plan. */

const { ball, bead, block, box, clump, cone, lathe, rod } = shapes;
const Z = ELEVATOR.z;
const HIGH = 8.6;

/** The large crystals each have a note, and light up when you ring them. */
const CRYSTALS = [
  { x: -3.4, z: 3.4, color: "#35e0d0", dark: "#0f6f78", note: 392 },
  { x: 3.1, z: 1.6, color: "#a98bff", dark: "#4b35a8", note: 440 },
  { x: -10.6, z: 1.2, color: "#ff7ec0", dark: "#94286c", note: 523.25 },
  { x: 9.8, z: 2.6, color: "#5fb4ff", dark: "#1f559e", note: 587.33 },
  { x: -1.6, z: -13.4, color: "#ffc65a", dark: "#a3601a", note: 659.26 },
  { x: -11.4, z: -13.2, color: "#8dffa8", dark: "#1f8a55", note: 783.99 },
] as const;
const MOLE = { x: 8.4, z: -10.8, yaw: -0.42 };
/** Down the middle of whatever it was. You can walk through it. */
const BONES = { x: 0.2, z: [0.2, -1.6, -3.4, -5.2, -7], wide: [1.9, 2.3, 2.5, 2.2, 1.7] };
const RAILS = 5.2, CART_AT = 4.6, TUNNEL = CAVE.z0 + 0.1;
const LAMPS = [[-4.4, 8.6], [4.4, 8.6], [6.5, 1.2], [3.9, -6.4], [6.5, -14.6]] as const;
const TOADSTOOLS = [[-2.2, -9.8], [-1.6, -9.1], [-12, -7.4], [-11.7, -8.3], [-9.2, -13.8], [-4.8, 0.6], [-5.5, 0.9], [11.6, -3], [12, -2.3], [2.6, -15.2]] as const;

const gem = lathe([[0, 0], [0.15, 0], [0.2, 0.12], [0.19, 0.72], [0, 1]], 6);
/** A few leaning out of one spot, the tallest in the middle. */
function cluster(color: string, dark: string, seed: number, size: number, glow: number): Piece[] {
  const roll = dice(seed);
  return Array.from({ length: 7 }, (_, n) => {
    const a = n * 2.4 + roll(0, 0.5), out = n ? roll(0.16, 0.34) : 0, tall = (n ? roll(0.5, 1.15) : 1.75) * size;
    return piece(gem, { color: [dark, color], gloss: 1, glow }, { at: [Math.sin(a) * out * size, -0.08, Math.cos(a) * out * size], size: [tall * 0.8, tall, tall * 0.8], turn: [n ? roll(0.25, 0.6) : 0.05, a, 0] });
  });
}

/** Flat faces, as if somebody had been at it with a pickaxe. */
const facets = (g: THREE.BufferGeometry) => {
  const flatly = g.index ? g.toNonIndexed() : g;
  flatly.computeVertexNormals();
  return flatly;
};

/** The rock all round, seen from inside: a box with its corners rounded off and its sides dented. */
function rock(): Piece {
  const [w, d] = [CAVE.x1 - CAVE.x0 + 5, 38], [bottom, top] = [-4, 9.6];
  const g = new THREE.BoxGeometry(2, 2, 2, 24, 11, 27);
  const { position } = g.attributes;
  for (let i = 0; i < position!.count; i++) {
    const [x, y, z] = [position!.getX(i), position!.getY(i), position!.getZ(i)];
    const round = (x ** 8 + y ** 8 + z ** 8) ** (-1 / 8);
    const dent = 1 - 0.045 * (1 + Math.sin(x * 9.1 + y * 5.3) * Math.cos(z * 11.7 - y * 3.1)) - 0.03 * (1 + Math.sin(x * 23 + z * 19 + y * 17));
    position!.setXYZ(i, x * round * dent * (w / 2), (bottom + top) / 2 + y * round * dent * ((top - bottom) / 2), z * round * dent * (d / 2) - 2.6);
  }
  const open = facets(g);
  // Turned inside out, and not where the elevator is.
  const kept: number[] = [];
  const at = open.attributes.position!;
  for (let i = 0; i < at.count; i += 3) if ((at.getZ(i) + at.getZ(i + 1) + at.getZ(i + 2)) / 3 < Z) kept.push(i, i + 2, i + 1);
  open.setIndex(kept);
  const inside = open.toNonIndexed();
  inside.computeVertexNormals();
  return piece(inside, { color: ["#4d4a68", "#2b2a44"], on: "leaves", tile: 7 });
}

/** The same bumps you walk on. */
function ground(): Piece {
  const [w, d] = [CAVE.x1 - CAVE.x0 + 4, Z - CAVE.z0 + 3];
  const z = Z - d / 2;
  const g = new THREE.PlaneGeometry(w, d, 62, 66).rotateX(-Math.PI / 2);
  const { position } = g.attributes;
  for (let i = 0; i < position!.count; i++) position!.setY(i, caveAt(position!.getX(i), position!.getZ(i) + z));
  g.computeVertexNormals();
  return piece(g, { color: ["#3f3d58", "#6a6580"], on: "leaves", tile: [w / 3, d / 3] }, { at: [0, 0, z] });
}

const RIB = new THREE.TorusGeometry(1, 0.075, 6, 12, Math.PI);
const BONE = { color: ["#b5a88e", "#efe5cc"] as [string, string], glow: 0.2 };
function bones(): Piece[] {
  const { x, z, wide } = BONES;
  const spine = (n: number) => wide[n]! * 1.12 + 0.05;
  return [
    ...z.flatMap((at, n) => [
      piece(RIB, BONE, { at: [x, -0.05, at], size: [wide[n]!, wide[n]! * 1.12, 1.5], turn: [0, 0, 0] }),
      piece(block, BONE, { at: [x, spine(n), at], size: [0.3, 0.3, 0.42] }),
      ...(n ? [piece(block, BONE, { at: [x, (spine(n) + spine(n - 1)) / 2, (at + z[n - 1]!) / 2], size: [0.24, 0.24, 0.4], turn: [Math.atan2(spine(n) - spine(n - 1), 1.8), 0, 0] })] : []),
    ]),
    // The tail, on its way down.
    ...Array.from({ length: 6 }, (_, n) => piece(block, BONE, { at: [x + n * n * 0.05, Math.max(0.12, spine(4) - 0.3 - n * 0.33), -7.7 - n * 0.55], size: [0.26 - n * 0.03, 0.26 - n * 0.03, 0.36], turn: [-0.5, -n * 0.12, 0] })),
    // The head lies next to it, looking at whoever comes out of the elevator.
    ...[placed(merge([
      piece(ball, BONE, { at: [0, 0.52, -0.25], size: [0.55, 0.46, 0.62] }),
      piece(ball, BONE, { at: [0, 0.38, 0.5], size: [0.36, 0.24, 0.66] }),
      piece(block, BONE, { at: [0, 0.07, 0.35], size: [0.5, 0.12, 1.25], turn: [0.08, 0, 0] }),
      ...both((s) => [
        piece(ball, { color: "#1b1a2a" }, { at: [s * 0.27, 0.56, 0.24], size: [0.14, 0.12, 0.13] }),
        piece(bead, { color: "#1b1a2a" }, { at: [s * 0.12, 0.47, 1.07], size: [0.05, 0.06, 0.05] }),
        ...[0.35, 0.55, 0.75, 0.92].map((along) => piece(cone, { color: "#f6efdc" }, { at: [s * 0.2, 0.17, along], size: [0.05, 0.16, 0.05], turn: [Math.PI, 0, 0] })),
      ]),
    ]), [-1.4, caveAt(-1.4, 5) - 0.03, 5], 0.35)],
  ];
}

function mine(): Piece[] {
  const wood = { color: ["#5b3d28", "#8d633f"] as [string, string], on: "wood" as const };
  const steel = { color: "#8b93a5", gloss: 0.8 };
  const from = 8.2, long = from - TUNNEL;
  const rise = (z: number) => caveAt(RAILS, z);
  return [
    ...Array.from({ length: Math.floor(long / 0.8) }, (_, n) => { const z = from - n * 0.8; return piece(block, wood, { at: [RAILS, rise(z) + 0.03, z], size: [1.3, 0.1, 0.2] }); }),
    ...Array.from({ length: Math.ceil(long / 0.8) }, (_, n) => {
      const [a, b] = [from - n * 0.8, from - (n + 1) * 0.8];
      return both((s) => piece(box, steel, { at: [RAILS + s * 0.42, (rise(a) + rise(b)) / 2 + 0.12, (a + b) / 2], size: [0.06, 0.08, 0.83], turn: [Math.atan2(rise(b) - rise(a), 0.8), 0, 0] }));
    }).flat(),
    // The cart, full.
    ...[placed(merge([
      piece(block, { color: ["#4c5468", "#79839a"], gloss: 0.5 }, { at: [0, 0.62, 0], size: [1.05, 0.62, 1.4] }),
      piece(box, { color: "#1b1a2a" }, { at: [0, 0.935, 0], size: [0.92, 0.02, 1.26] }),
      ...both((s) => [
        ...both((t) => piece(rod, { color: "#2b3140", gloss: 0.6 }, { at: [s * 0.44, 0.25, t * 0.42], size: [0.19, 0.08, 0.19], turn: [0, 0, Math.PI / 2] })),
        piece(box, { color: "#c98a3a", gloss: 0.5 }, { at: [s * 0.5, 0.9, 0], size: [0.08, 0.07, 1.42] }),
      ]),
      ...(["#35e0d0", "#a98bff", "#ff7ec0"] as const).flatMap((color, n) => cluster(color, "#2b3a6a", 7 + n, 0.36, 0.75).map((g) => g.translate((n - 1) * 0.28, 0.98, (n % 2) * 0.4 - 0.2))),
    ]), [RAILS, rise(CART_AT) + 0.02, CART_AT])],
    // Where the rails go. Nobody has been to the end.
    piece(shapes.plane, { color: "#07070f", glow: 1 }, { at: [RAILS, 1.2, TUNNEL - 0.45], size: [2.5, 2.8, 1] }),
    ...both((s) => piece(block, wood, { at: [RAILS + s * 1.25, 1.25, TUNNEL], size: [0.3, 2.7, 0.34], turn: [0, 0, s * 0.05] })),
    piece(block, wood, { at: [RAILS, 2.65, TUNNEL], size: [3.1, 0.32, 0.36] }),
    ...LAMPS.flatMap(([x, z]) => {
      const y = caveAt(x, z);
      return [
        piece(rod, wood, { at: [x, y + 1.05, z], size: [0.05, 2.2, 0.05] }), piece(box, wood, { at: [x - Math.sign(x) * 0.18, y + 2.06, z], size: [0.44, 0.05, 0.05] }),
        piece(rod, { color: "#ffcf7a", glow: 1 }, { at: [x - Math.sign(x) * 0.34, y + 1.86, z], size: [0.075, 0.17, 0.075] }),
        ...[1.76, 1.96].map((h) => piece(rod, { color: "#2b3140" }, { at: [x - Math.sign(x) * 0.34, y + h, z], size: [0.1, 0.035, 0.1] })),
      ];
    }),
  ];
}

/** In small panels, so a lamp in front of it shows. */
const concrete = ({ x0, z0, x1, z1 }: Rect, from: number) => {
  const [w, h] = [x1 - x0, HIGH + 1 - from];
  return piece(new THREE.BoxGeometry(w, h, z1 - z0, Math.ceil(w / 0.7), Math.ceil(h / 0.7), 1), { color: "#5a596d", on: "tiles", tile: [w / 1.6, h / 1.6] }, { at: [(x0 + x1) / 2, from + h / 2, (z0 + z1) / 2] });
};

type Lamp = { x: number; y: number; z: number; color: string; reach: number; power?: number };
const glows = (): Lamp[] => [
  ...CRYSTALS.map(({ x, z, color }) => ({ x, y: caveAt(x, z) + 0.9, z, color, reach: 2.7 })),
  ...LAMPS.map(([x, z]) => ({ x: x - Math.sign(x) * 0.34, y: caveAt(x, z) + 1.86, z, color: "#ffb765", reach: 2.3 })),
  ...TOADSTOOLS.map(([x, z]) => ({ x, y: caveAt(x, z) + 0.6, z, color: "#59e6c4", reach: 1.1 })),
  { x: LAKE.x, y: 0.5, z: LAKE.z, color: "#2fa9c4", reach: 4 },
  { x: RAILS, y: 1.5, z: CART_AT, color: "#b9a0ff", reach: 1.5 },
  { x: MOLE.x - 1.3, y: 1.6, z: MOLE.z + 3.4, color: "#ffe0a0", reach: 1.8 },
  // Over the elevator's doors, and in the car.
  { x: 0, y: 2.7, z: Z - 0.7, color: "#ffe6c0", reach: 3 },
  { x: 0, y: 1.9, z: Z + 1.3, color: "#fffaf0", reach: 5, power: 0.42 },
];
/** Lamps that light what's around them: once, into the colours themselves, as games did when they had no other way. */
export function bake(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const { position, normal, tint } = g.attributes as Record<string, THREE.BufferAttribute>;
  const lamps = glows().map((lamp) => ({ ...lamp, hue: new THREE.Color(lamp.color) }));
  const sum = new THREE.Color();
  for (let i = 0; i < position!.count; i++) {
    const own = tint!.getW(i);
    if (own > 0.3) continue;
    sum.setRGB(0, 0, 0);
    for (const { x, y, z, reach, hue, power = 1 } of lamps) {
      const [dx, dy, dz] = [x - position!.getX(i), y - position!.getY(i), z - position!.getZ(i)];
      const away = Math.hypot(dx, dy, dz);
      if (away > reach * 4) continue;
      const facing = (dx * normal!.getX(i) + dy * normal!.getY(i) + dz * normal!.getZ(i)) / (away || 1);
      const lit = (1.5 * power * Math.max(0.12, 0.35 + 0.65 * facing)) / (1 + (away / reach) ** 2) ** 2;
      sum.r += hue.r * lit;
      sum.g += hue.g * lit;
      sum.b += hue.b * lit;
    }
    const most = Math.max(sum.r, sum.g, sum.b), strength = Math.min(1, most);
    if (strength < 0.01) continue;
    const share = (channel: number) => 1 - strength + (strength * channel) / most;
    const bright = 1 + strength * 0.5;
    tint!.setXYZW(i, ...([tint!.getX(i) * share(sum.r) * bright, tint!.getY(i) * share(sum.g) * bright, tint!.getZ(i) * share(sum.b) * bright].map((n) => Math.min(1, n)) as [number, number, number]), Math.max(own, strength));
  }
  return g;
}

const walls: Rect[] = [
  { x0: CAVE.x0 - WALL, x1: CAVE.x1 + WALL, z0: CAVE.z0 - WALL, z1: CAVE.z0 }, { x0: CAVE.x0 - WALL, x1: CAVE.x0, z0: CAVE.z0, z1: Z },
  { x0: CAVE.x1, x1: CAVE.x1 + WALL, z0: CAVE.z0, z1: Z }, ...jambs(CAVE.x1 + WALL),
];

export const basement: Plan = {
  solids: [
    ...walls, ...CRYSTALS.map(({ x, z }) => around(x, z, 0.8, 0.8)), around(MOLE.x, MOLE.z, 3.4, 4), around(MOLE.x - 1, MOLE.z + 2.3, 2, 1.8),
    ...BONES.z.flatMap((z, n) => both((s) => around(BONES.x + s * BONES.wide[n]!, z, 0.26, 0.3))), { ...around(-1.2, 5.2, 1, 1.7), top: 0.6 },
    { ...around(RAILS, CART_AT, 1.05, 1.4), top: caveAt(RAILS, CART_AT) + 0.96 }, ...LAMPS.map(([x, z]) => around(x, z, 0.12, 0.12)),
  ],
  pieces() {
    const roll = dice(77);
    /** Along the foot of the walls, where you can't go. */
    const edge = () => { const side = Math.floor(roll(0, 3)); return side === 2 ? [roll(CAVE.x0, CAVE.x1), CAVE.z0 - roll(0, 0.8)] as const : [side ? CAVE.x1 + roll(0, 0.8) : CAVE.x0 - roll(0, 0.8), roll(CAVE.z0, Z - 1)] as const; };
    return [
      rock(), ground(),
      // The lake lights itself, a little.
      piece(new THREE.RingGeometry(0.001, 1, 44, 14).rotateX(-Math.PI / 2), { color: "#1d6480", on: "leaves", tile: 3, gloss: 1, glow: 0.28 }, { at: [LAKE.x, LAKE.y, LAKE.z], size: [LAKE.w * 1.02, 1, LAKE.d * 1.02] }),
      ...Array.from({ length: 26 }, () => { const a = roll(0, 7), out = Math.sqrt(roll()) * 0.8; return piece(bead, { color: "#9ff5ea", glow: 1 }, { at: [LAKE.x + Math.sin(a) * out * LAKE.w, LAKE.y + 0.004, LAKE.z + Math.cos(a) * out * LAKE.d], size: [roll(0.02, 0.06), 0.004, roll(0.02, 0.06)] }); }),
      // Somebody poured a wall, put in an elevator, and left.
      ...jambs(CAVE.x1 + 2.5).map((r) => concrete(r, -0.2)),
      concrete({ x0: -DOORWAY.w / 2, x1: DOORWAY.w / 2, z0: Z, z1: Z + WALL }, CEILING),
      piece(block, { color: ["#2f3044", "#4a4b63"], gloss: 0.4 }, { at: [0, 2.88, Z - 0.03], size: [2.6, 1.04, 0.1] }),
      flat(around(0, Z - 1.7, 6.4, 3.4), 0.015, { color: "#84839a", on: "tiles" }, 0.8),
      ...both((s) => piece(box, { color: "#ffd84d", on: "stripes", tile: [1, 5] }, { at: [s * 3.2, 0.02, Z - 1.7], size: [0.14, 0.02, 3.4] })),
      piece(box, { color: "#ffd84d", on: "stripes", tile: [1, 9] }, { at: [0, 0.02, Z - 3.4], size: [0.14, 0.02, 6.4], turn: [0, Math.PI / 2, 0] }),
      piece(rod, { color: "#ffe6c0", glow: 1 }, { at: [0, 2.62, Z - 0.12], size: [0.05, 1.5, 0.05], turn: [0, 0, Math.PI / 2] }),
      ...Array.from({ length: 70 }, () => { const [x, z] = edge(), size = roll(0.5, 1.5); return piece(facets(clump), { color: ["#35334d", "#5f5b7a"], on: "leaves", tile: 2 }, { at: [x, size * 0.2, z], size: [size, size * roll(0.6, 1.3), size], turn: [roll(0, 3), roll(0, 6), 0] }); }),
      ...Array.from({ length: 60 }, () => { const long = roll(0.7, 3.2), z = roll(CAVE.z0, Z - 1.5); return piece(facets(cone), { color: ["#6d688a", "#2b2a44"], on: "leaves" }, { at: [roll(CAVE.x0, CAVE.x1), HIGH + 0.4 - long / 2, z], size: [long * 0.17, long, long * 0.17], turn: [Math.PI, 0, 0] }); }),
      ...Array.from({ length: 26 }, () => { const [x, z] = edge(), tall = roll(0.8, 2.8); return piece(facets(cone), { color: ["#3a3855", "#77728f"], on: "leaves" }, { at: [x, tall / 2 - 0.1, z], size: [tall * 0.2, tall, tall * 0.2] }); }),
      // Small ones that nobody can reach, and glow-worms.
      ...Array.from({ length: 16 }, (_, n) => { const [x, z] = edge(), { color, dark } = CRYSTALS[n % CRYSTALS.length]!; return cluster(color, dark, n + 30, roll(0.5, 1), 0.7).map((g) => g.translate(x * 0.985, roll(0.2, 0.5), z)); }).flat(),
      ...Array.from({ length: 170 }, () => piece(bead, { color: ["#7ff0e0", "#a8d8ff", "#c9ffd8"][Math.floor(roll(0, 3))]!, glow: 1 }, { at: [roll(CAVE.x0, CAVE.x1), roll(HIGH - 1.4, HIGH - 0.3), roll(CAVE.z0, Z - 1)], size: roll(0.014, 0.04) })),
      ...CRYSTALS.flatMap(({ x, z }) => Array.from({ length: 6 }, (_, n) => piece(facets(clump), { color: ["#35334d", "#6a6580"], on: "leaves" }, { at: [x + Math.sin(n * 1.05) * 0.42, caveAt(x, z) + 0.03, z + Math.cos(n * 1.05) * 0.42], size: [0.24, 0.17, 0.24], turn: [0, n, 0] }))),
      ...TOADSTOOLS.flatMap(([x, z], n) => {
        const y = caveAt(x, z), tall = 0.35 + (n % 3) * 0.22;
        return [
          piece(rod, { color: ["#c9e6dc", "#eafff5"], glow: 0.35 }, { at: [x, y + tall / 2, z], size: [0.05 + tall * 0.05, tall, 0.05 + tall * 0.05] }),
          piece(lathe([[0.001, 0], [1, 0], [0.9, 0.3], [0.5, 0.62], [0, 0.72]]), { color: ["#1f9c8c", "#7ffbe0"], glow: 0.85 }, { at: [x, y + tall - 0.04, z], size: 0.2 + tall * 0.28 }),
        ];
      }),
      ...bones(), ...mine(),
    ];
  },
  extras() {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [512, 256];
    const g = canvas.getContext("2d")!;
    g.fillStyle = "rgb(232 226 206 / 0.5)";
    g.font = `800 210px "Archivo Variable"`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("-99", 256, 138);
    const number = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.7), picture(canvas, { glow: 0.8 }));
    number.position.set(-4.4, 2.5, Z - 0.02);
    number.rotation.y = Math.PI;
    return [number];
  },
};

const moleBody = () => merge([
  piece(ball, { color: ["#5d4a58", "#a58a94"], glow: 0.3, on: "fur", tile: 3 }, { at: [0, 0.75, -0.2], size: [1.5, 1.3, 1.85] }),
  piece(cone, { color: "#e79aa4" }, { at: [0, 0.2, -2.15], size: [0.13, 0.7, 0.13], turn: [-1.3, 0, 0] }),
]);
const moleHead = () => merge([
  piece(ball, { color: ["#5d4a58", "#a58a94"], glow: 0.3, on: "fur", tile: 2 }, { at: [0, 0.72, 0], size: [0.98, 0.82, 0.92] }),
  piece(ball, { color: ["#d9b8ae", "#f5dccf"], glow: 0.4, on: "fur" }, { at: [0, 0.5, 0.72], size: [0.5, 0.36, 0.55] }),
  piece(ball, { color: "#ff8fa6", gloss: 0.8, glow: 0.5 }, { at: [0, 0.62, 1.27], size: [0.17, 0.14, 0.12] }),
  // Asleep on the job, helmet and all.
  piece(lathe([[0.86, 0], [0.8, 0.08], [0.7, 0.36], [0.42, 0.62], [0, 0.72]], 18), { color: ["#e0a21c", "#ffd84d"], gloss: 0.8, glow: 0.5 }, { at: [0, 1.12, -0.08], turn: [0.1, 0, 0] }),
  piece(rod, { color: "#e0a21c", gloss: 0.6, glow: 0.45 }, { at: [0, 1.14, 0.02], size: [0.98, 0.05, 1.02], turn: [0.1, 0, 0] }),
  piece(rod, { color: "#3a3540" }, { at: [0, 1.44, 0.6], size: [0.2, 0.16, 0.2], turn: [Math.PI / 2 - 0.2, 0, 0] }),
  piece(ball, { color: "#fff1c4", glow: 1 }, { at: [0, 1.45, 0.69], size: [0.16, 0.16, 0.05] }),
  ...both((s) => [0.1, -0.12].map((tip) => piece(rod, { color: "#d8c4c0" }, { at: [s * 0.55, 0.52 + tip * 0.5, 0.95], size: [0.008, 0.5, 0.008], turn: [0, 0, Math.PI / 2 + s * tip * 2] }))),
]);
const molePaw = () => merge([
  piece(ball, { color: ["#d9808e", "#f7b3b8"], glow: 0.4 }, { at: [0, 0.18, 0], size: [0.42, 0.2, 0.36] }),
  ...[-0.27, -0.09, 0.09, 0.27].map((x) => piece(cone, { color: "#f3ead8", gloss: 0.4 }, { at: [x, 0.13, 0.42 - Math.abs(x) * 0.3], size: [0.07, 0.3, 0.07], turn: [Math.PI / 2 + 0.2, 0, 0] })),
]);
const LID = new THREE.TorusGeometry(0.14, 0.028, 6, 10, Math.PI);
const lids = () => merge(both((s) => piece(LID, { color: "#231c2a" }, { at: [s * 0.42, 0.88, 0.8], turn: [0, s * 0.45, Math.PI] })));
const eyes = () => merge(both((s) => [
  piece(ball, { color: "#1d1826", gloss: 1 }, { at: [s * 0.42, 0.86, 0.8], size: [0.13, 0.17, 0.08], turn: [0, s * 0.45, 0] }),
  piece(bead, { color: "#ffffff", glow: 1 }, { at: [s * 0.42 + 0.03, 0.93, 0.885], size: 0.035 }),
]));

/** A soft round light on the ground, for as long as a crystal rings. */
function halo(color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d")!;
  const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, "#fff");
  fade.addColorStop(0.35, "#888");
  fade.addColorStop(1, "#000");
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  mesh.visible = false;
  return mesh;
}

/** Seconds a crystal rings, and the mole stays awake. */
const RING = 3.2, AWAKE = 3.5;
type Crystal = { asleep: Part; awake: Part; halos: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[]; left: number };

/** What moves down there. */
export class Depths {
  readonly gadgets: Gadget[] = [];
  private readonly crystals: Crystal[];
  private readonly mole: { body: Part; head: Part; shut: Part; open: Part };
  private awake = 0;
  private age = 0;

  constructor(cast: Cast, scene: THREE.Object3D, down: number) {
    this.crystals = CRYSTALS.map(({ x, z, color, dark, note }, n) => {
      const y = caveAt(x, z);
      const make = (glow: number, bottom: string, top: string) => () => merge(cluster(top, bottom, n + 3, 1, glow));
      const [asleep, awake] = [cast.add(`crystal${n}`, make(0.6, dark, color), scene), cast.add(`crystalLit${n}`, make(1, color, "#ffffff"), scene)];
      for (const { node } of [asleep, awake]) node.position.set(x, y, down + z);
      awake.show(false);
      // One lies on the ground and one stands behind it, facing you.
      const halos = [halo(color), halo(color)];
      halos[0]!.rotation.x = -Math.PI / 2;
      halos[0]!.position.set(x, y + 0.32, down + z);
      halos[1]!.position.set(x, y + 0.9, down + z);
      scene.add(...halos);
      const crystal: Crystal = { asleep, awake, halos, left: 0 };
      this.gadgets.push({ at: new THREE.Vector3(x, y + 0.85, down + z), size: 0.6, reach: 3, word: () => "Ring", use: () => { crystal.left = RING; sounds.crystal(note); } });
      return crystal;
    });
    const root = new THREE.Object3D();
    root.position.set(MOLE.x, caveAt(MOLE.x, MOLE.z), down + MOLE.z);
    root.rotation.y = MOLE.yaw;
    scene.add(root);
    const body = cast.add("moleBody", moleBody, root), head = cast.add("moleHead", moleHead, root);
    head.node.position.set(0, 0, 1.6);
    for (const s of [1, -1]) cast.add("molePaw", molePaw, root).node.position.set(s * 1.12, -0.02, 2.05);
    this.mole = { body, head, shut: cast.add("moleLids", lids, head.node), open: cast.add("moleEyes", eyes, head.node) };
    this.mole.open.show(false);
    root.updateMatrixWorld(true);
    this.gadgets.push({ at: head.node.localToWorld(new THREE.Vector3(0, 0.75, 0.6)), size: 1.1, reach: 5, word: () => (this.awake > 0 ? null : "Pet"), use: () => { this.awake = AWAKE; sounds.grunt(); } });
  }

  animate(dt: number, camera: { x: number; z: number }) {
    this.age += dt;
    for (const crystal of this.crystals) {
      if (crystal.left <= 0) continue;
      const left = (crystal.left = Math.max(0, crystal.left - dt)) / RING;
      const since = (1 - left) * RING;
      crystal.awake.show(left > 0.35);
      crystal.asleep.show(left <= 0.35);
      const swell = 1 + Math.sin(since * 34) * 0.018 * left + Math.max(0, 0.1 - since) * 0.8;
      for (const { node } of [crystal.awake, crystal.asleep]) node.scale.setScalar(swell);
      crystal.halos.forEach((mesh, n) => {
        mesh.visible = left > 0;
        mesh.material.opacity = left ** 1.5 * (n ? 0.5 : 0.7);
        mesh.scale.setScalar(n ? 1.6 : 1.2 + (1 - left) * 4);
        if (n) mesh.rotation.y = Math.atan2(camera.x - mesh.position.x, camera.z - mesh.position.z);
      });
    }
    const was = this.awake > 0;
    this.awake = Math.max(0, this.awake - dt);
    const up = this.awake > 0;
    if (up !== was || up) {
      this.mole.open.show(up);
      this.mole.shut.show(!up);
    }
    const breath = Math.sin(this.age * 1.25);
    this.mole.body.node.scale.set(1 + breath * 0.012, 1 + breath * 0.035, 1 + breath * 0.01);
    const { rotation, position } = this.mole.head.node;
    // Up for a look at who that was, and back down.
    const lift = up ? Math.min(1, (AWAKE - this.awake) * 4, this.awake * 1.5) : 0;
    rotation.x = -lift * 0.16 + breath * 0.012;
    rotation.z = lift * Math.sin(this.age * 3) * 0.05;
    position.y = lift * 0.16 + breath * 0.02;
  }
}
