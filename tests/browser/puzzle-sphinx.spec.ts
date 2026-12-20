// The Sphinx's Riddles is solved by tapping tokens onto places,
// with full names, keyboard support and the clues beside the street (a tab
// beside it on phones).
import { expect, test, type Page } from '@playwright/test';
import {
  box,
  DESKTOP,
  metric,
  openPuzzle,
  ownRateLimit,
  PHONE,
} from './puzzles';

const CHARACTERS = [
  'Watchman',
  'Doctor',
  'Librarian',
  'Detective',
  'Mortician',
];
const LOCATIONS = ['Library', 'Garden', 'House', 'Market', 'Graveyard'];
const ACTIVITIES = ['Reading', 'Eating', 'Biking', 'Shopping', 'Sleeping'];
const SEED = 'browser-1';

type Triple = { character: number; location: number; activity: number };

/** Practice puzzles carry their solution for local checks (docs/night-rite.md). */
async function solution(page: Page): Promise<Triple[]> {
  await ownRateLimit(page);
  const response = await page.request.post('/api/puzzles', {
    data: { pattern: 'grid', difficulty: 'easy', seed: SEED },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const { puzzle } = (await response.json()) as {
    puzzle: { grid: { solution: Triple[] } };
  };
  return puzzle.grid.solution;
}

const token = (page: Page, name: string) =>
  page
    .getByRole('group', { name: /^(Characters|Activities)$/ })
    .getByRole('button', { name: new RegExp(`^${name}(,|$)`) });

async function noTruncation(page: Page) {
  const clipped = await page
    .locator('.sphinx-token span, .sphinx-slot span, .puzzle-place h3')
    .evaluateAll((els) =>
      els
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.textContent),
    );
  expect(clipped).toEqual([]);
}

for (const [name, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(name, () => {
    test.use({ viewport, hasTouch: name === 'phone', reducedMotion: 'reduce' });

    test('a full solution is entered with taps only', async ({ page }) => {
      const answer = await solution(page);
      await openPuzzle(page, 'grid', SEED);
      await expect(page.locator('.puzzle-player select')).toHaveCount(0);
      await noTruncation(page);
      for (const row of answer) {
        for (const [names, value] of [
          [CHARACTERS, row.character],
          [ACTIVITIES, row.activity],
        ] as const) {
          await token(page, names[value]).click();
          await expect(token(page, names[value])).toHaveAttribute(
            'aria-pressed',
            'true',
          );
          await page
            .getByRole('button', {
              name: `Put ${names[value]} at the ${LOCATIONS[row.location]}`,
            })
            .click();
        }
      }
      await expect(metric(page, 'Placed')).toHaveText('10 / 10');
      await noTruncation(page);
      await page.getByRole('button', { name: 'Check solution' }).click();
      await expect(page.getByRole('region', { name: 'Solved' })).toContainText(
        '1 check, no hints.',
      );
    });

    test('keyboard picks, places, moves and clears a token', async ({
      page,
    }) => {
      await openPuzzle(page, 'grid', SEED);
      await token(page, 'Doctor').focus();
      await page.keyboard.press('Enter');
      await page
        .getByRole('button', { name: 'Put Doctor at the Garden' })
        .focus();
      await page.keyboard.press('Enter');
      await expect(token(page, 'Doctor')).toHaveAccessibleName(
        'Doctor, at the Garden',
      );
      // Moving it to a new place clears the old one.
      await token(page, 'Doctor').focus();
      await page.keyboard.press('Space');
      await page
        .getByRole('button', { name: 'Put Doctor at the Market' })
        .focus();
      await page.keyboard.press('Enter');
      await expect(
        page.getByRole('button', { name: 'Clear Doctor from the Garden' }),
      ).toHaveCount(0);
      const placed = page.getByRole('button', {
        name: 'Clear Doctor from the Market',
      });
      await placed.focus();
      await page.keyboard.press('Enter');
      await expect(placed).toHaveCount(0);
      await expect(token(page, 'Doctor')).toHaveAccessibleName('Doctor');
      await expect(metric(page, 'Placed')).toHaveText('0 / 10');
    });

    test('the clue list has no inner scroll box', async ({ page }) => {
      await openPuzzle(page, 'grid', SEED);
      // On phones the clues are a tab beside the street.
      if (name === 'phone')
        await page
          .getByRole('group', { name: 'Sphinx sections' })
          .getByRole('button', { name: 'Clues' })
          .click();
      else
        await expect(
          page.getByRole('group', { name: 'Sphinx sections' }),
        ).toBeHidden();
      const clues = page.getByRole('region', { name: 'Clues', exact: true });
      await expect(clues).toBeVisible();
      expect(
        await clues.evaluate((el) => [
          getComputedStyle(el).overflowY,
          el.scrollHeight <= el.clientHeight + 1,
        ]),
      ).toEqual(['visible', true]);
    });
  });

test.describe('desktop layout', () => {
  test.use({ viewport: DESKTOP, reducedMotion: 'reduce' });

  test('the street and the first clues are visible together', async ({
    page,
  }) => {
    await openPuzzle(page, 'grid', SEED);
    const street = await box(page.locator('.puzzle-place').first());
    const clue = await box(page.locator('.puzzle-clue').first());
    for (const area of [street, clue]) {
      expect(area.top).toBeGreaterThanOrEqual(0);
      expect(area.bottom).toBeLessThanOrEqual(DESKTOP.height);
    }
    // The clues sit in a column beside the street, not below it.
    expect(clue.left).toBeGreaterThan(street.right);
  });
});
