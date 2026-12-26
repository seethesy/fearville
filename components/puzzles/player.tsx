'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Lightbulb, RotateCcw, Undo2 } from 'lucide-react';
import type { Altar, Block, Triple, Vial } from '@/lib/rite/types';
import type { StandalonePuzzle } from '@/lib/rite/puzzle';
import { boardSize, boardSolved, slide, solveBoard } from '@/lib/rite/board';
import { labSolved, solveLab, type Pour } from '@/lib/rite/lab';
import { sameShelves } from '@/lib/rite/vials';
import { slideLength, slideSound } from '@/lib/rite/motion';
import { CHARACTERS, LOCATIONS, ACTIVITIES } from '@/lib/rite/grid/vocabulary';
import { controlLabel } from '@/lib/rite/ritual';
import { EscapeBoard } from '@/components/rite/escape-board';
import { LaboratoryPuzzle, SphinxPuzzle, DivinationPuzzle } from './controls';
import { HowToPlayText } from './how-to-play';
import { SolvedBurst, useSolvedMoment } from '@/components/rite/solved-moment';
import { EscapeEnding, useEscapeEnding } from '@/components/rite/escape-ending';
import { playSound } from '@/components/hub/sound';
import type { SoundEvent } from '@/lib/sound/events';
import type { Pattern } from '@/lib/rite/types';

/** Each puzzle's move sound, as in the Night Rite. The laboratory's shelves
 * sound their own pours. */
const MOVE_SOUND: Partial<Record<Pattern, SoundEvent>> = {
  board: 'rite.move.escape',
  grid: 'rite.move.sphinx',
  ritual: 'rite.move.ritual',
};

type Position = {
  blocks: Block[];
  vials: Vial[];
  placements: Triple[];
  altar: Altar;
};
export type PuzzleResult = { moves: number; checks: number; hints: number };
const startPosition = (puzzle: StandalonePuzzle): Position => ({
  blocks: structuredClone(puzzle.board?.blocks ?? []),
  vials: structuredClone(puzzle.lab?.vials ?? []),
  placements: Array.from({ length: 5 }, (_, location) => ({
    location,
    character: -1,
    activity: -1,
  })),
  altar: structuredClone(puzzle.ritual?.altar ?? []),
});

type PlayerProps = {
  puzzle: StandalonePuzzle;
  onComplete?: (result: PuzzleResult) => void;
  /**
   * The next steps the Solved card offers under its summary, given the
   * function that restarts this puzzle. Without them the card offers
   * Play again.
   */
  solvedActions?: (restart: () => void) => ReactNode;
};

/**
 * One puzzle in play: its metrics, How to play, the board, notices, and the
 * tools (Undo, Reset, Hint), which a Solved card replaces once it is solved.
 */
export function PuzzlePlayer(props: PlayerProps) {
  const { puzzle } = props;
  return (
    <PuzzleSession
      key={`${puzzle.pattern}:${puzzle.difficulty}:${puzzle.revision}:${puzzle.seed}`}
      {...props}
    />
  );
}

/**
 * The tools' height, set on the player as `--puzzle-dock-height`, for a
 * control that must stay on screen just above them (the Sphinx's Check
 * solution while its clues scroll).
 */
function useDockHeight() {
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
  }, []);
  return dock;
}

