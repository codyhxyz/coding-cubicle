/** What the bridge sends to the page. One full snapshot per change. */

export type HerdrStatus = "idle" | "working" | "blocked" | "done" | "unknown";

/** What a worker looks like they're doing while herdr says "working". */
export type Activity = "build" | "read" | "browse" | "delegate" | "think";

export type Mood =
  | "blocked" // herdr sees an approval prompt
  | "asking" // stopped, and the last message needs a decision from you
  | "finished" // stopped, unread, something to look at
  | "working"
  | "resting" // stopped, nothing needed
  | "unknown"; // herdr can't tell

export type Task = { text: string; state: "done" | "doing" | "todo" };

export type Digest = {
  goal: string;
  needs: "answer" | "check" | "nothing";
  ask: string;
  tasks: Task[];
};

export type Worker = {
  paneId: string;
  sectionId: string;
  /** Which area and desk they hold, see floor.ts. */
  area: number;
  desk: number;
  look: number;
  agent: string;
  mood: Mood;
  activity: Activity;
  /** Live description of the current tool call. */
  now: string;
  digest: Digest | null;
  digestError: string | null;
  lastPrompt: string;
  lastSaid: string;
  /** When the transcript last moved, epoch ms. */
  since: number | null;
  helpers: string[];
};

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
