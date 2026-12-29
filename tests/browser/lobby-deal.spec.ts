// Horrors of Fearville has no random deal. The Storyteller chooses a role
// preset in the Setup tab's Roles step and places each role in its Seats
// step; that places roles only. The Setup step then has one card for each
// decision the roles and curses in play need (the Horror masks, the
// Fractured second role, which of the two it is on night 1, the Detective's
// Sinful Villager, the Executioner's target), each empty and saying what is missing until the Storyteller makes
// it; the step and Start the first night stay marked and disabled until all
// are made. Moving the Executioner to another seat clears its target and
// marks the step again. Then the first night starts from the Lobby tab and a
// player's screen moves to Night 1. Phone (390×844), then desktop width.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  closeNightPopups,
  chooseFromDropdown,
  expectNoSidewaysScroll,
  expectWithinWidth,
  openSetupStep,
  openSizedFixture,
  openTab,
  placeRoleSet,
  skipTutorials,
  viewAs,
} from './support';

const TITLES = [
  'Horror masks',
  'Fractured second role',
  'Sinful Villager',
  'Executioner’s target',
];

const stepButton = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Setup steps' })
    .getByRole('button', { name: new RegExp(`^${name},`) });
const setupStep = (page: Page) =>
  page.getByRole('region', { name: 'Setup step' });
const decision = (page: Page, title: string) =>
  setupStep(page).getByRole('region', { name: title, exact: true });
const chip = (card: Locator) => card.locator('.decision-chip');

/** Choose the first allowed player in a decision's tiles. */
async function choosePlayer(card: Locator) {
  const option = card.locator('.player-tile:enabled').first();
  const name = await option.locator('strong').innerText();
  await option.click();
  await expect(option).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(card)).toHaveText(name);
  await expect(chip(card)).toHaveAttribute('data-done');
}

/** Choose the first allowed role buttons in a role decision. */
async function chooseRoles(card: Locator, count: number) {
  for (let i = 0; i < count; i++) {
    const option = card
      .locator('.role-button:not([aria-disabled="true"])')
      .and(card.locator('[aria-checked="false"]'))
      .first();
    const name = (await option.getAttribute('aria-label'))!;
    await option.click();
    await expect(
      card.getByRole(count > 1 ? 'checkbox' : 'radio', { name, exact: true }),
    ).toHaveAttribute('aria-checked', 'true');
  }
  await expect(chip(card)).toHaveAttribute('data-done');
}

