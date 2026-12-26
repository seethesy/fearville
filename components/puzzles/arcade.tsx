'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Link2,
  LoaderCircle,
  Play,
} from 'lucide-react';
import { useConfirmed, useDone } from '@/hooks/use-tap';
import { ActionLabel } from '@/components/action-label';
import AppLink from '@/components/app-link';
import { addAddress, changingPage, keepAddress } from '@/lib/page-change';
import { HubShell } from '@/components/hub/shell';
import { BubblePicker } from '@/components/bubble-picker';
import { PATTERNS, type Pattern } from '@/lib/rite/types';
import type { StandalonePuzzle } from '@/lib/rite/puzzle';
import {
  DIFFICULTIES,
  DIFFICULTY_LEVEL,
  LEVELS,
  isLevel,
  type Level,
  type PuzzleDifficulty,
} from '@/lib/rite/levels';
import { PuzzlePlayer, type PuzzleResult } from './player';
import { HowToPlayButton } from './how-to-play';
import { useDeeperPage } from '@/hooks/use-page-motion';

type Progress = { solved: string[]; unassisted: string[] };
/** What a URL asks to play; `null` is the choosing screen. */
type Request = {
  pattern: Pattern;
  level: Level;
  seed: string;
  revision?: number;
};
/** The levels the server offers of each game; a game it leaves out is off. */
type Offered = Partial<Record<Pattern, readonly Level[]>>;
const ORDER: Pattern[] = ['board', 'grid', 'ritual', 'lab'];
const STORAGE_KEY = 'fearville-puzzles-progress-v1';
const LEVEL_KEY = 'fearville-puzzles-level-v1';
/** Where one of the three old names was remembered. */
const DIFFICULTY_KEY = 'fearville-puzzles-difficulty-v1';
/** Marks a history entry the choosing screen pushed when a card opened it. */
const FROM_CHOOSER = 'fearvillePuzzleFromChooser';

const identity = (puzzle: StandalonePuzzle) =>
  `${puzzle.pattern}:${puzzle.level}:${puzzle.revision}:${puzzle.seed}`;
const newSeed = () => `night-${crypto.randomUUID().slice(0, 12)}`;
/** A level from a link or the browser's memory: a number or an old name. */
const levelFrom = (level: string | null, name: string | null) => {
  if (isLevel(Number(level))) return Number(level) as Level;
  return DIFFICULTIES.includes(name as PuzzleDifficulty)
    ? DIFFICULTY_LEVEL[name as PuzzleDifficulty]
    : undefined;
};
const nameOf = (level: Level) =>
  DIFFICULTIES.find((name) => DIFFICULTY_LEVEL[name] === level);
const puzzleUrl = (puzzle: StandalonePuzzle) => {
  const url = new URL('/puzzles', window.location.origin);
  url.search = new URLSearchParams({
    pattern: puzzle.pattern,
    level: String(puzzle.level),
    seed: puzzle.seed,
    revision: String(puzzle.revision),
  }).toString();
  return url;
};
/** The puzzle a replay URL names, or null for the choosing screen. */
function readRequest(search: string): Request | null {
  const query = new URLSearchParams(search);
  const seed = query.get('seed')?.trim();
  if (!seed) return null;
  const kind = query.get('pattern');
  const level = levelFrom(query.get('level'), query.get('difficulty'));
  const revision = query.has('revision')
    ? Number(query.get('revision'))
    : undefined;
  return {
    pattern:
      kind && Object.hasOwn(PATTERNS, kind) ? (kind as Pattern) : 'board',
    level: level ?? 1,
    seed,
    revision:
      revision !== undefined && Number.isSafeInteger(revision) && revision >= 0
        ? revision
        : undefined,
  };
}
const matches = (puzzle: StandalonePuzzle | null, request: Request) =>
  !!puzzle &&
  puzzle.pattern === request.pattern &&
  puzzle.level === request.level &&
  puzzle.seed === request.seed &&
  (request.revision === undefined || puzzle.revision === request.revision);

