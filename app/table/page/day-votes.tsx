'use client';
// Today's finished votes for a player, the latest first: each nominee's total
// against the number needed, the plank on the one who would be executed and,
// one tap away, how everyone voted.
import { ChevronDown } from 'lucide-react';
import type { GameView } from '@/lib/game/view';
import { type TableContext } from './display.tsx';
import { NomineePicture } from './nominee-picture.tsx';
import { calledBy } from './stage.tsx';

/** Where the day's votes stand, in one sentence. */
export function standingText(
  { leader }: Pick<GameView, 'leader'>,
  who: (id: string) => string,
) {
  if (leader.tied) return 'The vote is tied. No one would be executed.';
  if (!leader.target) return 'No one has enough votes to be executed.';
  const name = who(leader.target);
  return `${name === 'You' ? 'You have' : `${name} has`} the most votes.`;
}

export function DayVotes({
  game,
  name,
  doomed,
  standing = true,
}: Pick<TableContext, 'game' | 'name'> & {
  doomed: string;
  /** Ends with where the votes stand; off where the page says it already. */
  standing?: boolean;
}) {
  if (!game.ballots.length) return null;
  const who = (id: string) => calledBy({ game, name }, id);
  return (
    <section className="panel day-votes" aria-label="Today’s votes">
      {game.ballots.toReversed().map((b) => (
        <details key={b.id} className="day-vote">
          <summary>
            <NomineePicture game={game} id={b.target} doomed={doomed} />
            <span className="day-vote-name">
              <strong>{who(b.target)}</strong>
              <small>Nominated by {who(b.by)}</small>
            </span>
            <span className="day-vote-total">
              <b className="figure">{b.count}</b> yes
              <small>{b.threshold} needed</small>
            </span>
            <ChevronDown className="day-vote-open" aria-hidden="true" />
          </summary>
          <ul>
            {Object.entries(b.votes)
              .filter(([id]) => id !== b.target)
              .map(([id, yes]) => (
                <li key={id}>
                  <span>{who(id)}</span>
                  <strong>
                    {yes === null ? 'Abstained' : yes ? 'Yes' : 'No'}
                  </strong>
                </li>
              ))}
          </ul>
          <p className="muted">
            Character rules may affect the counted total. Anyone who did not
            answer abstained.
          </p>
        </details>
      ))}
      {standing && <p>{standingText(game, who)}</p>}
    </section>
  );
}
