// At a small table the Horror's first visit is on Night 2, so that the town
// has a day to talk before anybody can die.
import type { Game, Player } from '../types.ts';
import { team } from '../rules/shared.ts';

export const SMALL_TABLE = 7;

/** Whether the Horror stays in tonight. What counts is how many started the
 * game: nobody who dies or leaves changes it, and a table saved before that
 * was kept goes on as it began. */
export function horrorWaits(g: Game) {
  const started = g.hms?.startPlayers;
  return g.night === 1 && started !== undefined && started <= SMALL_TABLE;
}

/** Why nothing is asked of the Horror: to them, or to the Storyteller. */
export function horrorWaitNote(g: Game, p: Player | null): string {
  if (g.phase !== 'night' || !horrorWaits(g)) return '';
  if (!p)
    return `With ${SMALL_TABLE} or fewer players, the Horror’s first visit is on Night 2.`;
  return p.alive && team(p.role) === 'demon'
    ? `With ${SMALL_TABLE} or fewer players, your first visit is on Night 2.`
    : '';
}
