import type { Opening } from "../bridge/staff.ts";
import type { Address, Reception, Town, Worker } from "../bridge/types.ts";
import { ELEVATOR, onPodium } from "../bridge/floor.ts";
import { Attention, loudness } from "./attention.ts";
import { Labels, type Sighting } from "./labels.ts";
import { amplify, hall } from "./loudspeakers.ts";
import { areasOf } from "./areas.ts";
import { Ambience } from "./ambience.ts";
import { Babble } from "./babble.ts";
import { Chatter } from "./chatter.ts";
import { Clipboard } from "./clipboard.ts";
import type { Place, Seat } from "../bridge/layout.ts";
import type { Target } from "./furniture.ts";
import type { Gadget } from "./gadget.ts";
import { Grab } from "./grab.ts";
import { Hands } from "./hands.ts";
import { Menu } from "./menu.ts";
import { record } from "./microphone.ts";
import { CREDIT, Muzak } from "./muzak.ts";
import { Minimap, type Going } from "./minimap.ts";
import { Panel } from "./panel.ts";
import { focalOf, fovOf, Player, type View } from "./player.ts";
import { lineUp, needing, People } from "./people.ts";
import { carry, type Reaction } from "./reactions.ts";
import { Settings } from "./settings.ts";
import { sounds } from "./sounds.ts";
import { Spectrum } from "./spectrum.ts";
import { framedBySite } from "./front.ts";
import { fingers, touch } from "./touch.ts";
import { FastTravel } from "./travel.ts";
import { Viewer } from "./viewer.ts";
import { Wheel } from "./wheel.ts";
import { agents, audience, el, goalOf, letter, own, post, span, typing } from "./words.ts";
import { World } from "./world.ts";

/**
 * Walking: the mouse is your head. Talking, looking at a monitor, people, map, menu and settings: it's a pointer. Paused: you pressed Esc, or haven't started.
 * With fingers there's no mouse to give away, so you're never paused again once you've started.
 */
type Mode = "paused" | "walking" | "talking" | "show" | "people" | "map" | "menu" | "settings";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("world");
const bar = $("bar");
const everyone = $("everyone");
const fade = $("fade");
const black = $("black");
const trouble = $("trouble");
const status = $("status");
const tag = $("radio");
const keys = $("keys");

const START: View = { x: ELEVATOR.x, z: ELEVATOR.z - 1, yaw: 0, pitch: -0.03 };
const CALM_FPS = 30;

/** You've walked here before, so you know how. Then the card with all the keys never comes back, only the line that says to click. */
const WALKED = "walked";
document.body.classList.toggle("walked", localStorage.getItem(WALKED) !== null);
document.body.dataset.mode = "paused"; // not before that's known, or the whole card flashes by
function knowsHow() {
  document.body.classList.add("walked");
  localStorage.setItem(WALKED, "yes");
}

await framedBySite();

// Signs and screens are painted with this font, so it has to be here first.
await Promise.all([500, 600, 700, 800].map((weight) => document.fonts.load(`${weight} 20px "Archivo Variable"`)));

let town: Town = { error: null, sections: [], workers: [], layout: {}, speaker: null };
let mode: Mode = "paused";
let picked: string | null = null;
let aimed: string | null = null;
let arrived = false;

