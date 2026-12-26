import type { GameView } from '@/lib/game/view';
import { ballotTally } from './tally.ts';

type DoomedGame = Pick<
  GameView,
  'phase' | 'active' | 'ballots' | 'players' | 'code'
> &
  Partial<Pick<GameView, 'noExecution' | 'execution'>>;

/**
 * Who would be executed as things stand, or '': the one player with the most
 * Yes votes among those with enough, and nobody while two are tied. The live
 * vote counts the Yes votes everyone can see; a closed vote counts what was
 * published for it, so if the two differ the plank follows the published
 * count and says nothing about why. `counting` is a closed vote whose result
 * this device has not read out yet: it still counts as the live one. Nobody
 * is doomed any more once the table was told that no one is executed, or
 * somebody else was.
 */
export function doomedPlayer(
  game: DoomedGame,
  counting?: GameView['ballots'][number],
) {
  if (!['nomination', 'defense', 'voting', 'dayReview'].includes(game.phase))
    return '';
  if (game.noExecution) return '';
  const live = counting ?? (game.phase === 'voting' ? game.active : null);
  const counts = game.ballots
    .filter((ballot) => ballot.id !== live?.id)
    .map(({ target, count = 0, threshold }) => ({ target, count, threshold }));
  if (live)
    counts.push({
      target: live.target,
      count: ballotTally(live).yes,
      threshold: live.threshold,
    });
  const enough = counts.filter((c) => c.count >= c.threshold);
  const most = Math.max(0, ...enough.map((c) => c.count));
  const top = enough.filter((c) => c.count === most);
  if (top.length !== 1) return '';
  if (game.execution && game.execution !== top[0].target) return '';
  // An executed player's picture is gray instead.
  const player = game.players.find((p) => p.id === top[0].target);
  return player?.publicAlive ? player.id : '';
}