test('the Setup step lists each decision in play, empty until made; the first night starts once all are made @webkit', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  // A 9-seat Standard lobby: "Fear and fire" has a Detective, an
  // Executioner and one curse (Fractured).
  await openSizedFixture(page, 'lobby', { seats: 9, script: 'horrors' });
  await openSetupStep(page, 'Roles');
  await chooseFromDropdown(page, 'Preset', 'Fear and fire');
  // Horrors of Fearville has no random deal onto seats.
  await expect(
    page.getByRole('button', { name: 'Randomly assign roles' }),
  ).toHaveCount(0);
  await placeRoleSet(page, { curses: false });

  // One card per decision, every one empty and saying what is missing.
  await openSetupStep(page, 'Setup');
  await expect(setupStep(page).locator('.decision-card h3')).toHaveText(TITLES);
  await expect(chip(decision(page, 'Horror masks'))).toHaveText('0 of 3');
  for (const title of TITLES.slice(1))
    await expect(chip(decision(page, title))).toHaveText('Not chosen');
  await expect(decision(page, 'Horror masks')).toContainText(
    'Choose 3 more out-of-play roles.',
  );
  await expect(decision(page, 'Sinful Villager')).toContainText(
    'Choose an uncursed Villager.',
  );
  await expect(decision(page, 'Executioner’s target')).toContainText(
    'For Player 7, the Executioner.',
  );
  await expect(decision(page, 'Executioner’s target')).toContainText(
    'Choose Player 7’s target.',
  );
  // The Fractured curse is not on a seat yet: its pick waits for Seats.
  await expect(decision(page, 'Fractured second role')).toContainText(
    'Place the Fractured curse on a Villager in the Seats step first.',
  );
  await expect(
    decision(page, 'Fractured second role').getByRole('radio'),
  ).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  for (const card of await setupStep(page).locator('.decision-card').all())
    await expectWithinWidth(card);

  // Phone: the curse goes on a Villager; then its second role and the
  // Sinful Villager, each saved as it is chosen.
  await placeRoleSet(page);
  await openSetupStep(page, 'Setup');
  // With both roles known, the first night's is one more decision.
  const firstNight = decision(page, 'Fractured role on night 1');
  await expect(firstNight).toHaveCount(0);
  await chooseRoles(decision(page, 'Fractured second role'), 1);
  await expect(chip(firstNight)).toHaveText('Not chosen');
  await expect(firstNight.getByRole('radio')).toHaveCount(2);
  await chooseRoles(firstNight, 1);
  await choosePlayer(decision(page, 'Sinful Villager'));
  // The rest are still to choose: the step stays marked, Start disabled.
  await expect(stepButton(page, 'Setup')).toHaveAccessibleName(
    'Setup, something left to do',
  );
  await openTab(page, 'Lobby');
  const start = page.getByRole('button', {
    name: 'Start the first night',
    exact: true,
  });
  await expect(start).toBeDisabled();

  // Desktop: the saved picks come back; the rest, one at a time.
  await page.setViewportSize(DESKTOP);
  await openSetupStep(page, 'Setup');
  await expect(chip(decision(page, 'Fractured second role'))).toHaveAttribute(
    'data-done',
  );
  await expect(chip(decision(page, 'Sinful Villager'))).toHaveAttribute(
    'data-done',
  );
  await choosePlayer(decision(page, 'Executioner’s target'));
  await chooseRoles(decision(page, 'Horror masks'), 3);
  await expect(chip(decision(page, 'Horror masks'))).toHaveText('3 of 3');
  await expect(stepButton(page, 'Setup')).toHaveAccessibleName('Setup, done');

  // Moving the Executioner to another seat clears its target: the step is
  // marked again until the Storyteller chooses one for the new seat.
  await openSetupStep(page, 'Seats');
  const seats = page.getByRole('region', { name: 'Seats step' });
  await seats
    .getByRole('button', { name: 'Executioner, on Player 7', exact: true })
    .click();
  await seats
    .getByRole('button', { name: 'Place Executioner on Player 8' })
    .click();
  await expect(
    seats.getByRole('button', {
      name: 'Executioner, on Player 8',
      exact: true,
    }),
  ).toBeVisible();
  await expect(stepButton(page, 'Setup')).toHaveAccessibleName(
    'Setup, something left to do',
  );
  await openSetupStep(page, 'Setup');
  const target = decision(page, 'Executioner’s target');
  await expect(chip(target)).toHaveText('Not chosen');
  await expect(target).toContainText('For Player 8, the Executioner.');
  await choosePlayer(target);
  await expect(stepButton(page, 'Setup')).toHaveAccessibleName('Setup, done');

  // Nothing is marked: Start the first night starts the game.
  await openTab(page, 'Lobby');
  await expect(start).toBeEnabled();
  await start.click();
  await expect(start).toHaveCount(0);
  await expect(page.getByRole('tab').nth(0)).toHaveAccessibleName('Game');
  await expect(page.getByRole('tab').nth(1)).toHaveAccessibleName(/^Seats\b/);

  // A player's screen moves from the lobby to Night 1.
  await closeNightPopups(page);
  await viewAs(page, 'Player 3');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Night 1');
  await expect(
    page.getByRole('region', { name: 'The table', exact: true }),
  ).toHaveCount(0);
});
