import * as THREE from "three";
import { FRONT_DESK, MANAGER } from "../bridge/floor.ts";
import { angleOf, CHAIR, keyOf, kindOf, numberOf, onDesk, onFloor, placeOf, standing, varietyOf, type Kind, type Layout, type Place } from "../bridge/layout.ts";
import type { Area } from "./areas.ts";
import { trimOf } from "./building.ts";
import { emblemShape } from "./emblems.ts";
import { merge, picture, piece, placed, shapes, solid, type Piece } from "./kit.ts";
import { booth, corner, desk, DESK_TOP, goalBoard, keepsake, mug } from "./office.ts";

/** Everything you can pick up. Each stands in a frame of its own, in the middle of what it takes up. */

/** How far off the floor something is while you have hold of it, and how quickly things get where they're going. */
const LIFT = 0.06, HASTE = 22;
/** And how quickly they turn: they have to get going first, and furniture is heavier than a mug. */
const SWING = 9, TWIRL = 13;

/** Where your paws go: the sides of this box, this high up. */
export type Grip = { w: number; d: number; ahead: number; y: number };
const GRIPS: Record<Kind, Grip> = {
  desk: { w: 1.98, d: 0.84, ahead: 0.46, y: 0.82 },
  board: { w: 1.38, d: 0.14, ahead: 0, y: 0.82 },
  emblem: { w: 0.6, d: 0.6, ahead: 0, y: 0.6 },
  corner: { w: 0.62, d: 0.56, ahead: 0, y: 0.42 },
  keepsake: { w: 0.24, d: 0.2, ahead: 0, y: 0.1 },
  mug: { w: 0.12, d: 0.12, ahead: 0, y: 0.06 },
};
const MANAGERS: Grip = { w: 1.84, d: 0.84, ahead: 0.46, y: 0.5 };

