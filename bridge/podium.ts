import type { Address, Reception } from "./types.ts";

// For agents: says something to every other agent in the office, from the podium. bun bridge/podium.ts http://localhost:4747 "…"

const [office, ...words] = process.argv.slice(2);
const from = process.env.HERDR_PANE_ID;
const text = words.join(" ").trim();
if (!office || !text) throw new Error('Say where the office is and what to tell everyone: podium.ts http://localhost:4747 "…"');
if (!from) throw new Error("Only an agent in a herdr pane can take the podium");

const response = await fetch(`${office}/address`, { method: "POST", headers: { origin: office }, body: JSON.stringify({ from, text } satisfies Address) });
const reply: Reception | { error: string } = await response.json();
if ("error" in reply) throw new Error(reply.error);
console.log(`${reply.heard} heard you${reply.missed ? `. ${reply.missed} didn't: ${reply.why}` : ""}`);
