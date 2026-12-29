import type { Results } from '@/lib/puzzles/types';
import { clockText } from '@/lib/puzzles/clock';

/** The five numbers of a game's results: a score with none behind it is a dash. */
function numbersOf(rows: readonly Results[]) {
  const solved = rows.filter((row) => row.played);
  const sum = (key: 'played' | 'total' | 'conceded') =>
    rows.reduce((total, row) => total + (row[key] ?? 0), 0);
  const some = (value: () => number | string) =>
    solved.length ? value() : '—';
  return {
    Highscore: some(() => Math.max(...solved.map((row) => row.best))),
    Fastest: some(() =>
      clockText(Math.min(...solved.map((row) => row.fastest))),
    ),
    Total: some(() => sum('total')),
    Completed: sum('played'),
    Conceded: sum('conceded'),
  };
}

/** How the player has done at one game: at the chosen level, and at all. */
export function ResultPanels({
  rows,
  level,
}: {
  rows: Results[];
  level: number;
}) {
  return (
    <div className="puzzle-results">
      {[level, 0].map((choice) => (
        <section className="panel" key={choice}>
          <h3>{choice ? 'Level ' + choice : 'All levels'}</h3>
          <dl>
            {Object.entries(
              numbersOf(rows.filter((r) => !choice || choice === r.level)),
            ).map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value.toLocaleString('en-US')}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
