'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { RotateCcw } from 'lucide-react';
import { SoulsPlayer } from './souls-player';
import { SealPlayer } from './seal-player';
import { SpellPlayer } from './spell-player';
import { useReducedMotion } from '@/hooks/use-motion';
import type { RoomGame } from '@/lib/puzzles/games';
import type { Vial } from '@/lib/rite/types';
import { boardSize } from '@/lib/rite/board';
import { sameShelves } from '@/lib/rite/vials';
import { slideLength, slideSound } from '@/lib/rite/motion';
import { clockText } from '@/lib/puzzles/clock';
import type { AttemptLine, LineView } from '@/lib/puzzles/line';
import {
  altarStep,
  atStart,
  canUndo,
  CHECK,
  placeStep,
  pourStep,
  replay,
  RESET,
  slideStep,
  startRun,
  takeStep,
  UNDO,
  type OpenPuzzle,
  type Position,
  type Run,
} from '@/lib/puzzles/run';
import { EscapeBoard } from '@/components/rite/escape-board';
import { PlaceArt, CharacterArt, ActivityArt } from '@/components/rite/art';
import { KILLING } from '@/lib/rite/grid/vocabulary';
import { culpritLine, culpritOf } from '@/lib/rite/placing';
import { NO_NOTES } from '@/lib/rite/case-notes';
import type { AttemptNotes } from '@/lib/puzzles/types';
import { CaseStory, useCaseStory } from '@/components/rite/case/story';
import { CasePuzzle } from './case';
import { LaboratoryPuzzle, DivinationPuzzle } from './controls';
import { HowToPlayText } from './how-to-play';
import { PuzzleTools, ResetButton } from './tools';
import { Spoken, useSpoken } from '@/components/rite/spoken';
import { SolvedBurst, useSolvedMoment } from '@/components/rite/solved-moment';
import { EscapeEnding, useEscapeEnding } from '@/components/rite/escape-ending';
import { playSound } from '@/components/hub/sound';
import type { SoundEvent } from '@/lib/sound/events';
import { haptic } from '@/lib/native/bridge';
import { useLine } from './attempt';
import { PuzzleClock } from './clock';

/** Each puzzle's move sound, as in the Night Rite. The laboratory's shelves
 * sound their own pours. */
export const MOVE_SOUND: Partial<Record<RoomGame, SoundEvent>> = {
  board: 'rite.move.escape',
  grid: 'rite.move.sphinx',
  ritual: 'rite.move.ritual',
};

type PlayerProps = {
  pattern: RoomGame;
  puzzle: OpenPuzzle;
  /** Where the attempt stands as it opens: from its start when left out. */
  opening?: {
    steps: string[];
    moves: number;
    checks: number;
    solved?: boolean;
    notes?: AttemptNotes;
  };
  /** An attempt's line to the server, which answers its checks and keeps its
      clock. Without one the puzzle is played on this page alone. */
  line?: AttemptLine;
  /** Answers a check where there is no line. */
  judge?: (position: Position) => boolean;
  /** What stands in the puzzle's place while its clock is stopped. */
  paused?: (view: LineView) => ReactNode;
  /**
   * The next steps the Solved card offers under its summary; `kept` once the
   * server has the solve. Without them the card offers Play again.
   */
  solvedActions?: (kept: boolean) => ReactNode;
  /** Only the puzzle and its tools: no counts, clock, pause or score. */
  plain?: boolean;
};

/**
 * The tools' height, set on the player as `--puzzle-dock-height`, for a
 * control that must stay on screen just above them.
 */
