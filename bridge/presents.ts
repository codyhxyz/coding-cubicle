/** Finished work that you've already unwrapped. herdr only counts it as seen once you open their terminal. */
export class Presents {
  /** What they had said when you did, by pane. */
  private constructor(private readonly path: string, private readonly by: Record<string, string>) {}

  static async open(path: string) {
    const file = Bun.file(path);
    return new Presents(path, (await file.exists()) ? await file.json() : {});
  }

  private save = () => Bun.write(this.path, JSON.stringify(this.by, null, 1));

  /** `said` is what they had said when you opened it. By now they may have finished something else. */
  async unwrap(paneId: string, said: string) {
    this.by[paneId] = String(Bun.hash(said));
    await this.save();
  }

  unwrapped = (paneId: string, said: string) => this.by[paneId] === String(Bun.hash(said));

  /** Whoever is back at work will have a new one, even if they say the same thing again. Whoever has left won't. */
  async keep(stopped: string[]) {
    const over = Object.keys(this.by).filter((paneId) => !stopped.includes(paneId));
    if (!over.length) return;
    for (const paneId of over) delete this.by[paneId];
    await this.save();
  }
}
