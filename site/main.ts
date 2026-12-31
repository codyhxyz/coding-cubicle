import { HERE, OFFICE, WELCOME } from "../web/front.ts";

/** How long an office that has loaded gets to say so, and how long until the next look for one. */
const SAY_SO_MS = 1500, AGAIN_MS = 1500;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const open = $<HTMLAnchorElement>("open");
const status = $("status");
const frame = $<HTMLIFrameElement>("office");

/** Safari shows nothing from your own computer inside a public page, so there the button is what it is without this script: a link to it. */
const frames = !navigator.vendor.startsWith("Apple");
const phone = matchMedia("(hover: none) and (pointer: coarse)").matches;

if (matchMedia("(prefers-reduced-motion: reduce)").matches) $<HTMLVideoElement>("film").pause();

let looking = false;
let inside = false;
let next: Timer;

/** Chrome and Firefox first ask whether this page may reach your computer. */
const permission = frames ? await navigator.permissions.query({ name: "loopback-network" as PermissionName }).catch(() => null) : null;

function look() {
  frame.src = `${OFFICE}/`;
}

function start() {
  looking = true;
  status.textContent = permission?.state === "granted" ? "Looking for your office…" : "If your browser asks, allow this page to reach apps on this computer.";
  look();
}

/** Comes after a page and after an error, and not while the browser is still asking. */
frame.onload = () => {
  if (!looking) return;
  clearTimeout(next);
  next = setTimeout(() => {
    if (inside) return;
    if (permission?.state === "denied") {
      looking = false;
      status.textContent = "Your browser is keeping this page away from your computer. Allow it in the site settings, left of the address, and try again.";
      return;
    }
    // Asked and not answered yet, or waved away. Looking again would only ask again.
    if (permission?.state === "prompt") {
      looking = false;
      status.textContent = `Your browser didn't let this page reach your computer. Try again and choose Allow, or go to ${OFFICE} yourself.`;
      return;
    }
    status.textContent = "No office is running on this computer yet. Start it as shown below, and it opens here by itself.";
    next = setTimeout(look, AGAIN_MS);
  }, SAY_SO_MS);
};

addEventListener("message", ({ source, origin, data }) => {
  if (source !== frame.contentWindow || origin !== OFFICE || data !== HERE) return;
  frame.contentWindow!.postMessage(WELCOME, OFFICE);
  inside = true;
  document.body.classList.add("inside");
  frame.focus();
});

if (phone) {
  open.hidden = true;
  status.textContent = "Open this page on the computer your agents run on.";
} else if (frames) {
  open.onclick = (event) => {
    event.preventDefault();
    if (!looking) start();
  };
  if (permission?.state === "granted") start();
}

for (const button of document.querySelectorAll<HTMLButtonElement>("button.copy")) {
  button.onclick = async () => {
    await navigator.clipboard.writeText(button.previousElementSibling!.textContent!);
    button.textContent = "Copied";
    setTimeout(() => (button.textContent = "Copy"), 1500);
  };
}
