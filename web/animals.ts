import * as THREE from "three";
import { coatOf, speciesOf } from "../bridge/looks.ts";
import { both, merge, piece, placed, shapes, type Layer, type Paint, type Piece, type Vec } from "./kit.ts";

/**
 * Who the villagers are. A head is a sphere pushed into shape by a function of direction,
 * and the painted face is a patch of that same surface, so features always sit on the sculpt.
 */

const RAD = Math.PI / 180;
const INK = "#23202e";

type Skull = {
  wide: number;
  tall: number;
  deep: number;
  cheeks: number;
  /** How far the snout sticks out, its half-angles, and how low it sits, in degrees. */
  snout: { reach: number; across: number; up: number; at: number };
  /** Eyes that bulge above the head, as on a frog. */
  bulge?: { across: number; up: number; by: number };
};

/** `paws` are for whoever has arms and feet of another colour than the rest. */
type Coat = { fur: string; light: string; accent: string; paws?: string };
type Brush = {
  spot(across: number, up: number, rx: number, ry: number, color: string, tilt?: number): void;
  line(points: [number, number][], width: number, color: string): void;
};
type Species = {
  skull: Skull;
  coats: [Coat, Coat, Coat];
  /** `masked` eyes sit in dark fur, so they get a light rim and close in a light line. */
  eyes: { across: number; up: number; masked?: true };
  /** Height of the mouth, or null when a beak does the talking. */
  mouth: number | null;
  /** A mouth from cheek to cheek. */
  grin?: true;
  /** Hertz. The bigger they are in the wild, the lower. */
  voice: number;
  extras(coat: Coat): Piece[];
  markings?(brush: Brush, coat: Coat): void;
  tail(coat: Coat): Piece[];
};

const bell = (x: number, width: number) => Math.exp(-(x * x) / (2 * width * width));

/** A point on the head, `across` and `up` in degrees from straight ahead. */
function onSkull(skull: Skull, across: number, up: number, lift = 0): THREE.Vector3 {
  const a = across * RAD, u = up * RAD;
  const dir = new THREE.Vector3(Math.sin(a) * Math.cos(u), Math.sin(u), Math.cos(a) * Math.cos(u));
  const puff = 1 + skull.cheeks * bell(up + 18, 24);
  const p = new THREE.Vector3(dir.x * skull.wide * puff, dir.y * skull.tall, dir.z * skull.deep * (dir.z > 0 ? puff : 0.94));
  const snout = bell(across, skull.snout.across) * bell(up - skull.snout.at, skull.snout.up);
  p.z += snout * skull.snout.reach;
  if (skull.bulge) {
    const { across: ea, up: eu, by } = skull.bulge;
    p.addScaledVector(dir, by * (bell(across - ea, 13) + bell(across + ea, 13)) * bell(up - eu, 14));
  }
  return p.addScaledVector(dir, lift);
}

function skin(skull: Skull, [left, right]: [number, number], [low, high]: [number, number], columns: number, rows: number, lift = 0) {
  const g = new THREE.PlaneGeometry(1, 1, columns, rows);
  const { position, normal, uv } = g.attributes as Record<string, THREE.BufferAttribute>;
  for (let i = 0; i < position!.count; i++) {
    const across = left + (right - left) * uv!.getX(i);
    const up = low + (high - low) * uv!.getY(i);
    const p = onSkull(skull, across, up, lift);
    const n = onSkull(skull, across + 1, up).sub(onSkull(skull, across - 1, up)).cross(onSkull(skull, across, up + 1).sub(onSkull(skull, across, up - 1))).normalize();
    position!.setXYZ(i, p.x, p.y, p.z);
    normal!.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

const { ball, bead, cone, rod, capsule, block } = shapes;
const fur = (color: string, darker = 0.86): Paint => ({ color: [shade(color, darker), color], on: "fur", tile: [3, 2] });
export const shade = (color: string, by: number) => `#${new THREE.Color(color).multiplyScalar(by).getHexString()}`;

const nose = (skull: Skull, color: string, [w, h, d]: Vec) => {
  const p = onSkull(skull, 0, skull.snout.at + 5);
  return piece(ball, { color, gloss: 0.8 }, { at: [0, p.y, p.z - d * 0.35], size: [w, h, d] });
};
const pointedEar = (s: number, coat: Coat, [x, y, z]: Vec, [w, h]: [number, number], lean: number, tip?: string) => [
  piece(cone, fur(coat.fur), { at: [x * s, y, z], size: [w, h, w * 0.6], turn: [0, 0, -lean * s] }),
  piece(cone, { color: coat.accent }, { at: [x * s * 0.985, y - h * 0.06, z + w * 0.34], size: [w * 0.6, h * 0.76, w * 0.34], turn: [0.08, 0, -lean * s] }),
  ...(tip ? [piece(cone, { color: tip }, { at: [(x + Math.sin(lean) * h * 0.34) * s, y + Math.cos(lean) * h * 0.34, z], size: [w * 0.36, h * 0.36, w * 0.24], turn: [0, 0, -lean * s] })] : []),
];
const roundEar = (s: number, coat: Coat, [x, y, z]: Vec, r: number, thick = 0.4) => [
  piece(ball, fur(coat.fur), { at: [x * s, y, z], size: [r, r, r * thick] }),
  piece(ball, { color: coat.accent }, { at: [x * s, y - r * 0.05, z + r * thick * 0.55], size: [r * 0.66, r * 0.66, r * thick * 0.6] }),
];
const strandTail = (color: string, tip = color) => [
  piece(capsule, fur(color), { at: [0.05, 0.1, -0.16], size: [0.045, 0.1, 0.045], turn: [-1.0, 0, 0] }),
  piece(capsule, fur(color), { at: [0.05, 0.3, -0.26], size: [0.04, 0.1, 0.04], turn: [0.15, 0, 0] }),
  piece(ball, { color: tip }, { at: [0.05, 0.45, -0.23], size: 0.055 }),
];
/** A spike on the head, pointing straight out of it unless `sweep` lays it back. */
const spike = (skull: Skull, across: number, up: number, [w, h]: [number, number], paint: Paint, sweep = 0) => {
  const root = onSkull(skull, across, up);
  const out = new THREE.Vector3(Math.sin(across * RAD) * Math.cos(up * RAD), Math.sin(up * RAD), Math.cos(across * RAD) * Math.cos(up * RAD) - sweep).normalize();
  const turn = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), out), "YXZ");
  return piece(cone, paint, { at: root.addScaledVector(out, h * 0.32).toArray(), size: [w, h, w], turn: [turn.x, turn.y, turn.z] });
};
const puffTail = (color: string, r = 0.13) => [piece(ball, fur(color), { at: [0, 0.06, -0.08], size: r })];

const skull = (wide: number, tall: number, deep: number, cheeks: number, reach: number, across: number, up: number, at: number, bulge?: Skull["bulge"]): Skull =>
  ({ wide, tall, deep, cheeks, snout: { reach, across, up, at }, bulge });

