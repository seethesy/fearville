import type { Pattern } from '@/lib/rite/types';
import type { StandalonePuzzle } from '@/lib/rite/puzzle';
import type { Level } from '@/lib/rite/levels';
import { gameFrom, identity, levelFrom } from './address';

// What the Puzzle Room keeps on this device: the last game and level chosen,
// and the puzzles solved. Private browsing may refuse all of it; the puzzles
// still work.
const PROGRESS_KEY = 'fearville-puzzles-progress-v1';
const LEVEL_KEY = 'fearville-puzzles-level-v1';
/** Where one of the three old level names was remembered. */
const DIFFICULTY_KEY = 'fearville-puzzles-difficulty-v1';
const GAME_KEY = 'fearville-puzzles-game-v1';

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
/** Whether it could be kept. */
function keep(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export const rememberedLevel = () =>
  levelFrom(read(LEVEL_KEY), read(DIFFICULTY_KEY));
export const rememberLevel = (level: Level) => keep(LEVEL_KEY, String(level));
export const rememberedGame = () => gameFrom(read(GAME_KEY));
export const rememberGame = (game: Pattern) => keep(GAME_KEY, game);

type Progress = { solved: string[]; unassisted: string[] };
function readProgress(): Progress {
  const none = { solved: [], unassisted: [] };
  try {
    const saved = JSON.parse(
      read(PROGRESS_KEY) ?? 'null',
    ) as Partial<Progress> | null;
    if (!Array.isArray(saved?.solved) || !Array.isArray(saved.unassisted))
      return none;
    const ids = (list: unknown[]) =>
      list.filter((value): value is string => typeof value === 'string');
    return { solved: ids(saved.solved), unassisted: ids(saved.unassisted) };
  } catch {
    return none;
  }
}
/** Record a solve; false when this browser cannot keep it. */
export function recordSolve(puzzle: StandalonePuzzle, hints: number) {
  const id = identity(puzzle);
  const { solved, unassisted } = readProgress();
  const add = (list: string[]) =>
    (list.includes(id) ? list : [...list, id]).slice(-2000);
  return keep(
    PROGRESS_KEY,
    JSON.stringify({
      solved: add(solved),
      unassisted: hints ? unassisted : add(unassisted),
    }),
  );
}
