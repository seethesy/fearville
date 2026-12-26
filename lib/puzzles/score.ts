import type { PuzzleScore } from './types.ts';

const rates = [6000, 5500, 5000, 4500, 4000, 3500, 3000, 2500, 2000, 1000];
/** Called only from server-confirmed attempts. The last check succeeded. */
export function scorePuzzle(
  level: number,
  active: number,
  par: number | undefined,
  moves: number,
  checks: number,
): PuzzleScore {
  const time = Math.max(
    0,
    Math.round(30000 - (Math.floor(active / 1000) * rates[level - 1]) / 60),
  );
  const wrong = Math.max(0, checks - 1);
  const effort =
    par === undefined
      ? Math.max(
          0,
          50000 -
            10000 * Math.min(2, wrong) -
            6000 * Math.min(3, Math.max(0, wrong - 2)) -
            2000 * Math.max(0, wrong - 5),
        )
      : Math.round((50000 * par) / Math.max(1, moves));
  const modifier = (level + 1) / 2;
  const base = time + effort;
  const stars = base >= 64000 ? 3 : base >= 44000 ? 2 : 1;
  return {
    time,
    effort,
    modifier,
    stars,
    total: Math.round(base * modifier),
    ...(stars < 3 ? { next: (stars === 1 ? 44000 : 64000) * modifier } : {}),
  };
}
export const scoreVersion = 1;
