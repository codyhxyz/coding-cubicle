import type { Opening } from "../bridge/staff.ts";
import type { Address, Reception, Town, Worker } from "../bridge/types.ts";
import { ELEVATOR, onPodium } from "../bridge/floor.ts";
import { Labels, type Sighting } from "./labels.ts";
import { areasOf } from "./areas.ts";
import { Clipboard } from "./clipboard.ts";
import type { Target } from "./furniture.ts";
import { Grab } from "./grab.ts";
import { Hands } from "./hands.ts";
import { FloorMap } from "./map.ts";
import { Menu } from "./menu.ts";
import { record } from "./microphone.ts";
import { CREDIT, Muzak } from "./muzak.ts";
import { Panel } from "./panel.ts";
import { focalOf, fovOf, Player, type View } from "./player.ts";
import { lineUp, Queue } from "./queue.ts";
import { carry, REACTIONS, type Gesture, type Reaction } from "./reactions.ts";
import { Settings } from "./settings.ts";
import { fingers, touch } from "./touch.ts";
import { Wheel } from "./wheel.ts";
import { agents, audience, el, goalOf, letter, needsYou, own, post, span, typing } from "./words.ts";
import { World } from "./world.ts";

/**
 * Walking: the mouse is your head. Talking, queue, map, menu and settings: it's a pointer. Paused: you pressed Esc, or haven't started.
 * With fingers there's no mouse to give away, so you're never paused again once you've started.
 */
type Mode = "paused" | "walking" | "talking" | "queue" | "map" | "menu" | "settings";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("world");
const bar = $("bar");
const fade = $("fade");
const trouble = $("trouble");
const status = $("status");
const tag = $("radio");
const keys = $("keys");

const START: View = { x: ELEVATOR.x, z: ELEVATOR.z - 1, yaw: 0, pitch: -0.03 };
/** This close, someone you look at looks up. */
const HELLO = 3.6;
const CALM_FPS = 30;

// Signs and screens are painted with this font, so it has to be here first.
await Promise.all([500, 600, 700, 800].map((weight) => document.fonts.load(`${weight} 20px "Archivo Variable"`)));

let town: Town = { error: null, sections: [], workers: [], layout: {}, speaker: null };
let mode: Mode = "paused";
let picked: string | null = null;
let aimed: string | null = null;
let arrived = false;

const world = new World(canvas);
const labels = new Labels($("labels"));
const hands = new Hands(world.renderer);
const pictures = Object.fromEntries(REACTIONS.map(({ id }) => [id, hands.pictureOf(id)])) as Record<Gesture, string>;
const panel = new Panel($("panel"), { pictures, close: resume, word: haveWord, react, more: () => wheel.show() });
const queue = new Queue($("queue"), { portraitOf: world.portraitOf, visit, close: resume });
const map = new FloorMap($("map"), {
  portraitOf: world.portraitOf,
  visit,
  enter(area) {
    travel(world.front(area));
    resume();
  },
  podium() {
    travel(world.podium);
    resume();
  },
});
const menu = new Menu($("menu"), {
  portraitOf: world.portraitOf,
  faceOf: world.faceOf,
  deskOf: world.deskOf,
  hire,
  fire,
  close: resume,
});
const settings = new Settings($("settings"), resume);
const clipboard = new Clipboard(world.renderer, { changed: showLoad, say });
const player = new Player(canvas, {
  solids: () => world.solids,
  typing,
  speaking: () => speech !== null && !speech.release.signal.aborted,
  step: () => mode !== "walking" && resume(),
  looking: () => !wheel.open,
  laden: () => grab.busy,
});
const grab = new Grab(player, world, {
  async put(target, place) {
    world.leave(target, place);
    try {
      await post("/place", { ...target, place });
    } catch (error) {
      world.putBack(target);
      say(`It's back where it was: ${(error as Error).message}`);
    }
  },
  stuck: ({ area }) => say(`It has to stay in ${areasOf(town).find((a) => a.area === area)!.section.name}`),
  refused: () => say("No room to turn it here"),
});
/** What you could take hold of right now. */
let within: Target | null = null;
const muzak = new Muzak({ changed: showChannel, trouble: say });
showChannel();
const wheel = new Wheel($("wheel"), {
  pictures,
  audience() {
    const worker = watching();
    return worker && { goal: goalOf(worker), wordsOf: (reaction) => carry(reaction, worker)?.words ?? null };
  },
  pick: react,
});

