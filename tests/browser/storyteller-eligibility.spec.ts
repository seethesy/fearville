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

  // The target is an inline bubble picker; a bubble's description
  // carries its reason.
  const target = card.getByRole('radiogroup', {
    name: 'Executioner’s target',
  });
  const horror = target.getByRole('radio').filter({ hasText: /is the Horror/ });
  await expect(horror).toBeVisible();
  await expect(horror).toHaveAttribute('aria-disabled', 'true');
  await expect(horror).toContainText(
    'The Executioner’s target is never the Horror.',
  );
  await horror.click({ force: true });
  await expect(horror).toHaveAttribute('aria-checked', 'false');
  await expect(card).toContainText('Not chosen');

  // A player with no reason (not the Horror, not the Executioner) is
  // choosable: the pick saves and the chip turns into a check with the name.
  const allowed = target
    .getByRole('radio')
    .filter({ hasNotText: / is the / })
    .first();
  await expect(allowed).not.toHaveAttribute('aria-disabled', 'true');
  const name = (await allowed.getAttribute('aria-label'))!.split(',')[0];
  await allowed.click();
  await expect(allowed).toHaveAttribute('aria-checked', 'true');
  await expect(card.locator('.decision-chip')).toHaveText(name);
  await expect(card.locator('.decision-chip')).toHaveAttribute('data-done');

  // The Horror masks are still to choose: the step stays marked.
  await expect(
    page
      .getByRole('navigation', { name: 'Setup steps' })
      .getByRole('button', { name: 'Setup, something left to do' }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Setup step' })).toContainText(
    'Choose three distinct',
  );
});
