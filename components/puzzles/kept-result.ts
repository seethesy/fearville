'use client';
import { useEffect } from 'react';
import { keepAddress } from '@/lib/page-change';
import type { LineView, Unheard } from '@/lib/puzzles/line';

/**
 * What the history entry of a playing screen keeps of its attempt, so that a
 * page that loads in its place opens on the result: the attempt, from the
 * moment it is solved or conceded here, and the steps the server has not
 * confirmed.
 */
type KeptResult = { puzzleResult?: string; puzzleUnheard?: Unheard };
export const NO_RESULT: KeptResult = {
  puzzleResult: undefined,
  puzzleUnheard: undefined,
};
export const keptResult = () => (window.history.state ?? {}) as KeptResult;

export function useKeptResult(attempt: string, status?: LineView) {
  const { solved, conceded, deciding } = status ?? {};
  const ended = solved || conceded;
  useEffect(() => {
    const kept = keptResult();
    const { href } = window.location;
    if (ended || deciding)
      keepAddress(href, {
        ...kept,
        puzzleResult: attempt,
        puzzleUnheard: ended ? undefined : deciding,
      });
    // The answer was wrong: the attempt goes on.
    else if (kept.puzzleUnheard && kept.puzzleResult === attempt)
      keepAddress(href, { ...kept, ...NO_RESULT });
  }, [attempt, ended, deciding]);
}
