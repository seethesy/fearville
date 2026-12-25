// Vigil members' devices playing the Night Rite, each from its own view:
// on its turn a device makes the next move of a shortest solution to the
// board it is shown, and ends a laboratory turn after one pour, as a
// player taps End turn. Nothing here reads another seat's view or the game.
import { boardSize, solveBoard } from '../lib/rite/board.ts';
import { solveLab } from '../lib/rite/lab.ts';
import type { Command } from '../lib/game/types.ts';
import type { RitePuzzleView } from '../lib/rite/view.ts';

/** What of a seat's own view the device reads. */
export type SeatRite =
  | { host: false; epoch: string; puzzle?: RitePuzzleView | null }
  | { host: true }
  | null
  | undefined;

const turnOf = (rite: SeatRite) =>
  rite && !rite.host && rite.puzzle?.phase === 'turn' && rite.puzzle.turn
    ? { rite, puzzle: rite.puzzle, turn: rite.puzzle.turn }
    : null;

/** The move the seat makes now, or null when it is not the seat's turn. */
export function nextMove(seen: SeatRite, night: number): Command | null {
  const own = turnOf(seen);
  if (!own) return null;
  const base = { epoch: own.rite.epoch, night, turn: own.turn };
  if (own.puzzle.type === 'board' && own.puzzle.blocks) {
    const move = solveBoard(
      own.puzzle.blocks,
      undefined,
      undefined,
      boardSize(own.puzzle),
    )?.[0];
    if (move) return { action: 'riteBoardMove', ...base, ...move };
  }
  if (own.puzzle.type === 'lab' && own.puzzle.vials) {
    const pour = solveLab(own.puzzle.vials)?.[0];
    if (pour) return { action: 'riteLabPour', ...base, ...pour };
  }
  return { action: 'ritePass', ...base };
}

/**
 * Every seat in `seats` whose turn it is makes its move. Returns whether
 * any seat moved.
 */
export async function playTurns(
  seats: readonly number[],
  night: number,
  read: (n: number) => SeatRite,
  send: (n: number, c: Command) => Promise<unknown>,
): Promise<boolean> {
  let moved = false;
  for (const n of seats) {
    const c = nextMove(read(n), night);
    if (!c) continue;
    await send(n, c);
    moved = true;
    if (c.action !== 'riteLabPour') continue;
    const after = turnOf(read(n));
    if (after)
      await send(n, {
        action: 'ritePass',
        epoch: after.rite.epoch,
        night,
        turn: after.turn,
      });
  }
  return moved;
}
