import type { Load, Vitals } from "../bridge/types.ts";

/** How CPU and memory are written and drawn, wherever they show up. */

export const GLASS = "#0b2733", COOL = "#9fe3ef", WARM = "#f2fbfc", HOT = "#ff9a6b";

/** As in Activity Monitor: 100% is one core, and a GB is 1024 MB. */
export const cpuText = ({ cpu }: Load) => `${Math.round(cpu)}%`;
export function memoryText({ memory }: Load) {
  const mb = memory / 2 ** 20;
  return mb < 1000 ? `${Math.round(mb)} MB` : `${(mb / 1024).toFixed(1)} GB`;
}

type Machine = Vitals["machine"];
/** How much of the whole machine, 0 to 1. */
export const cpuShare = ({ cpu }: Load, { cores }: Machine) => cpu / 100 / cores;
export const memoryShare = ({ memory }: Load, { total }: Machine) => memory / total;
/** A fifth of the machine is worth a look. Anything less stays quiet. */
export const HOG = 0.2;

/** Now, and the last two minutes of it. */
export type Trend = Load & { cpus: number[]; memories: number[] };
const SAMPLES = 60;

export const extend = (before: Trend | undefined, { cpu, memory }: Load): Trend => ({
  cpu, memory,
  cpus: [...(before?.cpus ?? []), cpu].slice(-SAMPLES),
  memories: [...(before?.memories ?? []), memory].slice(-SAMPLES),
});

type Box = { x: number; y: number; w: number; h: number };
/** Newest at the right. The top is `full`, or the highest it has been if that's more. */
export function sparkline(g: CanvasRenderingContext2D, values: number[], full: number, { x, y, w, h }: Box, color: string) {
  const top = Math.max(full, ...values);
  const at = (i: number) => [x + w - ((values.length - 1 - i) / (SAMPLES - 1)) * w, y + h - (values[i]! / top) * h] as const;
  g.fillStyle = g.strokeStyle = color;
  g.globalAlpha = 0.3;
  g.fillRect(x, y + h, w, 2);
  g.beginPath();
  g.moveTo(at(0)[0], y + h);
  values.forEach((_, i) => g.lineTo(...at(i)));
  g.lineTo(x + w, y + h);
  g.fill();
  g.globalAlpha = 1;
  g.beginPath();
  values.forEach((_, i) => g.lineTo(...at(i)));
  g.lineWidth = 4;
  g.lineJoin = "round";
  g.stroke();
}
