import type { Pattern } from '@/lib/rite/types';
import type { Level } from '@/lib/rite/levels';
import { gameFrom, levelFrom } from './address';

// What the Puzzle Room keeps on this device: the last game and level chosen.
// Private browsing may refuse it; the puzzles still work.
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
function keep(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* It is asked again next time. */
  }
}

export const rememberedLevel = () =>
  levelFrom(read(LEVEL_KEY), read(DIFFICULTY_KEY));
export const rememberLevel = (level: Level) => keep(LEVEL_KEY, String(level));
export const rememberedGame = () => gameFrom(read(GAME_KEY));
export const rememberGame = (game: Pattern) => keep(GAME_KEY, game);
