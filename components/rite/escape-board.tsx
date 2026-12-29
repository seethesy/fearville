'use client';
/* eslint-disable jsx-a11y/prefer-tag-over-role */
import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import type { Block, BoardSize } from '@/lib/rite/types';
import { boardSolved, slide, type Slide } from '@/lib/rite/board';
import {
  alongLine,
  PUSH,
  settleSwipe,
  slideBlocker,
  slideRange,
  swipeOffset,
} from '@/lib/rite/motion';
import { refuse, useGlide } from '@/hooks/use-glide';
import { prefersReducedMotion } from '@/lib/motion';
import { Wreckage } from './art';
import { EscapeFrame } from './art/surfaces';
import { landSlide, swoosh } from './slide-motion';
import { Spoken, useSpoken } from './spoken';

/** A dragged block leaves a swoosh each time it has come this far (spaces). */
const SWOOSH_EVERY = 0.3;
/** Gathered key presses are sent this long after the last one. */
const GATHER_PAUSE = 1000;

const ARROWS: Record<string, { horiz: boolean; step: number }> = {
  ArrowLeft: { horiz: true, step: -1 },
  ArrowRight: { horiz: true, step: 1 },
  ArrowUp: { horiz: false, step: -1 },
  ArrowDown: { horiz: false, step: 1 },
};

/** `wait` nudges a pushed block and moves nothing; `busy` ignores the push. */
type Turn = 'play' | 'wait' | 'busy';
type Drag = {
  pointer: number;
  /** The pointer's place along the block's line, and the time, at the start. */
  origin: number;
  since: number;
  cell: number;
  /** Where along its way (px) the block last left a swoosh. */
  swooshed: number;
  turn: Turn;
};

const along = (event: PointerEvent, block: Block) =>
  block.horiz ? event.clientX : event.clientY;
const place = (at: { x: number; y: number }) =>
  `column ${at.x + 1}, row ${at.y + 1}`;

/**
 * The Escape board, in the Puzzle Room and in a vigil. A block follows the
 * finger or mouse along its own line, stops at what blocks it and settles on
 * the nearest space; one swipe is one move. The arrow keys move the focused
 * block one space a press. A push with no room nudges the block and outlines
 * what stops it. `onMove` is called only with moves the board allows.
 */
