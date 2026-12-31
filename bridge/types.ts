import type { Layout } from "./layout.ts";

/** What the bridge sends to the page. One full snapshot per change. */

export type HerdrStatus = "idle" | "working" | "blocked" | "done" | "unknown";

/** What a worker looks like they're doing while herdr says "working". */
export type Activity = "build" | "read" | "browse" | "delegate" | "think";

export type Mood =
  | "blocked" // stopped at a prompt in the terminal: a question, an approval, a plan
  | "asking" // stopped, and the last message needs a decision from you
  | "finished" // stopped, unread, something to look at
  | "reading" // just stopped, and it isn't clear yet whether they need you
  | "working"
  | "resting" // stopped, nothing needed
  | "unknown"; // herdr can't tell

export type Role = "manager" | "employee";

export type Task = { text: string; state: "done" | "doing" | "todo" };

export type Digest = {
  goal: string;
  needs: "answer" | "check" | "nothing";
  ask: string;
  /** What can't exist until you reply: a page, a release, a file. */
  heldUp: string;
  /** What you have to know to reply, and nothing else. */
  facts: string[];
  tasks: Task[];
};

/** What an agent's terminal is waiting on. */
export type Prompt = {
  text: string;
  options: {
    label: string;
    detail: string;
    /** null when it isn't a checkbox. */
    checked: boolean | null;
    /** Takes your own words. */
    typed: boolean;
  }[];
};

/** One sentence, said back to you, or nothing if they'd rather just nod. Every one has its own id. */
export type Spoken = { id: string; text: string };

/** What they've put on their monitor for you to look at. */
export type Shown = { id: string; title: string; kind: "page" | "picture"; seen: boolean };

export type Worker = {
  paneId: string;
  sectionId: string;
  role: Role;
  /** This office runs inside their session, so it closes with them. */
  hostsOffice: boolean;
  /** Which area and desk they hold, see floor.ts. */
  area: number;
  desk: number;
  look: number;
  agent: string;
  mood: Mood;
  activity: Activity;
  prompt: Prompt | null;
  digest: Digest | null;
  digestError: string | null;
  /** They have stopped, and the digest is still from before that. */
  reading: boolean;
  lastPrompt: string;
  lastSaid: string;
  /** The last thing they said back when you spoke to them out loud or reacted. */
  spoken: Spoken | null;
  shown: Shown | null;
  /** When the transcript last moved, epoch ms. */
  since: number | null;
  helpers: string[];
};

/** Section id of the desk by the elevator, where the assistant manager sits: they run the entire office, and report to you. */
export const OFFICE = "office";

export type Section = {
  id: string;
  name: string;
  area: number;
  /** Which shape stands at its corner. */
  emblem: number;
};

export type Town = {
  error: string | null;
  sections: Section[];
  workers: Worker[];
  /** Where you've moved the furniture, see layout.ts. */
  layout: Layout;
  /** The agent on the podium, and what they're telling everyone. */
  speaker: { paneId: string; text: string } | null;
};

/** The same words for many agents at once. */
export type Address = {
  /** The agent who's saying it, from the podium. Without one, it's you. */
  from?: string;
  /** Pane ids. Without them, it's for every agent but the one who's saying it. */
  to?: string[];
  text: string;
  /** You said it out loud, so they each say something back. */
  aloud?: boolean;
  /** Through the podium's microphone. */
  podium?: boolean;
};
export type Reception = { heard: number; missed: number; /** Why, for the first of them. */ why: string };

/** What something costs this machine. 100 is one core flat out, as in Activity Monitor; memory is in bytes. */
export type Load = { cpu: number; memory: number };

/** Processes that go by the same name, together. */
export type Program = Load & { name: string; count: number };

/** Everything running in some terminals, biggest first. */
export type Usage = Load & { programs: Program[] };

/** What the clipboard shows. Read only while someone holds it. */
export type Vitals = {
  machine: Load & { cores: number; total: number };
  /** By pane id. */
  workers: Record<string, Usage>;
  /** By section id: its agents, and any terminals beside them. */
  sections: Record<string, Usage>;
};
