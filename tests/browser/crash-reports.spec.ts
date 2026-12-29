// Crash reports from a real page, sent to a stand-in for Sentry: which errors
// send one, how many, what a report holds, and that a page without an address
// to send to (every other spec, and local runs) sends nothing.
import { expect, test, type Page } from '@playwright/test';
import {
  breakShell,
  breakTable,
  closeNightPopups,
  openFixture,
  openTab,
  skipTutorials,
  viewAs,
} from './support';

const RELEASE = '0123456789abcdef0123456789abcdef01234567';

type Report = {
  release: string;
  environment: string;
  user?: unknown;
  request?: unknown;
  breadcrumbs?: unknown;
  extra?: unknown;
  exception: {
    values: [
      {
        type: string;
        value?: string;
        mechanism: { type: string };
        stacktrace?: {
          frames: { filename: string; lineno?: number; colno?: number }[];
        };
      },
    ];
  };
  contexts: Record<string, { name: string; version?: string }>;
  tags: Record<string, string>;
};

/**
 * Give every document this page opens the configuration a deployed Worker
 * writes into it, and answer in Sentry's place. Returns the reports in the
 * order they were sent, and each request whole: address, headers and body.
 */
async function standInForSentry(page: Page) {
  const requests: Promise<string>[] = [];
  const reports: Report[] = [];
  await page.route('https://sentry.test/**', async (route) => {
    const request = route.request();
    const envelope = request.postData() ?? '';
    reports.push(JSON.parse(envelope.split('\n')[2]) as Report);
    const whole = request
      .allHeaders()
      .then((headers) =>
        [request.url(), JSON.stringify(headers), envelope].join('\n'),
      );
    requests.push(whole);
    await whole;
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: {},
    });
  });
  await page.addInitScript(
    (config) => {
      const meta = document.createElement('meta');
      meta.name = 'fearville-crash-reports';
      meta.content = config;
      new MutationObserver((_, observer) => {
        if (!document.head) return;
        document.head.appendChild(meta);
        observer.disconnect();
      }).observe(document, { childList: true, subtree: true });
    },
    JSON.stringify({
      dsn: 'https://key@sentry.test/1',
      environment: 'staging',
      release: RELEASE,
    }),
  );
  return { requests, reports };
}

/**
 * The page's scripts, the crash watcher's among them, can start after its load
 * event. They have once React has taken the page over.
 */
const listening = (page: Page) =>
  page.waitForFunction(() =>
    Object.keys(document.querySelector('main')!).some((key) =>
      key.startsWith('__react'),
    ),
  );

/** Throw `count` errors that nothing catches, each from its own task. */
const throwErrors = (page: Page, message: string, count = 1) =>
  page.evaluate(
    ([text, times]) => {
      for (let i = 0; i < Number(times); i++)
        setTimeout(() => {
          throw new Error(`${text} ${i}`);
        });
    },
    [message, count],
  );

/**
 * Wait for `count` reports in all, then make sure no other is on its way: one
 * sent after them arrives next.
 */
async function expectReports(page: Page, reports: Report[], count: number) {
  await expect.poll(() => reports.length).toBe(count);
  await page.evaluate(() => {
    setTimeout(() => {
      throw new RangeError('Invalid array length');
    });
  });
  const last = () => reports.at(-1)?.exception.values[0].type;
  await expect.poll(last).toBe('RangeError');
  reports.pop();
  expect(reports).toHaveLength(count);
}

/** What the page printed for each error nothing caught, as it happens. */
function thrownErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

const errorTitle = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Something went wrong.' });

test('an uncaught error in the app’s code sends one report with the build, the device and the page', async ({
  page,
}) => {
  const { reports } = await standInForSentry(page);
  await page.goto('/staging?from=test');
  await page.getByRole('button', { name: 'Throw a test error' }).click();
  // The page keeps working and says what happened.
  await expect(page.getByRole('status')).toContainText('Test error thrown.');
  await expectReports(page, reports, 1);

  const [report] = reports;
  const [error] = report.exception.values;
  expect(error.type).toBe('Error');
  expect(error.value).toBe('Test crash from the staging tools.');
  const { origin } = new URL(page.url());
  expect(
    error.stacktrace?.frames.filter(
      (frame) =>
        frame.filename.startsWith(`${origin}/_next/static/`) &&
        frame.filename.endsWith('.js') &&
        frame.lineno &&
        frame.colno,
    ),
  ).not.toHaveLength(0);
  expect(report.release).toBe(RELEASE);
  expect(report.environment).toBe('staging');
  expect(report.tags).toEqual({ path: '/staging', app: 'browser' });
  expect(report.contexts.browser.name).toBe('Chrome');
  expect(report.contexts.browser.version).toMatch(/^\d+/);
  expect(report.contexts.os.name).toMatch(/^(Windows|Linux|macOS)$/);
});

test('the app shell’s word that iOS stopped the last page sends one report, with that page’s path alone', async ({
  page,
}) => {
  const { reports } = await standInForSentry(page);
  // The shell's plugins, as Capacitor puts them on the page. Its word waits
  // for the page that listens (FearvilleStoppedPages).
  await page.addInitScript(() => {
    const listen = (event: string, tell: (data: unknown) => void) => {
      if (event === 'pageStopped')
        tell({ path: '/puzzles?seed=private&name=private#private' });
    };
    Object.assign(window, {
      Capacitor: {
        isNativePlatform: () => true,
        isPluginAvailable: (name: string) => name === 'FearvilleNavigation',
        Plugins: { FearvilleNavigation: { addListener: listen } },
      },
    });
  });
  await page.goto('/privacy');
  await expectReports(page, reports, 1);
  const [{ exception, tags }] = reports;
  expect(exception.values).toEqual([
    {
      type: 'WebPageStopped',
      value: 'iOS stopped the page',
      mechanism: { type: 'app-shell', handled: false },
    },
  ]);
  expect(tags).toEqual({ path: '/puzzles', app: 'ios' });
  expect(JSON.stringify(reports)).not.toContain('private');
});

