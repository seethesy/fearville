import { useState } from 'react';
import type { AttemptState, AttemptView } from '@/lib/puzzles/types';
import { clockText } from '@/lib/puzzles/clock';
export function ScoreCard({
  view,
  result,
  retry,
}: {
  view: AttemptView;
  result?: AttemptState;
  retry: () => void;
}) {
  const score = result?.score;
  const [initial] = useState(!!score);
  const grid = view.pattern === 'grid';
  if (view.pattern === 'ritual') return null;
  return (
    <>
      <output
        id="puzzle-score-summary"
        aria-live={initial ? 'off' : 'polite'}
        aria-atomic="true"
        className="sr-only"
      >
        {score && `Score ${score.total}, ${score.stars} of 3 stars`}
      </output>
      {score && result ? (
        <div className="score-card">
          <dl>
            <div>
              <dt>Time · {clockText(score.duration ?? result.active)}</dt>
              <dd>{score.time.toLocaleString('en-US')}</dd>
            </div>
            <div>
              <dt>
                {grid ? 'Checks' : 'Moves'} ·{' '}
                {grid ? result.checks : result.moves}
              </dt>
              <dd>{score.effort.toLocaleString('en-US')}</dd>
            </div>
            <div>
              <dt>Difficulty · Level {view.level}</dt>
              <dd>× {score.modifier}</dd>
            </div>
          </dl>
          <div aria-hidden="true" className="score-total">
            <span>Total score</span>
            {score.total.toLocaleString('en-US')}
          </div>
          <div aria-hidden="true" className="score-stars">
            <span>{'★'.repeat(score.stars)}</span>
            {'☆'.repeat(3 - score.stars)}
          </div>
          {score.next && (
            <p>Next star at {score.next.toLocaleString('en-US')}</p>
          )}
          {view.source === 'campaign' || view.practice ? (
            <p>Campaign levels don’t count for the Leaderboard.</p>
          ) : result.replayed ? (
            <p>Replays don’t count for the Leaderboard.</p>
          ) : null}
        </div>
      ) : result ? (
        <p>No score recorded.</p>
      ) : (
        <p>
          Score on its way.{' '}
          <button type="button" className="secondary" onClick={retry}>
            Retry
          </button>
        </p>
      )}
    </>
  );
}
