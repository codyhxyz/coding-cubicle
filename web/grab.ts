import { areaAt, type Rect } from "../bridge/floor.ts";
import { angleOf, footprint, into, kindOf, onDesk, onFloor, placeOf, slide, solidsOf, tidy, turn, type Place } from "../bridge/layout.ts";
import type { Target } from "./furniture.ts";
import type { Player } from "./player.ts";
import { keepClear } from "./walk.ts";
import type { World } from "./world.ts";

/**
 * Moving furniture. You step up to it and take it by its sides; from then on it stays in front of you wherever you walk and look,
 * and it's you who stops when it can't come along. What's on a desk goes where you look, on that desk.
 */

/** Metres between you and what you hold, how much further it may trail behind, and how far away something small can be. */
const HOLD = 1, BEHIND = 0.5, TRAIL = 0.3, ARM = 3.4, CLOSE = 1.6;
/** How far you can look away from it, in radians. */
const TWIST = 0.6;
const STEP_UP = 0.24;

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** How far you stand from the middle of it, with it in this direction from you. Behind whoever sits at a desk that's further, or all you'd see is the back of their head. */
function reachOf(thing: string, place: Place, bearing: number) {
  const { x0, z0, x1, z1 }: Rect = footprint(thing, place);
  const [dx, dz] = [Math.abs(Math.sin(bearing)), Math.abs(Math.cos(bearing))];
  const behind = kindOf(thing) === "desk" ? Math.max(0, -Math.cos(bearing + angleOf(place))) : 0;
  return Math.min((x1 - x0) / 2 / Math.max(dx, 1e-6), (z1 - z0) / 2 / Math.max(dz, 1e-6)) + HOLD + BEHIND * behind;
}

type Held = Target & { was: Place; /** How far off you have it, and how far to one side: null until you've stepped up to it. */ reach: number | null; aside: number; warned: boolean };

export class Grab {
  private held: Held | null = null;

  constructor(private readonly player: Player, private readonly world: World, private readonly on: { put: (target: Target, place: Place) => void; stuck: (target: Target) => void; refused: () => void }) {}

  get busy() {
    return this.held !== null;
  }

  take(target: Target) {
    const { player, world } = this;
    this.held = { ...target, was: placeOf(world.layout, target.area, target.thing), reach: null, aside: 0, warned: false };
    world.hold(target);
    if (onDesk(target.thing)) {
      const { x, y, z } = world.middleOf(target);
      if (Math.hypot(x - player.x, z - player.z) <= CLOSE) return;
      const bearing = Math.atan2(player.x - x, player.z - z);
      const round = [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1, -1, 1.3, -1.3].map((more) => ({ x: x + Math.sin(bearing + more) * CLOSE, z: z + Math.cos(bearing + more) * CLOSE }));
      const spot = round.find((spot) => world.overlooks(spot, { x, z }));
      if (!spot) return; // from here, then
      const left = Math.hypot(x - spot.x, z - spot.z);
      return player.glide({ ...spot, yaw: Math.atan2(x - spot.x, spot.z - z), pitch: Math.atan2(y - player.camera.position.y, left) }, STEP_UP);
    }
    const { x, z, bearing } = this.bearings();
    const away = reachOf(target.thing, this.held.was, bearing);
    const spot = keepClear(x - Math.sin(bearing) * away, z + Math.cos(bearing) * away, [...world.solids, ...this.itself()]);
    player.glide({ ...spot, yaw: Math.atan2(x - spot.x, spot.z - z), pitch: Math.max(-0.5, Math.min(-0.3, player.pitch)) }, STEP_UP);
  }

  /** Lets go. Whoever keeps the office is told where it is now. */
  drop() {
    const { held, world } = this;
    if (!held) return;
    const { area, thing, was } = held;
    this.held = null;
    const place = tidy(world.planOf(area), thing);
    world.put({ area, thing }, place);
    world.hold(null);
    if (JSON.stringify(place) !== JSON.stringify(was)) this.on.put({ area, thing }, place);
    this.player.makeRoom();
  }