const world = new World(canvas, { ridden: (z) => player.carry(z), partied: (on) => muzak.party(on), opened: open });
const labels = new Labels($("labels"));
const chatter = new Chatter($("chatter"), (paneId) => world.faceOf(town.workers.find((w) => w.paneId === paneId)!.look), () => settings.reply);
const spectrum = new Spectrum();
const attention = new Attention();
const samples = new Float32Array(2048);
const panel = new Panel($("panel"), { close: resume, say, look, talk: (event) => speak(event.shiftKey) });
const viewer = new Viewer($("show"), { faceOf: world.faceOf, close: closeViewer, seen: (id) => void post("/seen", { id }).catch((error: Error) => say(`It still says you haven't looked: ${error.message}`)) });
const people = new People($("people"), { faceOf: world.faceOf, visit, close: closePeople });
const going: Going = {
  visit,
  enter(area) {
    travel(world.front(area));
    resume();
  },
  podium() {
    travel(world.podium);
    resume();
  },
};
const map = new Minimap($("map"), world, going);
const fastTravel = new FastTravel($("travel"), world, { ...going, close: resume });
const menu = new Menu($("menu"), {
  portraitOf: world.portraitOf,
  faceOf: world.faceOf,
  deskOf: world.deskOf,
  hire,
  fire,
  close: resume,
});
const settings = new Settings($("settings"), resume);
const staff = $("staff");
const slot = $("react");
const clip = $("clip");
const clipboard = new Clipboard(world.renderer, { changed: showLoad, say });
const player = new Player(canvas, {
  solids: () => world.footing,
  typing,
  speaking: () => speaking() !== null,
  step: () => mode !== "walking" && !fastTravel.open && resume(),
  looking: () => !wheel.open,
  laden: () => grab.busy,
  fallen,
});
const hands = new Hands(world.renderer);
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
/** And what you could sit in. */
let chair: Seat | null = null;
/** A button, a switch, a treat or a goat: whatever small thing you're pointing at that does something. */
let gadget: Gadget | null = null;
/** Whose monitor you're pointing at, if they have something on it for you. */
let monitor: string | null = null;
/** The area whose sign or board you're pointing at, if there's anything to put back in it. */
let sign: number | null = null;
/** How areas were before you reset them, in case you didn't mean to. */
const undo = new Map<number, Record<string, Place>>();
const tidied = (area: number) => !Object.keys(world.movedIn(area)).length;
/** All its furniture to where it was at first, or right after that, back again. */
async function reset(area: number) {
  const was = world.movedIn(area);
  const places = tidied(area) ? undo.get(area)! : {};
  if (tidied(area)) undo.delete(area);
  else undo.set(area, was);
  sounds.pop();
  world.rearrange(area, places);
  if (player.seat && !world.stands(player.seat)) player.getUp();
  player.makeRoom();
  try {
    await post("/arrange", { area, places });
  } catch (error) {
    undo.delete(area);
    world.rearrange(area, was);
    say(`The furniture is back where it was: ${(error as Error).message}`);
  }
}
/** Whether you're pointing at the podium's microphone, from up there. */
let mic = false;
const muzak = new Muzak({ changed: showChannel, trouble: say });
const ambience = new Ambience();
const babble = new Babble();
/** Nothing plays, so the microphone hears only you. */
function silence(quiet: boolean) {
  muzak.mute(quiet);
  ambience.mute(quiet);
  babble.mute(quiet);
}
showChannel();
const wheel = new Wheel($("wheel"), {
  pictureOf: (gesture) => hands.pictureOf(gesture),
  audience() {
    const worker = watching();
    return worker && { goal: goalOf(worker), wordsOf: (reaction) => carry(reaction, worker)?.words ?? null };
  },
  pick: react,
});

/** Whoever has finished something that you're looking at. It's still new until you're done with it, or what they ask would be gone while you read it. */
let reading: string | null = null;
function read(paneId: string | null) {
  const before = reading;
  reading = paneId;
  if (paneId) world.unwrap(paneId);
  if (!before || before === paneId || town.workers.find((w) => w.paneId === before)?.mood !== "finished") return;
  post("/looked", { paneId: before }).catch((error: Error) => {
    world.wrap(before);
    say(`It still says you haven't looked: ${error.message}`);
  });
}
/** Long enough to see the lid come off. */
const UNWRAP_MS = 750;
/** The present by someone's chair, and then what was in it: what they've put on their monitor for you, or else what they say. */
function open(paneId: string) {
  read(paneId);
  setTimeout(() => {
    const worker = town.workers.find((w) => w.paneId === paneId);
    if (worker && onFoot()) (worker.shown?.seen === false ? look : visit)(paneId);
  }, UNWRAP_MS);
}

function enter(next: Mode) {
  mode = next;
  if (next !== "talking" && next !== "show" && next !== "people") read(null);
  if (next !== "walking") grab.drop();
  wheel.hide();
  document.body.dataset.mode = next;
  if (next !== "talking") picked = null;
  if (next !== "show") viewer.hide();
  if (next !== "people") people.hide();
  if (next !== "map") fastTravel.hide();
  if (next !== "menu") menu.close();
  if (next !== "settings") settings.hide();
  redraw();
}

/** Back on your feet, from anywhere. */
function resume() {
  enter("walking");
  if (fingers) knowsHow();
  else player.lock().catch(() => enter("paused")); // refused: the card stays up and says so
}

/** When you last walked up to someone. The second half of a double click comes right after, and shouldn't walk you off again. */
let metAt = 0;
const DOUBLE_CLICK_MS = 500;

function visit(paneId: string) {
  player.stop();
  read(paneId);
  picked = paneId;
  metAt = performance.now();
  enter("talking");
  travel(world.meet(paneId, panel.box));
}

/** What they say takes more room, or less, so look up or down a little. */
new ResizeObserver(() => {
  if (!picked) return;
  placeWheel();
  if (!destination) player.stroll(world.meet(picked, panel.box));
}).observe(panel.el);

