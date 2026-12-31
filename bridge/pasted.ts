import { mkdir, readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";

/** Pictures you've pasted into a conversation. An agent gets them as files, by path: Claude Code attaches a picture whose path is pasted on a line of its own. */

/** What Claude can look at. */
const KINDS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" };
/** Long enough for an agent to look again. */
const KEEP_MS = 7 * 24 * 3600_000;
const NAME = new RegExp(`^[0-9a-f-]{36}\\.(${Object.values(KINDS).join("|")})$`);

export class Pasted {
  constructor(private readonly dir: string) {}

  /** Returns the name to send it by. */
  async keep(picture: Blob): Promise<{ id: string }> {
    const kind = KINDS[picture.type];
    if (!kind) throw new Error("agents can only look at PNG, JPEG, GIF and WebP pictures");
    await mkdir(this.dir, { recursive: true });
    await this.tidy();
    const id = `${crypto.randomUUID()}.${kind}`;
    await Bun.write(join(this.dir, id), picture);
    return { id };
  }

  private async tidy() {
    for (const name of await readdir(this.dir)) {
      const path = join(this.dir, name);
      if (NAME.test(name) && Date.now() - (await stat(path)).mtimeMs > KEEP_MS) await rm(path);
    }
  }

  /** Where they are. A page may only name what it has given. */
  paths(ids: string[]) {
    return ids.map((id) => {
      if (!NAME.test(id)) throw new Error("that's not a picture from here");
      return join(this.dir, id);
    });
  }
}
