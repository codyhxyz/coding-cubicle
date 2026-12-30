import * as THREE from "three";
import { areaAt, areaNear, around, besides, deskAt, fromDesk, FRONT_DESK, furniture, groundAt, hallFor, inside, LECTERN, MANAGER, MIC, RADIO, wallsOf, type Rect } from "../bridge/floor.ts";
import type { Town, Vitals, Worker } from "../bridge/types.ts";
import { FINGERTIP, whoIsMeant } from "./aim.ts";
import { areasOf } from "./areas.ts";
import { Building, onAir, trimOf } from "./building.ts";
import { Ejection } from "./ejection.ts";
import { emblemShape } from "./emblems.ts";
import { Cast, type Part, HAZE, merge, picture, snap, solid } from "./kit.ts";
import type { Box, Bubble, Sighting } from "./labels.ts";
import type { Trend } from "./load.ts";
import { chair, desk, drawScreen, SCREEN } from "./office.ts";
import { EYE, focalOf, type View } from "./player.ts";
import { Poofs } from "./poof.ts";
import { Dial } from "./radio.ts";
import { Signage } from "./signage.ts";
import { bust, SEAT, TALL, Villager, type Stand } from "./villager.ts";
import { clear } from "./walk.ts";
import { goalOf, stateOf } from "./words.ts";

/** Sharp enough to read a goal board, soft enough to look like a console. */
const MOST_PIXELS = 1.5;
/** You can pick out one person from about two areas away, and from as much further as you zoom in. */
const EYESIGHT = 18;
/** As far as you can stand from the radio and still turn its dial. */
const ARM = 3;
/** Nothing lower than this is in the way of anyone, and neither is anything less than this far in front of them. */
const KNEE = 0.35, CLOSE = 0.3;
const AT_MIC: Stand = { ...MIC, y: groundAt(MIC.x, MIC.z) };

type Desk = { worker: Worker; villager: Villager; screen: HTMLCanvasElement; screenKey: string; glass: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; head: THREE.Vector3 };

