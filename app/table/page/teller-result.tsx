'use client';
import { useState } from 'react';
import type { GameView } from '@/lib/game/view';
import { type TableContext } from './display.tsx';
import {
  useVoteResult,
  VoteResult,
  type VoteResultHold,
} from './vote-result.tsx';

/**
 * The vote the Storyteller has just closed: read out as on every other
 * device, then kept on their page until they go on. A new nomination, or the
 * phase moving on, puts it away.
 */
export function useTellerResult(game: GameView) {
  const reading = useVoteResult(game);
  const voting = game.phase === 'voting' ? (game.active?.id ?? '') : '';
  const last = game.ballots.at(-1);
  // Kept only when this device was showing the vote as it closed, so a
  // reload opens on today's page.
  const [seen, setSeen] = useState({ voting, kept: '', phase: '' });
  if (seen.voting !== voting)
    setSeen({
      voting,
      kept: !game.active && last && last.id === seen.voting ? last.id : '',
      phase: game.phase,
    });
  else if (seen.kept && (game.active || game.phase !== seen.phase))
    setSeen({ ...seen, kept: '' });
  if (!last || game.active || seen.kept !== last.id) return null;
  const voters = game.players
    .filter((p) => last.eligible.includes(p.id))
    .map((p) => p.id);
  const hold: VoteResultHold = reading ?? {
    ballot: last,
    voters,
    shown: voters.length,
    landed: true,
    instant: true,
    skip: () => {},
  };
  return {
    hold,
    dismiss: () => {
      reading?.skip();
      setSeen({ ...seen, kept: '' });
    },
  };
}

/** The closed vote's panel. Who leads stands in the list under it. */
export function TellerResult({
  hold,
  game,
  name,
}: { hold: VoteResultHold } & Pick<TableContext, 'game' | 'name'>) {
  return (
    <section className="panel teller-result">
      <VoteResult hold={hold} name={name} me={game.me} />
    </section>
  );
}
