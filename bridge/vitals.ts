import { dlopen, ptr } from "bun:ffi";
import { cpus, totalmem } from "node:os";
import { basename } from "node:path";
import { herdr, HerdrError, type Snapshot } from "./herdr.ts";
import { sectionOf } from "./staff.ts";
import type { Program, Vitals } from "./types.ts";
import { totalOf } from "./usage.ts";

/** CPU and memory, by terminal. An agent's share is their shell and everything started from it: tools, builds, servers. */

type Process = { pid: number; parent: number; name: string; seconds: number };

/** These say nothing about what they're running, so the script is named too. */
const RUNNERS = /^(node|bun|deno|python[\d.]*|ruby|uv|npx|npm|pnpm|yarn)$/i;

/** "/usr/bin/node --inspect /a/b/server.js --port 1" is "node server.js". */
export function programOf(command: string): string {
  // Up to the first argument that is a flag or a path. Names can have spaces in them.
  const plain = command.split(/ (?=-|\/|\.\/)/)[0]!;
  const [first, second] = plain.split(" ");
  const runner = basename(first!);
  if (!RUNNERS.test(runner)) return basename(plain).replace(/^-/, ""); // a login shell is "-zsh"
  const script = second ?? command.split(" ").find((word, i) => i > 0 && /^\.?\//.test(word));
  return script ? `${runner} ${basename(script)}` : runner;
}

/** ps writes minutes:seconds.hundredths on a Mac, and never hours. */
export function processesIn(ps: string): Process[] {
  return ps.split("\n").flatMap((line) => {
    const [, pid, parent, minutes, seconds, command] = line.match(/^\s*(\d+)\s+(\d+)\s+(\d+):([\d.]+)\s+(.+)$/) ?? [];
    return command ? [{ pid: Number(pid), parent: Number(parent), seconds: Number(minutes) * 60 + Number(seconds), name: programOf(command) }] : [];
  });
}

/** A process and everything started from it. */
export function familyOf(root: number, children: Map<number, Process[]>, everyone: Map<number, Process>): Process[] {
  const self = everyone.get(root);
  return self ? [self, ...(children.get(root) ?? []).flatMap(({ pid }) => familyOf(pid, children, everyone))] : [];
}

/** Activity Monitor's "Memory Used": what apps hold, what's wired, and what's compressed. */
export function memoryUsed(vmStat: string): number {
  const pages = (name: string) => {
    const found = vmStat.match(new RegExp(`${name}:\\s+(\\d+)`));
    if (!found) throw new Error(`vm_stat says nothing about ${name}`);
    return Number(found[1]);
  };
  return (pages("Anonymous pages") - pages("Pages purgeable") + pages("Pages wired down") + pages("Pages occupied by compressor")) * Number(vmStat.match(/page size of (\d+)/)![1]);
}

/** Activity Monitor's "Memory". ps leaves out whatever is compressed, which on a busy Mac is most of an idle agent. */
function openFootprints() {
  const { symbols } = dlopen("/usr/lib/libproc.dylib", { proc_pid_rusage: { args: ["i32", "i32", "ptr"], returns: "i32" } });
  const usage = new BigUint64Array(12); // rusage_info_v0, with ri_phys_footprint tenth
  return (pid: number) => (symbols.proc_pid_rusage(pid, 0, ptr(usage)) === 0 ? Number(usage[9]) : 0); // 0: it ended since ps saw it
}

const machineTimes = () => cpus().reduce((all, { times }) => {
  const busy = times.user + times.nice + times.sys;
  return { busy: all.busy + busy, whole: all.whole + busy + times.idle };
}, { busy: 0, whole: 0 });

/** CPU is what was used between two readings, so the first one only starts the clock. */
export class Meter {
  private readonly footprint = openFootprints();
  private readonly shells = new Map<string, number>();
  private last: { at: number; seconds: Map<number, number>; machine: ReturnType<typeof machineTimes> } | null = null;

  async read({ panes, agents }: Snapshot): Promise<Vitals | null> {
    const [ps, vmStat] = await Promise.all([
      Bun.$`ps -Awwxo pid=,ppid=,time=,command=`.quiet().text(),
      Bun.$`vm_stat`.quiet().text(),
      ...panes.map(({ pane_id }) => this.findShell(pane_id)),
    ]);
    const processes = processesIn(ps);
    const { last } = this;
    const now = (this.last = { at: performance.now(), seconds: new Map(processes.map((p) => [p.pid, p.seconds])), machine: machineTimes() });
    if (!last) return null;

    const everyone = new Map(processes.map((p) => [p.pid, p]));
    const children = Map.groupBy(processes, ({ parent }) => parent);
    const elapsed = (now.at - last.at) / 1000;
    const weigh = ({ pid, name, seconds }: Process): Program => ({
      name,
      count: 1,
      cpu: (Math.max(0, seconds - (last.seconds.get(pid) ?? 0)) / elapsed) * 100, // below 0 when a pid was reused
      memory: this.footprint(pid),
    });
    const terminals = panes.flatMap((pane) => {
      const team = agents.filter((agent) => agent.workspace_id === pane.workspace_id);
      const agent = team.find((a) => a.pane_id === pane.pane_id);
      const owner = agent ?? team[0];
      const shell = this.shells.get(pane.pane_id);
      if (!owner || !shell) return []; // nobody in that workspace has a desk
      return [{ paneId: agent?.pane_id, sectionId: sectionOf(owner), programs: familyOf(shell, children, everyone).map(weigh) }];
    });
    const cores = cpus().length;
    return {
      machine: { cores, total: totalmem(), memory: memoryUsed(vmStat), cpu: ((now.machine.busy - last.machine.busy) / (now.machine.whole - last.machine.whole)) * cores * 100 },
      workers: Object.fromEntries(terminals.flatMap(({ paneId, programs }) => (paneId ? [[paneId, totalOf(programs)]] : []))),
      sections: Object.fromEntries([...Map.groupBy(terminals, ({ sectionId }) => sectionId)].map(([id, theirs]) => [id, totalOf(theirs.flatMap(({ programs }) => programs))])),
    };
  }

  /** A pane keeps its shell for life. */
  private async findShell(pane_id: string) {
    if (this.shells.has(pane_id)) return;
    try {
      const { process_info } = await herdr<{ process_info: { shell_pid: number } }>("pane.process_info", { pane_id });
      this.shells.set(pane_id, process_info.shell_pid);
    } catch (error) {
      if ((error as HerdrError).code !== "pane_not_found") throw error; // closed since the snapshot
    }
  }
}
