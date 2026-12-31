import { HERE, OFFICE, WELCOME } from "../web/front.ts";

/** How long an office that has loaded gets to say it's there, and how long until the next look for one. */
const SAY_SO_MS = 3000, AGAIN_MS = 1500;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const open = $<HTMLAnchorElement>("open");
const status = $("status");
const frame = $<HTMLIFrameElement>("office");

/** Safari shows nothing from your own computer inside a public page, so there the button is what it is without this script: a link to it. */
const frames = !navigator.vendor.startsWith("Apple");
const phone = matchMedia("(hover: none) and (pointer: coarse)").matches;

if (matchMedia("(prefers-reduced-motion: reduce)").matches) $<HTMLVideoElement>("film").pause();

/** Chrome and Firefox first ask whether this page may reach your computer. */
const permission = frames ? await navigator.permissions.query({ name: "loopback-network" as PermissionName }) : null;

const later = (ms: number) => new Promise((done) => setTimeout(done, ms));
const running = () => fetch(OFFICE, { mode: "no-cors" }).then(() => true, () => false);

let looking = false;
async function look() {
  if (looking) return;
  looking = true;
  status.textContent = permission!.state === "granted" ? "Looking for your office…" : "If your browser asks, allow this page to reach apps on this computer.";
  // Nothing comes back while the browser is still asking.
  while (!(await running())) {
    if (permission!.state !== "granted") {
      looking = false;
      status.textContent = permission!.state === "denied"
        ? "Your browser is keeping this page away from your computer. Allow it in the site settings, left of the address, and try again."
        : "Can't reach an office on this computer. Start it as shown below, press the button again, and choose Allow if your browser asks.";
      return;
    }
    status.textContent = "No office is running on this computer yet. Start it as shown below, and it opens here by itself.";
    await later(AGAIN_MS);
  }
  frame.src = OFFICE;
  await new Promise((loaded) => (frame.onload = loaded));
  await later(SAY_SO_MS);
  if (document.body.classList.contains("inside")) return;
  looking = false;
  status.textContent = "The office on this computer is too old for this page. Run git pull in coding-cubicle, and start it again.";
}

addEventListener("message", ({ source, origin, data }) => {
  if (source !== frame.contentWindow || origin !== OFFICE || data !== HERE) return;
  frame.contentWindow!.postMessage(WELCOME, OFFICE);
  document.body.classList.add("inside");
  frame.focus();
});

if (phone) {
  open.hidden = true;
  status.textContent = "Open this page on the computer your agents run on.";
} else if (frames) {
  open.onclick = (event) => {
    event.preventDefault();
    void look();
  };
  if (permission!.state === "granted") void look();
}

for (const button of document.querySelectorAll<HTMLButtonElement>("button.copy")) {
  button.onclick = async () => {
    await navigator.clipboard.writeText(button.previousElementSibling!.textContent!);
    button.textContent = "Copied";
    setTimeout(() => (button.textContent = "Copy"), 1500);
  };
}
