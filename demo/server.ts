import { Seating } from "../bridge/seating.ts";
import type { Town, Worker } from "../bridge/types.ts";
import { transcribe } from "../bridge/voice.ts";
import page from "../web/index.html";
import { digestOf, OFFICE } from "./office.ts";

/** Serves the real page with the invented office behind it. It never touches herdr, your sessions or Anthropic. */
export function serveDemo(port: number) {
  const seating = new Seating();
  const people = OFFICE.flatMap(({ name, hires }) => hires.map((hire, i) => ({ id: `${name}:${i}`, sectionId: name, hire })));
  seating.update(OFFICE.map(({ name }) => name), new Map(people.map(({ id, sectionId }) => [id, sectionId])));

  const town: Town = {
    error: null,
    sections: OFFICE.map(({ name }) => seating.section({ id: name, name })),
    workers: people.map(({ id, sectionId, hire }): Worker => {
      const { area, desk, look } = seating.seats[id]!;
      return {
        paneId: id, sectionId, area, desk, look,
        agent: hire.agent,
        mood: hire.mood,
        activity: hire.activity ?? "think",
        now: hire.now ?? "",
        digest: digestOf(hire),
        digestError: null,
        lastPrompt: hire.asked ?? "",
        lastSaid: hire.said ?? "",
        since: Date.now() - hire.quiet * 60_000,
        helpers: hire.helpers ?? [],
      };
    }),
  };

  const listeners = new Set<ReadableStreamDefaultController<string>>();
  const send = (to: ReadableStreamDefaultController<string>) => to.enqueue(`data: ${JSON.stringify(town)}\n\n`);

  return Bun.serve({
    hostname: "127.0.0.1",
    port,
    idleTimeout: 0,
    routes: {
      "/": page,
      "/events": () => {
        let mine: ReadableStreamDefaultController<string>;
        const stream = new ReadableStream<string>({
          start(controller) {
            mine = controller;
            listeners.add(controller);
            send(controller);
          },
          cancel() {
            listeners.delete(mine);
          },
        });
        return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
      },
      /** Whoever you talk to gets back to work on what you said. */
      "/tell": {
        POST: async (request) => {
          const { paneId, text }: { paneId: string; text: string } = await request.json();
          const worker = town.workers.find((w) => w.paneId === paneId)!;
          Object.assign(worker, { mood: "working", activity: "build", now: "Working on what you said", lastPrompt: text, since: Date.now() });
          for (const listener of listeners) send(listener);
          return Response.json({ ok: true });
        },
      },
      "/hear": { POST: async (request) => Response.json(await transcribe(await request.arrayBuffer()).then((text) => ({ text }), (error: Error) => ({ error: error.message }))) },
      "/open": { POST: () => Response.json({ error: "there's no herdr behind the demo" }) },
    },
  });
}

if (import.meta.main) console.log(`${serveDemo(Number(process.env.PORT ?? 4748)).url}`);