const CAT = skull(0.52, 0.44, 0.45, 0.07, 0.07, 14, 9, -15);
const RABBIT = skull(0.47, 0.45, 0.44, 0.07, 0.07, 13, 10, -14);
const BEAR = skull(0.54, 0.47, 0.47, 0.05, 0.13, 17, 13, -15);
const FROG = skull(0.56, 0.4, 0.47, 0.05, 0.03, 34, 12, -18, { across: 30, up: 48, by: 0.16 });
const DUCK = skull(0.46, 0.47, 0.44, 0.06, 0.02, 16, 12, -8);
const MOUSE = skull(0.45, 0.42, 0.44, 0.08, 0.13, 12, 10, -13);
const PIG = skull(0.55, 0.45, 0.46, 0.08, 0.06, 15, 12, -10);
const DOG = skull(0.48, 0.45, 0.46, 0.03, 0.15, 16, 13, -14);
const FOX = skull(0.5, 0.42, 0.44, 0.13, 0.17, 12, 10, -14);
const KOALA = skull(0.52, 0.46, 0.45, 0.07, 0.06, 18, 12, -14);
const PENGUIN = skull(0.48, 0.48, 0.45, 0.05, 0.02, 14, 12, -8);
const SHEEP = skull(0.42, 0.43, 0.44, 0.03, 0.11, 15, 14, -14);

const ELEPHANT = skull(0.49, 0.47, 0.45, 0.04, 0.05, 14, 16, -12);
const LION = skull(0.47, 0.43, 0.46, 0.05, 0.12, 17, 11, -15);
const RACCOON = skull(0.51, 0.41, 0.44, 0.12, 0.15, 12, 10, -14);
const PANDA = skull(0.55, 0.47, 0.47, 0.07, 0.09, 16, 12, -15);
const OWL = skull(0.53, 0.46, 0.43, 0.03, 0.02, 14, 12, -8);
const AXOLOTL = skull(0.57, 0.38, 0.45, 0.05, 0.03, 34, 12, -18);
const HEDGEHOG = skull(0.44, 0.41, 0.43, 0.07, 0.19, 12, 10, -12);
const DEER = skull(0.43, 0.43, 0.45, 0.04, 0.17, 14, 13, -15);
const COW = skull(0.49, 0.45, 0.46, 0.02, 0.13, 24, 13, -17);
const MONKEY = skull(0.47, 0.45, 0.45, 0.07, 0.08, 20, 12, -16);
const CROCODILE = skull(0.48, 0.36, 0.44, 0.04, 0.05, 24, 12, -14, { across: 27, up: 40, by: 0.16 });
const PARROT = skull(0.46, 0.48, 0.44, 0.05, 0.02, 14, 12, -8);

