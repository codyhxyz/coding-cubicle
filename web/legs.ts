/**
 * What your legs do, shaped like a note. Attack: off the floor the moment you ask, at full speed. Sustain: a moment at the top, to look around and pick where you land.
 * Decay: down harder than you went up. Release: your knees give, and only once you're up again can you go again.
 */

/**
 * How high you jump, in metres: your eyes stay just under the ceiling, even on the podium.
 * Then what pulls on you going up and coming down, and how slow counts as the top, where it's only half of that.
 */
const LEAP = 1.3, UP = 36, DOWN = 58, TOP = 2;
const LAUNCH = Math.sqrt(2 * UP * LEAP - TOP * TOP);
/** How hard you land from a jump on level ground. From higher up it's harder, but your legs only give so much. */
const THUD = Math.sqrt(2 * DOWN * LEAP - TOP * TOP), HARDEST = 1.25;
/** After landing that hard: seconds until you can jump again, how far your knees give in metres, and how quickly they're straight again. */
const REST = 0.1, GIVE = 0.075, SPRING = 30;
/** Seconds: a jump you ask for this much too early still happens, as soon as it can, and so does one just after you've walked off an edge. */
const EARLY = 0.12, LATE = 0.09;
/** So short that a slow frame doesn't change the shape of it. */
const STEP = 1 / 240;

export class Legs {
  /** How far your feet are above what you're standing on, and how fast they're going up. */
  air = 0;
  rise = 0;
  /** How much lower your eyes are because your knees are bent, and how fast they're bending. */
  dip = 0;
  private bend = 0;
  private wish = 0;
  private rest = 0;
  private edge = 0;

  get airborne() {
    return this.air > 0 || this.rise !== 0;
  }

  /** One jump for every time you ask, however long you keep the key down. */
  jump() {
    this.wish = EARLY;
    this.go();
  }

  /** You've walked off something. */
  slip() {
    this.edge = LATE;
  }

  reset() {
    this.air = this.rise = this.dip = this.bend = this.wish = this.rest = this.edge = 0;
  }

  private go() {
    if (this.wish <= 0 || (this.airborne ? this.edge <= 0 : this.rest > 0)) return;
    this.wish = this.edge = 0;
    this.rise = LAUNCH;
  }

  /** `room` is how high your feet can go here. A `fall` pulls on you in its own way and has no landing. Returns how hard you landed, 1 being from an ordinary jump, or 0 if you didn't. */
  update(dt: number, room: number, fall?: number): number {
    let landed = 0;
    const steps = Math.ceil(dt / STEP - 1e-6);
    for (let i = 0; i < steps; i++) landed ||= this.step(dt / steps, room, fall);
    return landed;
  }

  private step(dt: number, room: number, fall?: number): number {
    // Knees: a spring that comes back once and never bounces, worked out exactly.
    const pull = this.bend + SPRING * this.dip, left = Math.exp(-SPRING * dt);
    this.dip = (this.dip + pull * dt) * left;
    this.bend = (this.bend - SPRING * pull * dt) * left;
    if (this.dip < 0.0005 && Math.abs(this.bend) < 0.01) this.dip = this.bend = 0;

    this.rest = Math.max(0, this.rest - dt);
    this.edge = Math.max(0, this.edge - dt);
    if (this.airborne) this.wish = Math.max(0, this.wish - dt); // on the floor you're only waiting for your legs
    if (fall === undefined) this.go();
    if (!this.airborne) return 0;

    const weight = this.rise > 0 ? UP : (fall ?? DOWN);
    const g = Math.abs(this.rise) < TOP && fall === undefined ? weight / 2 : weight;
    this.air += this.rise * dt - (g * dt * dt) / 2;
    this.rise -= g * dt;
    if (this.air > room) [this.air, this.rise] = [room, Math.min(0, this.rise)];
    if (this.air > 0 || this.rise > 0) return 0;
    const hard = -this.rise / THUD;
    this.air = this.rise = 0;
    if (fall !== undefined) return hard;
    const felt = Math.min(HARDEST, hard);
    this.rest = REST * felt;
    this.bend += GIVE * felt * SPRING * Math.E;
    return felt;
  }
}
