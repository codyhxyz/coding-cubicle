/** What you say out loud goes to an agent with a request to say something back, which is what pops up over their head. */

const NOTE = "(Said out loud, standing at your desk, and written down by speech recognition, so a word may be off. Begin with one short spoken sentence back, 12 words at most, plain words, no Markdown: it shows in a speech bubble over your head, and it's how they know you understood. Send it before you use any tool. Then carry on as you normally would.)";
/** Long enough for a sentence that ran on. */
const LONGEST = 140;

export const aloud = (text: string) => `${text}\n\n${NOTE}`;

/** What you said, without the request. */
export const unasked = (text: string) => ({ text: text.replace(NOTE, "").trim(), aloud: text.includes(NOTE) });

/** The one sentence, also when they wrote more than that. */
export function sentenceOf(text: string) {
  const line = text.trim().split("\n")[0]!.replace(/[*`_#]+/g, "").trim();
  const [first] = [...new Intl.Segmenter("en", { granularity: "sentence" }).segment(line)];
  const sentence = first?.segment.trim() ?? "";
  return sentence.length <= LONGEST ? sentence : `${sentence.slice(0, LONGEST).replace(/\s+\S*$/, "")}…`;
}
