import type { Sighting } from "./labels.ts";

/**
 * Who you mean. You don't have to be right on someone, only near them. Between two people it's nobody,
 * until you're clearly nearer to one of them.
 */

/** Metres: half as wide as they are, and how far below the top of their head they go, or show over a divider. */
const HALF = 0.55, BODY = 1.75, HEAD = 0.25;
/** How far off you can be: this many metres at their distance, but never more than this share of the screen's height. */
const SLACK = 1, SHARE = 0.17;
/** With only a head to go by, and one that others are in front of. */
const PEEKING = 0.35;
/** How much further off you can be before you lose someone. */
const HOLD = 1.3;
/** You're clearly nearer to someone if you miss them by at most this share of what you miss the next one by. A bit more keeps whoever you already had, so it doesn't flicker. */
const CLEARLY = 0.25, STILL = 0.35;

/** `held` is whoever it was a moment ago. `share` is less for a finger, which also has to be able to tap the floor between people. */
export function whoIsMeant(seen: Sighting[], point: { x: number; y: number }, height: number, held: string | null = null, share = SHARE): string | null {
  const [best, next] = seen
    .flatMap(({ paneId, x, y, metre, away, behind }) => {
      const aside = Math.max(0, Math.abs(point.x - x) - HALF * metre);
      const above = Math.max(0, y - HEAD * metre - point.y, point.y - (y + (behind ? HEAD : BODY) * metre));
      const miss = Math.hypot(aside, above);
      const slack = Math.min(SLACK * metre, share * height) * (behind ? PEEKING : 1);
      return miss <= slack * (paneId === held ? HOLD : 1) ? [{ paneId, away, miss }] : [];
    })
    .sort((a, b) => a.miss - b.miss || a.away - b.away);
  if (!best || (next && best.miss > next.miss * (best.paneId === held ? STILL : CLEARLY))) return null;
  return best.paneId;
}

/** For a tap: about the width of a fingertip. */
export const FINGERTIP = 0.03;
