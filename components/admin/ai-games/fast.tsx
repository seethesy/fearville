'use client';
import { capital, plural } from '@/lib/ai-games/figures';
import type { Result } from '@/lib/ai-games/record';
import { Outcome } from './game';

/** How many games are listed. The record has them all. */
const LISTED = 10;

const wins = (results: readonly Result[]) => {
  const won = (side: Result['winner']) =>
    results.filter((r) => r.winner === side).length;
  const others = won(null);
  return [
    `Good won ${won('good')}`,
    `Evil won ${won('evil')}`,
    won('jester') && `the Jester won ${won('jester')}`,
    others && `${others} without a winner`,
  ]
    .filter(Boolean)
    .join(', ');
};

/** What is shown of games nobody can follow: how each one came out. */
export function FastGames({
  place,
  games,
  paused,
  results,
  onGame,
}: {
  place: number;
  games: number;
  paused: boolean;
  results: readonly Result[];
  onGame: (id: number) => void;
}) {
  return (
    <section className="panel">
      <h3>Results so far</h3>
      <p>
        Game {place} of {games} is {paused ? 'paused' : 'playing'}. At Fast
        nobody can follow it: its log opens when it is over.
      </p>
      {results.length > 0 && (
        <>
          <p>
            <strong>{plural(results.length, 'game')} played.</strong>{' '}
            {wins(results)}.
          </p>
          <ol className="ai-queue">
            {results.slice(0, LISTED).map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  className="ai-live"
                  onClick={() => onGame(r.id)}
                >
                  <Outcome game={r} />
                  <strong>Game {r.id}</strong>
                  <span>
                    Day {r.day}: {capital(r.reason)}.
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
