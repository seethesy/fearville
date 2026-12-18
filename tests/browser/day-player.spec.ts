// A player's day screen on phones and desktop: revealing their
// character, the table title with no stray "0" beside it, the sandbox
// toolbar and the role tips button.
import { expect, test } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  SMALL_PHONE,
  closeNightPopups,
  expectNoSidewaysScroll,
  expectWithinWidth,
  openFixture,
  skipTutorials,
  viewAs,
} from './support';

for (const [label, viewport] of [
  ['phone', PHONE],
  ['small phone', SMALL_PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('a player reveals and hides their character', async ({ page }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'discovery');
      await viewAs(page, 'Player 3');
      await expect(
        page.getByRole('heading', { name: 'Find a quiet conversation.' }),
      ).toBeVisible();

      // The character stays hidden until the player asks for it.
      const reveal = page.getByRole('button', { name: 'Reveal my character' });
      const team = page.getByText(/^\w+ team$/);
      await expect(reveal).toBeVisible();
      await expect(team).toHaveCount(0);

      await reveal.click();
      const hide = page.getByRole('button', { name: 'Hide character' });
      await expect(hide).toBeVisible();
      await expect(team).toBeVisible();
      await expectWithinWidth(team);
      await expectNoSidewaysScroll(page);

      await hide.click();
      await expect(reveal).toBeVisible();
      await expect(team).toHaveCount(0);
    });
  });

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    // Sandbox tables run no timers, so `game.remaining` is 0: nothing may
    // stand in the clock's place beside the title.
    test('the day header shows no stray "0"', async ({ page }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'nomination');
      const title = page.getByRole('heading', { level: 1 });
      await expect(title).toHaveText('Nominations');
      // The banner holds the clock only while a timer runs; nothing stands
      // in its place.
      const banner = page.locator('.phase-banner');
      await expect(page.getByRole('timer')).toHaveCount(0);
      expect(await banner.innerText()).not.toMatch(/(^|\s)0(\s|$)/);
      await viewAs(page, 'Player 3');
      await expect(title).toHaveText('Nominations');
      await expect(page.getByRole('timer')).toHaveCount(0);
      expect(await banner.innerText()).not.toMatch(/(^|\s)0(\s|$)/);
    });

    test('the sandbox toolbar shows the point of view and no connection timings', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'discovery');
      const toolbar = page.getByRole('region', {
        name: 'Sandbox point of view',
      });
      await expect(toolbar.getByText('Storyteller view')).toBeVisible();
      await expect(
        toolbar.getByText('Sandbox · timers disabled'),
      ).toBeVisible();
      await expect(
        toolbar
          .getByRole('combobox', { name: 'Point of view' })
          .or(toolbar.getByRole('radiogroup', { name: 'Point of view' })),
      ).toBeVisible();
      await expect(toolbar).not.toContainText(
        /Live socket|HTTP fallback|RTT|Push since send/,
      );
    });

    // The tips button switches the saved tips setting, the one Settings
    // shows as "Show role tips". The sandbox Storyteller is signed in, so
    // this is the account preference.
    test('one button shows and hides role tips and Settings follows it', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'discovery');
      await viewAs(page, 'Player 3');
      const panel = page.getByRole('region', { name: 'Role tips' });
      const show = panel.getByRole('button', { name: 'Show tips' });
      const hide = panel.getByRole('button', { name: 'Hide tips' });
      const list = panel.getByRole('list');
      await expect(show.or(hide)).toBeVisible();
      await expect(panel.getByRole('checkbox')).toHaveCount(0);
      await expect(panel.getByRole('button')).toHaveCount(1);
      if (await show.isVisible()) await show.click();

      await expect(hide).toHaveAttribute('aria-expanded', 'true');
      await expect(list).toBeVisible();
      await expectWithinWidth(hide);
      await hide.click();
      await expect(show).toHaveAttribute('aria-expanded', 'false');
      await expect(show).toBeEnabled();
      await expect(list).toBeHidden();

      const settings = page.getByRole('dialog', { name: 'Settings' });
      const setting = settings.getByRole('checkbox', {
        name: 'Show role tips',
      });
      await page
        .locator('header.table-header')
        .getByRole('button', { name: 'Settings' })
        .click();
      await expect(setting).not.toBeChecked();
      await setting.check();
      await expect(setting).toBeChecked();
      await page.keyboard.press('Escape');
      await expect(settings).toBeHidden();
      await expect(hide).toBeVisible();
      await expect(list).toBeVisible();
      await expectNoSidewaysScroll(page);
    });
  });
