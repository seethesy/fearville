import { expect, test, type Page } from '@playwright/test';
import { ownRateLimit } from './puzzles';
import {
  DESKTOP,
  PHONE,
  skipTutorials,
  expectNoSidewaysScroll,
} from './support';

async function delayRead(
  page: Page,
  url: string,
  open: () => Promise<unknown>,
  result: string,
  stable?: string,
) {
  let position;
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route(url, async (route) => {
    await promise;
    await route.fallback();
  });
  try {
    await open();
    const loading = page
      .locator('.loading-view output')
      .filter({ hasText: 'Loading' });
    await expect(loading).toHaveCount(1);
    await expect(page.locator('.loading-shapes:visible').first()).toBeVisible();
    await expectNoSidewaysScroll(page);
    if (stable) position = await page.locator(stable).boundingBox();
  } finally {
    resolve();
  }
  await expect(page.locator(result).first()).toBeVisible();
  await expect(page.locator('.loading-view')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  if (stable) {
    const ready = await page.locator(stable).boundingBox();
    expect(ready?.x, stable).toEqual(position?.x);
    expect(ready?.y, stable).toEqual(position?.y);
  }
  await page.unroute(url);
}

test.beforeEach(async ({ page }) => {
  await skipTutorials(page);
  await ownRateLimit(page);
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
});

for (const viewport of [PHONE, DESKTOP]) {
  test('slow first reads at ' + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const [path, url, result, stable] of [
      ['/', '**/api/accounts', '.play-code', '.play'],
      ['/account', '**/api/accounts', '.name-plate'],
      ['/stats', '**/api/social', '.figure-row', '.profile-boat'],
      ['/friends', '**/api/social', '.friend-list'],
      [
        '/profile?handle=stage_qa_player_1',
        '**/api/social/profile?*',
        '.name-plate',
      ],
      ['/shop', '**/api/wallet', '.shop-balance a', '.section-gap'],
      [
        '/wallet',
        '**/api/wallet?*',
        '.wallet-panel h2:not([aria-hidden])',
        '.wallet-panel .bubble-field',
      ],
      [
        '/account?tab=history',
        '**/api/social',
        '.game-row',
        '.history-page > section:first-child > h2',
      ],
    ]) {
      await test.step(path, () =>
        delayRead(page, url, () => page.goto(path), result, stable),
      );
    }
    // The demo's older games have no saved recap. Use a finished fixture
    // for the detail read and keep the history rows and sheet real.
    const opened = await page.request.post('/api/staging', {
      data: { action: 'open', fixture: 'recap' },
    });
    expect(opened.ok()).toBe(true);
    const game = await (await page.request.get('/api/game')).json();
    await page.route('**/api/social/recap?*', (route) =>
      route.fulfill({
        json: { me: game.me, host: game.host, recaps: game.recaps },
      }),
    );
    await delayRead(
      page,
      '**/api/social/recap?*',
      () => page.locator('.game-row > button').first().click(),
      '.history-recap .past-game',
      '.sheet-head',
    );
  });
}
test('a failed record leaves an error and retry instead of shapes', async ({
  page,
}) => {
  await page.route(
    '**/api/social',
    (route) =>
      route.fulfill({ status: 503, json: { error: 'Record unavailable' } }),
    { times: 1 },
  );
  await page.goto('/account?tab=history');
  await expect(page.locator('main').getByRole('alert')).toHaveText(
    'Record unavailable',
  );
  await expect(page.locator('.loading-view')).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.game-row').first()).toBeVisible();
});
