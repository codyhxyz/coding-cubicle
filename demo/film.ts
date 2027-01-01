// Films the demo, one picture per frame, so nothing ever drops: bun film
// Writes docs/demo.gif and docs/social.png for the repo, and promo/ for posting, which share.sh puts in Google Drive. Needs ffmpeg, and Chromium from `bunx playwright install chromium`.

import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import { OFFICE } from "./office.ts";
import { open, type Stage } from "./stage.ts";

const root = join(import.meta.dir, "..");
const FPS = 60;
const HD = { width: 1280, height: 720 };
/** The last half second melts into the first, so it loops. */
const MELT = 0.5;

await mkdir(join(root, "docs"), { recursive: true });
await mkdir(join(root, "promo"), { recursive: true });

const click = (s: Stage) => s.page.mouse.click(HD.width / 2, HD.height / 2);
/** Out of the elevator, on your feet, without the card that says how to walk. */
async function arrive(s: Stage) {
  await click(s);
  await s.frames(30);
}
/** Chrome drops the focus of a box that has gone only when it really paints. */
const settle = (s: Stage) => s.page.waitForTimeout(100);

/** Opens the wheel, looks round it, and says yes. */
async function thumbUp(s: Stage) {
  const { page } = s;
  await page.locator("#wheel .hub").click();
  await s.frames(40);
  const middle = (await page.locator("#wheel .hole").boundingBox())!;
  const [x, y] = [middle.x + middle.width / 2, middle.y + middle.height / 2];
  for (const angle of [2, 1, 0]) {
    const a = (angle * Math.PI) / 5; // five steps from yes round to no
    await page.mouse.move(x + Math.sin(a) * middle.width, y - Math.cos(a) * middle.width);
    await s.frames(16);
  }
  await page.mouse.down();
  await page.mouse.up();
}

async function film() {
  const dir = await mkdtemp(join(tmpdir(), "cubicle-film-"));
  const s = await open(HD, FPS);
  const { page } = s;
  await arrive(s);
  const cdp = await page.context().newCDPSession(page);
  let count = 0;
  s.onFrame(async () => {
    const { data } = await cdp.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true });
    await Bun.write(join(dir, `${String(count++).padStart(5, "0")}.png`), Buffer.from(data, "base64"));
  });

  await s.frames(45);
  await page.keyboard.down("KeyW");
  await s.look(0.98, -0.02, 34);
  await s.frames(86); // onto their carpet, or their bubble stays small
  await page.keyboard.up("KeyW");
  await s.look(-0.9, -0.03, 32);
  await s.frames(45);
  const aimed = await page.locator(".label.open b").textContent({ timeout: 1000 });
  if (!aimed?.startsWith(OFFICE[0]!.hires[0]!.ask!)) throw new Error(`Looking at the wrong person: ${aimed}`);
  await click(s);
  await s.frames(120);
  for (const letter of "keep 1.5, bakers own scales") {
    await page.keyboard.type(letter);
    await s.frames(3);
  }
  await s.frames(20);
  await page.keyboard.press("Enter");
  await page.getByText("They got it").waitFor();
  await s.frames(70);
  await page.keyboard.press("Escape");
  await settle(s);
  await s.frames(15);
  await page.keyboard.press("Tab");
  await s.frames(75);
  await page.keyboard.press("Digit1");
  await s.frames(95);
  await thumbUp(s);
  await page.getByText("they got it").waitFor();
  await s.frames(110);
  await s.close();

  const melt = `[0]split[a][b];[a]trim=start=${MELT},setpts=PTS-STARTPTS[rest];[b]trim=duration=${MELT},setpts=PTS-STARTPTS[head];[rest][head]xfade=duration=${MELT}:offset=${count / FPS - 2 * MELT}`;
  const loop = join(root, "promo/coding-cubicle.mp4");
  await $`ffmpeg -y -loglevel error -framerate ${FPS} -i ${join(dir, "%05d.png")} -filter_complex ${`${melt},format=yuv420p`} -c:v libx264 -crf 17 -preset slow -movflags +faststart ${loop}`;
  await $`ffmpeg -y -loglevel error -i ${loop} -vf ${"fps=12,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160[p];[b][p]paletteuse=dither=none:diff_mode=rectangle"} ${join(root, "docs/demo.gif")}`;
  if (process.env.KEEP) console.log(dir);
  else await rm(dir, { recursive: true });
}

async function stills() {
  const s = await open(HD, 30, 2);
  const save = (name: string) => s.page.screenshot({ path: join(root, `promo/${name}.png`) });
  await arrive(s);
  await save("office");
  await s.page.keyboard.press("Tab");
  await s.page.keyboard.press("Enter");
  await s.frames(60);
  await save("talking");
  await s.page.locator("#wheel .hub").click();
  await s.frames(30);
  await save("wheel");
  await s.page.keyboard.press("Escape");
  await s.frames(15);
  await s.page.keyboard.press("Escape");
  await settle(s);
  await s.frames(10);
  await s.page.keyboard.press("Tab");
  await s.frames(5);
  await save("people");
  await s.close();
}

/** The picture a link to the repo unfurls into: whoever is asking, and the name on one of the office's hanging signs. */
async function social() {
  const s = await open({ width: 1280, height: 640 }, 30, 2);
  await s.page.addStyleTag({ content: `
    #bar, #wheel, .slot, #topleft, #corner { display: none; }
    #world { width: 1900px; } /* they stand in the middle of it, so this puts them on the right */
    #panel { bottom: -300px; opacity: 0; }
    #title { position: fixed; left: 64px; top: 0; width: 600px; padding: 40px 44px 42px; background: #f8fbf9; border-bottom: 12px solid #d9674f; }
    #title::before, #title::after { content: ""; position: absolute; }
    #title h1 { font: 800 86px/1.04 "Archivo Variable"; font-stretch: 112%; letter-spacing: -0.02em; }
    #title p { margin-top: 24px; font: 550 31px/1.25 "Archivo Variable"; color: #3d5553; text-wrap: balance; }
  ` });
  await arrive(s);
  await s.page.keyboard.press("Tab");
  await s.page.keyboard.press("Enter");
  await s.frames(60);
  await s.page.evaluate(() => {
    const title = document.createElement("div");
    title.id = "title";
    title.innerHTML = "<h1>Coding Cubicle</h1><p>A first-person office where every coding agent has a desk.</p>";
    document.body.append(title);
  });
  await s.page.evaluate(() => document.fonts.ready);
  await s.page.screenshot({ path: join(root, "docs/social.png"), scale: "css" });
  await s.close();
}

const shots = { film, stills, social };
const wanted = process.argv.slice(2) as (keyof typeof shots)[];
await Promise.all((wanted.length ? wanted : (Object.keys(shots) as (keyof typeof shots)[])).map((name) => shots[name]()));
await $`${join(root, "share.sh")}`;
