'use client';
import { useState } from 'react';
import { Check, Clock, LoaderCircle, Minus, X } from 'lucide-react';
import { StorytellerVote } from '@/components/storyteller-vote';
import { useTableOnline } from '@/hooks/use-table-actions';
import type { Control } from '@/lib/game/types';
import { type TableContext } from './display.tsx';
import { controlValues } from './pending.ts';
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

/** The yes count against the votes needed, in words and as a meter. */
function VoteMeter({ yes, threshold, needed, scale }: TallyNumbers) {
  return (
    <section className="vote-tally" aria-label="Vote count">
      <p className="vote-count">
        <span>
          <strong>{yes}</strong> yes
        </span>
        <span className="vote-needed">
          {votesToExecute(threshold)} · {neededText(needed)}
        </span>
      </p>
      <div className="vote-meter" aria-hidden="true">
        <span
          className="vote-meter-fill"
          style={{ width: `${(Math.min(yes, scale) / scale) * 100}%` }}
        />
        <span
          className="vote-meter-mark"
          style={{ left: `${(threshold / scale) * 100}%` }}
        />
      </div>
    </section>
  );
}
type TallyNumbers = Pick<
  ReturnType<typeof ballotTally>,
  'yes' | 'threshold' | 'needed' | 'scale'
>;

/**
 * A player's vote on the nominee: the count against the votes needed, their
 * own Yes, No and Abstain, then everyone eligible grouped by answer. A tap
 * casts the vote; the player can change it until voting closes.
 */
export function PlayerVote({
  game,
  name,
  vote,
  submit,
  controlPending,
}: Pick<TableContext, 'game' | 'name' | 'submit' | 'controlPending'> & {
  vote: Control | undefined;
}) {
  const online = useTableOnline();
  const [tapped, setTapped] = useState('');
  const active = game.active!;
  const tally = ballotTally(active);
  const pending = vote ? controlPending(vote) : 'idle';
  const mine = active.myVoteSubmitted ? String(active.myVote) : '';
  const choice = (value: string, label: string, className: string) => {
    const sending = pending === 'sending' && tapped === value;
    const Icon = value === 'true' ? Check : value === 'false' ? X : Minus;
    return (
      <button
        type="button"
        className={className + (sending ? ' action-pending' : '')}
        aria-pressed={mine === value}
        aria-busy={sending || undefined}
        disabled={!online || pending !== 'idle'}
        onClick={() => {
          if (!vote) return;
          setTapped(value);
          void submit(vote, {
            ...controlValues(vote),
            yes: value,
            ballot: active.id,
          });
        }}
      >
        {sending ? (
          <LoaderCircle className="action-spinner" aria-hidden="true" />
        ) : (
          <Icon
            aria-hidden="true"
            className={
              tapped === value && mine === value ? 'tap-confirm' : undefined
            }
          />
        )}
        {label}
      </button>
    );
  };
  return (
    <div className="player-vote">
      <VoteMeter {...tally} />
      {vote ? (
        <>
          <p key={mine} className={'vote-mine' + (tapped ? ' tap-note' : '')}>
            {!active.myVoteSubmitted
              ? 'You have not voted yet.'
              : active.myVote === null
                ? 'Your vote: Abstain'
                : active.myVote
                  ? 'Your vote: Yes'
                  : 'Your vote: No'}
          </p>
          <div className="confirmation-actions vote-buttons">
            {choice('false', 'No', 'confirmation-no')}
            {choice('true', 'Yes', 'confirmation-yes')}
          </div>
          {choice('null', 'Abstain', 'secondary vote-abstain')}
          <p className="hint">
            Votes are public. You can change yours until voting closes.
          </p>
        </>
      ) : (
        <p className="vote-mine">You do not vote on this nomination.</p>
      )}
      <section className="vote-groups" aria-label="Live votes">
        {ANSWERS.map(([answer, label, Icon]) =>
          tally.groups[answer].length ? (
            <div className="vote-group" key={answer} data-answer={answer}>
              <p className="vote-group-label">
                <Icon aria-hidden="true" />
                {label} · {tally.groups[answer].length}
              </p>
              <ul>
                {tally.groups[answer].map((id) => (
                  <li key={id}>{id === game.me ? 'You' : name(id)}</li>
                ))}
              </ul>
            </div>
          ) : null,
        )}
      </section>
    </div>
  );
}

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
