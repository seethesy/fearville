'use client';
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { StorytellerVote } from '@/components/storyteller-vote';
import { Sheet } from '@/components/ui/sheet';
import type { Control } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { type TableContext } from './display.tsx';
import { doomedPlayer } from './doomed.ts';
import { NomineePicture } from './nominee-picture.tsx';
import { controlValues } from './pending.ts';
import { ANSWERED, leaderText, swayText } from './teller-text.ts';

type Ballot = GameView['ballots'][number];

/**
 * One closed vote's answers. The latest can still be corrected, until the
 * next nomination or the end of the day.
 */
export function BallotAnswers({
  game,
  ballot,
  name,
  refresh,
}: Pick<TableContext, 'game' | 'name' | 'refresh'> & { ballot: Ballot }) {
  return (
    <div className="ballot-answers">
      {ballot.sway && (
        <p className="teller-sway">{swayText(ballot.sway, name)}</p>
      )}
      <ul>
        {game.players
          .filter((p) => ballot.eligible.includes(p.id))
          .map((p) => {
            const vote = ballot.votes[p.id] ?? null;
            return (
              <li key={p.id}>
                <span>{p.name}</span>
                {ballot.correctable ? (
                  <StorytellerVote
                    compact
                    completed
                    player={p.id}
                    name={p.name}
                    ballot={ballot.id}
                    vote={vote}
                    version={game.version}
                    refresh={refresh}
                  />
                ) : (
                  <span data-answer={String(vote)}>{ANSWERED.get(vote)}</span>
                )}
              </li>
            );
          })}
      </ul>
    </div>
  );
}

/**
 * Today's votes so far: who was nominated and by whom, with their Yes votes
 * and the Doomed plank, then who leads. A row opens to its answers.
 */
export function DayNominations({
  game,
  name,
  refresh,
}: Pick<TableContext, 'game' | 'name' | 'refresh'>) {
  if (!game.ballots.length) return null;
  const doomed = doomedPlayer(game);
  return (
    <section className="panel day-nominations" aria-label="Today’s votes">
      <h2>Today’s votes</h2>
      <ul>
        {game.ballots.map((b) => (
          <li key={b.id}>
            <details>
              <summary>
                <NomineePicture game={game} id={b.target} doomed={doomed} />
                <span className="day-nomination-name">
                  <strong>{name(b.target)}</strong>
                  <small>by {name(b.by)}</small>
                </span>
                {/* oxlint-disable-next-line next/no-img-element -- Local drawn art. */}
                <img
                  src={
                    (b.count ?? 0) >= b.threshold
                      ? '/marks/lantern-lit.svg'
                      : '/marks/lantern.svg'
                  }
                  alt=""
                />
                <b className="figure">
                  {b.count}
                  <span className="sr-only"> Yes</span>
                </b>
                <ChevronDown aria-hidden="true" />
              </summary>
              <BallotAnswers {...{ game, name, refresh }} ballot={b} />
            </details>
          </li>
        ))}
      </ul>
      {!game.ruling?.ruled && <p className="day-leader">{leaderText(game)}</p>}
    </section>
  );
}

/**
 * Takes the open nomination back, after a question: both players get their
 * nomination back and the table returns to nominations.
 */
export function WithdrawNomination({
  control,
  submit,
  controlPending,
  socket,
}: { control: Control } & Pick<
  TableContext,
  'submit' | 'controlPending' | 'socket'
>) {
  const [asking, setAsking] = useState(false);
  const busy = !socket.connected || controlPending(control) !== 'idle';
  return (
    <>
      <button
        type="button"
        className="secondary full"
        disabled={busy}
        onClick={() => setAsking(true)}
      >
        {control.title}
      </button>
      <Sheet
        open={asking}
        onOpenChange={setAsking}
        title="Withdraw this nomination?"
        footer={
          <div className="teller-pair">
            <button
              type="button"
              className="secondary"
              onClick={() => setAsking(false)}
            >
              Keep it
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => {
                setAsking(false);
                void submit(control, controlValues(control));
              }}
            >
              Withdraw
            </button>
          </div>
        }
      >
        <p>{control.description}</p>
      </Sheet>
    </>
  );
}
