import { expect, test } from "bun:test";
import { familyOf, memoryUsed, processesIn, programOf } from "./vitals.ts";
import { totalOf } from "./usage.ts";

test("programs get a name you'd recognise", () => {
  const names = {
    "claude": "claude",
    "-zsh": "zsh",
    "/bin/zsh -c source /Users/me/x.sh": "zsh",
    "/usr/bin/node --inspect /a/b/server.js --port 1": "node server.js",
    "bun bridge/server.ts": "bun server.ts",
    "npm exec @playwright/mcp@latest": "npm exec",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome --type=renderer": "Google Chrome",
    "/opt/venv/bin/python3.12 -m http.server": "python3.12",
  };
  for (const [command, name] of Object.entries(names)) expect(programOf(command)).toBe(name);
});

test("an agent's share is everything under their shell and nothing beside it", () => {
  const processes = processesIn([
    "    1     0 184:17.62 /sbin/launchd",
    "   10     1   0:00.10 -zsh",
    "   11    10   1:02.50 claude",
    "   12    11   0:01.00 /usr/bin/node /mcp/index.js",
    "   20     1   9:00.00 -zsh",
    "",
  ].join("\n"));
  expect(processes[2]).toEqual({ pid: 11, parent: 10, name: "claude", seconds: 62.5 });
  const family = familyOf(10, Map.groupBy(processes, (p) => p.parent), new Map(processes.map((p) => [p.pid, p])));
  expect(family.map((p) => p.pid)).toEqual([10, 11, 12]);
});

test("processes of one name count together, biggest first", () => {
  const one = (name: string, cpu: number, memory: number) => ({ name, count: 1, cpu, memory });
  expect(totalOf([one("zsh", 1, 5), one("claude", 20, 100), one("zsh", 2, 6)])).toEqual({
    cpu: 23, memory: 111,
    programs: [{ name: "claude", count: 1, cpu: 20, memory: 100 }, { name: "zsh", count: 2, cpu: 3, memory: 11 }],
  });
});

test("memory used is what Activity Monitor says it is", () => {
  const vmStat = "Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages wired down:   30.\nPages purgeable:   5.\nAnonymous pages:   100.\nPages occupied by compressor:   20.\n";
  expect(memoryUsed(vmStat)).toBe(145 * 16384);
});
