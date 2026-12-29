'use client';
/* oxlint-disable next/no-img-element, jsx-a11y/prefer-tag-over-role -- Local drawn art; the buttons are a named group. */
// A player's vote: the lanterns, three buttons and everyone's answer, then
// the same page while the closed vote is counted.
import { useState } from 'react';
import { LoaderCircle, Minus } from 'lucide-react';
import { PlayerAvatar } from '@/components/player-avatar';
import { Sheet } from '@/components/ui/sheet';
import { useTableOnline } from '@/hooks/use-table-actions';
import type { Control } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { type TableContext } from './display.tsx';
import { controlValues } from './pending.ts';
import { calledBy, StageLanterns } from './stage.tsx';
import {
  ballotTally,
  countSoFar,
  neededText,
  voteAnswer,
  voteVerdict,
  type VoteAnswer,
} from './tally.ts';
import type { VoteResultHold } from './vote-result.tsx';

const WORDS: Record<VoteAnswer, string> = {
  yes: 'Yes',
  no: 'No',
  abstain: 'Abstained',
  waiting: 'Thinking',
};

/** Everyone who votes, by picture and answer. */
function Voters({
  game,
  name,
  voters,
  votes,
  shown = voters.length,
}: Pick<TableContext, 'game' | 'name'> & {
  voters: string[];
  votes: Record<string, boolean | null>;
  /** How many answers are out; the rest still wait to be counted. */
  shown?: number;
}) {
  return (
    <ul className="voters" aria-label="Votes">
      {voters.map((id, i) => {
        const player = game.players.find((p) => p.id === id);
        const answer = voteAnswer(votes, id);
        const out = i < shown;
        return (
          <li
            key={id}
            data-answer={out ? answer : 'waiting'}
            data-shown={out || undefined}
          >
            <PlayerAvatar
              id={id}
              avatar={player?.avatar}
              backdrop={player?.backdrop}
              dead={player ? !player.alive : false}
            />
            <span className="voter-name">{calledBy({ game, name }, id)}</span>
            <strong>
              {out ? WORDS[answer] : <span aria-hidden="true">…</span>}
            </strong>
          </li>
        );
      })}
    </ul>
  );
}

const CHOICES = [
  ['true', 'Yes', 'confirmation-yes'],
  ['false', 'No', 'confirmation-no'],
  ['null', 'Abstain', 'secondary'],
] as const;

/** Why the viewer has no vote on this nomination. */
function noVoteText(game: GameView) {
  const me = game.players.find((p) => p.id === game.me);
  if (game.active?.target === game.me) return 'You don’t vote on yourself.';
  if (me && !me.alive && !me.ghost) return 'You have used your last vote.';
  return 'You don’t vote on this nomination.';
}