/** Whoever would see what your paws do: who you're with, or who you're looking straight at. */
const watching = () => town.workers.find((w) => w.paneId === (picked ?? aimed)) ?? null;

async function react(reaction: Reaction) {
  hands.make(reaction.id);
  const worker = watching();
  if (!worker) return;
  try {
    await post(...carry(reaction, worker)!.send);
    // They answer themselves, right where this would be. A menu can't.
    if (!worker.prompt) chatter.think([worker.paneId], true);
    else say(`${reaction.label}: they got it`);
  } catch (error) {
    say(`Not sent: ${(error as Error).message}`);
  }
}

/** The part of the screen a conversation leaves open. */
const free = () => ({ x: 0, y: 0, w: canvas.clientWidth, h: mode === "talking" ? panel.box.y : canvas.clientHeight });

/** The wheel opens over someone's face. When what they say leaves less than this, it covers a bit of that too, or you couldn't read it. */
const WHEEL_ROOM = 390;
/** In your line of a conversation. On foot it's in a slot in the bottom right corner, between hiring and the clipboard, or they're all above the bar or the clipboard you hold where one is in the way. */
function placeWheel() {
  const space = free();
  if (mode === "talking") return wheel.place(panel.dock, { ...space, h: Math.min(canvas.clientHeight, Math.max(space.h, WHEEL_ROOM)) });
  const x = space.w - 139;
  const floor = bar.offsetLeft + bar.offsetWidth > x - 183 ? bar.offsetTop + 6 : space.h;
  const y = Math.min(floor, space.h, onFoot() ? clipboard.top : space.h) - 51;
  wheel.place({ x: x + 13, y: y - 10, size: 42 }, space);
  slot.style.transform = `translate(${x}px, ${y}px)`;
  staff.style.transform = `translate(${x - 111}px, ${y}px)`;
  clip.style.transform = `translate(${space.w - 53}px, ${y}px)`;
}

/** Who you were with when you opened the list, to go back to if you close it. */
let left: string | null = null;
function openPeople() {
  left = picked;
  player.stop();
  enter("people");
  people.start(town, left);
}

function closePeople() {
  if (left && town.workers.some((w) => w.paneId === left)) visit(left);
  else resume();
}

/** Whether you came from a conversation, to go back to. */
let chatting = false;
/** Up to someone's monitor, to see what they've put on it. */
function look(paneId: string) {
  const worker = town.workers.find((w) => w.paneId === paneId)!;
  const from = world.monitorOf(paneId, player.camera);
  chatting = picked !== null;
  player.stop();
  read(paneId);
  enter("show");
  viewer.start(worker, from);
  drawBar();
}

function closeViewer() {
  const { paneId } = viewer;
  if (chatting && town.workers.some((w) => w.paneId === paneId)) visit(paneId!);
  else resume();
}

/** Everything the clipboard adds to the room, or takes away again. */
function showLoad() {
  world.measure(town, clipboard.trendOf, clipboard.machine);
  clipboard.write(town, world.areaBy(player));
}

