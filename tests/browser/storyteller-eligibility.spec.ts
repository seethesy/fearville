// In the setup picks (the Setup tab's Setup step) the Horror is greyed out as
// the Executioner's target, with the reason; "Override standard rules" makes
// it choosable, and the step stays marked while a required pick is empty.
import { expect, test } from '@playwright/test';
import { openFixture, openSetupStep, skipTutorials } from './support';

test('the override unlocks the Horror as the Executioner’s target, never a missing pick', async ({
  page,
}) => {
  await skipTutorials(page);
  // A Horrors lobby with characters dealt onto seats, one an Executioner.
  await openFixture(page, 'deal-roles');
  await openSetupStep(page, 'Setup');
  await page.getByRole('button', { name: 'Choose setup picks' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save setup picks' });
  await expect(dialog).toBeVisible();

  // The target is an inline bubble picker; a bubble's description
  // carries its reason.
  const target = dialog.getByRole('radiogroup', {
    name: /Executioner’s target/,
  });
  const horror = target.getByRole('radio').filter({ hasText: /is the Horror/ });
  await expect(horror).toBeVisible();
  await expect(horror).toHaveAttribute('aria-disabled', 'true');
  await expect(horror).toContainText(
    'The Executioner’s target is never the Horror.',
  );
  // A player with no reason (not the Horror, not the Executioner) is choosable.
  await expect(
    target
      .getByRole('radio')
      .filter({ hasNotText: / is the / })
      .first(),
  ).not.toHaveAttribute('aria-disabled', 'true');

  // The override makes the soft-rule pick choosable; the reason stays.
  await dialog
    .getByRole('checkbox', { name: 'Override standard rules' })
    .click();
  await expect(horror).not.toHaveAttribute('aria-disabled', 'true');
  await expect(horror).toContainText('is the Horror');
  await horror.click();
  await expect(horror).toHaveAttribute('aria-checked', 'true');
  // The chosen option's reason shows under the picker.
  await expect(
    dialog.locator('.option-reason', {
      hasText: /is the Horror\. The Executioner’s target/,
    }),
  ).toBeVisible();

  // The override never skips a required pick (the Horror masks here): the
  // picks save, and the step stays marked.
  await expect(
    dialog.getByText(/^Still to choose: .*Horror mask 1/),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Save setup picks' }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page
      .getByRole('navigation', { name: 'Setup steps' })
      .getByRole('button', { name: 'Setup, something left to do' }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Setup step' })).toContainText(
    'Choose three distinct',
  );
});
