import type { Activity, Digest, Mood, Prompt, Task } from "../bridge/types.ts";

/** An invented office, so the place can be tried and filmed without showing anyone's work. */

export type Hire = {
  agent: string;
  mood: Mood;
  goal: string;
  /** Minutes since they last did anything. */
  quiet: number;
  ask?: string;
  heldUp?: string;
  facts?: string[];
  /** What a blocked one is stopped at. */
  prompt?: Prompt;
  said?: string;
  asked?: string;
  activity?: Activity;
  now?: string;
  tasks?: Task[];
  helpers?: string[];
};

const tasks = (...lines: string[]): Task[] =>
  lines.map((line) => ({ text: line.slice(2), state: line[0] === "x" ? "done" : line[0] === ">" ? "doing" : "todo" }));

export const OFFICE: { name: string; hires: Hire[] }[] = [
  {
    name: "recipe-box",
    hires: [
      {
        agent: "claude", mood: "asking", quiet: 6, goal: "Scale recipes to any number of guests",
        ask: "Should 1.5 eggs round up to 2, or stay as 1.5?",
        heldUp: "The guest slider",
        facts: ["Halving a three-egg cake gives 1.5 eggs", "Weights and volumes already scale"],
        said: "Scaling works for weights and volumes. Eggs are the odd one out: halving a three-egg cake gives **1.5 eggs**.\n\nShould I round up to 2, or leave it as 1.5?",
        asked: "let me change how many people a recipe is for",
        tasks: tasks("x Parse amounts and units", "x Scale weights and volumes", "> Decide what to do with eggs", "- Add the guest slider"),
      },
      { agent: "claude", mood: "working", quiet: 0, goal: "Import recipes from a photo", activity: "build", now: "Editing photo-import.ts", tasks: tasks("x Read text from the photo", "> Split steps from ingredients", "- Handle grandma's handwriting") },
      { agent: "codex", mood: "working", quiet: 0, goal: "Find out why search is slow", activity: "read", now: "Reading search-index.ts", tasks: tasks("x Time a search", "> Read the index code", "- Fix the slow part") },
      { agent: "claude", mood: "resting", quiet: 95, goal: "Add a dark theme", said: "The dark theme is live.", asked: "looks great, thanks" },
    ],
  },
  {
    name: "tide-clock",
    hires: [
      { agent: "claude", mood: "working", quiet: 0, goal: "Draw the moon's phase on the dial", activity: "build", now: "Editing moon.ts", tasks: tasks("x Work out the phase", "> Draw the shadow", "- Test a full year") },
      { agent: "claude", mood: "finished", quiet: 14, goal: "Show tides for 40 harbours", ask: "Have a look at the harbour list.", facts: ["All 40 harbours show today's tides"], said: "All 40 harbours show today's tides. Have a look at the list and tell me if one is missing.", tasks: tasks("x Fetch the tide tables", "x Match harbours to stations", "x Draw 40 dials") },
      { agent: "pi", mood: "working", quiet: 0, goal: "Compare three tide data sources", activity: "browse", now: "Searching for tide prediction accuracy", tasks: tasks("x List the sources", "> Compare them to real readings") },
    ],
  },
  {
    name: "plant-sitter",
    hires: [
      { agent: "claude", mood: "working", quiet: 0, goal: "Plan the watering reminders", activity: "think", now: "", tasks: tasks("> Pick a schedule for each plant", "- Send the reminders") },
      { agent: "claude", mood: "working", quiet: 0, goal: "Name every plant from its leaves", activity: "delegate", now: "Checking 300 leaf photos", helpers: ["Check the ferns", "Check the succulents", "Check the orchids"], tasks: tasks("x Collect leaf photos", "> Check the names") },
      { agent: "codex", mood: "resting", quiet: 180, goal: "Fix the wilting animation", said: "The leaves droop smoothly now." },
    ],
  },
  {
    name: "rocket-mail",
    hires: [
      {
        agent: "claude", mood: "blocked", quiet: 3, goal: "Move the inbox to a new database",
        ask: "Can I move all the letters now?",
        heldUp: "The new inbox",
        facts: ["It moves 12,000 letters", "The old mail is already copied"],
        prompt: {
          text: "Bash command\nMove 12,000 letters to the new database\n\nbun migrate --live\n\nDo you want to proceed?",
          options: ["Yes", "Yes, and don't ask again for bun migrate commands", "No"].map((label) => ({ label, detail: "", checked: null, typed: false })),
        },
        tasks: tasks("x Copy the old mail", "> Run the migration", "- Switch over"),
      },
      { agent: "claude", mood: "working", quiet: 0, goal: "Undo send for ten seconds", activity: "build", now: "Running the send tests", tasks: tasks("x Hold mail for ten seconds", "> Add the undo button") },
      { agent: "claude", mood: "working", quiet: 0, goal: "Group mail by conversation", activity: "read", now: "Reading threads.ts", tasks: tasks("> Read how threads are stored", "- Group by subject and people") },
    ],
  },
  {
    name: "donut-radio",
    hires: [
      { agent: "claude", mood: "working", quiet: 0, goal: "Crossfade between songs", activity: "build", now: "Editing crossfade.ts", tasks: tasks("x Find where songs end", "> Fade one into the next") },
      { agent: "pi", mood: "resting", quiet: 40, goal: "Pick songs for a rainy day", said: "There are 60 songs in the rainy day list." },
      { agent: "claude", mood: "finished", quiet: 22, goal: "Make the play button bigger", ask: "Try the new play button on your phone.", facts: ["It's twice as big"], said: "The play button is twice as big. Try it on your phone." },
    ],
  },
];

export const digestOf = ({ goal, ask, heldUp, facts, mood, tasks }: Hire): Digest => ({
  goal,
  needs: mood === "asking" || mood === "blocked" ? "answer" : mood === "finished" ? "check" : "nothing",
  ask: ask ?? "",
  heldUp: heldUp ?? "",
  facts: facts ?? [],
  tasks: tasks ?? [],
});
