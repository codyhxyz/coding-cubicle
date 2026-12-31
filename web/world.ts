import * as THREE from "three";
import { areaAt, areaNear, around, COOLER, doorsOf, FRONT_DESK, groundAt, grow, hallFor, inside, LECTERN, levelAt, MANAGER, MIC, onPodium, RADIO, shaftOf, wallsOf, type Level, type Rect, type Solid } from "../bridge/floor.ts";
import { besides, CHAIR, coolersOf, deskAt, dividersOf, furniture, keyOf, kindOf, onDesk, placeOf, roomAround, seatsOf, standing, type Layout, type Place, type Plan, type Seat } from "../bridge/layout.ts";
import type { Town, Vitals, Worker } from "../bridge/types.ts";
import { FINGERTIP, whoIsMeant } from "./aim.ts";
import { areasOf } from "./areas.ts";
import { Building, fence, MOUTHPIECE, onAir, signAt, trimOf } from "./building.ts";
import { Ejection } from "./ejection.ts";
import { emblemShape } from "./emblems.ts";
import { Fixtures } from "./fixtures.ts";
import { Floors, lightOf } from "./floors.ts";
import type { Target } from "./furniture.ts";
import { pointedAt, type Gadget } from "./gadget.ts";
import { Balloons } from "./balloons.ts";
import { Gifts } from "./gifts.ts";
import { Litter } from "./litter.ts";
import { Arms } from "./hands.ts";
import { Cast, type Part, HAZE, illuminate, merge, picture, placed, snap, solid, switches } from "./kit.ts";
import type { Box, Bubble, Sighting } from "./labels.ts";
import { Lift } from "./lift.ts";
import type { Trend } from "./load.ts";
import { booth, chair, desk, DESK_TOP, drawExhibit, drawScreen, keepsake, mug, SCREEN } from "./office.ts";
import { EYE, focalOf, type View } from "./player.ts";
import { Party } from "./party.ts";
import { Poofs } from "./poof.ts";
import { Dial } from "./radio.ts";
import { Signage } from "./signage.ts";
import { sounds } from "./sounds.ts";
import type { Attention } from "./attention.ts";
import { Notice } from "./gaze.ts";
import { bust, SEAT, TALL, Villager, type Manner, type Stand } from "./villager.ts";
import { clear, GIRTH, keepClear } from "./walk.ts";
import { Water } from "./water.ts";
import { goalOf, onScreen, stateOf } from "./words.ts";

/** Sharp enough to read a goal board, soft enough to look like a console. */
const MOST_PIXELS = 1.5;
/** You can pick out one person from about two areas away, and from as much further as you zoom in. */
const EYESIGHT = 18;
/** As far as you can stand from the radio and still turn its dial. */
const ARM = 3;
/** As far as you can be from furniture and still take hold of it. You step up to it first. */
const GRASP = 4.2;
/** As far as you can be from a monitor and still go and look at what's on it. */
const MONITOR = 6;
/** As far as you can be from the sign over an area to use it: just off the carpet. */
const UNDER = 6.5;
/** Nothing lower than this is in the way of anyone, and neither is anything less than this far in front of them. */
const KNEE = 0.35, CLOSE = 0.3;
/** Metres from the middle of someone to their side. */
const BROAD = 0.34;
/** The present by someone's chair, from the floor up, with room to miss it by a little. */
const PRESENT = new THREE.Box3(new THREE.Vector3(-0.32, 0, -0.3), new THREE.Vector3(0.32, 0.62, 0.3));
const AT_MIC: Stand = { ...MIC, y: groundAt(MIC.x, MIC.z) };

type Desk = { worker: Worker; villager: Villager; screen: HTMLCanvasElement; screenKey: string; glass: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; head: THREE.Vector3; notice: Notice };

