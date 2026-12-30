'use client';
import {
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { ArrowRight, Puzzle, RotateCcw, SkipForward } from 'lucide-react';
import { ActionLabel } from '@/components/action-label';
import { playSound } from '@/components/hub/sound';
import { CaseBoard } from '@/components/rite/case/board';
import { EscapeBoard } from '@/components/rite/escape-board';
import { LaboratoryShelves } from '@/components/rite/art/laboratory/shelves';
import { useReducedMotion } from '@/hooks/use-motion';
import { EASE } from '@/lib/motion';
import type { AttemptLine, LineView } from '@/lib/puzzles/line';
import { playbackOf, type Playback } from '@/lib/puzzles/playback';
import { replay, RESET, startRun, type Position } from '@/lib/puzzles/run';
import type { AttemptView } from '@/lib/puzzles/types';
import { boardSize } from '@/lib/rite/board';
import { NO_NOTES } from '@/lib/rite/case-notes';
import { slideLength, slideSound } from '@/lib/rite/motion';
import { culpritLine, culpritOf } from '@/lib/rite/placing';
import { DivinationPuzzle } from './controls';
import { SoulsPlayer } from './souls-player';
import { SealPlayer } from './seal-player';
import { SpellGivenUp } from './spell-player';
import { MOVE_SOUND } from './player';

const nothing = () => {};

/** Playing its steps; the last one is in; or over, with the card. */
type Phase = 'playing' | 'ending' | 'over';

/**
 * Steps through a playback in its own time. One that is not `live` (a reload),
 * Reduce motion, Skip and a page out of sight go straight to the end. With
 * `own` the board plays its ending by itself and says when it is over.
 */
function usePlayback(
  playback: Playback | undefined,
  live: boolean,
  own: boolean,
  onStep: (index: number) => void,
) {
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<Phase>(live ? 'playing' : 'over');
  const [index, setIndex] = useState(0);
  const over = phase === 'over' || reduced;
  const step = useEffectEvent((next: number) => {
    setIndex(next);
    onStep(next);
  });
  useEffect(() => {
    if (over || !playback) return;
    const start = performance.now();
    const due = own
      ? []
      : [
          ...playback.at
            .slice(1)
            .map((at, i) => ({ at, call: () => step(i + 1) })),
          { at: playback.solved, call: () => setPhase('ending') },
          { at: playback.over, call: () => setPhase('over') },
        ];
    let timer: ReturnType<typeof setTimeout>;
    // Each waits for its own moment, so a late one does not push the rest.
    const next = () => {
      const event = due.shift();
      if (!event) return;
      timer = setTimeout(
        () => {
          event.call();
          next();
        },
        Math.max(0, event.at - (performance.now() - start)),
      );
    };
    next();
    const away = () => {
      if (document.visibilityState === 'hidden') setPhase('over');
    };
    document.addEventListener('visibilitychange', away);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', away);
    };
  }, [playback, over, own]);
  return {
    index: over && playback ? playback.positions.length - 1 : index,
    phase: over ? ('over' as const) : phase,
    skip: () => setPhase('over'),
  };
}

/**
 * The red carriage rolls out through the gate, and nothing more: the light
 * and the ripples of `EscapeEnding` belong to a solve.
 */
function useCarriageOut(board: RefObject<HTMLElement | null>, out: boolean) {
  useEffect(() => {
    const carriage = board.current?.querySelector<HTMLElement>('[data-key]');
    const track = carriage?.parentElement;
    if (!out || !carriage || !track || typeof carriage.animate !== 'function')
      return;
    const way = track.clientWidth - carriage.offsetLeft;
    playSound('rite.move.escape', undefined, slideSound(6));
    const run = carriage.animate(
      [
        { transform: 'translateX(0)', opacity: 1 },
        { transform: `translateX(${way * 0.75}px)`, opacity: 1, offset: 0.75 },
        { transform: `translateX(${way}px)`, opacity: 0 },
      ],
      { duration: 700, easing: EASE.inOut, fill: 'forwards' },
    );
    return () => run.cancel();
  }, [board, out]);
}

/** The puzzle at one position, in its own pieces, which take no input. */
function ShownBoard({
  view: { puzzle, notes },
  position,
  solved,
  made,
}: {
  view: AttemptView;
  position: Position;
  solved: boolean;
  /** The step that led here, while it plays. */
  made?: string;
}) {
  if (puzzle.souls && position.souls)
    return (
      <SoulsPlayer
        board={puzzle.souls}
        state={position.souls}
        send={nothing}
        disabled
        quiet
      />
    );
  if (puzzle.seal && position.seal)
    return (
      <SealPlayer
        board={puzzle.seal}
        state={position.seal}
        send={nothing}
        disabled
        quiet
      />
    );
  if (puzzle.board)
    return (
      <div className="escape-puzzle">
        <EscapeBoard
          blocks={position.blocks}
          size={boardSize(puzzle.board)}
          disabled
          solved={solved}
          onMove={nothing}
        />
      </div>
    );
  if (puzzle.lab)
    return (
      <div className="lab-puzzle">
        <LaboratoryShelves
          vials={position.vials}
          selected=""
          disabled
          onSelect={nothing}
          takePour={() => {
            const [from, to] = made?.split('>') ?? [];
            return to ? { from, to } : null;
          }}
        />
      </div>
    );
  if (puzzle.grid)
    return (
      <CaseBoard
        name={puzzle.grid.clues.map(({ text }) => text).join()}
        scope={puzzle.grid.scope}
        placements={position.placements}
        clues={puzzle.grid.clues}
        notes={{ ...NO_NOTES, ...notes }}
        locked
        solved={solved}
        foot={null}
        onPlace={nothing}
        onNotes={nothing}
      />
    );
  if (puzzle.ritual)
    return (
      <DivinationPuzzle
        puzzle={puzzle.ritual}
        altar={position.altar}
        disabled
        onChange={nothing}
        onCheck={nothing}
        reset={null}
      />
    );
  return null;
}

