// The few things a served build must do in a real browser: the home page
// loads cleanly, a Storyteller hosts a table, a guest joins it by code, and
// both follow it over the live connection. It runs against staging before a
// commit is promoted to production (deployed.config.ts) and against the local
// Worker with the rest of the suite.
//
// It uses only what a guest or a temporary account can do, with no staging
// fixtures. Text that staff can edit (lib/ui-text/registry.ts) is found by
// its place, never by its words. Everything it creates is removed.
import { writeFileSync } from 'node:fs';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import type { GameView } from '../../lib/game/view.ts';
import {
  assertPausedRefusal,
  newGamesPaused,
} from '../../scripts/deploy-smoke-checks.mjs';
import {
  addSmokeAccounts,
  removeSmokeAccounts,
  smokeAccounts,
} from '../../scripts/smoke-accounts.mjs';
import { d1 } from '../local-d1.mjs';
import { DESKTOP, PHONE, skipTutorials } from './support';

/** Set on staging, where the runner adds and removes the account. */
const deployed = process.env.SMOKE_ACCOUNT_TOKEN;
const local = deployed ? [] : smokeAccounts(1);
const token = deployed ?? local[0].token;
/** One statement on the local test server, with its values written in. */
const localQuery = async (sql: string, params: (string | number)[] = []) => {
  const values = [...params];
  return d1(
    sql.replaceAll('?', () => {
      const value = values.shift()!;
      return typeof value === 'number'
        ? String(value)
        : `'${value.replaceAll("'", "''")}'`;
    }),
  ) as { results: Record<string, never>[] }[];
};

test.beforeAll(() => addSmokeAccounts(localQuery, local));
test.afterAll(async () => {
  if (local.length) await removeSmokeAccounts(localQuery, local);
});

let printed: string[] = [];
test.beforeEach(() => {
  printed = [];
});
test.afterEach(() => {
  const { status, expectedStatus } = test.info();
  if (status !== expectedStatus)
    writeFileSync(test.info().outputPath('console.log'), printed.join('\n'));
});

/** Keeps the page's console and script errors; returns the errors so far. */
function watch(page: Page, who: string) {
  const errors: string[] = [];
  page.on('console', (message) => {
    const { url } = message.location();
    const line = `${message.type()}: ${message.text()} (${url})`;
    printed.push(`${who} ${line}`);
    if (message.type() !== 'error') return;
    // A visitor with no seat is answered 401, which the browser prints.
    if (new URL(url || page.url()).pathname === '/api/session') return;
    errors.push(line);
  });
  page.on('pageerror', (error) => {
    printed.push(`${who} script error: ${error.message}`);
    errors.push(`script error: ${error.message}`);
  });
  return () => errors;
}

/** On the local server each visitor counts against a rate limit of its own. */
async function ownAddress(context: BrowserContext) {
  if (!deployed)
    await context.setExtraHTTPHeaders({
      'cf-connecting-ip': `deployed-smoke-${Math.random().toString(36).slice(2)}`,
    });
}

/**
 * Call before the page opens its table. The returned step waits for the first
 * view over the live connection, then fails every HTTP read and action of the
 * table, so whatever the page shows afterwards came over that connection.
 */
function followLive(page: Page) {
  let view: GameView | undefined;
  page.on('websocket', (socket) => {
    if (new URL(socket.url()).pathname !== '/api/table/socket') return;
    socket.on('framereceived', ({ payload }) => {
      const frame = JSON.parse(String(payload)) as {
        type?: string;
        data?: GameView;
      };
      if (frame.type === 'view') view ??= frame.data;
    });
  });
  return async () => {
    await expect
      .poll(() => view?.code, { message: 'no view over the live connection' })
      .toBeTruthy();
    await page.route(/\/api\/(game|rite)\b/, (route) => route.abort());
    return view!;
  };
}

async function signIn(context: BrowserContext, baseURL: string) {
  await context.addCookies([
    {
      name: 'ct_account',
      value: token,
      url: baseURL,
      httpOnly: true,
      secure: baseURL.startsWith('https:'),
      sameSite: 'Lax',
    },
  ]);
}

/** The Play page's Host a game, the first way to run a table. */
const host = (page: Page) =>
  page
    .getByRole('region', { name: 'Run a table' })
    .getByRole('button')
    .first()
    .click();

test('the home page loads without an error', async ({ page }) => {
  const errors = watch(page, 'visitor');
  await page.goto('/');
  // The form shows once the page's scripts run and the account is read.
  await expect(page.locator('#join-code')).toBeVisible();
  expect(errors()).toEqual([]);
});

test('a Storyteller hosts a table, a guest joins by code and both follow it live', async ({
  page,
  browser,
  request,
  baseURL,
}) => {
  const flags = await (await request.get('/api/flags')).json();
  test.skip(newGamesPaused(flags), 'Maintenance has paused new games.');

  watch(page, 'Storyteller');
  await skipTutorials(page);
  await page.setViewportSize(DESKTOP);
  await ownAddress(page.context());
  await signIn(page.context(), baseURL!);
  const second = await browser.newContext({ viewport: PHONE });
  let open = false;
  try {
    const table = await test.step('The Storyteller hosts a table', async () => {
      const live = followLive(page);
      await page.goto('/');
      await host(page);
      await page.waitForURL('**/table');
      open = true;
      return live();
    });

    const guest = await second.newPage();
    watch(guest, 'guest');
    await skipTutorials(guest);
    await ownAddress(second);
    const seen = await test.step('A guest joins by code', async () => {
      const live = followLive(guest);
      await guest.goto('/?join=' + table.code);
      await expect(guest.locator('#join-code')).toHaveValue(table.code);
      await guest.locator('input[name="name"]').fill('Smoke Guest');
      await guest.getByRole('button', { name: 'Join game' }).click();
      await guest.waitForURL('**/table');
      return live();
    });

    const players = page.getByRole('region', { name: 'Players', exact: true });
    await test.step('Each sees the other over the live connection', async () => {
      expect(seen.hostName).toBe(table.hostName);
      await expect(
        players.getByRole('region', { name: 'No seat yet' }),
      ).toContainText('Smoke Guest');
    });

    await test.step('The guest takes a seat and both see it', async () => {
      await guest
        .getByRole('button', { name: 'Claim seat 1', exact: true })
        .click();
      await expect(
        guest.getByRole('heading', { name: 'Seat 1 · you' }),
      ).toBeVisible();
      await expect(
        players.getByRole('list', { name: 'Seat order' }),
      ).toContainText('Smoke Guest');
    });

    await test.step('The Storyteller closes the table', async () => {
      await page
        .getByRole('button', { name: 'Close lobby for everyone' })
        .click();
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Close lobby' })
        .click();
      await page.waitForURL((url) => url.pathname === '/');
      open = false;
    });
  } finally {
    // In the page, so no failure prints the request's credentials.
    if (open)
      await page
        .evaluate(async () => {
          await fetch('/api/session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'deleteLobby' }),
          });
        })
        .catch(() => undefined);
    await second.close();
  }
});

test('while maintenance pauses new games, hosting a table is refused', async ({
  page,
  request,
  baseURL,
}) => {
  const flags = await (await request.get('/api/flags')).json();
  test.skip(!newGamesPaused(flags), 'New games are open.');

  watch(page, 'Storyteller');
  await skipTutorials(page);
  await signIn(page.context(), baseURL!);
  await page.goto('/');
  const refused = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/session' &&
      response.request().method() === 'POST',
  );
  await host(page);
  const response = await refused;
  assertPausedRefusal(response.status(), await response.json());
  await expect(page.getByRole('alert')).toBeVisible();
});
