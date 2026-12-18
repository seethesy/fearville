// With 9 seated players in Standard, the Storyteller sees three role
// presets with their verdicts. Choosing "Fear and fire" shows its role set
// with no seat assigned; Shuffle onto seats then places every role. The
// presets are in the Setup tab's Roles step and Shuffle in its Seats step.
import { expect, test, type Page } from '@playwright/test';
import {
  PHONE,
  expectNoSidewaysScroll,
  openSetupStep,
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
      const presets = page.getByRole('region', {
        name: 'Role presets (Storyteller only)',
      });
      await expect(presets).toBeVisible();
      const group = presets.getByRole('group', { name: 'Role presets' });
      const bubbles = group.getByRole('button');
      await expect(bubbles).toHaveCount(3);
      for (const name of ['Lanterns', 'Locked doors', 'Fear and fire'])
        await expect(
          group.getByRole('button', { name: new RegExp(`^${name}`) }),
        ).toContainText('Balanced');

      const fire = group.getByRole('button', { name: /^Fear and fire/ });
      await expect(fire).toHaveAttribute('aria-pressed', 'false');
      await fire.click();
      await expect(fire).toHaveAttribute('aria-pressed', 'true');

      const set = presets.getByRole('region', { name: 'Role set' });
      await expect(set.getByRole('heading')).toHaveText(
        'Role set: Fear and fire',
      );
      const items = set.getByRole('listitem');
      await expect(items).toHaveCount(9);
      for (const [i, name] of FEAR_AND_FIRE.entries()) {
        await expect(items.nth(i)).toContainText(name);
        await expect(items.nth(i)).toContainText('Not on a seat');
      }
      await expect(set).toContainText('0 of 9 roles on seats');
      await expect(set).toContainText('Curses to place: Fractured');

      await openSetupStep(page, 'Seats');
      await page
        .getByRole('button', { name: 'Shuffle onto seats' })
        .first()
        .click();
      await openSetupStep(page, 'Roles');
      await expect(set).toContainText('9 of 9 roles on seats');
      await expect(set.getByText('Not on a seat')).toHaveCount(0);
      for (let i = 0; i < 9; i++)
        await expect(items.nth(i)).toContainText(/Seat \d+ · /);

      await expectNoSidewaysScroll(page);
      const box = (await presets.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    });
  });
