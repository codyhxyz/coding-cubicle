import { homedir } from "node:os";
import { join } from "node:path";
import type { HerdrStatus } from "./types.ts";

/** herdr sets this inside its own panes, so the map follows the session it was started from. */
const SOCKET = process.env.HERDR_SOCKET_PATH ?? join(homedir(), ".config/herdr/herdr.sock");

export type HerdrAgent = {
  agent: string;
  agent_status: HerdrStatus;
  agent_session?: { kind: "id" | "path"; value: string };
  pane_id: string;
  tab_id: string;
  workspace_id: string;
  terminal_title_stripped?: string;
};

export type Snapshot = {
  agents: HerdrAgent[];
  workspaces: { workspace_id: string; label: string }[];
};

/** One request per connection, newline-delimited JSON. */
export function herdr<T>(method: string, params: object = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const decoder = new TextDecoder();
    const timer = setTimeout(() => reject(new Error(`herdr did not answer ${method}`)), 5000);
    const settle = (act: () => void) => {
      clearTimeout(timer);
      act();
    };
    Bun.connect({
      unix: SOCKET,
      socket: {
        open(socket) {
          socket.write(JSON.stringify({ id: "coding-cubicle", method, params }) + "\n");
        },
        data(socket, chunk) {
          buffer += decoder.decode(chunk, { stream: true });
          const end = buffer.indexOf("\n");
          if (end < 0) return;
          const reply = JSON.parse(buffer.slice(0, end));
          settle(() => (reply.error ? reject(new Error(reply.error.message)) : resolve(reply.result)));
          socket.end(); // fires close() synchronously, so the reply has to be delivered first
        },
        close() {
          settle(() => reject(new Error(`herdr closed the connection during ${method}`)));
        },
        error(_socket, error) {
          settle(() => reject(error));
        },
      },
    }).catch((error) => settle(() => reject(new Error(`Can't reach herdr: ${error.message}`))));
  });
}

export const snapshot = () =>
  herdr<{ snapshot: Snapshot }>("session.snapshot").then((result) => result.snapshot);