test('a rejection nothing handles and an error page each send one report', async ({
  page,
}) => {
  const { reports } = await standInForSentry(page);
  await page.goto('/privacy');
  await page.evaluate(() => {
    void Promise.reject(new TypeError('Failed to fetch'));
  });
  await expectReports(page, reports, 1);
  expect(reports[0].exception.values[0]).toMatchObject({
    type: 'TypeError',
    value: 'Failed to fetch',
    mechanism: { type: 'unhandledrejection' },
  });

  // The error page that takes the whole document's place, the configuration
  // in it included.
  await breakShell(page);
  await page.goto('/rules?from=test');
  await expect(errorTitle(page)).toBeVisible();
  await expectReports(page, reports, 2);
  expect(reports[1].exception.values[0].mechanism.type).toBe('error-page');
  expect(reports[1].release).toBe(RELEASE);
  expect(reports[1].tags).toEqual({ path: '/rules', app: 'browser' });
});

test('a report from a table names the table and the phase, and nothing of the game or the person', async ({
  page,
}) => {
  const NOTE = 'I trust the quiet neighbour',
    MESSAGE = 'Please check on the lamplighter';
  const { requests, reports } = await standInForSentry(page);
  await skipTutorials(page);
  await closeNightPopups(page);
  await openFixture(page, 'discussion');

  type View = {
    code: string;
    character: { name: string } | null;
    players: { id: string; name: string }[];
  };
  const read = async (query = '') =>
    (await (await page.request.get(`/api/game${query}`)).json()) as View;
  const table = await read();
  const seat = table.players.find((p) => p.name === 'Player 1')!.id;
  const role = (await read(`?pov=${seat}`)).character!.name;

  await viewAs(page, 'Player 1');
  await openTab(page, 'Notes');
  await page
    .getByRole('tablist', { name: 'Notes' })
    .getByRole('tab', { name: 'My notes' })
    .click();
  await page.getByRole('textbox', { name: 'Personal notes' }).fill(NOTE);
  await openTab(page, 'Messages');
  const box = page.getByRole('textbox', { name: 'Message Storyteller' });
  await box.fill(MESSAGE);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(box).toHaveValue('');

  // An error whose message, and a console line whose text, hold it all.
  const secrets = `${role} ${NOTE} ${MESSAGE}`;
  await page.evaluate((text) => console.log(text), secrets);
  await throwErrors(page, secrets);
  await expectReports(page, reports, 1);
  expect(reports[0].exception.values[0].value).toBeUndefined();

  // The table itself fails to draw, on an address with a query string.
  await breakTable(page);
  await page.goto('/table?seat=query-secret');
  await expect(errorTitle(page)).toBeVisible();
  await expectReports(page, reports, 2);
  expect(reports[1].exception.values[0].type).toBe('TypeError');

  const cookies = await page.context().cookies();
  expect(cookies.length).toBeGreaterThan(0);
  for (const report of reports) {
    expect(report.tags).toEqual({
      path: '/table',
      app: 'browser',
      table: table.code,
      phase: 'discussion',
    });
    for (const part of ['user', 'request', 'breadcrumbs', 'extra'] as const)
      expect(report[part], part).toBeUndefined();
  }
  for (const request of await Promise.all(requests))
    for (const secret of [
      role,
      NOTE,
      MESSAGE,
      'query-secret',
      ...table.players.map((player) => player.id),
      ...cookies.map((cookie) => cookie.value),
    ])
      expect(request.toLowerCase()).not.toContain(secret.toLowerCase());
});

test('a page that keeps failing stops after ten reports', async ({ page }) => {
  const { reports } = await standInForSentry(page);
  const errors = thrownErrors(page);
  await page.goto('/privacy');
  await listening(page);
  await throwErrors(page, 'Again', 11);
  await expect.poll(() => reports.length).toBe(10);
  await throwErrors(page, 'And again');
  await expect.poll(() => errors.at(-1)).toBe('And again 0');
  // What the page itself sends to the same address after that error arrives
  // next, so no report is on its way.
  await page.evaluate(() =>
    fetch('https://sentry.test/after', { method: 'POST', body: '\n\n"after"' }),
  );
  expect(reports.pop()).toBe('after');
  expect(reports).toHaveLength(10);

  // A new page load starts again.
  await page.reload();
  await listening(page);
  await throwErrors(page, 'Again');
  await expect.poll(() => reports.length).toBe(11);
});

test('without an address to send to, an error causes no request', async ({
  page,
}) => {
  // Without the soundtrack, whose playing copy counts as an open request.
  await page.addInitScript(() =>
    localStorage.setItem('fearville-sound-settings', '{"musicMuted":true}'),
  );
  await page.goto('/privacy');
  await expect(
    page.locator('meta[name="fearville-crash-reports"]'),
  ).toHaveCount(0);
  const { origin } = new URL(page.url());
  const requests: string[] = [];
  const errors = thrownErrors(page);
  await page.waitForLoadState('networkidle');
  page.on('request', (request) => {
    // The site's own polling goes on.
    if (!request.url().startsWith(`${origin}/api/`))
      requests.push(request.url());
  });
  await throwErrors(page, 'Unreported');
  await expect.poll(() => errors).toEqual(['Unreported 0']);
  // The first request after the error is one the page is told to make.
  await page.evaluate(() => fetch('/privacy?after'));
  expect(requests).toEqual([`${origin}/privacy?after`]);
});
