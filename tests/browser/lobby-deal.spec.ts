// Horrors of Fearville has no random deal. The
// Storyteller chooses a role preset and presses Shuffle onto seats; that
// places roles only. Every setup pick (the curse, the Executioner's target,
// the Detective's Sinful Villager, the Horror masks) stays empty, and Deal
// stays refused with "Still to choose: …" naming what is missing until the
// Storyteller has chosen each one with the bubble pickers. Then the game
// starts and a player's screen moves to Night 1. Phone (390×844), then
// desktop width.
import { expect, test, type Locator } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  closeNightPopups,
  expectNoSidewaysScroll,
  expectWithinWidth,
  openSizedFixture,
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

test('after a preset is shuffled onto seats the setup picks stay empty; Deal names what is missing until each is chosen, then the game starts', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  // A 9-seat Standard lobby: "Fear and fire" has a Detective, an
  // Executioner and one curse (Fractured).
  await openSizedFixture(page, 'lobby', { seats: 9, script: 'horrors' });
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
  const set = presets.getByRole('region', { name: 'Role set' });
  await page
    .getByRole('button', { name: 'Shuffle onto seats' })
    .first()
    .click();
  await expect(set).toContainText('9 of 9 roles on seats');

  await page.getByRole('button', { name: 'Deal roles & begin night' }).click();
  const dialog = page.getByRole('dialog', { name: 'Deal roles & begin night' });
  await expect(dialog).toBeVisible();
  await expectWithinWidth(dialog);
  await expectNoSidewaysScroll(page);

  // Every pick is empty: Shuffle placed roles and nothing else.
  const curse = dialog.getByRole('radiogroup', { name: CURSE });
  const sinful = dialog.getByRole('radiogroup', { name: SINFUL });
  const target = dialog.getByRole('radiogroup', { name: TARGET });
  for (const picker of [curse, sinful, target]) await expectNoPlayer(picker);
  for (const label of [SECOND_ROLE, ...MASKS])
    await expect(
      dialog.getByRole('button', { name: `${label}: Choose…`, exact: true }),
    ).toBeVisible();

  // Deal is refused and says what is missing.
  const missing = dialog.locator('.missing-picks');
  const confirm = dialog.getByRole('button', { name: 'Confirm' });
  await expect(missing).toHaveText(/^Still to choose: /);
  for (const text of [
    'Fractured curse (',
    'Detective’s Sinful Villager',
    'Executioner’s target',
    ...MASKS,
  ])
    await expect(missing).toContainText(text);
  await expect(confirm).toBeDisabled();

  // Phone: the curse and the Fractured player's second role.
  await choosePlayer(curse);
  await expect(missing).not.toContainText('Fractured curse');
  const roles: string[] = [];
  await chooseRole(dialog, SECOND_ROLE, roles);
  await expect(confirm).toBeDisabled();

  // Desktop: the rest, one at a time. Deal stays refused until the last.
  await page.setViewportSize(DESKTOP);
  await choosePlayer(sinful);
  await expect(missing).not.toContainText('Sinful Villager');
  await expect(confirm).toBeDisabled();
  await choosePlayer(target);
  await expect(missing).not.toContainText('Executioner’s target');
  await expect(confirm).toBeDisabled();
  for (const [i, label] of MASKS.entries()) {
    await chooseRole(dialog, label, roles);
    if (i < MASKS.length - 1) {
      await expect(missing).not.toContainText(label);
      await expect(confirm).toBeDisabled();
    }
  }
  await expect(missing).toHaveCount(0);
  await expect(confirm).toBeEnabled();
  await confirm.click();

  // The game starts: the dialog closes and the lobby's Deal button is gone.
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole('button', { name: 'Deal roles & begin night' }),
  ).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Lobby' })).toHaveCount(0);

  // A player's screen moves from the lobby to Night 1.
  await closeNightPopups(page);
  await viewAs(page, 'Player 3');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Night 1');
  await expect(
    page.getByRole('region', { name: 'The table', exact: true }),
  ).toHaveCount(0);
});
