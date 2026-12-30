// Whether a table's game counts for Elo: the choice its Storyteller makes in
// the lobby, and what the game that follows was started with.
import { requireThat } from '../http/response.ts';
import type { Actor, Command, Game } from './types.ts';

/**
 * Whether the next game at this table is to be rated. Every table's is until
 * somebody turns it off, which `unrated` alone says: `ranked` of a table in
 * the lobby is only what an earlier game left there. A Sandbox game never is.
 */
export const ratedChoice = (g: Pick<Game, 'unrated' | 'sandbox'>) =>
  !g.unrated && !g.sandbox;

/** What every page shows: the choice in the lobby, then the game's own value. */
export const shownRated = (g: Game) =>
  g.phase === 'lobby' ? ratedChoice(g) && !g.automatic : !!g.ranked;

/** The Storyteller's Rated switch, in the lobby only. */
export function chooseRated(g: Game, actor: Actor, c: Command): string {
  requireThat(
    actor.host,
    'Only the Storyteller can choose whether the game is rated.',
  );
  requireThat(
    g.phase === 'lobby',
    'Whether the game is rated is settled once it starts.',
  );
  requireThat(typeof c.ranked === 'boolean', 'Choose rated or not rated.');
  requireThat(!g.sandbox || !c.ranked, 'Sandbox games are never rated.');
  if (c.ranked) delete g.unrated;
  else g.unrated = true;
  return c.ranked
    ? 'The game is set to rated.'
    : 'The game is set to not rated.';
}
