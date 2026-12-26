import { useEffect, useState } from 'react';
import type { Pattern } from '@/lib/rite/types';
import type { Level } from '@/lib/rite/levels';
import { puzzleGamesOn } from '@/lib/flags/catalog';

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
