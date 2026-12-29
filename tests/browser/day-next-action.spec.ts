// The Storyteller's day page opens with one card naming the next action in
// words, as the page's one primary button. An open vote waits for its players
// and the end of the day asks for a ruling, so there no button is primary.
// Pressing the step does what it says and the card names the following step
// without a reload. A step that cannot be pressed shows disabled with its
// reason. Every other control of the phase stays on the page as a secondary
// action. Phone (390×844) and
// desktop (1440×900), drawn as a real table: no Sandbox point-of-view
// toolbar, with the clock's three buttons in the card.
import {
  expect,
  test,
  type Page,
  type Route,
  type WebSocketRoute,
} from '@playwright/test';
import { PHONE, expectNoSidewaysScroll, skipTutorials } from './support';

const WIDE = { width: 1440, height: 900 };

type View = {
  host?: boolean;
  sandbox?: boolean;
  sandboxHost?: boolean;
  phase?: string;
  remaining?: number;
  controls?: {
    action: string;
    title: string;
    description?: string;
    fields?: unknown[];
    reason?: string;
  }[];
};

// Controls that live on another tab (Messages, Seats and Controls), and the
// clock's, which are three buttons with names of their own.
const ELSEWHERE = [
  'pause',
  'resume',
  'extend',
  'chat',
  'claimSeat',
  'leaveSeat',
  'moveSeat',
  'edit',
  'assignRole',
  'configure',
  'undo',
  'rewind',
  'end',
  'overridePhase',
];

/** Fixture, headline, the step, and whether it is the primary button. */
const DAY = [
  ['discovery', 'Discovery', 'Start discussion', true],
  ['discussion', 'Discussion', 'Open nominations', true],
  ['nomination', 'Nominations', 'End the day', true],
  ['defense', 'Defense', 'Start the vote', true],
  ['voting', 'Execute Player 2?', 'Close the vote', false],
  ['day-review', 'Enough votes', 'Execute Player 2', false],
] as const;

const card = (page: Page) => page.locator('section.next-action');
const step = (page: Page) => card(page).getByRole('button').first();
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

/**
 * Show the Sandbox table as a real one: no point-of-view toolbar, and a
 * paused clock with its three buttons. `table.view` is the last view drawn;
 * `table.offline` drops the socket and refuses new ones; `table.reason`
 * adds a reason to a control, as the server sends one.
 */
async function realTable(page: Page) {
  const table = {
    view: {} as View,
    offline: false,
    reason: undefined as { action: string; text: string } | undefined,
    sockets: [] as WebSocketRoute[],
  };
  const patch = (view: View) => {
    if (!view.host || !Array.isArray(view.controls)) return view;
    view.sandbox = false;
    view.sandboxHost = false;
    if (view.phase !== 'lobby' && view.phase !== 'ended') {
      view.remaining = 75;
      view.controls.push(
        {
          action: 'resume',
          title: 'Resume timer',
          description: '',
          fields: [],
        },
        {
          action: 'extend',
          title: 'Change the time',
          description: '',
          fields: [],
        },
      );
    }
    for (const c of view.controls)
      if (c.action === table.reason?.action) c.reason = table.reason.text;
    table.view = view;
    return view;
  };
  await page.route('**/api/game?*', async (route: Route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const view = (await response.json()) as View;
    await route.fulfill({ response, json: patch(view) });
  });
  await page.routeWebSocket(/\/api\/table\/socket/, (ws: WebSocketRoute) => {
    if (table.offline) return void ws.close();
    table.sockets.push(ws);
    const server = ws.connectToServer();
    ws.onMessage((message) => server.send(message));
    server.onMessage((message) => {
      const frame = JSON.parse(String(message)) as {
        type?: string;
        data?: View;
      };
      if (frame.type === 'view' && frame.data) {
        patch(frame.data);
        return ws.send(JSON.stringify(frame));
      }
      ws.send(message);
    });
  });
  return table;
}

/**
 * Open a Sandbox fixture from an address of this spec's own, so its many
 * opens stay under the staging limit.
 */
