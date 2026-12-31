import { expect, test } from "bun:test";
import { appendFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sentenceOf, unasked, worded } from "./aloud.ts";
import { Transcript } from "./transcript.ts";

const aloud = (text: string) => worded(text, { aloud: true }, "");

test("what you said comes back without the request", () => {
  expect(unasked(aloud("make it blue"))).toEqual({ text: "make it blue", owed: true });
  expect(unasked(worded("Show me", { show: true }, "bun /a (b)/show.ts http://localhost:1"))).toEqual({ text: "Show me", owed: true });
  expect(unasked(worded("Hello all", { aloud: true, podium: true }, ""))).toEqual({ text: "Hello all", owed: true });
  expect(unasked(worded("👏 Nice work!", { reacted: true }, ""))).toEqual({ text: "👏 Nice work!", owed: true });
  expect(unasked('<pasted_content id="1">\nmake it blue\n</pasted_content id="1">')).toEqual({ text: "make it blue", owed: false });
  expect(unasked(`[Image #1] [Image #2] ${aloud("like these")}`)).toEqual({ text: "like these (with 2 pictures)", owed: true });
  expect(unasked("[Image #1]")).toEqual({ text: "(with a picture)", owed: false });
  expect(unasked("make it blue")).toEqual({ text: "make it blue", owed: false });
});

test("one sentence, whatever they write", () => {
  expect(sentenceOf("Sure, **blue** it is. I'll start with `app.css`.\n\nMore.")).toBe("Sure, blue it is.");
  expect(sentenceOf("On it")).toBe("On it");
  expect(["…", "...", " … \n"].map(sentenceOf)).toEqual(["", "", ""]);
  expect(sentenceOf("word ".repeat(60)).length).toBeLessThanOrEqual(141);
});

const human = (uuid: string, content: string) => ({ type: "user", uuid, origin: { kind: "human" }, message: { role: "user", content } });
const agent = (uuid: string, ...content: object[]) => ({ type: "assistant", uuid, timestamp: new Date().toISOString(), message: { role: "assistant", content } });
const text = (text: string) => ({ type: "text", text });

test("only the first thing they say after you spoke is said back to you", async () => {
  const dir = await mkdtemp(join(tmpdir(), "aloud-"));
  const path = join(dir, "session.jsonl");
  const write = (...entries: object[]) => appendFile(path, entries.map((entry) => `${JSON.stringify(entry)}\n`).join(""));
  await write(human("a", "typed"), agent("b", text("An answer to typing.")));
  const transcript = (await Transcript.find({ kind: "path", value: path }))!;
  await transcript.poll();
  expect(transcript.spoken).toBeNull();

  await write(human("c", aloud("make it blue")), agent("d", { type: "thinking", thinking: "hm" }), agent("e", { type: "tool_use", name: "Read" }));
  await transcript.poll();
  expect(transcript.spoken).toBeNull();
  expect(transcript.last("user")).toBe("make it blue");

  await write(agent("f", text("Blue it is. Starting now.")), agent("g", text("All done.")));
  await transcript.poll();
  expect(transcript.spoken).toEqual({ id: "f", text: "Blue it is." });

  // Claude Code logs copies of what they said before, right after your question. That isn't their answer.
  await write(human("x", aloud("and the mic?")), { type: "api-request-blob", message: { role: "assistant", content: [text("All done.")] } }, agent("y", text("I'll fix the mic.")));
  await transcript.poll();
  expect(transcript.spoken).toEqual({ id: "y", text: "I'll fix the mic." });

  // Said while they were busy, it reaches them as something else.
  const queued = (uuid: string, kind: string, prompt: string) => ({ type: "attachment", uuid, attachment: { type: "queued_command", origin: { kind }, prompt } });
  await write(queued("h", "human", `<pasted_content id="1a2b">\n${aloud("no, green")}\n</pasted_content id="1a2b">`), queued("j", "peer", "<agent-message>Hi</agent-message>"), agent("i", text("Green, got it.")));
  await transcript.poll();
  expect(transcript.spoken).toEqual({ id: "i", text: "Green, got it." });
  expect(transcript.last("user")).toBe("no, green");

  // They may also say nothing. That's news, but not the last thing they said.
  await write(human("m", worded("👏 Nice work!", { reacted: true }, "")), agent("n", text("…")));
  await transcript.poll();
  expect(transcript.spoken).toEqual({ id: "n", text: "" });
  expect(transcript.last("agent")).toBe("Green, got it.");

  // An office that opens later reads all of it, and has nothing new to tell you.
  await write(human("k", aloud("and red?")), { ...agent("l", text("Red it is.")), timestamp: new Date(Date.now() - 3_600_000).toISOString() });
  await transcript.poll();
  expect(transcript.spoken?.id).toBe("n");
  expect(transcript.last("agent")).toBe("Red it is.");
  await rm(dir, { recursive: true });
});
