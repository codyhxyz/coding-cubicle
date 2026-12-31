import { resolve } from "node:path";

// For agents: puts a page or a picture on your own monitor in the office, for the person to look at. bun bridge/show.ts http://localhost:4747 page.html "What it is"

const [office, file, ...words] = process.argv.slice(2);
const title = words.join(" ").trim();
const from = process.env.HERDR_PANE_ID;
if (!office || !file || !title) throw new Error('Say where the office is, which file, and what it is: show.ts http://localhost:4747 page.html "…"');
if (!from) throw new Error("Only an agent in a herdr pane has a monitor");

const response = await fetch(`${office}/show`, { method: "POST", headers: { origin: office }, body: JSON.stringify({ from, path: resolve(file), title }) });
const reply: { error?: string } = await response.json();
if (reply.error) throw new Error(reply.error);
console.log("It's on your monitor, and they've been told. To change it, show the file again.");
