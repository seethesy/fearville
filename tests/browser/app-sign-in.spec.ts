// The sign-in buttons inside the iOS app: they open the app's own sign-in
// window, stay on the page and show the signed-in state when it returns.
// The app's bridge is a stand-in whose window ends as the test says, and the
// provider steps are stand-ins too; the session itself is the real one of the
// synthetic staging demo account.
import { expect, test, type Page } from '@playwright/test';
import { skipTutorials } from './support';
import { ownRateLimit } from './puzzles';

const PHONE = { width: 390, height: 844 };
test.use({ viewport: PHONE });

type Ending = { cancelled: true } | { code: string } | { error: string };
type App = { endings: Ending[]; opened: string[] };

/** Every page has the app's bridge; its window ends in the given order. */
async function insideTheApp(page: Page, endings: Ending[]) {
  await page.addInitScript((list) => {
    const app: App = { endings: list, opened: [] };
    Object.assign(window, {
      app,
      FearvilleNative: {
        version: 1,
        capabilities: ['auth'],
        async call(method: string, args: { url: string }) {
          if (method !== 'auth.open') throw new Error('Unexpected ' + method);
          app.opened.push(args.url);
          const end = app.endings.shift()!;
          if ('cancelled' in end) return false;
          window.dispatchEvent(
            new CustomEvent('fearville:native', {
              detail: { type: 'signin', code: null, error: null, ...end },
            }),
          );
          return true;
        },
      },
    });
  }, endings);
}

/** The windows opened since the page loaded: a navigation would clear them. */
const opened = (page: Page) =>
  page.evaluate(() => (window as unknown as { app: App }).app.opened.length);

const signInDemo = async (page: Page) => {
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
};

/**
 * Both providers are offered, start returns an address on this site, and the
 * exchange accepts any code except `refused`, setting the real cookie.
 */
async function standInProviders(page: Page) {
  const started: Record<string, unknown>[] = [];
  const connections = ['google'];
  await page.route('**/api/accounts', async (route) => {
    const response = await route.fetch();
    const view = await response.json();
    await route.fulfill({
      response,
      json: { ...view, providers: { google: true, apple: true }, connections },
    });
  });
  await page.route('**/api/accounts/start', async (route) => {
    started.push(route.request().postDataJSON());
    const url = new URL('/api/accounts/authorize?ticket=t', page.url()).href;
    await route.fulfill({ json: { url } });
  });
  await page.route('**/api/accounts/authorize*', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Provider</h1>' }),
  );
  await page.route('**/api/accounts/exchange', async (route) => {
    if (route.request().postDataJSON().code === 'refused')
      return route.fulfill({ status: 400, json: { error: 'Code expired.' } });
    await signInDemo(page);
    connections.push('apple');
    await route.fulfill({ json: { ok: true } });
  });
  return started;
}

async function openSignIn(page: Page) {
  await page.goto('/');
  await page
    .getByRole('banner')
    .getByRole('button', { name: 'Sign in' })
    .click();
  return page.getByRole('dialog', { name: 'Sign in' });
}

test('in the app, a closed or failed sign-in can be tried again and a finished one shows the account', async ({
  page,
}) => {
  await skipTutorials(page);
  await ownRateLimit(page);
  await insideTheApp(page, [
    { cancelled: true },
    { error: 'Sign-in was canceled or declined.' },
    { code: 'refused' },
    { code: 'accepted' },
  ]);
  await standInProviders(page);
  const dialog = await openSignIn(page);
  const google = dialog.getByRole('button', { name: 'Continue with Google' });
  const alert = dialog.getByRole('alert');

  await google.click();
  await expect.poll(() => opened(page)).toBe(1);
  await expect(google).toBeEnabled();
  await expect(alert).toHaveCount(0);

  await google.click();
  await expect(alert).toHaveText('Sign-in was canceled or declined.');
  await google.click();
  await expect(alert).toHaveText('Code expired.');

  await google.click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Play' }),
  ).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(await opened(page)).toBe(4);
});

test('in the app, Connect Apple connects without leaving the page', async ({
  page,
}) => {
  await skipTutorials(page);
  await ownRateLimit(page);
  await signInDemo(page);
  await insideTheApp(page, [{ code: 'accepted' }]);
  const started = await standInProviders(page);
  await page.goto('/account?tab=settings');
  await page.getByRole('button', { name: 'Connect Apple' }).click();
  await expect(
    page.getByRole('button', { name: 'Connected to Apple' }),
  ).toBeDisabled();
  expect(started).toEqual([
    {
      provider: 'apple',
      link: true,
      nativeChallenge: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    },
  ]);
  expect(await opened(page)).toBe(1);
});

test('in a browser, sign-in goes to the provider', async ({ page }) => {
  await ownRateLimit(page);
  const started = await standInProviders(page);
  const dialog = await openSignIn(page);
  await dialog.getByRole('button', { name: 'Continue with Google' }).click();
  await page.waitForURL('**/api/accounts/authorize?ticket=t');
  expect(started).toEqual([{ provider: 'google', link: false }]);
});
