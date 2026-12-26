// Night Rite vigils are the Storyteller's picks. A player moves by a tap on
// them and a tap on a vigil, or by a drag; a full vigil swaps one out. Every
// move saves at once. A player outside every vigil blocks the start, and
// Shuffle fills every vigil only when pressed.
import { expect, test, type Page } from '@playwright/test';
import {
  expectAccessible,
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

  test('players move between vigils by tapping, a full vigil swaps, Shuffle fills them, and each move is saved', async ({
    page,
  }) => {
    await skipTutorials(page);
    // Twelve Sandbox seats in the lobby, Night Rite on with all four patterns.
    await openFixture(page, 'lobby');
    await openRiteSetup(page);
    const rite = step(page);
    const vigils = rite.locator('.rite-vigil');
    const loose = rite.getByRole('region', { name: 'Not in a vigil' });
    const chip = (name: string) =>
      rite.getByRole('button', { name: new RegExp(`^${name}, `) });
    /** The vigil a player is in, from their chip: "in Escape 1". */
    const vigilOf = async (name: string) =>
      (await chip(name).getAttribute('aria-label'))!.split(', in ')[1];
    await expect(vigils).toHaveCount(4);
    await expect(loose).toContainText('Everyone is in a vigil');

    // Taken out of their vigil, a player is named as missing one.
    const home = await vigilOf('Player 5');
    await chip('Player 5').click();
    await rite
      .getByRole('button', { name: 'Take Player 5 out of the vigil' })
      .click();
    await expect(chip('Player 5')).toHaveAccessibleName(
      'Player 5, not in a vigil',
    );
    const missing = page.getByText('1 player not in a vigil.');
    await expect(missing).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Night Rite, something left to do' }),
    ).toBeVisible();

    // The only vigil with room takes them back; a full one swaps.
    await chip('Player 5').click();
    await rite
      .getByRole('button', { name: `Put Player 5 in ${home}`, exact: true })
      .click();
    await expect(chip('Player 5')).toHaveAccessibleName(`Player 5, in ${home}`);
    await expect(missing).toHaveCount(0);
    let other = 1;
    while (other === 5 || (await vigilOf(`Player ${other}`)) === home) other++;
    const away = await vigilOf(`Player ${other}`);
    await chip('Player 5').click();
    await rite
      .getByRole('button', {
        name: `Swap Player 5 with Player ${other}`,
        exact: true,
      })
      .click();
    await expect(chip('Player 5')).toHaveAccessibleName(`Player 5, in ${away}`);
    await expect(chip(`Player ${other}`)).toHaveAccessibleName(
      `Player ${other}, in ${home}`,
    );

    // A drag does the same: out to the players without a vigil.
    await chip('Player 5').dragTo(loose);
    await expect(chip('Player 5')).toHaveAccessibleName(
      'Player 5, not in a vigil',
    );

    // Shuffle places everyone; the vigils are still there after a reload.
    await rite.getByRole('button', { name: 'Shuffle vigils' }).click();
    await expect(loose).toContainText('Everyone is in a vigil');
    await expect(missing).toHaveCount(0);
    const names = () =>
      vigils.evaluateAll((all) =>
        all.map((vigil) =>
          [...vigil.querySelectorAll('.place-chip')]
            .map((player) => player.getAttribute('aria-label') ?? '')
            .sort((a, b) => a.localeCompare(b)),
        ),
      );
    const dealt = await names();
    expect(dealt.flat()).toHaveLength(12);
    await page.reload();
    await openSetupStep(page, 'Night Rite');
    await expect(vigils).toHaveCount(4);
    expect(await names()).toEqual(dealt);
  });

  test('settings and a vigil’s puzzle are saved as they change', async ({
    page,
  }) => {
    await skipTutorials(page);
    await openFixture(page, 'lobby');
    await openRiteSetup(page);
    const rite = step(page);
    const settings = rite.getByRole('button', { name: /^Night Rite settings/ });
    await settings.click();
    const sheet = page.getByRole('dialog', { name: 'Night Rite settings' });
    await expectAccessible(page, 'night rite settings');
    await sheet.getByRole('spinbutton', { name: 'Opening night' }).fill('4');
    await sheet
      .getByRole('checkbox', { name: 'Privately notify completed vigils' })
      .click();
    const told = await sheet
      .getByRole('checkbox', { name: 'Privately notify completed vigils' })
      .isChecked();
    // One puzzle fewer: no vigil keeps it, and the last one cannot go.
    await sheet.getByRole('checkbox', { name: 'Ritual of Divination' }).click();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(settings).toContainText('From night 4');
    await expect(rite.locator('.rite-vigil h3')).toHaveCount(4);
    await expect(
      rite.locator('.rite-vigil h3', { hasText: 'Ritual' }),
    ).toHaveCount(0);

    // Every vigil can change its puzzle.
    const first = rite.locator('.rite-vigil').first();
    await first.getByRole('button', { name: /^Change the puzzle/ }).click();
    const puzzles = page.getByRole('dialog');
    await puzzles.getByRole('button', { name: 'Crack the Case' }).click();
    await expect(puzzles).toBeHidden();
    await expect(first.getByRole('heading')).toContainText('Case');

    await page.reload();
    await openSetupStep(page, 'Night Rite');
    await expect(settings).toContainText('From night 4');
    await expect(first.getByRole('heading')).toContainText('Case');
    await settings.click();
    await expect(
      sheet.getByRole('checkbox', {
        name: 'Privately notify completed vigils',
      }),
    ).toBeChecked({ checked: told });
  });
});

test('a puzzle game that is off is not offered, and a saved setup that names it plays the others', async ({
  page,
}) => {
  await skipTutorials(page);
  // The table's saved setup has all four; the Ritual starts off.
  await openFixture(page, 'lobby');
  await openSetupStep(page, 'Night Rite');
  const rite = step(page);
  await rite.getByRole('button', { name: /^Night Rite settings/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Night Rite settings' });
  await expect(
    sheet.getByRole('group', { name: 'Puzzle patterns' }).getByRole('checkbox'),
  ).toHaveCount(3);
  for (const name of [
    'Escape Fearville',
    'Crack the Case',
    'Alchemist’s Laboratory',
  ])
    await expect(sheet.getByRole('checkbox', { name })).toBeChecked();
  await expect(sheet).not.toContainText(/Ritual|Divination/);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  // Every player has a vigil with one of the others.
  await expect(rite).not.toContainText(/Ritual|Divination/);
  await expect(
    rite.getByRole('region', { name: 'Not in a vigil' }),
  ).toContainText('Everyone is in a vigil');
  await expect(
    page.getByRole('button', { name: 'Night Rite, done' }),
  ).toBeVisible();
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
    await expect(rite.locator('.rite-vigil')).toHaveCount(0);
    // It can still be turned off, and then not on again.
    const toggle = rite.getByRole('switch', { name: /Night Rite/ });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await expect(toggle).toBeDisabled();
  });
});
