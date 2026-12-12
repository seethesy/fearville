// FEAR-53: in the Ritual of Divination the altar stays one tap away on
// phones, grimoire tabs never cut off, and wide screens show the grimoire and
// the altar side by side.
import { expect, test } from '@playwright/test';
import { box, DESKTOP, metric, openPuzzle, PHONE } from './puzzles';

test.describe('phone', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'reduce' });

  test('the altar is one tap from the omens and the grimoire', async ({
    page,
  }) => {
    await openPuzzle(page, 'ritual', 'browser-1', 'standard');
    const sections = page.getByRole('group', { name: 'Ritual sections' });
    const altarTab = sections.getByRole('button', { name: 'Your altar' });
    const strip = page.getByRole('button', {
      name: /^Your altar: .*Show the altar\.$/,
    });
    const altar = page.getByRole('region', { name: 'Your altar', exact: true });

    // Omens first; the strip shows the altar's settings.
    await expect(
      page.getByRole('region', { name: 'Omens', exact: true }),
    ).toBeVisible();
    await expect(altar).toBeHidden();
    await expect(strip).toBeVisible();
    await strip.click();
    await expect(altar).toBeVisible();

    // Grimoire: every page tab is fully readable.
    await sections.getByRole('button', { name: 'Grimoire' }).click();
    await expect(
      page.getByRole('region', { name: 'Grimoire', exact: true }),
    ).toBeVisible();
    const tabs = page.locator('.grimoire-tabs');
    const area = await box(tabs);
    for (const tab of await tabs.getByRole('button').all()) {
      const b = await box(tab);
      expect(b.left).toBeGreaterThanOrEqual(area.left - 1);
      expect(b.right).toBeLessThanOrEqual(area.right + 1);
      expect(
        await tab.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);
    }
    expect(
      await tabs.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);

    // Deep in the grimoire, the bar is still on screen: one tap to the altar.
    await page
      .getByRole('button', { name: 'Next page' })
      .scrollIntoViewIfNeeded();
    const bar = await box(page.locator('.puzzle-ritual-bar'));
    expect(bar.top).toBeGreaterThanOrEqual(0);
    expect(bar.top).toBeLessThan(PHONE.height / 2);
    await altarTab.click();
    await expect(altar).toBeVisible();
    // The altar's heading and first control are on screen after that tap,
    // below the sticky bar rather than under it.
    const control = altar.locator('.altar-control').first();
    const heading = await box(
      altar.getByRole('heading', { name: 'Your altar' }),
    );
    const barNow = await box(page.locator('.puzzle-ritual-bar'));
    expect(heading.top).toBeGreaterThanOrEqual(barNow.bottom);
    const first = await box(control);
    expect(first.top).toBeLessThan(PHONE.height);

    // AC4: controls keep their names and keyboard support.
    const button = control.getByRole('button').first();
    await expect(button).toHaveAccessibleName(/\S/);
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(metric(page, 'Changes')).toHaveText('1');
    await page.getByRole('button', { name: 'Perform the ritual' }).click();
    await expect(metric(page, 'Checks')).toHaveText('1');
  });
});

test.describe('desktop', () => {
  test.use({ viewport: DESKTOP, reducedMotion: 'reduce' });

  test('the grimoire and the altar are visible together', async ({ page }) => {
    await openPuzzle(page, 'ritual', 'browser-1', 'standard');
    await expect(page.locator('.puzzle-ritual-bar')).toBeHidden();
    const grimoire = page.getByRole('region', {
      name: 'Grimoire',
      exact: true,
    });
    const altar = page.getByRole('region', { name: 'Your altar', exact: true });
    await expect(grimoire).toBeVisible();
    await expect(altar).toBeVisible();
    const g = await box(grimoire);
    const a = await box(altar);
    // Side by side, both starting on the first screen.
    expect(a.left).toBeGreaterThanOrEqual(g.right);
    expect(g.top).toBeLessThan(DESKTOP.height / 2);
    expect(a.top).toBeLessThan(DESKTOP.height / 2);
    const tabs = page.locator('.grimoire-tabs');
    expect(
      await tabs.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
  });
});