  turn(by: 1 | -1) {
    const { held, world } = this;
    if (!held) return;
    const place = turn(world.planOf(held.area), held.thing, by);
    if (!place) return this.on.refused();
    world.put(held, place);
  }

  /** Where the middle of it is, and which way that is from you. */
  private bearings() {
    const { area, thing } = this.held!;
    const { x, z } = onFloor(area, placeOf(this.world.layout, area, thing));
    return { x, z, bearing: Math.atan2(x - this.player.x, this.player.z - z), away: Math.hypot(x - this.player.x, z - this.player.z) };
  }
  private itself() {
    const { area, thing } = this.held!;
    return solidsOf(area, thing, placeOf(this.world.layout, area, thing));
  }

  /** After you've moved: brings it along, and you back to it. */
  frame(dt: number) {
    const { held, world, player } = this;
    if (!held) return;
    if (!world.has(held)) { // they left, desk and all
      this.held = null;
      return world.hold(null);
    }
    const plan = world.planOf(held.area);
    if (onDesk(held.thing)) return this.onTop(held, dt);
    if (player.carried) return;

    const { bearing, away } = this.bearings();
    if (held.reach === null) Object.assign(held, { reach: away, aside: wrapAngle(bearing - player.yaw) });
    const settle = Math.exp(-dt * 5);
    held.aside *= settle;
    let swing = wrapAngle(player.yaw + held.aside - bearing);
    if (Math.abs(swing) > TWIST) {
      swing = Math.sign(swing) * TWIST;
      player.yaw = bearing + swing - held.aside;
    }
    const to = bearing + swing * (1 - Math.exp(-dt * 11));
    if (player.walking) held.reach = held.reach! + (reachOf(held.thing, placeOf(world.layout, held.area, held.thing), to) - held.reach!) * (1 - settle);
    const off = away + (held.reach! - away) * (1 - Math.exp(-dt * 16));
    const middle = areaAt(held.area);
    const wanted = { x: player.x + Math.sin(to) * off - middle.x, z: player.z - Math.cos(to) * off - middle.z };
    const place = slide(plan, held.thing, wanted);
    world.put(held, place);
    if (!held.warned && this.leaving(held, wanted)) {
      held.warned = true;
      this.on.stuck(held);
    }

    // It didn't come all the way: neither do you.
    const now = this.bearings();
    const over = now.away - held.reach! - TRAIL;
    if (over > 0) Object.assign(player, { x: player.x + Math.sin(now.bearing) * over, z: player.z - Math.cos(now.bearing) * over });
    Object.assign(player, keepClear(player.x, player.z, [...this.itself(), ...world.solids]));
  }

  /** Whether you're trying to take it off the carpet. */
  private leaving({ area, thing }: Held, { x, z }: { x: number; z: number }) {
    const { floor } = areaAt(area);
    const r = footprint(thing, { ...placeOf(this.world.layout, area, thing), x, z });
    const [w, d] = [(floor.x1 - floor.x0) / 2, (floor.z1 - floor.z0) / 2];
    return Math.max(-w - r.x0, r.x1 - w, -d - r.z0, r.z1 - d) > 0.12;
  }

  private onTop(held: Held, dt: number) {
    const { world, player } = this;
    if (player.carried) return;
    const desk = onFloor(held.area, placeOf(world.layout, held.area, `desk${held.thing.match(/\d+$/)![0]}`));
    const from = placeOf(world.layout, held.area, held.thing);
    if (Math.hypot(desk.x - player.x, desk.z - player.z) > ARM) return this.drop();
    const point = world.lookingAt(player.camera, world.topOf(held));
    if (!point) return;
    const { across, ahead } = into(desk, point.x, point.z);
    const k = 1 - Math.exp(-dt * 18);
    world.put(held, slide(world.planOf(held.area), held.thing, { x: from.x + (across - from.x) * k, z: from.z + (ahead - from.z) * k }));
  }
}
