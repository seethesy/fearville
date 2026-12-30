import type { RoomGame } from './games.ts';
import {
  replay,
  RESET,
  startRun,
  takeStep,
  type OpenPuzzle,
  type Position,
} from './run.ts';
import type { ConcededAnswer } from './types.ts';

/** The longest a conceded puzzle takes to solve itself, in milliseconds. */
export const LONGEST = 10_000;
/** Kept back from it, for timers and frames that come late. */
const SPARE = 500;
/** The board as the player left it, before anything moves. */
const LOOK = 500;
/** The board back at its start, before the first step from there. */
const RESTART = 900;

/**
 * How long a step takes when there is time: about as long as its own motion
 * and sound. `end` is what follows the last step, up to the card.
 */
type Pace = { step: number; end: number };
const PACE: Partial<Record<RoomGame, Pace>> = {
  board: { step: 480, end: 1000 },
  lab: { step: 1150, end: 700 },
  // A step is one square of a path or one stone of a ward.
  souls: { step: 220, end: 900 },
  seal: { step: 260, end: 900 },
};
const PLACING: Pace = { step: 700, end: 900 };

export type Playback = {
  /** The board after each step, as the player left it first. */
  positions: Position[];
  /** When each of them shows, from the start of the playback. */
  at: number[];
  /** When the last step has played and the board shows as solved. */
  solved: number;
  /** When the card follows. */
  over: number;
  /** It goes back to its start first: there was no way on. */
  restarts: boolean;
};

/**
 * A conceded puzzle solving itself (the steps of `ConcededAnswer`). A long
 * solution plays faster, so that all of it stays within `LONGEST`.
 */
export function playbackOf(
  pattern: RoomGame,
  puzzle: OpenPuzzle,
  { steps, solution }: ConcededAnswer,
): Playback {
  const left = replay(puzzle, steps, { moves: 0, checks: 0 });
  let run = left ? { ...left, solved: false } : startRun(puzzle);
  const positions = [run.position];
  const at = [0];
  const { step: natural, end } = PACE[pattern] ?? PLACING;
  const restarts = solution[0] === RESET;
  const lead = LOOK + (restarts ? RESTART : 0);
  const moves = solution.length - (restarts ? 1 : 0);
  const step = Math.min(
    natural,
    (LONGEST - SPARE - lead - end) / Math.max(1, moves),
  );
  for (const [i, word] of solution.entries()) {
    const next = takeStep(puzzle, run, word);
    if (!next) break;
    run = next;
    positions.push(run.position);
    at.push(restarts && !i ? LOOK : lead + step * (i - (restarts ? 1 : 0)));
  }
  const solved = at.at(-1)! + (positions.length > 1 ? step : 0);
  return { positions, at, solved, over: solved + end, restarts };
}
