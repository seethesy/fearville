// The app's pages change without a new document (lib/page-change.ts), so what
// plays goes on playing: the address, Back, Forward, scroll, focus and the
// one knock are as a new document would have them, the newest press wins, a
// table left behind keeps nothing open, and a change that cannot happen in
// place loads the page in full, once.
import { expect, test, type Page, type Route } from '@playwright/test';
import { CHANGE_LIMIT } from '../../lib/page-change.ts';
import {
  closeNightPopups,
  controlTime,
  openFixture,
  passTime,
  skipTutorials,
} from './support';
import { ownRateLimit, playButton } from './puzzles';

const TABS = [
  { name: 'Play', path: '/', title: 'Play' },
  { name: 'Puzzles', path: '/puzzles', title: 'Puzzle Room' },
  { name: 'Social', path: '/friends', title: '' },
  { name: 'Rules', path: '/rules', title: 'Know the town.' },
  { name: 'Profile', path: '/account', title: 'Profile' },
] as const;

const link = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name });

type Marked = { kept?: string; sounds?: string[] };

/** Signed in at `path`, with a mark on `window` that only a new document
    clears, and a list of the sounds asked for. */
async function open(page: Page, path: string) {
  await controlTime(page);
  await skipTutorials(page);
  await ownRateLimit(page);
  await signIn(page);
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await mark(page);
}
async function signIn(page: Page) {
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
    headers: {
      'cf-connecting-ip': `page-changes-${Math.random().toString(36).slice(2)}`,
    },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
}
async function mark(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as Marked;
    w.kept = 'yes';
    w.sounds = [];
    window.addEventListener('fearville:sound', (event) => {
      w.sounds!.push((event as CustomEvent<{ event: string }>).detail.event);
    });
  });
}
const kept = (page: Page) =>
  page.evaluate(() => (window as unknown as Marked).kept === 'yes');
const knocks = (page: Page) =>
  page.evaluate(
    () =>
      ((window as unknown as Marked).sounds ?? []).filter(
        (sound) => sound === 'page.change',
      ).length,
  );

async function expectTab(page: Page, tab: (typeof TABS)[number]) {
  await expect(page).toHaveURL((url) => url.pathname === tab.path);
  await expect(link(page, tab.name)).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  if (tab.title)
    await expect(
      page.getByRole('heading', { level: 1, name: tab.title }),
    ).toBeVisible();
}

/** The router's requests for a page's content. */
const pageContent = (url: URL) => url.searchParams.has('_rsc');

/** Counts the documents loaded from now on. */
function documents(page: Page) {
  const loads: string[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame())
      loads.push(new URL(request.url()).pathname);
  });
  return loads;
}

test('every main tab opens in the same document, and Back and Forward show the right page', async ({
  page,
}) => {
  await open(page, '/');
  const loads = documents(page);
  for (const [i, tab] of TABS.slice(1).entries()) {
    // Past the knock's minimum gap (lib/sound/events.ts).
    await passTime(page, 150);
    await link(page, tab.name).click();
    await expectTab(page, tab);
    // As in a new document: the top of the page, the heading and one knock.
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(await knocks(page), tab.name).toBe(i + 1);
  }
  for (const tab of TABS.slice(0, -1).toReversed()) {
    await page.goBack();
    await expectTab(page, tab);
  }
  for (const tab of TABS.slice(1)) {
    await page.goForward();
    await expectTab(page, tab);
  }
  // A step through history is silent.
  expect(await knocks(page)).toBe(TABS.length - 1);
  expect(await kept(page)).toBe(true);
  expect(loads).toEqual([]);

  // Reload opens the page at its own address, without the opening animation.
  await page.reload();
  await expectTab(page, TABS[4]);
  expect(await kept(page)).toBe(false);
});

test('Back returns to the place the reader had scrolled to', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/rules');
  await page.evaluate(() => window.scrollTo(0, 900));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(900);
  await link(page, 'Puzzles').click();
  await expectTab(page, TABS[1]);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.goBack();
  await expectTab(page, TABS[3]);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(900);
  expect(await kept(page)).toBe(true);
});