export function EscapeBoard({
  blocks,
  size,
  disabled = false,
  solved = false,
  turn = 'play',
  named = false,
  gather = false,
  ending,
  onMove,
  onBlocked,
}: {
  blocks: Block[];
  size: BoardSize;
  disabled?: boolean;
  /** Finished: the blocks rest and the red carriage is gone. */
  solved?: boolean;
  turn?: Turn;
  /** Speak each block's id too, where other text names blocks by it. */
  named?: boolean;
  /**
   * Hold arrow presses on a block and send them as one move: after a short
   * pause, or at once with Enter, Space or on leaving the block. Escape puts
   * the block back. For a board where one move ends the turn.
   */
  gather?: boolean;
  /** The win scene (`EscapeEnding`), drawn inside the frame over the board. */
  ending?: ReactNode;
  /**
   * `nudge` marks one arrow press, which a caller may join with the one
   * before. A promise of false means the move was refused elsewhere.
   */
  onMove: (
    block: string,
    x: number,
    y: number,
    nudge?: boolean,
  ) => Promise<boolean> | void;
  /** A push the board does not allow, after its nudge and outline. */
  onBlocked?: () => void;
}) {
  const help = useId();
  const board = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [offset, setOffset] = useState<{ id: string; px: number } | null>(null);
  const [held, setHeld] = useState<Slide | null>(null);
  const { said, say } = useSpoken();
  const still = disabled || solved;
  const open = !still && turn === 'play';
  // The turn can end while presses are held: they were never sent.
  if (held && !open) setHeld(null);
  const shown = (open && held && slide(blocks, held, size)) || blocks;
  // The way out is judged on this board alone: another member's view of a
  // solved vigil can be older and keeps its carriage.
  const gone = solved && boardSolved(blocks);
  // A move glides home and raises dust, whoever made it; an echo of the
  // player's own does not.
  useGlide(board, {
    slide: true,
    onGlide: (id, from, to) => {
      const block = shown.find((entry) => entry.id === id);
      const [was, now] = [from, to].map((at) =>
        at.split(',').reduce((sum, cell) => sum + Number(cell), 0),
      );
      if (block && board.current)
        landSlide(board.current, size, block, now - was);
    },
  });

  const name = (block: Block) =>
    (block.key ? 'Red carriage' : block.kind) + (named ? `, ${block.id}` : '');
  const piece = (id: string) =>
    board.current?.querySelector(`[data-glide="${CSS.escape(id)}"]`);
  const blocked = (block: Block, step: number) => {
    const why = slideBlocker(shown, alongLine(block, step), size);
    refuse({
      piece: piece(block.id),
      blocker: why.blocker ? piece(why.blocker) : null,
      direction: why,
    });
    // The nudge and the outline show it; only a screen reader needs words.
    say('That slide is blocked.');
    onBlocked?.();
  };
  const move = (to: Slide, nudge?: boolean) => {
    const answer = onMove(to.block, to.x, to.y, nudge);
    void answer?.then((ok) => {
      if (!ok) refuse({ piece: piece(to.block) });
    });
  };
  const sendHeld = () => {
    if (!held) return;
    setHeld(null);
    if (open && slide(blocks, held, size)) move(held);
  };
  const pauseOver = useEffectEvent(sendHeld);
  useEffect(() => {
    if (!held) return;
    const timer = setTimeout(() => pauseOver(), GATHER_PAUSE);
    return () => clearTimeout(timer);
  }, [held]);

  // `touch-action` alone does not stop Safari's back swipe.
  useEffect(() => {
    const element = board.current;
    if (!element || still) return;
    const keep = (event: TouchEvent) => {
      if (event.cancelable) event.preventDefault();
    };
    element.addEventListener('touchstart', keep, { passive: false });
    element.addEventListener('touchmove', keep, { passive: false });
    return () => {
      element.removeEventListener('touchstart', keep);
      element.removeEventListener('touchmove', keep);
      drag.current = null;
      setOffset(null);
    };
  }, [still]);

  const press = (event: PointerEvent<HTMLButtonElement>, block: Block) => {
    // One finger, or the main button, moves one block at a time.
    if (still || !board.current || event.button !== 0 || drag.current) return;
    if (held) return sendHeld();
    drag.current = {
      pointer: event.pointerId,
      origin: along(event, block),
      since: event.timeStamp,
      cell: board.current.clientWidth / size,
      swooshed: 0,
      turn,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const follow = (event: PointerEvent, block: Block) => {
    const now = drag.current;
    if (now?.pointer !== event.pointerId || now.turn !== 'play' || !open)
      return;
    const range = slideRange(shown, block, size);
    const px = swipeOffset(along(event, block) - now.origin, range, now.cell);
    setOffset({ id: block.id, px });
    const by = (px - now.swooshed) / now.cell;
    if (
      Math.abs(by) <= SWOOSH_EVERY ||
      !board.current ||
      prefersReducedMotion()
    )
      return;
    now.swooshed = px;
    const at = (block.horiz ? block.x : block.y) + px / now.cell;
    swoosh(board.current, size, block, at, by);
  };
  const drop = (event: PointerEvent) => {
    if (drag.current?.pointer !== event.pointerId) return null;
    const last = drag.current;
    drag.current = null;
    setOffset(null);
    return last;
  };
  const release = (event: PointerEvent, block: Block) => {
    const last = drop(event);
    if (!last) return;
    const travel = along(event, block) - last.origin;
    if (last.turn === 'wait' && Math.abs(travel) > PUSH * last.cell)
      refuse({ piece: piece(block.id) });
    if (last.turn !== 'play' || !open) return;
    const end = settleSwipe({
      travel,
      cell: last.cell,
      ms: event.timeStamp - last.since,
      range: slideRange(shown, block, size),
    });
    if (end.cells) {
      const to = alongLine(block, end.cells);
      say(`${name(block)}: ${place(to)}.`);
      move(to);
    } else if (end.blocked) blocked(block, end.blocked);
  };
  const steer = (block: Block, step: number, repeat: boolean) => {
    if (turn === 'wait' && !repeat) refuse({ piece: piece(block.id) });
    if (!open) return;
    const to = alongLine(block, step);
    const next = slide(shown, to, size);
    if (!next) {
      // A press restarts the pause, whether or not the block could go.
      if (held) setHeld({ ...held });
      if (!repeat) blocked(block, step);
      return;
    }
    say(`${name(block)}: ${place(to)}.`);
    if (!gather) return move(to, true);
    const start = blocks.find((entry) => entry.id === block.id)!;
    if (boardSolved(next)) {
      setHeld(null);
      move(to);
    } else setHeld(to.x === start.x && to.y === start.y ? null : to);
  };
  const key = (event: KeyboardEvent, block: Block) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const arrow = ARROWS[event.key];
    if (arrow) {
      // An arrow across the block's line does nothing, not even scroll.
      event.preventDefault();
      if (arrow.horiz === block.horiz) steer(block, arrow.step, event.repeat);
    } else if (held && ['Enter', ' ', 'Escape'].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      if (event.key !== 'Escape') return sendHeld();
      const start = blocks.find((entry) => entry.id === held.block);
      if (start) say(`${name(start)}: ${place(start)}.`);
      setHeld(null);
    }
  };

  return (
    <>
      <EscapeFrame size={size}>
        <div
          className="escape-board"
          ref={board}
          role="group"
          aria-label={`Board, ${size} by ${size}`}
          aria-describedby={still ? undefined : help}
          data-still={still || undefined}
        >
          {shown.map((block) => {
            const px = offset?.id === block.id ? offset.px : 0;
            return (
              <button
                key={block.id}
                type="button"
                className={`escape-piece ${px ? 'dragging' : ''}`}
                disabled={still}
                aria-label={`${name(block)}, ${block.horiz ? 'horizontal' : 'vertical'}, ${place(block)}`}
                data-glide={block.id}
                data-glide-at={`${block.x},${block.y}`}
                data-key={block.key || undefined}
                data-gone={(block.key && gone) || undefined}
                style={{
                  left: `${(block.x / size) * 100}%`,
                  top: `${(block.y / size) * 100}%`,
                  width: `${((block.horiz ? block.len : 1) / size) * 100}%`,
                  height: `${((block.horiz ? 1 : block.len) / size) * 100}%`,
                  transform: px
                    ? `translate${block.horiz ? 'X' : 'Y'}(${px}px)`
                    : undefined,
                }}
                onPointerDown={(event) => press(event, block)}
                onPointerMove={(event) => follow(event, block)}
                onPointerUp={(event) => release(event, block)}
                onPointerCancel={drop}
                onLostPointerCapture={drop}
                onKeyDown={(event) => key(event, block)}
                onBlur={sendHeld}
              >
                <Wreckage block={block} />
              </button>
            );
          })}
        </div>
        {ending}
      </EscapeFrame>
      {!still && (
        <p className="sr-only" id={help}>
          The arrow keys move a block along its line, one space a press. Presses
          in a row on one block count as one move
          {gather
            ? ', sent after a short pause or with Enter. Escape puts the block back.'
            : '.'}
        </p>
      )}
      {/* A block's label changes with its place; not every screen reader
          speaks that while the focus stays on it. */}
      <Spoken said={said} />
    </>
  );
}
