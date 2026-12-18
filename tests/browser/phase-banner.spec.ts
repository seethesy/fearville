// The phase banner: one title band, the same for the Storyteller and players,
// with the table code (in the lobby the Storyteller's seated count beside
// it), the day, the phase as the headline, the table's facts
// and, only while a timer runs or is paused, a clock ring. On a phone it
// leaves the screen to the phase: the top row and the banner together take
// at most a fifth of a 390×844 screen.
import {
  expect,
  test,
  type Page,
  type Route,
  type WebSocketRoute,
} from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  closeNightPopups,
  skipTutorials,
  viewAs,
} from './support';

const banner = (page: Page) => page.locator('.phase-banner');
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const ring = (page: Page) => page.getByRole('timer');
const code = (page: Page) =>
  page.getByRole('button', { name: /^Copy table code [A-Z0-9]{6}$/ });

/**
 * Open a Sandbox fixture from an address of this spec's own, so a walk
 * through every phase stays under the staging limit of 30 opens a minute.
 */
async function open(page: Page, fixture: string) {
  const response = await page.request.post('/api/staging', {
    data: { action: 'open', fixture },
    headers: {
      'cf-connecting-ip': `banner-spec-${Math.random().toString(36).slice(2)}`,
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await page.goto('/table');
  await expect(heading(page)).toBeVisible();
}

/**
 * The banner's bottom edge, in px from the top of the screen, as a real
 * table shows it: without the Sandbox's point-of-view toolbar above it.
 */
async function bannerBottom(page: Page) {
  return page.evaluate(() => {
    window.scrollTo(0, 0);
    const toolbar = document.querySelector<HTMLElement>('.sandbox-toolbar');
    toolbar?.style.setProperty('display', 'none');
    const bottom = document
      .querySelector('.phase-banner')!
      .getBoundingClientRect().bottom;
    toolbar?.style.removeProperty('display');
    return bottom;
  });
}

const PHASES = [
  ['lobby', 'Lobby', null],
  ['night-1', 'Night 1', null],
  ['discovery', 'Discovery', 'Day 1'],
  ['discussion', 'Discussion', 'Day 1'],
  ['nomination', 'Nominations', 'Day 1'],
  ['defense', 'Defense', 'Day 1'],
  ['voting', 'Voting', 'Day 1'],
  ['day-review', 'Execution review', 'Day 1'],
] as const;

test.describe('phone', () => {
  test.use({ viewport: PHONE });

  test('in every phase the banner is the same for the Storyteller and a player and takes at most a fifth of the screen', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await skipTutorials(page);
    await closeNightPopups(page);
    const limit = PHONE.height * 0.2;
    for (const [fixture, title, day] of PHASES) {
      await open(page, fixture);
      await expect(heading(page)).toHaveText(title);
      if (day) await expect(banner(page)).toContainText(day);
      await expect(code(page)).toBeVisible();
      // Sandbox tables run no timers: no ring and nothing in its place.
      await expect(ring(page)).toHaveCount(0);
      // In the lobby the Storyteller's banner adds the seated count, which
      // opens the players list; the rest reads the same for everyone.
      const seated = banner(page).locator('.phase-seated');
      await expect(seated).toHaveCount(fixture === 'lobby' ? 1 : 0);
      const storyteller = (await banner(page).innerText()).replace(
        /\n\d+( of \d+)? seated(?=\n)/,
        '',
      );
      expect(storyteller).not.toMatch(/(^|\s)0(\s|$)/);
      expect(await bannerBottom(page), `${fixture}, Storyteller`).toBeLessThan(
        limit,
      );

      await viewAs(page, 'Player 3');
      await expect(heading(page)).toHaveText(title);
      await expect(seated).toHaveCount(0);
      await expect.poll(() => banner(page).innerText()).toBe(storyteller);
      expect(await bannerBottom(page), `${fixture}, player`).toBeLessThan(
        limit,
      );
    }
  });
});

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('the code, the headline and the facts read in order, and the facts open the role counts', async ({
      page,
    }) => {
      await skipTutorials(page);
      await open(page, 'discussion');
      const chip = code(page);
      const facts = banner(page).locator('summary');
      await expect(facts).toHaveText(
        /^Horrors of Fearville( Plus)? · \d+ players · \d+ alive$/,
      );

      // Keyboard focus moves from the code to the facts, as the eye does.
      await chip.focus();
      await page.keyboard.press('Tab');
      await expect(facts).toBeFocused();
      const [chipBox, titleBox, factsBox] = await Promise.all([
        chip.boundingBox(),
        heading(page).boundingBox(),
        facts.boundingBox(),
      ]);
      expect(chipBox!.y).toBeLessThan(titleBox!.y);
      expect(titleBox!.y).toBeLessThan(factsBox!.y);

      // The role counts open under the facts, at a readable size.
      const setup = banner(page).locator('.phase-setup');
      await expect(setup).toBeHidden();
      await page.keyboard.press('Enter');
      await expect(setup).toBeVisible();
      await expect(setup).toHaveText(/^(Standard|Custom) setup: \d+ Villager/);
      const size = await setup.evaluate((el) =>
        parseFloat(getComputedStyle(el).fontSize),
      );
      expect(size).toBeGreaterThanOrEqual(12);
    });

    test('a running timer shows a ring with the time left, a paused one says so, and the Storyteller keeps the timer controls', async ({
      page,
    }) => {
      await skipTutorials(page);
      const timer = { deadline: 95, remaining: 95 };
      await withTimer(page, () => timer);
      await open(page, 'discussion');
      await expect(ring(page)).toBeVisible();
      await expect(ring(page)).toHaveText(/^1:3\d$/);
      await expect(ring(page)).toHaveAttribute('aria-label', /^Time left: /);
      await expect(banner(page)).not.toContainText('Paused');
      // The ring stands left of the headline.
      const [ringBox, titleBox] = await Promise.all([
        ring(page).boundingBox(),
        heading(page).boundingBox(),
      ]);
      expect(ringBox!.x + ringBox!.width).toBeLessThanOrEqual(titleBox!.x);
      await expect(
        page.getByRole('button', { name: 'Pause timer' }),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Add time' }),
      ).toBeVisible();
      if (viewport === PHONE)
        expect(await bannerBottom(page)).toBeLessThan(PHONE.height * 0.2);

      timer.deadline = 0;
      timer.remaining = 42;
      await page.reload();
      await expect(ring(page)).toHaveText('0:42');
      await expect(banner(page)).toContainText('Paused');
      await expect(ring(page)).toHaveAttribute('aria-label', 'Paused: 0:42');
      // Stop rewriting views before the page closes: a poll still in flight
      // would otherwise read a response that closing the page disposed.
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    });
  });

