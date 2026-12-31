import { join } from "node:path";
import { photograph, serve } from "../bridge/exhibits.ts";
import { transcribe } from "../bridge/voice.ts";
import page from "../web/index.html";
import { invent } from "./town.ts";

/** Serves the real page with the invented office behind it. It never touches herdr, your sessions or Anthropic. */
export function serveDemo(port: number) {
  const listeners = new Set<ReadableStreamDefaultController<string>>();
  const send = (to: ReadableStreamDefaultController<string>) => to.enqueue(`data: ${JSON.stringify(town)}\n\n`);
  const { town, answers, vitals } = invent(() => listeners.forEach(send));

  /** The one thing anybody here has to show. */
  const exhibit = join(import.meta.dir, "exhibit.html");
  let still: Promise<Blob> | null = null;

  const server: Bun.Server<undefined> = Bun.serve({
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
      "/vitals": () => {
        let timer: Timer;
        const stream = new ReadableStream<string>({
          start(controller) {
            const measure = () => controller.enqueue(`data: ${JSON.stringify(vitals())}\n\n`);
            timer = setInterval(measure, 2000);
            measure();
          },
          cancel: () => clearInterval(timer),
        });
        return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
      },
      "/shown/:id": () => serve(exhibit),
      "/shown/:id/still": async (): Promise<Response> => new Response(await (still ??= photograph(`${server.url}shown/eggs`))),
      "/hear": { POST: async (request) => Response.json(await transcribe(await request.arrayBuffer()).then((text) => ({ text }), (error: Error) => ({ error: error.message }))) },
      "/picture": { POST: () => Response.json({ id: "invented" }) },
      "/:ask": { POST: async (request) => Response.json(answers[`/${request.params.ask}`]!(await request.json())) },
    },
  });
  return server;
}

if (import.meta.main) console.log(`${serveDemo(Number(process.env.PORT ?? 4748)).url}`);