function readProgress(): Progress {
  try {
    const saved: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) || 'null',
    );
    if (
      saved &&
      typeof saved === 'object' &&
      'solved' in saved &&
      'unassisted' in saved &&
      Array.isArray(saved.solved) &&
      Array.isArray(saved.unassisted)
    )
      return {
        solved: saved.solved
          .filter((value): value is string => typeof value === 'string')
          .slice(-2000),
        unassisted: saved.unassisted
          .filter((value): value is string => typeof value === 'string')
          .slice(-2000),
      };
  } catch {
    /* Private browsing may disable device storage. Puzzles still work. */
  }
  return { solved: [], unassisted: [] };
}
function rememberLevel(level: Level) {
  try {
    localStorage.setItem(LEVEL_KEY, String(level));
  } catch {
    /* The choice simply is not remembered. */
  }
}

/**
 * The Puzzle Room: a choosing screen (difficulty and one card per puzzle)
 * and a playing screen (Back, the board and its tools). Opening a puzzle from
 * a card adds a history entry, so the browser's back returns to choosing; the
 * playing screen's URL is the puzzle's replay link.
 */
export function PuzzleArcade() {
  const [view, setView] = useState<Request | null>(null);
  const [level, setLevel] = useState<Level>(1);
  const [puzzle, setPuzzle] = useState<StandalonePuzzle | null>(null);
  const [pending, setPending] = useState<Pattern | 'next' | 'url' | null>(null);
  // Next puzzle shows Done before the new puzzle takes the screen.
  const [nextDone, finishNext] = useDone();
  const [error, setError] = useState('');
  const [seedOpen, setSeedOpen] = useState(false);
  const [seed, setSeed] = useState('');
  const [saveNote, setSaveNote] = useState('');
  // The identity of a puzzle solved in this visit; its Solved card then
  // carries Copy replay link instead of the header.
  const [solvedId, setSolvedId] = useState('');
  // Opened from a table's Game tab: the choosing screen offers the way back.
  const [fromTable, setFromTable] = useState(false);
  const [progress, setProgress] = useState<Progress>({
    solved: [],
    unassisted: [],
  });
  const [offered, setOffered] = useState<Offered>();
  const request = useRef<AbortController | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const seedField = useRef<HTMLInputElement>(null);
  const cards = useRef(new Map<Pattern, HTMLButtonElement>());
  const screen = useRef<HTMLDivElement>(null);
  // A puzzle slides in over the choosing screen, and Back slides it out;
  // the effect below moves focus and scroll.
  useDeeperPage(!!view, () => screen.current?.closest('main') ?? null, {
    focus: false,
    scroll: false,
  });
  // Where focus goes once the next screen has rendered.
  const focusNext = useRef<Pattern | 'title' | null>(null);
  const puzzleRef = useRef(puzzle);
  useEffect(() => {
    puzzleRef.current = puzzle;
  }, [puzzle]);

  const generate = useCallback(
    async (wanted: Request, kind: Pattern | 'next' | 'url') => {
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      setPending(kind);
      setError('');
      try {
        const response = await fetch('/api/puzzles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pattern: wanted.pattern,
            level: wanted.level,
            seed: wanted.seed.trim() || newSeed(),
            ...(wanted.revision === undefined
              ? {}
              : { revision: wanted.revision }),
          }),
          signal: controller.signal,
        });
        const data = (await response.json()) as {
          puzzle?: StandalonePuzzle;
          error?: string;
        };
        if (!response.ok || !data.puzzle)
          throw new Error(
            data.error ||
              'The puzzle could not be generated. Please try another seed.',
          );
        if (controller.signal.aborted) return null;
        setPuzzle(data.puzzle);
        setSaveNote('');
        return data.puzzle;
      } catch (failure) {
        if (!controller.signal.aborted)
          setError(
            failure instanceof Error
              ? failure.message
              : 'The puzzle could not be loaded. Please try again.',
          );
        return null;
      } finally {
        if (!controller.signal.aborted) setPending(null);
      }
    },
    [],
  );

  // Show the screen the address names: the choosing screen, or the puzzle a
  // replay URL names (generated again unless it is the one already open).
  const follow = useCallback(() => {
    // A step back to another page is not this screen's to follow.
    if (window.location.pathname !== '/puzzles') return;
    const wanted = readRequest(window.location.search);
    if (!wanted) {
      request.current?.abort();
      setPending(null);
      setError('');
      setView((current) => {
        if (current) focusNext.current = current.pattern;
        return null;
      });
      return;
    }
    setView(wanted);
    setSolvedId('');
    setLevel(wanted.level);
    rememberLevel(wanted.level);
    focusNext.current = 'title';
    if (!matches(puzzleRef.current, wanted)) {
      setPuzzle(null);
      void generate(wanted, 'url');
    }
  }, [generate]);

  useEffect(() => {
    const initialize = setTimeout(() => {
      setProgress(readProgress());
      const query = new URLSearchParams(window.location.search);
      setFromTable(query.get('from') === 'table');
      let saved: Level | undefined;
      try {
        saved = levelFrom(
          localStorage.getItem(LEVEL_KEY),
          localStorage.getItem(DIFFICULTY_KEY),
        );
      } catch {
        /* No remembered level. */
      }
      const asked = levelFrom(query.get('level'), query.get('difficulty'));
      setLevel(asked ?? saved ?? 1);
      follow();
    }, 0);
    window.addEventListener('popstate', follow);
    return () => {
      clearTimeout(initialize);
      window.removeEventListener('popstate', follow);
      request.current?.abort();
    };
  }, [follow]);

  // What can be played, from the server: a level opens without a new release.
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/api/puzzles', {
          signal: controller.signal,
        });
        if (!response.ok) return;
        const { games } = (await response.json()) as {
          games: { pattern: Pattern; levels: Level[] }[];
        };
        setOffered(
          Object.fromEntries(
            games.map(({ pattern, levels }) => [pattern, levels]),
          ),
        );
      } catch {
        /* Every card stays; the server still answers for each puzzle. */
      }
    })();
    return () => controller.abort();
  }, []);

  // Each screen starts at the top, with focus on its heading (playing) or on
  // the card of the puzzle just left (choosing).
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    if (target === 'title' && !title.current) return;
    focusNext.current = null;
    window.scrollTo(0, 0);
    const element =
      target === 'title' ? title.current : cards.current.get(target);
    element?.focus({ preventScroll: true });
  }, [view, puzzle]);

  const choose = (level: Level) => {
    setLevel(level);
    rememberLevel(level);
  };
  const open = async (kind: Pattern) => {
    const wanted = { pattern: kind, level, seed };
    const next = await generate(wanted, kind);
    // The viewer has pressed on to another page meanwhile.
    if (!next || changingPage()) return;
    rememberLevel(next.level);
    setSolvedId('');
    setSeed('');
    setSeedOpen(false);
    focusNext.current = 'title';
    setView({ ...wanted, seed: next.seed, revision: next.revision });
    addAddress(puzzleUrl(next), { [FROM_CHOOSER]: true });
  };
  const back = () => {
    if (window.history.state?.[FROM_CHOOSER]) {
      window.history.back();
      return;
    }
    // Arrived on the puzzle's URL: go to choosing without leaving the site.
    addAddress('/puzzles');
    follow();
  };
  const nextPuzzle = async (current: StandalonePuzzle) => {
    const next = await generate(
      { pattern: current.pattern, level: current.level, seed: '' },
      'next',
    );
    if (!next) return;
    await finishNext();
    if (changingPage()) return;
    focusNext.current = 'title';
    setView({
      pattern: next.pattern,
      level: next.level,
      seed: next.seed,
      revision: next.revision,
    });
    keepAddress(puzzleUrl(next), window.history.state);
  };
  const recordCompletion = (result: PuzzleResult) => {
    if (!puzzle) return;
    const id = identity(puzzle);
    const next = {
      solved: progress.solved.includes(id)
        ? progress.solved
        : [...progress.solved, id].slice(-2000),
      unassisted:
        result.hints || progress.unassisted.includes(id)
          ? progress.unassisted
          : [...progress.unassisted, id].slice(-2000),
    };
    setProgress(next);
    setSolvedId(id);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setSaveNote('Saved on this device.');
    } catch {
      setSaveNote('This browser could not save your progress.');
    }
  };
  const count = (kind: Pattern, level: Level) =>
    progress.solved.filter(
      (id) =>
        id.startsWith(`${kind}:${level}:`) ||
        id.startsWith(`${kind}:${nameOf(level)}:`),
    ).length;

  if (view) {
    const shown = matches(puzzle, view) ? puzzle : null;
    return (
      <HubShell active="Puzzles" className="puzzle-room-playing">
        <div className="puzzle-arcade puzzle-play-screen" ref={screen}>
          <header className="puzzle-play-top">
            <button
              type="button"
              className="secondary puzzle-icon-button puzzle-back"
              aria-label="Back to Puzzle Room"
              onClick={back}
            >
              <ArrowLeft size={20} aria-hidden="true" />
              <span className="puzzle-back-label">Puzzle Room</span>
            </button>
            <div className="puzzle-play-title">
              <h1 ref={title} tabIndex={-1}>
                {PATTERNS[view.pattern]}
              </h1>
              <p className="puzzle-level">Level {view.level}</p>
            </div>
            <HowToPlayButton pattern={view.pattern} />
            {shown && solvedId !== identity(shown) && (
              <CopyReplayLink puzzle={shown} className="puzzle-top-copy" />
            )}
          </header>
          <section
            className="night-rite puzzle-play"
            aria-label="Current puzzle"
            aria-busy={!!pending}
          >
            {shown ? (
              <PuzzlePlayer
                puzzle={shown}
                onComplete={recordCompletion}
                solvedActions={(restart) => (
                  <>
                    <div className="puzzle-solved-actions">
                      <button
                        type="button"
                        className={`primary ${pending === 'next' || nextDone ? 'action-pending' : ''}`}
                        disabled={!!pending || nextDone}
                        onClick={() => void nextPuzzle(shown)}
                      >
                        <ActionLabel
                          state={
                            pending === 'next'
                              ? 'sending'
                              : nextDone
                                ? 'done'
                                : 'idle'
                          }
                          sending="Next puzzle"
                        >
                          Next puzzle
                          <ArrowRight size={18} aria-hidden="true" />
                        </ActionLabel>
                      </button>
                      <CopyReplayLink puzzle={shown} />
                      <button
                        type="button"
                        className="quiet-link"
                        onClick={() => {
                          setSolvedId('');
                          restart();
                        }}
                      >
                        Play again
                      </button>
                      <button
                        type="button"
                        className="quiet-link"
                        onClick={back}
                      >
                        Choose another puzzle
                      </button>
                    </div>
                    <div aria-live="polite">
                      {error && <p className="error">{error}</p>}
                      {saveNote && (
                        <p className="puzzle-save-note">{saveNote}</p>
                      )}
                    </div>
                  </>
                )}
              />
            ) : (
              <div aria-live="polite">
                {error ? (
                  <p className="error" role="alert">
                    {error}
                  </p>
                ) : (
                  <p className="puzzle-loading">
                    Finding a solvable puzzle for your chosen difficulty…
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
      </HubShell>
    );
  }

  const solved = progress.solved.length;
  return (
    <HubShell active="Puzzles" title="Puzzle Room">
      <div className="puzzle-arcade puzzle-chooser" ref={screen}>
        {fromTable && (
          <AppLink className="secondary puzzle-table-back" href="/table">
            <ArrowLeft aria-hidden="true" size={18} />
            Back to the table
          </AppLink>
        )}
        <div className="puzzle-chooser-options">
          <BubblePicker
            label="Difficulty Level"
            kind="plain"
            options={LEVELS.map((level) => ({
              value: String(level),
              label: String(level),
            }))}
            value={String(level)}
            disabled={!!pending}
            onChange={(level) => choose(Number(level) as Level)}
          />
          {seedOpen && (
            <label className="field puzzle-seed">
              Replay seed
              <input
                ref={seedField}
                value={seed}
                maxLength={80}
                autoComplete="off"
                disabled={!!pending}
                onChange={(event) => setSeed(event.target.value)}
              />
              <span className="hint">
                Tap a puzzle to play this seed. Leave it blank for a new puzzle.
              </span>
            </label>
          )}
        </div>
        <div className="puzzle-cards">
          {ORDER.filter((kind) => !offered || offered[kind]).map((kind) => {
            const solvedHere = count(kind, level);
            const levels = offered?.[kind] ?? LEVELS;
            const locked = !levels.includes(level);
            return (
              <button
                type="button"
                key={kind}
                ref={(element) => {
                  if (element) cards.current.set(kind, element);
                  else cards.current.delete(kind);
                }}
                className={`puzzle-card ${pending === kind ? 'action-pending' : ''}`}
                data-pattern={kind}
                disabled={!!pending || locked}
                onClick={() => void open(kind)}
              >
                <span className="puzzle-card-art" aria-hidden="true" />
                <span className="puzzle-card-text">
                  <span className="puzzle-card-name">{PATTERNS[kind]}</span>
                  <span className="puzzle-card-stat">
                    {locked
                      ? `Levels ${levels[0]} to ${levels.at(-1)}`
                      : `${solvedHere || 'None'} solved at level ${level}`}
                  </span>
                </span>
                {pending === kind ? (
                  <LoaderCircle
                    className="action-spinner puzzle-card-icon"
                    aria-hidden="true"
                  />
                ) : (
                  <Play
                    className="puzzle-card-icon"
                    size={18}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
        <div aria-live="polite" aria-atomic="true">
          {pending && (
            <p className="puzzle-loading">
              Finding a solvable puzzle for your chosen difficulty…
            </p>
          )}
          {error && <p className="error">{error}</p>}
        </div>
        <div className="puzzle-chooser-foot">
          <button
            type="button"
            className="quiet-link"
            aria-expanded={seedOpen}
            onClick={() => {
              const opening = !seedOpen;
              setSeedOpen(opening);
              if (opening) setTimeout(() => seedField.current?.focus(), 0);
              else setSeed('');
            }}
          >
            {seedOpen ? 'Close replay seed' : 'Open a replay seed'}
          </button>
          <p className="puzzle-record">
            {solved} {solved === 1 ? 'puzzle' : 'puzzles'} solved,{' '}
            {progress.unassisted.length} without hints.
          </p>
        </div>
      </div>
    </HubShell>
  );
}

/** Copies the puzzle's replay link and says so beside the button. */
function CopyReplayLink({
  puzzle,
  className = '',
}: {
  puzzle: StandalonePuzzle;
  className?: string;
}) {
  const [note, setNote] = useState('');
  const [copied, confirmCopied] = useConfirmed();
  return (
    <span className={`puzzle-copy ${className}`}>
      <button
        type="button"
        className="secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(puzzleUrl(puzzle).toString());
            setNote('Replay link copied.');
            confirmCopied();
          } catch {
            setNote('Copy this page’s address to share the puzzle.');
          }
        }}
      >
        {copied ? (
          <Check size={18} aria-hidden="true" className="tap-copied" />
        ) : (
          <Link2 size={18} aria-hidden="true" />
        )}
        Copy replay link
      </button>
      <output className="puzzle-copy-note">
        <span key={note} className="tap-note">
          {note}
        </span>
      </output>
    </span>
  );
}