test('twenty changes, some before the last one finished, end on the last tab pressed', async ({
  page,
}) => {
  await open(page, '/');
  const loads = documents(page);
  // Answers come late and out of order.
  let answers = 0,
    pending = 0;
  await page.route(pageContent, async (route) => {
    const wait = [180, 20, 90, 0][answers++ % 4];
    pending++;
    await new Promise((resolve) => setTimeout(resolve, wait));
    await route.continue().catch(() => {});
    pending--;
  });
  let last: (typeof TABS)[number] = TABS[0];
  for (let i = 0; i < 20; i++) {
    const before = last;
    last = TABS[(i * 3 + 1) % TABS.length];
    // The page can change between finding the link and pressing it, so press
    // where the link is, as a hand does.
    const place = () => link(page, last.name).boundingBox();
    let box = await place();
    while (!box) box = await place();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    // In threes: the second is held down while the first one's page opens
    // under it, and the third is pressed before the second one's page opens.
    if (i % 3 === 1) await expectTab(page, before);
    await page.mouse.up();
    if (i % 3 === 2) await expectTab(page, last);
  }
  await expectTab(page, last);
  // Neither a late answer nor the time limit moves it on.
  await expect.poll(() => pending).toBe(0);
  await passTime(page, CHANGE_LIMIT);
  await expectTab(page, last);
  expect(await kept(page)).toBe(true);
  expect(loads).toEqual([]);
});

test('an answer that arrives after another tab was pressed does not move the viewer', async ({
  page,
}) => {
  await open(page, '/puzzles');
  const loads = documents(page);
  // The puzzle arrives while Rules is still on its way.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(pageContent, async (route) => {
    await held;
    await route.continue().catch(() => {});
  });
  let answerPuzzle = () => {};
  const answered = new Promise<void>((resolve) => (answerPuzzle = resolve));
  await page.route('**/api/puzzles/attempts', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await answered;
    await route.continue();
  });
  const asked = page.waitForRequest(
    (r) => r.url().endsWith('/api/puzzles/attempts') && r.method() === 'POST',
  );
  await playButton(page).click();
  await asked;
  await link(page, 'Rules').click();
  const answer = page.waitForResponse(
    (r) =>
      r.url().endsWith('/api/puzzles/attempts') &&
      r.request().method() === 'POST',
  );
  answerPuzzle();
  await (await answer).finished();
  release();
  await expectTab(page, TABS[3]);

  // A new table's answer comes once another page is open.
  await link(page, 'Play').click();
  await expectTab(page, TABS[0]);
  let answerTable = () => {};
  const made = new Promise<void>((resolve) => (answerTable = resolve));
  await page.route('**/api/session', async (route) => {
    await made;
    await route.fulfill({ json: {} });
  });
  await page.getByRole('button', { name: 'Sandbox' }).click();
  await page.getByRole('button', { name: 'Open the sandbox' }).click();
  await link(page, 'Rules').click();
  await expectTab(page, TABS[3]);
  answerTable();
  await passTime(page, CHANGE_LIMIT);
  await expectTab(page, TABS[3]);
  expect(await kept(page)).toBe(true);
  expect(loads).toEqual([]);
});

test('leaving a table by a tab closes its socket and keeps nothing of it', async ({
  page,
}) => {
  await controlTime(page);
  await skipTutorials(page);
  await closeNightPopups(page);
  await signIn(page);
  await openFixture(page, 'discussion');
  const tabs = page.getByRole('tablist', { name: 'Game navigation' });
  await expect(tabs).toBeVisible();

  // Into the table from Play, in place.
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expectTab(page, TABS[0]);
  await mark(page);
  const socket = page.waitForEvent('websocket');
  await page.getByRole('button', { name: 'Rejoin' }).first().click();
  await expect(tabs).toBeVisible();
  const table = await socket;
  const read = (await (await page.request.get('/api/game')).json()) as {
    code: string;
    players: { name: string }[];
  };
  const own = [read.code, ...read.players.map((player) => player.name)];
  await expect(page.locator('body')).toContainText(own[1]);

  const asked: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (/^\/api\/(game|table)/.test(pathname)) asked.push(pathname);
  });
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expectTab(page, TABS[0]);
  await expect.poll(() => table.isClosed()).toBe(true);
  // Play itself names the table to return to; Rules names none.
  await link(page, 'Rules').click();
  await expectTab(page, TABS[3]);
  asked.length = 0;
  // Longer than the table's own timers and its fallback poll.
  await passTime(page, 10_000);
  expect(asked).toEqual([]);
  const held = await page.evaluate(
    () =>
      document.documentElement.outerHTML + JSON.stringify(window.history.state),
  );
  expect(own.filter((text) => held.includes(text))).toEqual([]);
  expect(await kept(page)).toBe(true);

  // Back opens the table again, on a socket of its own.
  const again = page.waitForEvent('websocket');
  await page.goBack();
  await page.goBack();
  await expect(tabs).toBeVisible();
  expect((await again).isClosed()).toBe(false);
  expect(await kept(page)).toBe(true);
});

