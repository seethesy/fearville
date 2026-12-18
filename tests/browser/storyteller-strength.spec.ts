// The Storyteller sees Good, Evil and Traveler strength bars and a
// balance verdict in the setup picks dialog, and placing a curse lowers Good.
// A Divine Celestials table shows role pips and the Good and Evil bars too.
import { expect, test, type Page } from '@playwright/test';
import { openFixture, openSetupStep, openTab, skipTutorials } from './support';

/**
 * On the 12-seat Horrors Plus lobby fixture, choose the Courthouse preset,
 * shuffle it onto the seats and open the setup picks.
 */
async function openDealDialog(page: Page) {
  await skipTutorials(page);
  await openFixture(page, 'lobby');
  await openSetupStep(page, 'Roles');
  await page.getByRole('button', { name: /^Courthouse/ }).click();
  await expect(
    page.getByRole('region', { name: 'Role set' }).getByRole('heading'),
  ).toHaveText('Role set: Courthouse');
  await openSetupStep(page, 'Seats');
  await page
    .getByRole('button', { name: 'Shuffle onto seats' })
    .first()
    .click();
  // A control without fields applies at once; the Setup step then asks for
  // the curses.
  await openSetupStep(page, 'Setup');
  await expect(
    page
      .getByRole('region', { name: 'Setup step' })
      .getByText(/Place exactly \d curses? on different Villagers/),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Choose setup picks' }).click();
  const deal = page.getByRole('dialog', { name: 'Save setup picks' });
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

    test('the setup picks show team strength and a curse lowers Good', async ({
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
      // Curse holders are inline bubbles; pick the first choosable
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

for (const [label, viewport] of [
  ['desktop', { width: 1280, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const)
  test.describe(`Divine Celestials ${label}`, () => {
    test.use({ viewport });

    test('the role picker and the setup picks show strength and balance', async ({
      page,
    }) => {
      await skipTutorials(page);
      const opened = await page.request.post('/api/staging', {
        data: {
          action: 'open',
          fixture: 'lobby',
          script: 'holyMoonStars',
          seats: 9,
        },
      });
      expect(opened.ok(), await opened.text()).toBe(true);
      await page.goto('/table');
      await openSetupStep(page, 'Roles');

      // Roles: each character carries pips; the balance has Good and Evil
      // and no Travelers (the script has none).
      const picker = page
        .locator('section')
        .filter({
          has: page.getByRole('heading', {
            name: 'Choose this game’s characters',
          }),
        })
        .first();
      await expect(picker).toBeVisible();
      await expect(
        picker.getByRole('button', { name: 'Halo', exact: true }),
      ).toHaveAccessibleDescription('Strength 4 of 5');
      await expect(
        picker.getByRole('button', { name: 'Grim Reaper', exact: true }),
      ).toHaveAccessibleDescription('Strength 4 of 5');
      const balance = picker.getByRole('region', {
        name: 'Team strength (Storyteller only)',
      });
      await expect(balance).toBeVisible();
      await expect(
        balance.getByRole('region', { name: 'Good', exact: true }),
      ).toBeVisible();
      await expect(
        balance.getByRole('region', { name: 'Evil', exact: true }),
      ).toBeVisible();
      await expect(
        balance.getByRole('region', { name: 'Travelers', exact: true }),
      ).toHaveCount(0);

      // Rules: every role card and curse carries its pips for the Storyteller.
      await openTab(page, 'Rules');
      const rules = page.getByRole('tabpanel', { name: 'Rules & roles' });
      await expect(rules.getByText('Halo strength 4 of 5')).toBeAttached();
      await expect(
        rules.getByText('Drunk curse strength 3 of 5'),
      ).toBeAttached();
      await openSetupStep(page, 'Roles');

      // The setup picks: the bars and verdict for the seated roles.
      await page
        .getByRole('button', { name: 'Randomly assign roles' })
        .first()
        .click();
      // A role on every seat; the Setup step then asks for the curses.
      await openSetupStep(page, 'Seats');
      await expect(
        page.getByRole('button', { name: /^Assign character to / }).first(),
      ).not.toHaveText(/Choose/);
      await openSetupStep(page, 'Setup');
      await expect(
        page
          .getByRole('region', { name: 'Setup step' })
          .getByText(/Place exactly \d curses? on different Villagers/),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Choose setup picks' }).click();
      const deal = page.getByRole('dialog', { name: 'Save setup picks' });
      await expect(deal).toBeVisible();
      const strength = deal.getByRole('region', {
        name: 'Team strength (Storyteller only)',
      });
      await expect(strength).toBeVisible();
      await expect(strength.getByRole('status')).toContainText(
        /Balanced|Favours Good|Favours Evil/,
      );
      await expect(
        strength.getByRole('meter', { name: 'Good strength' }),
      ).toBeAttached();
      await expect(
        strength.getByRole('meter', { name: 'Evil strength' }),
      ).toBeAttached();
      await expect(
        strength.getByRole('region', { name: 'Travelers', exact: true }),
      ).toHaveCount(0);
      const overflow = await deal.evaluate(
        (el) => el.scrollWidth - el.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
