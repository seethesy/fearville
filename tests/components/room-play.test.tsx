import '../../app/styles/rite/painted.css';
import '../../app/styles/puzzles.css';
import '../../app/styles/souls.css';
import '../../app/styles/seal.css';
import { afterEach, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { PuzzlePlayer } from '@/components/puzzles/player';
import { playCue } from '@/components/puzzles/board-audio';
import type { SoulsBoard, SealBoard } from '@/lib/puzzles/boards/boards';

vi.mock('@/components/puzzles/board-audio', () => ({ playCue: vi.fn() }));
const souls: SoulsBoard = {
  game: 'souls',
  version: 1,
  mask: ['######', '######'],
  pairs: [{ mark: 'moon', soul: '0:0', grave: '5:0' }],
};
const seal: SealBoard = { game: 'seal', version: 1, mask: ['####'], size: 2 };
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  localStorage.setItem('fearville-motion', 'off');
});

test('one burst commits every square and the result waits for the two second finale', async () => {
  localStorage.removeItem('fearville-motion');
  await render(<PuzzlePlayer pattern="souls" puzzle={{ souls }} />);
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  await userEvent.dragAndDrop(
    page.getByRole('button', { name: /moon soul/ }),
    page.getByRole('button', { name: /moon grave/ }),
  );
  expect(vi.mocked(playCue).mock.calls.map(([key]) => key)).toEqual([
    'souls-switch',
    'souls-soul',
    ...Array(5).fill('souls-step'),
    'souls-link',
    'souls-win',
  ]);
  await vi.advanceTimersByTimeAsync(1999);
  expect(document.querySelector('.puzzle-solved')).toBeNull();
  await vi.advanceTimersByTimeAsync(1);
  vi.useRealTimers();
  await expect
    .element(page.getByRole('heading', { name: 'The souls are at rest' }))
    .toBeVisible();
});

test('reopening is silent and reduced motion goes directly to the result', async () => {
  await render(
    <PuzzlePlayer
      pattern="seal"
      puzzle={{ seal }}
      opening={{ steps: ['w0:0', 'w0:0>1:0'], moves: 2, checks: 0 }}
    />,
  );
  expect(playCue).not.toHaveBeenCalled();
  await userEvent.dragAndDrop(
    page.getByRole('button', { name: /Stone 3, 1/ }),
    page.getByRole('button', { name: /Stone 4, 1/ }),
  );
  await expect
    .element(page.getByRole('heading', { name: 'The barrier holds' }))
    .toBeVisible();
  expect(vi.mocked(playCue).mock.calls.map(([key]) => key)).toEqual([
    'seal-stone',
    'seal-step',
    'seal-link',
    'seal-win',
  ]);
});

for (const width of [375, 1280]) {
  test(
    'irregular boards fit beside their active rules at ' + width + 'px',
    async () => {
      const { SEAL_STAGES } = await import('@/lib/puzzles/seal/stages');
      const { SOULS_STAGES } = await import('@/lib/puzzles/souls/stages');
      await page.viewport(width, 844);
      try {
        const screen = await render(
          <section className="night-rite puzzle-play">
            <PuzzlePlayer
              pattern="seal"
              puzzle={{ seal: SEAL_STAGES[8].board }}
            />
          </section>,
        );
        const fits = (selector: string) => {
          const rect = document
            .querySelector(selector)!
            .getBoundingClientRect();
          expect(rect.width).toBeGreaterThan(200);
          expect(rect.left).toBeGreaterThanOrEqual(0);
          expect(rect.right).toBeLessThanOrEqual(width);
          expect(rect.bottom).toBeLessThanOrEqual(844);
        };
        fits('.seal-grid');
        expect(
          document.querySelectorAll('.seal-stone .seal-outline').length,
        ).toBeGreaterThan(0);
        await screen.rerender(
          <section className="night-rite puzzle-play">
            <PuzzlePlayer
              key="souls"
              pattern="souls"
              puzzle={{ souls: SOULS_STAGES[9].board }}
            />
          </section>,
        );
        fits('.souls-board');
      } finally {
        await page.viewport(390, 844);
      }
    },
  );
}
