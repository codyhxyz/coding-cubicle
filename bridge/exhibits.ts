import { copyFile, mkdir, rm } from "node:fs/promises";
import { extname, join } from "node:path";
import type { Shown } from "./types.ts";

/** What agents have put on their monitors for you to look at: a page or a picture, one each, kept until there's another or they leave. */

const PICTURES = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"];
/** A page is photographed in the shape of a monitor, once it has had time to draw itself. */
const VIEW = { width: 1056, height: 800 };
const SETTLE_MS = 900, PATIENCE_MS = 20_000;

/**
 * An agent's page never gets to be a page of the office, wherever it's opened: that one may type into every agent.
 * Sandboxed like this it has no origin, so the office refuses whatever it asks for.
 */
const HEADERS = {
  "content-security-policy": "sandbox allow-scripts allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox",
  "x-content-type-options": "nosniff",
  "cache-control": "no-store",
};
/** While you're in it, it hears your keys and the office doesn't. */
const ESC = `<script>addEventListener("keydown", ({ key }) => key === "Escape" && parent.postMessage("close", "*"))</script>`;

export async function serve(path: string): Promise<Response> {
  const file = Bun.file(path);
  if (extname(path) !== ".html") return new Response(file, { headers: HEADERS });
  return new Response((await file.text()) + ESC, { headers: { ...HEADERS, "content-type": "text/html; charset=utf-8" } });
}

/** What a page looks like, as a picture for the monitor. */
export async function photograph(url: string): Promise<Blob> {
  const view = new Bun.WebView(VIEW);
  const late = Promise.withResolvers<never>();
  const timer = setTimeout(() => late.reject(new Error("the page took too long to open")), PATIENCE_MS);
  try {
    return await Promise.race([late.promise, view.navigate(url).then(() => Bun.sleep(SETTLE_MS)).then(() => view.screenshot())]);
  } finally {
    clearTimeout(timer);
    view.close();
  }
}

type Exhibit = Shown & { file: string; still: string };

export class Exhibits {
  private constructor(private readonly dir: string, private readonly by: Record<string, Exhibit>) {}

  static async open(dir: string) {
    await mkdir(dir, { recursive: true });
    const index = Bun.file(join(dir, "index.json"));
    return new Exhibits(dir, (await index.exists()) ? await index.json() : {});
  }

  private save = () => Bun.write(join(this.dir, "index.json"), JSON.stringify(this.by, null, 1));
  private find = (id: string) => Object.values(this.by).find((one) => one.id === id);

  of(paneId: string): Shown | null {
    const one = this.by[paneId];
    return one ? { id: one.id, title: one.title, kind: one.kind, seen: one.seen } : null;
  }

  /** Keeps a copy, so it stays as it was when they showed it. `office` is where a page can be photographed. */
  async put(paneId: string, path: string, title: string, office: string) {
    const type = extname(path).toLowerCase().replace(/^\.htm$/, ".html");
    const kind = type === ".html" ? "page" : PICTURES.includes(type) ? "picture" : null;
    if (!kind) throw new Error(`Only a .html page or a picture (${PICTURES.join(", ")}) fits on a monitor`);
    if (!(await Bun.file(path).exists())) throw new Error(`There's no file at ${path}`);
    const id = crypto.randomUUID();
    const file = `${id}${type}`;
    await copyFile(path, join(this.dir, file));
    let still = file;
    if (kind === "page") {
      this.drafts.set(id, file);
      try {
        still = `${id}.still.png`;
        await Bun.write(join(this.dir, still), await photograph(`${office}/shown/${id}`));
      } catch (error) {
        await rm(join(this.dir, file));
        throw error;
      } finally {
        this.drafts.delete(id);
      }
    }
    const before = this.by[paneId];
    this.by[paneId] = { id, title, kind, seen: false, file, still };
    await this.save();
    if (before) await this.discard(before);
  }
  /** Having their picture taken, and on no monitor yet. */
  private readonly drafts = new Map<string, string>();

  async see(id: string) {
    const one = this.find(id);
    if (!one || one.seen) return;
    one.seen = true;
    await this.save();
  }

  /** Whoever has left takes theirs along. */
  async keep(paneIds: string[]) {
    const gone = Object.keys(this.by).filter((paneId) => !paneIds.includes(paneId));
    if (!gone.length) return;
    const theirs = gone.map((paneId) => this.by[paneId]!);
    for (const paneId of gone) delete this.by[paneId];
    await this.save();
    await Promise.all(theirs.map((one) => this.discard(one)));
  }

  private discard = ({ file, still }: Exhibit) => Promise.all([...new Set([file, still])].map((name) => rm(join(this.dir, name))));

  /** The thing itself, or its picture for the monitor. */
  async reply(id: string, still = false): Promise<Response> {
    const one = this.find(id);
    const name = one ? (still ? one.still : one.file) : still ? undefined : this.drafts.get(id);
    return name ? serve(join(this.dir, name)) : new Response("They've taken it down", { status: 404 });
  }
}
