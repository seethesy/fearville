// How a table plays, between its Storyteller and a player on a phone: hosted
// online from the Play page, taken to in person and back from the lobby, by tap
// and by keyboard, and hosted unrated and made rated again, with the player's
// page following each time; and what is offered while the admin's Online Play
// switch is off, or while rated games need the AI Storyteller.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  createLobby,
  expectNoSidewaysScroll,
  joinAsGuest,
  openTab,
  skipTutorials,
  withSwitches,
} from './support';
import { ownRateLimit } from './puzzles';

const hostButton = (page: Page) =>
  page.getByRole('button', { name: 'Host a Table' });
const choice = (page: Page, name: string) =>
  page
    .getByRole('group', { name: 'Where you play' })
    .getByRole('button', { name });
const rated = (page: Page) => page.getByRole('checkbox', { name: 'Rated' });
const facts = (page: Page) => page.getByRole('list', { name: 'This table' });
const messagesTab = (page: Page) =>
  page
    .getByRole('tablist', { name: 'Game navigation' })
    .getByRole('tab', { name: 'Messages' });
const square = (page: Page) =>
  page.getByRole('region', { name: 'Village Square' });

/** The Play page of the staging demo account, on a phone. */
async function openPlay(page: Page) {
  await skipTutorials(page);
  await ownRateLimit(page);
  await page.setViewportSize(PHONE);
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
  await page.goto('/');
  await expect(hostButton(page)).toBeVisible();
}

/** Opens the table of the popup as it is set, goes in and returns its code. */
async function openTable(page: Page) {
  const popup = page.getByRole('dialog');
  await popup.getByRole('button', { name: 'Open the table' }).click();
  const code = (await popup.getByText(/^Code( \d){6}$/).textContent())!
    .replace('Code', '')
    .replaceAll(' ', '');
  await popup.getByRole('button', { name: 'Go in' }).click();
  await page.waitForURL('**/table');
  return code;
}

test('a table hosted online gives a player the Village Square, and the Storyteller takes it to in person and back', async ({
  page,
  browser,
}) => {
  await openPlay(page);
  await hostButton(page).click();
  // In person until the Storyteller says otherwise.
  await expect(choice(page, 'In person')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await choice(page, 'Online').click();
  await expect(choice(page, 'Online')).toHaveAttribute('aria-pressed', 'true');
  await expectNoSidewaysScroll(page);
  const code = await openTable(page);

  const context = await browser.newContext({ viewport: PHONE });
  try {
    const guest = await context.newPage();
    await skipTutorials(guest);
    await ownRateLimit(guest);
    await joinAsGuest(guest, code, 'Online Guest');
    await expect(facts(guest)).toContainText('Online');
    await openTab(guest, 'Messages');
    const box = square(guest).getByRole('textbox', {
      name: 'Message the Village Square',
    });
    await box.fill('Is anybody here?');
    await box.press('Enter');
    await expect(
      guest.getByRole('log', { name: 'Village Square messages' }),
    ).toContainText('Is anybody here?');

    // To in person, by keyboard: the player's page loses the Square, goes back
    // to the lobby and says so, without a reload.
    await choice(page, 'In person').focus();
    await page.keyboard.press('Enter');
    await expect(
      guest.getByText('This table is in person. Talk face to face.'),
    ).toBeVisible();
    await expect(messagesTab(guest)).toHaveCount(0);
    await expect(facts(guest)).toContainText('In person');
    await expect(choice(page, 'In person')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // And back, with what was said.
    await choice(page, 'Online').click();
    await expect(
      guest.getByText('This table is online. Talk in Messages.'),
    ).toBeVisible();
    await openTab(guest, 'Messages');
    await expect(
      guest.getByRole('log', { name: 'Village Square messages' }),
    ).toContainText('Is anybody here?');
    // The player has nothing to switch with.
    await openTab(guest, 'Lobby');
    await expect(choice(guest, 'Online')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('a table hosted unrated says so to a player, and the Storyteller makes it rated', async ({
  page,
  browser,
}) => {
  await openPlay(page);
  await hostButton(page).click();
  await expect(rated(page)).toBeChecked();
  await rated(page).click();
  await expect(rated(page)).not.toBeChecked();
  const code = await openTable(page);
  await expect(rated(page)).not.toBeChecked();

  const context = await browser.newContext({ viewport: PHONE });
  try {
    const guest = await context.newPage();
    await skipTutorials(guest);
    await ownRateLimit(guest);
    await joinAsGuest(guest, code, 'Unrated Guest');
    await expect(facts(guest)).toContainText('Not rated');
    await rated(page).focus();
    await page.keyboard.press('Space');
    await expect(rated(page)).toBeChecked();
    await expect(facts(guest)).not.toContainText('Not rated');
    await expect(facts(guest)).toContainText('Rated');
    await expect(rated(guest)).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test.describe('while Online Play is off', () => {
  withSwitches({ online: 'off' });

  test('neither the popup nor a lobby offers Online', async ({ page }) => {
    await openPlay(page);
    await hostButton(page).click();
    await expect(
      page.getByRole('button', { name: 'Open the table' }),
    ).toBeEnabled();
    await expect(choice(page, 'Online')).toHaveCount(0);

    await page.setViewportSize(DESKTOP);
    await createLobby(page, 'In Person Storyteller');
    await page.goto('/table');
    await expect(
      page.getByRole('heading', { name: 'Before the first night' }),
    ).toBeVisible();
    await expect(choice(page, 'Online')).toHaveCount(0);
  });
});

test.describe('while rated games need the AI Storyteller', () => {
  withSwitches({ 'ai.rated': 'on' });

  test('the popup and the lobby say so, and a player reads that the game is not rated', async ({
    page,
    browser,
  }) => {
    const why = page.getByText('Rated games need the AI Storyteller.');
    await openPlay(page);
    await hostButton(page).click();
    await expect(why).toBeVisible();
    await expect(rated(page)).toBeDisabled();
    await expect(rated(page)).not.toBeChecked();
    await expectNoSidewaysScroll(page);
    const code = await openTable(page);
    await expect(why).toBeVisible();
    await expect(rated(page)).toBeDisabled();
    await expect(rated(page)).not.toBeChecked();

    const context = await browser.newContext({ viewport: PHONE });
    try {
      const guest = await context.newPage();
      await skipTutorials(guest);
      await ownRateLimit(guest);
      await joinAsGuest(guest, code, 'Unrated Guest');
      await expect(facts(guest)).toContainText('Not rated');
    } finally {
      await context.close();
    }
  });
});
