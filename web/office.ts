import type { Mood, Worker } from "../bridge/types.ts";
import { shade } from "./animals.ts";
import { both, merge, piece, placed, shapes, type Paint, type Piece, type Vec } from "./kit.ts";
import { briefOf, goalOf, stateOf } from "./words.ts";

/** Office furniture. Desks are in their own frame: chair at the origin, sitter facing +z, their right hand at -x. */

const { ball, bead, block, box, cone, lathe, ring, rod } = shapes;
const PUTTY = "#dcdccf", PUTTY_DARK = "#a3a69b", SOOT = "#1d2a30", LAMINATE = "#eef0ea", WALNUT = "#8d5c3a";

export const DESK_TOP = 0.62;
/** Centre and facing of the monitor glass: turned enough to read over the sitter's shoulder. */
export const SCREEN = { at: [-0.5, DESK_TOP + 0.44, 0.8] as Vec, turn: Math.PI - 0.32, size: [0.66, 0.5] as [number, number] };

const plant = (pot: string): Piece[] => [
  piece(lathe([[0, 0], [0.09, 0], [0.12, 0.16], [0.1, 0.16]], 9), { color: pot }),
  ...[0, 1.3, 2.5, 3.7, 5].map((a) => piece(ball, { color: ["#3e7d48", "#6fb35e"], on: "leaves" }, { at: [Math.sin(a) * 0.09, 0.27, Math.cos(a) * 0.09], size: [0.05, 0.15, 0.08], turn: [0.5, a, 0] })),
];

/** One thing on each desk that isn't on the neighbours'. */
const KEEPSAKES: (() => Piece[])[] = [
  () => plant("#c96f4a"),
  () => [ // lava lamp
    piece(cone, { color: "#8d93a5", gloss: 0.8 }, { at: [0, 0.07, 0], size: [0.1, 0.16, 0.1] }),
    piece(lathe([[0.05, 0.1], [0.085, 0.2], [0.05, 0.42], [0, 0.43]], 10), { color: ["#ff7a4d", "#ffd45e"], glow: 0.8 }),
    piece(cone, { color: "#8d93a5", gloss: 0.8 }, { at: [0, 0.46, 0], size: [0.055, 0.09, 0.055] }),
  ],
  () => ["#c4483d", "#3f7fb8", "#e6b43c", "#4b936a"].map((color, i) => piece(block, { color }, { at: [0, 0.035 + i * 0.062, 0], size: [0.34 - i * 0.03, 0.058, 0.24], turn: [0, i * 0.3 - 0.3, 0] })),
  () => [ // rubber duck
    piece(ball, { color: "#ffd23e", gloss: 0.6 }, { at: [0, 0.09, 0], size: [0.12, 0.09, 0.15] }),
    piece(ball, { color: "#ffd23e", gloss: 0.6 }, { at: [0, 0.22, 0.07], size: 0.08 }),
    piece(cone, { color: "#ef7f2a" }, { at: [0, 0.21, 0.165], size: [0.035, 0.06, 0.02], turn: [Math.PI / 2, 0, 0] }),
  ],
  () => [ // cactus
    piece(lathe([[0, 0], [0.08, 0], [0.1, 0.12], [0.08, 0.12]], 9), { color: "#6f8fc4" }),
    piece(shapes.capsule, { color: "#5b9c58", on: "stripes", tile: [8, 0.2] }, { at: [0, 0.26, 0], size: [0.065, 0.09, 0.065] }),
    piece(ball, { color: "#ef7fa4" }, { at: [0, 0.43, 0], size: 0.035 }),
  ],
  () => [ // trophy
    piece(block, { color: "#6b4a33", on: "wood" }, { at: [0, 0.04, 0], size: [0.16, 0.08, 0.16] }),
    piece(lathe([[0, 0.08], [0.03, 0.1], [0.025, 0.18], [0.1, 0.24], [0.12, 0.38], [0.1, 0.38]], 12), { color: "#edbb3f", gloss: 1 }),
    ...both((s) => piece(ring, { color: "#edbb3f", gloss: 1 }, { at: [0.12 * s, 0.3, 0], size: [0.045, 0.055, 0.06] })),
  ],
  () => [ // fishbowl
    piece(ball, { color: ["#5aa9d0", "#b8e6ef"], gloss: 1, glow: 0.25 }, { at: [0, 0.13, 0], size: [0.15, 0.13, 0.15] }),
    piece(ball, { color: "#f0772e" }, { at: [0.05, 0.13, 0.13], size: [0.045, 0.03, 0.02] }),
    piece(ring, { color: "#dff4f7", gloss: 1 }, { at: [0, 0.25, 0], size: [0.085, 0.085, 0.06], turn: [Math.PI / 2, 0, 0] }),
  ],
  () => [ // desk fan
    piece(rod, { color: "#7fb7a8" }, { at: [0, 0.02, 0], size: [0.1, 0.04, 0.1] }),
    piece(rod, { color: "#7fb7a8" }, { at: [0, 0.12, 0], size: [0.02, 0.2, 0.02] }),
    piece(ring, { color: "#e9e4d6" }, { at: [0, 0.3, 0.02], size: [0.14, 0.14, 0.1] }),
    ...[0, 2.1, 4.2].map((a) => piece(ball, { color: "#7fb7a8" }, { at: [Math.sin(a) * 0.065, 0.3 + Math.cos(a) * 0.065, 0.02], size: [0.045, 0.07, 0.012], turn: [0, 0, -a] })),
  ],
];

