'use client';
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { Crown } from 'lucide-react';
import AppLink from '@/components/app-link';
import { PlayerAvatar } from '@/components/player-avatar';
import type { RankList, RankRow } from '@/lib/puzzles/types';
import { clockText } from '@/lib/puzzles/clock';

const PODIUM = [0, 1, 2];

/** What a row says: the place, who, and the score. */
const placeOf = (row: RankRow) => (
  <>
    <span className="sr-only">Place </span>
    {row.place}
  </>
);
const nameOf = (row: RankRow) => (row.mine ? 'You' : row.name);
const valueOf = (row: RankRow, time: boolean) =>
  time
    ? clockText(Math.round(row.value))
    : Math.round(row.value).toLocaleString('en-US');

function Face({ row }: { row: RankRow }) {
  return <PlayerAvatar avatar={row.avatar ?? undefined} id={row.name} />;
}

/**
 * The best three on their steps, first in the middle. They are written first,
 * second, third, which is how a screen reader reads them; the stylesheet puts
 * each at its side. A step nobody stands on yet stays empty.
 */
function Podium({
  rows,
  time,
  own,
}: {
  rows: readonly RankRow[];
  time: boolean;
  own: RefObject<HTMLLIElement | null>;
}) {
  return (
    <ol className="board-podium">
      {PODIUM.map((step) => {
        const row = rows.at(step);
        return row ? (
          <li
            key={step}
            ref={row.mine ? own : undefined}
            data-mine={row.mine || undefined}
          >
            {row.place === 1 && <Crown aria-hidden="true" />}
            <Face row={row} />
            <span className="board-name">{nameOf(row)}</span>
            <span className="board-step">
              <b>{placeOf(row)}</b>
              <span>{valueOf(row, time)}</span>
            </span>
          </li>
        ) : (
          <li key={step} aria-hidden="true" data-empty>
            <span className="board-step">
              <b>{step + 1}</b>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Row({ row, time }: { row: RankRow; time: boolean }) {
  return (
    <>
      <span className="board-place">{placeOf(row)}</span>
      <Face row={row} />
      <span className="board-name">{nameOf(row)}</span>
      <b>{valueOf(row, time)}</b>
    </>
  );
}

/** Whether the player's own row is on the screen, above the pinned copy. */
function useInView(row: RefObject<HTMLElement | null>, list: unknown) {
  const [seen, setSeen] = useState(false);
  const pinned = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!row.current) return;
    // What the bottom bar and the pinned row cover does not count as seen.
    const covered = pinned.current
      ? parseFloat(getComputedStyle(pinned.current).bottom) || 0
      : 0;
    const observer = new IntersectionObserver(
      ([entry]) => setSeen(entry.isIntersecting),
      { rootMargin: `0px 0px -${Math.round(covered)}px`, threshold: 0.9 },
    );
    observer.observe(row.current);
    return () => observer.disconnect();
  }, [row, list]);
  return { seen, pinned };
}

/** The players in order, or in their place why there are none to show. */
export function Standings({
  query,
  page,
  onPage,
  global,
  time,
  signedIn,
}: {
  query: string;
  page: number;
  onPage: (page: number) => void;
  global: boolean;
  time: boolean;
  signedIn: boolean;
}) {
  const [list, setList] = useState<RankList>();
  const [failed, setFailed] = useState(false);
  /** Counts up to ask again. */
  const [turn, setTurn] = useState(0);
  const own = useRef<HTMLLIElement>(null);
  const { seen, pinned } = useInView(own, list);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/puzzles/attempts?ranks&' + query, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw Error();
        setList((await response.json()) as RankList);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [query, turn]);
  // Back online: it loads without a press.
  useEffect(() => {
    if (!failed) return;
    const again = () => setTurn((n) => n + 1);
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [failed]);

  const note = (text: ReactNode) => (
    <>
      <Podium rows={[]} time={time} own={own} />
      <div className="board-note">{text}</div>
    </>
  );
  if (!list)
    return failed
      ? note(
          <>
            <p role="alert">
              The Leaderboard could not be loaded. Check your connection.
            </p>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setFailed(false);
                setTurn(turn + 1);
              }}
            >
              Try again
            </button>
          </>,
        )
      : note(<output>Loading the Leaderboard…</output>);

  const { rows, more, own: mine, hidden } = list;
  const unlisted = hidden && (
    <p>
      You are not on this list. To join it, choose Public for Record visibility
      in Settings.
    </p>
  );
  if (!rows.length && !page)
    return note(
      <>
        {global ? (
          <p>Nobody has a score yet.</p>
        ) : signedIn ? (
          <p>No friends have a score yet.</p>
        ) : (
          <p>
            <AppLink href="/account">Sign in</AppLink> to see how your friends
            do.
          </p>
        )}
        {unlisted}
      </>,
    );
  const rest = rows.slice(page ? 0 : PODIUM.length);
  return (
    <>
      {!page && <Podium rows={rows} time={time} own={own} />}
      {!!rest.length && (
        <ol className="board-list" start={rest[0].place}>
          {rest.map((row, index) => (
            <li
              key={index}
              ref={row.mine ? own : undefined}
              data-mine={row.mine || undefined}
            >
              <Row row={row} time={time} />
            </li>
          ))}
        </ol>
      )}
      {(page > 0 || more) && (
        <div className="board-pages">
          {page > 0 && (
            <button
              type="button"
              className="secondary"
              onClick={() => onPage(page - 1)}
            >
              Previous
            </button>
          )}
          {more && (
            <button
              type="button"
              className="secondary"
              onClick={() => onPage(page + 1)}
            >
              Next
            </button>
          )}
        </div>
      )}
      {unlisted && <div className="board-note">{unlisted}</div>}
      {mine && (
        <div
          ref={pinned}
          className="board-own"
          data-mine
          // A second copy of a row in the list is for the eye alone.
          aria-hidden={rows.some((row) => row.mine) || undefined}
          data-away={!seen || undefined}
        >
          <Row row={mine} time={time} />
        </div>
      )}
    </>
  );
}
