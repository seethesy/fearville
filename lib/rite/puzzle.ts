import { UserError } from '../http/response.ts';
import { boardSize } from './board.ts';
import { levelPuzzle, offeredLevels } from './bank.ts';
import { CASES } from './edition.ts';
import { generateGrid, roomCase } from './grid.ts';
import { generateRitual } from './ritual.ts';
import {
  PATTERNS,
  type Pattern,
  type Block,
  type BoardSize,
  type Vial,
  type CaseScope,
  type Clue,
  type Triple,
  type Page,
  type Altar,
  type RitualRule,
} from './types.ts';
import {
  DEFAULT_GENERATION,
  levelProfile,
  type GenerationSnapshot,
} from './generation-settings.ts';
import {
  BOARD_SIZE_BY_LEVEL,
  difficultyOf,
  notOffered,
  requestedLevel,
  type Level,
  type PuzzleDifficulty,
} from './levels.ts';

// Practice puzzles are independent of tables. This payload must never be built
// from a live squad: solutions are intentionally available for local practice.
export type StandalonePuzzle = {
  campaignStage?: number;
  pattern: Pattern;
  level: Level;
  /** The level's old name, for pages opened before there were levels. */
  difficulty: PuzzleDifficulty;
  seed: string;
  revision: number;
  /** See `PuzzleRequest`. */
  edition?: typeof CASES;
  board?: { size?: BoardSize; blocks: Block[]; par: number };
  lab?: { vials: Vial[]; par: number };
  grid?: { scope?: CaseScope; clues: Clue[]; solution: Triple[] };
  ritual?: {
    book: Page[];
    omens: number[][];
    altar: Altar;
    target: Altar;
    decoys?: number[][];
    rules?: RitualRule[];
  };
};
export type PuzzleRequest<Game = Pattern> = {
  pattern: Game;
  level: Level;
  seed: string;
  revision?: number;
  /**
   * Which kind of case a seed opens. A replay link without one is older than
   * the cases with a killing, and opens the five by five riddle it always did.
   */
  edition?: typeof CASES;
};
/** A request for a puzzle of one of `games`, each by its name for a player. */
export function requestFor<Game extends string>(
  raw: unknown,
  games: Readonly<Record<Game, string>>,
): PuzzleRequest<Game> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new UserError('Choose a puzzle.');
  const value = raw as Record<string, unknown>;
  if (typeof value.pattern !== 'string' || !Object.hasOwn(games, value.pattern))
    throw new UserError('Choose a valid puzzle.');
  if (
    typeof value.seed !== 'string' ||
    !value.seed.trim() ||
    value.seed.length > 80 ||
    value.seed.split('').some((character) => character.charCodeAt(0) < 32)
  )
    throw new UserError('Use a seed of 1–80 printable characters.');
  if (
    value.revision !== undefined &&
    (typeof value.revision !== 'number' ||
      !Number.isSafeInteger(value.revision) ||
      value.revision < 0)
  )
    throw new UserError('Invalid puzzle revision.');
  if (value.edition !== undefined && value.edition !== CASES)
    throw new UserError('This link needs a newer version of Fearville.');
  return {
    pattern: value.pattern as Game,
    level: requestedLevel(value),
    seed: value.seed.trim(),
    ...(value.revision === undefined
      ? {}
      : { revision: value.revision as number }),
    ...(value.pattern === 'grid' && value.edition === CASES
      ? { edition: CASES }
      : {}),
  };
}
export const puzzleRequest = (raw: unknown) => requestFor(raw, PATTERNS);
export function createPuzzle(
  request: PuzzleRequest,
  snapshot: GenerationSnapshot,
): StandalonePuzzle {
  const { pattern, level, seed } = request;
  const offered = offeredLevels(pattern);
  if (!offered.includes(level))
    throw new UserError(notOffered(PATTERNS[pattern], level, offered));
  const options = levelProfile(snapshot.settings.levels, level);
  const difficulty = difficultyOf(level);
  const result: StandalonePuzzle = {
    pattern,
    level,
    difficulty,
    seed,
    revision: snapshot.revision,
  };
  const generationSeed = `puzzle-v2:${pattern}:${level}:${seed}`;
  if (pattern === 'board') {
    const state = levelPuzzle('board', generationSeed, {
      ...options.board,
      size: BOARD_SIZE_BY_LEVEL[level],
    });
    result.board = {
      size: boardSize(state),
      blocks: state.blocks,
      par: state.par,
    };
  } else if (pattern === 'lab') {
    const state = levelPuzzle('lab', generationSeed, options.lab);
    result.lab = { vials: state.vials, par: state.par };
  } else if (pattern === 'grid' && request.edition === CASES) {
    const { candidateCount, targetRounds } = options.grid;
    const usual = levelProfile(DEFAULT_GENERATION.levels, level).grid;
    result.edition = CASES;
    result.grid = roomCase(generationSeed, level, {
      candidateCount,
      effort: targetRounds / usual.targetRounds,
    });
  } else if (pattern === 'grid') {
    const state = generateGrid(
      generationSeed,
      ['practice-1', 'practice-2', 'practice-3'],
      [],
      0,
      0,
      { ...options.grid, difficulty },
    );
    result.grid = { clues: state.clues, solution: state.solution };
  } else {
    const state = generateRitual(
      generationSeed,
      ['practice-1', 'practice-2', 'practice-3'],
      [],
      { ...options.ritual, difficulty },
    );
    const ritual = state.rituals['practice-1'];
    result.ritual = {
      book: state.book,
      omens: ritual.omens,
      altar: ritual.altar,
      target: ritual.target,
      rules: ritual.rules,
    };
  }
  return result;
}
