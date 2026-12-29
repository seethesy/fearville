'use client';
// The puzzle inside the table's puzzle page: which game and level, and the
// board itself. Every board is an attempt the server keeps for this player
// (source `table` in lib/puzzles/attempts.ts): it has no score, counts for
// nothing and has nothing to do with the table.
import { memo, useCallback, useEffect, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { ActionLabel } from '@/components/action-label';
import {
  useLeaving,
  useLine,
  type OpenAttempt,
  type useAttempts,
} from '@/components/puzzles/attempt';
import { LevelSlider } from '@/components/puzzles/level-slider';
import { PuzzlePlayer } from '@/components/puzzles/player';
import { useDone } from '@/hooks/use-tap';
import type { AttemptLine, LineView } from '@/lib/puzzles/line';
import { CAMPAIGN_GAMES } from '@/lib/puzzles/types';
import { isLevel, LEVELS, type Level } from '@/lib/rite/levels';
import { PATTERNS, type Pattern } from '@/lib/rite/types';

/** The games in the order the Puzzle Room shows them. */
const ORDER: Pattern[] = [...CAMPAIGN_GAMES, 'ritual'];
/** The next board is asked for once a dragged level has settled. */
const SETTLE_MS = 400;

type Wanted = { pattern: Pattern; level: Level };

// ── What this device remembers: the last game, and each game's last level ──
const CHOICE_KEY = 'fearville-table-puzzle';
type Choice = { game?: Pattern; levels?: Partial<Record<Pattern, Level>> };
function remembered(): Choice {
  try {
    const raw = window.localStorage.getItem(CHOICE_KEY);
    return ((raw && JSON.parse(raw)) as Choice | '') || {};
  } catch {
    return {};
  }
}
function remember({ pattern, level }: Wanted) {
  try {
    const { levels } = remembered();
    window.localStorage.setItem(
      CHOICE_KEY,
      JSON.stringify({
        game: pattern,
        levels: { ...levels, [pattern]: level },
      }),
    );
  } catch {
    /* It then opens on the first game. */
  }
}
/** The level this game was last played at here. */
function lastLevel(pattern: Pattern): Level {
  const level = remembered().levels?.[pattern];
  return level && isLevel(level) ? level : 1;
}

export function TablePuzzleBoard({
  games,
  attempts,
}: {
  /** The puzzle games that are on; never none. */
  games: readonly Pattern[];
  attempts: ReturnType<typeof useAttempts>;
}) {
  const { attempt, setAttempt, pending, error, open, cancel, onLeave } =
    attempts;
  const [nextDone, finishNext] = useDone();
  const [wanted, setWanted] = useState<Wanted & { wait: number }>(() => {
    const { game } = remembered();
    const pattern =
      game && games.includes(game)
        ? game
        : ORDER.find((kind) => games.includes(kind))!;
    return { pattern, level: lastLevel(pattern), wait: 0 };
  });
  // The board leaves the screen first, so its last moves are sent before the
  // next one is asked for.
  const choose = useCallback(
    (next: Wanted, wait = 0) => {
      cancel();
      setAttempt(null);
      remember(next);
      setWanted({ ...next, wait });
    },
    [cancel, setAttempt],
  );
  const { pattern, level } = wanted;
  useEffect(() => {
    const { pattern, level, wait } = wanted;
    const ask = setTimeout(
      () =>
        void open({ source: 'table', pattern, level }, 'play').then(
          (next) => next && setAttempt(next),
        ),
      wait,
    );
    return () => clearTimeout(ask);
  }, [wanted, open, setAttempt]);
  useEffect(
    () => () => {
      cancel();
      setAttempt(null);
    },
    [cancel, setAttempt],
  );
  const again = useCallback(
    () => choose({ pattern, level }),
    [choose, pattern, level],
  );
  const onward = useCallback(async () => {
    const next = await open(
      { source: 'table', pattern, level },
      'next',
      finishNext,
    );
    if (next) setAttempt(next);
  }, [open, setAttempt, finishNext, pattern, level]);
  const step = (by: number) => {
    const next = level + by;
    if (isLevel(next)) choose({ pattern, level: next }, SETTLE_MS);
  };
  return (
    <>
      <fieldset className="table-puzzle-games" aria-label="Games">
        {ORDER.filter((kind) => games.includes(kind)).map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={kind === pattern}
            onClick={() => {
              if (kind !== pattern)
                choose({ pattern: kind, level: lastLevel(kind) });
            }}
          >
            {PATTERNS[kind]}
          </button>
        ))}
      </fieldset>
      <div className="table-puzzle-level">
        <button
          type="button"
          className="secondary"
          aria-label="Easier"
          disabled={level === LEVELS[0]}
          onClick={() => step(-1)}
        >
          <ChevronLeft aria-hidden="true" />
        </button>
        <LevelSlider
          level={level}
          onChange={(next) => choose({ pattern, level: next }, SETTLE_MS)}
        />
        <button
          type="button"
          className="secondary"
          aria-label="Harder"
          disabled={level === LEVELS.at(-1)}
          onClick={() => step(1)}
        >
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
      <section
        className="night-rite puzzle-play"
        aria-label="Current puzzle"
        aria-busy={!!pending}
      >
        {attempt ? (
          <Playing
            key={attempt.key}
            attempt={attempt}
            next={pending === 'next' ? 'sending' : nextDone ? 'done' : 'idle'}
            error={error}
            onNext={onward}
            onAgain={again}
            onLeave={onLeave}
          />
        ) : (
          <div className="puzzle-unopened" aria-live="polite">
            {error ? (
              <>
                <p className="error" role="alert">
                  {error}
                </p>
                <button type="button" className="secondary" onClick={again}>
                  Try again
                </button>
              </>
            ) : (
              <p className="puzzle-loading">Opening the puzzle…</p>
            )}
          </div>
        )}
      </section>
    </>
  );
}