/**
 * The vote in progress. A tap casts the vote and another changes it until
 * voting closes. A dead player's Yes is asked about first: it uses up their
 * last vote.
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
  const [asking, setAsking] = useState(false);
  const active = game.active!;
  const tally = ballotTally(active);
  const pending = vote ? controlPending(vote) : 'idle';
  const mine = active.myVoteSubmitted ? String(active.myVote) : '';
  const dead = !game.players.find((p) => p.id === game.me)?.alive;
  const cast = (value: string) => {
    if (!vote) return;
    setTapped(value);
    void submit(vote, {
      ...controlValues(vote),
      yes: value,
      ballot: active.id,
    });
  };
  const { yes, no, abstain, waiting } = tally.groups;
  return (
    <div className="player-vote">
      <StageLanterns yes={tally.yes} needed={tally.threshold}>
        <strong>{neededText(tally.needed)}</strong>
        <span>Nominated by {calledBy({ game, name }, active.by)}</span>
      </StageLanterns>
      {vote ? (
        <>
          <div className="vote-buttons" role="group" aria-label="Your vote">
            {CHOICES.map(([value, label, className]) => {
              const sending = pending === 'sending' && tapped === value;
              // The side just chosen turns its mark in once the vote is in.
              const confirm =
                tapped === value && mine === value ? 'tap-confirm' : undefined;
              return (
                <button
                  key={value}
                  type="button"
                  className={className + (sending ? ' action-pending' : '')}
                  aria-pressed={mine === value}
                  aria-busy={sending || undefined}
                  disabled={!online || pending !== 'idle'}
                  onClick={() =>
                    dead && value === 'true' && mine !== 'true'
                      ? setAsking(true)
                      : cast(value)
                  }
                >
                  {sending ? (
                    <LoaderCircle className="action-spinner" aria-hidden />
                  ) : value === 'null' ? (
                    <Minus aria-hidden="true" className={confirm} />
                  ) : (
                    <img
                      className={confirm}
                      src={
                        value === 'true'
                          ? '/marks/lantern-lit.svg'
                          : '/marks/lantern.svg'
                      }
                      alt=""
                      draggable={false}
                    />
                  )}
                  {label}
                </button>
              );
            })}
          </div>
          <p
            key={mine}
            className={'vote-mine' + (tapped && mine ? ' tap-note' : '')}
          >
            {!mine
              ? dead
                ? 'This is your last vote. Only a Yes uses it up.'
                : 'You have not voted yet.'
              : `Your vote: ${CHOICES.find(([value]) => value === mine)?.[1]}. You can change it until voting closes.`}
          </p>
        </>
      ) : (
        <p className="vote-mine">{noVoteText(game)}</p>
      )}
      <section aria-label="Live votes">
        <Voters
          game={game}
          name={name}
          voters={[...yes, ...no, ...abstain, ...waiting]}
          votes={active.votes}
        />
      </section>
      <Sheet
        open={asking && !!vote}
        onOpenChange={(open) => !open && setAsking(false)}
        title="Use your last vote?"
        footer={
          <div className="deed-actions">
            <button
              type="button"
              className="secondary"
              onClick={() => setAsking(false)}
            >
              Not yet
            </button>
            <button
              type="button"
              className="danger"
              onClick={() => {
                setAsking(false);
                cast('true');
              }}
            >
              Vote Yes
            </button>
          </div>
        }
      >
        <p className="deed-text">
          You are dead and have one vote left for the rest of the game. A Yes
          that counts when voting closes uses it up.
        </p>
      </Sheet>
    </div>
  );
}

/** What a counted vote leads to, as things stand in the day. */
function whatNext(game: GameView, target: string, qualifies: boolean) {
  const more = game.phase === 'nomination' ? 'Nominations go on.' : '';
  if (!qualifies) return more;
  const next =
    game.leader.target === target
      ? game.phase === 'nomination'
        ? 'They will be executed unless someone gets more votes.'
        : 'The Storyteller confirms the execution.'
      : game.leader.tied
        ? 'The vote is tied, so no one is executed.'
        : 'Someone else has more votes.';
  return `${next} ${more}`.trim();
}

/**
 * The closed vote on the same page: the lanterns light as each answer
 * appears in seat order, then the verdict and what happens next. A tap shows
 * the final count and verdict at once.
 */
export function PlayerVoteResult({
  hold,
  game,
  name,
}: Pick<TableContext, 'game' | 'name'> & { hold: VoteResultHold }) {
  const { ballot, voters, shown, landed, instant, skip } = hold;
  const counts = countSoFar(ballot.votes, voters, shown);
  // The published count once the verdict is out, whatever the answers say.
  const yes = landed ? (ballot.count ?? counts.yes) : counts.yes;
  const verdict = voteVerdict(ballot.count ?? counts.yes, ballot.threshold);
  return (
    // A tap anywhere on the page's own part skips. It needs no key: the
    // count ends by itself within seconds.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <section
      className="player-vote vote-result"
      aria-label="Vote result"
      data-landed={landed || undefined}
      data-instant={instant || undefined}
      onClick={skip}
    >
      <StageLanterns yes={yes} needed={ballot.threshold}>
        <span className="vote-count">
          <strong className="vote-result-yes" key={yes}>
            {yes}
          </strong>{' '}
          yes · {counts.no} no
          {counts.abstain > 0 && ` · ${counts.abstain} abstained`}
        </span>
      </StageLanterns>
      <output className="vote-result-verdict">
        {landed ? (
          <>
            <span
              className="vote-result-stamp"
              data-qualifies={verdict.qualifies || undefined}
            >
              {verdict.stamp}
            </span>
            <span>
              {verdict.line} {whatNext(game, ballot.target, verdict.qualifies)}
            </span>
          </>
        ) : (
          <span>Counting the votes</span>
        )}
      </output>
      <Voters
        game={game}
        name={name}
        voters={voters}
        votes={ballot.votes}
        shown={shown}
      />
    </section>
  );
}