const SPECIES: Species[] = [
  {
    skull: CAT, eyes: { across: 25, up: 3 }, mouth: -25, voice: 330,
    coats: [{ fur: "#eb9c4a", light: "#fff3df", accent: "#f2a7a0" }, { fur: "#6f7488", light: "#e9ebf0", accent: "#d99aa6" }, { fur: "#f2e8d5", light: "#fffaf0", accent: "#c98d62" }],
    extras: (coat) => [...both((s) => pointedEar(s, coat, [0.3, 0.44, 0], [0.17, 0.36], 0.32)), nose(CAT, "#c8606a", [0.045, 0.032, 0.03])],
    markings: (b, coat) => {
      b.spot(0, -19, 21, 14, coat.light);
      for (const [x, tall] of [[-9, 15], [0, 19], [9, 15]] as const) b.line([[x, 58], [x * 0.8, 58 - tall]], 4.2, shade(coat.fur, 0.72));
      for (const s of [1, -1]) for (const up of [-8, -17]) b.line([[s * 58, up], [s * 72, up + 3]], 3, shade(coat.fur, 0.72));
    },
    tail: (coat) => strandTail(coat.fur, shade(coat.fur, 0.72)),
  },
  {
    skull: RABBIT, eyes: { across: 25, up: 3 }, mouth: -23, voice: 390,
    coats: [{ fur: "#f7f1ea", light: "#ffffff", accent: "#f3b5b4" }, { fur: "#b98a66", light: "#f6e7d2", accent: "#eab6a4" }, { fur: "#97a5cb", light: "#eef1fa", accent: "#f0c0cd" }],
    extras: (coat) => [
      ...both((s) => [
        piece(capsule, fur(coat.fur), { at: [0.17 * s, 0.72, -0.03], size: [0.095, 0.24, 0.06], turn: [-0.08, 0, -0.16 * s] }),
        piece(capsule, { color: coat.accent }, { at: [0.17 * s, 0.71, 0.018], size: [0.052, 0.2, 0.03], turn: [-0.08, 0, -0.16 * s] }),
      ]),
      nose(RABBIT, "#d77a86", [0.04, 0.03, 0.03]),
    ],
    markings: (b, coat) => b.spot(0, -18, 19, 13, coat.light),
    tail: (coat) => puffTail(coat.light),
  },
  {
    skull: BEAR, eyes: { across: 24, up: 7 }, mouth: -28, voice: 165,
    coats: [{ fur: "#8d5c3a", light: "#ecd0a2", accent: "#c99468" }, { fur: "#454b60", light: "#c9cbd6", accent: "#7e8499" }, { fur: "#dba95f", light: "#fbe8c0", accent: "#b97f42" }],
    extras: (coat) => [...both((s) => roundEar(s, coat, [0.37, 0.38, -0.02], 0.165)), nose(BEAR, INK, [0.085, 0.06, 0.05])],
    markings: (b, coat) => b.spot(0, -17, 25, 18, coat.light),
    tail: (coat) => puffTail(coat.fur, 0.1),
  },
  {
    skull: FROG, eyes: { across: 30, up: 47 }, mouth: -14, grin: true, voice: 205,
    coats: [{ fur: "#62b24b", light: "#eef3b6", accent: "#4a9440" }, { fur: "#3f9f92", light: "#e6f3cf", accent: "#2f7f78" }, { fur: "#c3c445", light: "#fbf6c8", accent: "#94a032" }],
    extras: () => both((s) => piece(bead, { color: "#2f4b2c" }, { at: [0.045 * s, 0.0, 0.47], size: [0.014, 0.012, 0.01] })),
    markings: (b, coat) => {
      b.spot(0, -36, 70, 24, coat.light);
      for (const s of [1, -1]) b.spot(s * 30, 47, 16, 15, "#fbfbf2");
    },
    tail: () => [],
  },
  {
    skull: DUCK, eyes: { across: 28, up: 10 }, mouth: null, voice: 350,
    coats: [{ fur: "#f8d352", light: "#fff2b8", accent: "#ef8e2b" }, { fur: "#f6f5ef", light: "#ffffff", accent: "#f0a02e" }, { fur: "#3f8a69", light: "#e8efe4", accent: "#e8b13c" }],
    extras: (coat) => [
      piece(ball, { color: coat.accent, gloss: 0.4 }, { at: [0, -0.06, 0.5], size: [0.2, 0.055, 0.2], turn: [-0.08, 0, 0] }),
      piece(ball, { color: shade(coat.accent, 0.8) }, { at: [0, -0.12, 0.45], size: [0.15, 0.04, 0.16], turn: [0.14, 0, 0] }),
      ...[-0.5, 0, 0.5].map((t) => piece(cone, fur(coat.fur), { at: [t * 0.12, 0.52, -0.05], size: [0.05, 0.22, 0.05], turn: [-0.5, 0, -t] })),
    ],
    tail: (coat) => [piece(cone, fur(coat.fur), { at: [0, 0.1, -0.18], size: [0.12, 0.3, 0.07], turn: [-1.0, 0, 0] })],
  },
  {
    skull: MOUSE, eyes: { across: 25, up: 5 }, mouth: -24, voice: 440,
    coats: [{ fur: "#a4a9b8", light: "#f1eef0", accent: "#e9b6b8" }, { fur: "#e6c5ad", light: "#fff6ea", accent: "#e79f97" }, { fur: "#7d6a94", light: "#e7def0", accent: "#d79fbf" }],
    extras: (coat) => [...both((s) => roundEar(s, coat, [0.43, 0.36, -0.03], 0.25, 0.22)), nose(MOUSE, "#d3727c", [0.05, 0.042, 0.04])],
    markings: (b, coat) => b.spot(0, -18, 19, 13, coat.light),
    tail: (coat) => strandTail(coat.accent),
  },
  {
    skull: PIG, eyes: { across: 28, up: 7 }, mouth: -28, voice: 215,
    coats: [{ fur: "#f2a7a3", light: "#ffd3cb", accent: "#dd8088" }, { fur: "#d9778a", light: "#f6b7bd", accent: "#b95a70" }, { fur: "#8c6550", light: "#d3a68c", accent: "#6c4b3c" }],
    extras: (coat) => {
      const front = onSkull(PIG, 0, PIG.snout.at).z;
      return [
        ...both((s) => [
          piece(cone, fur(coat.fur), { at: [0.3 * s, 0.4, 0.1], size: [0.15, 0.24, 0.07], turn: [0.75, 0, -0.45 * s] }),
          piece(bead, { color: shade(coat.accent, 0.62) }, { at: [0.052 * s, -0.08, front + 0.085], size: [0.02, 0.032, 0.012] }),
        ]),
        piece(rod, { color: [coat.accent, coat.light] }, { at: [0, -0.08, front + 0.03], size: [0.135, 0.11, 0.1], turn: [Math.PI / 2, 0, 0] }),
      ];
    },
    tail: (coat) => [piece(shapes.ring, { color: coat.accent }, { at: [0, 0.08, -0.12], size: 0.06, turn: [0, 0.8, 0] })],
  },
  {
    skull: DOG, eyes: { across: 24, up: 7 }, mouth: -28, voice: 240,
    coats: [{ fur: "#ead4ab", light: "#fffaf0", accent: "#8a5a3a" }, { fur: "#8b5a3c", light: "#f2ddbf", accent: "#5b3826" }, { fur: "#f6f2ea", light: "#ffffff", accent: "#3e3b48" }],
    extras: (coat) => [
      ...both((s) => piece(ball, fur(coat.accent), { at: [0.47 * s, 0.08, -0.02], size: [0.09, 0.3, 0.17], turn: [0, 0, 0.22 * s] })),
      nose(DOG, INK, [0.075, 0.055, 0.05]),
    ],
    markings: (b, coat) => {
      b.spot(0, -17, 22, 17, coat.light);
      b.spot(0, 34, 6, 30, coat.light);
      b.spot(27, 9, 17, 19, coat.accent);
    },
    tail: (coat) => [piece(capsule, fur(coat.fur), { at: [0, 0.18, -0.14], size: [0.06, 0.13, 0.06], turn: [-0.6, 0, 0] })],
  },
  {
    skull: FOX, eyes: { across: 25, up: 5 }, mouth: -25, voice: 300,
    coats: [{ fur: "#e2752f", light: "#fff4e2", accent: "#3a2a2c" }, { fur: "#8d95a8", light: "#f7f7fa", accent: "#363a4a" }, { fur: "#f3ede2", light: "#ffffff", accent: "#7a6a63" }],
    extras: (coat) => [...both((s) => pointedEar(s, coat, [0.29, 0.46, -0.02], [0.19, 0.44], 0.26, coat.accent)), nose(FOX, INK, [0.05, 0.038, 0.035])],
    markings: (b, coat) => {
      for (const s of [1, -1]) b.spot(s * 40, -24, 36, 21, coat.light, s * 0.35);
      b.spot(0, -23, 17, 14, coat.light);
    },
    tail: (coat) => [
      piece(ball, fur(coat.fur), { at: [0.05, 0.2, -0.28], size: [0.13, 0.27, 0.13], turn: [-0.7, 0, 0] }),
      piece(ball, { color: coat.light }, { at: [0.05, 0.36, -0.44], size: [0.09, 0.13, 0.09], turn: [-0.7, 0, 0] }),
    ],
  },
  {
    skull: KOALA, eyes: { across: 27, up: 6 }, mouth: -31, voice: 255,
    coats: [{ fur: "#9aa0ad", light: "#e9e9ee", accent: "#f0d3d3" }, { fur: "#8b7f93", light: "#e8dfe8", accent: "#e8bfcf" }, { fur: "#b7a48d", light: "#f3e9d8", accent: "#f0cdb4" }],
    extras: (coat) => [
      ...both((s) => [
        ...roundEar(s, coat, [0.52, 0.2, -0.05], 0.24, 0.45),
        piece(ball, { color: coat.light }, { at: [0.6 * s, 0.05, 0.02], size: [0.1, 0.09, 0.07] }),
      ]),
      piece(ball, { color: "#2b2a38", gloss: 0.7 }, { at: [0, -0.04, 0.48], size: [0.085, 0.13, 0.06] }),
    ],
    tail: (coat) => puffTail(coat.fur, 0.09),
  },
  {
    skull: PENGUIN, eyes: { across: 24, up: 4 }, mouth: null, voice: 310,
    coats: [{ fur: "#36456b", light: "#fbfaf4", accent: "#f0a236" }, { fur: "#2d2f3d", light: "#f7f4ea", accent: "#ea7a3c" }, { fur: "#6e9cc4", light: "#ffffff", accent: "#f4b942" }],
    extras: (coat) => [
      piece(cone, { color: coat.accent, gloss: 0.4 }, { at: [0, -0.07, 0.5], size: [0.085, 0.2, 0.06], turn: [Math.PI / 2, 0, 0] }),
      piece(cone, fur(coat.fur), { at: [0, 0.5, -0.08], size: [0.07, 0.2, 0.07], turn: [-0.9, 0, 0] }),
    ],
    markings: (b, coat) => {
      for (const s of [1, -1]) b.spot(s * 24, 2, 23, 25, coat.light);
      b.spot(0, -30, 40, 22, coat.light);
    },
    tail: (coat) => [piece(cone, fur(coat.fur), { at: [0, 0.02, -0.14], size: [0.1, 0.2, 0.05], turn: [-1.3, 0, 0] })],
  },
  {
    skull: SHEEP, eyes: { across: 25, up: 2 }, mouth: -28, voice: 285,
    coats: [{ fur: "#f3dcc6", light: "#fbf6ea", accent: "#e8b5a5" }, { fur: "#4c4552", light: "#f4efe6", accent: "#7a6a78" }, { fur: "#f0dccd", light: "#f2bccb", accent: "#e59fb0" }],
    extras: (coat) => {
      const wool: Paint = { color: [shade(coat.light, 0.86), coat.light], on: "fur", tile: [2, 2] };
      const curls: Vec[] = [[0, 0.42, 0.12], [0.2, 0.37, 0.12], [-0.2, 0.37, 0.12], [0.34, 0.22, 0], [-0.34, 0.22, 0], [0.12, 0.45, -0.1], [-0.12, 0.45, -0.1], [0.38, 0.02, -0.12], [-0.38, 0.02, -0.12], [0.2, 0.3, -0.26], [-0.2, 0.3, -0.26], [0.26, 0.02, -0.33], [-0.26, 0.02, -0.33], [0, 0.12, -0.4]];
      return [
        ...curls.map((at) => piece(ball, wool, { at, size: 0.185 })),
        ...both((s) => piece(ball, fur(coat.fur), { at: [0.52 * s, 0.03, 0.02], size: [0.16, 0.07, 0.1], turn: [0, 0, -0.3 * s] })),
        nose(SHEEP, "#6b4a52", [0.05, 0.032, 0.03]),
      ];
    },
    tail: (coat) => puffTail(coat.light, 0.12),
  },
  {
    skull: ELEPHANT, eyes: { across: 28, up: 7 }, mouth: null, voice: 140,
    coats: [{ fur: "#9dabc2", light: "#fdf8ea", accent: "#e6b3bb" }, { fur: "#d6a0ae", light: "#fff8ee", accent: "#f3cdd0" }, { fur: "#b5a48f", light: "#fdf6e4", accent: "#e2bda4" }],
    extras: (coat) => {
      const trunk = new THREE.CatmullRomCurve3([[-0.05, 0.4], [-0.18, 0.52], [-0.3, 0.55], [-0.39, 0.61], [-0.4, 0.7], [-0.33, 0.76]].map(([y, z]) => new THREE.Vector3(0, y, z))).getPoints(13);
      return [
        ...both((s) => [
          piece(ball, fur(coat.fur), { at: [0.57 * s, 0.05, -0.08], size: [0.28, 0.34, 0.06], turn: [0, -0.35 * s, 0.12 * s] }),
          piece(ball, { color: coat.accent }, { at: [0.575 * s, 0.03, -0.045], size: [0.2, 0.25, 0.045], turn: [0, -0.35 * s, 0.12 * s] }),
          piece(cone, { color: coat.light, gloss: 0.4 }, { at: [0.15 * s, -0.24, 0.47], size: [0.034, 0.17, 0.034], turn: [2.5, 0, 0.12 * s] }),
        ]),
        ...trunk.map((at, i) => piece(ball, { color: shade(coat.fur, i % 3 === 2 ? 0.86 : 0.95), on: "fur" }, { at: at.toArray(), size: 0.145 - i * 0.006 })),
        ...[-0.4, 0, 0.4].map((t) => piece(cone, fur(shade(coat.fur, 0.7)), { at: [t * 0.12, 0.5, 0], size: [0.022, 0.13, 0.022], turn: [-0.2, 0, -t] })),
      ];
    },
    tail: (coat) => strandTail(coat.fur, shade(coat.fur, 0.6)),
  },
  {
    skull: LION, eyes: { across: 24, up: 5 }, mouth: -26, voice: 155,
    coats: [{ fur: "#ecb75c", light: "#fff2d6", accent: "#a4522b" }, { fur: "#f4ead8", light: "#ffffff", accent: "#d9ad6c" }, { fur: "#b9794a", light: "#f3d9b4", accent: "#3f2c30" }],
    extras: (coat) => {
      const mane = (count: number, away: number, size: [number, number], color: string) =>
        Array.from({ length: count }, (_, i) => {
          const a = ((i + (away > 90 ? 0.5 : 0)) / count) * Math.PI * 2;
          // Round the face, not round the crown: `away` is measured from straight ahead.
          const dir = new THREE.Vector3(Math.sin(a) * Math.sin(away * RAD), Math.cos(a) * Math.sin(away * RAD), Math.cos(away * RAD));
          return spike(LION, Math.atan2(dir.x, dir.z) / RAD, Math.asin(dir.y) / RAD, size, fur(color, 0.8));
        });
      return [
        piece(ball, fur(shade(coat.accent, 0.8)), { at: [0, 0.02, -0.14], size: [0.46, 0.42, 0.4] }),
        ...mane(15, 78, [0.12, 0.3], coat.accent), ...mane(14, 102, [0.15, 0.4], shade(coat.accent, 0.86)), ...mane(10, 130, [0.17, 0.36], shade(coat.accent, 0.8)), ...mane(5, 160, [0.17, 0.32], shade(coat.accent, 0.76)),
        ...both((s) => roundEar(s, { ...coat, accent: coat.light }, [0.29, 0.43, 0.1], 0.115)),
        nose(LION, "#8c4a44", [0.07, 0.045, 0.04]),
      ];
    },
    markings: (b, coat) => {
      b.spot(0, -20, 22, 14, coat.light);
      for (const s of [1, -1]) for (const [x, y] of [[9, -17], [14, -21]] as const) b.spot(s * x, y, 1.3, 1.3, shade(coat.fur, 0.55));
    },
    tail: (coat) => [...strandTail(coat.fur), piece(ball, fur(coat.accent), { at: [0.05, 0.47, -0.23], size: [0.09, 0.12, 0.09] })],
  },
  {
    skull: RACCOON, eyes: { across: 25, up: 4, masked: true }, mouth: -25, voice: 295,
    coats: [{ fur: "#9297a6", light: "#f5f3ee", accent: "#3f3c4a", paws: "#4b4856" }, { fur: "#b08157", light: "#fbeeda", accent: "#54342b", paws: "#5f3d31" }, { fur: "#d9cfc0", light: "#fffdf6", accent: "#6c5b66", paws: "#7a6873" }],
    extras: (coat) => [
      ...both((s) => [
        piece(ball, fur(coat.accent), { at: [0.35 * s, 0.35, -0.02], size: [0.135, 0.17, 0.06], turn: [0, 0, -0.45 * s] }),
        piece(ball, { color: coat.light }, { at: [0.345 * s, 0.335, 0.025], size: [0.09, 0.12, 0.035], turn: [0, 0, -0.45 * s] }),
      ]),
      nose(RACCOON, INK, [0.052, 0.04, 0.036]),
    ],
    markings: (b, coat) => {
      for (const s of [1, -1]) {
        b.spot(s * 30, 12, 29, 19, coat.light, s * -0.3);
        b.spot(s * 31, 1, 27, 16.5, coat.accent, s * -0.32);
      }
      b.spot(0, 22, 4.5, 26, coat.accent);
      b.spot(0, -20, 19, 14, coat.light);
    },
    tail: (coat) => Array.from({ length: 6 }, (_, i) =>
      piece(ball, fur(i % 2 ? coat.accent : coat.fur), { at: [0.05, 0.04 + i * 0.075, -0.12 - i * 0.065 + i * i * 0.004], size: [0.115 - Math.abs(i - 2.5) * 0.01, 0.075, 0.115 - Math.abs(i - 2.5) * 0.01], turn: [-0.75, 0, 0] })),
  },
  {
    skull: PANDA, eyes: { across: 25, up: 4, masked: true }, mouth: -28, voice: 185,
    coats: [{ fur: "#f8f5ee", light: "#ffffff", accent: "#34333f", paws: "#34333f" }, { fur: "#f4e6cf", light: "#fffaf0", accent: "#7a4c35", paws: "#7a4c35" }, { fur: "#eef1f8", light: "#ffffff", accent: "#4b5f91", paws: "#4b5f91" }],
    extras: (coat) => [...both((s) => roundEar(s, { ...coat, fur: coat.accent }, [0.4, 0.38, -0.02], 0.165)), nose(PANDA, INK, [0.075, 0.048, 0.045])],
    markings: (b, coat) => {
      for (const s of [1, -1]) b.spot(s * 27, 1, 15, 20, coat.accent, s * 0.5);
      b.spot(0, -18, 20, 14, coat.light);
    },
    tail: (coat) => puffTail(coat.fur, 0.11),
  },
  {
    skull: OWL, eyes: { across: 25, up: 5 }, mouth: null, voice: 230,
    coats: [{ fur: "#96673f", light: "#f6e3bf", accent: "#f0a63a" }, { fur: "#f3f1ec", light: "#ffffff", accent: "#e9b640" }, { fur: "#6c6794", light: "#e9e2f4", accent: "#f2a85a" }],
    extras: (coat) => [
      ...both((s) => [
        piece(cone, fur(shade(coat.fur, 0.85)), { at: [0.33 * s, 0.48, 0.08], size: [0.12, 0.36, 0.08], turn: [0.1, 0, -0.62 * s] }),
        piece(cone, fur(coat.fur), { at: [0.24 * s, 0.45, 0.12], size: [0.09, 0.24, 0.07], turn: [0.1, 0, -0.42 * s] }),
      ]),
      piece(cone, { color: coat.accent, gloss: 0.5 }, { at: [0, -0.07, 0.47], size: [0.065, 0.17, 0.075], turn: [2.75, 0, 0] }),
    ],
    markings: (b, coat) => {
      for (const s of [1, -1]) {
        b.spot(s * 27, 3, 29, 32, shade(coat.fur, 0.72));
        b.spot(s * 26, 3, 25.5, 28.5, coat.light);
      }
      b.spot(0, 30, 7, 24, coat.fur);
      for (const [x, y] of [[-10, 46], [0, 53], [10, 46], [0, 41]] as const) b.spot(x, y, 2.6, 4, shade(coat.fur, 0.72));
    },
    tail: (coat) => [-0.35, 0, 0.35].map((t) => piece(ball, fur(shade(coat.fur, t ? 0.82 : 0.94)), { at: [t * 0.28, 0, -0.16], size: [0.07, 0.2, 0.035], turn: [0.7, 0, t] })),
  },
  {
    skull: AXOLOTL, eyes: { across: 37, up: 5 }, mouth: -12, grin: true, voice: 380,
    coats: [{ fur: "#f8c6cf", light: "#ffe9ea", accent: "#dd5478" }, { fur: "#6f7f86", light: "#c9d3cf", accent: "#8d4f86" }, { fur: "#f6dc8c", light: "#fff6d2", accent: "#ee8a4c" }],
    extras: (coat) => both((s) => ([[0.24, 0.62], [0.06, 0.1], [-0.12, -0.35]] as const).flatMap(([y, lean]) => {
      const [out, rise] = [Math.cos(lean) * s, Math.sin(lean)];
      return [
        piece(capsule, fur(coat.accent), { at: [0.5 * s + out * 0.13, y + rise * 0.13, -0.1], size: [0.038, 0.13, 0.038], turn: [0, 0, lean * s - (Math.PI / 2) * s] }),
        // Feathery, above and below.
        ...[0.1, 0.19, 0.28].flatMap((far) => [1, -1].map((t) => piece(ball, { color: [shade(coat.accent, 0.9), coat.accent] }, { at: [0.5 * s + out * far - Math.sin(lean) * s * t * 0.055, y + rise * far + Math.cos(lean) * t * 0.055, -0.1], size: [0.026, 0.065, 0.02], turn: [0, 0, (lean - t * 0.6) * s] }))),
      ];
    })),
    markings: (b, coat) => {
      b.spot(0, -34, 58, 18, coat.light);
      for (const [x, y] of [[-14, 38], [4, 46], [17, 34]] as const) b.spot(x, y, 2.6, 2.2, shade(coat.fur, 0.86));
    },
    tail: (coat) => [
      piece(ball, fur(coat.fur), { at: [0, 0.06, -0.2], size: [0.06, 0.1, 0.24], turn: [0.35, 0, 0] }),
      piece(ball, { color: coat.accent }, { at: [0, 0.13, -0.26], size: [0.022, 0.16, 0.25], turn: [0.35, 0, 0] }),
    ],
  },
  {
    skull: HEDGEHOG, eyes: { across: 25, up: 3 }, mouth: -23, voice: 410,
    coats: [{ fur: "#f3dcb8", light: "#fff5e2", accent: "#7a5138" }, { fur: "#fbeee0", light: "#ffffff", accent: "#d39a62" }, { fur: "#e4d9e2", light: "#fbf6fb", accent: "#575070" }],
    extras: (coat) => {
      const GOLDEN = Math.PI * (3 - Math.sqrt(5)), COUNT = 92;
      const spines = Array.from({ length: COUNT }, (_, i) => {
        const y = 1 - ((i + 0.5) / COUNT) * 1.55, r = Math.sqrt(1 - y * y);
        return [Math.atan2(Math.sin(i * GOLDEN) * r, Math.cos(i * GOLDEN) * r) / RAD, Math.asin(y) / RAD, i] as const;
      }).filter(([across, up]) => Math.cos(across * RAD) * Math.cos(up * RAD) < 0.42); // not over the face
      return [
        piece(ball, fur(shade(coat.accent, 0.7)), { at: [0, 0.03, -0.1], size: [0.47, 0.44, 0.4] }),
        ...spines.map(([across, up, i]) => spike(HEDGEHOG, across, up, [0.07, 0.25], { color: [shade(coat.accent, i % 3 ? 0.8 : 1), i % 3 ? coat.accent : coat.light] }, 0.35)),
        ...both((s) => roundEar(s, { ...coat, accent: "#e8b0a4" }, [0.33, 0.3, 0.17], 0.095)),
        nose(HEDGEHOG, INK, [0.055, 0.045, 0.045]),
      ];
    },
    markings: (b, coat) => b.spot(0, -18, 18, 13, coat.light),
    tail: (coat) => puffTail(coat.accent, 0.08),
  },
  {
    skull: DEER, eyes: { across: 27, up: 5 }, mouth: -28, voice: 265,
    coats: [{ fur: "#c98b55", light: "#fff1d9", accent: "#8a6243" }, { fur: "#80574a", light: "#ecd3bb", accent: "#d8c3a0" }, { fur: "#dcd6cf", light: "#ffffff", accent: "#9a7f6c" }],
    extras: (coat) => [
      ...both((s) => {
        const horn = (at: Vec, long: number, turn: Vec, thick = 0.03) => piece(capsule, { color: [shade(coat.accent, 0.85), coat.accent] }, { at: [at[0] * s, at[1], at[2]], size: [thick, long, thick], turn: [turn[0], 0, turn[2] * s] });
        return [
          horn([0.2, 0.47, -0.03], 0.1, [0, 0, -0.5], 0.042), horn([0.31, 0.62, -0.03], 0.09, [0, 0, -0.7], 0.038), horn([0.38, 0.76, -0.03], 0.07, [0, 0, 0.05], 0.034),
          horn([0.22, 0.65, 0.0], 0.06, [0.2, 0, 0.15], 0.032), horn([0.45, 0.69, -0.03], 0.05, [0, 0, -0.95], 0.031),
          piece(ball, fur(coat.fur), { at: [0.46 * s, 0.24, -0.06], size: [0.2, 0.09, 0.055], turn: [0, 0.2 * s, 0.35 * s] }),
          piece(ball, { color: coat.light }, { at: [0.465 * s, 0.24, -0.025], size: [0.14, 0.055, 0.035], turn: [0, 0.2 * s, 0.35 * s] }),
        ];
      }),
      nose(DEER, INK, [0.062, 0.048, 0.042]),
    ],
    markings: (b, coat) => {
      b.spot(0, -20, 20, 13, coat.light);
      for (const s of [1, -1]) b.spot(s * 27, 5, 13, 16.5, coat.light, s * -0.15);
      for (const [x, y] of [[0, 34], [-9, 42], [9, 42], [0, 50]] as const) b.spot(x, y, 2.8, 2.8, coat.light);
    },
    tail: (coat) => [piece(ball, fur(coat.fur), { at: [0, 0.12, -0.08], size: [0.085, 0.13, 0.06], turn: [-0.5, 0, 0] }), piece(ball, { color: coat.light }, { at: [0, 0.1, -0.115], size: [0.06, 0.11, 0.045], turn: [-0.5, 0, 0] })],
  },
  {
    skull: COW, eyes: { across: 28, up: 8 }, mouth: -30, voice: 175,
    coats: [{ fur: "#f8f5ef", light: "#f3b9b4", accent: "#3b3843" }, { fur: "#b87446", light: "#f5dcc4", accent: "#f7ead6" }, { fur: "#f4e8d6", light: "#eeb09c", accent: "#a8623c" }],
    extras: (coat) => {
      const front = onSkull(COW, 9, -14);
      return [
        ...both((s) => [
          piece(cone, { color: ["#efe3c6", "#a8937a"], gloss: 0.4 }, { at: [0.29 * s, 0.49, 0], size: [0.062, 0.26, 0.062], turn: [0, 0, -0.5 * s] }),
          piece(ball, fur(coat.accent), { at: [0.52 * s, 0.22, -0.04], size: [0.18, 0.09, 0.06], turn: [0, 0.2 * s, -0.2 * s] }),
          piece(ball, { color: coat.light }, { at: [0.52 * s, 0.21, -0.005], size: [0.12, 0.052, 0.04], turn: [0, 0.2 * s, -0.2 * s] }),
          piece(bead, { color: shade(coat.light, 0.55) }, { at: [front.x * s, front.y, front.z], size: [0.024, 0.032, 0.014], turn: [0, 0, -0.35 * s] }),
        ]),
        ...([[0, 0.46, 0.13], [0.09, 0.45, 0.08], [-0.09, 0.45, 0.08], [0.02, 0.4, 0.23]] as Vec[]).map((at) => piece(ball, fur(coat.accent), { at, size: 0.085 })),
      ];
    },
    markings: (b, coat) => {
      b.spot(-31, 16, 21, 25, coat.accent, 0.3);
      b.spot(-28, 8, 11, 14.5, coat.fur);
      b.spot(52, -12, 12, 16, coat.accent, -0.2);
      b.spot(0, -21, 31, 17, coat.light);
    },
    tail: (coat) => strandTail(coat.fur, coat.accent),
  },
  {
    skull: MONKEY, eyes: { across: 20, up: 6 }, mouth: -25, voice: 320,
    coats: [{ fur: "#7c4f35", light: "#f3cfa5", accent: "#e8b48c" }, { fur: "#dca345", light: "#fdeccb", accent: "#f0c795" }, { fur: "#56566a", light: "#efc3b0", accent: "#dfa595" }],
    extras: (coat) => [
      ...both((s) => [
        ...roundEar(s, coat, [0.52, 0.02, -0.03], 0.185, 0.35),
        piece(bead, { color: shade(coat.light, 0.45) }, { at: [0.028 * s, -0.075, 0.518], size: [0.015, 0.012, 0.01] }),
      ]),
      ...[-0.6, -0.1, 0.45].map((t) => piece(cone, fur(coat.fur), { at: [t * 0.13, 0.49, 0.05], size: [0.06, 0.2, 0.06], turn: [0.45, 0, -t] })),
    ],
    markings: (b, coat) => {
      for (const s of [1, -1]) b.spot(s * 18, 8, 20, 21, coat.light);
      b.spot(0, -20, 35, 19, coat.light);
    },
    tail: (coat) => [
      ...strandTail(coat.fur),
      piece(shapes.ring, fur(coat.fur), { at: [0.05, 0.54, -0.3], size: [0.1, 0.1, 0.19], turn: [0, Math.PI / 2, 0] }),
    ],
  },
  {
    skull: CROCODILE, eyes: { across: 27, up: 37 }, mouth: null, voice: 150,
    coats: [{ fur: "#6f9440", light: "#f0edb8", accent: "#46652c" }, { fur: "#4b8088", light: "#dfeed8", accent: "#2f5963" }, { fur: "#ece3c6", light: "#fffaf0", accent: "#c79f78" }],
    extras: (coat) => [
      piece(ball, fur(coat.fur), { at: [0, -0.07, 0.5], size: [0.23, 0.095, 0.32] }),
      piece(ball, fur(coat.light), { at: [0, -0.17, 0.46], size: [0.2, 0.07, 0.3] }),
      ...both((s) => [
        piece(ball, fur(coat.fur), { at: [0.065 * s, 0.0, 0.73], size: [0.052, 0.045, 0.055] }),
        piece(bead, { color: shade(coat.accent, 0.6) }, { at: [0.068 * s, 0.018, 0.775], size: [0.018, 0.016, 0.014] }),
        ...([[0.09, 0.755], [0.165, 0.67], [0.205, 0.57]] as const).map(([x, z]) => piece(cone, { color: "#fffdf2" }, { at: [x * s, -0.135, z], size: [0.024, 0.07, 0.024], turn: [Math.PI, 0, 0] })),
      ]),
      // A ridge from the brow to the nape.
      ...[62, 88, 114, 140, 166].flatMap((up) => [spike(CROCODILE, up > 90 ? 180 : 0, up > 90 ? 180 - up : up, [0.055, 0.13], { color: coat.accent })]),
    ],
    markings: (b, coat) => {
      for (const s of [1, -1]) b.spot(s * 27, 37, 15, 15, "#fbfbf2");
      for (const s of [1, -1]) for (const [x, y] of [[50, 4], [58, 14], [62, -2]] as const) b.spot(s * x, y, 3, 2.4, coat.accent);
      b.spot(0, -40, 66, 18, coat.light);
    },
    tail: (coat) => [
      piece(cone, fur(coat.fur), { at: [0, 0.0, -0.24], size: [0.13, 0.5, 0.1], turn: [-1.75, 0, 0] }),
      ...[0, 1, 2].map((i) => piece(cone, { color: coat.accent }, { at: [0, 0.1 - i * 0.03, -0.12 - i * 0.11], size: [0.035, 0.1, 0.045], turn: [-0.2, 0, 0] })),
    ],
  },
  {
    skull: PARROT, eyes: { across: 28, up: 8 }, mouth: null, voice: 370,
    coats: [{ fur: "#d9453c", light: "#fff6ec", accent: "#f2bf3d", paws: "#2f6fbd" }, { fur: "#48a559", light: "#f7f3c4", accent: "#f4824a", paws: "#2b7f93" }, { fur: "#f6f3ec", light: "#fde9ea", accent: "#f3c53f" }],
    extras: (coat) => [
      piece(ball, { color: ["#2c2b36", "#4b4a58"], gloss: 0.6 }, { at: [0, -0.02, 0.45], size: [0.105, 0.115, 0.14] }),
      piece(cone, { color: "#2c2b36", gloss: 0.6 }, { at: [0, -0.13, 0.535], size: [0.07, 0.17, 0.055], turn: [2.9, 0, 0] }),
      piece(ball, { color: "#23222c" }, { at: [0, -0.15, 0.43], size: [0.07, 0.045, 0.08] }),
      ...[[0, 0], [0.5, 0], [-0.5, 0], [0.25, 1], [-0.25, 1], [0, 2]].map(([lean, row]) =>
        piece(ball, fur(shade(coat.accent, 1 - row! * 0.08)), { at: [lean! * 0.22, 0.57 - row! * 0.06 - Math.abs(lean!) * 0.06, 0.05 - row! * 0.14], size: [0.05, 0.18, 0.05], turn: [-0.25 - row! * 0.45, 0, -lean!] })),
    ],
    markings: (b, coat) => {
      for (const s of [1, -1]) {
        b.spot(s * 31, 1, 19, 23, coat.light, s * 0.2);
        for (const y of [-11, -15.5]) b.line([[s * 27, y], [s * 41, y + 3]], 1.4, shade(coat.fur, 0.85));
      }
    },
    tail: (coat) => [
      piece(ball, fur(coat.fur), { at: [0, -0.04, -0.2], size: [0.06, 0.32, 0.035], turn: [0.85, 0, 0] }),
      ...both((s) => piece(ball, fur(s > 0 ? coat.accent : coat.paws ?? coat.accent), { at: [0.07 * s, -0.02, -0.17], size: [0.05, 0.25, 0.03], turn: [0.85, 0, 0.2 * s] })),
    ],
  },
];

