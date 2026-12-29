import { UserError } from '../http/response.ts';
import type { PuzzleRequest } from '../rite/puzzle.ts';
import type { RoomBoard } from './boards/boards.ts';
import { ROOM_LEVELS, type RoomLevel } from './boards/dealing.ts';
import type { Cell } from './boards/mask.ts';
import { GAME_NAMES, type RoomOnlyGame } from './games.ts';
import { dealSeal } from './seal/deal.ts';
import { dealSouls } from './souls/deal.ts';

type Dealer = (
  seed: string,
  level: RoomLevel,
) => { board: RoomBoard; answer: Cell[][] };
/**
 * What deals the boards of each revision, the last one for new puzzles. A seed
 * deals one board for good, so a change that would deal another (to a dealer,
 * a measure of effort, a band or a reserve) goes in a revision of its own and
 * the old one stays for the links and attempts that name it.
 */
const REVISIONS: readonly Record<RoomOnlyGame, Dealer>[] = [
  { souls: dealSouls, seal: dealSeal },
];
export const ROOM_REVISION = REVISIONS.length;

/** A dealt puzzle of Lost Souls or Seal of Warding, for the server alone. */
export type RoomPuzzle = {
  pattern: RoomOnlyGame;
  level: RoomLevel;
  seed: string;
  /** With the three above it, everything it takes to deal this board again. */
  revision: number;
  board: RoomBoard;
  /** One answer of possibly many: paths or wards. Never sent to a player. */
  answer: Cell[][];
};

/**
 * The puzzle a request names. It throws before anything is started or timed
 * when there is none, and a player can ask again.
 */
export function dealRoomPuzzle({
  pattern,
  level: wanted,
  seed,
  revision = ROOM_REVISION,
}: PuzzleRequest<RoomOnlyGame>): RoomPuzzle {
  const level = ROOM_LEVELS.find((each) => each === wanted);
  if (!level)
    throw new UserError(`${GAME_NAMES[pattern]} has no level ${wanted}.`);
  const dealer = REVISIONS[revision - 1]?.[pattern];
  if (!dealer)
    throw new UserError('This link needs a newer version of Fearville.');
  const { board, answer } = dealer(seed, level);
  return { pattern, level, seed, revision, board, answer };
}
