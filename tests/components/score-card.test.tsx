import '../../app/hub.css';
import '../../app/styles/puzzles.css';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ScoreCard } from '@/components/puzzles/score-card';
import type { RoomGame } from '@/lib/puzzles/games';
import { effortOf, scorePuzzle } from '@/lib/puzzles/score';
import type { AttemptState, AttemptView } from '@/lib/puzzles/types';

/** The card of a solve in two minutes at level 2. */
function card(pattern: RoomGame, counts: { moves: number; checks: number }) {
  const active = 120_000;
  const result: AttemptState = {
    seq: 1,
    ...counts,
    active,
    running: false,
    solved: true,
    score: scorePuzzle(2, active, effortOf(pattern, undefined, counts)),
  };
  const view = { ...result, id: 'a', source: 'free', pattern, level: 2 };
  return render(
    <ScoreCard view={view as AttemptView} result={result} retry={() => {}} />,
  );
}
const rows = () =>
  [...document.querySelectorAll('.score-card dl > div')].map((row) =>
    [...row.querySelectorAll('dt, small, dd')].map((part) =>
      part.textContent?.trim(),
    ),
  );

test('each mistake is taken from 50,000 on the card, apart from the time', async () => {
  await page.viewport(320, 600);
  for (const [pattern, name] of [
    ['souls', 'Incorrect Paths'],
    ['seal', 'Incorrect Wards'],
  ] as const)
    for (const [checks, lost, left] of [
      [0, '0', '50,000'],
      [3, '26,000', '24,000'],
      [12, '50,000', '0'],
    ] as const) {
      const { unmount } = await card(pattern, { moves: 80, checks });
      const sum = `50,000 − ${lost}`;
      expect(rows()).toEqual([
        ['Time · 2:00', '19,000'],
        [`${name} · ${checks}${sum}`, sum, left],
        ['Difficulty · Level 2', '× 1.5'],
      ]);
      const box = document.querySelector('.score-card')!;
      expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
      await unmount();
    }
});

test('a case still says its checks, the right one among them', async () => {
  await card('grid', { moves: 9, checks: 2 });
  expect(rows()[1]).toEqual(['Checks · 2', '40,000']);
  await expect.element(page.getByText('88,500')).toBeVisible();
});

test('Spellcaster counts its extra words, and says no moves and no checks', async () => {
  for (const [checks, points] of [
    [0, '0'],
    [1, '250'],
    [13, '2,500'],
  ] as const) {
    const { unmount } = await card('spell', { moves: 6, checks });
    expect(rows()).toEqual([
      ['Time · 2:00', '39,000'],
      [`Extra words · ${checks}`, points],
      ['Difficulty · Level 2', '× 1.5'],
    ]);
    expect(document.body.textContent).not.toMatch(/moves|checks/i);
    await unmount();
  }
});