test('a page opens at the address its link names, also from itself', async ({
  page,
}) => {
  const puzzle = '/puzzles?pattern=board&level=2&seed=' + crypto.randomUUID();
  await open(page, puzzle);
  await expect(page.getByRole('button', { name: /^Pause/ })).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Escape Fearville' }),
  ).toBeVisible();
  // Puzzles, from a puzzle in play, is the choosing screen.
  await link(page, 'Puzzles').click();
  await expectTab(page, TABS[1]);
  await expect(page).toHaveURL(/\/puzzles$/);
  await page.goBack();
  await expect(page).toHaveURL(puzzle);
  // Back can restore the attempt after the server has paused it on leave.
  const resume = page.getByRole('button', { name: 'Resume', exact: true });
  await expect(
    resume.or(page.getByRole('button', { name: /^Pause/ })),
  ).toBeVisible();
  if (await resume.isVisible()) await resume.click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Escape Fearville' }),
  ).toBeVisible();

  // The account's sections are part of its address.
  await link(page, 'Profile').click();
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page).toHaveURL(/tab=history$/);
  await link(page, 'Profile').click();
  await expect(page).toHaveURL(/\/account$/);
  const games = page.getByRole('heading', { name: 'Games' });
  await expect(games).toHaveCount(0);
  await page.goBack();
  await expect(games).toBeVisible();
  expect(await kept(page)).toBe(true);
});

test('new tabs, links to a section and pages outside the app stay the browser’s', async ({
  page,
  context,
}) => {
  await open(page, '/rules');
  const opened = context.waitForEvent('page');
  await link(page, 'Puzzles').click({ modifiers: ['ControlOrMeta'] });
  const tab = await opened;
  await expect(tab).toHaveURL(/\/puzzles$/);
  await tab.close();
  await expect(page).toHaveURL(/\/rules$/);

  await page.locator('.skip-link').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/rules#main-content$/);
  await link(page, 'Social').click();
  await expectTab(page, TABS[2]);
  await page.goBack();
  await expectTab(page, TABS[3]);
  await page.goBack();
  await expect(page).toHaveURL(/\/rules$/);
  expect(await kept(page)).toBe(true);

  await page.evaluate(() => {
    const staging = document.createElement('a');
    staging.href = '/staging';
    staging.textContent = 'Review states';
    document.querySelector('main')!.appendChild(staging);
  });
  await page.getByRole('link', { name: 'Review states' }).click();
  await expect(page).toHaveURL(/\/staging$/);
  expect(await kept(page)).toBe(false);
});

test.describe('a change that cannot happen in place loads the page in full, once', () => {
  const cases: {
    name: string;
    answer: (route: Route) => unknown;
    /** Nothing comes back, so the time limit ends the wait. */
    silent?: boolean;
  }[] = [
    { name: 'no answer', answer: () => {}, silent: true },
    { name: 'a failed request', answer: (route) => route.abort() },
    {
      name: 'an error',
      answer: (route) => route.fulfill({ status: 500, body: 'error' }),
    },
    {
      name: 'a newer release',
      answer: async (route) => {
        const response = await route.fetch();
        await route.fulfill({
          response,
          headers: {
            ...response.headers(),
            'x-vinext-rsc-compatibility-id': 'a-newer-build',
          },
        });
      },
    },
  ];
  for (const { name, answer, silent } of cases)
    test(name, async ({ page }) => {
      await open(page, '/rules');
      const loads = documents(page);
      await page.route(pageContent, answer);
      await link(page, 'Profile').click();
      if (silent) {
        await passTime(page, CHANGE_LIMIT - 1000);
        expect(loads).toEqual([]);
        await passTime(page, 1000);
      }
      await expect.poll(() => loads.length).toBe(1);
      await expectTab(page, TABS[4]);
      expect(await kept(page)).toBe(false);
      await passTime(page, CHANGE_LIMIT);
      expect(loads).toEqual(['/account']);

      // From the new document pages change in place again.
      await page.unroute(pageContent);
      await mark(page);
      await link(page, 'Puzzles').click();
      await expectTab(page, TABS[1]);
      expect(await kept(page)).toBe(true);
    });

  test('a missing file of an older build', async ({ page }) => {
    await open(page, '/rules');
    const loads = documents(page);
    // Every file the next page needs is gone, until a document loads.
    await page.route(/\/_next\/static\/.*\.js$/, (route) =>
      loads.length
        ? route.continue()
        : route.fulfill({ status: 404, body: '' }),
    );
    await link(page, 'Profile').click();
    await expect.poll(() => loads.length).toBe(1);
    await expectTab(page, TABS[4]);
    expect(loads).toEqual(['/account']);
  });
});
