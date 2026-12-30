import type { Sighting } from "./labels.ts";

/**
 * Who you mean. You don't have to be right on someone: it's whoever you're least far off, as long as you're near them,
 * and once it's them it stays them until you clearly look at someone else.
 */

/** Metres: half as wide as they are, and how far below the top of their head they go, or show over a divider. */
const HALF = 0.55, BODY = 1.75, HEAD = 0.25;
/** How far off you can be: this many metres at their distance, but never more than this share of the screen's height. */
const SLACK = 1, SHARE = 0.17;
/** With only a head to go by, and one that others are in front of. */
const PEEKING = 0.35;
/** How much further off you can be before you lose someone, and how much of a miss still counts against them. */
const HOLD = 1.3, LOYALTY = 0.6;

/** `held` is whoever it was a moment ago. `share` is less for a finger, which also has to be able to tap the floor between people. */
export function whoIsMeant(seen: Sighting[], point: { x: number; y: number }, height: number, held: string | null = null, share = SHARE): string | null {
  return seen
    .flatMap(({ paneId, x, y, metre, away, behind }) => {
      const aside = Math.max(0, Math.abs(point.x - x) - HALF * metre);
      const above = Math.max(0, y - HEAD * metre - point.y, point.y - (y + (behind ? HEAD : BODY) * metre));
      const miss = Math.hypot(aside, above);
      const slack = Math.min(SLACK * metre, share * height) * (behind ? PEEKING : 1);
      const mine = paneId === held;
      return miss <= slack * (mine ? HOLD : 1) ? [{ paneId, away, miss: miss * (mine ? LOYALTY : 1) }] : [];
    })
    .sort((a, b) => a.miss - b.miss || a.away - b.away)[0]?.paneId ?? null;
}

/** For a tap: about the width of a fingertip. */
export const FINGERTIP = 0.03;
