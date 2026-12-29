'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { LoadError, LoadingList } from '@/components/loading';
import { useDone } from '@/hooks/use-tap';
import { useDeeperPage } from '@/hooks/use-page-motion';
import { addAddress, changingPage, keepAddress } from '@/lib/page-change';
import {
  CAMPAIGN_GAMES,
  type AttemptView,
  type PuzzleSource,
} from '@/lib/puzzles/types';
import type { Pattern } from '@/lib/rite/types';
import { isPattern, isScored, type RoomGame } from '@/lib/puzzles/games';
import {
  addressOf,
  gameFrom,
  levelFrom,
  puzzleUrl,
  readAddress,
  type PuzzleAddress,
} from './address';
import { useAttempts, type OpenAttempt } from './attempt';
import { keptResult, NO_RESULT } from './kept-result';
import {
  rememberResult,
  waitingResult,
  rememberedGame,
  rememberGame,
} from './device';
import { useChosenLevel } from './chosen-level';
import { Leaderboard } from './leaderboard';
import { useOfferedGames } from './offered';
import { PlayingScreen } from './playing';
import { CampaignTab } from './campaign-tab';
import { ChallengeList } from './challenges';
import { ResultPanels } from './results';
import { ContinueButton, PlayTab } from './play-tab';
import { PuzzleRoom, type RoomTab } from './room';
import { SavedTab } from './saved-tab';
import { askToSave } from './saving';
import { usePuzzleShelf } from './shelf';

/** The tab each kind of puzzle is opened from. */
const TAB_OF = {
  challenge: 'play',
  free: 'play',
  campaign: 'campaign',
  saved: 'saved',
} as const;
/** The tabs an address can open with `tab=`, by every name in use for them. */
const LINKED_TABS = {
  saved: 'saved',
  leaderboard: 'leaderboard',
  ranks: 'leaderboard',
} as const;
/** Marks a history entry that the Puzzle Room added when it opened a puzzle. */
const FROM_CHOOSER = 'fearvillePuzzleFromChooser';

const NO_SHELF =
  'Your puzzles could not be loaded. Check your connection and try again.';

/** The puzzle after a solved one: another of its game and level, or the
 * campaign's next level. */
function onwardFrom(attempt: AttemptView) {
  const { source, pattern, level, stage = 1, stages = 1 } = attempt;
  if (source !== 'campaign')
    return {
      label: 'New Puzzle',
      wanted: { source: 'free' as const, pattern, level },
    };
  if (source === 'campaign' && stage < stages)
    return {
      label: 'Next level',
      wanted: { source, pattern, stage: stage + 1 },
    };
}
/** Solved or conceded, as far as the server has said. */
const over = ({ line }: OpenAttempt) => {
  const { solved, conceded } = line.view();
  return solved || conceded;
};
const CAMPAIGNS: readonly Pattern[] = CAMPAIGN_GAMES;

/**
 * The Puzzle Room: a choosing screen (the game, the difficulty and Play) and
 * a playing screen (Back, the board and its tools). Play adds a history
 * entry, so the browser's back returns to choosing; the playing screen's URL
 * is the puzzle's replay link.
 */
