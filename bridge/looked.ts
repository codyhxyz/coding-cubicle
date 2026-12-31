import type { HerdrAgent } from "./herdr.ts";

/**
 * What you've already looked at here. herdr calls an agent done until you've been to their terminal, and never hears that you read it in the office.
 * It numbers everything anyone finishes, so the next thing is new again.
 */
export class Looked {
  private constructor(private readonly path: string, private by: Record<string, number>) {}

  static async open(path: string) {
    const file = Bun.file(path);
    return new Looked(path, (await file.exists()) ? await file.json() : {});
  }

  at = ({ pane_id, completion_seq }: HerdrAgent) => completion_seq !== undefined && this.by[pane_id] === completion_seq;

  /** Whoever has left is forgotten. */
  async note(paneId: string, agents: HerdrAgent[]) {
    this.by = Object.fromEntries(agents.flatMap((agent) =>
      agent.completion_seq !== undefined && (agent.pane_id === paneId || this.at(agent)) ? [[agent.pane_id, agent.completion_seq]] : []));
    await Bun.write(this.path, JSON.stringify(this.by, null, 1));
  }
}