export class World {
  readonly scene = new THREE.Scene();
  readonly renderer: THREE.WebGLRenderer;
  /** What you bump into in the office. */
  solids: Solid[] = [];
  /** And wherever you are now. */
  footing: Solid[] = [];
  private seats: Seat[] = [];
  readonly dial = new Dial();
  /** You have the microphone on. */
  live = false;
  private readonly building = new Building();
  private readonly cast = new Cast();
  private readonly poofs = new Poofs(this.cast, this.scene);
  readonly party = new Party(this.cast, this.scene);
  private readonly litter = new Litter();
  private readonly balloons = new Balloons();
  readonly gifts = new Gifts(this.cast, this.scene, this.litter, this.balloons, () => this.treatAll(), () => this.gifts.serve(this.desks));
  private readonly fixtures = new Fixtures(this.cast, this.scene, this.party, { party: () => this.celebrate(), stretch: () => this.enjoy("stretch", 7) });
  readonly water = new Water(this.cast, this.scene, this.gifts, this.litter);
  private readonly floors = new Floors(this.cast, this.scene, this.poofs);
  private readonly lift: Lift;
  private readonly light: Part = this.cast.add("onAir", onAir, this.scene);
  private readonly leaving = new Set<Villager>();
  /** Where everything is: what the office says, what you've moved that it hasn't said yet, and what you have hold of. */
  layout: Layout = {};
  /** What you've put down, and where the office had it then. */
  private readonly moved = new Map<string, { place: Place; before: string }>();
  private held: Target | null = null;
  private told: Layout = {};
  private plans: Plan[] = [];
  /** You see over the walls of a cubicle, but what's on the other side is the other side's business. */
  private dividers: Rect[] = [];
  private readonly arms = new Arms();
  private fence: THREE.Mesh | null = null;
  private speaker: string | null = null;
  private readonly desks = new Map<string, Desk>();
  /** Everyone on their way out through the ceiling. */
  private ejections: Ejection[] = [];
  private readonly signs = new Map<number, Signage>();
  private readonly pictures = new Map<string, { canvas: HTMLCanvasElement; url: string }>();
  private areas: number[] = [];
  private plan = "";

