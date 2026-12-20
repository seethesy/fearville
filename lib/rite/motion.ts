// What a puzzle move looks like on the board, worked out from the board
// alone, so the player's own early display of a move and the server's
// answer to it show the same thing (components/rite/, hooks/use-glide.ts).
import type { Block, Vial } from './types.ts';
import { slide } from './board.ts';

/** The pour between two shelves: the vial that lost liquid and the one that gained it. */
export function pourBetween(
  before: Vial[],
  after: Vial[],
): { from: string; to: string; color: number } | null {
  if (before.length !== after.length) return null;
  let from = '',
    to = '',
    color = -1;
  for (const vial of after) {
    const old = before.find((entry) => entry.id === vial.id);
    if (!old) return null;
    if (vial.layers.length < old.layers.length) from = vial.id;
    else if (vial.layers.length > old.layers.length) {
      to = vial.id;
      color = vial.layers[vial.layers.length - 1];
    }
  }
  return from && to ? { from, to, color } : null;
}

/**
 * Where a glide starts, as a translation from where the piece now rests:
 * where it rested before, plus what is left of a glide still running, less
 * where it rests now. A piece that is still moving goes on from where it is.
 */
export function glideStart(
  before: { x: number; y: number },
  now: { x: number; y: number },
  running: { x: number; y: number } = { x: 0, y: 0 },
) {
  return {
    x: before.x + running.x - now.x,
    y: before.y + running.y - now.y,
  };
}

/** What is left of a glide that started at `start`, at eased progress 0 to 1. */
export function glideLeft(
  start: { x: number; y: number },
  progress: number | null | undefined,
) {
  const left = 1 - Math.min(1, Math.max(0, progress ?? 1));
  return { x: start.x * left, y: start.y * left };
}

/**
 * What stops an Escape slide: the first piece in its path (`blocker`), or
 * none when the board's edge or the piece's own axis stops it. `dx` and `dy`
 * point the way the player pushed, one cell at most each, for the nudge.
 * A slide the board allows has no blocker and a direction of nothing.
 */
export function slideBlocker(
  blocks: Block[],
  move: { block: string; x: number; y: number },
): { blocker?: string; dx: number; dy: number } {
  const b = blocks.find((entry) => entry.id === move.block);
  if (!b) return { dx: 0, dy: 0 };
  const dx = Math.sign(move.x - b.x),
    dy = Math.sign(move.y - b.y);
  if (slide(blocks, move)) return { dx: 0, dy: 0 };
  // Pushed across its axis: nothing on the board is in the way.
  if (b.horiz ? dy : dx) return { dx, dy };
  const cell = (x: number, y: number) =>
    blocks.find(
      (q) =>
        q.id !== b.id &&
        (q.horiz
          ? q.y === y && x >= q.x && x < q.x + q.len
          : q.x === x && y >= q.y && y < q.y + q.len),
    );
  const from = b.horiz ? b.x : b.y,
    to = b.horiz ? move.x : move.y,
    step = Math.sign(to - from);
  for (
    let p = step > 0 ? from + b.len : from - 1;
    step > 0 ? p < to + b.len : p >= to;
    p += step
  ) {
    if (p < 0 || p > 5) break;
    const q = b.horiz ? cell(p, b.y) : cell(b.x, p);
    if (q) return { blocker: q.id, dx, dy };
  }
  return { dx, dy };
}
