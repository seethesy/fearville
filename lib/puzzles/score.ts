import type { RoomGame } from './games.ts';
import type { PuzzleScore } from './types.ts';

const rates = [6000, 5500, 5000, 4500, 4000, 3500, 3000, 2500, 2000, 1000];
/** Spellcaster: a few points for each extra word, up to a number of them. */
const EXTRA_POINTS = 250;
const MOST_EXTRAS = 10;
/** The points for time at the start, what a second and a third star take, and
    the most there is to win, all before the difficulty counts. */
type Scale = { time: number; stars: readonly [number, number]; most: number };
const SCALE: Scale = { time: 30000, stars: [44000, 64000], most: 80000 };
/** Judged by time alone, so that its time starts higher. */
const TIME_ALONE: Scale = {
  time: 50000,
  stars: [27500, 40000],
  most: 50000 + EXTRA_POINTS * MOST_EXTRAS,
};
export const scaleOf = (game: RoomGame) =>
  game === 'spell' ? TIME_ALONE : SCALE;
/** Accuracy without a mistake. */
export const FULL_ACCURACY = 50000;

/** What a solve is judged by besides its time. */
export type Effort =
  | { par: number; moves: number }
  | { errors: number }
  /** Words found beyond the ones the puzzle asks for. */
  | { extras: number };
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
  if (game === 'spell') return { extras: checks };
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

const pointsFor = (effort: Exclude<Effort, { extras: number }>) =>
  'errors' in effort
    ? accuracy(effort.errors)
    : Math.round((FULL_ACCURACY * effort.par) / Math.max(1, effort.moves));

/** Called only from server-confirmed attempts. */
export function scorePuzzle(
  level: number,
  active: number,
  effort: Effort,
): PuzzleScore {
  const words = 'extras' in effort;
  const scale = words ? TIME_ALONE : SCALE;
  const time = Math.max(
    0,
    Math.round(
      scale.time - (Math.floor(active / 1000) * rates[level - 1]) / 60,
    ),
  );
  const points = words ? 0 : pointsFor(effort);
  const extras = words
    ? EXTRA_POINTS * Math.min(MOST_EXTRAS, effort.extras)
    : undefined;
  const modifier = (level + 1) / 2;
  const base = time + points + (extras ?? 0);
  const [two, three] = scale.stars;
  const stars = base >= three ? 3 : base >= two ? 2 : 1;
  return {
    time,
    effort: points,
    ...(extras === undefined ? {} : { extras }),
    modifier,
    stars,
    total: Math.round(base * modifier),
    ...(stars < 3 ? { next: (stars === 1 ? two : three) * modifier } : {}),
  };
}
export const scoreVersion = 1;
