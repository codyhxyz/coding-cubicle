import { herdr } from "./herdr.ts";
import type { Prompt } from "./types.ts";

/**
 * A question, an approval, a plan to accept: whatever an agent stops on is a menu in its terminal, and it is nowhere
 * else, because the session file only gets it once it's answered. They all look alike: a rule across the full width,
 * what it's about, then options with a cursor. So one reader and one way of choosing covers every kind.
 */
const RULE = /^[─▔]{4}/;
const CURSOR = /^\s*❯\s+\S/;
const OPTION = /^(\s*❯?\s*(?:(\d+)\.\s+)?)(?:\[(.)\]\s+)?(\S.*)$/;
/** The option you fill in yourself. */
const TYPED = /^(Type something|Tell Claude what to change)/;
/** Some approvals count down to blocking themselves. The text is how a prompt is recognized, so it can't change every second. */
const COUNTDOWN = /(automatically\s+block\s+this\s+request\s+)in\s+[\d:]+/;

type Menu = Prompt & { cursor: number };

export function readPrompt(screen: string): Menu {
  const lines = screen.split("\n").map((line) => line.trimEnd());
  const shown = lines.slice(lines.findLastIndex((line) => RULE.test(line)) + 1);
  const at = shown.findLastIndex((line) => CURSOR.test(line));
  if (at < 0) return { text: tidy(shown), options: [], cursor: -1 };

  const from = shown.findLastIndex((line, i) => i < at && !line) + 1;
  const end = shown.findIndex((line, i) => i > at && !line);
  const rows = shown.slice(from, end < 0 ? undefined : end).map((line) => {
    const [, gutter, number, box, label] = line.match(OPTION)!;
    return { line, column: gutter!.length, number, box, label: label! };
  });
  const cursorRow = rows[at - from]!;
  const numbered = rows.some((row) => row.number);
  const boxes = rows.some((row) => row.box);
  // Descriptions line up with numbered options, except under checkboxes, where only "Next" and "Submit" do.
  const isOption = (row: (typeof rows)[number]) => row.column === cursorRow.column && (Boolean(row.number) || !numbered || boxes);

  const first = rows.findIndex(isOption);
  const options: Prompt["options"] = [];
  for (const row of rows.slice(first)) {
    if (isOption(row)) options.push({ label: row.label, detail: "", checked: row.box ? row.box !== " " : null, typed: TYPED.test(row.label) });
    else options.at(-1)!.detail = `${options.at(-1)!.detail} ${row.line.trim()}`.trim();
  }
  return { text: tidy(shown.slice(0, from + first)), options, cursor: rows.slice(0, at - from).filter(isOption).length };
}

function tidy(lines: string[]) {
  const kept = lines
    .filter((line) => !/^\s*[─╌]{4,}$/.test(line))
    // The ticks on a question's tabs change with every answer, and the text is how a prompt is recognized.
    .map((line) => (/^\s*Ask {2}/.test(line) ? line.replaceAll(" ✔", "") : line));
  const margin = Math.min(...kept.filter(Boolean).map((line) => line.search(/\S/)));
  return kept.map((line) => line.slice(margin)).join("\n").replace(COUNTDOWN, "$1soon").replace(/\n{3,}/g, "\n\n").trim();
}

export const promptOf = (paneId: string) =>
  herdr<{ read: { text: string } }>("agent.read", { target: paneId, source: "visible" }).then(({ read }) => readPrompt(read.text));

/** Long enough for the slowest terminal. */
const FILLED_MS = 5000;
/** Types your own words, and waits until they're there: Enter right after a long text counts as part of it, and then nothing is sent. */
async function fillIn(paneId: string, words: string) {
  await herdr("pane.send_text", { pane_id: paneId, text: words });
  for (const since = Date.now(); (await promptOf(paneId)).options.some((option) => option.typed); await Bun.sleep(20))
    if (Date.now() - since > FILLED_MS) throw new Error("your words didn't show up in their terminal");
}

export type Answer = { paneId: string; text: string; label: string; typed?: string };

/** Moves the terminal's own cursor to an option and presses Enter, if that is still what they're asking. */
export async function answer({ paneId, text, label, typed }: Answer) {
  const prompt = await promptOf(paneId);
  const to = prompt.options.findIndex((option) => option.label === label);
  if (prompt.text !== text || to < 0) throw new Error("they aren't asking that any more");
  const steps = to - prompt.cursor;
  if (steps) await herdr("agent.send_keys", { target: paneId, keys: Array(Math.abs(steps)).fill(steps > 0 ? "down" : "up") });
  if (typed) await fillIn(paneId, typed.replace(/\s*\n\s*/g, " "));
  await herdr("agent.send_keys", { target: paneId, keys: ["enter"] });
}
