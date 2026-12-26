import { useCallback, useEffect, useRef, useState } from 'react';
import type { Pattern } from '@/lib/rite/types';
import type { StandalonePuzzle } from '@/lib/rite/puzzle';
import type { Level } from '@/lib/rite/levels';
import { puzzleGamesOn } from '@/lib/flags/catalog';
import type { PuzzleAddress } from './address';

/** The games in the order the Puzzle Room shows them. */
const ORDER: Pattern[] = ['board', 'lab', 'grid', 'ritual'];
type Offered = Partial<Record<Pattern, readonly Level[]>>;

/**
 * The games that are on, and the levels the server offers of each, so a level
 * opens without a new release. Until it answers, the games that start on.
 */
export function useOfferedGames() {
  const [offered, setOffered] = useState<Offered>();
  const [answered, setAnswered] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/api/puzzles', {
          signal: controller.signal,
        });
        if (!response.ok) return;
        const { games } = (await response.json()) as {
          games: { pattern: Pattern; levels: Level[] }[];
        };
        setOffered(
          Object.fromEntries(
            games.map(({ pattern, levels }) => [pattern, levels]),
          ),
        );
      } catch {
        /* The usual games stay; the server still answers for each puzzle. */
      } finally {
        if (!controller.signal.aborted) setAnswered(true);
      }
    })();
    return () => controller.abort();
  }, []);
  const on = offered
    ? (Object.keys(offered) as Pattern[])
    : puzzleGamesOn(null);
  return {
    games: ORDER.filter((game) => on.includes(game)),
    answered,
    /** The levels of a game; undefined when every level can be asked for. */
    levels: (game: Pattern | undefined) => game && offered?.[game],
  };
}

const newSeed = () => `night-${crypto.randomUUID().slice(0, 12)}`;

/**
 * The puzzle being played, and asking the server for one. A new one only
 * replaces it with `setPuzzle`, so the caller picks the moment.
 */
export function usePuzzle() {
  const [puzzle, setPuzzle] = useState<StandalonePuzzle | null>(null);
  const [pending, setPending] = useState<'play' | 'next' | 'url' | null>(null);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const generate = useCallback(
    async (
      wanted: Omit<PuzzleAddress, 'seed'> & { seed?: string },
      kind: 'play' | 'next' | 'url',
    ) => {
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      setPending(kind);
      setError('');
      try {
        const { pattern, level, seed = newSeed(), revision } = wanted;
        const response = await fetch('/api/puzzles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pattern,
            level,
            seed,
            ...(revision === undefined ? {} : { revision }),
          }),
          signal: controller.signal,
        });
        const data = (await response.json()) as {
          puzzle?: StandalonePuzzle;
          error?: string;
        };
        if (!response.ok || !data.puzzle)
          throw new Error(
            data.error || 'The puzzle could not be made. Please try again.',
          );
        return controller.signal.aborted ? null : data.puzzle;
      } catch (failure) {
        if (!controller.signal.aborted)
          setError(
            failure instanceof Error
              ? failure.message
              : 'The puzzle could not be loaded. Please try again.',
          );
        return null;
      } finally {
        if (!controller.signal.aborted) setPending(null);
      }
    },
    [],
  );
  /** Let go of a request still under way, and of the last one's error. */
  const cancel = useCallback(() => {
    request.current?.abort();
    setPending(null);
    setError('');
  }, []);
  useEffect(() => () => request.current?.abort(), []);
  return { puzzle, setPuzzle, pending, error, generate, cancel };
}
