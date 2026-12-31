import { homedir } from "node:os";
import { join } from "node:path";
import type { HerdrStatus } from "./types.ts";

/** herdr sets this inside its own panes, so the map follows the session it was started from. */
const SOCKET = process.env.HERDR_SOCKET_PATH ?? join(homedir(), ".config/herdr/herdr.sock");

export type HerdrAgent = {
  agent: string;
  /** Set by whoever hired them; see roleOf in staff.ts. */
  name?: string | null;
  cwd: string;
  agent_status: HerdrStatus;
  /** Goes up with everything anyone finishes. Not there while they're at it. */
  completion_seq?: number;
  agent_session?: { kind: "id" | "path"; value: string };
  pane_id: string;
  tab_id: string;
  workspace_id: string;
  terminal_title_stripped?: string;
};

export type Snapshot = {
  agents: HerdrAgent[];
  /** Every terminal, with an agent in it or not. */
  panes: { pane_id: string; workspace_id: string }[];
  workspaces: { workspace_id: string; label: string }[];
};

/** The automatic-rename plugin prefixes labels with "[3] ", and those numbers shift as workspaces close. */
export const nameOf = (workspace: { label: string }) => workspace.label.replace(/^\[\d+\] /, "");

export class HerdrError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
  }
}

/** One request per connection, newline-delimited JSON. */
export function herdr<T>(method: string, params: object = {}, patience = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const decoder = new TextDecoder();
    const timer = setTimeout(() => reject(new Error(`herdr did not answer ${method}`)), patience);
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
          settle(() => (reply.error ? reject(new HerdrError(reply.error.message, reply.error.code)) : resolve(reply.result)));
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
