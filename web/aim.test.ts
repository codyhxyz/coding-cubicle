import { expect, test } from "bun:test";
import { FINGERTIP, whoIsMeant } from "./aim.ts";
import { arrange, type Bubble, type Sighting } from "./labels.ts";

const [WIDTH, HEIGHT, FOCAL] = [1440, 900, 749];
/** Someone this many metres away, with the top of their head here on screen. */
const at = (paneId: string, away: number, x: number, y = 400): Sighting => ({ paneId, area: 0, x, y, metre: FOCAL / away, away, behind: false });
const look = (seen: Sighting[], x: number, { y = 450, held = null as string | null, bubbles = [] as Bubble[], slack = undefined as number | undefined } = {}) => whoIsMeant(seen, bubbles, { x, y }, HEIGHT, held, slack);

test("you have to be on someone, near or far", () => {
  for (const away of [2, 4, 10]) {
    const half = (0.52 * FOCAL) / away;
    expect(look([at("a", away, 700)], 700 + half - 2)).toBe("a");
    expect(look([at("a", away, 700)], 700 + half + 25)).toBeNull();
  }
});

test("a neighbour doesn't change where you have to point", () => {
  const [a, b] = [at("a", 5, 600), at("b", 5, 600 + (1.9 * FOCAL) / 5)];
  for (let x = 400; x < 680; x++) expect(look([a, b], x)).toBe(look([a], x));
});

test("right on two at once, it's the nearer one", () => {
  expect(look([at("far", 6, 700), at("near", 3, 700)], 700)).toBe("near");
});

test("someone's bubble is them, even over somebody else", () => {
  const bubbles = [{ paneId: "far", small: { x: 600, y: 420, w: 200, h: 40 }, open: null }];
  expect(look([at("far", 6, 900), at("near", 3, 700)], 700, { y: 440, bubbles })).toBe("far");
});

test("you can look around in an open bubble, but it doesn't keep you from anyone else", () => {
  const bubbles = [{ paneId: "a", small: { x: 650, y: 360, w: 100, h: 40 }, open: { x: 550, y: 280, w: 300, h: 120 } }];
  const seen = [at("a", 5, 700), at("b", 9, 840, 300)];
  expect(look(seen, 570, { y: 300, bubbles, held: "a" })).toBe("a");
  expect(look(seen, 570, { y: 300, bubbles })).toBeNull();
  expect(look(seen, 840, { y: 320, bubbles, held: "a" })).toBe("b");
});

test("an edge doesn't flicker", () => {
  const edge = 700 + (0.52 * FOCAL) / 5 + 15;
  expect(look([at("a", 5, 700)], edge)).toBeNull();
  expect(look([at("a", 5, 700)], edge, { held: "a" })).toBe("a");
});

test("a finger can still tap the floor beside someone", () => {
  expect(look([at("a", 4, 700)], 700 + 115, { slack: FINGERTIP })).toBe("a");
  expect(look([at("a", 4, 700)], 700 + 160, { slack: FINGERTIP })).toBeNull();
});

test("while you hold still, whoever opens stays open, however crowded it is", () => {
  let seed = 5;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 3000; round++) {
    const people = Array.from({ length: 1 + Math.floor(random() * 9) }, (_, i) => ({
      ...at(`p${i}`, 2 + random() * 12, random() * WIDTH, 250 + random() * 250),
      // Whoever is in another area has no bubble until you look at them.
      closed: random() < 0.8 ? { w: 90 + random() * 110, h: 27 + random() * 32 } : null,
      open: { w: 200 + random() * 90, h: 62 + random() * 70 },
    })).sort((a, b) => a.away - b.away);
    const point = { x: WIDTH / 2, y: HEIGHT / 2 };
    const next = (aimed: string | null) => {
      const shown = people.filter(({ closed, paneId }) => closed || paneId === aimed);
      const places = arrange(shown.map(({ x, y, closed, open, paneId }) => ({ x, y, small: closed, open: paneId === aimed ? open : null })), WIDTH);
      return whoIsMeant(people, shown.map(({ paneId }, i) => ({ paneId, small: places[i]!.small, open: paneId === aimed ? places[i]!.now : null })), point, HEIGHT, aimed);
    };
    let aimed: string | null = null;
    for (let i = 0; i < 4; i++) aimed = next(aimed);
    expect(next(aimed)).toBe(aimed);
  }
});
