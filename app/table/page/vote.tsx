'use client';
import { Check, Clock, Minus, X } from 'lucide-react';
import { StorytellerVote } from '@/components/storyteller-vote';
import { type TableContext } from './display.tsx';
import {
  ballotTally,
  neededText,
  votesToExecute,
  type VoteAnswer,
} from './tally.ts';

const ANSWERS: [VoteAnswer, string, typeof Check][] = [
  ['yes', 'Yes', Check],
  ['no', 'No', X],
  ['abstain', 'Abstained', Minus],
  ['waiting', 'Waiting', Clock],
];

/**
 * The Storyteller's vote grid: a count bar that stays in view while the
 * list scrolls, then one row per player with a Y, N, A control for each
 * eligible voter.
 */
export function StorytellerBallot({
  game,
  refresh,
}: Pick<TableContext, 'game' | 'refresh'>) {
  const active = game.active!;
  const tally = ballotTally(active);
  return (
    <section className="storyteller-ballot" aria-label="Live votes">
      <div className="vote-count-bar">
        {ANSWERS.map(([answer, label, Icon]) =>
          answer === 'abstain' && !tally.groups.abstain.length ? null : (
            <span className="vote-count-chip" data-answer={answer} key={answer}>
              <Icon aria-hidden="true" />
              {label} <b className="figure">{tally.groups[answer].length}</b>
            </span>
          ),
        )}
        <span className="vote-count-chip vote-count-needed">
          {votesToExecute(tally.threshold)} · {neededText(tally.needed)}
        </span>
      </div>
      <ul className="vote-grid">
        {game.players.map((p) => (
          <li className="vote-grid-row" key={p.id}>
            <span className="vote-grid-name">
              {p.name}
              {!p.alive && <small>Dead</small>}
            </span>
            {p.id === active.target ? (
              <span className="vote-grid-status">Nominee</span>
            ) : !active.eligible.includes(p.id) ? (
              <span className="vote-grid-status">Not voting</span>
            ) : (
              <StorytellerVote
                compact
                player={p.id}
                name={p.name}
                ballot={active.id}
                vote={active.votes[p.id]}
                version={game.version}
                completed={false}
                refresh={refresh}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
