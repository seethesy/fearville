// The player lobby's ring: how many seats it shows and who sits where.

/**
 * The ring shows at least five seats and never fewer than the players who
 * joined or the highest seat taken. Seated players come in seat order; the
 * rest are still choosing a seat.
 */
export function lobbySeats<P extends { seat: number }>(players: P[]) {
  return {
    count: Math.max(5, players.length, ...players.map((p) => p.seat)),
    seated: players.filter((p) => p.seat).sort((a, b) => a.seat - b.seat),
    waiting: players.filter((p) => !p.seat),
  };
}