const OUTFITS: { color: string; on: Layer; trim: string }[] = [
  { color: "#d5523f", on: "stripes", trim: "#fff3df" },
  { color: "#3b72b8", on: "plain", trim: "#f2c94c" },
  { color: "#efbd45", on: "check", trim: "#8a4a2f" },
  { color: "#4c9b6d", on: "dots", trim: "#fdf1d0" },
  { color: "#8a5aa8", on: "stripes", trim: "#f6d6e4" },
  { color: "#e98245", on: "plain", trim: "#3a4a6b" },
  { color: "#e8ebf2", on: "check", trim: "#d5523f" },
  { color: "#3d4d74", on: "dots", trim: "#e98245" },
  { color: "#6fb4c4", on: "stripes", trim: "#fff3df" },
];

/** Three coats per species. The outfit cycles at a different length, so lookalikes still dress differently. */
export function lookOf(look: number) {
  const species = SPECIES[speciesOf(look)]!;
  const coat = species.coats[coatOf(look)]!;
  return { species, coat, outfit: OUTFITS[(look * 2 + Math.floor(look / 12)) % OUTFITS.length]!, eyes: (look * 5 + 1) % 4, neck: look % 4 };
}
type Look = ReturnType<typeof lookOf>;

export const headShape = ({ species, coat }: Look) =>
  merge([piece(skin(species.skull, [-180, 180], [-88, 88], 36, 16), { color: [shade(coat.fur, 0.82), coat.fur], on: "fur", tile: [6, 4] }), ...species.extras(coat)]);

