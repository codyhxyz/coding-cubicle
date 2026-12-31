import { chromium, type Page } from "playwright";
import { serveDemo } from "./server.ts";

/** Runs in the page before anything else: time only moves when the camera says so, and the mouse can be locked with nobody there. */
function takeOver() {
  let now = performance.now();
  const started = Date.now() - now;
  let waiting: FrameRequestCallback[] = [];
  performance.now = () => now;
  Date.now = () => started + now;
  window.requestAnimationFrame = (callback) => waiting.push(callback);

  let locked: Element | null = null;
  Object.defineProperty(document, "pointerLockElement", { get: () => locked });
  HTMLCanvasElement.prototype.requestPointerLock = async function () { locked = this; };
  document.exitPointerLock = () => { locked = null; };

  const ours = new Set<Animation>();
  Object.assign(window, {
    tick(ms: number) {
      now += ms;
      for (const animation of document.getAnimations()) {
        const at = ours.has(animation) ? Number(animation.currentTime) + ms : 0;
        ours.add(animation);
        animation.pause();
        if (at < Number(animation.effect!.getComputedTiming().endTime)) animation.currentTime = at;
        else animation.finish();
      }
      const callbacks = waiting;
      waiting = [];
      for (const callback of callbacks) callback(now);
    },
    turn(movementX: number, movementY: number) {
      document.dispatchEvent(new MouseEvent("mousemove", { movementX, movementY }));
    },
  });
}
declare const tick: (ms: number) => void;
declare const turn: (x: number, y: number) => void;

/** Radians per pixel of mouse, as in player.ts. */
const PER_PIXEL = 0.0021;
export type Stage = Awaited<ReturnType<typeof open>>;

/** The demo in a browser with its own clock. `shot` is called after every frame that passes. */
export async function open(size: { width: number; height: number }, fps: number, scale = 1.5) {
  const server = serveDemo(0);
  const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
  const page: Page = await browser.newPage({ viewport: size, deviceScaleFactor: scale });
  page.on("pageerror", (error) => { throw error; });
  await page.addInitScript(takeOver);
  await page.goto(server.url.href);
  await page.waitForSelector("#everyone b");

  let shot = async () => {};
  const frames = async (count: number, each?: (t: number) => Promise<unknown>) => {
    for (let i = 1; i <= count; i++) {
      await each?.(i / count);
      await page.evaluate((ms) => tick(ms), 1000 / fps);
      await shot();
    }
  };
  /** Turn your head by this much over some frames, starting and stopping gently. */
  const look = (yaw: number, pitch: number, count: number) => {
    const ease = (t: number) => t * t * (3 - 2 * t);
    let last = 0;
    return frames(count, (t) => {
      const step = ease(t) - last;
      last = ease(t);
      return page.evaluate(([x, y]) => turn(x!, y!), [(yaw * step) / PER_PIXEL, (-pitch * step) / PER_PIXEL]);
    });
  };
  await frames(2);
  return {
    page, frames, look,
    onFrame(next: () => Promise<void>) { shot = next; },
    async close() { await browser.close(); await server.stop(true); },
  };
}