function enter(next: Mode) {
  mode = next;
  if (next !== "walking") grab.drop();
  wheel.hide();
  document.body.dataset.mode = next;
  if (next !== "talking") picked = null;
  if (next !== "queue") queue.hide();
  if (next !== "map") map.close();
  if (next !== "menu") menu.close();
  if (next !== "settings") settings.hide();
  redraw();
}

/** Back on your feet, from anywhere. */
function resume() {
  enter("walking");
  if (!fingers) player.lock().catch(() => enter("paused")); // refused: the card stays up and says to click
}

function visit(paneId: string) {
  player.stop();
  picked = paneId;
  enter("talking");
  travel(world.meet(paneId, panel.box));
}

/** They have your attention, and now you want theirs. */
function haveWord() {
  panel.chat();
  placeWheel();
  travel(world.meet(picked!, panel.box)); // the panel just grew
}

/** Whoever would see what your paws do: who you're with, or who you're looking straight at. */
const watching = () => town.workers.find((w) => w.paneId === (picked ?? aimed)) ?? null;

async function react(reaction: Reaction) {
  hands.make(reaction.id);
  const worker = watching();
  if (!worker) return;
  try {
    await post(...carry(reaction, worker)!.send);
    say(`${reaction.label}: they got it`);
  } catch (error) {
    say(`Not sent: ${(error as Error).message}`);
  }
}

/** The part of the screen the panel leaves open. */
function free() {
  const [w, h] = [canvas.clientWidth, canvas.clientHeight];
  const { box } = panel;
  if (mode !== "talking") return { x: 0, y: 0, w, h };
  return box.w > w / 2 ? { x: 0, y: 0, w, h: box.y } : { x: 0, y: 0, w: box.x, h };
}

/** On the card of whoever you're with. On foot it's in the bottom right corner, or above the bar or the clipboard where one is in the way. */
function placeWheel() {
  const space = free();
  if (mode === "talking") return wheel.place(panel.dock, space);
  const x = space.w - 50;
  const floor = bar.offsetLeft + bar.offsetWidth > x - 40 ? bar.offsetTop : space.h;
  wheel.place({ x, y: Math.min(floor, space.h, onFoot() ? clipboard.top : space.h) - 50, size: 65 }, space);
}

function openQueue() {
  player.stop();
  enter("queue");
}

function openMap() {
  player.stop();
  enter("map");
  map.show(town, player);
}

/** Everything the clipboard adds to the room, or takes away again. */
function showLoad() {
  world.measure(town, clipboard.trendOf, clipboard.machine);
  clipboard.write(town, world.areaBy(player));
}

function toggleClipboard() {
  clipboard.toggle();
  drawBar();
}

/** On the radio itself, and over it for whoever is in reach. */
function showChannel() {
  const { playing } = muzak;
  world.dial.show(playing);
  tag.replaceChildren(
    el("b", {}, playing ? `${playing.number}. ${playing.channel}` : "Radio off"),
    ...(playing ? [el("small", {}, playing.song.title), el("small", {}, CREDIT)] : []),
    el("p", {}, ...(fingers ? ["Tap: "] : [el("kbd", {}, "E"), " "]), playing ? "Next channel" : "Turn it on"));
}

function toggleSettings() {
  if (settings.open) return resume();
  player.stop();
  enter("settings");
  settings.show();
}

$("gear").onclick = toggleSettings;

/** Whose area you're at, or on your way to. None is the general office. */
const zone = () => {
  const area = world.areaBy(destination ?? player.bound);
  return areasOf(town).find((a) => a.area === area)?.section ?? null;
};

function openMenu(kind: "hire" | "fire") {
  if (menu.kind === kind) return resume();
  const here = zone();
  const suspect = watching(); // before the menu takes your eyes off them
  player.stop();
  enter("menu");
  if (kind === "fire" && suspect) menu.confirm(suspect, town.sections.find((s) => s.id === suspect.sectionId)!);
  else menu[kind](town, here);
}

/** Hired a moment ago, and where you stood when you did it. */
let newcomer: { paneId: string; where: string; x: number; z: number } | null = null;

async function hire(opening: Opening, where: string) {
  const { x, z } = destination ?? player.bound;
  resume();
  say(`Hiring ${opening.role === "employee" ? "an employee" : opening.sectionId ? "a manager" : "the assistant manager"} for ${where}…`, true);
  try {
    const { paneId } = await post<{ paneId: string }>("/hire", opening);
    newcomer = { paneId, where, x, z };
    greet();
  } catch (error) {
    say(`Nobody was hired: ${(error as Error).message}`);
  }
}