export function PuzzleArcade() {
  /** The puzzle on the playing screen; null is the choosing screen. */
  const [view, setView] = useState<PuzzleSource | null>(null);
  // A choice has no replay URL until the server has dealt the puzzle.
  const [dealing, setDealing] = useState(false);
  const [tab, setTab] = useState('play');
  const [wantedGame, setWantedGame] = useState<RoomGame>();
  /** This device's last game and level have been read. */
  const [remembered, setRemembered] = useState(false);
  const { games, levels, answered } = useOfferedGames();
  const game =
    wantedGame && games.includes(wantedGame) ? wantedGame : games.at(0);
  const {
    level,
    choose: chooseLevel,
    start: startLevels,
  } = useChosenLevel(game);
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
  const { shelf, failed, unsaved, refresh } = usePuzzleShelf(!view, leaving);
  /** The last puzzle on the screen: the room comes back to where it was. */
  const [left, setLeft] = useState<PuzzleAddress>();
  const [removeError, setRemoveError] = useState('');

  const chooseGame = useCallback((game: RoomGame) => {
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
    setDealing(false);
    if (!wanted) {
      cancel();
      setView((current) => {
        if (current) focusNext.current = 'game';
        return null;
      });
      return;
    }
    setView(wanted);
    setLeft(wanted);
    setTab(TAB_OF[wanted.source]);
    if (wanted.source === 'free') chooseLevel(wanted.pattern, wanted.level);
    if ('pattern' in wanted) chooseGame(wanted.pattern);
    focusNext.current = 'title';
    const back = waitingResult();
    const { puzzleResult, puzzleUnheard } = keptResult();
    const id =
      puzzleResult ?? (back?.search === location.search ? back.id : undefined);
    if (back?.challenge && id === back.id)
      keepAddress(location.href, { ...history.state, challengePicker: id });
    if (back) rememberResult(null);
    void open(id ? { id, unheard: puzzleUnheard } : wanted, 'url').then(
      (next) => next && setAttempt(next),
    );
  }, [cancel, chooseGame, chooseLevel, open, setAttempt]);

  useEffect(() => {
    const initialize = setTimeout(() => {
      const query = new URLSearchParams(window.location.search);
      setFromTable(query.get('from') === 'table');
      const linked = gameFrom(query.get('pattern'));
      startLevels({
        game: linked,
        level: levelFrom(query.get('level'), query.get('difficulty')),
      });
      setWantedGame(linked ?? rememberedGame());
      const opened = query.get('tab') ?? '';
      if (Object.hasOwn(LINKED_TABS, opened))
        setTab(LINKED_TABS[opened as keyof typeof LINKED_TABS]);
      setRemembered(true);
      follow();
    }, 0);
    window.addEventListener('popstate', follow);
    return () => {
      clearTimeout(initialize);
      window.removeEventListener('popstate', follow);
    };
  }, [follow, startLevels]);

  // Each screen starts at the top, with focus on its heading (playing) or on
  // the small picture of the game just left (choosing).
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    if (attempt?.view.solved || attempt?.view.conceded) {
      focusNext.current = null;
      return;
    }
    if (target === 'title' && !title.current) return;
    focusNext.current = null;
    window.scrollTo(0, 0);
    const to =
      target === 'title'
        ? title.current
        : (chosen.current ?? screen.current?.querySelector('h1'));
    to?.focus({ preventScroll: true });
  }, [view, attempt]);

  const show = (next: OpenAttempt) => {
    focusNext.current = 'title';
    setAttempt(next);
    setView(addressOf(next.view));
    setLeft(addressOf(next.view));
  };
  /** Opens a puzzle from the Puzzle Room, a step back away from it. */
  const play = async (wanted: PuzzleSource) => {
    focusNext.current = 'title';
    setDealing(true);
    setView(wanted);
    const next = await open(wanted, 'play');
    // The viewer has pressed on to another page meanwhile.
    if (!next || changingPage()) return;
    setDealing(false);
    show(next);
    addAddress(puzzleUrl(addressOf(next.view)), { [FROM_CHOOSER]: true });
  };
  /** Opens a puzzle in the place of the one on the screen. */
  const replace = async (wanted: PuzzleSource | { id: string }, on = false) => {
    const next = await open(
      wanted,
      on ? 'next' : 'play',
      on ? finishNext : undefined,
    );
    if (!next || changingPage()) return;
    show(next);
    keepAddress(puzzleUrl(addressOf(next.view)), {
      ...window.history.state,
      ...NO_RESULT,
    });
  };
  const back = () => {
    if (dealing) {
      cancel();
      focusNext.current = 'game';
      setDealing(false);
      setView(null);
      return;
    }
    if (window.history.state?.[FROM_CHOOSER]) {
      window.history.back();
      return;
    }
    // Arrived on the puzzle's URL: go to choosing without leaving the site.
    addAddress('/puzzles');
    follow();
  };
  /** After a conceded puzzle: a free one, at a level this game has. */
  const another = (view: AttemptView): PuzzleSource => ({
    source: 'free',
    pattern: view.pattern,
    level:
      view.source === 'campaign' && levels(view.pattern)?.includes(level)
        ? level
        : view.level,
  });
  const unfinished = shelf?.unfinished.find((row) => row.pattern === game);

  if (view) {
    const hint =
      view.source === 'saved'
        ? shelf?.saved.find((row) => row.id === view.save)
        : view.source === 'challenge'
          ? shelf?.challenges?.find((row) => row.id === view.challenge)
          : undefined;
    return (
      <PlayingScreen
        address={view}
        hint={hint}
        onRetry={() => (dealing ? void play(view) : follow())}
        attempt={attempt}
        busy={!!pending}
        next={pending === 'next' ? 'sending' : nextDone ? 'done' : 'idle'}
        error={error}
        screen={screen}
        title={title}
        onBack={back}
        onward={attempt ? onwardFrom(attempt.view) : undefined}
        onOnward={(wanted) => void replace(wanted, true)}
        another={attempt ? another(attempt.view) : undefined}
        onAgain={() =>
          void replace(
            attempt && view.source !== 'campaign' && over(attempt)
              ? {
                  source: 'free',
                  pattern: attempt.view.pattern,
                  level: attempt.view.level,
                  replayOf: attempt.view.id,
                }
              : view,
          )
        }
        onReopen={({ id }) => void replace({ id })}
        onLeave={onLeave}
      />
    );
  }
  const campaigns = CAMPAIGNS.filter((kind) => games.includes(kind));
  const scored = games.filter(isScored);
  const campaign =
    campaigns.find((kind) => kind === game) ?? campaigns.at(0) ?? 'board';
  const turn = campaigns.indexOf(campaign) + 1;
  const trouble = failed && !shelf ? NO_SHELF : '';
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
          onLevel={(next) => game && chooseLevel(game, next)}
          levels={levels(game)}
          challenges={
            <ChallengeList
              rows={shelf?.challenges ?? []}
              refresh={refresh}
              onOpen={(challenge) =>
                void play({ source: 'challenge', challenge })
              }
              busy={!!pending}
            />
          }
          onPlay={(pattern) => {
            rememberGame(pattern);
            void play({ source: 'free', pattern, level });
          }}
          stats={
            shelf?.results &&
            game !== 'ritual' &&
            (!game || isPattern(game)) && (
              <ResultPanels
                rows={shelf.results.filter((r) => r.pattern === game)}
                level={level}
              />
            )
          }
          continued={
            unfinished && (
              <ContinueButton
                active={unfinished.active}
                disabled={!!pending}
                onClick={() => {
                  chooseLevel(unfinished.pattern, unfinished.level);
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
    ...(campaigns.length
      ? [
          {
            id: 'campaign',
            label: 'Campaign',
            content: () => (
              <CampaignTab
                game={campaign}
                others={[
                  ...campaigns.slice(turn),
                  ...campaigns.slice(0, turn - 1),
                ]}
                progress={shelf?.campaign.find(
                  ({ pattern }) => pattern === campaign,
                )}
                busy={!!pending}
                error={error || trouble}
                left={left?.source === 'campaign' ? left.stage : undefined}
                back={chosen}
                onGame={chooseGame}
                onPlay={(stage) =>
                  void play({ source: 'campaign', pattern: campaign, stage })
                }
              />
            ),
          },
        ]
      : []),
    {
      id: 'saved',
      label: 'Saved',
      content: () =>
        !shelf ? (
          failed ? (
            <LoadError message={NO_SHELF} retry={refresh} />
          ) : (
            <LoadingList />
          )
        ) : (
          <SavedTab
            saved={shelf?.saved}
            busy={!!pending}
            error={error || removeError || unsaved || trouble}
            left={left?.source === 'saved' ? left.save : undefined}
            back={chosen}
            onPlay={(save) => void play({ source: 'saved', save })}
            onRemove={async (save) => {
              const said = await askToSave({ action: 'remove', save });
              setRemoveError(said.error ?? '');
              await refresh();
              return !said.error;
            }}
          />
        ),
    },
    {
      id: 'leaderboard',
      label: 'Leaderboard',
      content: () => (
        <Leaderboard
          games={scored.length ? scored : CAMPAIGNS}
          game={game}
          onGame={chooseGame}
          signedIn={shelf?.signedIn}
        />
      ),
    },
  ];
  return (
    <PuzzleRoom
      tabs={tabs}
      tab={tab}
      onTab={(next) => {
        cancel();
        setTab(next);
      }}
      fromTable={fromTable}
      screen={screen}
    />
  );
}