function useDockHeight(shown: boolean) {
  const dock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = dock.current;
    const player = element?.parentElement;
    if (!element || !player || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() =>
      player.style.setProperty(
        '--puzzle-dock-height',
        `${element.offsetHeight}px`,
      ),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [shown]);
  return dock;
}

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** The attempt as it is played: the steps, their sounds and their notices. */
function useRun({ pattern, puzzle, opening, line, judge }: PlayerProps) {
  const [run, setRun] = useState((): Run => {
    const run = opening && replay(puzzle, opening.steps, opening);
    // Only the server knows whether a check was right.
    return run
      ? { ...run, solved: run.solved || !!opening.solved }
      : startRun(puzzle);
  });
  // Arrow keys pressed in a row on one Escape block count as one move, like a
  // swipe: the block, and the attempt before the first of them.
  const [nudging, setNudging] = useState<{ block: string; before: Run }>();
  const [notice, setNotice] = useState('');
  const { said, say } = useSpoken();
  const [asking, setAsking] = useState(false);
  // When this attempt was solved: names the solve, so that its solved moment
  // plays once.
  const [solvedAt, setSolvedAt] = useState(0);
  // A new number for each fresh start: a reset puts every control back.
  const [reset, setReset] = useState(0);
  const [wrong, setWrong] = useState(0);

  // A pointer sample can cross several squares before React paints again.
  const latest = useRef(run);
  const settle = (next: Run) => {
    latest.current = next;
    setRun(next);
    setNotice('');
    if (next.solved) setSolvedAt(Date.now());
  };
  /** The move sound for going from the present position to `next`. */
  const sound = (next: Position) => {
    const event = MOVE_SOUND[pattern];
    if (event)
      playSound(
        event,
        undefined,
        puzzle.board &&
          slideSound(slideLength(run.position.blocks, next.blocks)),
      );
  };
  /** A move the puzzle does not allow: the refusal sound and vibration. */
  const buzz = () => {
    playSound('rite.illegal');
    haptic('error');
  };
  /** The same with its reason, where the board alone does not show it. */
  const refused = (reason: string) => {
    setNotice(reason);
    buzz();
  };
  const move = (step: string, block = '') => {
    if (latest.current.solved || asking) return;
    const on =
      block && nudging?.block === block && (!line || line.amendable)
        ? nudging.before
        : undefined;
    const next = takeStep(puzzle, on ?? latest.current, step);
    if (!next) {
      // Back where the nudges began is no move at all.
      if (!on) return;
      line?.amend(null);
      sound(on.position);
      setNudging(undefined);
      return settle(on);
    }
    if (on) line?.amend(step, next.solved);
    else line?.push(step, next.solved ? 'solve' : block ? 'nudge' : undefined);
    setNudging(
      block && !next.solved ? { block, before: on ?? run } : undefined,
    );
    // The move that solves the puzzle has its own sound too: the solved sound
    // starts once the slide has landed or the pour has played.
    sound(next.position);
    settle(next);
  };
  const undo = () => {
    const next = takeStep(puzzle, latest.current, UNDO);
    if (!next) return;
    line?.push(UNDO);
    // An Escape block slides back, so it sounds like a slide.
    if (puzzle.board) sound(next.position);
    setNudging(undefined);
    settle(next);
    setNotice('Last move undone.');
  };
  const restart = () => {
    const next = takeStep(puzzle, latest.current, RESET);
    if (next) line?.push(RESET);
    setNudging(undefined);
    settle(next ?? startRun(puzzle));
    setSolvedAt(0);
    setReset(reset + 1);
    say('Puzzle reset.');
  };
  const check = async () => {
    const checked = takeStep(puzzle, run, CHECK, line ? undefined : judge);
    if (!checked) return;
    setNotice('');
    setAsking(true);
    const right = line ? await line.check() : checked.solved;
    setAsking(false);
    settle({ ...checked, solved: right });
    if (right) return;
    setWrong(wrong + 1);
    // The case's own board says what a wrong check means.
    if (puzzle.grid) return void playSound('case.wrong');
    playSound('puzzle.failed');
    setNotice(
      'The ritual falters. Check each omen and apply the inscription in order.',
    );
  };
  return {
    run,
    notice,
    setNotice,
    said,
    say,
    asking,
    solvedAt,
    reset,
    wrong,
    move,
    undo,
    restart,
    check: () => void check(),
    buzz,
    refused,
  };
}

function escapeKey(props: PlayerProps, solve: string | null) {
  return props.puzzle.board
    ? (solve ?? (props.opening?.solved ? 'restored' : null))
    : null;
}
/** What the board itself says when it is solved. */
const endingTitle = ({ souls, seal }: OpenPuzzle) =>
  souls ? 'The souls are at rest' : seal ? 'The barrier holds' : undefined;
/** What it took, for a screen reader. */
function countText(puzzle: OpenPuzzle, { moves, checks }: Run) {
  if (puzzle.spell) return plural(moves, 'word', 'words');
  return canUndo(puzzle)
    ? plural(moves, 'move', 'moves')
    : plural(checks, 'check', 'checks');
}