/** Once they have a desk: over to them for their first task, unless you've gone off to do something else. */
function greet() {
  if (!newcomer || !town.workers.some((w) => w.paneId === newcomer!.paneId)) return;
  const { paneId, where, x, z } = newcomer;
  newcomer = null;
  const waited = (mode === "walking" || mode === "paused") && Math.hypot(player.x - x, player.z - z) < 3;
  say(waited ? "" : `They're at their desk in ${where}`);
  if (waited) visit(paneId);
}

async function fire(worker: Worker) {
  resume();
  world.doom(worker.paneId, true);
  try {
    await post("/fire", { paneId: worker.paneId });
    say(`Fired: ${goalOf(worker)}`);
  } catch (error) {
    world.doom(worker.paneId, false);
    say(`Nobody was fired: ${(error as Error).message}`);
  }
}

const onFoot = () => mode === "walking" || mode === "paused";
/** Close enough to turn the dial, and looking at it. Not from the podium, where E is the microphone. */
const atRadio = () => (onFoot() && !onStage ? world.radioAt(player.camera) : null);
/** Whoever would hear you if you spoke now: who you're with, else who you're looking at, else the nearest. */
let near: string | null = null;
/**
 * What you're saying out loud, until they have it. `to` keeps listening even if you look away or walk off.
 * With `crowd` it's everyone in range instead, wherever you walk. `hears` is settled when you let go.
 * `busy` counts who's in range but at a prompt. `doing` is what's going on while nobody is listening yet, or any more.
 */
let speech: { to: string; crowd: boolean; hears: string[]; busy: number; doing: string; release: AbortController } | null = null;

/** Everyone in range, nearest first, and whoever you're looking straight at, however far away they are. With the podium's microphone on, the entire office is in range. */
const earshot = () => [...new Set([...world.within(world.live ? Infinity : settings.hearing, player.camera), ...(aimed ? [aimed] : [])])];

let onStage = false;
/** The microphone is only for whoever is up there, but it won't cut you off in the middle of a sentence. */
function followStage() {
  const up = onPodium(player);
  if (world.live && !up && !speech) toggleMic();
  if (up === onStage) return;
  onStage = up;
  if (up && !world.live && onFoot()) say(fingers ? "Turn on the microphone, and everyone hears you" : "Press E to turn on the microphone");
  drawBar();
}

function toggleMic() {
  world.live = !world.live;
  const { length } = town.workers;
  say(world.live ? `Microphone on. ${length === 1 ? "The only agent is" : `All ${length} agents are`} within earshot${fingers ? "" : ". Hold V to talk"}` : "Microphone off");
  drawBar();
}

/** `wide` is with Shift. At the microphone it's always everyone. */
async function speak(wide: boolean) {
  const crowd = wide || world.live;
  if (speech || !(onFoot() || mode === "talking")) return;
  const worker = town.workers.find((w) => w.paneId === near);
  if (!worker) return say("No agent is close enough to hear you");
  const mine = (speech = { to: worker.paneId, crowd, hears: [] as string[], busy: 0, doing: "Turning the microphone on…", release: new AbortController() });
  const now = (doing: string) => {
    mine.doing = doing;
    drawBar();
  };
  clearTimeout(narrowing);
  say(""); // the button says it all until you're done
  reach();
  drawBar();
  try {
    if (!crowd) pickable(worker);
    muzak.mute(true);
    const sound = await record(mine.release.signal, () => now("")).finally(() => muzak.mute(false));
    if (!sound) return say("Hold V for as long as you talk");
    now("Writing down what you said…");
    const { text } = await post<{ text: string }>("/hear", sound);
    say(text ? await deliver(mine, text) : "Nothing was sent: no words in that");
  } catch (error) {
    say(`Nothing was sent: ${(error as Error).message}`);
  } finally {
    speech = null;
    drawBar();
  }
}

/** Keeps up with who hears you, while you hold the key. */
function reach() {
  if (!speech || speech.release.signal.aborted) return;
  const { hears, busy } = audience(town.workers, speech, earshot());
  const ids = hears.map((w) => w.paneId);
  if (ids.join() === speech.hears.join() && busy.length === speech.busy) return;
  Object.assign(speech, { hears: ids, busy: busy.length });
  drawBar();
}

