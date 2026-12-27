import type { Results } from '@/lib/puzzles/types';
import { clockText } from '@/lib/puzzles/clock';
export function ResultPanels({
  rows,
  level,
}: {
  rows: Results[];
  level: number;
}) {
  return (
    <div className="puzzle-results">
      {[level, 0].map((choice) => {
        const set = rows.filter((r) => !choice || choice === r.level);
        const played = set.reduce((n, r) => n + r.played, 0);
        const mean = (key: 'average' | 'meanTime') =>
          Math.round(set.reduce((n, r) => n + r.played * r[key], 0) / played);
        return (
          <section className="panel" key={choice}>
            <h3>{choice ? 'Level ' + choice : 'All levels'}</h3>
            <dl>
              {Object.entries({
                'Games played': played,
                'Best score': played
                  ? Math.max(...set.map((r) => r.best))
                  : '—',
                'Average score': played ? mean('average') : '—',
                'Best time': played
                  ? clockText(Math.min(...set.map((r) => r.fastest)))
                  : '—',
                'Average time': played ? clockText(mean('meanTime')) : '—',
              }).map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value.toLocaleString('en-US')}</dd>
                </div>
              ))}
            </dl>
          </section>
        );
      })}
    </div>
  );
}
