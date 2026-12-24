// What a page asks for in the background: the published site text every 30
// seconds while the page is visible (every 5 in edit mode, with the drafts),
// never while it is hidden.
import { expect, test, type Page } from '@playwright/test';
import { skipTutorials } from './support';

/** Answer `/api/ui-text` here and record each request's `view` ('' for the
    published text). */
async function recordTextRequests(page: Page, editor = false) {
  const views: string[] = [];
  await page.route('**/api/ui-text*', (route) => {
    const view = new URL(route.request().url()).searchParams.get('view') ?? '';
    views.push(view);
    return route.fulfill({
      json:
        view === 'me'
          ? { editor, admin: false }
          : view === 'drafts'
            ? { drafts: {} }
            : { overrides: {} },
    });
  });
  return views;
}

/** Move the page's clock on in steps, so each request is answered before the
    next timer is due. */
async function pass(page: Page, seconds: number) {
  for (let t = 0; t < seconds; t++) {
    await page.clock.runFor(1_000);
    await page.evaluate(() => fetch('/api/ui-text?view=settled'));
  }
}
const count = (views: string[], view: string) =>
  views.filter((v) => v === view).length;

async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { value, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

test('a visible page asks for site text every 30 seconds, a hidden one never', async ({
  page,
}) => {
  const views = await recordTextRequests(page);
  await page.clock.install();
  await page.goto('/');
  await expect.poll(() => count(views, '')).toBe(1);

  await pass(page, 120);
  const visible = count(views, '');
  expect(visible).toBeGreaterThanOrEqual(4);
  expect(visible).toBeLessThanOrEqual(5);

  await setHidden(page, true);
  await pass(page, 90);
  expect(count(views, '')).toBe(visible);

  // Shown again: one request at once, then the same 30 seconds.
  await setHidden(page, false);
  await expect.poll(() => count(views, '')).toBe(visible + 1);
  await pass(page, 25);
  expect(count(views, '')).toBe(visible + 1);
  await pass(page, 10);
  expect(count(views, '')).toBe(visible + 2);
});

test('edit mode refreshes the text and the drafts every 5 seconds', async ({
  page,
}) => {
  const views = await recordTextRequests(page, true);
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
  await skipTutorials(page);
  await page.clock.install();
  await page.goto('/');
  await page.getByRole('button', { name: 'Edit text' }).click();
  await expect.poll(() => count(views, 'drafts')).toBe(1);

  const text = count(views, '');
  await pass(page, 30);
  for (const refreshed of [
    count(views, '') - text,
    count(views, 'drafts') - 1,
  ]) {
    expect(refreshed).toBeGreaterThanOrEqual(5);
    expect(refreshed).toBeLessThanOrEqual(7);
  }
});
