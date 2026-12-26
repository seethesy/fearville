'use client';
import {
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import { Check, Minus, X } from 'lucide-react';
import type { GameView } from '@/lib/game/view';
import { useMoment, useReducedMotion } from '@/hooks/use-motion';
import {
  countSoFar,
  voteAnswer,
  votesToExecute,
  voteVerdict,
} from './tally.ts';
import {
  VOTE_RESULT_LINGER,
  voteResultTimeline,
} from './vote-result-timing.ts';

// The count of a vote that has just closed. Every device that was showing
// the vote keeps its vote panel a few seconds longer and reads the answers
// out one at a time in seat order, then stamps the verdict. Only this
// device's screen waits: the phase, its timer and every other device move
// on as they do without it.

type FinishedBallot = GameView['ballots'][number];

const counting = new Set<string>();
const listeners = new Set<() => void>();
function setCounting(key: string, on: boolean) {
  if (on) counting.add(key);
  else counting.delete(key);
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * True while this device holds a vote panel to count a closed vote. Other
 * announcements (an execution's death) wait until it is false.
 */
export function useVoteResultPlaying() {
  return useSyncExternalStore(
    subscribe,
    () => counting.size > 0,
    () => false,
  );
}

/** The closed vote this device is counting on screen, for the page's title. */
export function useCountedBallot(game: Pick<GameView, 'code' | 'ballots'>) {
  const key = useSyncExternalStore(
    subscribe,
    () => [...counting][0] ?? '',
    () => '',
  );
  return game.ballots.find((b) => key === `vote-result:${game.code}:${b.id}`);
}

export type VoteResultHold = {
  ballot: FinishedBallot;
  /** Eligible voters in seat order. */
  voters: string[];
  /** How many answers are on screen. */
  shown: number;
  /** The verdict has landed (or the count was skipped). */
  landed: boolean;
  /** Showing the final count at once: skipped, or Reduce motion. */
  instant: boolean;
  /** Skips to the final count; once it has landed, lets the page move on. */
  skip: () => void;
};

/**
 * The vote result this device is holding on screen, or null. It starts only
 * when this device's previous view was the vote itself and the next one has
 * it as a finished ballot, so a load, reload or reconnect after voting
 * closed shows today's page at once, and a rewind never replays it.
 */
export function useVoteResult(game: GameView): VoteResultHold | null {
  const votingId = game.phase === 'voting' ? (game.active?.id ?? '') : '';
  const lastId = game.ballots.at(-1)?.id ?? '';
  const [seen, setSeen] = useState({ votingId, lastId, closed: '' });
  if (seen.votingId !== votingId || seen.lastId !== lastId)
    setSeen({
      votingId,
      lastId,
      closed:
        seen.votingId && !game.active && lastId === seen.votingId
          ? seen.votingId
          : '',
    });
  const key = seen.closed ? `vote-result:${game.code}:${seen.closed}` : null;
  const [playing, end] = useMoment(key);
  const reduced = useReducedMotion();
  const ballot =
    playing === key && !game.active
      ? game.ballots.find((b) => b.id === seen.closed)
      : undefined;
  const voters = ballot
    ? game.players
        .filter((p) => ballot.eligible.includes(p.id))
        .map((p) => p.id)
    : [];
  const [run, setRun] = useState({
    key: '',
    shown: 0,
    landed: false,
    skipped: false,
  });
  const mine =
    run.key === playing ? run : { shown: 0, landed: false, skipped: false };
  // Reduce motion, or a tap, shows the final count and verdict at once.
  const fast = reduced || mine.skipped;
  const holding = !!ballot && !!playing;
  const count = voters.length;

  // A new nomination, or anything else that takes the vote away, ends it.
  useEffect(() => {
    if (playing && !ballot) end();
  }, [playing, ballot, end]);

  // Before the paint, so the title never shows the next phase in between.
  useLayoutEffect(() => {
    if (!holding || !playing) return;
    setCounting(playing, true);
    return () => setCounting(playing, false);
  }, [holding, playing]);

  useEffect(() => {
    if (!holding || !playing) return;
    const timers: number[] = [];
    const at = (ms: number, step: () => void) =>
      timers.push(window.setTimeout(step, ms));
    if (fast) at(VOTE_RESULT_LINGER, end);
    else {
      const t = voteResultTimeline(count);
      t.answers.forEach((ms, i) =>
        at(ms, () =>
          setRun({ key: playing, shown: i + 1, landed: false, skipped: false }),
        ),
      );
      at(t.verdict, () =>
        setRun({ key: playing, shown: count, landed: true, skipped: false }),
      );
      at(t.release, end);
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [holding, playing, fast, count, end]);

  if (!ballot || !playing) return null;
  return {
    ballot,
    voters,
    shown: fast ? count : mine.shown,
    landed: fast || mine.landed,
    instant: fast,
    skip: () => {
      if (fast || mine.landed) end();
      else setRun({ key: playing, shown: count, landed: true, skipped: true });
    },
  };
}

/** The closed vote whose verdict has not landed on this device yet. */
export const readingOut = (hold: VoteResultHold | null) =>
  hold && !hold.landed ? hold.ballot : undefined;

const ANSWER: Record<string, [string, typeof Check]> = {
  yes: ['Yes', Check],
  no: ['No', X],
  abstain: ['Abstained', Minus],
};

/**
 * The closed vote's panel: the Yes and No counts climbing as each answer
 * appears, the meter filling toward the votes needed, then the verdict.
 * A tap shows the final count and verdict at once.
 */
export function VoteResult({
  hold,
  name,
  me,
}: {
  hold: VoteResultHold;
  name: (id: string) => string;
  me: string;
}) {
  const { ballot, voters, shown, landed, instant, skip } = hold;
  const counts = countSoFar(ballot.votes, voters, shown);
  const scale = Math.max(voters.length, ballot.threshold, 1);
  const verdict = voteVerdict(ballot.count ?? counts.yes, ballot.threshold);
  return (
    // A tap anywhere on the panel skips. It needs no key: the count ends by
    // itself within seconds and holds nothing a keyboard user can act on.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <section
      className="vote-result"
      aria-label="Vote result"
      data-landed={landed || undefined}
      data-instant={instant || undefined}
      onClick={skip}
    >
      <div className="vote-tally">
        <p className="vote-count">
          <span>
            <strong key={counts.yes} className="vote-result-yes">
              {counts.yes}
            </strong>{' '}
            yes
          </span>
          <span className="vote-needed">
            {votesToExecute(ballot.threshold)}
          </span>
          <span className="vote-result-no">
            <strong>{counts.no}</strong> no
          </span>
        </p>
        <div className="vote-meter" aria-hidden="true">
          <span className="vote-result-track">
            <span
              className="vote-result-fill"
              style={{
                transform: `scaleX(${Math.min(counts.yes, scale) / scale})`,
              }}
            />
          </span>
          <span
            className={
              'vote-meter-mark' +
              (counts.yes >= ballot.threshold ? ' is-reached' : '')
            }
            style={{ left: `${(ballot.threshold / scale) * 100}%` }}
          />
        </div>
      </div>
      <ul className="vote-result-voters" aria-label="Votes">
        {voters.map((id, i) => {
          const [label, Icon] = ANSWER[voteAnswer(ballot.votes, id)] ?? [
            'Abstained',
            Minus,
          ];
          return (
            <li
              key={id}
              data-answer={voteAnswer(ballot.votes, id)}
              data-shown={i < shown || undefined}
              aria-hidden={i < shown ? undefined : true}
            >
              <span className="vote-result-name">
                {id === me ? 'You' : name(id)}
              </span>
              <Icon aria-hidden="true" />
              {label}
            </li>
          );
        })}
      </ul>
      <output className="vote-result-verdict">
        {landed && (
          <>
            <span
              className="vote-result-stamp"
              data-qualifies={verdict.qualifies || undefined}
            >
              {verdict.stamp}
            </span>
            <span>
              {verdict.line} {ballot.count ?? counts.yes} yes, {counts.no} no
              {counts.abstain ? `, ${counts.abstain} abstained` : ''}.
            </span>
          </>
        )}
      </output>
    </section>
  );
}
