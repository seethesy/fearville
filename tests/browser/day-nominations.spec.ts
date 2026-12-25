// A living player nominates from their phone; a nomination with no
// nominee and a second nomination by the same player are refused.
import { expect, test } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  closeNightPopups,
  expectWithinWidth,
  onPhone,
  openFixture,
  skipTutorials,
  viewAs,
} from './support';

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test(`a living player nominates once and is refused a second time${onPhone(label === 'phone')}`, async ({
      page,
      context,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'nomination');
      await viewAs(page, 'Player 3');
      await expect(
        page.getByRole('heading', { name: 'Who will you nominate?' }),
      ).toBeVisible();

      // A second tab, as the same seat, opens the nomination dialog now and
      // keeps it open while the first tab nominates (a stale dialog).
      const stale = await context.newPage();
      await skipTutorials(stale);
      await closeNightPopups(stale);
      await stale.goto('/table');
      await viewAs(stale, 'Player 3');
      await stale.getByRole('button', { name: 'Make a nomination' }).click();
      const staleDialog = stale.getByRole('dialog', {
        name: 'Make a nomination',
      });
      await expect(staleDialog).toBeVisible();

      // Sending the dialog without a nominee is refused.
      await page.getByRole('button', { name: 'Make a nomination' }).click();
      const dialog = page.getByRole('dialog', { name: 'Make a nomination' });
      const nominee = dialog.getByRole('radiogroup', { name: 'Nominee' });
      await expect(nominee).toBeVisible();
      await expectWithinWidth(nominee);
      await dialog.getByRole('button', { name: 'Make a nomination' }).click();
      await expect(dialog.getByRole('alert')).toHaveText('Choose a nominee.');

      // Nominating Player 5 starts their defense.
      await nominee
        .getByRole('radio', { name: 'Player 5', exact: true })
        .click();
      await expect(
        nominee.getByRole('radio', { name: 'Player 5', exact: true }),
      ).toHaveAttribute('aria-checked', 'true');
      await dialog.getByRole('button', { name: 'Make a nomination' }).click();
      await expect(dialog).toBeHidden();
      await expect(
        page.getByRole('heading', { name: 'Player 5 is nominated' }),
      ).toBeVisible();
      await expect(
        page.getByText('Listen to their defense. Voting opens when it ends.'),
      ).toBeVisible();

      // The Storyteller runs the vote, and nominations reopen.
      await viewAs(page, 'Storyteller');
      await page.getByRole('button', { name: 'Open voting' }).click();
      await expect(
        page.getByRole('region', { name: 'Live votes' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Close voting' }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Nominations',
      );
      await expect(page.locator('.phase-banner')).toContainText('Day 1');

      // Player 3 is no longer offered a nomination.
      await viewAs(page, 'Player 3');
      await expect(
        page.getByRole('heading', { name: 'Who will you nominate?' }),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Make a nomination' }),
      ).toHaveCount(0);
      // Another player is no longer offered Player 5 as a nominee.
      await viewAs(page, 'Player 4');
      await page.getByRole('button', { name: 'Make a nomination' }).click();
      await expect(
        dialog.getByRole('radio', { name: 'Player 4', exact: true }),
      ).toBeVisible();
      await expect(
        dialog.getByRole('radio', { name: 'Player 5', exact: true }),
      ).toHaveCount(0);
      await page.keyboard.press('Escape');

      // The stale dialog's second nomination by Player 3 is refused.
      await staleDialog
        .getByRole('radiogroup', { name: 'Nominee' })
        .getByRole('radio', { name: 'Player 6', exact: true })
        .click();
      await staleDialog
        .getByRole('button', { name: 'Make a nomination' })
        .click();
      await expect(staleDialog.getByRole('alert')).toHaveText(
        /^This player has already nominated today\./,
      );
      await stale.close();
    });
  });
