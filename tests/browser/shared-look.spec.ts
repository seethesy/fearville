// One look for the whole app: the hub, the table, a Night Rite vigil and the
// Puzzle Room share their page background, panels, buttons and fields, at
// phone and desktop width. Only a puzzle's painted board keeps its own colors.
import { expect, test, type Page } from '@playwright/test';
import {
  closeNightPopups,
  openFixture,
  openTab,
  skipTutorials,
  viewAs,
} from './support';
import { ownRateLimit, playButton } from './puzzles';
import { expectSameLook, readLook, type Look } from './look';

const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

async function signInDemo(page: Page) {
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
}

/** The hub's look at this width: one style each for buttons, panels and fields. */
async function hubLook(page: Page): Promise<Look> {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // A whole code lights the button that joins a table.
  await page.getByRole('textbox', { name: 'Enter A Code' }).fill('ABCDEF');
  const home = await readLook(page);
  await page.goto('/account?tab=history');
  await expect(
    page.getByRole('heading', { name: 'Storyteller feedback' }),
  ).toBeVisible();
  const history = await readLook(page);
  const reference: Look = {
    page: home.page,
    primary: [...new Set([...home.primary, ...history.primary])],
    secondary: [...new Set([...home.secondary, ...history.secondary])],
    panel: [...new Set([...home.panel, ...history.panel])],
    field: [...new Set([...home.field, ...history.field])],
    lowContrast: [...home.lowContrast, ...history.lowContrast],
    oddGold: [...home.oddGold, ...history.oddGold],
  };
  expect(history.page, 'hub pages share a background').toBe(home.page);
  for (const part of ['primary', 'secondary', 'panel', 'field'] as const)
    expect.soft(reference[part], `hub ${part} has one style`).toHaveLength(1);
  expect.soft(reference.lowContrast, 'hub text contrast').toEqual([]);
  expect.soft(reference.oddGold, 'hub gold frames').toEqual([]);
  return reference;
}

test('The table uses the hub look in the lobby, at night and by day', async ({
  page,
}) => {
  await skipTutorials(page);
  await closeNightPopups(page);
  await signInDemo(page);
  const reference: Look[] = [];
  for (const size of SIZES) {
    await page.setViewportSize(size);
    reference.push(await hubLook(page));
  }

  await openFixture(page, 'lobby');
  for (const [i, size] of SIZES.entries()) {
    await page.setViewportSize(size);
    await expect(page.getByRole('tab', { name: 'Lobby' })).toBeVisible();
    await expectSameLook(page, reference[i], `lobby at ${size.width}`);
  }

  await openFixture(page, 'night-2-no-rite');
  for (const [i, size] of SIZES.entries()) {
    await page.setViewportSize(size);
    await expect(page.getByRole('tab', { name: 'Seats' })).toBeVisible();
    await expectSameLook(page, reference[i], `night at ${size.width}`);
  }

  await openFixture(page, 'discussion');
  for (const [i, size] of SIZES.entries()) {
    await page.setViewportSize(size);
    const first = page.getByRole('tab').first();
    await first.click();
    await expectSameLook(page, reference[i], `day at ${size.width}`);
    await openTab(page, 'Seats');
    await expectSameLook(page, reference[i], `Seats at ${size.width}`);
    await openTab(page, 'Controls');
    await expectSameLook(page, reference[i], `Controls at ${size.width}`);
  }

  // A player's Notes.
  await page.getByRole('tab').first().click();
  await viewAs(page, 'Player 1');
  for (const [i, size] of SIZES.entries()) {
    await page.setViewportSize(size);
    await openTab(page, 'Notes');
    await expectSameLook(page, reference[i], `Notes at ${size.width}`);
  }
});

test('A Night Rite vigil and the Puzzle Room use the hub look around the board', async ({
  page,
}) => {
  await skipTutorials(page);
  await closeNightPopups(page);
  await ownRateLimit(page);
  await signInDemo(page);
  const reference: Look[] = [];
  for (const size of SIZES) {
    await page.setViewportSize(size);
    reference.push(await hubLook(page));
  }

  // The Puzzle Room: the choosing screen, then a puzzle in play.
  const play = playButton(page);
  for (const [i, size] of SIZES.entries()) {
    await page.setViewportSize(size);
    await page.goto('/puzzles');
    await expect(play).toBeVisible();
    await expectSameLook(page, reference[i], `Puzzle Room at ${size.width}`);
  }
  await play.click();
  const board = page.locator('.escape-board');
  await expect(board).toBeVisible();
  for (const [i, size] of SIZES.entries()) {
    await page.setViewportSize(size);
    await expectSameLook(page, reference[i], `puzzle in play at ${size.width}`);
    // Words around the board are the page's text color, as in any frame.
    const [words, text] = await page.evaluate(() =>
      ['.escape-puzzle', 'body'].map(
        (part) => getComputedStyle(document.querySelector(part)!).color,
      ),
    );
    expect(words, 'the text around the board').toBe(text);
  }

  // A vigil at the table.
  await openFixture(page, 'rite-board');
  const rite = page.locator('.night-rite').first();
  for (const [i, size] of SIZES.entries()) {
    await page.setViewportSize(size);
    await page.getByRole('tab').first().click();
    await expect(rite).toBeVisible();
    await expectSameLook(page, reference[i], `vigil at ${size.width}`);
  }
});
