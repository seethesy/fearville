// The table's soundtrack, checked by the music files each page requests (not
// by what is heard: headless Chromium may not play media at all). Requests
// for /audio/music/ are counted by file name, since one track can take
// several range requests.
import { expect, test, type Page } from '@playwright/test';
import { DESKTOP, PHONE, createLobby, skipTutorials } from './support';

/** The music files a page asks for, by name, from now on. */
function musicRequests(page: Page) {
  const names = new Set<string>();
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/audio/music/')) names.add(path.slice(13));
  });
  return names;
}

/** Save the signed-in account's device settings. */
async function saveSettings(page: Page, settings: Record<string, unknown>) {
  const response = await page.request.post('/api/accounts', {
    data: { action: 'preferences', settings },
  });
  expect(response.ok(), await response.text()).toBe(true);
}

/** A tap on the table that changes nothing: the page's first gesture. */
async function tapTable(page: Page) {
  await page.locator('#main-content').click({ position: { x: 4, y: 4 } });
}

for (const [width, size] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const) {
  test(`on a ${width}, Music at 0 fetches no track, and raising it starts one`, async ({
    page,
  }) => {
    await skipTutorials(page);
    await page.setViewportSize(size);
    await createLobby(page, 'Music Storyteller');
    await saveSettings(page, { music: 0 });
    try {
      const requested = musicRequests(page);
      await page.goto('/table');
      await expect(page.locator('#main-content')).toBeVisible();
      await tapTable(page);
      await page.waitForTimeout(1_000);
      expect([...requested]).toEqual([]);

      await page
        .locator('header.table-header')
        .getByRole('button', { name: 'Settings' })
        .click();
      const dialog = page.getByRole('dialog', { name: 'Settings' });
      await dialog.getByRole('slider', { name: 'Music volume' }).fill('60');
      await expect.poll(() => requested.size).toBe(1);
      await page.waitForTimeout(1_000);
      expect(requested.size, 'one track, not the next one too').toBe(1);
    } finally {
      await saveSettings(page, {});
    }
  });
}
