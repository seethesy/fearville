import { UserError } from '../http/response.ts';
import { PATTERNS, type BoardSize, type Pattern } from './types.ts';

/** The Puzzle Room's difficulty scale, easiest first. */
export const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export type Level = (typeof LEVELS)[number];
export const isLevel = (value: unknown): value is Level =>
  LEVELS.includes(value as Level);

/** The Escape board each level deals: the one place a level's size is set. */
export const BOARD_SIZE_BY_LEVEL: Record<Level, BoardSize> = {
  1: 5,
  2: 5,
  3: 6,
  4: 6,
  5: 6,
  6: 6,
  7: 7,
  8: 7,
  9: 7,
  10: 7,
};

/** The fewest moves an Escape board of each level takes, least and most. */
export const ESCAPE_MOVES: Record<Level, readonly [number, number]> = {
  1: [3, 5],
  2: [6, 9],
  3: [10, 13],
  4: [14, 20],
  5: [21, 27],
  6: [28, 32],
  7: [33, 36],
  8: [37, 40],
  9: [41, 45],
  10: [46, 60],
};

/**
 * Three names for a level: replay links, saved progress and tables still in
 * play use them, and so do the generators of the two reasoning puzzles.
 */
export const DIFFICULTIES = ['easy', 'standard', 'hard'] as const;
export type PuzzleDifficulty = (typeof DIFFICULTIES)[number];
export const DIFFICULTY_LEVEL: Record<PuzzleDifficulty, Level> = {
  easy: 2,
  standard: 4,
  hard: 6,
};
export const difficultyOf = (level: Level): PuzzleDifficulty =>
  level < 4 ? 'easy' : level < 6 ? 'standard' : 'hard';

/** The levels the two reasoning puzzles have settings for. */
const REASONING_LEVELS: readonly Level[] = [2, 4, 6];
/** The levels whose settings a puzzle really has, for the workshop to edit. */
export const tunedLevels = (pattern: Pattern): readonly Level[] =>
  pattern === 'board' || pattern === 'lab' ? LEVELS : REASONING_LEVELS;
/** Whose settings a puzzle uses at `level`: the nearest it has at or below. */
export const settingsLevel = (pattern: Pattern, level: Level): Level => {
  const levels = tunedLevels(pattern);
  return levels.findLast((own) => own <= level) ?? levels[0];
};

/**
 * A level as a request names it: `level` from 1 to 10, or one of the three
 * names as `difficulty`.
 */
export function requestedLevel(value: {
  level?: unknown;
  difficulty?: unknown;
}): Level {
  if (value.level === undefined && value.difficulty !== undefined) {
    const name = value.difficulty as PuzzleDifficulty;
    if (DIFFICULTIES.includes(name)) return DIFFICULTY_LEVEL[name];
  }
  if (!isLevel(value.level))
    throw new UserError('Choose a difficulty level from 1 to 10.');
  return value.level;
}

export const notOffered = (
  pattern: Pattern,
  level: Level,
  offered: readonly Level[],
) =>
  `${PATTERNS[pattern]} has no level ${level} yet. Choose a level from ${offered[0]} to ${offered.at(-1)}.`;