function toggleClipboard() {
  clipboard.toggle();
  clip.ariaPressed = String(clipboard.held);
  clip.querySelector("span")!.textContent = clipboard.held ? "Put away" : "Clipboard";
  placeWheel();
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

/** You can walk with it open, and see yourself go. Only M, Esc and the X put it away, or going somewhere on it. */
function toggleMap() {
  if (fastTravel.open) return resume();
  player.letGo();
  enter("map");
  fastTravel.show(areasOf(town));
}

$("gear").onclick = toggleSettings;
everyone.onclick = () => (people.open ? closePeople() : openPeople());
$("hire").onclick = () => openMenu("hire");
$("fire").onclick = () => openMenu("fire");
slot.onclick = () => wheel.show();
$("unfold").onclick = toggleMap;
clip.onclick = toggleClipboard;
clip.onmousedown = (event) => event.preventDefault(); // or it keeps the focus, and a box around it, while you walk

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
    await officeOpen();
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
/** Close enough to turn the dial, and looking at it. */
const atRadio = () => (onFoot() ? world.radioAt(player.camera) : null);
/** What a click or E does with whatever you're looking at. */
function use() {
  if (speaking()?.open) hush();
  else if (atRadio()) muzak.next();
  else if (mic) toggleMic();
  else if (gadget) gadget.use();
  else if (aimed && world.gifts.carrying) treat(aimed);
  else if (aimed) visit(aimed);
  else if (monitor) look(monitor);
  else if (chair) sit(chair);
  else if (sign !== null) reset(sign);
  else if (world.water.full) world.water.drink();
  else if (inPaw()) world.gifts.toss(player.camera);
}
/** A treat, and nothing in front of you to do with it. From a chair, E gets you up. */
const inPaw = () => world.gifts.carrying !== null && !player.seat;
/** Only for the fun of it: they don't get a message. */
function treat(paneId: string) {
  const { name } = world.gifts;
  world.give(paneId);
  say(`${name} on their desk`);
}
const GET_UP = fingers ? "Tap the floor to get up" : "E to get up";
function sit(seat: Seat) {
  player.sit(seat);
  chair = within = null;
  say(GET_UP);
}
/** Whoever would hear you if you spoke now: who you're with, else who you're looking at, else the nearest. On the podium that's everyone, but one is enough to know there's somebody. */
let near: string | null = null;
/**
 * What you're saying out loud, until they have it. `to` keeps listening even if you look away or walk off.
 * With `crowd` it's everyone in range instead, wherever you walk. `hears` is settled when you let go.
 * `everyone` is through the podium's microphone, which you can switch on, so there's nothing to hold: that's `open`.
 */
let speech: { to: string; crowd: boolean; everyone: boolean; open: boolean; hears: string[]; release: AbortController } | null = null;
/** From when you start until you're done. After that, it's on its way to them. */
const speaking = () => (speech && !speech.release.signal.aborted ? speech : null);

let onStage = false;
/** Everyone in range, nearest first, and whoever you're looking straight at, however far away they are. On the podium there's a microphone, so the entire office is in range. */
const earshot = () => [...new Set([...world.within((speech ? speech.everyone : onStage) ? Infinity : settings.hearing, player.camera), ...(aimed ? [aimed] : [])])];

/** Walk away from the microphone and you're done. Not while you hold the key: then you say when. */
function followStage() {
  const up = onPodium(player);
  if (!up && speech?.open) hush();
  if (up === onStage) return;
  onStage = up;
  drawBar();
}

const toggleMic = () => (speaking() ? hush() : void speak(false, true));

const PAGE = crypto.randomUUID();
/** `wide` is with Shift. On the podium it's always everyone. `open` is without a key to hold: you talk until you hush. */
async function speak(wide: boolean, open = false) {
  const everyone = onStage && onFoot(); // or you're up there with somebody
  const crowd = wide || everyone;
  if (speech || !(onFoot() || mode === "talking" || mode === "show")) return;
  const worker = town.workers.find((w) => w.paneId === near);
  if (!worker) return say("No agent is close enough to hear you");
  const mine = (speech = { to: worker.paneId, crowd, everyone, open, hears: [] as string[], release: new AbortController() });
  clearTimeout(narrowing);
  say("");
  spectrum.reset();
  attention.reset();
  reach();
  drawBar();
  // For as long as it hears this, the office won't restart. If it can't hear it, it's restarting already.
  const talking = (on: boolean) => void post("/talking", { page: PAGE, on }).catch(() => {});
  const still = setInterval(talking, 1500, true);
  talking(true);
  try {
    if (!crowd) pickable(worker);
    silence(true);
    let unplug = () => {};
    const sound = await record(mine.release.signal, (voice, stream) => {
      spectrum.listen(voice);
      if (!everyone) return;
      world.live = true;
      unplug = amplify(stream);
      sounds.tap(hall());
    }).finally(() => {
      unplug();
      silence(false);
    });
    if (!sound) return say(open ? "Too short to hear" : "Hold V for as long as you talk");
    chatter.think(mine.hears, !mine.crowd);
    await officeOpen();
    const { text } = await post<{ text: string }>("/hear", sound);
    if (!text) throw new Error("no words in that");
    await deliver(mine, text);
  } catch (error) {
    chatter.drop(mine.hears);
    say(`Nothing was sent: ${(error as Error).message}`);
  } finally {
    clearInterval(still);
    talking(false);
    speech = null;
    drawBar();
  }
}

/** Keeps up with who hears you, while you hold the key. */
function reach() {
  const mine = speaking();
  if (!mine) return;
  const ids = audience(town.workers, mine, earshot()).map((w) => w.paneId);
  if (ids.join() === mine.hears.join()) return;
  mine.hears = ids;
  drawBar();
}

/** What's in the talk button while you talk: your voice, and how many hear it if it's more than the one you're with. */
function voice() {
  const mine = speaking();
  return mine ? [spectrum.el, ...(mine.crowd ? [agents(mine.hears.length)] : [])] : [];
}

/** Whoever gets it says something back, or at least nods. */
async function deliver({ to, crowd, everyone, hears }: NonNullable<typeof speech>, text: string) {
  if (!crowd) {
    const worker = town.workers.find((w) => w.paneId === to);
    if (!worker) throw new Error("they left");
    pickable(worker);
    const [path, body] = letter(to, worker.prompt, text);
    await panel.give(to, path, { ...body, aloud: true });
    if (path === "/answer") chatter.nod([to]); // it goes into a menu, and nobody replies to that
    return;
  }
  if (!hears.length) throw new Error("no agent in range could hear you");
  const { heard, missed, why } = await post<Reception>("/address", { to: hears, text, ...(everyone ? { podium: true } : { aloud: true }) } satisfies Address);
  if (!heard) throw new Error(why);
  if (missed) say(`${agents(missed)} didn't hear that: ${why}`);
  else if (everyone) say(`${agents(heard)} heard you`);
}

let narrowing: Timer | undefined;
/** Shift makes it everyone in range. Nobody lets go of two keys at the same moment, so letting go of Shift only counts if you keep talking. */
function widen(crowd: boolean) {
  clearTimeout(narrowing);
  const change = () => {
    const mine = speaking();
    if (!mine) return;
    mine.crowd = crowd || mine.everyone;
    reach();
  };
  if (crowd) change();
  else narrowing = setTimeout(change, 300);
}

/** With someone, letters are words. Hold one of these while you haven't written any, and it does what it does on foot. */
const HOLDS: Record<string, (event: KeyboardEvent) => void> = {
  KeyV: (event) => speak(event.shiftKey),
  KeyR: () => wheel.press(),
};
let holding: Timer | undefined;
/** Whichever has done that. It types nothing until it's up. */
let held: string | null = null;
function hold(event: KeyboardEvent) {
  if (event.key === "Shift" || event.repeat) return;
  clearTimeout(holding);
  const act = HOLDS[event.code];
  if (!act || event.metaKey || event.ctrlKey || event.altKey || !panel.blank) return;
  holding = setTimeout(() => {
    held = event.code;
    panel.clear();
    act(event);
  }, 300);
}

/** Words typed at a menu that takes none would press its keys. */
function pickable({ prompt }: Worker) {
  if (prompt && !own(prompt)) throw new Error("they need you to pick an option. Click them to see it");
}

function hush() {
  reach(); // whoever is lit now is who gets it
  const mine = speaking();
  if (!mine) return;
  mine.release.abort();
  world.live = false;
  spectrum.reset();
  drawBar();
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
  grab.drop();
  if (player.stroll(to)) return;
  const already = destination !== null;
  destination = to;
  if (already) return;
  await fade.animate({ opacity: [0, 1] }, { duration: 130, fill: "forwards" }).finished;
  player.jump(destination);
  destination = null;
  fade.animate({ opacity: [1, 0] }, { duration: 260, fill: "forwards" });
}

/** Off the roof and all the way down: nothing to see or hear for a moment, and you're back where you started. */
async function fallen() {
  black.style.opacity = "1";
  silence(true);
  await new Promise((done) => setTimeout(done, 1000));
  if (player.down) player.jump(START); // or you went to someone in the meantime
  black.style.opacity = "0";
  black.animate({ opacity: [1, 0] }, 900);
  silence(false);
  sounds.ding();
}

function drawBar() {
  const focused = [...bar.querySelectorAll("button")].indexOf(document.activeElement as HTMLButtonElement);
  const waiting = lineUp(town).needing.filter((w) => w.paneId !== picked);
  const [first] = waiting;
  everyone.replaceChildren(
    el("kbd", {}, "Tab"),
    ...(first ? [el("img", { src: world.faceOf(first.look), alt: "" })] : []),
    el("span", {}, el("b", {}, first ? needing(waiting.length, mode === "talking" ? "more " : "") : "Everyone"), el("small", {}, first ? `${first.since ? `${span(first.since)}, ` : ""}${town.sections.find((s) => s.id === first.sectionId)!.name}` : "Nobody needs you")));
  everyone.dataset.mood = first?.mood ?? "";
  const buttons = mode === "talking" ? [] : [
    ...(fingers && onStage && onFoot() ? [el("button", { className: "mic", onclick: toggleMic, ariaPressed: String(world.live) }, "Microphone")] : []), // a finger can't point at it to see that it works
    // Not while what you said is on its way: you can talk again once it's there.
    ...(speech ? voice().length ? [el("button", { className: "voice on" }, el("kbd", {}, speech.open ? "E" : "V"), ...voice())] : [] : near ? [el("button", { className: "voice", onpointerdown: (event: PointerEvent) => speak(event.shiftKey) }, el("kbd", {}, "V"), onStage ? "Hold to talk to everyone" : "Hold to talk")] : []),
  ];
  bar.replaceChildren(...buttons);
  panel.hear(mode === "talking" ? voice() : []);
  bar.querySelectorAll("button")[focused]?.focus();
  placeWheel();
}

function redraw() {
  const worker = town.workers.find((w) => w.paneId === picked) ?? null;
  const section = town.sections.find((s) => s.id === worker?.sectionId) ?? null;
  panel.show(worker, section, section ? world.portraitOf(section.emblem) : "");
  if (people.open) people.show(town);
  const theirs = viewer.open && town.workers.find((w) => w.paneId === viewer.paneId);
  if (theirs) viewer.show(theirs);
  menu.update(town);
  drawBar();
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Shift") widen(true);
  if (event.code === held) return event.preventDefault();
  hold(event);
  if (event.key === "Escape" && mode === "menu" && menu.back()) return;
  if (event.key === "Escape" && people.open) return closePeople();
  if (event.key === "Escape" && viewer.open) return closeViewer();
  if (event.code === "Tab" && !event.metaKey && !event.ctrlKey && !event.altKey) {
    // From a button, and backwards, it still goes from button to button.
    if (people.open) {
      event.preventDefault();
      if (!event.repeat) people.move(event.shiftKey ? -1 : 1);
    } else if (!event.shiftKey && (onFoot() || (mode === "talking" && document.activeElement?.tagName !== "BUTTON"))) {
      event.preventDefault();
      if (!event.repeat) openPeople();
    }
    return;
  }
  if (event.key === "Escape" && ["talking", "map", "menu", "settings"].includes(mode)) return resume();
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || typing()) return;
  const pressed = event.code.match(/^(?:Digit|Numpad|Key)([A-Z0-9])$/)?.[1];
  if (mode === "map" && pressed && fastTravel.press(pressed)) return event.preventDefault();
  if (event.code === "KeyM") toggleMap();
  if (event.code === "KeyG" && grab.busy) grab.drop();
  else if (event.code === "KeyG" && within) grab.take(within);
  if (grab.busy && (event.code === "KeyQ" || event.code === "KeyE")) return grab.turn(event.code === "KeyQ" ? 1 : -1);
  if (event.code === "KeyR" && !grab.busy && (onFoot() || mode === "talking")) wheel.press();
  if (event.code === "KeyV") speak(event.shiftKey);
  if (event.code === "KeyE") {
    event.preventDefault(); // or it's the first letter you write to them
    if (player.seat && !aimed && !world.water.full && onFoot()) player.getUp();
    else use();
  }
  if (event.code === "Comma") toggleSettings();
  if (event.code === "KeyH") openMenu("hire");
  if (event.code === "KeyF") openMenu("fire");
  const digit = Number(event.code.match(/^(?:Digit|Numpad)([1-9])$/)?.[1]);
  if (digit && mode === "menu") {
    event.preventDefault(); // or the 2 lands in the name box
    menu.press(digit);
  } else if (digit && mode === "people") {
    event.preventDefault(); // or it's the first thing you say to them
    people.press(digit);
  } else if (digit === 1 && mode !== "map") {
    event.preventDefault();
    toggleClipboard();
  }
});

