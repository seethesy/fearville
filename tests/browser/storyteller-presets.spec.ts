// With 9 seated players in Standard, the Storyteller's Preset dropdown in
// the Setup tab's Roles step lists three role presets with their verdicts.
// Choosing "Fear and fire" fills the role set (its roles and its curse) with
// no seat assigned: the Seats step's To place holds each one until the
// Storyteller places it.
import { expect, test, type Page } from '@playwright/test';
import {
  PHONE,
  expectNoSidewaysScroll,
  expectWithinWidth,
  openSetupStep,
  placeRoleSet,
  skipTutorials,
} from './support';

const FEAR_AND_FIRE = [
  'Detective',
  'Doctor',
  'Judge',
  'Apothecary',
  'Mortician',
  'Teacher',
  'Executioner',
  'Basilisk',
  'Monster',
];

/** The lobby fixture with 9 seats in Horrors of Fearville (Standard). */
async function openNineSeatLobby(page: Page) {
  await skipTutorials(page);
  const response = await page.request.post('/api/staging', {
    data: { action: 'open', fixture: 'lobby', seats: 9, script: 'horrors' },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await page.goto('/table');
  await openSetupStep(page, 'Roles');
}

for (const [label, viewport] of [
  ['desktop', { width: 1280, height: 900 }],
  ['phone', PHONE],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('three presets show; Fear and fire sets the role set; Shuffle places it', async ({
      page,
    }) => {
      await openNineSeatLobby(page);
      const roles = page.getByRole('region', { name: 'Roles step' });
      const trigger = roles.getByRole('button', { name: /^Preset: / });
      await expect(trigger).toHaveAccessibleName('Preset: Choose…');
      await trigger.click();
      const list = roles.getByRole('radiogroup', { name: 'Preset' });
      await expect(list.getByRole('radio')).toHaveCount(3);
      for (const name of ['Lanterns', 'Locked doors', 'Fear and fire'])
        await expect(
          list.getByRole('radio', { name, exact: true }),
        ).toHaveAccessibleDescription(/^Balanced/);
      await expectWithinWidth(list);
      await list.getByRole('radio', { name: 'Fear and fire' }).click();
      await expect(trigger).toHaveAccessibleName('Preset: Fear and fire');

      // The role set: the preset's roles and its curse are chosen.
      const picker = roles.locator('.role-picker');
      for (const name of FEAR_AND_FIRE)
        await expect(
          picker.getByRole('button', { name, exact: true }),
        ).toHaveAttribute('aria-pressed', 'true');
      await expect(
        picker.getByRole('button', { name: 'Fractured', exact: true }),
      ).toHaveAttribute('aria-pressed', 'true');
      await expect(
        picker.getByRole('heading', { name: 'Villagers · 6 / 6' }),
      ).toBeVisible();

      // No seat has a role yet; the Seats step's To place holds the set.
      await openSetupStep(page, 'Seats');
      const set = page
        .getByRole('region', { name: 'Seats step' })
        .getByRole('region', { name: 'To place' });
      for (const name of FEAR_AND_FIRE)
        await expect(
          set.getByRole('button', { name: `${name}, not placed` }),
        ).toBeVisible();
      await expect(
        set.getByRole('button', { name: 'Fractured curse, not placed' }),
      ).toBeVisible();
      await expect(set).toContainText('0 of 9 roles');

      // Placing each one empties it.
      await placeRoleSet(page);
      await expect(set).toContainText('9 of 9 roles');
      await expect(set.getByRole('button')).toHaveCount(0);

      await expectNoSidewaysScroll(page);
      await expectWithinWidth(set);
    });
  });