/** A manager's is wooden, closed at the front, with a brass plate on it. */
export function desk(manager = false) {
  const top: Paint = manager ? { color: WALNUT, on: "wood", tile: [2, 1], gloss: 0.5 } : { color: LAMINATE };
  const monitor = merge([
    piece(block, { color: [PUTTY_DARK, PUTTY] }, { at: [0, 0.37, -0.1], size: [0.74, 0.6, 0.2] }),
    piece(block, { color: [PUTTY_DARK, PUTTY] }, { at: [0, 0.36, -0.3], size: [0.54, 0.44, 0.3] }),
    piece(box, { color: SOOT }, { at: [0, 0.385, 0.002], size: [0.62, 0.48, 0.01] }),
    piece(rod, { color: PUTTY_DARK }, { at: [0, 0.035, -0.18], size: [0.2, 0.07, 0.2] }),
  ]);
  return merge([
    piece(block, top, { at: [0, DESK_TOP - 0.03, 0.93], size: [1.84, 0.06, 0.82] }),
    ...(manager ? [
      piece(block, { color: [shade(WALNUT, 0.7), WALNUT], on: "wood", tile: [2, 1] }, { at: [0, DESK_TOP / 2 - 0.02, 1.28], size: [1.78, DESK_TOP - 0.04, 0.07] }),
      piece(block, { color: "#d9a441", gloss: 1 }, { at: [0, 0.4, 1.325], size: [0.62, 0.16, 0.03] }),
    ] : []),
    ...both((s) => piece(block, { color: manager ? shade(WALNUT, 0.75) : "#c3cac5" }, { at: [0.86 * s, DESK_TOP / 2 - 0.03, 0.95], size: [0.05, DESK_TOP - 0.06, 0.7] })),
    placed(monitor, [SCREEN.at[0], DESK_TOP, SCREEN.at[2]], SCREEN.turn, 1.12),
    piece(block, { color: [PUTTY_DARK, "#e9eadf"], on: "check", tile: [8, 4] }, { at: [0.22, DESK_TOP + 0.02, 0.68], size: [0.52, 0.04, 0.2], turn: [0, 0.12, 0] }),
  ]);
}

/** What else is on a desk. These stand on their own, so you can move them. */
export const keepsake = (look: number) => KEEPSAKES[look % KEEPSAKES.length]!();
export const mug = (trim: string) => [
  piece(rod, { color: trim }, { at: [0, 0.07, 0], size: [0.05, 0.13, 0.05] }),
  piece(ring, { color: trim }, { at: [0, 0.07, -0.065], size: [0.035, 0.04, 0.05], turn: [0, Math.PI / 2, 0] }),
];

/** The walls of one cubicle: high enough behind the desk to hide faces across it, lower at the sides. Square and down to the floor, or the desk's pale side flickers through at the edges. */
export function booth(trim: string): Piece[] {
  const cloth: Paint = { color: trim, on: "weave" };
  const cap: Paint = { color: "#edf1ee" };
  return [
    piece(box, { ...cloth, tile: [2.9, 2] }, { at: [0, 0.73, 1.355], size: [1.96, 1.46, 0.07] }),
    piece(block, cap, { at: [0, 1.48, 1.355], size: [2, 0.05, 0.1] }),
    ...both((s) => [
      piece(box, { ...cloth, tile: [1.2, 2] }, { at: [0.95 * s, 0.55, 0.91], size: [0.06, 1.1, 0.82] }),
      piece(block, cap, { at: [0.95 * s, 1.12, 0.91], size: [0.09, 0.045, 0.86] }),
    ]),
  ];
}

