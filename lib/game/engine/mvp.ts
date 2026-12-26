// The MVP votes on a finished game: one for a player, three for the
// Storyteller. A vote can move or be taken back until the next game starts.
import { recapOf, openVote } from '../lobby.ts';
import type { Actor, Command, Game } from '../types.ts';
import { clean, requireThat } from './shared.ts';

/** How many different players a voter may choose. */
export const mvpLimit = (host: boolean) => (host ? 3 : 1);

/** "Ada, Bea or Cal". */
function either(names: string[]) {
  return names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`;
}

/**
 * Gives `player` a vote, or with `withdraw` takes it back. Both end the same
 * however often they arrive, so a repeated request changes nothing. A
 * player's vote for somebody else moves; the Storyteller, who has three,
 * takes one back first.
 */
export function castMvpVote(g: Game, actor: Actor, c: Command, now: number) {
  const current = g.phase === 'ended' ? recapOf(g, now) : null;
  const recap =
    current?.id === c.recap ? current : g.recaps?.find((r) => r.id === c.recap);
  requireThat(recap, 'Choose a completed session.');
  requireThat(
    openVote(g, now) === recap.id,
    'The next game has started, so votes for this one are closed.',
  );
  requireThat(
    actor.host || recap.players.some((p) => p.id === actor.id),
    'Only participants can vote.',
  );
  const target = clean(c.player);
  requireThat(
    recap.players.some((p) => p.id === target),
    'Choose a player from this session.',
  );
  requireThat(
    actor.host || target !== actor.id,
    'You cannot vote for yourself.',
  );
  const votes = current === recap ? (g.mvpVotes ??= {}) : (recap.votes ??= {});
  const key = actor.host ? 'host' : actor.id;
  const picks = votes[key] ?? [];
  if (c.withdraw === true) {
    const left = picks.filter((id) => id !== target);
    if (left.length) votes[key] = left;
    else delete votes[key];
    return 'MVP vote taken back.';
  }
  if (picks.includes(target)) return 'MVP vote saved.';
  if (!actor.host) votes[key] = [target];
  else {
    requireThat(
      picks.length < mvpLimit(true),
      `You have given all three votes. Take one back first: ${either(
        picks.map((id) => recap.players.find((p) => p.id === id)?.name ?? id),
      )}.`,
    );
    votes[key] = [...picks, target];
  }
  return 'MVP vote saved.';
}