function PuzzleSession({ puzzle, onComplete, solvedActions }: PlayerProps) {
  const solvedId = useId();
  const solvedCard = useRef<HTMLElement>(null);
  const dock = useDockHeight();
  const [position, setPosition] = useState(() => startPosition(puzzle));
  const [history, setHistory] = useState<Position[]>([]);
  const [moves, setMoves] = useState(0);
  const [checks, setChecks] = useState(0);
  const [hints, setHints] = useState(0);
  const [done, setDone] = useState(false);
  // The laboratory's vials as they last stood still: the pour that solves the
  // puzzle plays to its end before the puzzle shows as solved.
  const [rested, setRested] = useState<Vial[]>();
  const solved =
    done && (!puzzle.lab || (!!rested && sameShelves(rested, position.vials)));
  // When this attempt was solved: names the solve, so each one plays its
  // solved moment once.
  const [solvedAt, setSolvedAt] = useState(0);
  const solve = solved && solvedAt ? `puzzle-solved:${solvedAt}` : null;
  const solving = useSolvedMoment(puzzle.board ? null : solve);
  // Escape Fearville plays its own ending, and shows its result after it.
  const { phase, ending, live } = useEscapeEnding(
    puzzle.board ? solve : null,
    puzzle.board && position.blocks,
  );
  const result = solved && !ending;
  const [notice, setNotice] = useState('');
  const [hint, setHint] = useState('');
  // The pour the hint proposes, marked on the shelves while the hint shows.
  const [hintedPour, setHintedPour] = useState<Pour>();
  const [reset, setReset] = useState(0);
  // Arrow keys pressed in a row on one Escape block count as one move, like a
  // swipe; this holds that block's id between presses.
  const [nudging, setNudging] = useState('');
  const par = puzzle.board?.par ?? puzzle.lab?.par;
  const restart = () => {
    setPosition(startPosition(puzzle));
    setHistory([]);
    setNudging('');
    setMoves(0);
    setChecks(0);
    setDone(false);
    setSolvedAt(0);
    setHint('');
    setNotice(
      'Original puzzle restored. Hints remain counted for this attempt.',
    );
    setReset(reset + 1);
  };
  const complete = (result: PuzzleResult) => {
    setDone(true);
    setSolvedAt(Date.now());
    setNotice('');
    setHint('');
    onComplete?.(result);
  };
  // The Solved card takes the tools' place: bring it into view and move
  // focus to its heading, so the result is read out.
  useEffect(() => {
    if (!result) return;
    const card = solvedCard.current;
    if (!card) return;
    card.scrollIntoView?.({ block: 'nearest' });
    card.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }, [result]);
  /** The move sound for going from the present position to `next`. */
  const sound = (next: Position) => {
    const event = MOVE_SOUND[puzzle.pattern];
    if (event)
      playSound(
        event,
        undefined,
        puzzle.board && slideSound(slideLength(position.blocks, next.blocks)),
      );
  };
  const change = (next: Position, nudge = '') => {
    if (done) return;
    let count = moves + 1;
    const before = history[history.length - 1];
    if (nudge && nudge === nudging && before) {
      // Continue the same slide. Back where it started, it is no move.
      if (JSON.stringify(before.blocks) === JSON.stringify(next.blocks)) {
        setHistory(history.slice(0, -1));
        count = moves - 1;
        nudge = '';
      } else count = moves;
    } else setHistory((current) => [...current.slice(-499), position]);
    setNudging(nudge);
    setPosition(next);
    setMoves(count);
    setNotice('');
    setHint('');
    // The move that solves the puzzle has its own sound too: the solved sound
    // starts once the slide has landed or the pour has played.
    sound(next);
    if (
      (puzzle.pattern === 'board' && boardSolved(next.blocks)) ||
      (puzzle.pattern === 'lab' && labSolved(next.vials))
    )
      complete({ moves: count, checks, hints });
  };
  /** A move the puzzle does not allow: its reason, and the refusal sound. */
  const refused = (reason: string) => {
    setNotice(reason);
    playSound('rite.illegal');
  };
  const check = () => {
    const correct = puzzle.grid
      ? puzzle.grid.solution.every((answer) =>
          position.placements.some(
            (row) =>
              row.location === answer.location &&
              row.character === answer.character &&
              row.activity === answer.activity,
          ),
        )
      : puzzle.ritual?.target.every((answer) =>
          position.altar.some(
            (entry) =>
              entry.control === answer.control && entry.value === answer.value,
          ),
        );
    setChecks(checks + 1);
    if (correct) complete({ moves, checks: checks + 1, hints });
    else {
      playSound('puzzle.failed');
      setNotice(
        puzzle.grid
          ? 'The solution is not consistent with all the clues yet. Revisit your deductions and try again.'
          : 'The ritual falters. Check each omen and apply the inscription in order.',
      );
    }
  };
  const requestHint = () => {
    let text = '';
    // Hint searches have a small wall-clock budget so a difficult position
    // cannot freeze a phone. Generation itself happens on the server.
    if (puzzle.board) {
      const path = solveBoard(
        position.blocks,
        40000,
        performance.now() + 100,
        boardSize(puzzle.board),
      );
      const move = path?.[0];
      if (move) {
        const block = position.blocks.find((entry) => entry.id === move.block)!;
        text = `Move ${block.key ? 'the red carriage' : `the ${block.kind} (${block.id})`} ${block.horiz ? `from column ${block.x + 1} to column ${move.x + 1}` : `from row ${block.y + 1} to row ${move.y + 1}`}. A slide of several spaces counts as one move.`;
      } else {
        setNotice(
          'A hint could not be found within the search limit. Try clearing the carriage’s row, or undo a recent move.',
        );
        return;
      }
    } else if (puzzle.lab) {
      const path = solveLab(position.vials, 25000, performance.now() + 100);
      const move = path?.[0];
      if (move) {
        text = `Pour vial ${position.vials.findIndex((vial) => vial.id === move.from) + 1} into vial ${position.vials.findIndex((vial) => vial.id === move.to) + 1}, marked with arrows.`;
        setHintedPour(move);
      } else {
        setNotice(
          path === null
            ? 'This arrangement has no solution. Undo a pour or reset to the original puzzle.'
            : 'A hint could not be found within the search limit. Try combining matching top layers, or undo a recent pour.',
        );
        return;
      }
    } else if (puzzle.grid) {
      const answer = puzzle.grid.solution.find((solution) =>
        position.placements.some(
          (row) =>
            row.location === solution.location &&
            (row.character !== solution.character ||
              row.activity !== solution.activity),
        ),
      );
      if (answer) {
        const row = position.placements.find(
          (entry) => entry.location === answer.location,
        )!;
        text =
          row.character !== answer.character
            ? `One deduction to build on: the ${CHARACTERS[answer.character]} belongs at the ${LOCATIONS[answer.location]}. Find the clues that connect them.`
            : `One deduction to build on: ${ACTIVITIES[answer.activity]} takes place at the ${LOCATIONS[answer.location]}. Trace its connections through the clues.`;
      } else {
        setNotice(
          'Every placement is consistent. Check your solution to finish.',
        );
        return;
      }
    } else if (puzzle.ritual) {
      const answer = puzzle.ritual.target.find((target) =>
        position.altar.some(
          (entry) =>
            entry.control === target.control && entry.value !== target.value,
        ),
      );
      if (answer)
        text = `The final ${answer.control === 'dial' ? 'moon dial' : answer.control} setting is ${controlLabel(answer.control, answer.value)}. Match its omen to the grimoire, then trace any rules that change it.`;
      else {
        setNotice('The altar is ready. Perform the ritual to finish.');
        return;
      }
    }
    setHint(text);
    setHints(hints + 1);
    setNotice('');
  };
  const changes = !!(puzzle.grid || puzzle.ritual);
  const hintCount = hints
    ? `${hints} ${hints === 1 ? 'hint' : 'hints'}`
    : 'no hints';
  const summary = changes
    ? `${checks} ${checks === 1 ? 'check' : 'checks'}, ${hintCount}.`
    : `${moves} ${moves === 1 ? 'move' : 'moves'}${moves === par ? ', the best possible' : ''}, ${hintCount}.`;
  return (
    <div
      className={`puzzle-player ${result ? 'puzzle-player-complete' : ''}`}
      data-pattern={puzzle.pattern}
      data-solving={solving || undefined}
      data-ending={ending || undefined}
    >
      <dl className="puzzle-metrics">
        <div>
          <dt>{changes ? 'Changes' : 'Moves'}</dt>
          <dd>
            <Tick value={moves} />
          </dd>
        </div>
        {par !== undefined && (
          <div>
            <dt>Best possible</dt>
            <dd>{par}</dd>
          </div>
        )}
        {changes && (
          <div>
            <dt>Checks</dt>
            <dd>{checks}</dd>
          </div>
        )}
        <div>
          <dt>Hints</dt>
          <dd>{hints}</dd>
        </div>
        {puzzle.grid && (
          <div>
            <dt>Placed</dt>
            <dd>
              <Tick
                landing
                value={position.placements.reduce(
                  (total, row) =>
                    total +
                    Number(row.character >= 0) +
                    Number(row.activity >= 0),
                  0,
                )}
              />{' '}
              / 10
            </dd>
          </div>
        )}
      </dl>
      <HowToPlayText pattern={puzzle.pattern} />
      <div className="puzzle-board">
        {solving && <SolvedBurst />}
        {puzzle.board && (
          <div className="escape-puzzle">
            <EscapeBoard
              key={reset}
              named
              blocks={position.blocks}
              size={boardSize(puzzle.board)}
              solved={solved}
              ending={<EscapeEnding phase={phase} clear />}
              onMove={(block, x, y, nudge) => {
                const move = { block, x, y };
                const size = boardSize(puzzle.board!);
                const blocks = slide(position.blocks, move, size);
                if (blocks) change({ ...position, blocks }, nudge ? block : '');
              }}
              onBlocked={() => refused('That slide is blocked.')}
            />
          </div>
        )}
        {puzzle.lab && (
          <LaboratoryPuzzle
            key={reset}
            vials={position.vials}
            disabled={done}
            hinted={hint ? hintedPour : undefined}
            onPour={(vials) => change({ ...position, vials })}
            onPicked={() => setNotice('')}
            onRefused={refused}
            onRest={setRested}
          />
        )}
        {puzzle.grid && (
          <SphinxPuzzle
            key={reset}
            puzzle={puzzle.grid}
            placements={position.placements}
            disabled={done}
            onChange={(placements) => change({ ...position, placements })}
            onCheck={check}
          />
        )}
        {puzzle.ritual && (
          <DivinationPuzzle
            key={reset}
            puzzle={puzzle.ritual}
            altar={position.altar}
            disabled={done}
            onChange={(altar) => change({ ...position, altar })}
            onCheck={check}
          />
        )}
      </div>
      {/* Notices and the tools travel together: on phones they rest on
          the bottom edge, so a hint shows beside the tools that asked. */}
      <div className="puzzle-dock" ref={dock}>
        <div className="puzzle-notes" aria-live="polite" aria-atomic="true">
          {notice && <p className="puzzle-feedback">{notice}</p>}
          {hint && (
            <p className="puzzle-hint">
              <strong>Hint {hints}:</strong> {hint}
            </p>
          )}
        </div>
        {/* From the solving move on the tools take no taps. While the solved
            moment plays they fade out under the rising card; an Escape
            board's fade before its card shows. */}
        {(!result || solving) && (
          <div
            className="puzzle-tools"
            inert={done || undefined}
            aria-hidden={done || undefined}
          >
            <button
              type="button"
              className="secondary"
              disabled={!history.length}
              onClick={() => {
                // An Escape block slides back, so it sounds like a slide.
                if (puzzle.board) sound(history[history.length - 1]);
                setPosition(history[history.length - 1]);
                setHistory(history.slice(0, -1));
                setNudging('');
                setNotice('Last change undone.');
                setHint('');
              }}
            >
              <Undo2 size={18} aria-hidden="true" />
              Undo
            </button>
            <button type="button" className="secondary" onClick={restart}>
              <RotateCcw size={18} aria-hidden="true" />
              Reset
            </button>
            <button type="button" className="secondary" onClick={requestHint}>
              <Lightbulb size={18} aria-hidden="true" />
              Hint
            </button>
          </div>
        )}
      </div>
      {result && (
        <section
          className="puzzle-solved"
          data-rising={live || undefined}
          aria-labelledby={solvedId}
          ref={solvedCard}
        >
          <h2 id={solvedId} tabIndex={-1}>
            Solved
          </h2>
          <p>{summary}</p>
          {solvedActions ? (
            solvedActions(restart)
          ) : (
            <div className="puzzle-solved-actions">
              <button type="button" className="secondary" onClick={restart}>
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

/**
 * A count that pulses once when it changes (never on the first render). With
 * `landing` the new count shows as a glide lands, `MOTION.glide` later.
 */
function Tick({ value, landing }: { value: number; landing?: boolean }) {
  const [first] = useState(value);
  const [changed, setChanged] = useState(false);
  if (!changed && value !== first) setChanged(true);
  return (
    <span
      key={value}
      className={changed ? 'metric-tick' : undefined}
      data-landing={landing || undefined}
    >
      {value}
    </span>
  );
}
