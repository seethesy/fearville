import { useState } from 'react';
import type {
  AttemptState,
  AttemptView,
  PuzzleScore,
} from '@/lib/puzzles/types';
import { clockText } from '@/lib/puzzles/clock';
import type { RoomGame } from '@/lib/puzzles/games';
import { ERROR_NAMES, FULL_ACCURACY } from '@/lib/puzzles/score';
import { StarArc } from './star';

const figure = (value: number) => value.toLocaleString('en-US');

/** What the solve was judged by besides its time, and the points for it. */
function EffortRow({
  pattern,
  result: { moves, checks },
  score: { effort, extras },
}: {
  pattern: RoomGame;
  result: AttemptState;
  score: PuzzleScore;
}) {
  const points = extras ?? effort;
  const errors = ERROR_NAMES[pattern];
  const [name, count] =
    extras !== undefined
      ? ['Extra words', checks]
      : errors !== undefined
        ? [errors, checks]
        : pattern === 'grid'
          ? ['Checks', checks]
          : ['Moves', moves];
  return (
    <div>
      <dt>
        {name} · {count}
        {errors !== undefined && (
          <small>
            {figure(FULL_ACCURACY)} − {figure(FULL_ACCURACY - points)}
          </small>
        )}
      </dt>
      <dd>{figure(points)}</dd>
    </div>
  );
}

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
              <dd>{figure(score.time)}</dd>
            </div>
            <EffortRow pattern={view.pattern} result={result} score={score} />
            <div>
              <dt>Difficulty · Level {view.level}</dt>
              <dd>× {score.modifier}</dd>
            </div>
          </dl>
          <div aria-hidden="true" className="score-total">
            <span>Total score</span>
            {figure(score.total)}
          </div>
          {campaign && score.next && <p>Next star at {figure(score.next)}</p>}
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
