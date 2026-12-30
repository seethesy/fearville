// Whether a table's game counts for Elo: the choice its Storyteller, or the
// organizer of a table the AI Storyteller runs, makes in the lobby, and what
// the game that follows was started with. The admin's `ai.rated` switch
// (`needsAi` here) leaves rated games to the AI Storyteller.
import { requireThat } from '../http/response.ts';
import type { Command, Game } from './types.ts';
import type { GameView } from './view.ts';

/** Why a game a person runs cannot be rated while the admin's switch is on. */
export const RATED_NEEDS_AI = 'Rated games need the AI Storyteller.';

/**
 * Whether the next game at this table is to be rated. Every table's is until
 * somebody turns it off, which `unrated` alone says: `ranked` of a table in
 * the lobby is only what an earlier game left there. A Sandbox game never is.
 */
export const ratedChoice = (g: Pick<Game, 'unrated' | 'sandbox'>) =>
  !g.unrated && !g.sandbox;

/** What the game now starting is: settled here and kept until it is over. */
export const startsRated = (g: Game, needsAi: boolean) =>
  ratedChoice(g) && (!!g.automatic || !needsAi);

/** What a view says: the choice in the lobby, then the game's own value. */
export const shownRated = (g: Game) =>
  g.phase === 'lobby' ? ratedChoice(g) : !!g.ranked;

/** What a page shows of a view: no rated game waits where none may start. */
export const pageRated = (
  view: Pick<GameView, 'phase' | 'ranked' | 'storyteller'>,
  needsAi: boolean,
) => view.ranked && (view.phase !== 'lobby' || !!view.storyteller || !needsAi);

/**
 * The Rated switch, in the lobby only. It is `theirs` for the Storyteller and
 * for the organizer of a table the AI Storyteller runs. The table object has
 * checked the admin's switch.
 */
export function chooseRated(g: Game, theirs: boolean, c: Command): string {
  requireThat(
    theirs,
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