/** What the talk button says: how to use it, and while you do, how many get it. */
function talkText() {
  if (!speech) return "Hold to talk";
  const { doing, hears, busy } = speech;
  return doing || `${agents(hears.length)} can hear you${busy ? `, ${busy} at a prompt can't` : ""}`;
}

async function deliver({ to, crowd, hears }: NonNullable<typeof speech>, text: string) {
  if (!crowd) {
    const worker = town.workers.find((w) => w.paneId === to);
    if (!worker) throw new Error("they left");
    pickable(worker);
    await post(...letter(to, worker.prompt, text));
    return `They heard: ${text}`;
  }
  if (!hears.length) throw new Error("no agent in range could hear you");
  const { heard, missed, why } = await post<Reception>("/address", { to: hears, text } satisfies Address);
  if (!heard) throw new Error(why);
  return `${agents(heard)} heard: ${text}${missed ? ` (${missed} didn't: ${why})` : ""}`;
}

let narrowing: Timer | undefined;
/** Shift makes it everyone in range. Nobody lets go of two keys at the same moment, so letting go of Shift only counts if you keep talking. */
function widen(crowd: boolean) {
  clearTimeout(narrowing);
  const change = () => {
    if (!speech || speech.release.signal.aborted) return;
    speech.crowd = crowd || world.live;
    reach();
  };
  if (crowd) change();
  else narrowing = setTimeout(change, 300);
}

/** In the reply box V is a letter, unless the box is empty and you hold it. */
let holding: Timer | undefined;
function holdToTalk(event: KeyboardEvent) {
  const box = event.target;
  if (event.key === "Shift" || event.repeat) return;
  clearTimeout(holding);
  if (event.code !== "KeyV" || event.metaKey || event.ctrlKey || event.altKey || mode !== "talking") return;
  if (!(box instanceof HTMLTextAreaElement) || box.value) return;
  holding = setTimeout(() => {
    box.value = "";
    box.dispatchEvent(new Event("input")); // so it isn't kept as a draft either
    speak(event.shiftKey);
  }, 300);
}

/** Words typed at a menu that takes none would press its keys. */
function pickable({ prompt }: Worker) {
  if (prompt && !own(prompt)) throw new Error("they need you to pick an option. Click them to see it");
}

function hush() {
  clearTimeout(holding);
  reach(); // whoever is lit now is who gets it
  speech?.release.abort();
}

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
  const { blocked, finished } = lineUp(town);
  return [...blocked, ...finished].find((w) => w.paneId !== picked);
}

function drawBar() {
  const worker = next();
  const section = town.sections.find((s) => s.id === worker?.sectionId);
  const focused = [...bar.querySelectorAll("button")].indexOf(document.activeElement as HTMLButtonElement);
  const waiting = town.workers.filter(needsYou).length;
  const buttons = [
    ...(worker && section ? [el("button", { className: "next", onclick: () => visit(worker.paneId) },
      el("kbd", {}, "N"),
      el("img", { src: world.portraitOf(section.emblem), alt: "" }),
      el("span", {}, el("b", {}, section.name), el("small", {}, `${needsYou(worker) ? "waiting" : "finished"}${worker.since ? ` ${span(worker.since)}` : ""}`)))] : []),
    el("button", { onclick: () => (queue.open ? resume() : openQueue()) }, el("kbd", {}, "B"), waiting ? `${waiting} blocked` : "Blocked"),
    el("button", { onclick: () => (map.open ? resume() : openMap()) }, el("kbd", {}, "M"), "Map"),
    el("div", { className: "pair" },
      el("kbd", { onclick: () => openMenu("hire") }, "H"), el("kbd", { onclick: () => openMenu("fire") }, "F"),
      el("button", { onclick: () => openMenu("hire") }, "Hire"), "/", el("button", { onclick: () => openMenu("fire") }, "Fire")),
    el("button", { onclick: toggleClipboard, ariaPressed: String(clipboard.held) }, ...(mode === "talking" ? [] : [el("kbd", {}, "1")]), "Clipboard"), // on a card, 1 is a paw
    ...(onStage && onFoot() ? [el("button", { className: "mic", onclick: toggleMic, ariaPressed: String(world.live) }, el("kbd", {}, "E"), "Microphone")] : []),
    ...(speech || near ? [el("button", { className: `voice${speech ? " on" : ""}`, onpointerdown: (event: PointerEvent) => speak(event.shiftKey) }, el("kbd", {}, "V"), talkText())] : []),
  ];
  if (worker) buttons[0]!.dataset.mood = worker.mood;
  bar.replaceChildren(...buttons);
  bar.querySelectorAll("button")[focused]?.focus();
  placeWheel();
}

