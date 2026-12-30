import { isLevel, type Level } from '@/lib/rite/levels';
import { hasEveryLevel, type RoomGame } from '@/lib/puzzles/games';
import { gameFrom, levelFrom } from './address';

// What the Puzzle Room keeps on this device: the last game and level chosen,
// and whom, which score and which level the Leaderboard shows.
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

/** A game with locked levels keeps its own; the others share one. */
const levelKey = (game: RoomGame) =>
  hasEveryLevel(game) ? LEVEL_KEY : `fearville-puzzles-level-${game}-v1`;
export const rememberedLevel = (game: RoomGame = 'board') =>
  levelFrom(
    read(levelKey(game)),
    hasEveryLevel(game) ? read(DIFFICULTY_KEY) : null,
  );
export const rememberLevel = (game: RoomGame, level: Level) =>
  keep(levelKey(game), String(level));
export const rememberedGame = () => gameFrom(read(GAME_KEY));
export const rememberGame = (game: RoomGame) => keep(GAME_KEY, game);

const BOARD_KEY = 'fearville-puzzles-leaderboard-v1';
export type BoardChoice = {
  players: 'friends' | 'everyone';
  score: 'best' | 'fastest' | 'total';
  /** 0 is all levels. */
  level: number;
};
/** The Leaderboard's last choices; each one it cannot read is the first. */
export function rememberedBoard(): BoardChoice {
  const [players, score, level] = (read(BOARD_KEY) ?? '').split(' ');
  return {
    players: players === 'everyone' ? players : 'friends',
    score: score === 'fastest' || score === 'total' ? score : 'best',
    level: isLevel(Number(level)) ? Number(level) : 0,
  };
}
export const rememberBoard = ({ players, score, level }: BoardChoice) =>
  keep(BOARD_KEY, [players, score, level].join(' '));

// The puzzle a guest asked to save, by its attempt, while this tab is away to
// sign in.
const WAITING_KEY = 'fearville-puzzle-to-save';
export function waitingSave() {
  try {
    return sessionStorage.getItem(WAITING_KEY);
  } catch {
    return null;
  }
}
export function keepWaitingSave(attempt: string | null) {
  try {
    if (attempt) sessionStorage.setItem(WAITING_KEY, attempt);
    else sessionStorage.removeItem(WAITING_KEY);
  } catch {
    /* It can be saved again once signed in. */
  }
}

const RETURN_KEY = 'fearville-puzzle-result';
export function rememberResult(id: string | null, challenge = false) {
  try {
    if (id)
      sessionStorage.setItem(
        RETURN_KEY,
        JSON.stringify({ id, search: location.search, challenge }),
      );
    else sessionStorage.removeItem(RETURN_KEY);
  } catch {
    /* Storage is optional. */
  }
}
export function waitingResult(): {
  id: string;
  search: string;
  challenge?: boolean;
} | null {
  try {
    return JSON.parse(sessionStorage.getItem(RETURN_KEY) ?? 'null');
  } catch {
    return null;
  }
}
