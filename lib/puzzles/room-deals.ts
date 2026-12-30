import { UserError } from '../http/response.ts';
import type { GenerationSnapshot } from '../rite/generation-settings.ts';
import type { Level } from '../rite/levels.ts';
import {
  createPuzzle,
  type PuzzleRequest,
  type StandalonePuzzle,
} from '../rite/puzzle.ts';
import type { RoomBoard } from './boards/boards.ts';
import { ROOM_LEVELS, type RoomLevel } from './boards/dealing.ts';
import type { Cell } from './boards/mask.ts';
import {
  GAME_NAMES,
  isPattern,
  type RoomGame,
  type RoomOnlyGame,
} from './games.ts';
import { dealSeal } from './seal/deal.ts';
import { dealSouls } from './souls/deal.ts';
import type { SpellAnswer, SpellBoard } from './spell/board.ts';
import { dealSpell } from './spell/deal.ts';

/** What deals the boards of a game: Lost Souls and Seal of Warding alike. */
type Dealer = (
  seed: string,
  level: RoomLevel,
) => { board: RoomBoard; answer: Cell[][] };
type Dealers = Record<'souls' | 'seal', Dealer> & {
  spell: (
    seed: string,
    level: Level,
  ) => { board: SpellBoard; answer: SpellAnswer };
};
/**
 * What deals the boards of each revision, the last one for new puzzles. A seed
 * deals one board for good, so a change that would deal another (to a dealer,
 * a measure of effort, a band or a reserve) goes in a revision of its own and
 * the old one stays for the links and attempts that name it.
 */
const REVISIONS: readonly Dealers[] = [
  { souls: dealSouls, seal: dealSeal, spell: dealSpell },
];
export const ROOM_REVISION = REVISIONS.length;

/** What a puzzle of the Puzzle Room's own games says besides its board. */
type Dealt<Game extends RoomOnlyGame, Levels extends Level> = {
  pattern: Game;
  level: Levels;
  seed: string;
  /** With the three above it, everything it takes to deal this board again. */
  revision: number;
  /** Its place in the campaign, whose boards no dealer made. */
  campaignStage?: number;
};
/** A dealt puzzle of Lost Souls or Seal of Warding, for the server alone. */
export type MaskPuzzle = Dealt<'souls' | 'seal', RoomLevel> & {
  board: RoomBoard;
  /** One answer of possibly many: paths or wards. Never sent to a player. */
  answer: Cell[][];
};
/** The same of Spellcaster. */
export type SpellPuzzle = Dealt<'spell', Level> & {
  board: SpellBoard;
  answer: SpellAnswer;
};
export type RoomPuzzle = MaskPuzzle | SpellPuzzle;
/** A puzzle of any game, as the server keeps it. */
export type AnyPuzzle = StandalonePuzzle | RoomPuzzle;

/**
 * The puzzle a request names. It throws before anything is started or timed
 * when there is none, and a player can ask again.
 */
export function dealRoomPuzzle(
  request: PuzzleRequest<'souls' | 'seal'>,
): MaskPuzzle;
export function dealRoomPuzzle(request: PuzzleRequest<'spell'>): SpellPuzzle;
export function dealRoomPuzzle(
  request: PuzzleRequest<RoomOnlyGame>,
): RoomPuzzle;
export function dealRoomPuzzle({
  pattern,
  level: wanted,
  seed,
  revision = ROOM_REVISION,
}: PuzzleRequest<RoomOnlyGame>): RoomPuzzle {
  const dealers = REVISIONS[revision - 1];
  if (!dealers)
    throw new UserError('This link needs a newer version of Fearville.');
  if (pattern === 'spell') {
    const { board, answer } = dealers.spell(seed, wanted);
    return { pattern, level: wanted, seed, revision, board, answer };
  }
  const level = ROOM_LEVELS.find((each) => each === wanted);
  if (!level)
    throw new UserError(`${GAME_NAMES[pattern]} has no level ${wanted}.`);
  const { board, answer } = dealers[pattern](seed, level);
  return { pattern, level, seed, revision, board, answer };
}

/** Reads the published puzzle settings, or those of an older revision. */
export type ReadGeneration = (revision?: number) => Promise<GenerationSnapshot>;
/** The puzzle a request for any game names. */
export async function dealPuzzle(
  { pattern, ...rest }: PuzzleRequest<RoomGame>,
  generation: ReadGeneration,
): Promise<AnyPuzzle> {
  return isPattern(pattern)
    ? createPuzzle({ pattern, ...rest }, await generation(rest.revision))
    : dealRoomPuzzle({ pattern, ...rest });
}