/** The low board with an area's goals, before signage.ts letters it. */
export const BOARD = { w: 1.3, h: 1.02, y: 0.88, tilt: -0.22 };
export const goalBoard = (): Piece[] => [
  ...both((s) => piece(box, { color: "#9aa8a4" }, { at: [s * 0.5, 0.3, -0.04], size: [0.05, 0.6, 0.05] })),
  piece(box, { color: "#c4cfca" }, { at: [0, BOARD.y, 0], size: [BOARD.w + 0.06, BOARD.h + 0.06, 0.05], turn: [BOARD.tilt, 0, 0] }),
];

/** Turns with whoever is in it. A manager's has a high back and arms. */
export const chair = (trim: string, manager = false) => {
  const cloth: Paint = { color: [shade(trim, 0.6), shade(trim, 0.85)], on: "weave", tile: 3 };
  return merge([
    piece(block, cloth, { at: [0, 0.27, 0], size: [0.56, 0.09, 0.52] }),
    piece(block, cloth, { at: [0, manager ? 0.76 : 0.6, manager ? -0.37 : -0.33], size: [manager ? 0.62 : 0.46, manager ? 0.86 : 0.4, 0.09], turn: [-0.12, 0, 0] }),
    ...(manager ? both((s) => [
      piece(block, { color: WALNUT, on: "wood" }, { at: [0.33 * s, 0.5, -0.06], size: [0.07, 0.05, 0.42] }),
      piece(rod, { color: SOOT }, { at: [0.33 * s, 0.38, -0.1], size: [0.02, 0.22, 0.02] }),
    ]) : []),
    piece(rod, { color: SOOT }, { at: [0, 0.14, 0], size: [0.035, 0.2, 0.035] }),
    ...[0, 1, 2, 3, 4].map((i) => piece(block, { color: SOOT }, { at: [Math.sin(i * 1.257) * 0.14, 0.04, Math.cos(i * 1.257) * 0.14], size: [0.05, 0.04, 0.28], turn: [0, i * 1.257, 0] })),
  ]);
};

/** Under the cold tap of a water cooler: where the water comes out, and the tray a cup stands on. */
export const TAP = { x: 0.065, y: 0.965, z: -0.125, tray: 0.792 };
/** In front, at -z, a hollow with two taps over a tray. On top the bottle, upside down, and at the side a tube of paper cups. */
function cooler(): Piece[] {
  const white: Paint = { color: ["#cdd6d3", "#f5f8f6"] }, grey = "#aab6b3", glass = { on: "plain", gloss: 1, glow: 0.3 } as const;
  /** Ribs, from this height up. */
  const ribs = (from: number, to: number, n: number) => Array.from({ length: n * 2 + 1 }, (_, i) => [i % 2 ? 0.142 : 0.152, from + ((to - from) * i) / (n * 2)] as [number, number]);
  return [
    piece(block, { color: SOOT }, { at: [0, 0.03, 0.01], size: [0.32, 0.06, 0.32] }),
    piece(block, white, { at: [0, 0.4, 0], size: [0.36, 0.72, 0.36] }),
    piece(block, { color: ["#dde5e2", "#ffffff"] }, { at: [0, 0.42, -0.178], size: [0.29, 0.54, 0.02] }),
    piece(rod, { color: grey, gloss: 0.8 }, { at: [-0.11, 0.52, -0.196], size: [0.008, 0.14, 0.008] }),
    ...[0, 1, 2].map((n) => piece(box, { color: grey }, { at: [0, 0.085 + n * 0.022, -0.181], size: [0.22, 0.008, 0.004] })),
    // The hollow: its back, its sides and the tray.
    piece(box, { color: ["#5d6e70", "#7d8f90"] }, { at: [0, 0.87, 0.06], size: [0.34, 0.24, 0.22] }),
    ...both((s) => piece(block, white, { at: [0.163 * s, 0.87, 0], size: [0.034, 0.26, 0.36] })),
    piece(box, { color: SOOT, on: "stripes", tile: [1, 2] }, { at: [0, 0.777, -0.115], size: [0.28, 0.03, 0.13] }),
    piece(block, white, { at: [0, 1.055, 0], size: [0.36, 0.13, 0.36] }),
    ...([[0.065, "#3f8fd0"], [-0.065, "#d3443a"]] as const).flatMap(([x, color]) => [
      piece(rod, { color: "#e6ecea", gloss: 0.8 }, { at: [x, 0.985, TAP.z], size: [0.014, 0.05, 0.014] }),
      piece(block, { color }, { at: [x, 1.012, TAP.z - 0.05], size: [0.034, 0.02, 0.075], turn: [0.3, 0, 0] }),
      piece(bead, { color, glow: 0.7 }, { at: [x, 1.07, -0.18], size: [0.01, 0.01, 0.005] }),
    ]),
    piece(lathe([[0.12, 1.115], [0.115, 1.14], [0.07, 1.15], [0, 1.15]], 16), { color: grey }),
    // The water in the bottle, the air over it, and its bottom, which is on top.
    piece(lathe([[0.05, 1.13], [0.055, 1.16], [0.11, 1.19], [0.148, 1.235], ...ribs(1.25, 1.44, 3)], 18), { color: ["#5fa9cf", "#8cc9e2"], ...glass }),
    piece(lathe([[0.152, 1.44], [0.142, 1.47], [0.152, 1.5], [0.152, 1.545], [0.13, 1.575], [0.09, 1.57], [0, 1.56]], 18), { color: ["#c4e4ee", "#e6f5f8"], ...glass }),
    piece(rod, { color: "#d9f1f8", ...glass }, { at: [0, 1.44, 0], size: [0.1535, 0.006, 0.1535] }),
    // The cups.
    piece(rod, { color: "#8fa3a5", gloss: 0.7 }, { at: [0.222, 0.98, -0.04], size: [0.044, 0.3, 0.044] }),
    piece(ball, { color: "#8fa3a5", gloss: 0.7 }, { at: [0.222, 1.13, -0.04], size: [0.044, 0.02, 0.044] }),
    ...both((s) => piece(box, { color: grey }, { at: [0.19, 0.98 + s * 0.1, -0.04], size: [0.03, 0.02, 0.05] })),
    ...[0, 1, 2].map((n) => piece(lathe([[0.027, 0], [0.037, 0.06], [0.04, 0.062]], 12), { color: ["#e3ebe8", "#ffffff"] }, { at: [0.222, 0.75 + n * 0.022, -0.04] })),
  ];
}

