import type { GameView } from '@/lib/game/view';

/** What the game wants while a puzzle covers it, and the button that leads
 * there. */
export type PuzzleNotice = {
  kind: 'ended' | 'night' | 'review' | 'vote';
  text: string;
  action: string;
};

type Game = Pick<GameView, 'host' | 'phase' | 'me'> & {
  players: readonly { id: string; name: string }[];
  active: { target: string; myVoteSubmitted: boolean } | null;
  nightConfirmation?: { choice?: unknown } | null;
};

/**
 * The one line over an open table puzzle: the end of the game, the viewer's
 * own night choice, a player's choice for the Storyteller to confirm, or the
 * open vote until the viewer has answered it. `waiting` is the viewer's own
 * night choice, open and not sent (useTonight).
 */
export function puzzleNotice(
  game: Game,
  waiting: boolean,
): PuzzleNotice | null {
  if (game.phase === 'ended')
    return { kind: 'ended', text: 'The game is over.', action: 'See who won' };
  if (waiting)
    return {
      kind: 'night',
      text: 'Your night choice is waiting.',
      action: 'Go to Tonight',
    };
  if (game.host && game.phase === 'night' && game.nightConfirmation?.choice)
    return {
      kind: 'review',
      text: 'A night choice is waiting for you.',
      action: 'Review choice',
    };
  const { active } = game;
  if (game.phase !== 'voting' || !active) return null;
  if (!game.host && active.myVoteSubmitted) return null;
  const name =
    active.target === game.me
      ? 'you'
      : game.players.find((p) => p.id === active.target)?.name;
  return {
    kind: 'vote',
    text: name ? `The vote on ${name} is open.` : 'The vote is open.',
    action: 'Go to vote',
  };
}