document.addEventListener("keyup", (event) => {
  clearTimeout(holding);
  if (event.code === held) held = null;
  if (event.code === "KeyV") hush();
  if (event.key === "Shift") widen(false);
});
/** What you hold with a finger or the mouse. A microphone that's on stays on. */
const letGo = () => void (speech?.open || hush());
addEventListener("pointerup", letGo);
addEventListener("pointercancel", letGo);
addEventListener("blur", () => {
  clearTimeout(holding);
  held = null;
  hush();
});

/** Music from the moment you walk in. On the way up, because a finger touching down doesn't count as a yes to sound yet. */
const strikeUp = () => mode !== "paused" && navigator.userActivation.hasBeenActive && muzak.start();
document.addEventListener("pointerup", strikeUp);
document.addEventListener("keyup", strikeUp);

if (fingers) {
  touch(canvas, {
    down: () => mode !== "walking" && !fastTravel.open && resume(),
    drag: (dx, dy) => player.look(-dx / focalOf(canvas), dy / focalOf(canvas)),
    tap: (x, y) => {
      if (world.radioAt(player.camera, { x, y })) return muzak.next();
      if (world.micAt(player.camera, { x, y })) return toggleMic();
      const pressed = world.gadgetAt(player.camera, { x, y });
      if (pressed) return pressed.use();
      const monitor = world.monitorAt(player.camera, { x, y });
      if (monitor) return look(monitor);
      const seen = world.inView(player.camera);
      const who = world.tappedAt(player.camera, seen, labels.bubbles(seen), { x, y });
      if (who) return world.gifts.carrying ? treat(who) : visit(who);
      if (player.seat) return player.getUp();
      const seat = world.seatOf(world.thingAt(player.camera, { x, y }));
      if (seat) return sit(seat);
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
    if (fastTravel.open) return;
    if (mode === "talking" && performance.now() - metAt < DOUBLE_CLICK_MS) return;
    const monitor = mode === "talking" && world.monitorAt(player.camera, { x: event.clientX, y: event.clientY });
    if (monitor) look(monitor);
    else if (!player.locked) resume();
    else if (grab.busy) grab.drop();
    else use();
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
  if (locked) knowsHow();
  if (locked && mode === "paused") enter("walking");
  if (locked && mode !== "walking") player.stop(); // you opened something before the browser was done
  if (!locked && mode === "walking") enter("paused");
}
/** What you can press, for whatever you're looking at or holding. Nothing gets between you and whoever you're talking with out loud. */
let pressable = "";
function showKeys() {
  const hints = grab.busy ? [["Q E", "Turn"], ["G", "Put down"]] : [...(mic ? [["E", speaking()?.open ? "Done" : "Speak"]] : gadget ? [["E", gadget.word()!]] : aimed ? speech || chatter.mannerOf(aimed) ? [] : [["E", world.gifts.carrying ? "Give" : "Talk"], ["R", "React"]] : monitor ? [["E", "Look"]] : chair ? [["E", "Sit"]] : sign !== null ? [["E", tidied(sign) ? "Undo reset" : "Reset furniture"]] : world.water.full ? [["E", "Drink"]] : inPaw() ? [["E", world.gifts.carrying === "balloon" ? "Let go" : "Toss"]] : []), ...(within ? [["G", "Grab"]] : [])];
  keys.hidden = !hints.length;
  keys.classList.toggle("beside", mic);
  keys.classList.toggle("live", mic && world.live);
  if (String(hints) === pressable) return;
  pressable = String(hints);
  keys.replaceChildren(...hints.map(([key, what]) => el("span", {}, ...key!.split(" ").map((one) => el("kbd", {}, one)), what!)));
}
/** The browser stops calling this when the page is hidden, so nothing is drawn then. */
function frame(ms: number) {
  if (outdated && !speech && !viewer.open && !chatter.busy && !grab.busy && !status.textContent && !typing()) return location.reload();
  requestAnimationFrame(frame);
  if (!arrived || (!moving && !hands.busy && !speech && !chatter.busy && mode !== "walking" && ms - last < 1000 / CALM_FPS - 3)) return;
  const dt = Math.min(0.1, (ms - last) / 1000);
  last = ms;
  followLock();
  world.step(dt, player);
  moving = player.update(dt);
  sounds.wind(player.plunge);
  const { level, heard } = world.around;
  muzak.hear(level === "office" ? heard : 0);
  ambience.frame(dt, level, heard);
  grab.frame(dt);
  followStage();
  if (!player.seat && status.textContent === GET_UP) say("");
  const seen = world.inView(player.camera);
  const dial = atRadio();
  tag.hidden = !dial;
  if (dial) tag.style.transform = `translate(${Math.round(dial.x)}px, ${Math.round(dial.y)}px) translate(-50%, -100%)`;
  mic = mode === "walking" && !fingers && !dial && !wheel.open && world.micAt(player.camera);
  gadget = mode === "walking" && !fingers && !dial && !mic && !grab.busy && !wheel.open ? world.gadgetAt(player.camera) : null;
  // Whoever you opened the wheel at stays the one it's for.
  if (!wheel.open) aimed = mode === "walking" && !fingers && !dial && !mic && !grab.busy ? (gadget ? (gadget.from ?? null) : world.aimedAt(player.camera, seen, labels.bubbles(seen), aimed)) : null;
  monitor = mode === "walking" && !fingers && !dial && !mic && !gadget && !aimed && !grab.busy && !wheel.open ? world.monitorAt(player.camera) : null;
  const nearest = picked ?? viewer.paneId ?? (onFoot() ? (aimed ?? earshot()[0] ?? null) : null);
  if (nearest !== near) {
    near = nearest;
    drawBar();
  }
  reach();
  // The goals of the area you're at, and of whoever you look straight at. What they need comes with it once you're there, or zoom in: nearer is always more. While you talk to someone or have something open, only of whoever else hears you.
  const here = world.areaBy(player);
  if (clipboard.held && here !== clipboard.at) showLoad();
  const hears = speech?.hears ?? [];
  // From the podium that's everyone, and a floor full of goals is too much to look at.
  const named = speech?.everyone ? [] : hears;
  const labelled = (s: Sighting) => (onFoot() && ((s.area === here && !s.behind && !clipboard.covers(s)) || s.paneId === town.speaker?.paneId)) || (named.includes(s.paneId) && s.paneId !== picked);
  const target = (onFoot() && seen.find((s) => s.paneId === aimed)) || null;
  // Whoever has something to say has that over their head instead.
  const shown = seen.filter((s) => (s === target || labelled(s)) && !chatter.mannerOf(s.paneId));
  // What you're on yourself stays where it is.
  // Nobody gets grabbed: at someone there's only them, and next to them there's their desk.
  within = mode === "walking" && !aimed && !mic && (!gadget || gadget.movable) && !monitor && !fingers && !dial && !grab.busy && !wheel.open && !player.seat && !player.perched ? world.thingAt(player.camera) : null;
  chair = mode === "walking" && player.perched ? world.seatUnder(player) : world.seatOf(within);
  sign = mode === "walking" && !fingers && !aimed && !mic && !gadget && !monitor && !dial && !grab.busy && !wheel.open ? (within?.thing === "board" ? within.area : world.signAt(player.camera)) : null;
  if (sign !== null && tidied(sign) && !undo.has(sign)) sign = null;
  showKeys();
  const answers = chatter.frame(dt, viewer.open ? [] : seen, free());
  babble.frame(dt, chatter.saying.map((one) => ({ ...one, ...world.bearingOf(one.paneId, player.camera), look: town.workers.find((w) => w.paneId === one.paneId)!.look })));
  labels.frame(dt, shown, town, target && shown.includes(target) ? { paneId: target.paneId, full: target.area === here || player.camera.zoom > 1, passing: !labelled(target) } : null, hears, canvas.clientWidth, clipboard, answers);
  // Under someone's bubble, over their head and never over their face. Under where you look for anything else.
  const theirs = labels.bubbles(shown).find(({ paneId }) => paneId === aimed);
  const bubble = gadget ? null : (theirs?.open ?? theirs?.small);
  keys.style.left = bubble ? `${Math.round(bubble.x + bubble.w / 2)}px` : "";
  keys.style.top = mic ? "50%" : `${Math.round(bubble ? Math.max(8, bubble.y + bubble.h + 6) : canvas.clientHeight / 2 + 26)}px`;
  spectrum.draw(dt);
  if (spectrum.voice && !still.matches) attention.hear(loudness(spectrum.voice, samples), dt);
  // Whoever is near looks up by themselves; see gaze.ts. This is who you talk to.
  const mannerOf = (paneId: string) => chatter.mannerOf(paneId) ?? (hears.includes(paneId) ? "listening" : paneId === picked ? "attending" : null);
  player.breathe(dt);
  // With reduced motion everyone holds one pose, already settled.
  world.draw(still.matches ? 1 : ms / 1000, still.matches ? 9 : dt, player.camera, mannerOf, attention, still.matches, onFoot() && !grab.busy && !hands.busy);
  (fastTravel.open ? fastTravel : map).draw(town, areasOf(town), player);
  clipboard.draw(still.matches ? 9 : dt, onFoot() && !hands.busy && !grab.busy); // you need that paw
  hands.draw(dt, still.matches, { w: canvas.clientWidth, h: canvas.clientHeight }, free());
}
requestAnimationFrame(frame);

const complain = (message: string | null) => {
  trouble.hidden = !message;
  trouble.textContent = message;
};

/** When the office this page came from opened, and whether another has taken its place since. */
let opened = "";
let outdated = false;
const events = new EventSource("/events");
/** Right away, unless it's just restarting. */
async function officeOpen() {
  while (events.readyState !== EventSource.OPEN) await new Promise((later) => setTimeout(later, 100));
}
events.onmessage = ({ data }) => arrive(JSON.parse(data));
events.addEventListener("opened", ({ data }) => {
  opened ||= data;
  outdated = data !== opened;
});
events.addEventListener("news", ({ data }) => say(JSON.parse(data)));
events.onerror = () => complain("The bridge stopped, so this place is out of date. Run bun start in coding-cubicle.");

function arrive(update: Town) {
  complain(update.error);
  if (update.error) return;
  town = update;
  if (world.update(town) && arrived) {
    if (player.seat && !world.stands(player.seat)) player.getUp(); // somebody moved it, or its area is gone
    player.makeRoom();
  }
  chatter.arrive(town.workers);
  if (clipboard.held) showLoad();
  const company = picked ?? viewer.paneId;
  if (company && !town.workers.some((w) => w.paneId === company)) resume();
  else redraw();
  if (!arrived) player.jump(START);
  arrived = true;
  greet();
}
