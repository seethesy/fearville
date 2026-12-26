// The Storyteller sees team strength while setting up: the Roles step's
// balance card has Good and Evil bars and a verdict, and a curse in the role
// set lowers Good. In the Setup step every role a decision offers carries its
// strength. A Divine Celestials table shows role pips and the Good and Evil
// bars too. Desktop, then phone width.
import { expect, test, type Page } from '@playwright/test';
import {
  chooseFromDropdown,
  expectNoSidewaysScroll,
  openFixture,
  openSetupStep,
  openTab,
  placeRoleSet,
  skipTutorials,
} from './support';

const rolesStep = (page: Page) =>
  page.getByRole('region', { name: 'Roles step' });
const balance = (page: Page) =>
  rolesStep(page).getByRole('region', { name: 'Balance (Storyteller only)' });
/** Good's strength as the balance card shows it. */
const goodValue = async (page: Page) =>
  Number(
    await balance(page)
      .locator('.balance-team[data-side="good"] .balance-value')
      .textContent(),
  );
const masks = (page: Page) =>
  page
    .getByRole('region', { name: 'Setup step' })
    .getByRole('region', { name: 'Horror masks', exact: true });

for (const [label, viewport] of [
  ['desktop', { width: 1280, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('the balance card shows team strength, a curse lowers Good, and Setup’s role picks show strength', async ({
      page,
    }) => {
      await skipTutorials(page);
      // The 12-seat Horrors Plus lobby with the Courthouse preset: two
      // curses in its role set.
      await openFixture(page, 'lobby');
      await openSetupStep(page, 'Roles');
      await chooseFromDropdown(page, 'Preset', 'Courthouse');
      await expect(balance(page)).toBeVisible();
      await expect(balance(page).locator('.balance-verdict')).toHaveText(
        /^(Balanced|Favours Good|Favours Evil)$/,
      );
      for (const side of ['good', 'evil'])
        await expect(
          balance(page).locator(`.balance-team[data-side="${side}"]`),
        ).toBeVisible();

      // Taking a curse out of the role set raises Good; putting it back
      // lowers it again.
      const before = await goodValue(page);
      expect(before).toBeGreaterThan(0);
      const curse = rolesStep(page)
        .getByRole('group', { name: 'Curses', exact: true })
        .locator('button.role-button[aria-pressed="true"]')
        .first();
      const name = (await curse.getAttribute('aria-label'))!;
      await curse.click();
      await expect.poll(() => goodValue(page)).toBeGreaterThan(before);
      await rolesStep(page)
        .getByRole('group', { name: 'Curses', exact: true })
        .getByRole('button', { name, exact: true })
        .click();
      await expect.poll(() => goodValue(page)).toBe(before);
      await expectNoSidewaysScroll(page);

      // Setup: each Horror mask on offer carries its strength.
      await placeRoleSet(page);
      await openSetupStep(page, 'Setup');
      const options = masks(page).locator('.role-button');
      expect(await options.count()).toBeGreaterThan(0);
      for (const option of await options.all())
        await expect(option).toHaveAccessibleDescription(/^Strength \d of 5$/);
      await expectNoSidewaysScroll(page);
    });
  });

for (const [label, viewport] of [
  ['desktop', { width: 1280, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const)
  test.describe(`Divine Celestials ${label}`, () => {
    test.use({ viewport });

    test('the role picker and the Setup step show strength and balance', async ({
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

      // Roles: each character carries pips; the balance card has Good and
      // Evil and no Travelers (the script has none).
      const picker = page
        .locator('section')
        .filter({
          has: page.getByRole('heading', { name: 'Role set', exact: true }),
        })
        .first();
      await expect(picker).toBeVisible();
      await expect(
        picker.getByRole('button', { name: 'Halo', exact: true }),
      ).toHaveAccessibleDescription('Strength 4 of 5');
      await expect(
        picker.getByRole('button', { name: 'Grim Reaper', exact: true }),
      ).toHaveAccessibleDescription('Strength 4 of 5');
      const card = picker.getByRole('region', {
        name: 'Balance (Storyteller only)',
      });
      await expect(card).toBeVisible();
      await expect(card.getByText('Good', { exact: true })).toBeVisible();
      await expect(card.getByText('Evil', { exact: true })).toBeVisible();
      await expect(card.getByText(/^Travelers/)).toHaveCount(0);

      // Rules: the popup of a role or curse carries its pips for the
      // Storyteller.
      await openTab(page, 'Rules');
      const rules = page.getByRole('tabpanel', { name: 'Rules & roles' });
      for (const [tile, strength] of [
        ['Halo (Villager)', 'Halo strength 4 of 5'],
        ['Drunk (Curse)', 'Drunk curse strength 3 of 5'],
      ]) {
        await rules.getByRole('button', { name: tile, exact: true }).click();
        const popup = page.getByRole('dialog');
        await expect(popup.getByText(strength)).toBeAttached();
        await popup.getByRole('button', { name: 'Close' }).click();
        await expect(popup).toHaveCount(0);
      }

      // Setup: with a Randomize role set placed on the seats, each Horror
      // mask on offer carries its strength.
      await openSetupStep(page, 'Roles');
      await page
        .getByRole('region', { name: 'Roles step' })
        .getByRole('button', { name: 'Randomize' })
        .click();
      await placeRoleSet(page);
      await openSetupStep(page, 'Setup');
      const options = masks(page).locator('.role-button');
      expect(await options.count()).toBeGreaterThan(0);
      for (const option of await options.all())
        await expect(option).toHaveAccessibleDescription(/^Strength \d of 5$/);
      await expectNoSidewaysScroll(page);
    });
  });
