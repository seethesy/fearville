// Night Rite vigils are the Storyteller's picks. An unplaced seat is
// named as blocking the start; Shuffle fills every vigil only when
// pressed, and every seat can still be moved afterward.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  openFixture,
  skipTutorials,
  openSetupStep,
  openTab,
  withSwitches,
} from './support';

/** In the lobby, Controls' Night Rite row opens the Setup tab's Night Rite step. */
async function openRiteSetup(page: Page) {
  await openTab(page, 'Controls');
  await page.getByRole('button', { name: 'Night Rite', exact: true }).click();
  await expect(
    page
      .getByRole('navigation', { name: 'Setup steps' })
      .getByRole('button', { name: /^Night Rite,/ }),
  ).toHaveAttribute('aria-current', 'step');
  await expect(
    page.getByRole('region', { name: 'Night Rite', exact: true }),
  ).toBeVisible();
}

const step = (page: Page) =>
  page.getByRole('region', { name: 'Night Rite', exact: true });

test.describe('with every puzzle game on', () => {
  withSwitches({ 'rite.ritual': 'on' });

  test('Shuffle fills every vigil and the Storyteller can still move a seat', async ({
    page,
  }) => {
    await skipTutorials(page);
    // Twelve Sandbox seats in the lobby, Night Rite on with all four patterns.
    await openFixture(page, 'lobby');
    await openRiteSetup(page);
    const rite = page.getByRole('region', { name: 'Night Rite', exact: true });
    // Each seat's vigil is a bubble picker (radiogroup).
    const seats = rite.getByRole('radiogroup', { name: /’s vigil$/ });
    const seat = (n: number) =>
      rite.getByRole('radiogroup', {
        name: `Player ${n}’s vigil`,
        exact: true,
      });
    // The checked bubble's name ("Vigil 2", or "Not placed").
    const vigil = (group: Locator) =>
      group
        .getByRole('radio', { checked: true })
        .getAttribute('aria-label')
        .then((name) => name ?? '');
    const place = (group: Locator, name: string) =>
      group.getByRole('radio', { name, exact: true }).click();
    const save = rite.getByRole('button', { name: 'Save Rite setup' });
    await expect(seats).toHaveCount(12);

    // Take a seat out of its vigil: the setup names it as unplaced.
    await place(seat(5), 'Not placed');
    await save.click();
    await expect(
      rite.getByText(
        'Place this seat in a Night Rite vigil: Player 5 (seat 5).',
      ),
    ).toBeVisible();
    await expect(
      seat(5).getByRole('radio', { name: 'Not placed', exact: true }),
    ).toBeChecked();

    // Shuffle places every seat.
    await rite.getByRole('button', { name: 'Shuffle vigils' }).click();
    await expect(
      rite.getByText('Vigils shuffled.', { exact: false }),
    ).toBeVisible();
    await expect(rite.getByText(/Place (this seat|these seats)/)).toHaveCount(
      0,
    );
    for (const group of await seats.all())
      await expect(
        group.getByRole('radio', { name: 'Not placed', exact: true }),
      ).not.toBeChecked();

    // Every seat stays editable: swap two seats between vigils and save.
    const first = await vigil(seat(1));
    let other = 2;
    while ((await vigil(seat(other))) === first) other++;
    const second = await vigil(seat(other));
    await place(seat(1), second);
    await place(seat(other), first);
    await save.click();
    await expect(rite.getByText('Night Rite setup saved.')).toBeVisible();
    // The swap was saved: it survives a reload.
    await page.reload();
    await openSetupStep(page, 'Night Rite');
    await expect(
      seat(1).getByRole('radio', { name: second, exact: true }),
    ).toBeChecked();
    await expect(
      seat(other).getByRole('radio', { name: first, exact: true }),
    ).toBeChecked();
    await expect(
      rite.getByText(/Night Rite vigils:|Place (this seat|these seats)/),
    ).toHaveCount(0);
  });
});

test('a puzzle game that is off is not offered, and a saved setup that names it plays the others', async ({
  page,
}) => {
  await skipTutorials(page);
  // The table's saved setup has all four; the Ritual starts off.
  await openFixture(page, 'lobby');
  // The Lobby names the puzzles the game would start with.
  const ready = page.locator('.lobby-ready');
  await expect(ready).toContainText(/Night Rite\s*On · /);
  await expect(ready).not.toContainText('Ritual');
  await openSetupStep(page, 'Night Rite');
  const rite = step(page);
  await expect(
    rite.getByRole('group', { name: 'Puzzle patterns' }).getByRole('checkbox'),
  ).toHaveCount(3);
  for (const name of [
    'Escape Fearville',
    'The Sphinx’s Riddles',
    'Alchemist’s Laboratory',
  ])
    await expect(rite.getByRole('checkbox', { name })).toBeChecked();
  await expect(rite).not.toContainText(/Ritual|Divination/);
  // It saves as it stands, with every seat still in a vigil.
  await rite.getByRole('button', { name: 'Save Rite setup' }).click();
  await expect(rite.getByText('Night Rite setup saved.')).toBeVisible();
  await expect(
    rite.getByText(/Night Rite vigils:|Place (this seat|these seats)/),
  ).toHaveCount(0);
});

test.describe('with every puzzle game off', () => {
  withSwitches({
    'rite.board': 'off',
    'rite.grid': 'off',
    'rite.ritual': 'off',
    'rite.lab': 'off',
  });

  test('the setup says so in place of an empty choice', async ({ page }) => {
    await skipTutorials(page);
    await openFixture(page, 'lobby');
    await openSetupStep(page, 'Night Rite');
    const rite = step(page);
    await expect(
      rite.getByText(
        'Every puzzle is turned off right now, so new games have no Night Rite.',
      ),
    ).toBeVisible();
    await expect(rite.getByRole('checkbox')).toHaveCount(0);
    await expect(rite.getByRole('radiogroup')).toHaveCount(0);
    // It can still be turned off, and then not on again.
    const toggle = rite.getByRole('switch', { name: /Night Rite/ });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await expect(toggle).toBeDisabled();
  });
});
