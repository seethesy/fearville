import { role, type Game } from '../types.ts';
export function automaticWinner(g: Game) {
  const alive = g.players.filter((p) => p.alive);
  if (!alive.some((p) => role(p.role)?.team === 'demon')) return 'Good';
  return alive.length <= 2 ? 'Evil' : '';
}
