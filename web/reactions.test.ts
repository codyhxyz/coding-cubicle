import { expect, test } from "bun:test";
import type { Prompt, Worker } from "../bridge/types.ts";
import { carry, REACTIONS, type Gesture } from "./reactions.ts";

const react = (id: Gesture, prompt: Prompt | null) => carry(REACTIONS.find((r) => r.id === id)!, { paneId: "p", prompt } as Worker);
const menu = (...labels: string[]): Prompt => ({ text: "Proceed?", options: labels.map((label) => ({ label, detail: "", checked: null, typed: label.startsWith("Type") })) });

test("with nothing in the way, a reaction is a message", () => {
  for (const { id, says } of REACTIONS) expect(react(id, null)!.send).toEqual(["/tell", { paneId: "p", text: says, ...(id === "show" ? { show: true } : { reacted: true }) }]);
});

test("a thumb picks the plain yes or no of an approval", () => {
  const approval = menu("Yes, and don't ask again", "Yes", "No, and tell Claude what to do differently");
  expect(react("up", approval)!.send).toEqual(["/answer", { paneId: "p", text: "Proceed?", label: "Yes" }]);
  expect(react("down", approval)!.send[1]).toMatchObject({ label: "No, and tell Claude what to do differently" });
});

test("a thumb up never picks a yes that allows more than was asked", () => {
  expect(react("up", menu("Yes, and auto-accept edits", "Yes, and don't ask again", "No"))).toBeNull();
});

test("other reactions can't be typed into a menu", () => {
  expect(react("shrug", menu("Yes", "No"))).toBeNull();
});

test("unless it takes your own words", () => {
  expect(react("shrug", menu("Red", "Blue", "Type something."))!.send[1]).toMatchObject({ label: "Type something.", typed: expect.stringContaining("Your call") });
  expect(react("shrug", menu("Red", "Blue", "Type something."))!.send[1]).not.toHaveProperty("reacted");
});