/**
 * Give the table a timer the Sandbox never runs: rewrite each view the page
 * receives, by the socket or by the polling fallback, so its phase clock
 * has `deadline` seconds left (0 for none) or `remaining` seconds kept while
 * paused, out of two minutes. The Storyteller's view gains the timer
 * controls a timed phase has.
 */
async function withTimer(
  page: Page,
  timer: () => { deadline: number; remaining: number },
) {
  const patch = (view: Record<string, unknown>) => {
    const { deadline, remaining } = timer();
    const now = Number(view.serverNow) || Date.now();
    view.deadline = deadline ? now + deadline * 1000 : null;
    view.remaining = remaining;
    view.timerLength = 120;
    if (view.host && Array.isArray(view.controls)) {
      const token = { key: 'phaseToken', label: '', type: 'hidden', value: '' };
      view.controls = [
        ...view.controls,
        deadline
          ? {
              action: 'pause',
              title: 'Pause timer',
              description: 'Pause for everyone.',
              fields: [token],
            }
          : {
              action: 'resume',
              title: 'Resume timer',
              description: 'Continue the shared countdown.',
              fields: [token],
            },
        {
          action: 'extend',
          title: 'Add time',
          description: 'Extend this timer.',
          fields: [token],
        },
      ];
    }
    return view;
  };
  await page.route('**/api/game?*', async (route: Route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const view = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: patch(view) });
  });
  await page.routeWebSocket(/\/api\/table\/socket/, (ws: WebSocketRoute) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => server.send(message));
    server.onMessage((message) => {
      const frame = JSON.parse(String(message)) as {
        type?: string;
        data?: Record<string, unknown>;
        serverNow?: number;
      };
      if (frame.type === 'view' && frame.data) {
        frame.data.serverNow ??= frame.serverNow;
        patch(frame.data);
        ws.send(JSON.stringify(frame));
        return;
      }
      ws.send(message);
    });
  });
}
