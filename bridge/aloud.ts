/** What goes along with your words when an agent has to do more with them than read: say something back, which pops up over their head, or put something on their monitor. */

const NOTE = "(Said out loud, standing at your desk, and written down by speech recognition, so a word may be off. Begin with one short spoken sentence back, 12 words at most, plain words, no Markdown: it shows in a speech bubble over your head, and it's how they know you understood. Send it before you use any tool. Then carry on as you normally would.)";
const FROM_PODIUM = "(Said out loud into the microphone on the office podium, to every agent in the office at once, and written down by speech recognition, so a word may be off. Begin with one short spoken sentence back, 12 words at most, plain words, no Markdown: it shows in a speech bubble over your head, and it's how they know you heard them. Send it before you use any tool. If it asks for something, do your part of it. What clearly belongs to another agent's work is theirs to do, or all of you would do the same thing. Then carry on with what you were doing.)";
const REACTED = "(They picked this on their reaction wheel and made the gesture at your desk, so the wording is the wheel's, not theirs. Begin with one short spoken sentence back, 12 words at most, plain words, no Markdown: it shows in a speech bubble over your head. Say what you'd really say to that gesture right now, not that you received it. Do say something, unless silence is truly the better answer: then write only … in its place, and you just nod. Send it before you use any tool. If the gesture asks for nothing more, that sentence is your entire reply. Otherwise carry on as you normally would.)";
/** With the command in the middle of it, which depends on where the office is. */
const SHOW = [
  "(They're at your desk and want to look at it, not read about it. Begin with one short spoken sentence back, 12 words at most, plain words, no Markdown: it shows in a speech bubble over your head. Then make whatever shows best what you've done, found or mean: a page that makes it clear at a glance or lets them try it, or a screenshot of the real thing. It has to be one file, a self-contained .html page or a picture, made somewhere temporary instead of in the project. A page opens in a window of about 1200 by 800 pixels. Put it on the monitor on your desk with: ",
  ' <file> "What it is, in a few words". They open it there, so don\'t describe it all again in your reply.)',
] as const;
/** Long enough for a sentence that ran on. */
const LONGEST = 140;

/** `podium` goes with `aloud`: it was to everyone at once, through the microphone. `reacted` is for a gesture. */
export type Manner = { aloud?: boolean; podium?: boolean; reacted?: boolean; show?: boolean };
/** Pictures go last, each on its own line, or Claude Code takes their paths for words. */
export const illustrated = (words: string, paths: string[]) => [words, ...paths].filter(Boolean).join("\n");
/** `show` is the command that puts something on their monitor. */
export const worded = (text: string, manner: Manner, show: string) =>
  [text, ...(manner.aloud ? [manner.podium ? FROM_PODIUM : NOTE] : []), ...(manner.reacted ? [REACTED] : []), ...(manner.show ? [SHOW.join(show)] : [])].join("\n\n");

/** Claude Code puts these around anything long that wasn't typed letter by letter. */
const WRAPPING = /<\/?pasted_content\b[^>]*>/g;

/** What Claude Code writes in place of a picture. */
const PICTURE = /\[Image #\d+\]\s*/g;

/** What you said, without the request, and whether they owe you a sentence. */
export function unasked(sent: string) {
  const pictures = sent.match(PICTURE)?.length ?? 0;
  const message = sent.replace(WRAPPING, "").replace(PICTURE, "").trim();
  const [from, to] = [message.indexOf(SHOW[0]), message.lastIndexOf(SHOW[1])];
  const text = (from < 0 || to < from ? message : message.slice(0, from) + message.slice(to + SHOW[1].length)).replace(NOTE, "").replace(FROM_PODIUM, "").replace(REACTED, "").trim();
  const beside = pictures ? `(${pictures === 1 ? "with a picture" : `with ${pictures} pictures`})` : "";
  return { text: [text, beside].filter(Boolean).join(" "), owed: text !== message };
}

/** They were free to say nothing, and this is how they do. */
export const silent = (text: string) => /^[.…\s]*$/.test(text);

/** The one sentence, also when they wrote more than that. Empty if they'd rather say nothing. */
export function sentenceOf(text: string) {
  const line = text.trim().split("\n")[0]!.replace(/[*`_#]+/g, "").trim();
  if (silent(line)) return "";
  const [first] = [...new Intl.Segmenter("en", { granularity: "sentence" }).segment(line)];
  const sentence = first?.segment.trim() ?? "";
  return sentence.length <= LONGEST ? sentence : `${sentence.slice(0, LONGEST).replace(/\s+\S*$/, "")}…`;
}
