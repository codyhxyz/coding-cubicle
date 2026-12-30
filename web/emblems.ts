import * as THREE from "three";
import { both, merge, piece, shapes, type Layer, type Paint, type Piece } from "./kit.ts";
import { shade } from "./animals.ts";

/**
 * One shape per section, always the same one. It stands on a plinth at the corner of the section's area.
 * `color` also dresses the section's carpet and dividers, so shape and area say the same thing.
 */

const { ball, bead, block, capsule, cone, lathe, ring, rod } = shapes;
const skin = (color: string, on: Layer = "gores", tile: [number, number] = [2, 1]): Paint => ({ color: [shade(color, 0.78), color], on, tile, gloss: 1 });
const matte = (color: string): Paint => ({ color, gloss: 0.5 });
const eyes = (x: number, y: number, z: number, r = 0.09) =>
  both((s) => [
    piece(ball, { color: "#23202e", gloss: 1 }, { at: [x * s, y, z], size: [r, r * 1.35, r * 0.6] }),
    piece(bead, { color: "#ffffff", glow: 1 }, { at: [x * s - r * 0.25, y + r * 0.5, z + r * 0.5], size: r * 0.34 }),
  ]);
const star = (points: number, inner: number, thick: number) => {
  const shape = new THREE.Shape();
  for (let i = 0; i <= points * 2; i++) {
    const r = i % 2 ? inner : 1;
    const a = (i / points) * Math.PI;
    shape[i ? "lineTo" : "moveTo"](Math.sin(a) * r, Math.cos(a) * r);
  }
  return new THREE.ExtrudeGeometry(shape, { depth: thick, bevelThickness: 0.16, bevelSize: 0.1, bevelSegments: 3 }).translate(0, 0, -thick / 2);
};
const petals = (n: number, make: (angle: number, i: number) => Piece) => Array.from({ length: n }, (_, i) => make((i / n) * Math.PI * 2, i));

type Emblem = { name: string; color: string; build(): Piece[] };

