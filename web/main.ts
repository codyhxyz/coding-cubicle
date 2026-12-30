import type { Town, Worker } from "../bridge/types.ts";
import { ELEVATOR } from "../bridge/floor.ts";
import { Labels } from "./labels.ts";
import { FloorMap } from "./map.ts";
import { record } from "./microphone.ts";
import { Panel } from "./panel.ts";
import { Player, type View } from "./player.ts";
import { Settings } from "./settings.ts";
import { el, goalOf, needsYou, post, span, typing } from "./words.ts";
import { World } from "./world.ts";

/**
 * Walking: the mouse is your head. Talking, map and settings: it's a pointer. Paused: you pressed Esc, or haven't started.
 */
type Mode = "paused" | "walking" | "talking" | "map" | "settings";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("world");
const bar = $("bar");
const fade = $("fade");
const trouble = $("trouble");
const status = $("status");

const START: View = { x: ELEVATOR.x, z: ELEVATOR.z - 1, yaw: 0, pitch: -0.03 };
/** This close, someone you look straight at looks up. */
const HELLO = 2.7;
const CALM_FPS = 30;

// Signs and screens are painted with this font, so it has to be here first.
await Promise.all([500, 600, 700, 800].map((weight) => document.fonts.load(`${weight} 20px "Archivo Variable"`)));

let town: Town = { error: null, sections: [], workers: [] };
let mode: Mode = "paused";
let picked: string | null = null;
let aimed: string | null = null;
let arrived = false;

const world = new World(canvas);
const labels = new Labels($("labels"));
const panel = new Panel($("panel"), resume);
const map = new FloorMap($("map"), {
  portraitOf: world.portraitOf,
  visit,
  enter(area) {
    travel(world.front(area));
    resume();
  },
});
const settings = new Settings($("settings"), resume);
const player = new Player(canvas, {
  solids: () => world.solids,
  typing,
  step: () => mode !== "walking" && resume(),
});

function enter(next: Mode) {
  mode = next;
  document.body.dataset.mode = next;
  if (next !== "talking") picked = null;
  if (next !== "map") map.close();
  if (next !== "settings") settings.hide();
  redraw();
}

/** Back on your feet, from anywhere. */
function resume() {
  enter("walking");
  player.lock().catch(() => enter("paused")); // refused: the card stays up and says to click
}

function visit(paneId: string) {
  player.stop();
  picked = paneId;
  enter("talking");
  travel(world.meet(paneId, panel.box.x));
}

function openMap() {
  player.stop();
  enter("map");
  map.show(town, player);
}

function openSettings() {
  player.stop();
  enter("settings");
  settings.show();
}

const onFoot = () => mode === "walking" || mode === "paused";
/** Whoever would hear you if you spoke now. */
let near: string | null = null;
/** Whoever you're speaking to out loud, until they have it. They keep listening even if you walk off. */
let speech: { paneId: string; release: AbortController } | null = null;

async function speak() {
  const worker = town.workers.find((w) => w.paneId === near);
  if (speech || !onFoot()) return;
  if (!worker) return say("No agent is close enough to hear you");
  const { paneId } = worker;
  const release = new AbortController();
  speech = { paneId, release };
  drawBar();
  try {
    listening(worker);
    say("Turning the microphone on…", true);
    const sound = await record(release.signal, () => say(`Listening: ${goalOf(worker)}`, true));
    if (!sound) return say("Hold V for as long as you talk");
    say("Writing down what you said…", true);
    const { text } = await post<{ text: string }>("/hear", sound);
    if (!text) return say("Nothing was sent: no words in that");
    const now = town.workers.find((w) => w.paneId === paneId);
    if (!now) throw new Error("they left");
    listening(now);
    await post("/tell", { paneId, text });
    say(`They heard: ${text}`);
  } catch (error) {
    say(`Nothing was sent: ${(error as Error).message}`);
  } finally {
    speech = null;
    drawBar();
  }
}

/** Words typed at an approval prompt would press its keys. */
function listening({ mood }: Worker) {
  if (mood === "blocked") throw new Error("they need your approval in herdr first");
}

const hush = () => speech?.release.abort();

let quiet: Timer | undefined;
/** One line at the top. It goes away by itself, unless something is still going on. */
function say(text: string, ongoing = false) {
  clearTimeout(quiet);
  status.textContent = text;
  if (!ongoing) quiet = setTimeout(() => (status.textContent = ""), 7000);
}

let destination: View | null = null;
/** On foot if there's a clear way, otherwise through a blink of white. */
async function travel(to: View) {
  if (player.stroll(to)) return;
  const already = destination !== null;
  destination = to;
  if (already) return;
  await fade.animate({ opacity: [0, 1] }, { duration: 130, fill: "forwards" }).finished;
  player.jump(destination);
  destination = null;
  fade.animate({ opacity: [1, 0] }, { duration: 260, fill: "forwards" });
}

/** The next person who needs you, longest wait first; then whoever has finished. */
function next(): Worker | undefined {
  const line = (list: Worker[]) => list.filter((w) => w.paneId !== picked).sort((a, b) => (a.since ?? 0) - (b.since ?? 0));
  return line(town.workers.filter(needsYou))[0] ?? line(town.workers.filter((w) => w.mood === "finished"))[0];
}

