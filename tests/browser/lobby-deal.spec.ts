// Horrors of Fearville has no random deal. The Storyteller chooses a role
// preset in the Setup tab's Roles step and presses Shuffle onto seats in its
// Seats step; that places roles only. Every setup pick (the curse, the
// Executioner's target, the Detective's Sinful Villager, the Horror masks)
// stays empty: the setup picks list what is still to choose, save what is
// chosen, and the Setup step and Start the first night stay marked and
// disabled until the Storyteller has chosen each one with the bubble pickers.
// Then the first night starts from the Lobby tab and a player's screen moves
// to Night 1. Phone (390×844), then desktop width.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  closeNightPopups,
  expectNoSidewaysScroll,
  expectWithinWidth,
  openSetupStep,
  openSizedFixture,
  openTab,
  skipTutorials,
  viewAs,
} from './support';

const CURSE = /^Fractured curse \((hidden|shown)\) · Villager$/;
const SECOND_ROLE = 'Fractured player’s second role (an out-of-play Villager)';
const SINFUL = /^Detective’s Sinful Villager/;
const TARGET = /· Executioner’s target \(never the Horror\)$/;
const MASKS = ['Horror mask 1', 'Horror mask 2', 'Horror mask 3'];

/** A player picker has no player chosen ("None" is not a choice). */
async function expectNoPlayer(picker: Locator) {
  await expect(picker).toBeVisible();
  await expect(
    picker
      .getByRole('radio', { checked: true })
      .filter({ hasNotText: /^None$/ }),
  ).toHaveCount(0);
}

/** Choose the first choosable player (never "None") in a picker. */
async function choosePlayer(picker: Locator) {
  const option = picker
    .getByRole('radio', { disabled: false })
    .filter({ hasNotText: /^None$/ })
    .first();
  await option.click();
  await expect(option).toHaveAttribute('aria-checked', 'true');
}

/**
 * Choose the first choosable role in a role picker's popover, other than the
 * roles already chosen elsewhere in the dialog (`chosen`, which this adds
 * to). The dialog does not grey out a mask that repeats the Fractured
 * player's second role; the server refuses that deal.
 */
async function chooseRole(dialog: Locator, label: string, chosen: string[]) {
  await dialog.getByRole('button', { name: `${label}: Choose…` }).click();
  const roles = dialog.getByRole('radiogroup', { name: label, exact: true });
  await expect(roles).toBeVisible();
  const option = roles
    .getByRole('radio', { disabled: false })
    .filter({ hasNotText: /^None$/ })
    .and(
      dialog.locator(
        chosen.map((name) => `:not([aria-label="${name}"])`).join('') || '*',
      ),
    )
    .first();
  const name = (await option.getAttribute('aria-label'))!;
  chosen.push(name);
  await option.click();
  await expect(roles).toBeHidden();
  await expect(
    dialog.getByRole('button', { name: `${label}: ${name}`, exact: true }),
  ).toBeVisible();
}

const stepButton = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Setup steps' })
    .getByRole('button', { name: new RegExp(`^${name},`) });

/** Open the setup picks dialog from the Setup step. */
async function openPicks(page: Page) {
  await openSetupStep(page, 'Setup');
  await page.getByRole('button', { name: 'Choose setup picks' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save setup picks' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('after a preset is shuffled onto seats the setup picks stay empty; the Setup step names what is missing until each is chosen, then the first night starts', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  // A 9-seat Standard lobby: "Fear and fire" has a Detective, an
  // Executioner and one curse (Fractured).
  await openSizedFixture(page, 'lobby', { seats: 9, script: 'horrors' });
  await openSetupStep(page, 'Roles');
  const presets = page.getByRole('region', {
    name: 'Role presets (Storyteller only)',
  });
  const fire = presets
    .getByRole('group', { name: 'Role presets' })
    .getByRole('button', { name: /^Fear and fire/ });
  await fire.click();
  await expect(fire).toHaveAttribute('aria-pressed', 'true');
  // There is no random deal in Horrors of Fearville.
  await expect(
    page.getByRole('button', { name: 'Randomly assign roles' }),
  ).toHaveCount(0);
  await openSetupStep(page, 'Seats');
  await page
    .getByRole('button', { name: 'Shuffle onto seats' })
    .first()
    .click();
  await expect(stepButton(page, 'Seats')).toHaveAccessibleName('Seats, done');
  await openSetupStep(page, 'Roles');
  await expect(presets.getByRole('region', { name: 'Role set' })).toContainText(
    '9 of 9 roles on seats',
  );

  let dialog = await openPicks(page);
  await expectWithinWidth(dialog);
  await expectNoSidewaysScroll(page);

  // Every pick is empty: Shuffle placed roles and nothing else.
  let curse = dialog.getByRole('radiogroup', { name: CURSE });
  const sinful = () => dialog.getByRole('radiogroup', { name: SINFUL });
  const target = () => dialog.getByRole('radiogroup', { name: TARGET });
  for (const picker of [curse, sinful(), target()])
    await expectNoPlayer(picker);
  for (const label of [SECOND_ROLE, ...MASKS])
    await expect(
      dialog.getByRole('button', { name: `${label}: Choose…`, exact: true }),
    ).toBeVisible();

  // The dialog says what is missing.
  const missing = () => dialog.locator('.missing-picks');
  await expect(missing()).toHaveText(/^Still to choose: /);
  for (const text of [
    'Fractured curse (',
    'Detective’s Sinful Villager',
    'Executioner’s target',
    ...MASKS,
  ])
    await expect(missing()).toContainText(text);

  // Phone: the curse and the Fractured player's second role, saved.
  await choosePlayer(curse);
  await expect(missing()).not.toContainText('Fractured curse');
  const roles: string[] = [];
  await chooseRole(dialog, SECOND_ROLE, roles);
  await dialog.getByRole('button', { name: 'Save setup picks' }).click();
  await expect(dialog).toBeHidden();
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
  dialog = await openPicks(page);
  curse = dialog.getByRole('radiogroup', { name: CURSE });
  await expect(
    curse
      .getByRole('radio', { checked: true })
      .filter({ hasNotText: /^None$/ }),
  ).toHaveCount(1);
  await choosePlayer(sinful());
  await expect(missing()).not.toContainText('Sinful Villager');
  await choosePlayer(target());
  await expect(missing()).not.toContainText('Executioner’s target');
  for (const [i, label] of MASKS.entries()) {
    await chooseRole(dialog, label, roles);
    if (i < MASKS.length - 1) await expect(missing()).not.toContainText(label);
  }
  await expect(missing()).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Save setup picks' }).click();
  await expect(dialog).toBeHidden();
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
