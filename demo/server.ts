import { transcribe } from "../bridge/voice.ts";
import page from "../web/index.html";
import { invent } from "./town.ts";

/** Serves the real page with the invented office behind it. It never touches herdr, your sessions or Anthropic. */
export function serveDemo(port: number) {
  const listeners = new Set<ReadableStreamDefaultController<string>>();
  const send = (to: ReadableStreamDefaultController<string>) => to.enqueue(`data: ${JSON.stringify(town)}\n\n`);
  const { town, answers, vitals } = invent(() => listeners.forEach(send));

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
      "/hear": { POST: async (request) => Response.json(await transcribe(await request.arrayBuffer()).then((text) => ({ text }), (error: Error) => ({ error: error.message }))) },
      "/:ask": { POST: async (request) => Response.json(answers[`/${request.params.ask}`]!(await request.json())) },
    },
  });
}

if (import.meta.main) console.log(`${serveDemo(Number(process.env.PORT ?? 4748)).url}`);