function drawBar() {
  const worker = next();
  const section = town.sections.find((s) => s.id === worker?.sectionId);
  const listener = town.workers.find((w) => w.paneId === (speech?.paneId ?? (onFoot() ? near : null)));
  const focused = [...bar.children].indexOf(document.activeElement!);
  const buttons = [
    ...(worker && section ? [el("button", { className: "next", onclick: () => visit(worker.paneId) },
      el("kbd", {}, "N"),
      el("img", { src: world.portraitOf(section.emblem), alt: "" }),
      el("span", {}, el("b", {}, section.name), el("small", {}, `${needsYou(worker) ? "waiting" : "finished"}${worker.since ? ` ${span(worker.since)}` : ""}`)))] : []),
    el("button", { onclick: () => (map.open ? resume() : openMap()) }, el("kbd", {}, "M"), "Map"),
    el("button", { onclick: () => (settings.open ? resume() : openSettings()) }, el("kbd", {}, ","), "Settings"),
    ...(listener ? [el("button", { className: `voice${speech ? " on" : ""}`, onpointerdown: speak }, el("kbd", {}, "V"), el("span", {}, `Hold to talk: ${goalOf(listener)}`))] : []),
  ];
  if (worker) buttons[0]!.dataset.mood = worker.mood;
  bar.replaceChildren(...buttons);
  buttons[focused]?.focus();
}

function redraw() {
  const worker = town.workers.find((w) => w.paneId === picked) ?? null;
  const section = town.sections.find((s) => s.id === worker?.sectionId) ?? null;
  panel.show(worker, section, section ? world.portraitOf(section.emblem) : "");
  if (map.open) map.show(town, player);
  drawBar();
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && (mode === "talking" || mode === "map" || mode === "settings")) return resume();
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || typing()) return;
  if (event.code === "KeyM") map.open ? resume() : openMap();
  if (event.code === "KeyV") speak();
  if (event.code === "Comma") settings.open ? resume() : openSettings();
  if (event.code === "KeyN") {
    const worker = next();
    if (!worker) return;
    event.preventDefault(); // or the N lands in the reply box
    visit(worker.paneId);
  }
});

document.addEventListener("keyup", (event) => event.code === "KeyV" && hush());
addEventListener("pointerup", hush);
addEventListener("blur", hush);

canvas.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  if (!player.locked) resume();
  else if (aimed) visit(aimed);
});

new ResizeObserver(() => {
  world.resize(canvas.clientWidth, canvas.clientHeight);
  player.camera.aspect = canvas.clientWidth / canvas.clientHeight;
  player.camera.updateProjectionMatrix();
}).observe(canvas);

const still = matchMedia("(prefers-reduced-motion: reduce)");
let last = 0;
let moving = false;
let locked = false;
/** Looked up every frame, because Chrome can be slow to say that Esc gave the mouse back. */
function followLock() {
  if (player.locked === locked) return;
  locked = player.locked;
  if (locked) document.body.classList.add("walked"); // they know how now, so the card gets short
  if (locked && mode !== "walking") enter("walking");
  if (!locked && mode === "walking") enter("paused");
}
/** The browser stops calling this when the page is hidden, so nothing is drawn then. */
function frame(ms: number) {
  requestAnimationFrame(frame);
  if (!arrived || (!moving && mode !== "walking" && ms - last < 1000 / CALM_FPS - 3)) return;
  const dt = Math.min(0.1, (ms - last) / 1000);
  last = ms;
  followLock();
  moving = player.update(dt);
  const seen = world.inView(player.camera);
  const nearest = world.nearest(player.camera, settings.hearing);
  if (nearest !== near) {
    near = nearest;
    drawBar();
  }
  aimed = mode === "walking" ? world.aimedAt(player.camera, seen) : null;
  // The goals of the area you're at, and of whoever you look straight at. None while you talk to someone, read the map or have something open.
  const here = world.areaBy(player);
  const shown = !onFoot() ? [] : seen.filter((s) => s.area === here || s.paneId === aimed || s.paneId === speech?.paneId);
  labels.frame(dt, shown, town.workers, aimed, canvas.clientWidth);
  const engaged = picked ?? speech?.paneId ?? (aimed && world.distanceTo(aimed, player.camera) < HELLO ? aimed : null);
  // With reduced motion everyone holds one pose, already settled.
  world.draw(still.matches ? 1 : ms / 1000, still.matches ? 9 : dt, player.camera, engaged);
}
requestAnimationFrame(frame);

const complain = (message: string | null) => {
  trouble.hidden = !message;
  trouble.textContent = message;
};

const events = new EventSource("/events");
events.onmessage = ({ data }) => {
  const update: Town = JSON.parse(data);
  complain(update.error);
  if (update.error) return;
  town = update;
  world.update(town);
  if (picked && !town.workers.some((w) => w.paneId === picked)) resume();
  else redraw();
  if (!arrived) player.jump(START);
  arrived = true;
};
events.onerror = () => complain("The bridge stopped, so this place is out of date. Run bun start in coding-cubicle.");
