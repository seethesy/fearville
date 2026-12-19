import type { CSSProperties } from 'react';

// The player lobby's seating circle: how many seats it shows, who sits
// where, and where each seat stands on the ring.

/**
 * The circle shows at least five seats and never fewer than the players who
 * joined or the highest seat taken; a table with a fixed size shows exactly
 * `fixed` seats. Seated players come in seat order; the rest are still
 * choosing a seat.
 */
export function lobbySeats<P extends { seat: number }>(
  players: P[],
  fixed?: number,
) {
  return {
    count: fixed ?? Math.max(5, players.length, ...players.map((p) => p.seat)),
    seated: players.filter((p) => p.seat).sort((a, b) => a.seat - b.seat),
    waiting: players.filter((p) => !p.seat),
  };
}

/**
 * Where a seat stands, as the cosine and sine of its angle: seat 1 at the
 * top, then clockwise. The stylesheet turns them into a place on the ring.
 */
export function seatPoint(index: number, count: number) {
  const angle = (2 * Math.PI * index) / count - Math.PI / 2;
  return {
    '--x': Number(Math.cos(angle).toFixed(4)),
    '--y': Number(Math.sin(angle).toFixed(4)),
  } as CSSProperties;
}
