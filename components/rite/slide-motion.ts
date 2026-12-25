// The motion of an Escape block, drawn on its board: a light swoosh behind it
// while it moves and a puff of dust where it lands. Both are decoration that
// removes itself: no move waits for them, and several can overlap. Callers
// play neither under Reduce motion. Lengths are in spaces of the board.
import { EASE, MOTION } from '@/lib/motion';
import type { Block } from '@/lib/rite/types';

/** The streaks of a swoosh: where across the block, how thick (px), how strong and long. */
const STREAKS = [
  [0.16, 3, 0.8],
  [0.34, 5, 1],
  [0.56, 4, 0.9],
  [0.76, 6, 1],
  [0.9, 2, 0.7],
] as const;
/** The longest swoosh, how far it reaches under the block, and its extra length. */
const LONGEST = 2.3;
const UNDER = 0.35;
const EXTRA = 0.3;
const PUFFS = 7;

const along = (block: Block) => (block.horiz ? block.x : block.y);
const across = (block: Block) => (block.horiz ? block.y : block.x);

function put(
  board: HTMLElement,
  className: string,
  size: number,
  box: { x: number; y: number; w: number; h: number },
) {
  const element = document.createElement('i');
  element.className = className;
  element.setAttribute('aria-hidden', 'true');
  const share = (cells: number) => `${(cells / size) * 100}%`;
  Object.assign(element.style, {
    left: share(box.x),
    top: share(box.y),
    width: share(box.w),
    height: share(box.h),
  });
  // First, so that it lies under the blocks.
  board.insertBefore(element, board.firstChild);
  return element;
}

/**
 * Leaves a swoosh behind a block that has moved `by` spaces along its line
 * and now stands (or is held) at `at`. `landed` is the swoosh of the whole
 * move, which shrinks after the block; without it, one of a drag, which fades.
 */
export function swoosh(
  board: HTMLElement,
  size: number,
  block: Block,
  at: number,
  by: number,
  landed = false,
) {
  const forward = by > 0;
  const length = Math.min(Math.abs(by), LONGEST) + EXTRA;
  const start = forward ? at + UNDER - length : at + block.len - UNDER;
  const trail = put(
    board,
    'slide-swoosh',
    size,
    block.horiz
      ? { x: start, y: across(block), w: length, h: 1 }
      : { x: across(block), y: start, w: 1, h: length },
  );
  // Which way the block went, and so which end of a streak is bright.
  trail.dataset.to = block.horiz
    ? forward
      ? 'right'
      : 'left'
    : forward
      ? 'bottom'
      : 'top';
  for (const [place, thick, strength] of STREAKS) {
    const streak = document.createElement('b');
    streak.style.setProperty('--place', `${place * 100}%`);
    streak.style.setProperty('--thick', `${thick}px`);
    streak.style.setProperty('--short', `${(1 - strength) * 60}%`);
    streak.style.opacity = String(strength);
    trail.appendChild(streak);
  }
  const axis = block.horiz ? 'X' : 'Y';
  const cell = board.clientWidth / size;
  trail.animate(
    landed
      ? [
          { opacity: 1, transform: `translate${axis}(0px) scale${axis}(1)` },
          {
            opacity: 0,
            transform: `translate${axis}(${Math.sign(by) * cell * 0.3}px) scale${axis}(0.55)`,
          },
        ]
      : [{ opacity: 0.75 }, { opacity: 0 }],
    { duration: MOTION.slideSwoosh, easing: EASE.out, fill: 'both' },
  ).onfinish = () => trail.remove();
}

/** Raises dust along the leading edge of a block that has landed after moving `by` spaces. */
function dust(board: HTMLElement, size: number, block: Block, by: number) {
  const cell = board.clientWidth / size;
  const way = Math.sign(by);
  const edge = along(block) + (way > 0 ? block.len : 0);
  for (let i = 0; i < PUFFS; i++) {
    const side = (i / (PUFFS - 1) - 0.5) * 0.88;
    const middle = across(block) + 0.5 + side;
    const puff = put(board, 'slide-dust', size, {
      x: block.horiz ? edge : middle,
      y: block.horiz ? middle : edge,
      w: 0,
      h: 0,
    });
    const width = 13 + (i % 3) * 5.5;
    Object.assign(puff.style, {
      width: `${width}px`,
      height: `${width}px`,
      margin: `${-width / 2}px`,
    });
    const on = way * (6 + (i % 3) * 5);
    const out = side * cell * 0.6;
    const [dx, dy] = block.horiz ? [on, out - 4] : [out, on - 4];
    puff.animate(
      [
        { opacity: 0, transform: 'translate(0px, 0px) scale(0.3)' },
        { opacity: 0.69, offset: 0.06 },
        {
          opacity: 0,
          transform: `translate(${dx}px, ${dy}px) scale(1.6)`,
        },
      ],
      {
        duration: MOTION.slideDust - (2 - (i % 3)) * 80,
        // The block is almost home when its dust rises.
        delay: MOTION.slide - 30,
        easing: 'ease-out',
        fill: 'both',
      },
    ).onfinish = () => puff.remove();
  }
}

/** The swoosh and the dust of a block that has moved `by` spaces to where it stands. */
export function landSlide(
  board: HTMLElement,
  size: number,
  block: Block,
  by: number,
) {
  swoosh(board, size, block, along(block), by, true);
  dust(board, size, block, by);
}
