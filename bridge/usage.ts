import type { Program, Usage } from "./types.ts";

const sum = <K extends string>(list: Record<K, number>[], key: K) => list.reduce((all, one) => all + one[key], 0);

/** Processes of one name count together. Runs in the page too, for the demo. */
export function totalOf(programs: Program[]): Usage {
  const named = [...Map.groupBy(programs, ({ name }) => name)].map(([name, same]) => ({ name, count: sum(same, "count"), cpu: sum(same, "cpu"), memory: sum(same, "memory") }));
  return { cpu: sum(named, "cpu"), memory: sum(named, "memory"), programs: named.sort((a, b) => b.memory - a.memory) };
}
