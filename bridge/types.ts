/** What the bridge sends to the page. One full snapshot per change. */

export type HerdrStatus = "idle" | "working" | "blocked" | "done" | "unknown";

/** What a worker looks like they're doing while herdr says "working". */
export type Activity = "build" | "read" | "browse" | "delegate" | "think";

export type Mood =
  | "blocked" // stopped at a prompt in the terminal: a question, an approval, a plan
  | "asking" // stopped, and the last message needs a decision from you
  | "finished" // stopped, unread, something to look at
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
  /** Live description of the current tool call. */
  now: string;
  prompt: Prompt | null;
  digest: Digest | null;
  digestError: string | null;
  /** They have stopped, and the digest is still from before that. */
  reading: boolean;
  lastPrompt: string;
  lastSaid: string;
  /** When the transcript last moved, epoch ms. */
  since: number | null;
  helpers: string[];
};

/** Section id of the desk by the elevator, where the manager of the entire office sits. */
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
};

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
