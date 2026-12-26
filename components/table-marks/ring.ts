// Where the seats of a ring stand (seat-ring.tsx). Pure, so a test can check
// that no two seats of any count overlap.

export type Spot = {
  /** From the left edge to the right edge of the ring, 0 to 1. */
  x: number;
  /** From the top edge to the bottom edge of the ring, 0 to 1. */
  y: number;
};

export type Ring = {
  /** One seat's box, in px: at least a 44px tap target. */
  seat: { width: number; height: number };
  /** The size of the picture in it, in px: larger at a small table. */
  picture: number;
  /** The ring's height in px. */
  height: number;
  /** Seat 1 at the front (the bottom), then clockwise. */
  spots: Spot[];
};

/** The most seats that still have room for names under their pictures. */
export const NAMED_SEATS = 12;

/** The ring on the narrowest phone; a wider one only spreads the seats. */
const WIDTH = 288;
const LOWEST = 250;
const POINTS = 720;

/** How far apart two points are, in seats: 1 is where two boxes touch. */
const apart = (a: Spot, b: Spot, across: number, down: number) =>
  Math.max(Math.abs(a.x - b.x) * across, Math.abs(a.y - b.y) * down);

/**
 * Steps `count` times around the oval, each time to the first point `gap`
 * seats away. Returns the seats, and how much of the oval was walked.
 */
function walk(oval: Spot[], count: number, gap: number, box: [number, number]) {
  const spots = [oval[0]];
  let at = 0;
  for (let i = 1; i <= count; i += 1) {
    const from = oval[at % POINTS];
    const start = at;
    do at += 1;
    while (
      at - start < POINTS / 2 &&
      apart(from, oval[at % POINTS], ...box) < gap
    );
    if (i < count) spots.push(oval[at % POINTS]);
  }
  return { spots, turns: at / POINTS };
}

/**
 * The seats of a table of `count`, evenly around an oval. The oval grows
 * taller until every seat has its own box.
 */
export function seatRing(count: number): Ring {
  const known = rings.get(count) ?? layOut(count);
  rings.set(count, known);
  return known;
}
const rings = new Map<number, Ring>();

/** A picture with its name under it, or with its number on it. */
const boxOf = (count: number) => {
  if (count > NAMED_SEATS)
    return { picture: 46, seat: { width: 46, height: 48 } };
  const picture = count <= 6 ? 62 : count <= 8 ? 54 : 46;
  return { picture, seat: { width: picture + 16, height: picture + 24 } };
};

function layOut(count: number): Ring {
  const { seat, picture } = boxOf(count);
  const oval = Array.from({ length: POINTS }, (_, i): Spot => {
    const angle = Math.PI / 2 + (i / POINTS) * 2 * Math.PI;
    return { x: 0.5 + Math.cos(angle) / 2, y: 0.5 + Math.sin(angle) / 2 };
  });
  for (let height = LOWEST; ; height += 6) {
    const box: [number, number] = [
      (WIDTH - seat.width) / seat.width,
      (height - seat.height) / seat.height,
    ];
    // The widest gap that still brings every seat onto one turn.
    let low = 0;
    let high = Math.max(...box);
    for (let i = 0; i < 14; i += 1) {
      const gap = (low + high) / 2;
      if (walk(oval, count, gap, box).turns > 1) high = gap;
      else low = gap;
    }
    if (low >= 1.02)
      return {
        seat,
        picture,
        height,
        spots: walk(oval, count, low, box).spots,
      };
  }
}
