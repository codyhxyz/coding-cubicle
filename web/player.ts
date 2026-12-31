import * as THREE from "three";
import { Legs } from "./legs.ts";
import { clear, GIRTH, keepClear, standingOn } from "./walk.ts";
import { ceilingAt, groundAt, STREET, TOWER, type Solid } from "../bridge/floor.ts";
import { roomAround, type Seat } from "../bridge/layout.ts";

/**
 * You. The mouse is your head for as long as you're walking around, and W A S D are your feet. Space jumps, also onto things.
 * Arrow keys walk and turn, for a trackpad that goes dead while keys are down. Hold C or Z to look closer.
 */

export const EYE = 1.62;
const FOV = 62;
/** Degrees, top to bottom. More on a tall screen, or you'd be looking through a slit. */
export const fovOf = ({ clientWidth: w, clientHeight: h }: HTMLElement) => Math.min(84, 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * Math.max(1, h / w))));
/** How far away the screen is, in pixels, before any zoom: what turns an angle into a place on it. */
export const focalOf = (screen: HTMLElement) => screen.clientHeight / 2 / Math.tan(THREE.MathUtils.degToRad(fovOf(screen) / 2));
const WALK = 4.4, RUN = 8, HAUL = 2.6;
/** How quickly you get up to speed and stop: on your feet, and in the air, where you mostly keep going the way you went but can still aim for something narrow. Then how much of your speed a landing takes. */
const AFOOT = [18, 24] as const, ALOFT = [8, 10] as const, STUMBLE = 0.1;
/** What's left over your eyes when you jump off something high, how much lower they are in a chair, and what you still take in your stride. */
const HEADROOM = 0.12, SEATED = 0.5, STAIR = 0.2;
/**
 * Off the roof it's another matter: what pulls on you there leaves you some three seconds. How fast you can still move about, how far down you end up looking,
 * and how much more you see out of the corners of your eyes by the time you're there.
 */
const PULL = 11, STEER = 1.5, LOOK_DOWN = -1.05, WIDER = 0.3;
const PER_PIXEL = 0.0021;
/** How much closer things look while you hold a zoom key, and the seconds it takes to get there. */
const CLOSER = 2.8, ZOOM_SECONDS = 0.26;
const ZOOM_KEYS = ["KeyC", "KeyZ"];
/** Being carried further than this makes you dizzy. */
const STROLL = 12;

/**
 * You breathe, and nobody stands quite still. In metres: how far your chest lifts your eyes, and how far you shift your weight to the side. In radians: how far your head
 * tips with it. Then the seconds for one breath. The point you're looking at never moves, only what's round it.
 */
const BREATH = 0.012, SHIFT = 0.011, TIP = 0.003, BREATHE_SECONDS = 4.4;

export type View = { x: number; z: number; yaw: number; pitch: number };
type Trip = { from: View; to: View; seconds: number; t: number };
type Surroundings = { solids: () => Solid[]; typing: () => boolean; speaking: () => boolean; step: () => void; /** Whether the mouse is your head right now. */ looking: () => boolean; /** Whether you have your paws full. */ laden: () => boolean; /** You've come all the way down from the roof. */ fallen: () => void };

const STEPS: Record<string, [side: number, ahead: number, turn: number]> = {
  KeyW: [0, 1, 0], KeyS: [0, -1, 0], KeyA: [-1, 0, 0], KeyD: [1, 0, 0],
  ArrowUp: [0, 1, 0], ArrowDown: [0, -1, 0], ArrowLeft: [0, 0, -1], ArrowRight: [0, 0, 1],
};
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t: number) => t * t * (3 - 2 * t);
/** cubic-bezier(.33, .3, .67, 1): off at once, and a soft landing. */
const glide = (t: number) => 3 * (1 - t) ** 2 * t * 0.3 + 3 * (1 - t) * t ** 2 + t ** 3;