/** What stands in an area's back corners. Two areas next to each other never match. */
const CORNERS: ((trim: string) => Piece[])[] = [
  () => [ // a tall plant
    piece(lathe([[0, 0], [0.2, 0], [0.27, 0.42], [0.23, 0.42], [0.22, 0.36], [0, 0.36]], 12), { color: ["#c9d0cb", "#f4f6f3"] }),
    ...Array.from({ length: 11 }, (_, i) => piece(ball, { color: ["#2f6b45", "#69a466"], on: "leaves", tile: 2 }, { at: [Math.sin(i * 2.4) * (0.16 + (i % 3) * 0.06), 0.72 + i * 0.075, Math.cos(i * 2.4) * (0.16 + (i % 3) * 0.06)], size: [0.075, 0.33, 0.15], turn: [0.65, i * 2.4, 0] })),
  ],
  cooler,
  (trim) => [-0.24, 0.24].flatMap((x, i) => [ // filing cabinets
    piece(block, { color: [shade(trim, 0.62), shade(trim, 0.9)] }, { at: [x, 0.6 - i * 0.14, 0], size: [0.44, 1.2 - i * 0.28, 0.52] }),
    ...both((s) => Array.from({ length: 4 - i }, (_, n) => piece(box, { color: "#dfe5e1", gloss: 0.6 }, { at: [x, 0.2 + n * 0.28, 0.262 * s], size: [0.15, 0.025, 0.02] }))),
  ]),
  (trim) => [ // an armchair nobody uses
    piece(block, { color: [shade(trim, 0.6), trim], on: "weave", tile: 3 }, { at: [0, 0.28, 0], size: [0.74, 0.26, 0.74] }),
    ...both((s) => piece(block, { color: [shade(trim, 0.6), trim], on: "weave", tile: 3 }, { at: [0.36 * s, 0.36, 0], size: [0.14, 0.42, 0.76] })),
    piece(block, { color: [shade(trim, 0.6), trim], on: "weave", tile: 3 }, { at: [0, 0.55, 0.32], size: [0.74, 0.6, 0.16], turn: [0.1, 0, 0] }),
    ...both((s) => both((t) => piece(rod, { color: SOOT }, { at: [0.3 * s, 0.07, 0.3 * t], size: [0.025, 0.14, 0.025] }))),
  ],
];
export const corner = (which: number, trim: string) => merge(CORNERS[which % CORNERS.length]!(trim));

