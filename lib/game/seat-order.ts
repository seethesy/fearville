// The lobby's seat order. Players claim and leave their own seats; the
// Storyteller can move a player to another seat, and the others shift so the
// seats stay numbered 1 to n with no empty seat between them. A player
// without a seat (seat 0) stays out of the order until they sit.

type Seated = { seat: number };

/** Seated players in seat order, then the players without a seat. */
export function seatOrder<P extends Seated>(players: readonly P[]) {
  return {
    seated: players.filter((p) => p.seat > 0).sort((a, b) => a.seat - b.seat),
    waiting: players.filter((p) => !(p.seat > 0)),
  };
}

/** Numbers the seated players 1 to n in their current order. */
export function renumberSeats(players: readonly Seated[]) {
  seatOrder(players).seated.forEach((p, i) => (p.seat = i + 1));
}

/**
 * The seats a move can put `player` in: 1 to the number of seated players,
 * one more when the player has no seat yet and sits down.
 */
export function seatsForMove<P extends Seated>(
  players: readonly P[],
  player: P,
) {
  return players.filter((p) => p !== player && p.seat > 0).length + 1;
}

/**
 * Seats `player` in `seat` of the seat order. The players between their old
 * and new seat shift by one, and every seated player is renumbered 1 to n,
 * so nobody else changes places relative to each other. Players without a
 * seat stay without one.
 */
export function moveToSeat<P extends Seated>(
  players: readonly P[],
  player: P,
  seat: number,
) {
  const order = seatOrder(players).seated.filter((p) => p !== player);
  order.splice(seat - 1, 0, player);
  order.forEach((p, i) => (p.seat = i + 1));
}

/** "Ann", "Ann and Ben", "Ann, Ben and Cal". */
function nameList(names: readonly string[]) {
  return names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/**
 * Why the game cannot start while players have no seat, naming them; empty
 * when everyone is seated.
 */
export function unseatedText(players: readonly (Seated & { name: string })[]) {
  const waiting = seatOrder(players).waiting.map((p) => p.name);
  if (!waiting.length) return '';
  return `${nameList(waiting)} ${waiting.length === 1 ? 'has' : 'have'} no seat yet. Everyone needs a seat before roles are dealt.`;
}

/** The seated count: "12 seated", or "10 of 12 seated" while some wait. */
export function seatedText(players: readonly Seated[]) {
  const { seated } = seatOrder(players);
  return seated.length === players.length
    ? `${players.length} seated`
    : `${seated.length} of ${players.length} seated`;
}
