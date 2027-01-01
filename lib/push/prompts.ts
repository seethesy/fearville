// Which players a change of the table calls to their phones, and for what.
// Pure: what is said is fixed here, and nothing in it depends on a role, a
// team or a night choice.
import { eligibleVoters } from '../game/engine/shared.ts';
import type { Game } from '../game/types.ts';
import { turnPlayer } from '../rite/engine/night.ts';

export type Prompt = 'night' | 'vote' | 'turn';

/** What the phone shows. The player's lock screen is public: no names. */
export const PROMPT_TEXT: Record<
  Prompt | 'invite',
  { title: string; body: string }
> = {
  night: { title: 'Night has fallen', body: 'Your table is waiting for you.' },
  vote: { title: 'A vote is open', body: 'Cast your vote at the table.' },
  turn: { title: 'It is your turn', body: 'Your table is waiting for you.' },
  invite: {
    title: 'You have an invitation',
    body: 'A friend invited you to a table.',
  },
};

/**
 * The players this change calls, one reason each. Empty for most changes.
 *
 * At nightfall everyone at the table gets the same words, the dead and those
 * with nothing to do included: a phone that lights up must not say who acts
 * tonight. For the same reason nothing later in the night sends another,
 * except a puzzle turn without a clock, which a role plays no part in.
 */
export function newPrompts(before: Game, after: Game): Map<string, Prompt> {
  const prompts = new Map<string, Prompt>();
  // One person plays every seat of a Sandbox.
  if (after.sandbox || after.phase === 'lobby' || after.phase === 'ended')
    return prompts;
  for (const player of turnHolders(after))
    if (!turnHolders(before).includes(player)) prompts.set(player, 'turn');
  if (votingOn(after) && votingOn(after) !== votingOn(before))
    for (const { id } of eligibleVoters(after)) prompts.set(id, 'vote');
  // A Storyteller's undo can lead back into the same night.
  if (
    after.phase === 'night' &&
    (before.phase === 'lobby' || after.night > before.night)
  )
    for (const { id, departed } of after.players)
      if (!departed) prompts.set(id, 'night');
  return prompts;
}

const votingOn = (g: Game) => (g.phase === 'voting' ? g.active?.id : undefined);

/** Whose turn it is: the nominee who answers the nomination, and the member
 * whose turn a Night Rite puzzle waits for. */
function turnHolders(g: Game): string[] {
  if (g.phase === 'defense') return g.active ? [g.active.target] : [];
  if (g.phase !== 'night' || !g.rite) return [];
  return g.rite.squads.flatMap(({ state, completeNight }) => {
    const turn =
      state.type === 'board' || state.type === 'lab' ? state.turn : undefined;
    // A turn with a clock lasts five seconds: over before the phone rings. A
    // turn that comes round again calls nobody twice.
    if (!turn || completeNight || turn.deadline > 0) return [];
    const player = turnPlayer(turn);
    return player && !turn.snapshots[player] ? [player] : [];
  });
}