function redraw() {
  const worker = town.workers.find((w) => w.paneId === picked) ?? null;
  const section = town.sections.find((s) => s.id === worker?.sectionId) ?? null;
  panel.show(worker, section, section ? world.portraitOf(section.emblem) : "");
  if (mode === "queue") queue.show(town);
  if (map.open) map.show(town, player);
  menu.update(town);
  drawBar();
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Shift") widen(true);
  if (event.code === "KeyV" && speech) event.preventDefault(); // or it types itself while you talk
  holdToTalk(event);
  if (event.key === "Escape" && mode === "menu" && menu.back()) return;
  if (event.key === "Escape" && (mode === "talking" || mode === "queue" || mode === "map" || mode === "menu" || mode === "settings")) return resume();
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || typing()) return;
  if (event.code === "KeyG" && grab.busy) grab.drop();
  else if (event.code === "KeyG" && within) grab.take(within);
  if (event.code === "KeyR" && grab.busy) grab.turn();
  else if (event.code === "KeyR" && (onFoot() || mode === "talking")) wheel.press();
  if (event.code === "Enter" && mode === "talking" && !panel.chatting && document.activeElement?.tagName !== "BUTTON") {
    event.preventDefault(); // or it sends an empty line
    haveWord();
  }
  if (event.code === "KeyB") queue.open ? resume() : openQueue();
  if (event.code === "KeyM") map.open ? resume() : openMap();
  if (event.code === "KeyV") speak(event.shiftKey);
  if (event.code === "KeyE" && onStage && onFoot()) toggleMic();
  if (event.code === "Comma") toggleSettings();
  if (event.code === "KeyE" && atRadio()) muzak.next();
  if (event.code === "KeyH") openMenu("hire");
  if (event.code === "KeyF") openMenu("fire");
  const digit = Number(event.code.match(/^(?:Digit|Numpad)([1-9])$/)?.[1]);
  if (digit && mode === "menu") {
    event.preventDefault(); // or the 2 lands in the name box
    menu.press(digit);
  } else if (digit && mode === "queue") {
    queue.press(digit);
  } else if (digit && mode === "talking") {
    panel.press(digit);
  } else if (digit === 1) {
    event.preventDefault();
    toggleClipboard();
  }
  if (event.code === "KeyN") {
    const worker = next();
    if (!worker) return;
    event.preventDefault(); // or the N lands in the reply box
    visit(worker.paneId);
  }
});

document.addEventListener("keyup", (event) => {
  if (event.code === "KeyV") hush();
  if (event.key === "Shift") widen(false);
});
addEventListener("pointerup", hush);
addEventListener("pointercancel", hush);
addEventListener("blur", hush);

/** Music from the moment you walk in. On the way up, because a finger touching down doesn't count as a yes to sound yet. */
const strikeUp = () => mode !== "paused" && navigator.userActivation.hasBeenActive && muzak.start();
document.addEventListener("pointerup", strikeUp);
document.addEventListener("keyup", strikeUp);

if (fingers) {
  touch(canvas, {
    down: () => mode !== "walking" && resume(),
    drag: (dx, dy) => player.look(-dx / focalOf(canvas), dy / focalOf(canvas)),
    tap: (x, y) => {
      if (world.radioAt(player.camera, { x, y })) return muzak.next();
      const seen = world.inView(player.camera);
      const who = world.tappedAt(player.camera, seen, labels.bubbles(seen), { x, y });
      if (who) return visit(who);
      // Straight there, or as far as the furniture lets you.
      for (const far of [9, 6, 4, 2.5, 1.5]) {
        const spot = world.floorAt(player.camera, { x, y }, far);
        if (!spot || player.stroll({ yaw: player.yaw, pitch: player.pitch, ...spot })) return;
      }
    },
  });
} else {
  canvas.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    if (!player.locked) resume();
    else if (grab.busy) grab.drop();
    else if (atRadio()) muzak.next();
    else if (aimed) visit(aimed);
  });
}

