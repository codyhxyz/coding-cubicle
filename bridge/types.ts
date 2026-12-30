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
