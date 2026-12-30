import type { Box, Bubble, Sighting } from "./labels.ts";

/**
 * Who you mean: whoever you point at, or whose bubble you point at. What you see is what you can hit,
 * and where that is doesn't depend on who else is around.
 */

/** Metres, from where their bubble hangs down: past the ears to the chin, then the rest of them down to the chair. */
const CHIN = 1.27, SEATED = 2;
const HEAD = 0.52, SHOULDERS = 0.4;

/** How far off you can be, as a share of the screen's height: an unsteady hand, or a fingertip. */
const MOUSE = 0.012;
export const FINGERTIP = 0.03;
/** How much further off you can be before you lose someone, so an edge doesn't flicker. */
const HOLD = 2;

type Point = { x: number; y: number };

const missOf = ({ x, y, w, h }: Box, point: Point) => Math.hypot(Math.max(0, x - point.x, point.x - x - w), Math.max(0, y - point.y, point.y - y - h));

const bodyOf = ({ x, y, metre }: Sighting): Box[] => [
  { x: x - HEAD * metre, y, w: 2 * HEAD * metre, h: CHIN * metre },
  { x: x - SHOULDERS * metre, y: y + CHIN * metre, w: 2 * SHOULDERS * metre, h: (SEATED - CHIN) * metre },
];

/** `seen` is everyone with nothing in front of them at this point. `held` is whoever it was a moment ago. */
export function whoIsMeant(seen: Sighting[], bubbles: Bubble[], point: Point, height: number, held: string | null = null, slack = MOUSE): string | null {
  const onBubble = bubbles.flatMap(({ paneId, small }) => (small ? [{ paneId, miss: missOf(small, point) }] : []));
  const onBody = seen.toSorted((a, b) => a.away - b.away).map((s) => ({ paneId: s.paneId, miss: Math.min(...bodyOf(s).map((box) => missOf(box, point))) }));
  // Bubbles are drawn over people, and nearer people over those further away.
  const all = [...onBubble, ...onBody];
  const on = all.find(({ miss }) => miss === 0);
  if (on) return on.paneId;
  // An open bubble is bigger. Nobody has to hit that, but you can look around in it.
  const open = bubbles.find(({ paneId }) => paneId === held)?.open;
  if (open && missOf(open, point) === 0) return held;
  if (all.some(({ paneId, miss }) => paneId === held && miss <= slack * HOLD * height)) return held;
  const [near] = all.toSorted((a, b) => a.miss - b.miss);
  return near && near.miss <= slack * height ? near.paneId : null;
}