async function open(page: Page, fixture: string) {
  const response = await page.request.post('/api/staging', {
    data: { action: 'open', fixture },
    headers: {
      'cf-connecting-ip': `day-card-spec-${Math.random().toString(36).slice(2)}`,
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await page.goto('/table');
}

/**
 * The lowest point on screen a control can sit without scrolling: the top
 * of a phone's tab bar, or the bottom of the window.
 */
async function fold(page: Page) {
  const height = page.viewportSize()!.height;
  const bar = await page.locator('.shell-nav').boundingBox();
  return bar && bar.y > height / 2 ? bar.y : height;
}

for (const [label, size] of [
  ['phone', PHONE],
  ['desktop', WIDE],
] as const)
  test.describe(label, () => {
    test.use({ viewport: size });

    test('every day phase opens on its next action above the fold, with every control still there', async ({
      page,
    }) => {
      await skipTutorials(page);
      const table = await realTable(page);
      for (const [fixture, phase, next, primary] of DAY) {
        await open(page, fixture);
        await expect(heading(page)).toHaveText(phase);
        await expect(step(page)).toHaveAccessibleName(next);
        await expect(step(page)).toBeEnabled();
        await expect(
          page.getByRole('region', { name: 'Sandbox point of view' }),
        ).toHaveCount(0);
        // The end of the day has no clock: it waits for the ruling.
        if (fixture !== 'day-review') {
          await expect(
            card(page).getByRole('button', { name: 'Resume timer, 1:15 left' }),
          ).toBeVisible();
          for (const name of ['15 seconds less', '15 seconds more'])
            await expect(
              card(page).getByRole('button', { name }),
            ).toBeVisible();
        }

        // With the page at its top, the step shows without scrolling, and
        // where it is the primary button the whole card does. (A first
        // visit's tutorial may scroll to its own target, so measure from the
        // top of the page. On a phone an open vote's step stands in a bar
        // that does not scroll.)
        const bottom = await (primary ? card(page) : step(page)).evaluate(
          (el) =>
            el.getBoundingClientRect().bottom +
            (el.closest('.teller-bar') ? 0 : window.scrollY),
        );
        expect(bottom, fixture).toBeLessThanOrEqual(await fold(page));

        // One primary button on the page at most, and it is the step.
        await expect(page.locator('button.primary:visible')).toHaveCount(
          primary ? 1 : 0,
        );
        if (primary) await expect(step(page)).toHaveClass(/\bprimary\b/);

        // Every control the phase offers on this tab is on the page. The
        // vote's rows and its two "Everyone waiting" buttons stand in for
        // those controls' own dialogs.
        const controls = table.view.controls!.filter(
          (c) => ![...ELSEWHERE, 'vote', 'fillVotes'].includes(c.action),
        );
        expect(controls.length, fixture).toBeGreaterThan(1);
        for (const c of controls)
          await expect(
            page.getByRole('button', { name: c.title, exact: true }).first(),
            `${fixture}: ${c.title}`,
          ).toBeVisible();
        await expectNoSidewaysScroll(page);
      }
    });

    test('pressing the next action does its step and the card names the following one, without a reload', async ({
      page,
    }) => {
      await skipTutorials(page);
      await realTable(page);
      await open(page, 'discovery');
      await expect(heading(page)).toHaveText('Discovery');
      await page.evaluate(() => {
        (window as { stayed?: boolean }).stayed = true;
      });
      for (const [phase, next] of [
        ['Discovery', 'Start discussion'],
        ['Discussion', 'Open nominations'],
        ['Nominations', 'End the day'],
        ['End of the day', 'No execution'],
        ['No execution', 'Start night 2'],
      ]) {
        await expect(heading(page)).toHaveText(phase);
        await expect(step(page)).toHaveAccessibleName(next);
        await step(page).click();
      }
      // The day is over: night has no day card.
      await expect(heading(page)).toHaveText('Night 2');
      await expect(card(page)).toHaveCount(0);

      // Defense opens voting; closing it shows the result, which leads back
      // to nominations.
      await open(page, 'defense');
      await page.evaluate(() => {
        (window as { stayed?: boolean }).stayed = true;
      });
      for (const [phase, next] of [
        ['Defense', 'Start the vote'],
        ['Execute Player 2?', 'Close the vote'],
        ['Nominations', 'Back to nominations'],
      ]) {
        await expect(heading(page)).toHaveText(phase);
        await expect(step(page)).toHaveAccessibleName(next);
        await step(page).click();
      }
      await expect(heading(page)).toHaveText('Nominations');
      await expect(step(page)).toHaveAccessibleName('End the day');
      expect(
        await page.evaluate(() => (window as { stayed?: boolean }).stayed),
      ).toBe(true);
    });

    test('a next action that cannot be pressed shows disabled with its reason', async ({
      page,
    }) => {
      await skipTutorials(page);
      const table = await realTable(page);
      // The rules hold the step back: the server's reason shows on the card.
      table.reason = {
        action: 'noExecution',
        text: 'Resolve the Magistrate’s pardon first.',
      };
      await open(page, 'day-review');
      await expect(step(page)).toHaveAccessibleName('Execute Player 2');
      await expect(step(page)).toBeDisabled();
      await expect(step(page)).toHaveAccessibleDescription(
        'Resolve the Magistrate’s pardon first.',
      );
      await expect(card(page)).toContainText(
        'Resolve the Magistrate’s pardon first.',
      );
      await expect(
        card(page).getByRole('button', { name: 'No execution' }),
      ).toBeDisabled();

      // Offline: the step waits for the table to come back.
      table.reason = undefined;
      await open(page, 'discussion');
      await expect(step(page)).toBeEnabled();
      table.offline = true;
      for (const ws of table.sockets.splice(0)) await ws.close();
      await expect(step(page)).toBeDisabled();
      await expect(step(page)).toHaveAccessibleDescription(
        'Reconnecting to the table…',
      );
      table.offline = false;
      await expect(step(page)).toBeEnabled({ timeout: 15_000 });
      await expect(card(page)).not.toContainText('Reconnecting');
    });
  });
