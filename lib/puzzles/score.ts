import type { RoomGame } from './games.ts';
import type { PuzzleScore } from './types.ts';

const rates = [6000, 5500, 5000, 4500, 4000, 3500, 3000, 2500, 2000, 1000];
/** What a second and a third star take, and the most there is to win, before
    the difficulty counts. */
export const STAR_POINTS = [44000, 64000] as const;
export const MOST_POINTS = 80000;
/** Accuracy without a mistake. */
export const FULL_ACCURACY = 50000;

/** What a solve is judged by besides its time. */
export type Effort = { par: number; moves: number } | { errors: number };
/** What counts as a mistake in a game judged by them, on the points card. */
export const ERROR_NAMES: Partial<Record<RoomGame, string>> = {
  souls: 'Incorrect Paths',
  seal: 'Incorrect Wards',
};
/** The effort of a solved attempt, by the counts the server keeps for it. */
export function effortOf(
  game: RoomGame,
  par: number | undefined,
  { moves, checks }: { moves: number; checks: number },
): Effort {
  if (par !== undefined) return { par, moves };
  // Where the player asks for a check, the last one succeeded.
  return { errors: game in ERROR_NAMES ? checks : Math.max(0, checks - 1) };
}
const accuracy = (errors: number) =>
  Math.max(
    0,
    FULL_ACCURACY -
      10000 * Math.min(2, errors) -
      6000 * Math.min(3, Math.max(0, errors - 2)) -
      2000 * Math.max(0, errors - 5),
  );

/** Called only from server-confirmed attempts. */
export function scorePuzzle(
  level: number,
  active: number,
  effort: Effort,
): PuzzleScore {
  const time = Math.max(
    0,
    Math.round(30000 - (Math.floor(active / 1000) * rates[level - 1]) / 60),
  );
  const points =
    'errors' in effort
      ? accuracy(effort.errors)
      : Math.round((FULL_ACCURACY * effort.par) / Math.max(1, effort.moves));
  const modifier = (level + 1) / 2;
  const base = time + points;
  const [two, three] = STAR_POINTS;
  const stars = base >= three ? 3 : base >= two ? 2 : 1;
  return {
    time,
    effort: points,
    modifier,
    stars,
    total: Math.round(base * modifier),
    ...(stars < 3 ? { next: (stars === 1 ? two : three) * modifier } : {}),
  };
}
export const scoreVersion = 1;