export class World {
  readonly scene = new THREE.Scene();
  readonly renderer: THREE.WebGLRenderer;
  solids: Rect[] = [];
  readonly dial = new Dial();
  /** You have the microphone on. */
  live = false;
  private readonly building = new Building();
  private readonly cast = new Cast();
  private readonly poofs = new Poofs(this.cast, this.scene);
  private readonly light: Part = this.cast.add("onAir", onAir, this.scene);
  private readonly leaving = new Set<Villager>();
  /** What never moves, and whoever is on the podium. */
  private fixed: Rect[] = [];
  private speaker: string | null = null;
  private readonly desks = new Map<string, Desk>();
  /** Everyone on their way out through the ceiling. */
  private ejections: Ejection[] = [];
  private readonly signs = new Map<number, Signage>();
  private readonly pictures = new Map<string, { canvas: HTMLCanvasElement; url: string }>();
  private areas: number[] = [];
  private plan = "";

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // colours are authored in screen space already
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, MOST_PIXELS));
    this.renderer.setClearColor(HAZE);
    this.scene.matrixWorldAutoUpdate = false;
    this.scene.add(this.building.root, this.cast.mesh, this.dial.mesh);
  }

  resize(width: number, height: number) {
    this.renderer.setSize(width, height, false);
  }

  /** Returns whether anything you could bump into has come or gone. */
  update(town: Town): boolean {
    const { sections, workers } = town;
    const areas = areasOf(town);
    const speaker = town.speaker?.paneId ?? null;
    const moved = speaker !== this.speaker;
    this.speaker = speaker;
    const plan = JSON.stringify([sections.map((s) => [s.id, s.area, s.emblem]), workers.map((w) => [w.paneId, w.area, w.desk, w.look])]);
    const rebuilt = plan !== this.plan;
    if (rebuilt) {
      const opening = !this.plan;
      this.plan = plan;
      this.areas = areas.map(({ area }) => area);
      this.building.rebuild(areas);
      this.fixed = [...wallsOf(hallFor(this.areas)), ...furniture(this.areas, workers)];
      this.settle(town, opening);
    }
    this.solids = speaker ? [...this.fixed, around(MIC.x, MIC.z, 0.6, 0.6)] : this.fixed;
    for (const area of areas) this.signs.get(area.area)!.update(area, this.emblem(area.section.emblem).canvas);
    for (const worker of workers) {
      const desk = this.desks.get(worker.paneId)!;
      desk.worker = worker;
      desk.villager.set(worker.mood, worker.activity, worker.helpers.length);
      const speaking = worker.paneId === speaker;
      desk.villager.go(speaking ? AT_MIC : null);
      const { x, z } = speaking ? AT_MIC : fromDesk(worker, SEAT[0], SEAT[2]);
      desk.head.set(x, TALL + (speaking ? AT_MIC.y - SEAT[1] : 0), z);
      const key = JSON.stringify([stateOf(worker), worker.mood, goalOf(worker), worker.digest, worker.reading, worker.prompt]);
      if (key === desk.screenKey) continue;
      desk.screenKey = key;
      drawScreen(desk.screen, worker);
      desk.glass.material.uniforms.map!.value.needsUpdate = true;
    }
    return moved || rebuilt;
  }

  /** They panic from when you fire them until their session has really ended, and then up they go. */
  doom(paneId: string, doomed: boolean) {
    const desk = this.desks.get(paneId);
    if (desk) desk.villager.doomed = doomed;
  }

  /** Hangs what each area costs under its sign, or takes it all down. */
  measure(town: Town, trendOf: (sectionId: string) => Trend | null, machine: Vitals["machine"] | undefined) {
    for (const { area, section } of areasOf(town)) this.signs.get(area)!.measure(trendOf(section.id), machine);
  }

  /** Everyone is at their desk when the office opens. After that they come and go in a poof. */
  private settle({ sections, workers }: Town, opening: boolean) {
    for (const [id, desk] of this.desks) {
      const { area, desk: at } = desk.worker;
      if (workers.some((w) => w.paneId === id && w.area === area && w.desk === at)) continue;
      desk.glass.removeFromParent();
      desk.glass.material.uniforms.map!.value.dispose();
      // The ejector seat only works on whoever is sitting in it.
      if (desk.villager.doomed && !desk.villager.away && !workers.some((w) => w.paneId === id)) this.ejections.push(new Ejection(this.cast, desk.villager));
      else {
        desk.villager.vanish();
        this.leaving.add(desk.villager);
      }
      this.desks.delete(id);
    }
    for (const [area, signage] of this.signs) {
      if (this.areas.includes(area)) continue;
      signage.leave();
      this.signs.delete(area);
    }
    for (const area of this.areas) {
      if (this.signs.has(area)) continue;
      const signage = new Signage();
      this.signs.set(area, signage);
      this.scene.add(signage.root);
    }
    for (const worker of workers) {
      if (this.desks.has(worker.paneId)) continue;
      const desk = this.sit(worker, trimOf(sections.find((s) => s.id === worker.sectionId)!.emblem));
      this.desks.set(worker.paneId, desk);
      if (!opening) desk.villager.appear();
    }
  }

  private sit(worker: Worker, trim: string): Desk {
    const { x, z, angle } = deskAt(worker);
    const villager = new Villager(this.cast, worker.look, trim, worker.desk === MANAGER, (at) => this.poofs.burst(at));
    villager.root.position.set(x, 0, z);
    villager.root.rotation.y = angle;
    const screen = document.createElement("canvas");
    const material = picture(screen, { glow: 1 });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(...SCREEN.size), material);
    glass.position.set(SCREEN.at[0] + Math.sin(SCREEN.turn) * 0.012, SCREEN.at[1], SCREEN.at[2] + Math.cos(SCREEN.turn) * 0.012);
    glass.rotation.y = SCREEN.turn;
    villager.root.add(glass);
    this.scene.add(villager.root);
    return { worker, villager, screen, screenKey: "", glass, head: new THREE.Vector3() };
  }

  private pictureOf(key: string, take: () => HTMLCanvasElement) {
    let known = this.pictures.get(key);
    if (!known) {
      const canvas = take();
      this.pictures.set(key, (known = { canvas, url: canvas.toDataURL() }));
    }
    return known;
  }
  private emblem = (index: number) => this.pictureOf(`emblem${index}`, () => snap(this.renderer, new THREE.Mesh(emblemShape(index), solid), { at: [0, 0, 0], from: [2, 1.4, 8], reach: 1.65 }));

  portraitOf = (emblem: number) => this.emblem(emblem).url;
  faceOf = (look: number) => this.pictureOf(`face${look}`, () => snap(this.renderer, bust(look), { at: [0, 1.42, 0], from: [1.2, 0.5, 8], reach: 0.86, px: 192 })).url;
  deskOf = (manager: boolean) =>
    this.pictureOf(`desk${manager}`, () => {
      const seat = chair(manager ? "#7a3b34" : "#46607e", manager).translate(...([SEAT[0], 0, SEAT[2]] as const));
      return snap(this.renderer, new THREE.Mesh(merge([desk(manager ? 5 : 0, "#46607e", manager), seat]), solid), { at: [0, 0.6, 0.55], from: manager ? [4, 3.4, 7] : [5, 4, -6], reach: 1.22, px: 256 });
    }).url;

  draw(seconds: number, dt: number, camera: THREE.PerspectiveCamera, engaged: string | null) {
    for (const [paneId, { villager }] of this.desks) villager.animate(seconds, dt, camera.position, paneId === engaged);
    for (const villager of this.leaving) {
      villager.animate(seconds, dt, camera.position, false);
      if (!villager.gone) continue;
      villager.leave();
      this.leaving.delete(villager);
    }
    this.poofs.animate(dt);
    this.light.show(this.live || this.speaker !== null);
    this.ejections = this.ejections.filter((ejection) => ejection.animate(dt));
    this.scene.updateMatrixWorld();
    this.cast.sync();
    this.renderer.render(this.scene, camera);
  }

  /** Everyone in plain view: in front of you, near enough, and not across a divider, unless you zoom in on what shows over it. */
  inView(camera: THREE.PerspectiveCamera): Sighting[] {
    const [w, h] = [this.canvas.clientWidth, this.canvas.clientHeight];
    const focal = focalOf(this.canvas) * camera.zoom;
    const { x: cx, z: cz } = camera.position;
    const seen = new THREE.Vector3();
    return [...this.desks].flatMap(([paneId, { worker, head }]) => {
      const away = Math.hypot(head.x - cx, head.z - cz);
      seen.copy(head).applyMatrix4(camera.matrixWorldInverse);
      if (away > EYESIGHT * camera.zoom || seen.z > -0.5) return [];
      const x = w / 2 + (seen.x / -seen.z) * focal, y = h / 2 - (seen.y / -seen.z) * focal;
      const behind = !clear(cx, cz, head.x, head.z, this.building.dividers);
      return x < -40 || x > w + 40 || (behind && camera.zoom === 1) ? [] : [{ paneId, area: worker.area, x, y, metre: focal / -seen.z, away, behind }];
    });
  }

  private rayTo(camera: THREE.PerspectiveCamera, { x, y }: { x: number; y: number }) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / this.canvas.clientWidth) * 2 - 1, 1 - (y / this.canvas.clientHeight) * 2), camera);
    return ray;
  }

  /** The floor at a point on the screen, or as far towards it as you'd walk in one go. */
  floorAt(camera: THREE.PerspectiveCamera, point: { x: number; y: number }, furthest: number) {
    const { origin, direction } = this.rayTo(camera, point).ray;
    if (direction.y > -0.01) return null;
    const flat = Math.hypot(direction.x, direction.z);
    const far = Math.min(furthest, (-origin.y / direction.y) * flat);
    return { x: origin.x + (direction.x / flat) * far, z: origin.z + (direction.z / flat) * far };
  }

  /** Whoever isn't further away than the thing at a point on the screen. Someone's own desk, or lectern, is never in their way. */
  private inFront(camera: THREE.PerspectiveCamera, seen: Sighting[], point: { x: number; y: number }): Sighting[] {
    if (!seen.length) return seen;
    const hit = this.rayTo(camera, point).intersectObject(this.building.root).find(({ point: { y } }) => y > KNEE)?.point;
    if (!hit) return seen;
    const away = Math.hypot(hit.x - camera.position.x, hit.z - camera.position.z);
    return seen.filter((s) => s.away - CLOSE <= away || this.isTheirs(s.paneId, hit));
  }

  private isTheirs(paneId: string, { x, z }: { x: number; z: number }) {
    if (paneId === this.speaker) return inside(around(LECTERN.x, LECTERN.z, 0.9, 0.7), x, z);
    // In the desk's own frame, up to its far edge and not as far as the dividers.
    const { worker } = this.desks.get(paneId)!;
    const { x: cx, z: cz, angle } = deskAt(worker);
    const [dx, dz] = [x - cx, z - cz];
    const across = dx * Math.cos(angle) - dz * Math.sin(angle), ahead = dx * Math.sin(angle) + dz * Math.cos(angle);
    return Math.abs(across) < 0.915 && ahead > 0 && ahead < 1.36;
  }

  /** Whoever you're looking at, with nothing in between, or whose bubble. `held` is whoever it was a moment ago. */
  aimedAt(camera: THREE.PerspectiveCamera, seen: Sighting[], bubbles: Bubble[], held: string | null) {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const middle = { x: w / 2, y: h / 2 };
    return whoIsMeant(this.inFront(camera, seen, middle), bubbles, middle, h, held);
  }
  tappedAt = (camera: THREE.PerspectiveCamera, seen: Sighting[], bubbles: Bubble[], point: { x: number; y: number }) =>
    whoIsMeant(this.inFront(camera, seen, point), bubbles, point, this.canvas.clientHeight, null, FINGERTIP);

  /** Where the top of the radio is on screen, if it's in reach and at a point on the screen: the middle, unless you say otherwise. */
  radioAt(camera: THREE.PerspectiveCamera, point = { x: this.canvas.clientWidth / 2, y: this.canvas.clientHeight / 2 }): { x: number; y: number } | null {
    if (Math.hypot(RADIO.x - camera.position.x, RADIO.z - camera.position.z) > ARM) return null;
    if (this.rayTo(camera, point).ray.distanceToPoint(new THREE.Vector3(RADIO.x, 1, RADIO.z)) > 0.6) return null;
    const { x, y } = new THREE.Vector3(RADIO.x, 1.36, RADIO.z).project(camera);
    return { x: ((x + 1) / 2) * this.canvas.clientWidth, y: ((1 - y) / 2) * this.canvas.clientHeight };
  }

  distanceTo(paneId: string, camera: THREE.PerspectiveCamera) {
    const { head } = this.desks.get(paneId)!;
    return Math.hypot(head.x - camera.position.x, head.z - camera.position.z);
  }

  /** Everyone this close, whichever way you're looking. Nearest first. */
  within(metres: number, camera: THREE.PerspectiveCamera): string[] {
    const near = [...this.desks.keys()].map((paneId) => ({ paneId, away: this.distanceTo(paneId, camera) })).filter(({ away }) => away <= metres);
    return near.sort((a, b) => a.away - b.away).map(({ paneId }) => paneId);
  }

  /** Beside someone's chair, or on the podium with whoever is speaking, with them and their monitor together in what `panel` leaves of the screen: its left, or on a phone its top. */
  meet(paneId: string, panel: Box): View {
    const { worker, head } = this.desks.get(paneId)!;
    const { x, z } = paneId === this.speaker ? { x: MIC.x + 1.6, z: MIC.z + 0.7 } : besides(worker);
    const bearing = Math.atan2(head.x - x, -(head.z - z));
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const focal = focalOf(this.canvas);
    if (panel.w > w / 2) return { x, z, yaw: bearing, pitch: Math.atan2(head.y - EYE - groundAt(x, z), Math.hypot(head.x - x, head.z - z)) - Math.atan((h / 2 - panel.y * 0.22) / focal) };
    return { x, z, pitch: -0.13, yaw: bearing + Math.atan((w / 2 - panel.x * 0.44) / focal) };
  }

  /** The area you're standing at. */
  areaBy = ({ x, z }: { x: number; z: number }) => areaNear(x, z, this.areas);

  /** Behind the microphone, looking out over everyone. */
  readonly podium: View = { x: MIC.x, z: MIC.z, yaw: 0, pitch: -0.15 };

  /** In front of an area, looking in; a little to the right if there's a manager to fit in. */
  front(area: number): View {
    const { x, floor } = areaAt(area);
    if (area === FRONT_DESK) return { x, z: floor.z1 - 0.4, yaw: 0, pitch: -0.05 };
    const managed = [...this.desks.values()].some(({ worker }) => worker.area === area && worker.desk === MANAGER);
    return { x: x + (managed ? 1 : 0), z: floor.z1 + 0.7, yaw: 0, pitch: -0.05 };
  }
}
