// What a page asks for in the background and how heavy its logo is: only the
// remote switches, every 30 seconds, since its words ship with it, and logo
// files under 100 kB.
import { expect, test } from '@playwright/test';
import { openFixture } from './support';

test('an open page asks the server only for the switches, every 30 seconds', async ({
  page,
}) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/')) asked.push(pathname);
  });
  await page.clock.install();
  await page.goto('/');
  // The page is up once it has asked who is signed in and for the switches.
  await expect
    .poll(() => asked)
    .toEqual(expect.arrayContaining(['/api/accounts', '/api/flags']));
  await expect(page.getByRole('link', { name: 'Puzzle Room' })).toBeVisible();

  asked.length = 0;
  await page.clock.runFor(120_000);
  await expect.poll(() => asked.length).toBeGreaterThanOrEqual(3);
  expect(asked.length).toBeLessThanOrEqual(5);
  expect([...new Set(asked)]).toEqual(['/api/flags']);
});

test('the home page and a table load a logo under 100 kB', async ({ page }) => {
  const paths = new Set<string>();
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/fearville-')) paths.add(pathname);
  });
  const logosLoaded = () =>
    page
      .locator('img[src^="/fearville-"]')
      .evaluateAll(
        (all) =>
          all.length > 0 &&
          all.every((img) => (img as HTMLImageElement).naturalWidth > 0),
      );
  await page.goto('/');
  await expect.poll(logosLoaded).toBe(true);
  // The browser fetches the tab and touch icons itself, out of the page's
  // sight.
  const icons = await page
    .locator('link[rel="icon"], link[rel="apple-touch-icon"]')
    .evaluateAll((all) => all.map((link) => link.getAttribute('href') ?? ''));
  expect(icons.length).toBeGreaterThanOrEqual(2);
  await openFixture(page, 'discussion');
  await expect.poll(logosLoaded).toBe(true);

  expect(paths.size).toBeGreaterThan(0);
  for (const path of new Set([...paths, ...icons])) {
    const file = await page.request.get(path);
    expect(file.ok(), path).toBe(true);
    expect(file.headers()['content-type'], path).toMatch(/^image\//);
    expect((await file.body()).length, path).toBeLessThan(100_000);
  }
});
