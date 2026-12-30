import { expect, test } from "bun:test";
import { readPrompt } from "./prompt.ts";

// Copied from Claude Code 2.1.358 as herdr reads it, with the rules shortened.
const RULE = "─".repeat(40);
const DASHES = "╌".repeat(40);
const labels = (screen: string) => readPrompt(screen).options.map((option) => option.label);

test("a question: options with their descriptions, and the one you fill in", () => {
  const prompt = readPrompt(`❯ Pick a database
${RULE}
  Ask  Database   Features   Submit

  Which database should be used?
    1. Postgres
       A full-featured relational database.
  ❯ 2. SQLite
       A single-file database.
    3. Type something else

  ↑/↓ to navigate · enter to select · esc to cancel`);
  expect(prompt.text).toBe("Ask  Database   Features   Submit\n\nWhich database should be used?");
  expect(prompt.cursor).toBe(1);
  expect(prompt.options).toEqual([
    { label: "Postgres", detail: "A full-featured relational database.", checked: null, typed: false },
    { label: "SQLite", detail: "A single-file database.", checked: null, typed: false },
    { label: "Type something else", detail: "", checked: null, typed: true },
  ]);
});

test("checkboxes: ticks show, Next is an option, and ticking one leaves it the same prompt", () => {
  const screen = (tick: string, tab: string, on: [string, string]) => `${RULE}
  Ask  Database ✔   Features${tab}   Submit

  Which features should be included?
  ${on[0]} 1. [${tick}] Search
           Find records.
    2. [ ] Type something else
  ${on[1]}    Next

  ↑/↓ to navigate · space to toggle · esc to cancel`;
  const before = readPrompt(screen(" ", "", ["❯", " "]));
  const after = readPrompt(screen("✔", " ✔", [" ", "❯"]));
  expect(before.options.map((option) => [option.label, option.checked])).toEqual([["Search", false], ["Type something else", false], ["Next", null]]);
  expect(after.options[0]!.checked).toBe(true);
  expect([before.cursor, after.cursor]).toEqual([0, 2]);
  expect(after.text).toBe(before.text);
});

test("an approval: the command is in the text, and a wrapped option stays whole", () => {
  const prompt = readPrompt(`${RULE}
 Bash command
 Create hello.txt

${DASHES}
 touch hello.txt
${DASHES}

 Do you want to proceed?
 ❯ 1. Yes
   2. Yes, and don't ask again for touch commands in
      /tmp/proj
   3. No

 tab to amend · esc to cancel`);
  expect(prompt.text).toBe("Bash command\nCreate hello.txt\n\ntouch hello.txt\n\nDo you want to proceed?");
  expect(prompt.options.map((option) => [option.label, option.detail])).toEqual([["Yes", ""], ["Yes, and don't ask again for touch commands in", "/tmp/proj"], ["No", ""]]);
});

test("an approval that counts down stays the same prompt", () => {
  const screen = (left: string) => `${RULE}
 Bash command

 ⚠ Claude Code will automatically block this request in ${left}, to avoid holding up an unattended session

 Do you want to proceed?
 ❯ 1. Yes
   2. No`;
  expect(readPrompt(screen("0:59"))).toEqual(readPrompt(screen("2:00")));
  expect(readPrompt(screen("2:00")).text).toContain("block this request soon, to avoid");
  expect(readPrompt(screen("\n   1:58")).text).toContain("block this request soon, to avoid");
});

test("a plan: its own numbered steps and inner rule aren't mistaken for the menu", () => {
  const prompt = readPrompt(`${"▔".repeat(40)}
   Ready to code?

  ${DASHES}
   1. Create greet.py
   2. Run it
  ${DASHES}


  ${RULE}
   Would you like to proceed?

   ❯ 1. Yes, and use auto mode
     2. Tell Claude what to change
        shift+tab to approve with this feedback

   ctrl+g to edit in Vim · esc to cancel`);
  expect(prompt.text).toBe("Ready to code?\n\n1. Create greet.py\n2. Run it\n\nWould you like to proceed?");
  expect(prompt.options.map((option) => [option.label, option.typed])).toEqual([["Yes, and use auto mode", false], ["Tell Claude what to change", true]]);
});

test("a menu without numbers", () => {
  expect(labels(`${RULE}
 Trust this folder?

 ❯ No, exit
   Yes, I trust this folder

 enter to confirm · esc to cancel`)).toEqual(["No, exit", "Yes, I trust this folder"]);
});

test("a screen without a menu has text and no options", () => {
  expect(readPrompt(`❯ hello\n${RULE}\n  Press any key`)).toEqual({ text: "Press any key", options: [], cursor: -1 });
});
