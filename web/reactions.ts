import type { Mood, Worker } from "../bridge/types.ts";
import { letter, own } from "./words.ts";

/**
 * What you can say with a paw. Clockwise from the top, so yes is always up and no is always down.
 * `says` is what the agent reads.
 */
export const REACTIONS = [
  { id: "up", label: "Yes", says: "👍 Yes, go ahead.", color: "#2e7d5b" },
  { id: "clap", label: "Nice work", says: "👏 Nice work!", color: "#a87412" },
  { id: "point", label: "Keep going", says: "👉 Keep going.", color: "#2a5fa8" },
  { id: "you", label: "You do it", says: "🫵 You do it. Don't leave it for me.", color: "#5b7a1e" },
  { id: "shrug", label: "Your call; figure it out", says: "🤷 Your call; figure it out.", color: "#6d55a0" },
  { id: "down", label: "No", says: "👎 No, don't do that.", color: "#c23c1c" },
  { id: "pinch", label: "Shorter", says: "🤏 Too long. Tell me again in one or two short sentences.", color: "#b85a1e" },
  { id: "stop", label: "Stop", says: "✋ Stop. Wait for me.", color: "#a3195b" },
  { id: "out", label: "Get out", says: "🚪 You're done here. Stop now, leave everything as it is, and don't start anything else.", color: "#5a4a42" },
  { id: "wave", label: "Status?", says: "👋 How's it going? Tell me in one short line.", color: "#1f7f88" },
] as const;

export type Reaction = (typeof REACTIONS)[number];
export type Gesture = Reaction["id"];

/** The ones with a place on someone's card, by what they're up to. All ten are on the wheel. */
const QUICK: Record<Mood, Gesture[]> = {
  blocked: ["up", "down", "shrug", "you"],
  asking: ["up", "down", "shrug", "you"],
  finished: ["clap", "point", "you", "pinch"],
  reading: [],
  working: ["wave", "clap", "point", "stop"],
  resting: ["clap", "point", "wave", "out"],
  unknown: ["wave", "point", "stop", "out"],
};
/** Without any they couldn't take now, and none at all until it's clear what they stopped for. */
export const quickFor = (worker: Worker): Reaction[] =>
  worker.reading ? [] : QUICK[worker.mood].map((id) => REACTIONS.find((r) => r.id === id)!).filter((reaction) => carry(reaction, worker));

/** How a reaction reaches someone, or null if their terminal is at a menu with nothing in it that means this. */
export function carry(reaction: Reaction, { paneId, prompt }: Worker): { words: string; send: [path: string, body: object] } | null {
  if (prompt) {
    // Only a plain "Yes": the longer ones also allow things you weren't asked about.
    const means = { up: /^Yes$/, down: /^No\b/ }[reaction.id as string];
    const option = means && prompt.options.find(({ label, typed, checked }) => !typed && checked === null && means.test(label));
    if (option) return { words: `Picks “${option.label}”`, send: ["/answer", { paneId, text: prompt.text, label: option.label }] };
    if (!own(prompt)) return null;
  }
  return { words: reaction.says.replace(/^\S+ /, ""), send: letter(paneId, prompt, reaction.says) };
}
