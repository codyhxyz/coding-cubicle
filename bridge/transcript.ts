import { open, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { sentenceOf, silent, unasked } from "./aloud.ts";
import type { HerdrAgent } from "./herdr.ts";
import type { Activity, Spoken } from "./types.ts";

export type Turn = { who: "user" | "agent"; text: string };

const PROJECTS = join(homedir(), ".claude/projects");
const KEEP_TURNS = 12;
/** A helper that hasn't written for this long is treated as gone. */
const HELPER_QUIET_MS = 2 * 60_000;

/** What was said longer ago than this isn't said to you again, when an office that has just opened reads it for the first time. */
const STALE_MS = 60_000;

const ACTIVITY: [RegExp, Activity][] = [
  [/^(Agent|Task|Workflow|SendMessage)$/, "delegate"],
  [/^(WebSearch|WebFetch|web_search)$|chrome|exa__|browser/i, "browse"],
  [/^(Read|Grep|Glob|read|grep|find|ls)$|fff__|memory_(read|list)|docs__/, "read"],
];

export const activityOf = (tool: string): Activity =>
  ACTIVITY.find(([pattern]) => pattern.test(tool))?.[1] ?? "build";

type Block = { type: string; text?: string; name?: string };
const textOf = (content: string | Block[]) =>
  typeof content === "string"
    ? content
    : content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("\n");

/** Follows one session file and keeps only what the map shows. */
export class Transcript {
  turns: Turn[] = [];
  recap = "";
  activity: Activity = "think";
  since: number | null = null;
  /** What they said back the last time you asked them to. */
  spoken: Spoken | null = null;
  /** You have, and they haven't yet. */
  private asked = false;
  private offset = 0;
  private partial = Buffer.alloc(0);

  private constructor(readonly path: string) {}

  static async find(session: NonNullable<HerdrAgent["agent_session"]>): Promise<Transcript | null> {
    if (session.kind === "path") return new Transcript(session.value);
    for await (const hit of new Bun.Glob(`*/${session.value}.jsonl`).scan(PROJECTS)) {
      return new Transcript(join(PROJECTS, hit));
    }
    return null;
  }

  /** Reads whatever was appended since last time. Returns true if anything was. */
  async poll(): Promise<boolean> {
    const { size, mtimeMs } = await stat(this.path);
    if (size === this.offset) return false;
    this.since = mtimeMs;
    if (this.offset === 0) await this.readTail(size);
    else this.feed(await this.read(this.offset, size));
    this.offset = size;
    return true;
  }

  /** Transcripts reach hundreds of MB, so start near the end and widen until the story is there. */
  private async readTail(size: number) {
    for (let span = 1 << 20; ; span *= 4) {
      const from = Math.max(0, size - span);
      this.turns = [];
      this.partial = Buffer.alloc(0);
      const bytes = await this.read(from, size);
      this.feed(from === 0 ? bytes : bytes.subarray(bytes.indexOf(10) + 1));
      if (from === 0 || this.turns.filter((t) => t.who === "user").length >= 3) return;
    }
  }

  private async read(from: number, to: number): Promise<Buffer> {
    const file = await open(this.path);
    try {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(to - from), 0, to - from, from);
      return buffer.subarray(0, bytesRead);
    } finally {
      await file.close();
    }
  }

  private feed(bytes: Buffer) {
    const all = Buffer.concat([this.partial, bytes]);
    const end = all.lastIndexOf(10) + 1;
    this.partial = Buffer.from(all.subarray(end));
    for (const line of all.toString("utf8", 0, end).split("\n")) {
      if (/"(human|assistant|away_summary|queued_command)"|"role":"user"/.test(line)) this.ingest(JSON.parse(line));
    }
  }

  private ingest(entry: any) {
    if (entry.isSidechain) return;
    if (entry.subtype === "away_summary") {
      this.recap = entry.content.replace(/\s*\(turn off recaps in \/config\)\s*$/, "");
      return;
    }
    // Said while they were busy. What other agents and background tasks have to say comes the same way.
    const { attachment } = entry;
    if (attachment?.type === "queued_command" && attachment.origin?.kind === "human") return this.hear(textOf(attachment.prompt));

    const message = entry.message;
    if (!message) return;
    const fromPi = entry.type === "message";
    if (message.role === "user" && (fromPi || entry.origin?.kind === "human")) {
      this.hear(textOf(message.content));
      this.recap = "";
      this.activity = "think";
    } else if (message.role === "assistant" && (fromPi || entry.type === "assistant")) { // Claude Code also logs copies of old messages, like after it has summarized a long session
      for (const block of message.content as Block[]) {
        if (block.type === "text" && block.text?.trim()) {
          if (!silent(block.text)) this.say("agent", block.text);
          if (this.asked && Date.now() - Date.parse(entry.timestamp) < STALE_MS) this.spoken = { id: entry.uuid ?? entry.id, text: sentenceOf(block.text) };
          this.asked = false;
        }
        if (block.type === "tool_use" || block.type === "toolCall") this.activity = activityOf(block.name!);
      }
    }
  }

  private hear(message: string) {
    const { text, owed } = unasked(message);
    this.asked = owed;
    this.say("user", text);
  }

  /** Consecutive agent messages collapse to the latest one, so turns alternate. */
  private say(who: Turn["who"], text: string) {
    if (who === "agent" && this.turns.at(-1)?.who === "agent") this.turns.pop();
    this.turns.push({ who, text: text.trim() });
    this.turns = this.turns.slice(-KEEP_TURNS);
  }

  last(who: Turn["who"]): string {
    return this.turns.findLast((turn) => turn.who === who)?.text ?? "";
  }

  /** Subagents that are unfinished and still writing. */
  async helpers(): Promise<string[]> {
    const dir = join(dirname(this.path), basename(this.path, ".jsonl"), "subagents");
    const files = await readdir(dir, { recursive: true }).catch((error) => {
      if (error.code === "ENOENT") return []; // this session never delegated
      throw error;
    });
    const live = await Promise.all(
      files
        .filter((file) => file.endsWith(".meta.json"))
        .map(async (file) => {
          const meta = await Bun.file(join(dir, file)).json();
          if (meta.finished) return null;
          const log = Bun.file(join(dir, file.replace(/\.meta\.json$/, ".jsonl")));
          return Date.now() - log.lastModified < HELPER_QUIET_MS ? (meta.description ?? meta.agentType) : null;
        }),
    );
    return live.filter((name) => name !== null);
  }
}