export const EMBLEMS: Emblem[] = [
  { name: "tomato", color: "#d9674f", build: () => [
    piece(ball, skin("#e2503a"), { size: [1.12, 0.94, 1.12] }),
    ...petals(6, (a) => piece(cone, matte("#4c9a4a"), { at: [Math.sin(a) * 0.36, 0.9, Math.cos(a) * 0.36], size: [0.13, 0.62, 0.05], turn: [Math.PI / 2 + 0.25, a, 0] })),
    piece(rod, matte("#3d7f3f"), { at: [0, 1.06, 0], size: [0.08, 0.34, 0.08] }),
  ] },
  { name: "whale", color: "#4f86c0", build: () => [
    piece(ball, skin("#4a8fd0"), { size: [1.1, 0.88, 1.35] }),
    piece(ball, matte("#eaf4fa"), { at: [0, -0.22, 0.12], size: [1.0, 0.7, 1.22] }),
    piece(ball, skin("#4a8fd0"), { at: [0, 0.32, -1.35], size: [0.34, 0.3, 0.6], turn: [0.5, 0, 0] }),
    ...both((s) => [piece(ball, skin("#4a8fd0"), { at: [0.42 * s, 0.75, -1.72], size: [0.5, 0.1, 0.28], turn: [0.3, 0.4 * s, 0.3 * s] }), piece(ball, skin("#3c78b4"), { at: [1.08 * s, -0.25, 0.25], size: [0.42, 0.09, 0.26], turn: [0, 0.3 * s, -0.5 * s] })]),
    ...eyes(0.62, 0.12, 1.08), piece(capsule, matte("#cfeaf6"), { at: [0, 1.0, 0.3], size: [0.08, 0.2, 0.08] }), ...both((s) => piece(ball, matte("#cfeaf6"), { at: [0.2 * s, 1.36, 0.3], size: [0.2, 0.12, 0.12], turn: [0, 0, 0.4 * s] })),
  ] },
  { name: "cactus", color: "#6fa86a", build: () => [
    piece(capsule, skin("#58a65c", "stripes", [6, 0.1]), { at: [0, 0.05, 0], size: [0.55, 0.72, 0.55] }),
    ...both((s) => [
      piece(capsule, skin("#58a65c", "stripes", [6, 0.1]), { at: [0.74 * s, 0.02 * s, 0], size: [0.2, 0.2, 0.2], turn: [0, 0, Math.PI / 2] }),
      piece(capsule, skin("#58a65c", "stripes", [6, 0.1]), { at: [0.98 * s, 0.3 + 0.04 * s, 0], size: [0.21, 0.24, 0.21] }),
    ]),
    ...petals(5, (a) => piece(ball, matte("#f58fb4"), { at: [Math.sin(a) * 0.18, 1.34, Math.cos(a) * 0.18], size: [0.17, 0.1, 0.17] })),
    piece(ball, matte("#ffd95a"), { at: [0, 1.42, 0], size: 0.1 }),
  ] },
  { name: "rocket", color: "#8f9bb8", build: () => [
    piece(lathe([[0.3, -1.05], [0.5, -0.8], [0.62, -0.1], [0.52, 0.6]], 16), skin("#f4f1ea")),
    piece(lathe([[0.525, 0.58], [0.34, 1.05], [0, 1.45]], 16), skin("#e0523c")),
    piece(ring, matte("#7f8cab"), { at: [0, 0.2, 0.55], size: [0.24, 0.24, 0.3] }), piece(ball, { color: "#8fd2ec", gloss: 1, glow: 0.3 }, { at: [0, 0.2, 0.5], size: [0.22, 0.22, 0.12] }),
    ...petals(3, (a) => piece(block, skin("#e0523c", "plain"), { at: [Math.sin(a) * 0.68, -0.86, Math.cos(a) * 0.68], size: [0.12, 0.75, 0.5], turn: [-0.45, a, 0] })),
    piece(cone, { color: ["#ffe27a", "#ff8b3d"], glow: 0.9 }, { at: [0, -1.32, 0], size: [0.27, 0.55, 0.27], turn: [Math.PI, 0, 0] }),
  ] },
  { name: "donut", color: "#d58aa4", build: () => [
    piece(new THREE.TorusGeometry(0.78, 0.4, 12, 26), skin("#e0a868", "plain")),
    piece(new THREE.TorusGeometry(0.78, 0.36, 12, 26), skin("#f48db4", "plain"), { at: [0, 0, 0.11] }),
    ...petals(15, (a, i) => piece(capsule, matte(["#ffffff", "#ffd95a", "#6fc7e8", "#8fd98a"][i % 4]!), { at: [Math.sin(a) * (0.66 + (i % 3) * 0.13), Math.cos(a) * (0.66 + (i % 3) * 0.13), 0.47 - (i % 2) * 0.02], size: [0.038, 0.06, 0.038], turn: [0, 0, i * 1.3] })),
  ] },
  { name: "star", color: "#d9b04c", build: () => [piece(star(5, 0.55, 0.3), skin("#ffcf3f", "plain"), { size: 1.2 }), ...eyes(0.24, 0.1, 0.4, 0.1), ...both((s) => piece(ball, matte("#ff9d6e"), { at: [0.46 * s, -0.1, 0.34], size: [0.12, 0.08, 0.05] }))] },
  { name: "teapot", color: "#58a5a0", build: () => [
    piece(ball, skin("#3fa8a2"), { size: [1.0, 0.82, 1.0] }), piece(ball, matte("#f6ecd2"), { at: [0, 0.72, 0], size: [0.5, 0.17, 0.5] }), piece(ball, matte("#e6a63c"), { at: [0, 0.95, 0], size: 0.14 }),
    piece(capsule, skin("#3fa8a2", "plain"), { at: [-1.13, 0.2, 0], size: [0.15, 0.36, 0.15], turn: [0, 0, 0.8] }), piece(new THREE.TorusGeometry(0.42, 0.11, 8, 16), skin("#3fa8a2", "plain"), { at: [1.05, 0.08, 0] }),
    ...petals(8, (a) => piece(ball, matte("#f6ecd2"), { at: [Math.sin(a) * 0.96, -0.12, Math.cos(a) * 0.96], size: 0.12 })), piece(rod, matte("#f6ecd2"), { at: [0, -0.8, 0], size: [0.5, 0.12, 0.5] }),
  ] },
  { name: "pumpkin", color: "#d9884a", build: () => [
    ...petals(8, (a) => piece(ball, skin("#ee8a35", "plain"), { at: [Math.sin(a) * 0.5, 0, Math.cos(a) * 0.5], size: [0.6, 0.86, 0.6] })), piece(rod, matte("#5d8f45"), { at: [0.05, 0.98, 0], size: [0.12, 0.42, 0.12], turn: [0, 0, -0.25] }),
    piece(ball, matte("#6cab54"), { at: [0.42, 0.9, 0.15], size: [0.36, 0.05, 0.24], turn: [0, 0, 0.25] }),
  ] },
  { name: "moon", color: "#8d86bd", build: () => {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, 1.15, 0.7, Math.PI * 2 - 0.7, false);
    shape.absarc(0.62, 0, 0.8, Math.PI * 2 - 1.2, 1.2, true);
    return [piece(new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelThickness: 0.16, bevelSize: 0.08, bevelSegments: 3, curveSegments: 20 }).translate(0, 0, -0.15), skin("#efe3b0", "plain")), piece(ball, { color: "#23202e", gloss: 1 }, { at: [-0.42, 0.22, 0.32], size: [0.08, 0.11, 0.05] }), piece(star(5, 0.5, 0.2), skin("#ffd95a", "plain"), { at: [0.72, 0.1, 0], size: 0.36 })];
  } },
  { name: "ice cream", color: "#a8c9a0", build: () => [
    piece(cone, skin("#d99a55", "check", [8, 5]), { at: [0, -0.62, 0], size: [0.6, 1.5, 0.6], turn: [Math.PI, 0, 0] }), piece(ball, skin("#a9e0c0", "plain"), { at: [0, 0.32, 0], size: [0.76, 0.6, 0.76] }), piece(ball, skin("#f8b6c8", "plain"), { at: [0.05, 0.88, 0], size: 0.52 }), piece(ball, skin("#d63a40", "plain"), { at: [0.1, 1.42, 0], size: 0.17 }),
  ] },
  { name: "snail", color: "#b08a66", build: () => [
    piece(capsule, skin("#f0c98f", "plain"), { at: [0.1, -0.62, 0], size: [0.3, 0.85, 0.42], turn: [0, 0, Math.PI / 2] }), piece(ball, skin("#c46f4c", "plain"), { at: [0.25, 0.1, 0], size: [0.84, 0.84, 0.5] }),
    ...[0.62, 0.38, 0.16].map((r) => piece(new THREE.TorusGeometry(r, 0.06, 6, 20), matte("#8d4532"), { at: [0.25, 0.1, 0.36 + (0.62 - r) * 0.28] })), piece(ball, skin("#f0c98f", "plain"), { at: [-0.95, -0.12, 0], size: [0.36, 0.42, 0.36] }),
    ...both((s) => [piece(rod, matte("#f0c98f"), { at: [-1.02, 0.42, 0.14 * s], size: [0.04, 0.4, 0.04], turn: [0.2 * s, 0, 0.1] }), piece(ball, matte("#23202e"), { at: [-1.05, 0.65, 0.19 * s], size: 0.09 })]),
  ] },
  { name: "planet", color: "#9a6fb0", build: () => [piece(ball, skin("#a87fd0", "stripes", [1, 1.4]), { size: 0.86 }), piece(new THREE.TorusGeometry(1.32, 0.13, 6, 34), skin("#ffcf6e", "plain"), { size: [1, 1, 0.35], turn: [Math.PI / 2 - 0.35, 0.25, 0] })] },
  { name: "fish", color: "#d97f62", build: () => [
    piece(ball, skin("#f58a5c", "check", [6, 5]), { size: [1.12, 0.78, 0.52] }), piece(ball, matte("#fff1dc"), { at: [-0.72, -0.04, 0], size: [0.44, 0.52, 0.42] }),
    ...both((s) => [piece(ball, skin("#ffd05e", "plain"), { at: [1.36, 0.32 * s, 0], size: [0.5, 0.2, 0.1], turn: [0, 0, 0.65 * s] }), piece(ball, { color: "#23202e", gloss: 1 }, { at: [-0.74, 0.14, 0.4 * s], size: [0.11, 0.13, 0.06] })]), piece(cone, skin("#ffd05e", "plain"), { at: [0.1, 0.88, 0], size: [0.42, 0.5, 0.1], turn: [0, 0, -0.5] }),
  ] },
  { name: "lightbulb", color: "#cfbf6a", build: () => [
    piece(lathe([[0.36, -0.75], [0.42, -0.45], [0.86, 0.2], [0.78, 0.72], [0.42, 1.06], [0, 1.16]], 18), { ...skin("#ffe88a", "plain"), glow: 0.35 }), ...[0, 1, 2].map((i) => piece(rod, matte(i % 2 ? "#8a92a6" : "#aab2c4"), { at: [0, -0.84 - i * 0.16, 0], size: [0.38 - i * 0.03, 0.15, 0.38 - i * 0.03] })), piece(ball, matte("#4a4e60"), { at: [0, -1.27, 0], size: [0.2, 0.12, 0.2] }),
  ] },
  { name: "mushroom", color: "#7f6fc0", build: () => [
    piece(lathe([[0.42, -0.95], [0.34, -0.5], [0.4, 0.05]], 14), skin("#fbf3e2", "plain")), piece(new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2), skin("#7a63cf", "plain"), { size: [1.15, 1.0, 1.15] }), piece(rod, matte("#efe2d0"), { at: [0, -0.02, 0], size: [1.13, 0.06, 1.13] }),
    ...petals(7, (a, i) => { const u = i % 2 ? 0.45 : 0.95; return piece(ball, matte("#fff8ea"), { at: [Math.sin(a) * Math.cos(u) * 1.13, Math.sin(u) * 0.98, Math.cos(a) * Math.cos(u) * 1.13], size: 0.17 }); }), ...eyes(0.15, -0.4, 0.36, 0.06),
  ] },
  { name: "alarm clock", color: "#63b0a8", build: () => [
    piece(rod, skin("#4cc0b0", "plain"), { size: [0.95, 0.5, 0.95], turn: [Math.PI / 2, 0, 0] }), piece(rod, { color: "#fffdf2", glow: 0.2 }, { at: [0, 0, 0.05], size: [0.78, 0.45, 0.78], turn: [Math.PI / 2, 0, 0] }),
    piece(block, matte("#33364a"), { at: [0, 0.22, 0.3], size: [0.08, 0.5, 0.04] }), piece(block, matte("#33364a"), { at: [0.17, -0.02, 0.3], size: [0.38, 0.08, 0.04] }), ...both((s) => [piece(ball, matte("#f0b63e"), { at: [0.52 * s, 0.95, 0], size: [0.34, 0.22, 0.3], turn: [0, 0, -0.6 * s] }), piece(rod, matte("#f0b63e"), { at: [0.6 * s, -0.95, 0], size: [0.08, 0.4, 0.08], turn: [0, 0, 0.6 * s] })]),
  ] },
  { name: "burger", color: "#b87f4a", build: () => [
    piece(new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), skin("#dfa04f", "plain"), { at: [0, 0.2, 0], size: [1.1, 0.78, 1.1] }), piece(rod, matte("#e2503a"), { at: [0, 0.14, 0], size: [1.08, 0.12, 1.08] }), piece(rod, matte("#7ac05a"), { at: [0, 0.03, 0], size: [1.2, 0.09, 1.2] }), piece(rod, matte("#ffcd4a"), { at: [0, -0.06, 0], size: [1.14, 0.08, 1.14] }), piece(rod, matte("#74452f"), { at: [0, -0.2, 0], size: [1.1, 0.22, 1.1] }), piece(rod, skin("#dfa04f", "plain"), { at: [0, -0.46, 0], size: [1.06, 0.3, 1.06] }),
    ...petals(9, (a, i) => piece(bead, matte("#fff3d0"), { at: [Math.sin(a) * (i % 2 ? 0.35 : 0.7), i % 2 ? 0.95 : 0.8, Math.cos(a) * (i % 2 ? 0.35 : 0.7)], size: [0.07, 0.04, 0.05] })),
  ] },
  { name: "pencil", color: "#c9a23f", build: () => [
    piece(new THREE.CylinderGeometry(0.36, 0.36, 1.7, 6), skin("#ffc93c", "plain"), { at: [0, 0.18, 0] }), piece(new THREE.ConeGeometry(0.36, 0.62, 6), matte("#f0cfa0"), { at: [0, -0.98, 0], turn: [Math.PI, 0, 0] }), piece(cone, matte("#33364a"), { at: [0, -1.19, 0], size: [0.12, 0.22, 0.12], turn: [Math.PI, 0, 0] }), piece(rod, matte("#a9b1c2"), { at: [0, 1.12, 0], size: [0.38, 0.2, 0.38] }), piece(ball, skin("#f07f93", "plain"), { at: [0, 1.26, 0], size: [0.37, 0.3, 0.37] }),
  ].map((part) => part.rotateZ(0.45)) },
  { name: "umbrella", color: "#6a8fcf", build: () => [
    ...petals(8, (_, i) => piece(new THREE.SphereGeometry(1, 3, 8, (i / 8) * Math.PI * 2, Math.PI / 4, 0, Math.PI / 2), skin(i % 2 ? "#fff6e4" : "#3f7fd6", "plain"), { at: [0, 0.1, 0], size: [1.2, 0.85, 1.2] })), piece(rod, matte("#8a5a35"), { at: [0, -0.42, 0], size: [0.06, 1.3, 0.06] }), piece(new THREE.TorusGeometry(0.2, 0.06, 6, 10, Math.PI), matte("#8a5a35"), { at: [0.2, -1.05, 0], turn: [0, 0, Math.PI] }), piece(cone, matte("#e6a63c"), { at: [0, 1.05, 0], size: [0.07, 0.25, 0.07] }),
  ] },
  { name: "avocado", color: "#93a85a", build: () => [
    piece(lathe([[0, -1.0], [0.5, -0.92], [0.86, -0.45], [0.8, 0.1], [0.5, 0.75], [0.3, 1.02], [0, 1.1]], 18), skin("#4f7f3a", "plain"), { size: [1, 1, 0.72] }), piece(lathe([[0, -0.86], [0.42, -0.8], [0.72, -0.42], [0.67, 0.08], [0.4, 0.68], [0, 0.92]], 18), matte("#e8eb9a"), { at: [0, 0, 0.17], size: [1, 1, 0.68] }), piece(ball, skin("#8f5a34", "plain"), { at: [0, -0.32, 0.6], size: [0.38, 0.38, 0.22] }),
  ] },
];