export const tailShape = ({ species, coat }: Look) => {
  const parts = species.tail(coat);
  return parts.length ? merge(parts) : null;
};

export function bodyShape({ coat, outfit, neck }: Look) {
  const cloth: Paint = { color: [shade(outfit.color, 0.8), outfit.color], on: outfit.on, tile: [6, 2.2] };
  const { lathe } = shapes;
  const paws = coat.paws ?? coat.fur;
  const necks: Piece[][] = [
    [ // necktie
      piece(block, { color: outfit.trim }, { at: [0, 0.66, 0.2], size: [0.09, 0.06, 0.05], turn: [-0.3, 0, 0] }),
      piece(cone, { color: [shade(outfit.trim, 0.8), outfit.trim] }, { at: [0, 0.5, 0.285], size: [0.06, 0.28, 0.025], turn: [-0.28, 0, 0] }),
    ],
    [piece(shapes.ring, { color: outfit.trim, on: "weave", tile: 4 }, { at: [0, 0.69, 0.01], size: [0.18, 0.17, 0.32], turn: [Math.PI / 2, 0, 0] }), piece(block, { color: shade(outfit.trim, 0.9), on: "stripes" }, { at: [0.1, 0.55, 0.23], size: [0.1, 0.24, 0.045], turn: [-0.3, 0, 0.15] })],
    both((s) => piece(cone, { color: outfit.trim }, { at: [0.06 * s, 0.665, 0.22], size: [0.055, 0.1, 0.03], turn: [0, 0, (Math.PI / 2) * s] })),
    both((s) => piece(block, { color: outfit.trim }, { at: [0.075 * s, 0.68, 0.16], size: [0.13, 0.05, 0.06], turn: [-0.5, 0.35 * s, 0.4 * s] })),
  ];
  return merge([
    piece(lathe([[0, 0.1], [0.2, 0.1], [0.27, 0.17], [0.29, 0.27]]), fur(coat.fur)),
    piece(lathe([[0.25, 0.2], [0.32, 0.22], [0.325, 0.3], [0.29, 0.46], [0.225, 0.62], [0.16, 0.73], [0, 0.75]]), cloth),
    ...both((s) => [
      piece(capsule, fur(paws), { at: [0.14 * s, 0.12, 0.01], size: [0.085, 0.06, 0.085] }),
      piece(ball, fur(shade(paws, 0.94)), { at: [0.145 * s, 0.065, 0.07], size: [0.11, 0.07, 0.165] }),
    ]),
    ...necks[neck]!,
  ]);
}

