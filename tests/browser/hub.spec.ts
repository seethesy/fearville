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

test('Rules: each script lists its roles and curses, Plus roles grouped', async ({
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
    const plus = page.getByRole('region', { name: 'Plus roles' });
    await expect(plus.locator('.role-tile')).toHaveCount(12);
    await expect(plus.locator('#role-mayor')).toBeVisible();
    await expect(plus.locator('#role-doctor')).toHaveCount(0);
    await expect(page.locator('.role-tile .plus-badge')).toHaveCount(0);
    await expect(page.locator('.rules-reference')).not.toContainText(
      /Fool|Using Fearville|Quick reference|Night order|Role counts|Script rules/,
    );
    await expectNoSidewaysScroll(page);

    // Divine Celestials shows its own roles and none of Horrors'.
    await page.getByRole('radio', { name: 'Divine Celestials' }).click();
    await expect(plus.locator('#role-prophet')).toBeVisible();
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
