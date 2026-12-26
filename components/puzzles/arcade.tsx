'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useDone } from '@/hooks/use-tap';
import { useDeeperPage } from '@/hooks/use-page-motion';
import { addAddress, changingPage, keepAddress } from '@/lib/page-change';
import type { Pattern } from '@/lib/rite/types';
import type { StandalonePuzzle } from '@/lib/rite/puzzle';
import type { Level } from '@/lib/rite/levels';
import {
  gameFrom,
  identity,
  levelFrom,
  matches,
  puzzleUrl,
  readAddress,
  type PuzzleAddress,
} from './address';
import {
  recordSolve,
  rememberedGame,
  rememberedLevel,
  rememberGame,
  rememberLevel,
} from './device';
import { useOfferedGames, usePuzzle } from './use-puzzles';
import { PlayingScreen } from './playing';
import { PlayTab } from './play-tab';
import { PuzzleRoom, type RoomTab } from './room';

/** Marks a history entry that Play added from the choosing screen. */
const FROM_CHOOSER = 'fearvillePuzzleFromChooser';

const addressOf = (puzzle: StandalonePuzzle): PuzzleAddress => ({
  pattern: puzzle.pattern,
  level: puzzle.level,
  seed: puzzle.seed,
  revision: puzzle.revision,
});

/**
 * The Puzzle Room: a choosing screen (the game, the difficulty and Play) and
 * a playing screen (Back, the board and its tools). Play adds a history
 * entry, so the browser's back returns to choosing; the playing screen's URL
 * is the puzzle's replay link.
 */
export function PuzzleArcade() {
  /** The puzzle on the playing screen; null is the choosing screen. */
  const [view, setView] = useState<PuzzleAddress | null>(null);
  const [tab, setTab] = useState('play');
  const [level, setLevel] = useState<Level>(1);
  const [wantedGame, setWantedGame] = useState<Pattern>();
  /** This device's last game and level have been read. */
  const [remembered, setRemembered] = useState(false);
  const { games, levels, answered } = useOfferedGames();
  const game =
    wantedGame && games.includes(wantedGame) ? wantedGame : games.at(0);
  const { puzzle, setPuzzle, pending, error, generate, cancel } = usePuzzle();
  // Next puzzle shows Done before the new puzzle takes the screen.
  const [nextDone, finishNext] = useDone();
  const [saveNote, setSaveNote] = useState('');
  const [solvedId, setSolvedId] = useState('');
  // Opened from a table's Game tab: the choosing screen offers the way back.
  const [fromTable, setFromTable] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const chosen = useRef<HTMLButtonElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  // A puzzle slides in over the choosing screen, and Back slides it out;
  // the effect below moves focus and scroll.
  useDeeperPage(!!view, () => screen.current?.closest('main') ?? null, {
    focus: false,
    scroll: false,
  });
  // Where focus goes once the next screen has rendered.
  const focusNext = useRef<'game' | 'title' | null>(null);
  const puzzleRef = useRef(puzzle);
  useEffect(() => {
    puzzleRef.current = puzzle;
  }, [puzzle]);

  const chooseLevel = useCallback((level: Level) => {
    setLevel(level);
    rememberLevel(level);
  }, []);
  const chooseGame = useCallback((game: Pattern) => {
    setWantedGame(game);
    rememberGame(game);
  }, []);

  // Show the screen the address names: the choosing screen, or the puzzle a
  // replay URL names (generated again unless it is the one already open).
  const follow = useCallback(() => {
    // A step back to another page is not this screen's to follow.
    if (window.location.pathname !== '/puzzles') return;
    const wanted = readAddress(window.location.search);
    if (!wanted) {
      cancel();
      setView((current) => {
        if (current) focusNext.current = 'game';
        return null;
      });
      return;
    }
    setView(wanted);
    setSolvedId('');
    chooseLevel(wanted.level);
    chooseGame(wanted.pattern);
    focusNext.current = 'title';
    if (!matches(puzzleRef.current, wanted)) {
      setPuzzle(null);
      setSaveNote('');
      void generate(wanted, 'url').then((next) => next && setPuzzle(next));
    }
  }, [cancel, chooseGame, chooseLevel, generate, setPuzzle]);

  useEffect(() => {
    const initialize = setTimeout(() => {
      const query = new URLSearchParams(window.location.search);
      setFromTable(query.get('from') === 'table');
      setLevel(
        levelFrom(query.get('level'), query.get('difficulty')) ??
          rememberedLevel() ??
          1,
      );
      setWantedGame(gameFrom(query.get('pattern')) ?? rememberedGame());
      setRemembered(true);
      follow();
    }, 0);
    window.addEventListener('popstate', follow);
    return () => {
      clearTimeout(initialize);
      window.removeEventListener('popstate', follow);
    };
  }, [follow]);

  // Each screen starts at the top, with focus on its heading (playing) or on
  // the small picture of the game just left (choosing).
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    if (target === 'title' && !title.current) return;
    focusNext.current = null;
    window.scrollTo(0, 0);
    (target === 'title' ? title : chosen).current?.focus({
      preventScroll: true,
    });
  }, [view, puzzle]);

  const show = (next: StandalonePuzzle) => {
    setSolvedId('');
    setSaveNote('');
    focusNext.current = 'title';
    setPuzzle(next);
    setView(addressOf(next));
  };
  const play = async (pattern: Pattern) => {
    const next = await generate({ pattern, level }, 'play');
    // The viewer has pressed on to another page meanwhile.
    if (!next || changingPage()) return;
    rememberGame(pattern);
    show(next);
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
  const nextPuzzle = async ({ pattern, level }: StandalonePuzzle) => {
    const next = await generate({ pattern, level }, 'next');
    if (!next) return;
    await finishNext();
    if (changingPage()) return;
    show(next);
    keepAddress(puzzleUrl(next), window.history.state);
  };

  if (view)
    return (
      <PlayingScreen
        address={view}
        puzzle={matches(puzzle, view) ? puzzle : null}
        busy={!!pending}
        next={pending === 'next' ? 'sending' : nextDone ? 'done' : 'idle'}
        error={error}
        saveNote={saveNote}
        solvedId={solvedId}
        screen={screen}
        title={title}
        onBack={back}
        onNext={(current) => void nextPuzzle(current)}
        onSolved={(solved, { hints }) => {
          setSolvedId(identity(solved));
          setSaveNote(
            recordSolve(solved, hints)
              ? 'Saved on this device.'
              : 'This browser could not save your progress.',
          );
        }}
        onRestart={() => setSolvedId('')}
      />
    );

  const tabs: RoomTab[] = [
    {
      id: 'play',
      label: 'Play',
      content: () => (
        <PlayTab
          games={games}
          game={game}
          // Only the chosen game's big picture is ever loaded.
          ready={remembered && (!wantedGame || wantedGame === game || answered)}
          onGame={chooseGame}
          level={level}
          onLevel={chooseLevel}
          levels={levels(game)}
          onPlay={(pattern) => void play(pattern)}
          pending={!!pending}
          error={error}
          chosen={chosen}
        />
      ),
    },
  ];
  return (
    <PuzzleRoom
      tabs={tabs}
      tab={tab}
      onTab={setTab}
      fromTable={fromTable}
      screen={screen}
    />
  );
}