/** Hangs straight down from the shoulder. */
export const armShape = ({ coat, outfit }: Look) =>
  merge([
    piece(capsule, { color: [shade(outfit.color, 0.86), outfit.color], on: outfit.on, tile: [2, 1] }, { at: [0, -0.09, 0], size: [0.085, 0.1, 0.085] }),
    piece(capsule, fur(coat.paws ?? coat.fur), { at: [0, -0.24, 0], size: [0.062, 0.1, 0.062] }),
    piece(ball, fur(coat.paws ?? coat.fur, 0.94), { at: [0, -0.37, 0], size: [0.092, 0.088, 0.092] }),
  ]);

/** Their outline, flat on the ground with its head to the north: arms and legs out, and whatever sticks out of them sticking out sideways. */
export function outlineShape(who: Look, ink: Paint) {
  const beaked = who.species.mouth === null; // a beak only shows from the side
  const tail = tailShape(who);
  const shape = merge([
    placed(headShape(who), [0, 1.1, 0], beaked ? 1.2 : 0),
    bodyShape(who),
    ...both((s) => [
      armShape(who).rotateZ(1.6 * s).translate(0.23 * s, 0.63, 0),
      piece(capsule, ink, { at: [0.19 * s, 0.02, 0], size: [0.1, 0.13, 0.1], turn: [0, 0, 0.4 * s] }),
    ]),
    ...(tail ? [placed(tail, [-0.22, 0.24, 0], Math.PI / 2)] : []),
  ]);
  const flat = piece(shape, ink);
  return flat.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).translate(0, 0, 0.9).scale(1, 0.01, 1);
}