/**
 * A puzzle the player gave up: it solves itself from where they left it, and
 * a card follows. Opened again, it shows the card and the solved board, for
 * which the page asks the server once more.
 */
export function ConcededPuzzle({
  view,
  line,
  status,
  children,
}: {
  view: AttemptView;
  line: AttemptLine;
  status: LineView;
  /** What the card offers. */
  children: ReactNode;
}) {
  const { pattern, puzzle, steps } = view;
  const { answer } = status;
  // Conceded on this page just now, and not found so.
  const [live] = useState(!!answer && !view.conceded);
  const playback = useMemo(
    () => answer && playbackOf(pattern, puzzle, answer),
    [answer, pattern, puzzle],
  );
  const left = useMemo(
    () => (replay(puzzle, steps, view) ?? startRun(puzzle)).position,
    [puzzle, steps, view],
  );
  const own = !!puzzle.spell;
  const { index, phase, skip } = usePlayback(playback, live, own, (next) => {
    const event = MOVE_SOUND[pattern];
    if (!event || !playback || answer?.solution[next - 1] === RESET) return;
    const [from, to] = [next - 1, next].map((at) => playback.positions[at]);
    playSound(
      event,
      undefined,
      puzzle.board && slideSound(slideLength(from.blocks, to.blocks)),
    );
  });
  const over = phase === 'over';
  const position = playback?.positions[index] ?? left;
  const board = useRef<HTMLDivElement>(null);
  useCarriageOut(board, !!puzzle.board && phase === 'ending');

  const [failed, setFailed] = useState('');
  useEffect(() => {
    if (answer) return;
    void line
      .concede()
      .then((why) => why && setFailed('The solution could not be loaded.'));
  }, [answer, line]);

  // Focus follows what there is to do: Skip, then the card.
  const skipping = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!over) return skipping.current?.focus({ preventScroll: true });
    card.current?.scrollIntoView?.({ block: 'nearest' });
    card.current
      ?.querySelector<HTMLElement>('h2')
      ?.focus({ preventScroll: true });
  }, [over]);
  const titleId = useId();
  const noteId = useId();
  const culprit = over && playback && culpritOf(position.placements);
  return (
    <div
      className={`puzzle-player puzzle-conceded ${over ? 'puzzle-player-complete' : ''}`}
      data-pattern={pattern}
      data-unanswered={(over && !playback) || undefined}
    >
      {!over && (
        <p className="puzzle-conceded-note" id={noteId}>
          {playback?.restarts && index < 2
            ? 'Puzzle conceded. Back to the start first.'
            : 'Puzzle conceded. This is how it is solved.'}
        </p>
      )}
      <div className="puzzle-board" ref={board} inert={!over || undefined}>
        {puzzle.spell && left.spell ? (
          <SpellGivenUp
            board={puzzle.spell}
            state={left.spell}
            answer={playback?.positions.at(-1)?.spell}
            live={!over}
            onEnded={skip}
          />
        ) : (
          <ShownBoard
            view={view}
            position={position}
            solved={over && !!playback}
            made={over || !index ? undefined : answer?.solution[index - 1]}
          />
        )}
      </div>
      {over ? (
        <section className="puzzle-solved" aria-labelledby={titleId} ref={card}>
          <h2 id={titleId} tabIndex={-1}>
            Puzzle conceded
          </h2>
          {culprit && <p className="puzzle-culprit">{culpritLine(culprit)}</p>}
          {failed && !answer && (
            <p className="error" role="alert">
              {failed}{' '}
              <button
                type="button"
                className="quiet-link"
                onClick={() => void line.concede()}
              >
                Try again
              </button>
            </p>
          )}
          {children}
        </section>
      ) : (
        <div className="puzzle-dock">
          <div className="puzzle-tools">
            <button
              type="button"
              className="secondary puzzle-skip"
              aria-describedby={noteId}
              ref={skipping}
              onClick={skip}
            >
              <SkipForward size={20} aria-hidden="true" />
              Skip
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** The next steps of a conceded puzzle: no score, so nothing to challenge. */
export function ConcededActions({
  next,
  busy,
  error,
  onNew,
  onAgain,
  onBack,
}: {
  /** Where New Puzzle stands. */
  next: 'idle' | 'sending' | 'done';
  busy: boolean;
  error: string;
  onNew: () => void;
  onAgain: () => void;
  onBack: () => void;
}) {
  return (
    <>
      <div className="puzzle-solved-actions">
        <button
          type="button"
          className={`primary ${next === 'idle' ? '' : 'action-pending'}`}
          disabled={busy || next !== 'idle'}
          onClick={onNew}
        >
          <ActionLabel state={next} sending="New Puzzle">
            New Puzzle
            <ArrowRight size={18} aria-hidden="true" />
          </ActionLabel>
        </button>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={onAgain}
        >
          <RotateCcw size={18} aria-hidden="true" /> Replay
        </button>
        <button type="button" className="secondary" onClick={onBack}>
          <Puzzle size={18} aria-hidden="true" /> Puzzle Room
        </button>
      </div>
      <div aria-live="polite">{error && <p className="error">{error}</p>}</div>
    </>
  );
}
