// FEAR-77: Help opens from the table header and lists the tours for the
// viewer: the Storyteller tour for the Storyteller (desktop width) and the
// player walkthrough for a seated player (phone width). The player replays
// it, and What's new clears its unread dot once opened.
import { expect, test, type Page } from '@playwright/test';
import { DESKTOP, PHONE, expectWithinWidth, skipTutorials } from './support';

// The same tutorial popup skipTutorials (support.ts) closes. Locator handlers
// match by selector, so this removes that handler while a replay is checked.
const tutorialPopup = (page: Page) =>
  page
    .getByRole('dialog')
    .filter({ has: page.getByRole('button', { name: 'Skip', exact: true }) });

const helpButton = (page: Page) =>
  page.locator('header.table-header').getByRole('button', { name: /^Help/ });

test('Help: lists the tours for a player and the Storyteller, replays one and clears What’s new', async ({
  page,
  browser,
}) => {
  // The Storyteller: the staging demo account creates an ordinary lobby,
  // because fixture tables refuse live players.
  await skipTutorials(page);
  await page.setViewportSize(DESKTOP);
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
  const created = await page.request.post('/api/session', {
    data: { action: 'create', name: 'Help Storyteller' },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const { code } = (await created.json()) as { code: string };
  await page.goto('/table');

  await helpButton(page).click();
  let help = page.getByRole('dialog', { name: 'Help & tutorials' });
  await expect(help).toBeVisible();
  await expect(
    help.getByRole('button', { name: /^(Start|Replay) Storyteller tour$/ }),
  ).toBeVisible();
  await expect(
    help.getByRole('button', { name: /^(Start|Replay) Getting started$/ }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();

  // A guest player joins from a phone.
  const second = await browser.newContext({ viewport: PHONE });
  try {
    const player = await second.newPage();
    await skipTutorials(player);
    await player.goto('/?join=' + code);
    // On a phone the join form shows once the guest choice is made.
    await player.getByRole('button', { name: 'Continue as guest' }).click();
    await player
      .getByRole('textbox', { name: 'Lobby name' })
      .fill('Help Player');
    await player.getByRole('button', { name: 'Join game' }).click();
    await player.waitForURL('**/table');

    // A fresh browser has not read What's new yet.
    const playerHelp = helpButton(player);
    await expect(playerHelp).toHaveAccessibleName('Help (new updates)');
    await playerHelp.click();
    help = player.getByRole('dialog', { name: 'Help & tutorials' });
    await expect(help).toBeVisible();
    await expectWithinWidth(help);
    const walkthrough = help.getByRole('button', {
      name: /^(Start|Replay) Getting started$/,
    });
    await expect(walkthrough).toBeVisible();
    await expect(
      help.getByRole('button', { name: /Storyteller tour$/ }),
    ).toHaveCount(0);

    // Replay the walkthrough: its first step opens over the table.
    await player.removeLocatorHandler(tutorialPopup(player));
    await walkthrough.click();
    const tour = player.getByRole('dialog', { name: 'Welcome to Fearville' });
    await expect(tour).toBeVisible();
    await expectWithinWidth(tour);
    await tour.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(tour).toBeHidden();
    await skipTutorials(player);

    // Opening What's new clears the unread dot.
    await playerHelp.click();
    await help
      .getByRole('button', { name: 'Open What’s new (unread)' })
      .click();
    const news = player.getByRole('dialog', { name: 'What’s new' });
    await expect(news).toBeVisible();
    await player.keyboard.press('Escape');
    await expect(news).toBeHidden();
    await expect(playerHelp).toHaveAccessibleName('Help');
    await playerHelp.click();
    await expect(
      help.getByRole('button', { name: 'Open What’s new', exact: true }),
    ).toBeVisible();
  } finally {
    await second.close();
  }
});
