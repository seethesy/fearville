// The hub pages outside a game, at phone and desktop width. Each
// test checks one page at both sizes in turn.
import { expect, test } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  expectNoSidewaysScroll,
  expectWithinWidth,
  skipTutorials,
} from './support';

test('Rules: each script lists its roles and curses, Plus roles at the end of their team', async ({
  page,
}) => {
  await skipTutorials(page);
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await page.goto('/rules');
    for (const name of [
      'How to Play',
      'Read to new players',
      'Glossary',
      'Puzzle guides',
    ])
      await expect(page.getByRole('region', { name })).toHaveCount(1);
    await page.getByRole('radio', { name: 'Horrors of Fearville' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(
      'Rules',
    );
    await expect(page.getByText('Plus roles')).toHaveCount(0);
    const villagers = page.getByRole('region', { name: 'Villagers · Good' });
    // Eleven Standard Villagers, then seven of Plus, each with its badge.
    await expect(villagers.locator('.role-tile')).toHaveCount(18);
    await expect(villagers.locator('.role-tile .plus-badge')).toHaveCount(7);
    await expect(villagers.locator('.role-tile').nth(11)).toHaveId(
      'role-mayor',
    );
    await expect(page.locator('.role-tile .plus-badge')).toHaveCount(12);
    await expect(page.locator('.rules-reference')).not.toContainText(
      /Fool|Using Fearville|Quick reference|Night order|Role counts|Script rules/,
    );
    await expectNoSidewaysScroll(page);

    // Divine Celestials shows its own roles and none of Horrors'.
    await page.getByRole('radio', { name: 'Divine Celestials' }).click();
    await expect(villagers.locator('#role-prophet')).toBeVisible();
    await expect(page.locator('#role-mayor')).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  }
});

test('Not found: a broken link shows the themed not-found page', async ({
  page,
}) => {
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    const response = await page.goto('/no-such-page-fear-77');
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle(/Page not found/);
    await expect(
      page.getByRole('heading', { name: 'Page not found.' }),
    ).toBeVisible();
    const back = page.getByRole('link', { name: 'Back to Play' });
    await expectWithinWidth(back);
    await expectNoSidewaysScroll(page);
  }
  await page.getByRole('link', { name: 'Back to Play' }).click();
  await page.waitForURL((url) => url.pathname === '/');
});