/**
 * A puzzle here never pauses: with no time to beat there is nothing to stop.
 * Its line still sleeps while the page is out of sight, and this wakes it.
 */
function useAwake(line: AttemptLine, view: LineView | undefined) {
  const asleep = !!view && !view.running && !view.solved && !view.over;
  useEffect(() => {
    if (!asleep) return;
    const wake = () => {
      if (document.visibilityState === 'visible') line.resume();
    };
    wake();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', wake);
    return () => {
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pageshow', wake);
    };
  }, [asleep, line]);
}

/** Why this page cannot go on with the board, and the button that does. */
const OVER = {
  elsewhere: ['This puzzle is open on another page or device.', 'Play it here'],
  gone: ['This puzzle is no longer kept.', 'New Puzzle'],
  differs: ['This puzzle goes on from the last move that was sent.', 'Go on'],
} as const;

/** One board. It stands still while the table's clock ticks around it. */
const Playing = memo(function Playing({
  attempt: { view, line },
  next,
  error,
  onNext,
  onAgain,
  onLeave,
}: {
  attempt: OpenAttempt;
  /** Where the button that deals another board stands. */
  next: 'idle' | 'sending' | 'done';
  error: string;
  onNext: () => Promise<void>;
  /** Opens this board again as the server has it. */
  onAgain: () => void;
  onLeave: (line: AttemptLine) => void;
}) {
  const status = useLine(line);
  useLeaving(line, onLeave);
  useAwake(line, status);
  if (status?.over) {
    const [text, action] = OVER[status.over];
    return (
      <div className="puzzle-unopened">
        <p role="alert">{text}</p>
        <button type="button" className="primary" onClick={onAgain}>
          {action}
        </button>
      </div>
    );
  }
  const { steps, moves, checks, solved, notes } = view;
  return (
    <PuzzlePlayer
      plain
      pattern={view.pattern}
      puzzle={view.puzzle}
      opening={{ steps, moves, checks, solved, notes }}
      line={line}
      solvedActions={(kept) => (
        <div className="puzzle-solved-actions">
          <button
            type="button"
            className={`primary ${next === 'idle' ? '' : 'action-pending'}`}
            disabled={!kept || next !== 'idle'}
            onClick={() => void onNext()}
          >
            <ActionLabel state={next} sending="New Puzzle">
              New Puzzle
              <ArrowRight size={18} aria-hidden="true" />
            </ActionLabel>
          </button>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    />
  );
});