export class Player {
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.06, 160);
  x = 0;
  z = 0;
  /** 0 faces north; positive turns right. */
  yaw = 0;
  pitch = 0;
  private readonly pace = new THREE.Vector2();
  private turning = 0;
  private readonly keys = new Set<string>();
  /** Every key pressed while you weren't typing and not let go since. */
  private readonly held = new Set<string>();
  private trip: Trip | null = null;
  /** 0 is your own eyes, 1 is all the way in. */
  private zoom = { from: 0, to: 0, t: 1, at: 0 };
  private stride = 0;
  /** What you're standing on. */
  private ground = 0;
  private readonly legs = new Legs();
  /** The chair you're in. */
  seat: Seat | null = null;
  /** How much lower your eyes are than when you stand. */
  private sunk = 0;
  /** How long you've been breathing, and how much of it shows: all of it once you've stood still for a moment. */
  private breathing = { seconds: 0, shown: 0 };
  /** You've hit the street. Nothing moves until you're somewhere else. */
  down = false;
  /** On your way out of a chair. */
  private rising = false;
  private readonly still = matchMedia("(prefers-reduced-motion: reduce)");

  constructor(private readonly canvas: HTMLCanvasElement, private readonly world: Surroundings) {
    this.camera.rotation.order = "YXZ";
    this.listen();
  }

  get locked() {
    return document.pointerLockElement === this.canvas;
  }

  /** Give the mouse to your head. The browser may refuse, most often for a second after Esc. */
  async lock() {
    if (!this.locked) await this.canvas.requestPointerLock();
  }

  stop() {
    this.keys.clear();
    this.pace.set(0, 0);
    this.turning = 0;
    this.letGo();
  }

  /** Give the mouse back, and keep walking. */
  letGo() {
    if (this.locked) document.exitPointerLock();
  }

  /** Where you are, or will be once you've walked there. */
  get bound(): View {
    return this.trip?.to ?? this;
  }

  /** Turn your head, by angles. */
  look(right: number, up: number) {
    if (this.trip || this.down) return;
    this.yaw += right;
    this.pitch = THREE.MathUtils.clamp(this.pitch + up, -1.3, 1.3);
  }

  /** Be somewhere else at once. */
  jump(view: View) {
    this.trip = null;
    Object.assign(this, view);
    this.ground = groundAt(this.x, this.z);
    this.legs.reset();
    this.sunk = 0;
    this.seat = null;
    this.rising = this.down = false;
    this.camera.zoom = CLOSER ** this.zoom.at;
    this.camera.updateProjectionMatrix();
  }

  /** Over the edge of the roof: from 0, when you've only just gone, to 1, when you're all but there. Null with something under your feet. */
  get plunge(): number | null {
    return this.ground === STREET && !this.down ? Math.min(1, Math.max(0, -this.legs.rise) / Math.sqrt(2 * PULL * -STREET)) : null;
  }

  /** The floor you're on goes somewhere, and you with it. */
  carry(z: number) {
    this.z += z;
    if (this.trip) for (const end of [this.trip.from, this.trip.to]) end.z += z;
  }

  /** Off the floor, on something. */
  get perched() {
    return this.ground > groundAt(this.x, this.z) + STAIR;
  }

  sit(seat: Seat) {
    const feet = this.ground + this.legs.air;
    this.keys.clear();
    this.pace.set(0, 0);
    this.glide({ x: seat.x, z: seat.z, yaw: seat.yaw, pitch: -0.04 }, 0.5);
    this.seat = seat;
    // From here on it's the chair that holds you, so what you stood on goes into how far you sink.
    this.sunk -= feet;
    this.ground = 0;
    this.legs.reset();
  }

  /** To in front of it, or beside it. If it's walled in you stand up on it, and can jump out. */
  getUp() {
    if (!this.seat) return;
    const { exits, top } = this.seat;
    const { yaw, pitch } = this;
    const solids = this.world.solids();
    const exit = exits.find((spot) => roomAround(solids, GIRTH * 0.95, spot));
    this.seat = null;
    if (exit) {
      this.glide({ ...exit, yaw, pitch }, 0.35);
      this.rising = this.trip !== null;
    } else {
      this.trip = null;
      this.ground = top;
      this.sunk += top;
    }
  }

  /** Out of the way of anything that has just turned up where you are. */
  makeRoom() {
    if (!this.trip && !this.seat) Object.assign(this, keepClear(this.x, this.z, this.world.solids(), this.ground + this.legs.air));
  }

  /** Walk there if it's near and the way is open. Returns false if not. */
  stroll(view: View): boolean {
    if (Math.hypot(view.x - this.x, view.z - this.z) > STROLL) return false;
    if (!clear(this.x, this.z, view.x, view.z, this.world.solids(), GIRTH * 0.8)) return false;
    if (this.still.matches) this.jump(view);
    else {
      const from = { x: this.x, z: this.z, yaw: this.yaw, pitch: this.pitch };
      this.trip = { from, to: { ...view, yaw: this.yaw + wrapAngle(view.yaw - this.yaw) }, seconds: Math.min(1, 0.35 + Math.hypot(view.x - this.x, view.z - this.z) * 0.07), t: 0 };
    }
    return true;
  }

  /** There in this many seconds, whatever is in between. */
  glide(view: View, seconds: number) {
    if (this.still.matches) return this.jump(view);
    const { x, z, yaw, pitch } = this;
    this.trip = { from: { x, z, yaw, pitch }, to: { ...view, yaw: yaw + wrapAngle(view.yaw - yaw) }, seconds, t: 0 };
  }

  /** On your way somewhere without using your feet. */
  get carried() {
    return this.trip !== null;
  }
  get walking() {
    return this.pace.lengthSq() > 0;
  }

  /** Returns true while the view is changing. */
  update(dt: number): boolean {
    const before = [this.x, this.z, this.yaw, this.pitch, this.stride, this.zoom.at, this.ground, this.legs.air, this.legs.dip, this.sunk].join();
    if (this.down) return false;
    this.focus(dt);
    const afoot = !this.seat && !this.rising;
    if (afoot) this.fall(dt);
    if (this.trip) {
      const { from, to, seconds } = this.trip;
      const t = Math.min(1, this.trip.t + dt / seconds);
      const mix = (key: keyof View) => from[key] + (to[key] - from[key]) * ease(t);
      Object.assign(this, { x: mix("x"), z: mix("z"), yaw: mix("yaw"), pitch: mix("pitch") });
      this.trip = t < 1 ? { ...this.trip, t } : null;
    } else this.walk(dt);
    if (!this.trip) this.rising = false;
    if (afoot) this.land(dt);
    const sink = (this.seat ? SEATED : 0) - this.sunk;
    this.sunk += this.still.matches || Math.abs(sink) < 0.002 ? sink : sink * (1 - Math.exp(-dt * 9));
    const bob = this.still.matches ? 0 : Math.sin(this.stride * 3.1) * 0.014 * Math.min(1, this.pace.length() / WALK);
    this.camera.position.set(this.x, EYE + this.ground + this.legs.air - this.sunk + bob - (this.still.matches ? 0 : this.legs.dip), this.z);
    this.camera.rotation.set(this.pitch, -this.yaw, 0);
    if (this.plunge !== null) this.rush(dt, this.plunge);
    this.camera.updateMatrixWorld();
    return before !== [this.x, this.z, this.yaw, this.pitch, this.stride, this.zoom.at, this.ground, this.legs.air, this.legs.dip, this.sunk].join();
  }

  /** Moves your eyes a little, for the picture only. Call it last: whatever you aim at or read is worked out from where they'd be if you didn't breathe. */
  breathe(dt: number) {
    if (this.still.matches || this.down || this.plunge !== null) return;
    const idle = !this.walking && !this.trip && !this.legs.airborne;
    const { breathing: b, camera } = this;
    b.seconds += dt;
    b.shown += (Number(idle) - b.shown) * (1 - Math.exp(-dt * (idle ? 1.6 : 9)));
    const much = b.shown / camera.zoom; // up close it would be a lurch
    const turn = (b.seconds / BREATHE_SECONDS) * Math.PI * 2;
    // In a bit quicker than out. The weight goes from foot to foot without ever quite repeating itself, and not at all in a chair.
    const chest = Math.sin(turn + 0.35 * Math.sin(turn));
    const weight = this.seat ? 0 : 0.65 * Math.sin(turn * 0.43) + 0.35 * Math.sin(turn * 0.71 + 1);
    camera.position.y += chest * BREATH * much;
    camera.translateX(weight * SHIFT * much);
    camera.rotation.z = -weight * TIP * much;
    camera.updateMatrixWorld();
  }

  /** Your eyes go down to where you're headed, wide open, and the wind shakes you. */
  private rush(dt: number, speed: number) {
    if (this.pitch > LOOK_DOWN) this.pitch += (LOOK_DOWN - this.pitch) * (1 - Math.exp(-dt * 1.4));
    const shake = () => (Math.random() - 0.5) * 0.05 * speed ** 2;
    this.camera.position.x += shake();
    this.camera.position.z += shake();
    this.camera.rotation.z = shake() * 0.6;
    this.camera.zoom = CLOSER ** this.zoom.at * (1 - WIDER * speed);
    this.camera.updateProjectionMatrix();
  }

  private crash() {
    this.down = true;
    this.pace.set(0, 0);
    this.world.fallen();
  }

  /** Follows what's under your feet: steps in about a fifth of a second, and anything further down is a fall. */
  private land(dt: number) {
    const feet = this.ground + this.legs.air;
    const under = standingOn(this.x, this.z, this.world.solids(), feet);
    const drop = under - this.ground;
    if (Math.abs(drop) > STAIR && feet >= under - 0.02) {
      this.ground = under;
      if (!this.legs.airborne && under !== STREET) this.legs.slip();
      this.legs.air = Math.max(0, feet - under);
      if (under === STREET && this.still.matches) this.crash(); // that's enough of that
    } else this.ground += Math.abs(drop) < 0.002 ? drop : drop * (1 - Math.exp(-dt * 14));
  }

  /** Up and down again. */
  private fall(dt: number) {
    const plunging = this.ground === STREET;
    const landed = this.legs.update(dt, ceilingAt(this.x, this.z) - HEADROOM - EYE - this.ground, plunging ? PULL : undefined);
    if (landed && plunging) return this.crash();
    if (landed) this.pace.multiplyScalar(1 - STUMBLE * landed);
  }

  private leap() {
    if (this.seat) return this.getUp();
    if (!this.rising && !this.world.laden()) this.legs.jump();
  }

  /** In or out from wherever the last one got to, so a tap turns round halfway. */
  private focus(dt: number) {
    const to = ZOOM_KEYS.some((key) => this.keys.has(key)) ? 1 : 0;
    if (to !== this.zoom.to) this.zoom = { from: this.zoom.at, to, t: 0, at: this.zoom.at };
    const { from, t } = this.zoom;
    if (t === 1) return;
    this.zoom.t = this.still.matches ? 1 : Math.min(1, t + dt / ZOOM_SECONDS);
    this.zoom.at = from + (to - from) * glide(this.zoom.t);
    this.camera.zoom = CLOSER ** this.zoom.at;
    this.camera.updateProjectionMatrix();
  }

  private walk(dt: number) {
    let side = 0, ahead = 0, turn = 0;
    for (const key of this.keys) {
      const [s, a, t] = STEPS[key] ?? [0, 0, 0];
      side += s; ahead += a; turn += t;
    }
    const laden = this.world.laden();
    const running = !laden && !this.world.speaking() && (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight")); // while you speak, Shift is for who hears it
    const speed = (running ? RUN : laden ? HAUL : WALK) / Math.max(1, Math.hypot(side, ahead));
    const falling = this.plunge !== null;
    if (falling) this.pace.lerp(new THREE.Vector2(side, ahead).setLength(side || ahead ? STEER : 0), 1 - Math.exp(-dt * 2));
    else this.pace.lerp(new THREE.Vector2(side * speed, ahead * speed), 1 - Math.exp(-dt * (this.legs.airborne ? ALOFT : AFOOT)[side || ahead ? 0 : 1]));
    if (this.pace.lengthSq() < 0.001) this.pace.set(0, 0);
    this.turning += (turn * 2.3 - this.turning) * (1 - Math.exp(-dt * 20));
    if (Math.abs(this.turning) < 0.01) this.turning = 0;
    this.yaw += (this.turning * dt) / this.camera.zoom;
    if (!this.pace.x && !this.pace.y) return;

    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    // In steps shorter than you are wide, so a slow frame can't carry you through a wall.
    const steps = Math.ceil((this.pace.length() * dt) / GIRTH);
    const [across, forward] = [(this.pace.x * dt) / steps, (this.pace.y * dt) / steps];
    for (let i = 0; i < steps; i++) {
      const next = { x: this.x + sin * forward + cos * across, z: this.z - cos * forward + sin * across };
      Object.assign(this, keepClear(next.x, next.z, falling ? [TOWER] : this.world.solids(), this.ground + this.legs.air));
    }
    if (!this.legs.airborne) this.stride += Math.hypot(across, forward) * steps;
  }

  private listen() {
    document.addEventListener("keydown", (event) => {
      if (this.world.typing()) {
        // A key still down from walking up to someone, or from the list, must not type itself into the reply.
        if (event.repeat && this.held.has(event.code)) event.preventDefault();
        return;
      }
      this.held.add(event.code);
      // Only on your feet: anywhere else it presses the button you're on. One press, one jump.
      if (event.code === "Space" && this.locked) {
        event.preventDefault();
        if (!event.repeat) this.leap();
      }
      const zoom = ZOOM_KEYS.includes(event.code);
      const known = STEPS[event.code] || zoom || event.code.startsWith("Shift");
      if (!known || event.metaKey || event.ctrlKey || event.altKey) return;
      if (zoom && event.repeat) return; // you went to someone with it still down, and they need the whole view
      if (STEPS[event.code]) {
        event.preventDefault();
        if (event.repeat) return; // still down from before; only a fresh press sets off again
        const [side, ahead] = STEPS[event.code]!;
        if (this.seat && (side || ahead)) this.getUp();
        else if (!this.seat && !this.rising) this.trip = null;
        this.world.step();
      }
      this.keys.add(event.code);
    });
    document.addEventListener("keyup", (event) => {
      this.keys.delete(event.code);
      this.held.delete(event.code);
    });
    addEventListener("blur", () => {
      this.keys.clear();
      this.held.clear();
    });
    document.addEventListener("mousemove", (event) => {
      if (this.locked && this.world.looking()) {
        const turn = PER_PIXEL / this.camera.zoom; // as steady up close as it is from afar
        this.look(event.movementX * turn, -event.movementY * turn);
      }
    });
  }
}
