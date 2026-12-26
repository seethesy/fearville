// The first open of a session plays Ember over the page, about 2.3s, then
// the page the viewer asked for is there and usable; a reload in the same
// tab only fades in; a tap ends Ember at once; an invite link lands on its
// table's popup; Reduce motion and the tests' motion switch show the page at
// once.
import { expect, test, type Page } from '@playwright/test';
import { createLobby, DESKTOP, PHONE } from './support';

const layer = (page: Page) => page.locator('.first-open');

/** Turn animations on (the suite starts with them off) and record how each
    document opened. */
async function recordOpens(page: Page) {
  await page.addInitScript(() => {
    localStorage.removeItem('fearville-motion');
    const w = window as unknown as { opens: string[] };
    w.opens = [];
    new MutationObserver(() => {
      const mark = document.documentElement?.getAttribute('data-first-open');
      if (mark && w.opens.at(-1) !== mark) w.opens.push(mark);
    }).observe(document, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-first-open'],
    });
  });
}
const opens = (page: Page) =>
  page.evaluate(() => (window as unknown as { opens: string[] }).opens);

test.use({ storageState: { cookies: [], origins: [] } });

for (const [size, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const) {
  test.describe(size, () => {
    test.use({ viewport });

    test('Ember plays once, then a reload only fades in', async ({ page }) => {
      await recordOpens(page);
      await page.goto('/');
      const start = Date.now();
      await expect(layer(page)).toBeVisible();
      expect(await opens(page)).toEqual(['ember']);
      await expect(layer(page)).toBeHidden({ timeout: 5_000 });
      const length = Date.now() - start;
      expect(length).toBeGreaterThan(1_500);
      expect(length).toBeLessThan(3_500);
      // The page underneath is there and usable.
      await page.getByRole('textbox', { name: 'Enter A Code' }).fill('ABCD');

      await page.reload();
      expect(await opens(page)).toEqual(['reopen']);
      await expect(layer(page)).toBeHidden();
      await expect(
        page.getByRole('textbox', { name: 'Enter A Code' }),
      ).toBeVisible();
    });

    test('a tap ends Ember at once', async ({ page }) => {
      await recordOpens(page);
      await page.goto('/');
      await expect(layer(page)).toBeVisible();
      // Wait for the app to start, then tap anywhere.
      await page.waitForFunction(() =>
        document.querySelector('#main-content h1'),
      );
      await page.mouse.click(viewport.width / 2, viewport.height / 2);
      await expect(layer(page)).toBeHidden({ timeout: 500 });
      await page.getByRole('textbox', { name: 'Enter A Code' }).fill('ABCD');
    });
  });
}

test('an invite link plays Ember, then opens its table’s popup', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  const code = await createLobby(page, 'Invite host');
  await page.context().clearCookies();
  await recordOpens(page);
  await page.goto('/?join=' + code);
  expect(await opens(page)).toEqual(['ember']);
  await expect(layer(page)).toBeHidden({ timeout: 5_000 });
  await expect(
    page.getByRole('dialog', { name: 'Invite host’s table' }),
  ).toContainText(code);
});

test('Reduce motion opens the page at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordOpens(page);
  await page.goto('/');
  await expect(
    page.getByRole('textbox', { name: 'Enter A Code' }),
  ).toBeVisible();
  expect(await opens(page)).toEqual([]);
  await expect(layer(page)).toBeHidden();
});
