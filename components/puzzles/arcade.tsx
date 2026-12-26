'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useDone } from '@/hooks/use-tap';
import { useDeeperPage } from '@/hooks/use-page-motion';
import { addAddress, changingPage, keepAddress } from '@/lib/page-change';
import type { AttemptView, PuzzleSource } from '@/lib/puzzles/types';
import type { Pattern } from '@/lib/rite/types';
import type { Level } from '@/lib/rite/levels';
import {
  addressOf,
  gameFrom,
  levelFrom,
  puzzleUrl,
  readAddress,
  type PuzzleAddress,
} from './address';
import { useAttempts, type OpenAttempt } from './attempt';
import {
  rememberedGame,
  rememberedLevel,
  rememberGame,
  rememberLevel,
} from './device';
import { useOfferedGames } from './offered';
import { PlayingScreen } from './playing';
import { ContinueButton, PlayTab } from './play-tab';
import { PuzzleRoom, type RoomTab } from './room';
import { usePuzzleShelf } from './shelf';

/** Marks a history entry that the Puzzle Room added when it opened a puzzle. */
const FROM_CHOOSER = 'fearvillePuzzleFromChooser';

/** The puzzle after a solved one: another of its game and level. */
const onwardFrom = ({ source, pattern, level }: AttemptView) =>
  source === 'free'
    ? { label: 'Next puzzle', wanted: { source, pattern, level } }
    : undefined;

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
  const {
    attempt,
    setAttempt,
    pending,
    error,
    open,
    cancel,
    leaving,
    onLeave,
  } = useAttempts();
  // Next puzzle shows Done before the new puzzle takes the screen.
  const [nextDone, finishNext] = useDone();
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
  const { shelf } = usePuzzleShelf(!view, leaving);

  const chooseLevel = useCallback((level: Level) => {
    setLevel(level);
    rememberLevel(level);
  }, []);
  const chooseGame = useCallback((game: Pattern) => {
    setWantedGame(game);
    rememberGame(game);
  }, []);

  // Show the screen the address names: the choosing screen, or the puzzle, as
  // it was left if it is unfinished. A puzzle that leaves the screen is left.
  const follow = useCallback(() => {
    // A step back to another page is not this screen's to follow.
    if (window.location.pathname !== '/puzzles') return;
    const wanted = readAddress(window.location.search);
    setAttempt(null);
    if (!wanted) {
      cancel();
      setView((current) => {
        if (current) focusNext.current = 'game';
        return null;
      });
      return;
    }
    setView(wanted);
    if (wanted.source === 'free') {
      chooseLevel(wanted.level);
      chooseGame(wanted.pattern);
    }
    focusNext.current = 'title';
    void open(wanted, 'url').then((next) => next && setAttempt(next));
  }, [cancel, chooseGame, chooseLevel, open, setAttempt]);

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
  }, [view, attempt]);

  const show = (next: OpenAttempt) => {
    focusNext.current = 'title';
    setAttempt(next);
    setView(addressOf(next.view));
  };
  /** Opens a puzzle from the Puzzle Room, a step back away from it. */
  const play = async (wanted: PuzzleSource) => {
    const next = await open(wanted, 'play');
    // The viewer has pressed on to another page meanwhile.
    if (!next || changingPage()) return;
    show(next);
    addAddress(puzzleUrl(addressOf(next.view)), { [FROM_CHOOSER]: true });
  };
  /** Opens a puzzle in the place of the one on the screen. */
  const replace = async (wanted: PuzzleSource | { id: string }, on = false) => {
    const next = await open(wanted, on ? 'next' : 'play');
    if (!next) return;
    if (on) await finishNext();
    if (changingPage()) return;
    show(next);
    keepAddress(puzzleUrl(addressOf(next.view)), window.history.state);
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
  const unfinished = shelf?.unfinished.find((row) => row.pattern === game);

  if (view)
    return (
      <PlayingScreen
        address={view}
        attempt={attempt}
        busy={!!pending}
        next={pending === 'next' ? 'sending' : nextDone ? 'done' : 'idle'}
        error={error}
        screen={screen}
        title={title}
        onBack={back}
        onward={attempt ? onwardFrom(attempt.view) : undefined}
        onOnward={(wanted) => void replace(wanted, true)}
        onAgain={() => void replace(view)}
        onReopen={({ id }) => void replace({ id })}
        onLeave={onLeave}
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
          onPlay={(pattern) => {
            rememberGame(pattern);
            void play({ source: 'free', pattern, level });
          }}
          continued={
            unfinished && (
              <ContinueButton
                active={unfinished.active}
                disabled={!!pending}
                onClick={() => {
                  chooseLevel(unfinished.level);
                  void play({ source: 'free', ...unfinished });
                }}
              />
            )
          }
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