new ResizeObserver(() => {
  world.resize(canvas.clientWidth, canvas.clientHeight);
  player.camera.fov = fovOf(canvas);
  player.camera.aspect = canvas.clientWidth / canvas.clientHeight;
  player.camera.updateProjectionMatrix();
  clipboard.resize(canvas.clientWidth, canvas.clientHeight);
  placeWheel();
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
  if (locked && mode === "paused") enter("walking");
  if (locked && mode !== "walking") player.stop(); // you opened something before the browser was done
  if (!locked && mode === "walking") enter("paused");
}
/** What you can press, for whatever you're looking at or holding. */
let pressable = "";
function showKeys() {
  const hints = grab.busy ? [["R", "Turn"], ["G", "Put down"]] : [...(aimed ? [["Click", "Talk"], ["R", "React"]] : []), ...(within ? [["G", "Grab"]] : [])];
  keys.hidden = !hints.length;
  if (String(hints) === pressable) return;
  pressable = String(hints);
  keys.replaceChildren(...hints.map(([key, what]) => el("span", {}, el("kbd", {}, key!), what!)));
}
/** The browser stops calling this when the page is hidden, so nothing is drawn then. */
function frame(ms: number) {
  requestAnimationFrame(frame);
  if (!arrived || (!moving && !hands.busy && mode !== "walking" && ms - last < 1000 / CALM_FPS - 3)) return;
  const dt = Math.min(0.1, (ms - last) / 1000);
  last = ms;
  followLock();
  moving = player.update(dt);
  grab.frame(dt);
  followStage();
  if (picked) placeWheel(); // the card moves it along whenever anything above it grows
  const seen = world.inView(player.camera);
  const dial = atRadio();
  tag.hidden = !dial;
  if (dial) tag.style.transform = `translate(${Math.round(dial.x)}px, ${Math.round(dial.y)}px) translate(-50%, -100%)`;
  // Whoever you opened the wheel at stays the one it's for.
  if (!wheel.open) aimed = mode === "walking" && !fingers && !dial && !grab.busy ? world.aimedAt(player.camera, seen, labels.bubbles(seen), aimed) : null;
  const nearest = picked ?? (onFoot() ? (aimed ?? earshot()[0] ?? null) : null);
  if (nearest !== near) {
    near = nearest;
    drawBar();
  }
  reach();
  // The goals of the area you're at, and of whoever you look straight at. What they need comes with it once you're there, or zoom in: nearer is always more. While you talk to someone, read the map or have something open, only of whoever else hears you.
  const here = world.areaBy(player);
  if (clipboard.held && here !== clipboard.at) showLoad();
  // From the podium that's everyone, and a floor full of goals is too much to look at.
  const hears = world.live ? [] : (speech?.hears ?? []);
  const labelled = (s: Sighting) => (onFoot() && ((s.area === here && !s.behind && !clipboard.covers(s)) || s.paneId === town.speaker?.paneId)) || (hears.includes(s.paneId) && s.paneId !== picked);
  const target = (onFoot() && seen.find((s) => s.paneId === aimed)) || null;
  const shown = seen.filter((s) => s === target || labelled(s));
  within = mode === "walking" && !fingers && !dial && !grab.busy && !wheel.open ? world.thingAt(player.camera, aimed) : null;
  showKeys();
  labels.frame(dt, shown, town, target && { paneId: target.paneId, full: target.area === here || player.camera.zoom > 1, passing: !labelled(target) }, hears, canvas.clientWidth, clipboard);
  // Under where you look, or under their bubble if you're looking at that.
  const theirs = labels.bubbles(shown).find(({ paneId }) => paneId === aimed);
  const bubble = theirs?.open ?? theirs?.small;
  keys.style.top = `${Math.round(Math.max(canvas.clientHeight / 2 + 26, bubble ? bubble.y + bubble.h + 8 : 0))}px`;
  const engaged = picked ?? (speech && !speech.crowd ? speech.to : null) ?? (aimed && world.distanceTo(aimed, player.camera) < HELLO ? aimed : null);
  // With reduced motion everyone holds one pose, already settled.
  world.draw(still.matches ? 1 : ms / 1000, still.matches ? 9 : dt, player.camera, engaged);
  clipboard.draw(still.matches ? 9 : dt, onFoot() && !hands.busy && !grab.busy); // you need that paw
  hands.draw(dt, still.matches, { w: canvas.clientWidth, h: canvas.clientHeight }, free());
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
  if (world.update(town) && arrived) player.makeRoom();
  if (clipboard.held) showLoad();
  if (picked && !town.workers.some((w) => w.paneId === picked)) resume();
  else redraw();
  if (!arrived) player.jump(START);
  arrived = true;
  greet();
};
events.addEventListener("news", ({ data }) => say(JSON.parse(data)));
events.onerror = () => complain("The bridge stopped, so this place is out of date. Run bun start in coding-cubicle.");
