// FEAR-65 AC1 and AC3: in the Deal roles dialog the Horror is greyed out as
// the Executioner's target, with the reason; "Override standard rules" makes
// it choosable, and Deal stays disabled while a required pick is empty.
import { expect, test } from '@playwright/test';
import { openFixture, skipTutorials } from './support';

test('the override unlocks the Horror as the Executioner’s target, never a missing pick', async ({
  page,
}) => {
  await skipTutorials(page);
  // A Horrors lobby with characters dealt onto seats, one an Executioner.
  await openFixture(page, 'deal-roles');
  await page.getByRole('button', { name: 'Deal roles & begin night' }).click();
  const dialog = page.getByRole('dialog', {
    name: 'Deal roles & begin night',
  });
  await expect(dialog).toBeVisible();

  const target = dialog.getByRole('combobox', {
    name: /Executioner’s target/,
  });
  const horror = page.getByRole('option', { name: /is the Horror/ });
  await target.click();
  await expect(horror).toBeVisible();
  await expect(horror).toBeDisabled();
  await expect(horror).toContainText(
    'The Executioner’s target is never the Horror.',
  );
  // A player with no reason (not the Horror, not the Executioner) is choosable.
  await expect(
    page
      .getByRole('option')
      .filter({ hasNotText: / is the |^None$/ })
      .first(),
  ).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(horror).toBeHidden();
  await expect(dialog).toBeVisible();

  // The override makes the soft-rule pick choosable; the reason stays.
  await dialog
    .getByRole('checkbox', { name: 'Override standard rules' })
    .click();
  await target.click();
  await expect(horror).toBeEnabled();
  await expect(horror).toContainText('is the Horror');
  await horror.click();
  await expect(horror).toBeHidden();
  // The chosen option's reason shows under the picker.
  await expect(target).not.toHaveText('Choose…');
  await expect(
    dialog.getByText(/is the Horror\. The Executioner’s target/),
  ).toBeVisible();

  // AC3: the override never skips a required pick (the Horror bluffs here).
  await expect(
    dialog.getByText(/^Still to choose: .*Horror bluff 1/),
  ).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Confirm' })).toBeDisabled();
});
