// One person with one phone and nobody to play with sees a whole game in the
// Sandbox: setup, a night with a player's choice, a nomination, a vote, an
// execution and the winners. The notes for App Review describe these taps, so
// a change here means new notes (docs/staging-sign-in-setup.md).
import { expect, test, type Page } from '@playwright/test';
import {
  PHONE,
  expectNoSidewaysScroll,
  inTheApp,
  openTask,
  skipTutorials,
  viewAs,
} from './support';
import { ownRateLimit } from './puzzles';

const ROLES = ['Librarian', 'Judge', 'Watchman', 'Pastor', 'Banshee', 'Wraith'];

const press = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true }).click();

test('in the app, one person plays a Sandbox game from setup to the winners', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize(PHONE);
  await skipTutorials(page);
  await inTheApp(page);
  await ownRateLimit(page);
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);

  await page.goto('/');
  await press(page, 'Sandbox');
  await press(page, 'Open the sandbox');
  await page.waitForURL('**/table');

  // Setup: six roles, one for each seat, in order.
  await page.getByRole('tab', { name: 'Setup' }).click();
  for (const role of ROLES) await press(page, role);
  await press(page, 'Next: Seats');
  for (const [i, role] of ROLES.entries()) {
    await press(page, `${role}, not placed`);
    await press(page, `Place ${role} on Player ${i + 1}`);
  }
  await press(page, 'Next: Setup');
  await press(page, 'Next: Night Rite');
  await press(page, 'Finish setup');
  await press(page, 'Start the first night');

  // Night: the Storyteller tells the Librarian, and Player 2 (the Judge)
  // chooses two players on their own page and reads the answer there.
  await expect(openTask(page, 'Librarian')).toBeVisible();
  await press(page, 'Tell Player 1');
  await expect(openTask(page, 'Judge')).toBeVisible();
  await viewAs(page, 'Player 2');
  await press(page, 'Not now');
  const choice = page.getByRole('region', { name: 'Tonight' });
  for (const name of ['Player 3', 'Player 4'])
    await choice.getByRole('button', { name, exact: true }).click();
  await press(page, 'Confirm Player 3 and Player 4');
  await expect(choice).toContainText('The Storyteller answers');
  await viewAs(page, 'Storyteller');
  await press(page, 'Go to dawn');
  await press(page, 'Announce no deaths');

  // Day: Player 1 nominates the Wraith, three of five vote yes.
  await press(page, 'Start discussion');
  await press(page, 'Open nominations');
  await viewAs(page, 'Player 1');
  await page
    .getByRole('tabpanel')
    .getByRole('button', { name: 'Player 6', exact: true })
    .click();
  await press(page, 'Nominate Player 6');
  await viewAs(page, 'Storyteller');
  await press(page, 'Start the vote');
  await viewAs(page, 'Player 2');
  await press(page, 'Yes');
  await viewAs(page, 'Storyteller');
  for (const voter of [0, 2])
    await page
      .getByRole('button', { name: 'Yes', exact: true })
      .nth(voter)
      .click();
  await press(page, 'Everyone waiting: No');
  await expect(page.getByText('Enough to execute')).toBeVisible();
  await press(page, 'Close the vote');
  await press(page, /^Back to nominations/);
  await press(page, /^End the day/);
  await press(page, /^Execute Player 6/);

  // The end: the Horror is dead, so Good wins.
  await press(page, 'Announce winners');
  const winners = page.getByRole('dialog', { name: 'Who won?' });
  await winners.getByRole('button', { name: /^Good/ }).click();
  await winners.getByRole('button', { name: 'Good wins' }).click();
  await expect(page.getByRole('heading', { name: 'Good Wins' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await press(page, 'Return home');
  await page.waitForURL((url) => url.pathname === '/');
});
