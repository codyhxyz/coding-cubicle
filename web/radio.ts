import * as THREE from "three";
import { RADIO } from "../bridge/floor.ts";
import { both, merge, picture, piece, placed, shapes, type Paint, type Vec } from "./kit.ts";
import type { Muzak } from "./muzak.ts";

/** The radio on its sideboard, in the open floor by the elevator. It faces the way you come in. */

const { block, box, rod } = shapes;
const WALNUT: Paint = { color: ["#6b4229", "#8d5c3a"], on: "wood" };
const CREAM = "#ece4cf", BRASS: Paint = { color: "#d9a441", gloss: 1 }, SOOT = "#1d2a30";
const TOP = 0.8;
/** Towards the elevator. */
const TURN = 0.55;
/** In the radio's own frame, on its front. */
const GLASS = { at: [0.17, 0.27, 0.146] as Vec, size: [0.42, 0.21] as const };
const FONT = `"Archivo Variable"`;

export const radio = () =>
  placed(merge([
    piece(block, { ...WALNUT, tile: [3, 1] }, { at: [0, TOP - 0.03, 0], size: [RADIO.w, 0.06, RADIO.d] }),
    piece(block, { ...WALNUT, tile: [2, 1] }, { at: [0, 0.46, 0], size: [RADIO.w - 0.08, 0.56, RADIO.d - 0.06] }),
    ...both((s) => [
      piece(box, { color: "#a06b45", on: "wood" }, { at: [s * 0.36, 0.46, RADIO.d / 2 - 0.028], size: [0.68, 0.46, 0.02] }),
      piece(shapes.bead, BRASS, { at: [s * 0.07, 0.5, RADIO.d / 2 - 0.01], size: 0.022 }),
      ...both((t) => piece(rod, { color: SOOT }, { at: [s * 0.66, 0.09, t * 0.17], size: [0.025, 0.18, 0.025] })),
    ]),
    placed(merge([
      piece(block, WALNUT, { at: [0, 0.23, 0], size: [0.9, 0.46, 0.27] }),
      piece(box, { color: CREAM }, { at: [0, 0.23, 0.13], size: [0.82, 0.38, 0.02] }),
      piece(box, { color: "#7d6a4c", on: "stripes", tile: 2 }, { at: [-0.23, 0.23, 0.138], size: [0.32, 0.32, 0.02] }),
      piece(box, { color: SOOT }, { at: [GLASS.at[0], GLASS.at[1], 0.135], size: [GLASS.size[0] + 0.03, GLASS.size[1] + 0.03, 0.02] }),
      ...both((s) => piece(rod, BRASS, { at: [GLASS.at[0] + s * 0.13, 0.095, 0.15], size: [0.036, 0.04, 0.036], turn: [Math.PI / 2, 0, 0] })),
      piece(rod, { color: "#c8d1ce", gloss: 1 }, { at: [0.52, 0.72, -0.08], size: [0.008, 0.6, 0.008], turn: [0, 0, -0.45] }),
    ]), [0, TOP, 0], TURN),
  ]), [RADIO.x, 0, RADIO.z]);

/** The lit window with the channel in it. */
export class Dial {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly canvas = document.createElement("canvas");

  constructor() {
    [this.canvas.width, this.canvas.height] = [336, 168];
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(...GLASS.size), picture(this.canvas, { glow: 1 }));
    this.mesh.position.set(...GLASS.at).applyAxisAngle(new THREE.Vector3(0, 1, 0), TURN).add(new THREE.Vector3(RADIO.x, TOP, RADIO.z));
    this.mesh.rotation.y = TURN;
  }

  show(playing: Muzak["playing"]) {
    const g = this.canvas.getContext("2d")!;
    const { width: w, height: h } = this.canvas;
    g.fillStyle = playing ? "#ffcf6b" : "#3a3a32";
    g.fillRect(0, 0, w, h);
    g.fillStyle = playing ? "#4a2a12" : "#8b8a78";
    g.textAlign = "center";
    g.font = `800 62px ${FONT}`;
    g.fillText(playing?.channel ?? "Off", w / 2, 78, w - 24);
    // The scale, with the needle at the channel.
    for (let i = 0; i <= 20; i++) g.fillRect(28 + i * 14 - 1, 108, 2, i % 5 ? 12 : 22);
    if (playing) {
      g.fillStyle = "#c23c1c";
      g.fillRect(28 + playing.number * 56 - 3, 98, 6, 52);
    }
    this.mesh.material.uniforms.map!.value.needsUpdate = true;
  }
}
