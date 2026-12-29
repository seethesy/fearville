import { useState } from 'react';
import type { AttemptState, AttemptView } from '@/lib/puzzles/types';
import { clockText } from '@/lib/puzzles/clock';
import { StarArc } from './star';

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
  // Stars mark progress in a campaign. A campaign level from a shared link is
  // a free puzzle, for practice.
  const campaign = view.source === 'campaign';
  if (view.pattern === 'ritual') return null;
  return (
    <>
      <output
        id="puzzle-score-summary"
        aria-live={initial ? 'off' : 'polite'}
        aria-atomic="true"
        className="sr-only"
      >
        {score &&
          `Score ${score.total}${campaign ? `, ${score.stars} of 3 stars` : ''}`}
      </output>
      {score && result ? (
        <div className="score-card">
          {campaign && (
            // The line above says them.
            <div aria-hidden="true">
              <StarArc
                won={score.stars}
                className="star-arc-big star-arc-arriving"
              />
            </div>
          )}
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
          {campaign && score.next && (
            <p>Next star at {score.next.toLocaleString('en-US')}</p>
          )}
          {campaign || view.practice ? (
            <p>Campaign levels don’t count for ranks.</p>
          ) : result.replayed ? (
            <p>Replays don’t count for ranks.</p>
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