export type Target = { area: number; thing: string };
type Thing = Target & { mesh: THREE.Mesh; made: string; place: Place; held: boolean; /** Which way it should end up, however many times round that is, and how fast it's turning. */ angle: number; spin: number };

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Furniture {
  readonly root = new THREE.Group();
  private readonly things = new Map<string, Thing>();
  private readonly shade = picture(softSpot(), { glow: 1 });

  constructor() {
    this.shade.depthWrite = false; // they overlap
  }

  /** Whatever has come or gone. What stays only moves. */
  update(areas: Area[], layout: Layout) {
    const wanted = new Set<string>();
    const want = (target: Target, made: string, make: () => Piece[], shadow: number, parent: THREE.Object3D) => {
      const key = keyOf(target.area, target.thing);
      wanted.add(key);
      const known = this.things.get(key);
      if (known?.made === made) return known.mesh;
      if (known) this.drop(key, known);
      const mesh = new THREE.Mesh(merge(make()), solid);
      mesh.userData = target;
      if (shadow) mesh.add(new THREE.Mesh(new THREE.PlaneGeometry(shadow, shadow).rotateX(-Math.PI / 2).translate(0, 0.02, 0), this.shade));
      parent.add(mesh);
      const place = this.framed(target, placeOf(layout, target.area, target.thing));
      this.things.set(key, { ...target, mesh, made, place, held: false, angle: angleOf(place), spin: 0 });
      mesh.position.set(place.x, this.height(target), place.z);
      mesh.rotation.y = angleOf(place);
      return mesh;
    };
    for (const { area, section, members } of areas) {
      const trim = trimOf(section.emblem);
      for (const thing of standing(area, [])) {
        const [kind, n] = [kindOf(thing), numberOf(thing)];
        const variety = varietyOf(area, n);
        if (kind === "board") want({ area, thing }, thing, goalBoard, 0, this.root);
        else if (kind === "corner") want({ area, thing }, `${variety}${trim}`, () => [corner(variety, trim)], 1.5, this.root);
        else want({ area, thing }, String(section.emblem), () => [
          piece(shapes.block, { color: ["#d5dcd9", "#ffffff"] }, { at: [0, 0.35, 0], size: [0.6, 0.7, 0.6] }),
          piece(shapes.rod, { color: "#b9c3bf" }, { at: [0, 0.74, 0], size: [0.05, 0.1, 0.05] }),
          placed(emblemShape(section.emblem), [0, 1.18, 0], 0, 0.36),
        ], 1.5, this.root);
      }
      for (const { desk: n, look } of members) {
        const manager = n === MANAGER;
        const mesh = want({ area, thing: `desk${n}` }, `${look}${trim}`, () => [placed(merge([desk(manager), ...(manager ? [] : booth(trim))]), [0, 0, -CHAIR])], 3, this.root);
        want({ area, thing: `keepsake${n}` }, `${look}${trim}`, () => keepsake(look), 0, mesh);
        want({ area, thing: `mug${n}` }, `${look}${trim}`, () => mug(trim), 0, mesh);
      }
    }
    for (const [key, thing] of this.things) if (!wanted.has(key)) this.drop(key, thing);
    this.arrange(layout);
  }

  private drop(key: string, { mesh, thing, area }: Thing) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
    this.things.delete(key);
    // What stood on it was its child, and is made again on the new one.
    if (kindOf(thing) === "desk") for (const on of ["keepsake", "mug"]) this.things.delete(keyOf(area, on + numberOf(thing)));
  }

  private framed = ({ area, thing }: Target, place: Place) => (onDesk(thing) ? place : onFloor(area, place));
  private height = ({ thing }: Target) => (onDesk(thing) ? DESK_TOP : 0);

  /** Sends everything to where it belongs. It gets there in `settle`. */
  arrange(layout: Layout) {
    for (const thing of this.things.values()) {
      const place = this.framed(thing, placeOf(layout, thing.area, thing.thing));
      thing.angle += wrapAngle(angleOf(place) - angleOf(thing.place)); // the way you turned it, also when you turn it again before it's round
      thing.place = place;
    }
  }

  hold(target: Target | null) {
    for (const thing of this.things.values()) thing.held = target?.area === thing.area && target.thing === thing.thing;
  }

  settle(dt: number) {
    const k = 1 - Math.exp(-dt * HASTE);
    for (const thing of this.things.values()) {
      const { position, rotation } = thing.mesh;
      const y = this.height(thing) + (thing.held ? LIFT : 0);
      position.set(position.x + (thing.place.x - position.x) * k, position.y + (y - position.y) * k, position.z + (thing.place.z - position.z) * k);
      // A spring that never overshoots, worked out exactly, so a slow frame changes nothing.
      const haste = onDesk(thing.thing) ? TWIRL : SWING;
      const off = rotation.y - thing.angle, push = thing.spin + haste * off, fade = Math.exp(-haste * dt);
      rotation.y = thing.angle + (off + push * dt) * fade;
      thing.spin = (thing.spin - haste * push * dt) * fade;
    }
  }

  meshOf = ({ area, thing }: Target) => this.things.get(keyOf(area, thing))?.mesh;

  /** How much further it's going to turn, in radians. */
  leftToTurn(target: Target) {
    const { angle, mesh } = this.things.get(keyOf(target.area, target.thing))!;
    return angle - mesh.rotation.y;
  }

  gripOf({ area, thing }: Target): Grip {
    return area === FRONT_DESK || thing === `desk${MANAGER}` ? (kindOf(thing) === "desk" ? MANAGERS : GRIPS[kindOf(thing)]) : GRIPS[kindOf(thing)];
  }

  /** Whatever a ray meets first, or something small right beside it. */
  hit(ray: THREE.Raycaster): (Target & { away: number }) | null {
    const first = ray.intersectObject(this.root).find(({ point }) => point.y > 0.03);
    let best = first ? { ...(targetOf(first.object)), away: first.distance } : null;
    const at = new THREE.Vector3();
    for (const { area, thing, mesh } of this.things.values()) {
      if (!onDesk(thing)) continue;
      const box = new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute("position") as THREE.BufferAttribute).applyMatrix4(mesh.matrixWorld).expandByScalar(0.04);
      if (!ray.ray.intersectBox(box, at)) continue;
      const away = at.distanceTo(ray.ray.origin);
      if (away < (first?.distance ?? Infinity) && (!best || !onDesk(best.thing) || away < best.away)) best = { area, thing, away };
    }
    return best;
  }
}

const targetOf = (object: THREE.Object3D): Target => (object.userData.thing ? (object.userData as Target) : targetOf(object.parent!));

export function softSpot() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d")!;
  const fade = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  fade.addColorStop(0, "rgba(16, 34, 34, 0.42)");
  fade.addColorStop(1, "rgba(16, 34, 34, 0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  return canvas;
}
