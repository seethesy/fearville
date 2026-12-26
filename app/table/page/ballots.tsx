'use client';
import { StorytellerVote } from '@/components/storyteller-vote';
import { type TableContext } from './display.tsx';
import { doomedPlayer } from './doomed.ts';
import { NomineePicture } from './nominee-picture.tsx';

/**
 * Today's finished votes: each nominee's yes count, the submitted votes
 * behind it and who leads, with the Doomed plank on their picture. The
 * Storyteller corrects the latest one here.
 */
export function DayBallots({
  game,
  name,
  refresh,
}: Pick<TableContext, 'game' | 'name' | 'refresh'>) {
  if (!game.ballots.length) return null;
  const doomed = doomedPlayer(game);
  return (
    <div className="ballots">
      {game.ballots.map((b) => (
        <div key={b.id}>
          <span className="ballot-nominee">
            <NomineePicture game={game} id={b.target} doomed={doomed} />
            {name(b.target)}
          </span>
          <strong>
            {b.count} <small>yes</small>
          </strong>
          <details className="ballot-vote-details">
            <summary>View submitted votes</summary>
            <p className="muted">
              Character rules may affect the counted total. Unanswered votes are
              recorded as abstentions when voting closes.
            </p>
            {b.correctable && (
              <p className="hint">
                Storyteller: change a vote below before the next nomination.
                Totals update immediately.
              </p>
            )}
            {Object.entries(b.votes).map(([id, yes]) => (
              <div className="ballot-vote-row" key={id}>
                <span>{name(id)}:</span>{' '}
                <span>
                  {id === b.target
                    ? 'Nominee · not counted'
                    : yes === null
                      ? 'Abstained'
                      : yes
                        ? 'Yes'
                        : 'No'}
                </span>
                {b.correctable && b.eligible.includes(id) && (
                  <StorytellerVote
                    player={id}
                    name={name(id)}
                    ballot={b.id}
                    vote={yes}
                    version={game.version}
                    completed={true}
                    refresh={refresh}
                  />
                )}
              </div>
            ))}
          </details>
        </div>
      ))}
      <p>
        {game.leader.tied
          ? 'Tied for the lead · no execution'
          : game.leader.target
            ? game.leader.name + ' leads the vote'
            : 'No qualifying nominee'}
      </p>
    </div>
  );
}
