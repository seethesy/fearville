import '../../app/hub.css';
import '../../app/styles/puzzles.css';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ScoreCard } from '@/components/puzzles/score-card';
import type {
  AttemptState,
  AttemptView,
  PuzzleScore,
} from '@/lib/puzzles/types';

const SCORE: PuzzleScore = {
  time: 20000,
  effort: 30000,
  modifier: 1.5,
  stars: 2,
  total: 75000,
  next: 96000,
};
const solved: AttemptState = {
  seq: 4,
  moves: 4,
  checks: 0,
  active: 41000,
  running: false,
  solved: true,
  score: SCORE,
};
const view = (from: Partial<AttemptView>) =>
  ({
    ...solved,
    id: 'a',
    source: 'free',
    pattern: 'board',
    level: 2,
    ...from,
  }) as AttemptView;
const card = (from: Partial<AttemptView>, result = solved) =>
  render(<ScoreCard view={view(from)} result={result} retry={() => {}} />);

test('the Solved card of a campaign level shows its stars and what the next one takes', async () => {
  // The server marks every campaign board as practice, a level's own too.
  await card({ source: 'campaign', stage: 2, practice: true });
  await expect
    .element(page.getByRole('status'))
    .toHaveTextContent('Score 75000, 2 of 3 stars');
  await expect.element(page.getByText('Next star at 96,000')).toBeVisible();
  expect(document.querySelectorAll('.score-stars')).toHaveLength(1);
});

test('a puzzle outside the campaign shows its score and no star, for a screen reader too', async () => {
  for (const from of [
    { source: 'free' },
    { source: 'free', replayed: true },
    // A campaign level opened from a shared link.
    { source: 'free', practice: true },
    { source: 'saved' },
    { source: 'challenge' },
  ] as Partial<AttemptView>[]) {
    const { unmount } = await card(from);
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Score 75000');
    expect(document.body.textContent).toContain('75,000');
    expect(document.body.textContent).not.toMatch(/star|[★☆]/i);
    expect(document.querySelector('.score-stars, .star')).toBeNull();
    await unmount();
  }
});