  /** `ridden` is called when the elevator has taken you this much further south, `partied` when a party starts or ends, and `opened` when you open someone's present. */
  constructor(private readonly canvas: HTMLCanvasElement, private readonly on: { ridden: (z: number) => void; partied: (on: boolean) => void; opened: (paneId: string) => void }) {
    this.lift = new Lift(this.cast, this.scene, { moved: (z) => { this.settleOn(this.lift.level); on.ridden(z); }, changed: () => this.tread() });
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // colours are authored in screen space already
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, MOST_PIXELS));
    this.renderer.setClearColor(HAZE);
    this.scene.matrixWorldAutoUpdate = false;
    this.scene.add(this.building.root, this.cast.mesh, this.dial.mesh, this.arms.root);
  }

  resize(width: number, height: number) {
    this.renderer.setSize(width, height, false);
  }

  /** Returns whether anything you could bump into has come or gone. */
  update(town: Town): boolean {
    const { sections, workers } = town;
    const areas = areasOf(town);
    const speaker = town.speaker?.paneId ?? null;
    let changed = speaker !== this.speaker || JSON.stringify(town.layout) !== JSON.stringify(this.told);
    this.speaker = speaker;
    this.told = town.layout;
    // Once the office has it somewhere else than when you put it down, that's where it is.
    for (const [key, { before }] of this.moved) if (JSON.stringify(town.layout[key]) !== before) this.moved.delete(key);
    const mine = this.held && keyOf(this.held.area, this.held.thing);
    this.layout = { ...town.layout, ...Object.fromEntries([...this.moved].map(([key, { place }]) => [key, place])), ...(mine && this.layout[mine] ? { [mine]: this.layout[mine] } : {}) };
    const plan = JSON.stringify([sections.map((s) => [s.id, s.area, s.emblem]), workers.map((w) => [w.paneId, w.area, w.desk, w.look])]);
    const rebuilt = plan !== this.plan;
    if (rebuilt) {
      const opening = !this.plan;
      this.plan = plan;
      this.areas = areas.map(({ area }) => area);
      this.plans = areas.map(({ area, members }) => ({ area, desks: members.map((m) => m.desk), layout: this.layout }));
      this.building.rebuild(areas);
      const { z0, z1 } = hallFor(this.areas);
      switches.middle.value = (z0 + z1) / 2;
      this.building.furniture.update(areas, this.layout);
      this.settle(town, opening);
      changed = true;
    }
    this.arrange();
    for (const area of areas) this.signs.get(area.area)!.update(area, this.emblem(area.section.emblem).canvas);
    for (const worker of workers) {
      const desk = this.desks.get(worker.paneId)!;
      desk.worker = worker;
      desk.villager.set(worker.mood, worker.activity, worker.helpers.length);
      const speaking = worker.paneId === speaker;
      desk.villager.go(speaking ? AT_MIC : null);
      const key = JSON.stringify([stateOf(worker), worker.mood, goalOf(worker), worker.digest, worker.reading, worker.prompt, onScreen(worker) && worker.shown]);
      if (key === desk.screenKey) continue;
      desk.screenKey = key;
      void this.turnOn(desk, key);
    }
    return changed;
  }

  /** Puts on their monitor what belongs on it. A picture takes a moment, and by then it may be something else. */
  private async turnOn(desk: Desk, key: string) {
    const { worker, screen, glass } = desk;
    const map = glass.material.uniforms.map!.value as THREE.Texture;
    if (onScreen(worker)) {
      const still = new Image();
      still.src = `/shown/${worker.shown!.id}/still`;
      await still.decode();
      if (desk.screenKey !== key) return;
      drawExhibit(screen, worker, still);
    } else drawScreen(screen, worker);
    map.dispose(); // it may have another size now
    map.needsUpdate = true;
  }

  /** Before you take a step: the elevator, and which floor that makes it. */
  step(dt: number, you: { x: number; z: number }) {
    const level = levelAt(you.z);
    if (level !== this.lift.level) {
      this.lift.goTo(level); // you were carried there some other way
      this.settleOn(level);
    }
    this.lift.animate(dt, you);
  }

  /** The floor you're on, and how much of it you hear. */
  get around() {
    return { level: this.lift.level, heard: this.lift.heard };
  }

  private settleOn(level: Level) {
    if (level !== "office") this.floors.prepare(level);
    illuminate(lightOf(level));
    this.renderer.setClearColor(HAZE);
    this.tread();
  }

  private tread() {
    const { level, shut } = this.lift;
    this.footing = level !== "office" ? this.floors.solidsOf(level, shut) : [...this.solids, ...shaftOf(level), ...(shut ? [doorsOf(level)] : [])];
  }

  /** The small thing you're pointing at that does something, if it's in reach. */
  gadgetAt(camera: THREE.PerspectiveCamera, point = { x: this.canvas.clientWidth / 2, y: this.canvas.clientHeight / 2 }): Gadget | null {
    const { ray } = this.rayTo(camera, point);
    const { level } = this.lift;
    return pointedAt(this.lift.gadgets, ray) ?? (level === "office" ? (pointedAt(this.fixtures.gadgets, ray) ?? pointedAt(this.water.gadgets, ray) ?? pointedAt(this.gifts.gadgets, ray) ?? this.giftAt(camera, point) ?? this.presentAt(camera, point)) : pointedAt(this.floors.gadgets, ray));
  }

  /** What you gave someone, if you can see it from here. */
  private giftAt(camera: THREE.PerspectiveCamera, point: { x: number; y: number }): Gadget | null {
    const caster = this.rayTo(camera, point), { ray } = caster;
    const gift = this.gifts.onDesk(ray);
    if (!gift) return null;
    const { paneId, n, name, away } = gift, at = ray.at(away, new THREE.Vector3());
    if (this.hides(caster, away)) return null;
    return { at, size: 0, reach: 0, word: () => `Take ${name.toLowerCase()}`, use: () => { this.gifts.take(paneId, n, camera); this.gifts.serve(this.desks); } };
  }

  /** What someone has finished for you, if you can see it from here. */
  private presentAt(camera: THREE.PerspectiveCamera, point: { x: number; y: number }): Gadget | null {
    const caster = this.rayTo(camera, point), { ray } = caster, on = new THREE.Vector3();
    let best: string | null = null, nearest = GRASP;
    for (const [paneId, { villager: { present } }] of this.desks) {
      const local = present && ray.clone().applyMatrix4(present.matrixWorld.clone().invert());
      const away = local?.intersectBox(PRESENT, on)?.distanceTo(local.origin) ?? Infinity;
      if (away < nearest) [best, nearest] = [paneId, away];
    }
    if (!best || this.hides(caster, nearest)) return null;
    const from = best;
    return { at: ray.at(nearest, on), size: 0, reach: 0, from, word: () => "Open", use: () => this.on.opened(from) };
  }

  /** Whether somebody, or something of the building's, is in the way of what's this far off. */
  private hides(caster: THREE.Raycaster, away: number) {
    const { ray } = caster, on = new THREE.Vector3();
    const hidden = (hit: THREE.Vector3 | null) => hit !== null && hit.distanceTo(ray.origin) < away;
    const size = new THREE.Vector3(BROAD * 2, TALL - KNEE, BROAD * 2);
    return [...this.desks.values()].some(({ head: { x, y, z } }) => hidden(ray.intersectBox(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y - size.y / 2, z), size), on)))
      || hidden(caster.intersectObject(this.building.root)[0]?.point ?? null);
  }

  /** The present goes when you see what was in it, and comes back if the office didn't hear that you did. */
  unwrap(paneId: string, opened = true) {
    const villager = this.desks.get(paneId)?.villager, present = villager?.present;
    villager?.open(opened);
    if (!opened || !present) return;
    this.poofs.burst(present.getWorldPosition(new THREE.Vector3()).setY(0.25), 0.5);
    sounds.pop();
  }

  private celebrate() {
    this.party.toggle();
    for (const { villager } of this.desks.values()) villager.dance(this.party.on);
    this.on.partied(this.party.on);
  }

  private enjoy(how: "cheer" | "stretch", seconds: number) {
    for (const { villager } of this.desks.values()) villager.enjoy(how, seconds);
  }

  /** What you're carrying is theirs now. */
  give(paneId: string) {
    const { villager, head } = this.desks.get(paneId)!;
    this.gifts.give(paneId, this.gifts.carrying!);
    this.gifts.carrying = null;
    this.gifts.serve(this.desks);
    villager.enjoy("cheer", 3);
    this.poofs.burst(head.clone().setY(1.2));
    sounds.pop();
  }

  private treatAll() {
    for (const paneId of this.desks.keys()) this.gifts.give(paneId);
    this.gifts.serve(this.desks);
    this.enjoy("cheer", 3);
  }

  /** Puts everything where `layout` has it. */
  private arrange() {
    this.plans = this.plans.map((plan) => ({ ...plan, layout: this.layout }));
    this.building.furniture.arrange(this.layout);
    this.dividers = this.plans.flatMap(dividersOf);
    this.water.place([{ ...COOLER, angle: 0 }, ...this.plans.flatMap((plan) => coolersOf(plan))]);
    const held = this.held && keyOf(this.held.area, this.held.thing);
    this.seats = this.plans.flatMap((plan) => seatsOf(plan, held));
    this.solids = [
      ...wallsOf(hallFor(this.areas)),
      ...furniture(this.plans, held),
      ...(this.speaker ? [around(MIC.x, MIC.z, 0.6, 0.6)] : []),
    ];
    this.tread();
  }

  planOf = (area: number) => this.plans.find((plan) => plan.area === area)!;
  has = (target: Target) => this.building.furniture.meshOf(target) !== undefined;

  put({ area, thing }: Target, place: Place) {
    this.layout = { ...this.layout, [keyOf(area, thing)]: place };
    this.arrange();
  }

  /** You've let go of it here, and the office is about to hear. */
  leave({ area, thing }: Target, place: Place) {
    const key = keyOf(area, thing);
    this.moved.set(key, { place, before: JSON.stringify(this.told[key]) });
  }
  /** The office wouldn't have it there. */
  putBack({ area, thing }: Target) {
    const key = keyOf(area, thing);
    this.moved.delete(key);
    const { [key]: _, ...rest } = this.layout;
    this.layout = this.told[key] ? { ...rest, [key]: this.told[key] } : rest;
    this.arrange();
  }

  /** What isn't where it was at first in an area. */
  movedIn(area: number): Record<string, Place> {
    const start = `${area}/`;
    return Object.fromEntries(Object.entries(this.layout).flatMap(([key, place]) => {
      const thing = key.slice(start.length);
      return key.startsWith(start) && JSON.stringify(place) !== JSON.stringify(placeOf({}, area, thing)) ? [[thing, place]] : [];
    }));
  }

  /** These things here, and the rest of the area where it was at first. The office is about to hear. */
  rearrange(area: number, places: Record<string, Place>) {
    for (const thing of Object.keys({ ...this.movedIn(area), ...places })) {
      const key = keyOf(area, thing), place = places[thing] ?? placeOf({}, area, thing);
      this.layout = { ...this.layout, [key]: place };
      if (JSON.stringify(this.told[key]) === JSON.stringify(place)) this.moved.delete(key);
      else this.leave({ area, thing }, place);
    }
    this.arrange();
  }

  /** The area whose sign you're pointing at, if you're near it: the one overhead. */
  signAt(camera: THREE.PerspectiveCamera): number | null {
    const { ray } = this.rayTo(camera, { x: this.canvas.clientWidth / 2, y: this.canvas.clientHeight / 2 });
    const at = new THREE.Vector3();
    const near = this.areas.map((area) => {
      const { x, y, z, w, h } = signAt(area);
      const box = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y, z), new THREE.Vector3(w, h, w)).expandByScalar(0.08);
      return { area, away: ray.intersectBox(box, at) ? at.distanceTo(ray.origin) : Infinity };
    }).sort((a, b) => a.away - b.away)[0];
    return near && near.away <= UNDER ? near.area : null;
  }

  /** What you have your paws on, and a line round where it can go. */
  hold(target: Target | null) {
    this.held = target;
    this.building.furniture.hold(target);
    if (this.fence) {
      this.fence.removeFromParent();
      this.fence.geometry.dispose();
      this.fence = null;
    }
    if (target && !onDesk(target.thing)) this.scene.add((this.fence = new THREE.Mesh(merge(fence(target.area)), solid)));
    if (!target) this.arms.rest();
    this.arrange();
  }

  /** The furniture you're looking at, if it's near enough to take hold of. */
  thingAt(camera: THREE.PerspectiveCamera, point = { x: this.canvas.clientWidth / 2, y: this.canvas.clientHeight / 2 }): Target | null {
    const hit = this.building.furniture.hit(this.rayTo(camera, point));
    return hit && hit.away <= GRASP ? { area: hit.area, thing: hit.thing } : null;
  }

  /** That, if it's a chair nobody works in. */
  seatOf = (target: Target | null) => (target && this.seats.find(({ key }) => key === keyOf(target.area, target.thing))) ?? null;
  /** Whether the chair you're in is still where it was. */
  stands = (seat: Seat) => this.seats.some(({ key, x, z, yaw }) => key === seat.key && x === seat.x && z === seat.z && yaw === seat.yaw);
  /** The one you're standing on. */
  seatUnder = ({ x, z }: { x: number; z: number }) => this.seats.find((seat) => Math.hypot(seat.x - x, seat.z - z) < 0.6) ?? null;

  /** Where you're looking, on a surface this high up. */
  lookingAt(camera: THREE.PerspectiveCamera, height: number) {
    const { ray } = this.rayTo(camera, { x: this.canvas.clientWidth / 2, y: this.canvas.clientHeight / 2 });
    return ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height), new THREE.Vector3());
  }
  /** Whether you can stand here and see that, with nobody's head in between. */
  overlooks(spot: { x: number; z: number }, { x, z }: { x: number; z: number }) {
    const [dx, dz] = [x - spot.x, z - spot.z];
    const past = (hx: number, hz: number) => {
      const t = Math.max(0, Math.min(1, ((hx - spot.x) * dx + (hz - spot.z) * dz) / (dx * dx + dz * dz)));
      return Math.hypot(spot.x + dx * t - hx, spot.z + dz * t - hz) > 0.5;
    };
    return roomAround(this.solids, GIRTH, spot) && clear(spot.x, spot.z, x, z, this.dividers) && [...this.desks.values()].every(({ head, villager }) => {
      const angle = villager.root.rotation.y; // asleep, their head hangs over the desk
      return past(head.x, head.z) && past(head.x + Math.sin(angle) * 0.4, head.z + Math.cos(angle) * 0.4);
    });
  }
  middleOf = (target: Target) => this.building.furniture.meshOf(target)!.getWorldPosition(new THREE.Vector3());
  topOf = ({ thing }: Target) => (onDesk(thing) ? DESK_TOP : 0);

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
    for (const [area, signage] of this.signs) signage.hangOn(this.building.furniture.meshOf({ area, thing: "board" })!);
    for (const worker of workers) {
      if (this.desks.has(worker.paneId)) continue;
      const desk = this.sit(worker, trimOf(sections.find((s) => s.id === worker.sectionId)!.emblem));
      this.desks.set(worker.paneId, desk);
      this.seat(worker.paneId, desk); // you may walk up to them before they've been drawn once
      if (!opening) desk.villager.appear();
      if (this.party.on) desk.villager.dance(true);
    }
    this.gifts.serve(this.desks);
  }

  private sit(worker: Worker, trim: string): Desk {
    const { x, z, angle } = deskAt(worker, this.layout);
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
    return { worker, villager, screen, screenKey: "", glass, head: new THREE.Vector3(), notice: new Notice() };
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
  private face = (look: number) => this.pictureOf(`face${look}`, () => snap(this.renderer, bust(look), { at: [0, 1.42, 0], from: [1.2, 0.5, 8], reach: 0.86, px: 192 }));
  faceOf = (look: number) => this.face(look).url;
  emblemOf = (emblem: number) => this.emblem(emblem).canvas;
  /** Every living creature, and where they are right now. */
  everyone = () => [...this.desks].map(([paneId, { worker, villager, head }]) => ({ paneId, x: head.x, z: head.z, face: this.face(worker.look).canvas, chicks: villager.brood }));
  /** And whoever lives on the floor you're on, if it isn't the office. */
  neighbours = () => this.floors.livingOn(this.lift.level);
  deskOf = (manager: boolean) =>
    this.pictureOf(`desk${manager}`, () => {
      const seat = chair(manager ? "#7a3b34" : "#46607e", manager).translate(...([SEAT[0], 0, SEAT[2]] as const));
      return snap(this.renderer, new THREE.Mesh(merge([desk(manager), ...(manager ? [] : booth("#46607e")), placed(merge(keepsake(manager ? 5 : 0)), [0.68, DESK_TOP, 1.12], Math.PI), placed(merge(mug("#46607e")), [0.8, DESK_TOP, 0.72]), seat]), solid), { at: [0, 0.6, 0.55], from: manager ? [4, 3.4, 7] : [5, 4, -6], reach: 1.22, px: 256 });
    }).url;

  draw(seconds: number, dt: number, camera: THREE.PerspectiveCamera, mannerOf: (paneId: string) => Manner | null, attention: Attention, still: boolean, holding: boolean) {
    this.building.furniture.settle(dt);
    for (const [paneId, desk] of this.desks) this.seat(paneId, desk);
    if (this.held) this.arms.take(dt, this.building.furniture.meshOf(this.held)!, this.building.furniture.gripOf(this.held), this.building.furniture.leftToTurn(this.held), camera);
    for (const [paneId, { worker, villager, head, notice }] of this.desks) {
      const manner = mannerOf(paneId);
      // Whoever speaks to everyone has everyone to look at.
      const sees = paneId !== this.speaker && clear(camera.position.x, camera.position.z, head.x, head.z, this.dividers);
      const minds = notice.step(dt, sees ? this.distanceTo(paneId, camera) : Infinity, worker.mood === "resting", manner !== null);
      villager.animate(seconds, dt, camera.position, manner ?? (minds ? "attending" : null), attention);
    }
    for (const villager of this.leaving) {
      villager.animate(seconds, dt, camera.position, null);
      if (!villager.gone) continue;
      villager.leave();
      this.leaving.delete(villager);
    }
    this.poofs.animate(dt);
    this.fixtures.animate(dt);
    this.party.animate(dt, still, camera.position);
    this.floors.animate(dt, this.lift.level, camera.position);
    this.gifts.hold(camera, holding);
    this.water.animate(dt, camera, holding);
    this.litter.animate(dt);
    this.balloons.animate(dt);
    this.light.show(this.live || this.speaker !== null);
    this.ejections = this.ejections.filter((ejection) => ejection.animate(dt));
    this.scene.updateMatrixWorld();
    this.cast.sync();
    // Only here, so your paws, the clipboard and everyone's portrait stay readable in the dark.
    switches.moody.value = this.lift.level === "office" && (this.party.on || Math.min(switches.lamps.x, switches.lamps.y) < 0.995);
    this.renderer.render(this.scene, camera);
    switches.moody.value = false;
  }

  /** Whoever sits at a desk goes where it goes. */
  private seat(paneId: string, { worker, villager, head }: Desk) {
    const thing = `desk${worker.desk}`;
    const mesh = this.building.furniture.meshOf({ area: worker.area, thing })!;
    const { x, y, z } = mesh.position, angle = mesh.rotation.y;
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    villager.root.position.set(x - sin * CHAIR, y, z - cos * CHAIR);
    villager.root.rotation.y = angle;
    villager.carry(this.held?.area === worker.area && this.held.thing === thing);
    if (paneId === this.speaker) head.set(AT_MIC.x, TALL + AT_MIC.y - SEAT[1], AT_MIC.z);
    else head.set(x - sin * CHAIR + cos * SEAT[0], TALL + y, z - cos * CHAIR - sin * SEAT[0]);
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
      const behind = !clear(cx, cz, head.x, head.z, this.dividers);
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
    const { x: cx, z: cz, angle } = deskAt(worker, this.layout);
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

  /** Whose monitor has something on it for you, at a point on the screen, if it's near enough to walk up to and nothing is in the way. */
  monitorAt(camera: THREE.PerspectiveCamera, point = { x: this.canvas.clientWidth / 2, y: this.canvas.clientHeight / 2 }): string | null {
    const ray = this.rayTo(camera, point);
    let best: string | null = null, nearest = MONITOR;
    for (const [paneId, { worker, glass }] of this.desks) {
      const away = onScreen(worker) ? (ray.intersectObject(glass)[0]?.distance ?? Infinity) : Infinity;
      if (away < nearest) [best, nearest] = [paneId, away];
    }
    if (!best) return null;
    const hit = ray.intersectObject(this.building.root)[0];
    return hit && hit.distance < nearest - 0.05 ? null : best;
  }

  /** Where someone's monitor is on your screen, if you can see it. */
  monitorOf(paneId: string, camera: THREE.PerspectiveCamera) {
    const { glass } = this.desks.get(paneId)!;
    const [w, h] = SCREEN.size;
    const corners = [[-w, -h], [w, h], [-w, h], [w, -h]].map(([x, y]) => glass.localToWorld(new THREE.Vector3(x! / 2, y! / 2, 0)).project(camera));
    if (corners.some(({ z }) => z > 1)) return null;
    const xs = corners.map(({ x }) => ((x + 1) / 2) * this.canvas.clientWidth), ys = corners.map(({ y }) => ((1 - y) / 2) * this.canvas.clientHeight);
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }

  /** Where the top of the radio is on screen, if it's in reach and at a point on the screen: the middle, unless you say otherwise. */
  radioAt(camera: THREE.PerspectiveCamera, point = { x: this.canvas.clientWidth / 2, y: this.canvas.clientHeight / 2 }): { x: number; y: number } | null {
    if (Math.hypot(RADIO.x - camera.position.x, RADIO.z - camera.position.z) > ARM) return null;
    if (this.rayTo(camera, point).ray.distanceToPoint(new THREE.Vector3(RADIO.x, 1, RADIO.z)) > 0.6) return null;
    const { x, y } = new THREE.Vector3(RADIO.x, 1.36, RADIO.z).project(camera);
    return { x: ((x + 1) / 2) * this.canvas.clientWidth, y: ((1 - y) / 2) * this.canvas.clientHeight };
  }

  /** Whether the podium's microphone is in reach and at a point on the screen: the middle, unless you say otherwise. */
  micAt(camera: THREE.PerspectiveCamera, point = { x: this.canvas.clientWidth / 2, y: this.canvas.clientHeight / 2 }) {
    const { x, y, z } = MOUTHPIECE;
    return onPodium(camera.position) && this.rayTo(camera, point).ray.distanceToPoint(new THREE.Vector3(x, y, z)) < 0.13;
  }

  distanceTo(paneId: string, camera: THREE.PerspectiveCamera) {
    const { head } = this.desks.get(paneId)!;
    return Math.hypot(head.x - camera.position.x, head.z - camera.position.z);
  }

  /** How far they are, and how much to one side: from -1, on your left, to 1. */
  bearingOf(paneId: string, camera: THREE.PerspectiveCamera) {
    const away = this.distanceTo(paneId, camera);
    return { away, side: this.desks.get(paneId)!.head.clone().applyMatrix4(camera.matrixWorldInverse).x / away };
  }

  /** Everyone this close, whichever way you're looking. Nearest first. */
  within(metres: number, camera: THREE.PerspectiveCamera): string[] {
    const near = [...this.desks.keys()].map((paneId) => ({ paneId, away: this.distanceTo(paneId, camera) })).filter(({ away }) => away <= metres);
    return near.sort((a, b) => a.away - b.away).map(({ paneId }) => paneId);
  }

  /** Somewhere to stand near their desk, wherever that is by now and whatever is around it. */
  private beside(worker: Worker, head: THREE.Vector3) {
    const spots = besides(worker, this.layout), hall = grow(hallFor(this.areas), -GIRTH);
    return spots.find((spot) => inside(hall, spot.x, spot.z) && roomAround(this.solids, GIRTH, spot) && clear(spot.x, spot.z, head.x, head.z, this.dividers)) ?? keepClear(spots[0]!.x, spots[0]!.z, this.solids);
  }

  /** Beside someone's chair, or on the podium with whoever is speaking, with them and their monitor together in what `panel` leaves of the screen: its left, or on a phone its top. */
  meet(paneId: string, panel: Box): View {
    const { worker, head } = this.desks.get(paneId)!;
    const { x, z } = paneId === this.speaker ? { x: MIC.x + 1.6, z: MIC.z + 0.7 } : this.beside(worker, head);
    const bearing = Math.atan2(head.x - x, -(head.z - z));
    const h = this.canvas.clientHeight;
    const focal = focalOf(this.canvas);
    return { x, z, yaw: bearing, pitch: Math.atan2(head.y - EYE - groundAt(x, z), Math.hypot(head.x - x, head.z - z)) - Math.atan((h / 2 - panel.y * 0.22) / focal) };
  }

  /** The area you're standing at. */
  areaBy = ({ x, z }: { x: number; z: number }) => areaNear(x, z, this.areas);

  /** Behind the microphone and looking at it, with everyone beyond it. */
  readonly podium: View = { x: MIC.x, z: MIC.z, yaw: 0, pitch: -Math.atan2(EYE + AT_MIC.y - MOUTHPIECE.y, MIC.z - MOUTHPIECE.z) };

  /** In front of an area, looking in; a little to the right if there's a manager to fit in. */
  front(area: number): View {
    const { x, floor } = areaAt(area);
    if (area === FRONT_DESK) return { x, z: floor.z1 - 0.4, yaw: 0, pitch: -0.05 };
    const managed = [...this.desks.values()].some(({ worker }) => worker.area === area && worker.desk === MANAGER);
    return { x: x + (managed ? 1 : 0), z: floor.z1 + 0.7, yaw: 0, pitch: -0.05 };
  }
}
