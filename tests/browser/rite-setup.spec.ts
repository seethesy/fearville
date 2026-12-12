// FEAR-66: Night Rite vigils are the Storyteller's picks. An unplaced seat is
// named as blocking the start (AC3); Shuffle fills every vigil only when
// pressed, and every seat can still be moved afterward (AC4).
import { expect, test } from '@playwright/test';
import { openFixture, skipTutorials } from './support';

test('Shuffle fills every vigil and the Storyteller can still move a seat', async ({
  page,
}) => {
  await skipTutorials(page);
  // Twelve Sandbox seats in the lobby, Night Rite on with all four patterns.
  await openFixture(page, 'lobby');
  await page.getByRole('tab', { name: 'Controls' }).click();
  const rite = page.getByRole('region', { name: 'Night Rite' });
  const seats = rite.getByRole('combobox', { name: /’s vigil$/ });
  const seat = (n: number) =>
    rite.getByRole('combobox', { name: `Player ${n}’s vigil`, exact: true });
  const save = rite.getByRole('button', { name: 'Save Rite setup' });
  await expect(seats).toHaveCount(12);

  // Take a seat out of its vigil: the setup names it as unplaced.
  await seat(5).selectOption({ label: 'Not placed' });
  await save.click();
  await expect(
    rite.getByText('Place this seat in a Night Rite vigil: Player 5 (seat 5).'),
  ).toBeVisible();
  await expect(seat(5)).toHaveValue('');

  // Shuffle places every seat.
  await rite.getByRole('button', { name: 'Shuffle vigils' }).click();
  await expect(
    rite.getByText('Vigils shuffled.', { exact: false }),
  ).toBeVisible();
  await expect(rite.getByText(/Place (this seat|these seats)/)).toHaveCount(0);
  for (const select of await seats.all())
    await expect(select).not.toHaveValue('');

  // Every seat stays editable: swap two seats between vigils and save.
  const first = await seat(1).inputValue();
  let other = 2;
  while ((await seat(other).inputValue()) === first) other++;
  const second = await seat(other).inputValue();
  await seat(1).selectOption(second);
  await seat(other).selectOption(first);
  await save.click();
  await expect(rite.getByText('Night Rite setup saved.')).toBeVisible();
  // The swap was saved: it survives a reload.
  await page.reload();
  await page.getByRole('tab', { name: 'Controls' }).click();
  await expect(seat(1)).toHaveValue(second);
  await expect(seat(other)).toHaveValue(first);
  await expect(
    rite.getByText(/Night Rite vigils:|Place (this seat|these seats)/),
  ).toHaveCount(0);
});
