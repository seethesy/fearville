// FEAR-63: the Storyteller sees Good, Evil and Traveler strength bars and a
// balance verdict in the Deal roles dialog, and placing a curse lowers Good.
import { expect, test, type Page } from '@playwright/test';
import { openFixture, skipTutorials } from './support';

/**
 * On the 12-seat Horrors Plus lobby fixture, choose the Courthouse preset
 * (FEAR-64), shuffle it onto the seats and open Deal roles.
 */
async function openDealDialog(page: Page) {
  await skipTutorials(page);
  await openFixture(page, 'lobby');
  await page.getByRole('button', { name: /^Courthouse/ }).click();
  await expect(
    page.getByRole('region', { name: 'Role set' }).getByRole('heading'),
  ).toHaveText('Role set: Courthouse');
  await page
    .getByRole('button', { name: 'Shuffle onto seats' })
    .first()
    .click();
  // A control without fields applies at once; the setup checklist then asks
  // for the curses.
  await expect(
    page.getByText(/Place exactly \d curses? on different Villagers/).first(),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Deal roles & begin night' })
    .first()
    .click();
  const deal = page.getByRole('dialog', { name: 'Deal roles & begin night' });
  await expect(deal).toBeVisible();
  return deal;
}

const meterValue = (page: Page, dialog: ReturnType<Page['getByRole']>) =>
  dialog
    .getByRole('meter', { name: 'Good strength' })
    .evaluate((el) => (el as HTMLMeterElement).value);

for (const [label, viewport] of [
  ['desktop', { width: 1280, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('Deal roles shows team strength and a curse lowers Good', async ({
      page,
    }) => {
      const deal = await openDealDialog(page);
      const strength = deal.getByRole('region', {
        name: 'Team strength (Storyteller only)',
      });
      await expect(strength).toBeVisible();
      for (const team of ['Good', 'Evil', 'Travelers'])
        await expect(
          strength.getByRole('region', { name: team, exact: true }),
        ).toBeVisible();
      await expect(strength.getByRole('status')).toContainText(
        /Balanced|Favours Good|Favours Evil/,
      );
      await expect(
        strength.getByRole('meter', { name: 'Evil strength' }),
      ).toBeAttached();

      const before = await meterValue(page, deal);
      expect(before).toBeGreaterThan(0);
      const curses = strength
        .getByRole('region', { name: 'Good' })
        .getByRole('listitem')
        .filter({ has: page.getByText('Curses', { exact: true }) });
      await expect(curses).toBeVisible();
      await expect(curses).toContainText('Curses strength 0 of 5');

      // The preset's curses are the ones to place (Amnesiac, Vengeful).
      // FEAR-67: curse holders are inline bubbles; pick the first choosable
      // Villager.
      await deal
        .getByRole('radiogroup', { name: /^Amnesiac curse \(shown\)/ })
        .getByRole('radio', { disabled: false })
        .filter({ hasNotText: /^None$/ })
        .first()
        .click();
      await expect.poll(() => meterValue(page, deal)).toBeLessThan(before);
      await expect(curses).toContainText('Amnesiac');
      await expect(curses).toContainText('Curses strength 2 of 5');

      // The dialog never scrolls sideways, even on a phone.
      const overflow = await deal.evaluate(
        (el) => el.scrollWidth - el.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      const box = await strength.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    });
  });
