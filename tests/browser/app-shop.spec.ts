// The shop is not open yet, so the iPhone app never shows its page; a browser
// does. The app is the real adapter (lib/native/capacitor.ts) over an empty
// stand-in for Capacitor.
import { expect, test, type Page } from '@playwright/test';
import { skipTutorials } from './support';

const inTheApp = (page: Page) =>
  page.addInitScript(() => {
    Object.assign(window, {
      Capacitor: {
        isNativePlatform: () => true,
        isPluginAvailable: () => false,
        Plugins: {},
      },
    });
  });
const play = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Play' });
const shop = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'The shop' });

test('in the app, the shop address opens Play, and Back does not return to it', async ({
  page,
}) => {
  await skipTutorials(page);
  await inTheApp(page);
  await page.goto('/rules');
  await page.evaluate(() => window.location.assign('/shop'));
  await page.waitForURL((url) => url.pathname === '/');
  await expect(play(page)).toBeVisible();
  await expect(shop(page)).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/rules$/);
});

test('in the app, no screen links to the shop', async ({ page }) => {
  await skipTutorials(page);
  await inTheApp(page);
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
  for (const path of [
    '/',
    '/rules',
    '/account',
    '/account?tab=settings',
    '/wallet',
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(page.locator('a[href*="/shop"]')).toHaveCount(0);
  }
});

test('in a browser, the shop address shows the shop', async ({ page }) => {
  await skipTutorials(page);
  await page.goto('/shop');
  await expect(shop(page)).toBeVisible();
  await expect(page).toHaveURL(/\/shop$/);
});
