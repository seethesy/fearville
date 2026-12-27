// The Saved tab: a guest who saves is asked to sign in and finds the puzzle
// saved afterwards; saved puzzles are played again and removed.
import { expect, test, type Page } from '@playwright/test';
import { box, openPuzzle, PHONE, solvePuzzle } from './puzzles';
import { expectNoSidewaysScroll, skipTutorials } from './support';

test.use({ viewport: PHONE, reducedMotion: 'reduce' });

const newSeed = () => `saved-${Math.random().toString(36).slice(2)}`;
const savedTab = (page: Page) =>
  page.getByRole('button', { name: 'Saved', exact: true });
const pause = (page: Page) => page.getByRole('button', { name: /^Pause/ });
const rows = (page: Page) => page.locator('.puzzle-saved li');

test('a guest saves a puzzle by signing in, plays it again and removes it', async ({
  page,
}) => {
  await skipTutorials(page);
  await page.goto('/puzzles');
  await savedTab(page).click();
  await expect(page.getByText('Puzzles you save appear here.')).toBeVisible();

  const first = newSeed();
  await openPuzzle(page, 'board', first);
  await pause(page).click();
  await page.getByRole('button', { name: 'Save puzzle' }).click();
  const dialog = page.getByRole('dialog', {
    name: 'Sign in to save this puzzle',
  });
  await expect(
    dialog.getByRole('button', { name: 'Continue with Google' }),
  ).toBeVisible();
  // Signing in leads to the home page; the staging account stands in for a
  // provider's.
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
  // The account is the suite's: leave no saved puzzles of an earlier run.
  const shelf = await page.request.get('/api/puzzles/attempts');
  const { saved } = (await shelf.json()) as { saved: { id: string }[] };
  for (const { id } of saved)
    await page.request.post('/api/puzzles/saves', {
      data: { action: 'remove', save: id },
    });
  await page.goto('/');
  await expect(page).toHaveURL(/\/puzzles/);
  await expect(savedTab(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(rows(page)).toHaveText([
    /Escape Fearville\s*Level 2 · Unsolved/,
  ]);

  // A second one, saved once it is solved, stands first.
  const second = newSeed();
  await openPuzzle(page, 'lab', second);
  await solvePuzzle(page, 'lab', second);
  const solved = page.getByRole('region', { name: 'Solved' });
  const save = solved.getByRole('button', { name: 'Save puzzle' });
  await save.click();
  await expect(
    solved.getByRole('button', { name: 'Saved', pressed: true }),
  ).toBeVisible();
  await solved
    .getByRole('button', { name: 'Puzzle Room', exact: true })
    .click();
  await savedTab(page).click();
  await expect(rows(page)).toHaveText([
    /Alchemist’s Laboratory\s*Level 2 · Solved/,
    /Escape Fearville\s*Level 2 · Unsolved/,
  ]);
  await expectNoSidewaysScroll(page);

  // Playing it is a new attempt at the same board.
  await rows(page)
    .nth(1)
    .getByRole('button', { name: /^Escape/ })
    .click();
  await expect(pause(page)).toBeVisible();
  await expect(page).toHaveURL(/\?saved=/);
  await page.getByRole('button', { name: 'Back to Puzzle Room' }).click();
  await expect(savedTab(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(
    rows(page)
      .nth(1)
      .getByRole('button', { name: /^Escape/ }),
  ).toBeFocused();

  const remove = page.getByRole('button', {
    name: 'Remove Alchemist’s Laboratory, level 2',
  });
  const target = await box(remove);
  expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
  await remove.click();
  await expect(rows(page)).toHaveCount(1);
  await expect(
    page.getByRole('button', { name: 'Remove Escape Fearville, level 2' }),
  ).toBeFocused();
  await page.reload();
  await savedTab(page).click();
  await expect(rows(page)).toHaveText([/Escape Fearville/]);
});

test('a player signed out on the way is asked to sign in, once', async ({
  page,
}) => {
  await skipTutorials(page);
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
  await openPuzzle(page, 'board', newSeed());
  await expect(pause(page)).toBeVisible();
  let asked = 0;
  await page.route('**/api/puzzles/saves', (route) => {
    asked++;
    return route.fulfill({ status: 401, json: { error: 'Sign in.' } });
  });
  await pause(page).click();
  // The page asks again who is signed in, and only a sign-in saves by itself.
  const account = page.waitForResponse('**/api/accounts');
  await page.getByRole('button', { name: 'Save puzzle' }).click();
  await account;
  await expect(
    page.getByRole('dialog', { name: 'Sign in to save this puzzle' }),
  ).toBeVisible();
  expect(asked).toBe(1);
});