export const emblemShape = (index: number) => merge(EMBLEMS[index]!.build());

/** A small portrait of each shape for signs, the map and the conversation, drawn once by the scene's own renderer. */
export function portrait(renderer: THREE.WebGLRenderer, material: THREE.Material, index: number): HTMLCanvasElement {
  const px = 96;
  const target = new THREE.WebGLRenderTarget(px, px, { samples: 4 });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(emblemShape(index), material));
  const camera = new THREE.OrthographicCamera(-1.65, 1.65, 1.65, -1.65, 0.1, 20);
  camera.position.set(2, 1.4, 8);
  camera.lookAt(0, 0, 0);
  const clear = renderer.getClearAlpha();
  renderer.setClearAlpha(0);
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene, camera);
  const pixels = new Uint8Array(px * px * 4);
  renderer.readRenderTargetPixels(target, 0, 0, px, px, pixels);
  renderer.setRenderTarget(null);
  renderer.setClearAlpha(clear);
  target.dispose();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = px;
  const g = canvas.getContext("2d")!;
  const image = g.createImageData(px, px);
  for (let y = 0; y < px; y++) image.data.set(pixels.subarray((px - 1 - y) * px * 4, (px - y) * px * 4), y * px * 4);
  g.putImageData(image, 0, 0);
  return canvas;
}