const SCREEN_INK: Record<Mood, [background: string, ink: string]> = {
  working: ["#0b2733", "#f7dc94"],
  asking: ["#b8283f", "#ffffff"],
  blocked: ["#b8283f", "#ffffff"],
  finished: ["#0f766b", "#eafaf6"],
  reading: ["#2f4650", "#dbe8e8"],
  resting: ["#0e1d26", "#5f8a63"],
  unknown: ["#40464a", "#c4cbcd"],
};
const FONT = `"Archivo Variable"`;

/** What they want you to look at, and under it what it is, in the colour of how they're doing. As sharp as it takes to tell what it is from where you stand. */
export function drawExhibit(canvas: HTMLCanvasElement, { mood, shown }: Worker, still: HTMLImageElement) {
  const [w, h, foot] = [(canvas.width = 800), (canvas.height = 606), 92];
  const g = canvas.getContext("2d")!;
  const [background, ink] = SCREEN_INK[mood];
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, w, h);
  // A page from its top, a picture whole.
  const [iw, ih, room] = [still.naturalWidth || w, still.naturalHeight || h, h - foot];
  const scale = shown!.kind === "page" ? w / iw : Math.min(w / iw, room / ih);
  g.imageSmoothingQuality = "high";
  g.drawImage(still, (w - iw * scale) / 2, shown!.kind === "page" ? 0 : (room - ih * scale) / 2, iw * scale, ih * scale);
  g.fillStyle = background;
  g.fillRect(0, room, w, foot);
  g.fillStyle = ink;
  g.font = `700 44px ${FONT}`;
  const [line, ...rest] = wrap(g, shown!.title, w - 90);
  g.fillText(rest.length ? `${line}…` : line!, 30, room + 60);
}

/** What's on the monitor is what the agent is really after and how far along it is, or what it's really asking. */
export function drawScreen(canvas: HTMLCanvasElement, worker: Worker) {
  const { mood, digest } = worker;
  const [w, h] = [(canvas.width = 320), (canvas.height = 242)];
  const g = canvas.getContext("2d")!;
  const [background, ink] = SCREEN_INK[mood];
  g.fillStyle = background;
  g.fillRect(0, 0, w, h);
  g.fillStyle = ink;
  const say = (heading: string, text: string) => {
    g.font = `600 17px ${FONT}`;
    g.globalAlpha = 0.75;
    g.fillText(heading, 18, 34);
    g.globalAlpha = 1;
    g.font = `700 27px ${FONT}`;
    wrap(g, text, w - 34).slice(0, 5).forEach((line, i) => g.fillText(line, 18, 72 + i * 33));
  };
  if (mood === "asking") say("Question for you", briefOf(worker).ask);
  else if (mood === "blocked") say("Needs your decision", briefOf(worker).ask);
  else if (mood === "finished") say("Finished", briefOf(worker).ask || goalOf(worker));
  else if (mood === "reading") say("Just stopped", `${stateOf(worker)}…`);
  else if (mood === "resting") say(stateOf(worker), goalOf(worker));
  else if (mood === "unknown") {
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = `rgb(${Array(3).fill(60 + ((i * 7919) % 150)).join()})`;
      g.fillRect((i * 613) % w, (i * 389) % h, 8, 3);
    }
  } else {
    // As big as two lines allow.
    let size = 25, lines: string[];
    do {
      g.font = `700 ${--size}px ${FONT}`;
      lines = wrap(g, goalOf(worker), w - 34);
    } while (size > 17 && (lines.length > 2 || lines.some((line) => g.measureText(line).width > w - 34)));
    lines.slice(0, 2).forEach((line, i) => g.fillText(line, 18, 38 + i * 28));
    g.globalAlpha = 0.4;
    g.fillRect(18, 80, w - 36, 2);
    (digest?.tasks ?? []).slice(0, 5).forEach((task, i) => {
      const y = 110 + i * 27;
      g.globalAlpha = task.state === "doing" ? 1 : 0.55;
      if (task.state === "todo") g.strokeStyle = ink, g.lineWidth = 2, g.strokeRect(19, y - 12, 12, 12);
      else g.fillRect(18, y - 13, 14, 14);
      g.font = `${task.state === "doing" ? 700 : 500} 19px ${FONT}`;
      g.fillText(wrap(g, task.text, w - 62)[0]!, 42, y);
    });
    g.globalAlpha = 1;
  }
  g.fillStyle = "rgba(0, 0, 0, 0.1)";
  for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1.5);
}

export function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines = [""];
  for (const word of text.split(/\s+/)) {
    const longer = `${lines.at(-1)} ${word}`.trim();
    if (g.measureText(longer).width <= width || !lines.at(-1)) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}
