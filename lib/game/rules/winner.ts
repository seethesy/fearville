import { role, type Game } from '../types.ts';
/** The side that has won with these players alive, or ''. */
export function winnerAmong(living: readonly { role?: string }[]) {
  if (!living.some((p) => role(p.role ?? '')?.team === 'demon')) return 'Good';
  return living.length <= 2 ? 'Evil' : '';
}
export function automaticWinner(g: Game) {
  return winnerAmong(g.players.filter((p) => p.alive));
}
