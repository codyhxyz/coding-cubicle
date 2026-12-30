import type { Section, Town, Worker } from "../bridge/types.ts";

export type Area = { area: number; section: Section; members: Worker[] };

/** Every area in use and who sits there. A section that outgrew its area has a second one, under the same name. */
export function areasOf({ sections, workers }: Town): Area[] {
  const areas = new Map<number, Area>(sections.map((section) => [section.area, { area: section.area, section, members: [] }]));
  for (const worker of workers) {
    const here = areas.get(worker.area) ?? { area: worker.area, section: sections.find((s) => s.id === worker.sectionId)!, members: [] };
    here.members.push(worker);
    areas.set(worker.area, here);
  }
  for (const { members } of areas.values()) members.sort((a, b) => Number(b.role === "manager") - Number(a.role === "manager"));
  return [...areas.values()];
}
