import { UserError } from '../../http/response.ts';
import { rng } from '../../rite/random.ts';
import type { RoomBoard } from './boards.ts';
import { turnedBoard } from './variety.ts';

/** The levels the two games are dealt at (`gameLevels`). */
export type RoomLevel = 1 | 2 | 3 | 4;
export const ROOM_LEVELS: readonly RoomLevel[] = [1, 2, 3, 4];

/** The effort a level's boards take, least and most. */
export type Band = readonly [number, number];
export const inBand = (effort: number, [least, most]: Band) =>
  effort >= least && effort <= most;

/** The level a measured board belongs to, however it was made. */
export const levelOf = (
  effort: number,
  levels: Record<RoomLevel, { band: Band }>,
) => ROOM_LEVELS.find((level) => effort <= levels[level].band[1]);

/**
 * One of a game's fixed first levels. Its board and answer are written down and
 * not dealt, so neither a seed nor a newer dealer can change it.
 */
export type RoomStage<Board extends RoomBoard, Answer> = {
  /** Its name for good: a saved attempt points at it. */
  id: string;
  /** What a player meets here for the first time. */
  lesson: string;
  board: Board;
  /** One answer of possibly many. It stays on the server. */
  answer: Answer;
};

/** What dealing a board took. It says nothing of the board or its answer. */
export type DealNotes = {
  /** Boards that were tried. */
  tries: number;
  /** Why the others were not dealt, and how often. */
  refused: Record<string, number>;
  /** The board came out of the reserve. */
  reserve: boolean;
};
/** A board, what it takes, and the answer that proves it can be solved. */
export type Deal<Board extends RoomBoard, Answer, Effort> = {
  board: Board;
  answer: Answer;
  effort: Effort;
  notes: DealNotes;
};
/** Lowered only to force what happens when a search gives up. */
export type DealLimits<Board> = {
  tries?: number;
  reserve?: readonly Board[];
};

/** Counts why boards were not dealt. */
export function dealNotes() {
  const notes: DealNotes = { tries: 0, refused: {}, reserve: false };
  return {
    notes,
    refuse: (reason: string) => {
      notes.refused[reason] = (notes.refused[reason] ?? 0) + 1;
      return undefined;
    },
  };
}

/**
 * A board of the same level from the ones kept for when no other is found in
 * time: a seed always draws the same one, turned its own way. `prove` checks
 * it as if it were new, so a stored board that is wrong is passed over, and
 * with none left the player is asked to try again before anything starts.
 */
export function fromReserve<Board extends RoomBoard, Dealt>(
  seed: string,
  reserve: readonly Board[],
  prove: (board: Board) => Dealt | undefined,
): Dealt {
  const random = rng(`reserve:${seed}`);
  const first = Math.floor(random() * reserve.length);
  const turn = Math.floor(random() * 8);
  for (let i = 0; i < reserve.length; i++) {
    const kept = reserve[(first + i) % reserve.length];
    const dealt = prove(turnedBoard(kept, turn));
    if (dealt) return dealt;
  }
  throw new UserError('No puzzle is ready. Try again.', 503);
}