/** Expressions, in the order they sit in the face picture. */
export const FACES = ["open", "blink", "asleep", "asking", "happy", "blank"] as const;
export type Face = (typeof FACES)[number];
export const FACE_GRID: [number, number] = [3, 2];
const CELL = 160;
/** The face covers whole cells of the head's own grid, so the two can never poke through each other. */
const VIEW = { left: -80, right: 80, low: -55, high: 66 };

export const faceShape = ({ species }: Look) => skin(species.skull, [VIEW.left, VIEW.right], [VIEW.low, VIEW.high], 16, 11, 0.003);

export function paintFace({ species, coat, eyes: style }: Look) {
  const canvas = document.createElement("canvas");
  canvas.width = CELL * FACE_GRID[0];
  canvas.height = CELL * FACE_GRID[1];
  const g = canvas.getContext("2d")!;
  FACES.forEach((face, i) => {
    g.save();
    g.beginPath();
    g.rect((i % 3) * CELL + 1, Math.floor(i / 3) * CELL + 1, CELL - 2, CELL - 2);
    g.clip();
    // Paint in degrees on the head, so shapes match the sculpt.
    g.translate((i % 3) * CELL, Math.floor(i / 3) * CELL);
    g.scale(CELL / (VIEW.right - VIEW.left), -CELL / (VIEW.high - VIEW.low));
    g.translate(-VIEW.left, -VIEW.high);
    const brush: Brush = {
      spot(across, up, rx, ry, color, tilt = 0) {
        g.fillStyle = color;
        g.beginPath();
        g.ellipse(across, up, rx, ry, tilt, 0, Math.PI * 2);
        g.fill();
      },
      line(points, width, color) {
        g.strokeStyle = color;
        g.lineWidth = width;
        g.lineCap = g.lineJoin = "round";
        g.beginPath();
        points.forEach(([x, y], n) => (n ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.stroke();
      },
    };
    species.markings?.(brush, coat);
    drawEyes(brush, species, coat, style, face);
    if (species.mouth !== null) drawMouth(brush, species.mouth, species.grin === true, face);
    g.restore();
  });
  return canvas;
}

const arc = (x: number, y: number, rx: number, ry: number): [number, number][] =>
  Array.from({ length: 9 }, (_, i) => [x + Math.cos((i / 8) * Math.PI) * rx, y + Math.sin((i / 8) * Math.PI) * ry]);

function drawEyes(b: Brush, { eyes }: Species, coat: Coat, style: number, face: Face) {
  const lid = eyes.masked ? "#fffdf6" : INK;
  const brow = eyes.masked ? lid : shade(coat.fur, 0.5);
  for (const s of [1, -1]) {
    const x = eyes.across * s, y = eyes.up;
    if (face !== "blank") b.spot(x + s * 13, y - 17, 7.5, 4.5, "rgba(238, 110, 100, 0.34)");
    if (face === "blink") b.line([[x - 7, y - 1], [x + 7, y - 1]], 3, lid);
    else if (face === "asleep") b.line(arc(x, y, 7, -5), 3, lid);
    else if (face === "happy") b.line(arc(x, y - 3, 7.5, 9), 3.6, lid);
    else if (face === "blank") b.spot(x, y, 5.5, 5.5, "#55525f"), b.spot(x, y, 3, 3, "#cfccd6");
    else {
      const big = face === "asking" ? 1.16 : 1;
      if (style === 1 || eyes.masked) {
        b.spot(x, y, 9 * big, 12 * big, "#fffdf6");
        b.spot(x - s * 1.5, y - 0.5, 6.4 * big, 9.6 * big, INK);
      } else b.spot(x, y, 7.2 * big, 11.5 * big, INK);
      b.spot(x, y - 5.5 * big, 4.8 * big, 4 * big, style === 2 ? "#3f6fb0" : style === 3 ? "#4d8a58" : "#6a4334");
      b.spot(x - 1.8, y + 4.6 * big, 3 * big, 3.9 * big, "#ffffff");
      b.spot(x + 2.6, y - 4.8 * big, 1.5, 1.9, "rgba(255, 255, 255, 0.85)");
      if (style === 3) b.line([[x + s * 6, y + 9], [x + s * 11, y + 13]], 2.4, lid);
      if (face === "asking") b.line([[x - s * 6, y + 24], [x + s * 7, y + 18.5]], 3.2, brow);
      else b.line([[x - 5, y + 18 + s], [x + 5, y + 18 - s]], 2.8, brow);
    }
  }
}

function drawMouth(b: Brush, y: number, wide: boolean, face: Face) {
  const w = wide ? 3 : 1;
  if (face === "asking") {
    b.spot(0, y - 4, 5.5 * (wide ? 1.7 : 1), 6.5, "#7c2f36");
    b.spot(0, y - 7.5, 3.6 * (wide ? 1.7 : 1), 2.6, "#e98a86");
  } else if (face === "happy") {
    b.line(arc(0, y + 1, 9 * w, -8), 9, "#7c2f36");
    b.line(arc(0, y + 1, 11 * w, -9), 2.4, INK);
  } else if (face === "blank" || face === "asleep") b.line([[-3 * w, y - 2], [3 * w, y - 2]], 2.4, INK);
  else if (wide) b.line(arc(0, y + 3, 26, -7), 2.6, INK);
  else {
    b.line([[0, y + 6], [0, y + 1]], 2, INK);
    b.line(arc(-4, y + 1, 4, -4.5), 2.4, INK);
    b.line(arc(4, y + 1, 4, -4.5), 2.4, INK);
  }
}
