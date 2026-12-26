// In the Setup tab's Setup step the Horror is greyed out as the Executioner's
// target, with the reason, and can't be chosen; an allowed player can, and the
// step stays marked while another required pick (the Horror masks) is empty.
import { expect, test } from '@playwright/test';
import { openFixture, openSetupStep, skipTutorials } from './support';

test('the Horror is never the Executioner’s target, and a missing pick keeps the step marked', async ({
  page,
}) => {
  await skipTutorials(page);
  // A Horrors lobby with characters dealt onto seats, one an Executioner.
  await openFixture(page, 'deal-roles');
  await openSetupStep(page, 'Setup');
  const card = page.getByRole('region', { name: 'Executioner’s target' });
  await expect(card).toContainText('Not chosen');

  // Every player is a tile with their picture, name and role; one who cannot
  // be chosen says why.
  const target = card.getByRole('group', { name: 'Executioner’s target' });
  const horror = target
    .getByRole('button')
    .filter({ hasText: 'The Executioner’s target is never the Horror.' });
  await expect(horror).toHaveCount(1);
  await expect(horror).toBeDisabled();
  await expect(horror).toHaveAttribute('aria-pressed', 'false');

  // An allowed player: the pick saves and the chip turns into a check with
  // the name.
  const allowed = target.getByRole('button', { disabled: false }).first();
  const name = await allowed.locator('strong').innerText();
  await allowed.click();
  await expect(allowed).toHaveAttribute('aria-pressed', 'true');
  await expect(card.locator('.decision-chip')).toHaveText(name);
  await expect(card.locator('.decision-chip')).toHaveAttribute('data-done');

  // The Horror masks are still to choose: the step stays marked.
  await expect(
    page
      .getByRole('navigation', { name: 'Setup steps' })
      .getByRole('button', { name: 'Setup, something left to do' }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Setup step' })).toContainText(
    'Choose 3 more out-of-play roles.',
  );
});
