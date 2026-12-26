import { PATTERNS, type Pattern } from '@/lib/rite/types';
import type { StandalonePuzzle } from '@/lib/rite/puzzle';
import {
  DIFFICULTIES,
  DIFFICULTY_LEVEL,
  isLevel,
  type Level,
  type PuzzleDifficulty,
} from '@/lib/rite/levels';

/** The puzzle an address asks to play. */
export type PuzzleAddress = {
  pattern: Pattern;
  level: Level;
  seed: string;
  revision?: number;
};

/** A level from a link or the browser's memory: a number or an old name. */
export const levelFrom = (level: string | null, name: string | null) => {
  if (isLevel(Number(level))) return Number(level) as Level;
  return DIFFICULTIES.includes(name as PuzzleDifficulty)
    ? DIFFICULTY_LEVEL[name as PuzzleDifficulty]
    : undefined;
};
/** A game from a link or the browser's memory. */
export const gameFrom = (pattern: string | null) =>
  pattern && Object.hasOwn(PATTERNS, pattern)
    ? (pattern as Pattern)
    : undefined;

/** The puzzle a replay address names, or null for the choosing screen. */
export function readAddress(search: string): PuzzleAddress | null {
  const query = new URLSearchParams(search);
  const seed = query.get('seed')?.trim();
  if (!seed) return null;
  const revision = query.has('revision')
    ? Number(query.get('revision'))
    : undefined;
  return {
    pattern: gameFrom(query.get('pattern')) ?? 'board',
    level: levelFrom(query.get('level'), query.get('difficulty')) ?? 1,
    seed,
    revision:
      revision !== undefined && Number.isSafeInteger(revision) && revision >= 0
        ? revision
        : undefined,
  };
}

/** A puzzle's replay link. */
export const puzzleUrl = (puzzle: StandalonePuzzle) => {
  const url = new URL('/puzzles', window.location.origin);
  url.search = new URLSearchParams({
    pattern: puzzle.pattern,
    level: String(puzzle.level),
    seed: puzzle.seed,
    revision: String(puzzle.revision),
  }).toString();
  return url;
};

export const identity = (puzzle: StandalonePuzzle) =>
  `${puzzle.pattern}:${puzzle.level}:${puzzle.revision}:${puzzle.seed}`;

export const matches = (
  puzzle: StandalonePuzzle | null,
  address: PuzzleAddress,
): puzzle is StandalonePuzzle =>
  !!puzzle &&
  puzzle.pattern === address.pattern &&
  puzzle.level === address.level &&
  puzzle.seed === address.seed &&
  (address.revision === undefined || puzzle.revision === address.revision);
