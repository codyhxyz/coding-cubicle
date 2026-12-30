import * as THREE from "three";
import { AREA, areaAt, areaNear, deskAt, fromDesk, furniture, hallFor, wallsOf, type Rect } from "../bridge/floor.ts";
import type { Town, Worker } from "../bridge/types.ts";
import { areasOf } from "./areas.ts";
import { Building, trimOf } from "./building.ts";
import { portrait } from "./emblems.ts";
import { Cast, HAZE, picture, solid } from "./kit.ts";
import type { Sighting } from "./labels.ts";
import { drawScreen, SCREEN } from "./office.ts";
import { FOV, type View } from "./player.ts";
import { Signage } from "./signage.ts";
import { SEAT, TALL, Villager } from "./villager.ts";
import { clear } from "./walk.ts";

/** Sharp enough to read a goal board, soft enough to look like a console. */
const MOST_PIXELS = 1.5;
/** You can pick out one person from about two areas away. */
const EYESIGHT = 18;

type Desk = { worker: Worker; villager: Villager; screen: HTMLCanvasElement; screenKey: string; map: THREE.Texture; head: THREE.Vector3 };

export class World {
  readonly scene = new THREE.Scene();
  readonly renderer: THREE.WebGLRenderer;
  solids: Rect[] = [];
  private readonly building = new Building();
  private readonly cast = new Cast();
  private readonly desks = new Map<string, Desk>();
  private readonly signs = new Map<number, Signage>();
  private readonly portraits = new Map<number, { canvas: HTMLCanvasElement; url: string }>();
  private areas: number[] = [];
  private plan = "";

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // colours are authored in screen space already
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, MOST_PIXELS));
    this.renderer.setClearColor(HAZE);
    this.scene.matrixWorldAutoUpdate = false;
    this.scene.add(this.building.root, this.cast.mesh);
  }

  resize(width: number, height: number) {
    this.renderer.setSize(width, height, false);
  }

  update(town: Town) {
    const { sections, workers } = town;
    const areas = areasOf(town);
    const plan = JSON.stringify([sections.map((s) => [s.id, s.area, s.emblem]), workers.map((w) => [w.paneId, w.area, w.desk, w.look])]);
    if (plan !== this.plan) {
      this.plan = plan;
      this.areas = areas.map(({ area }) => area);
      this.building.rebuild(areas);
      this.solids = [...wallsOf(hallFor(this.areas)), ...furniture(this.areas, workers)];
      this.settle(town);
    }
    for (const area of areas) this.signs.get(area.area)!.update(area, this.portraitFor(area.section.emblem).canvas);
    for (const worker of workers) {
      const desk = this.desks.get(worker.paneId)!;
      desk.worker = worker;
      desk.villager.set(worker.mood, worker.activity, worker.helpers.length);
      const key = JSON.stringify([worker.mood, worker.now, worker.digest]);
      if (key === desk.screenKey) continue;
      desk.screenKey = key;
      drawScreen(desk.screen, worker);
      desk.map.needsUpdate = true;
    }
  }

  private settle({ sections, workers }: Town) {
    for (const [id, desk] of this.desks) {
      if (workers.some((w) => w.paneId === id)) continue;
      desk.villager.leave();
      desk.map.dispose();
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
      if (!this.desks.has(worker.paneId)) this.desks.set(worker.paneId, this.sit(worker, trimOf(sections.find((s) => s.id === worker.sectionId)!.emblem)));
    }
  }

  private sit(worker: Worker, trim: string): Desk {
    const { x, z, angle } = deskAt(worker);
    const villager = new Villager(this.cast, worker.look, trim);
    villager.root.position.set(x, 0, z);
    villager.root.rotation.y = angle;
    const screen = document.createElement("canvas");
    const material = picture(screen, { glow: 1 });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(...SCREEN.size), material);
    glass.position.set(SCREEN.at[0] + Math.sin(SCREEN.turn) * 0.012, SCREEN.at[1], SCREEN.at[2] + Math.cos(SCREEN.turn) * 0.012);
    glass.rotation.y = SCREEN.turn;
    villager.root.add(glass);
    this.scene.add(villager.root);
    const head = fromDesk(worker, SEAT[0], SEAT[2]);
    return { worker, villager, screen, screenKey: "", map: material.uniforms.map!.value, head: new THREE.Vector3(head.x, TALL, head.z) };
  }

  private portraitFor(emblem: number) {
    let known = this.portraits.get(emblem);
    if (!known) {
      const canvas = portrait(this.renderer, solid, emblem);
      this.portraits.set(emblem, (known = { canvas, url: canvas.toDataURL() }));
    }
    return known;
  }
  portraitOf = (emblem: number) => this.portraitFor(emblem).url;

  draw(seconds: number, dt: number, camera: THREE.PerspectiveCamera, engaged: string | null) {
    for (const [paneId, { villager }] of this.desks) villager.animate(seconds, dt, camera.position, paneId === engaged);
    this.scene.updateMatrixWorld();
    this.cast.sync();
    this.renderer.render(this.scene, camera);
  }

  /** Everyone in plain view: in front of you, near enough, and not across a divider. */
  inView(camera: THREE.PerspectiveCamera): Sighting[] {
    const [w, h] = [this.canvas.clientWidth, this.canvas.clientHeight];
    const focal = h / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const { x: cx, z: cz } = camera.position;
    const seen = new THREE.Vector3();
    return [...this.desks].flatMap(([paneId, { worker, head }]) => {
      const away = Math.hypot(head.x - cx, head.z - cz);
      seen.copy(head).applyMatrix4(camera.matrixWorldInverse);
      if (away > EYESIGHT || seen.z > -0.5) return [];
      const x = w / 2 + (seen.x / -seen.z) * focal, y = h / 2 - (seen.y / -seen.z) * focal;
      return x < -40 || x > w + 40 || !clear(cx, cz, head.x, head.z, this.building.dividers) ? [] : [{ paneId, area: worker.area, x, y, away }];
    });
  }

  /** Whoever you're looking straight at. */
  aimedAt(camera: THREE.PerspectiveCamera, seen: Sighting[]): string | null {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(), camera);
    const middle = new THREE.Vector3();
    return seen
      .filter(({ paneId }) => {
        const { head } = this.desks.get(paneId)!;
        // Anywhere from the seat to the ears.
        const height = THREE.MathUtils.clamp(camera.position.y + ray.ray.direction.y * head.distanceTo(camera.position), 0.4, head.y + 0.25);
        return ray.ray.distanceToPoint(middle.copy(head).setY(height)) < 0.55;
      })
      .sort((a, b) => a.away - b.away)[0]?.paneId ?? null;
  }

  distanceTo(paneId: string, camera: THREE.PerspectiveCamera) {
    const { head } = this.desks.get(paneId)!;
    return Math.hypot(head.x - camera.position.x, head.z - camera.position.z);
  }

  /** Whoever is closest, whichever way you're looking. */
  nearest(camera: THREE.PerspectiveCamera, within: number): string | null {
    const near = [...this.desks.keys()].map((paneId) => ({ paneId, away: this.distanceTo(paneId, camera) })).filter(({ away }) => away <= within);
    return near.sort((a, b) => a.away - b.away)[0]?.paneId ?? null;
  }

  /** Beside someone's chair, with them and their monitor together in the part of the screen from 0 to `right`. */
  meet(paneId: string, right: number): View {
    const { worker, head } = this.desks.get(paneId)!;
    const { x, z } = fromDesk(worker, 0.05, -2.7);
    const focal = this.canvas.clientHeight / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const bearing = Math.atan2(head.x - x, -(head.z - z));
    return { x, z, pitch: -0.13, yaw: bearing + Math.atan((this.canvas.clientWidth / 2 - right * 0.44) / focal) };
  }

  /** The area you're standing at. */
  areaBy = ({ x, z }: { x: number; z: number }) => areaNear(x, z, this.areas);

  /** In front of an area, looking in. */
  front(area: number): View {
    const { x, z } = areaAt(area);
    return { x, z: z + AREA.d / 2 + 0.7, yaw: 0, pitch: -0.05 };
  }
}