function ResultTitle({
  title,
  id,
  scored,
  culprit,
}: {
  title?: string;
  id: string;
  scored: boolean;
  culprit: ReturnType<typeof culpritOf>;
}) {
  return (
    <>
      <h2
        id={id}
        aria-describedby={scored ? 'puzzle-score-summary' : undefined}
        tabIndex={-1}
      >
        {title ?? (scored ? 'Puzzle solved' : 'Solved')}
      </h2>
      {culprit && (
        <div className={scored ? 'gazette' : undefined}>
          {scored && <div>The Fearville Gazette</div>}
          <p className="puzzle-culprit">{culpritLine(culprit)}</p>
          {scored && (
            <div className="gazette-scene" aria-hidden="true">
              <PlaceArt place={culprit.location} />
              <CharacterArt character={culprit.character} />
              <ActivityArt activity={KILLING} />
            </div>
          )}
        </div>
      )}
    </>
  );
}
/** The clock has already stopped. Restoring a solved attempt goes straight
 * to its result, and a server acknowledgement cannot restart the finale. */
function useBoardFinale(solvedAt: number) {
  const reduced = useReducedMotion();
  const [finished, setFinished] = useState(0);
  const playing = !!solvedAt && finished !== solvedAt && !reduced;
  useEffect(() => {
    if (!solvedAt || finished === solvedAt) return;
    const finish = () => setFinished(solvedAt);
    const timer = setTimeout(
      finish,
      reduced ? 0 : Math.max(0, solvedAt + 2000 - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [solvedAt, finished, reduced]);
  return playing;
}

function useBoardMotion(
  props: PlayerProps,
  done: boolean,
  covered: boolean,
  solvedAt: number,
  solve: string | null,
) {
  const { puzzle } = props;
  const roomBoard = puzzle.souls ?? puzzle.seal;
  const timed = useBoardFinale(roomBoard ? solvedAt : 0);
  // Spellcaster says itself when its last word has played to the end.
  const [ended, setEnded] = useState(false);
  if (ended && !solvedAt) setEnded(false);
  const finale = puzzle.spell ? !!solvedAt && !ended : timed;
  const solving = useSolvedMoment(
    puzzle.board || roomBoard || finale ? null : solve,
  );
  const [entry, setEntry] = useState(
    !props.opening?.steps.length && !props.opening?.moves && !done && !covered,
  );
  if (covered && entry) setEntry(false);
  return { entry, finale, solving, end: () => setEnded(true) };
}

/**
 * Spellcaster's clock waits until its drawings are here and the cauldron has
 * thrown the puzzle out. `on` says whether this board does.
 */
function useWaiting(line: AttemptLine | undefined, on: boolean) {
  const [waiting, setWaiting] = useState(on);
  const held = useRef(on);
  useEffect(() => {
    if (held.current) line?.pause();
  }, [line]);
  /** The clock goes on, unless the player paused or is somewhere else. */
  const stop = useCallback(
    (go: boolean) => {
      if (!held.current) return;
      held.current = false;
      setWaiting(false);
      if (go && document.visibilityState !== 'hidden') line?.resume();
    },
    [line],
  );
  return { waiting, stop };
}

function RoomBoard({
  puzzle,
  play,
  entry,
  onReady,
  onEnded,
}: {
  puzzle: OpenPuzzle;
  play: ReturnType<typeof useRun>;
  entry: boolean;
  onReady: () => void;
  onEnded: () => void;
}) {
  const { position, solved } = play.run;
  const controls = {
    entry,
    disabled: solved,
    send: play.move,
    reset: play.reset,
  };
  if (puzzle.souls && position.souls)
    return (
      <SoulsPlayer board={puzzle.souls} state={position.souls} {...controls} />
    );
  if (puzzle.seal && position.seal)
    return (
      <SealPlayer board={puzzle.seal} state={position.seal} {...controls} />
    );
  if (puzzle.spell && position.spell)
    return (
      <SpellPlayer
        key={play.reset}
        board={puzzle.spell}
        state={position.spell}
        send={play.move}
        disabled={solved}
        say={play.say}
        entry={entry}
        onReady={onReady}
        onEnded={onEnded}
      />
    );
  return null;
}

export function PuzzlePlayer(props: PlayerProps) {
  const { pattern, puzzle, line, solvedActions, plain } = props;
  const view = useLine(line);
  const play = useRun(props);
  const { run, notice, asking, solvedAt, reset, refused } = play;
  const { position, checks } = run;
  const done = run.solved;
  const { waiting, stop } = useWaiting(line, !!puzzle.spell && !done);
  const covered =
    !plain && !waiting && !!view && !view.running && !view.solved && !done;
  const [notes, setNotes] = useState({
    ...NO_NOTES,
    ...props.opening?.notes,
  });
  // A player's first case opens with the story, and its clock waits.
  const [telling, start] = useCaseStory(
    !!puzzle.grid && !done && !props.opening?.steps.length,
  );
  useEffect(() => {
    if (telling) line?.pause();
  }, [telling, line]);
  const solvedId = useId();
  const solvedCard = useRef<HTMLElement>(null);
  const dock = useDockHeight(!covered);
  // The laboratory's vials as they last stood still: the pour that solves the
  // puzzle plays to its end before the puzzle shows as solved.
  const [rested, setRested] = useState<Vial[]>();
  const solved =
    done && (!puzzle.lab || (!!rested && sameShelves(rested, position.vials)));
  const solve = solved && solvedAt ? `puzzle-solved:${solvedAt}` : null;
  const { entry, finale, solving, end } = useBoardMotion(
    props,
    done,
    covered,
    solvedAt,
    solve,
  );
  // Escape Fearville plays its own ending, and shows its result after it.
  const { phase, ending, live } = useEscapeEnding(
    escapeKey(props, solve),
    puzzle.board && position.blocks,
  );
  const scored = !!line && !plain && pattern !== 'ritual';
  const result = solved && !ending && !finale;
  // The Solved card takes the tools' place: bring it into view and move
  // focus to its heading, so the result is read out.
  useEffect(() => {
    if (!result) return;
    const card = solvedCard.current;
    if (!card) return;
    card.scrollIntoView?.({ block: 'nearest' });
    card.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }, [result]);
  // The pause screen had focus; the clock that opens it takes it back.
  const player = useRef<HTMLDivElement>(null);
  const wasCovered = useRef(covered);
  useEffect(() => {
    if (wasCovered.current && !covered)
      player.current
        ?.querySelector<HTMLElement>('.puzzle-clock')
        ?.focus({ preventScroll: true });
    wasCovered.current = covered;
  }, [covered]);
  if (telling)
    return (
      <CaseStory
        onStart={() => {
          start();
          line?.resume();
        }}
      />
    );
  if (covered) return props.paused?.(view);

  const culprit = culpritOf(position.placements);
  const undoes = canUndo(puzzle);
  const stuck = view?.offline
    ? asking
      ? 'No connection. Your answer is checked as soon as it is back.'
      : 'No connection. Play on: your moves are sent as soon as it is back.'
    : '';
  const resetOff = done || asking || atStart(puzzle, position);
  const resetButton = <ResetButton off={resetOff} onReset={play.restart} />;
  return (
    <div
      className={`puzzle-player ${result ? 'puzzle-player-complete' : ''}`}
      ref={player}
      data-pattern={pattern}
      data-solving={solving || undefined}
      data-ending={ending || undefined}
    >
      {!plain && (
        <Metrics
          puzzle={puzzle}
          run={run}
          line={line}
          view={view}
          onPause={() => stop(false)}
        />
      )}
      <HowToPlayText pattern={pattern} seal={puzzle.seal} />
      <div className="puzzle-board">
        {solving && <SolvedBurst />}
        <RoomBoard
          puzzle={puzzle}
          play={play}
          entry={entry}
          onReady={() => stop(true)}
          onEnded={end}
        />
        {puzzle.board && (
          <div className="escape-puzzle">
            <EscapeBoard
              key={reset}
              named
              blocks={position.blocks}
              size={boardSize(puzzle.board)}
              solved={solved}
              ending={<EscapeEnding phase={phase} clear />}
              onMove={(id, x, y, nudge) => {
                const block = position.blocks.find((b) => b.id === id);
                if (block)
                  play.move(slideStep(block, { x, y }), nudge ? id : '');
              }}
              onBlocked={play.buzz}
            />
          </div>
        )}
        {puzzle.lab && (
          <LaboratoryPuzzle
            key={reset}
            vials={position.vials}
            disabled={done}
            onPour={({ from, to }) => play.move(pourStep(from, to))}
            say={play.say}
            onPicked={() => play.setNotice('')}
            onRefused={refused}
            onRest={setRested}
          />
        )}
        {puzzle.grid && (
          <CasePuzzle
            puzzle={puzzle.grid}
            placements={position.placements}
            notes={notes}
            checks={checks}
            wrong={play.wrong}
            asking={asking}
            solved={solved}
            reset={resetButton}
            notice={
              <div aria-live="polite">
                {stuck && <p className="puzzle-feedback">{stuck}</p>}
              </div>
            }
            onPlace={(placements) => play.move(placeStep(placements))}
            onNotes={(next) => {
              setNotes(next);
              line?.note(next);
            }}
            onCheck={play.check}
          />
        )}
        {puzzle.ritual && (
          <DivinationPuzzle
            key={reset}
            puzzle={puzzle.ritual}
            altar={position.altar}
            disabled={done || asking}
            onChange={(altar) => play.move(altarStep(altar))}
            onCheck={play.check}
            reset={resetButton}
          />
        )}
      </div>
      {/* Notices and the tools travel together: on phones they rest on
          the bottom edge. */}
      <div className="puzzle-dock" ref={dock}>
        <div className="puzzle-notes" aria-live="polite" aria-atomic="true">
          {!puzzle.grid && (stuck || notice) && (
            <p className="puzzle-feedback">{stuck || notice}</p>
          )}
        </div>
        {/* From the solving move on the tools take no taps. While the solved
            moment plays they fade out under the rising card; an Escape
            board's fade before its card shows. */}
        {undoes && (!result || solving) && (
          <PuzzleTools
            undoOff={!run.trail.length}
            resetOff={resetOff}
            leaving={done}
            onUndo={play.undo}
            onReset={play.restart}
          />
        )}
      </div>
      <Spoken said={play.said} />
      {result && (
        <section
          className="puzzle-solved"
          data-rising={live || undefined}
          aria-labelledby={solvedId}
          ref={solvedCard}
        >
          <ResultTitle
            title={endingTitle(puzzle)}
            id={solvedId}
            scored={scored}
            culprit={culprit}
          />
          {!plain && (
            <p className={scored ? 'sr-only' : undefined}>
              {countText(puzzle, run)}
              {view && ` in ${clockText(view.active)}`}.
            </p>
          )}
          {view && !view.solved && view.offline && (
            <p role="alert">
              No connection. Your result is not in yet; trying again…
            </p>
          )}
          {solvedActions ? (
            solvedActions(!view || view.solved)
          ) : (
            <div className="puzzle-solved-actions">
              <button
                type="button"
                className="secondary"
                onClick={play.restart}
              >
                <RotateCcw size={18} aria-hidden="true" />
                Play again
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

/** The moves or checks so far, and the clock. */
function Metrics({
  puzzle,
  run,
  line,
  view,
  onPause,
}: Pick<PlayerProps, 'puzzle' | 'line'> & {
  onPause: () => void;
  run: Run;
  view: ReturnType<typeof useLine>;
}) {
  const undoes = canUndo(puzzle);
  return (
    <div className="puzzle-metrics">
      {!puzzle.grid && !puzzle.spell && (
        <Metric name={undoes ? 'Moves' : 'Checks'}>
          <Tick value={undoes ? run.moves : run.checks} />
        </Metric>
      )}
      {line && view && (
        <PuzzleClock
          view={view}
          disabled={run.solved}
          onPause={() => {
            onPause();
            line.pause();
            playSound('ui.toggle');
          }}
        />
      )}
    </div>
  );
}

function Metric({ name, children }: { name: string; children: ReactNode }) {
  return (
    <dl>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </dl>
  );
}

/** A count that pulses once when it changes (never on the first render). */
function Tick({ value }: { value: number }) {
  const [first] = useState(value);
  const [changed, setChanged] = useState(false);
  if (!changed && value !== first) setChanged(true);
  return (
    <span key={value} className={changed ? 'metric-tick' : undefined}>
      {value}
    </span>
  );
}
