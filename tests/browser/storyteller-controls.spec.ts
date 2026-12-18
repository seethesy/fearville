// The Storyteller's Controls tab: a card with Script setup, Night Rite and
// Timers, then a card with Undo last decision, Decision history, Advance
// phase and Announce winners. In the lobby setup opens and the game card is
// disabled; in play setup is locked and the game card works. Undo asks
// first; Decision history lists decisions newest first and reverts to one;
// Timers step by 15 seconds. No line of text sits under any button. Phone
// (390×844) and desktop (1440×900).
import {
  expect,
  test,
  type Page,
  type Route,
  type WebSocketRoute,
} from '@playwright/test';
import {
  PHONE,
  closeNightPopups,
  createLobby,
  expectNoSidewaysScroll,
  openFixture,
  openTab,
  skipTutorials,
} from './support';

const WIDE = { width: 1440, height: 900 };
const SETUP = ['Script setup', 'Night Rite', 'Timers'];
const PLAY = [
  'Undo last decision',
  'Decision history',
  'Advance phase',
  'Announce winners',
];

const controls = (page: Page) =>
  page.getByRole('tabpanel', { name: 'Controls' });
const row = (page: Page, name: string) =>
  controls(page).getByRole('button', { name, exact: true });

/** Both cards in order, each row a button with nothing written under it. */
async function expectCards(page: Page) {
  const cards = controls(page).locator('.control-card');
  await expect(cards).toHaveCount(2);
  expect(
    await cards
      .nth(0)
      .getByRole('button')
      .evaluateAll((all) => all.map((b) => b.getAttribute('aria-label'))),
  ).toEqual(SETUP);
  expect(
    await cards
      .nth(1)
      .getByRole('button')
      .evaluateAll((all) => all.map((b) => b.getAttribute('aria-label'))),
  ).toEqual(PLAY);
  // No explanation under a button and no separate history card.
  await expect(controls(page).locator('p')).toHaveCount(0);
  await expect(controls(page).getByRole('heading')).toHaveCount(0);
  await expect(controls(page).locator('.control-row')).toHaveCount(7);
  for (const button of await controls(page).locator('.control-row').all()) {
    const box = (await button.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await expectNoSidewaysScroll(page);
}

/** A player's row on the in-play Seats tab. */
const seatRow = (page: Page, name: string) =>
  page
    .getByRole('tabpanel', { name: 'Seats' })
    .locator('tbody tr, .seat-item')
    .filter({ has: page.getByText(name, { exact: true }) });
// A phone row lists statuses only when there are some, so read the row.
const statusOf = seatRow;

/** Mark a player Protected in Edit seat: one decision, "Edit <name>". */
async function protect(page: Page, name: string) {
  await openTab(page, 'Seats');
  const head = seatRow(page, name).locator('.seat-item-head');
  if (
    (await head.count()) &&
    (await head.getAttribute('aria-expanded')) !== 'true'
  )
    await head.click();
  const button = seatRow(page, name).getByRole('button', {
    name: /^Edit seat \d+ · /,
  });
  const title = (await button.getAttribute('aria-label'))!;
  await button.click();
  const dialog = page.getByRole('dialog', { name: title });
  await dialog
    .getByRole('checkbox', { name: 'Protected', exact: true })
    .check();
  await dialog.getByRole('button', { name: title, exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(statusOf(page, name)).toContainText('Protected');
}

/** The first decision in Decision history, then the dialog closes. */
async function latestDecision(page: Page) {
  await row(page, 'Decision history').click();
  const dialog = page.getByRole('dialog', { name: 'Decision history' });
  const first = dialog.locator('.decision-row .decision-text').first();
  await expect(first).toBeVisible();
  const text = (await first.textContent()) ?? '';
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  return text;
}

/**
 * Give the Sandbox table the timers a real table has: rewrite each view the
 * page receives so the setup control carries its timer fields. Returns the
 * commands the page sends over the socket.
 */
async function withTimers(page: Page) {
  const sent: Record<string, unknown>[] = [];
  const timers = {
    nightChoice: '1:00',
    discovery: '3:00',
    discussion: '2:00',
    nomination: '1:00',
    defense: '1:00',
    voting: '0:15',
  };
  const patch = (view: Record<string, unknown>) => {
    if (!view.host || !Array.isArray(view.controls)) return view;
    view.sandbox = false;
    for (const c of view.controls as {
      action: string;
      fields: { key: string }[];
    }[])
      if (c.action === 'configure')
        c.fields = [
          ...Object.entries(timers).map(([key, value]) => ({
            key,
            label:
              key === 'nightChoice'
                ? 'Night choices'
                : key[0].toUpperCase() + key.slice(1),
            type: 'text',
            value,
            required: true,
          })),
          ...c.fields,
        ];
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
    ws.onMessage((message) => {
      const frame = JSON.parse(String(message)) as {
        type?: string;
        command?: Record<string, unknown>;
      };
      if (frame.type === 'action' && frame.command) sent.push(frame.command);
      server.send(message);
    });
    server.onMessage((message) => {
      const frame = JSON.parse(String(message)) as {
        type?: string;
        data?: Record<string, unknown>;
      };
      if (frame.type === 'view' && frame.data) {
        patch(frame.data);
        ws.send(JSON.stringify(frame));
        return;
      }
      ws.send(message);
    });
  });
  return sent;
}

for (const [label, size] of [
  ['phone', PHONE],
  ['desktop', WIDE],
] as const)
  test.describe(label, () => {
    test.use({ viewport: size });

    test('in the lobby setup opens its steps and the game card is disabled', async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'lobby');
      await openTab(page, 'Controls');
      await expectCards(page);
      for (const name of PLAY) {
        await expect(row(page, name)).toBeDisabled();
        await expect(row(page, name)).toContainText('Once the game starts');
      }
      await expect(row(page, 'Night Rite')).toContainText('On');
      // A Sandbox runs no timers.
      await expect(row(page, 'Timers')).toBeDisabled();
      await expect(row(page, 'Timers')).toContainText('Off in a Sandbox');

      // Script setup and Night Rite open their steps of the Setup tab.
      const setup = page.getByRole('tab', { name: /^Setup\b/ });
      const step = (name: string) =>
        page
          .getByRole('navigation', { name: 'Setup steps' })
          .getByRole('button', { name: new RegExp(`^${name},`) });
      await row(page, 'Script setup').click();
      await expect(setup.first()).toHaveAttribute('aria-selected', 'true');
      await expect(step('Setup')).toHaveAttribute('aria-current', 'step');
      await openTab(page, 'Controls');
      await row(page, 'Night Rite').click();
      await expect(setup.first()).toHaveAttribute('aria-selected', 'true');
      await expect(step('Night Rite')).toHaveAttribute('aria-current', 'step');
      await expect(
        page.getByRole('heading', { name: 'Night vigil setup' }),
      ).toBeVisible();
    });

    test('in play Undo asks first and Decision history reverts to a decision', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'discussion');
      await openTab(page, 'Controls');
      await expectCards(page);
      for (const name of ['Script setup', 'Night Rite']) {
        await expect(row(page, name)).toBeDisabled();
        await expect(row(page, name)).toContainText('Set in the lobby');
      }
      for (const name of PLAY) await expect(row(page, name)).toBeEnabled();

      // Three fresh decisions: Player 1, 2 and 3 marked Protected.
      for (const n of [1, 2, 3]) await protect(page, `Player ${n}`);
      await openTab(page, 'Controls');

      // Undo does nothing until confirmed: Cancel leaves the game as it was.
      expect(await latestDecision(page)).toBe('Edit Player 3');
      await row(page, 'Undo last decision').click();
      const ask = page.getByRole('alertdialog', {
        name: 'Undo last decision?',
      });
      await expect(ask).toContainText('Edit Player 3');
      await ask.getByRole('button', { name: 'Cancel' }).click();
      await expect(ask).toBeHidden();
      expect(await latestDecision(page)).toBe('Edit Player 3');

      // Decision history: newest first; reverting to Player 2's edit restores
      // the game from before it, so Players 2 and 3 lose Protected.
      await row(page, 'Decision history').click();
      const history = page.getByRole('dialog', { name: 'Decision history' });
      const texts = history.locator('.decision-row .decision-text');
      expect((await texts.allTextContents()).slice(0, 3)).toEqual([
        'Edit Player 3',
        'Edit Player 2',
        'Edit Player 1',
      ]);
      const times = await history
        .locator('.decision-row time')
        .allTextContents();
      expect([...times].sort().reverse()).toEqual(times);
      await history
        .getByRole('button', {
          name: 'Revert to this decision: Edit Player 2',
        })
        .click();
      const revert = page.getByRole('dialog', {
        name: 'Revert to this decision',
      });
      await revert
        .getByRole('button', { name: 'Revert to this decision', exact: true })
        .click();
      await expect(revert).toBeHidden();
      await expect
        .poll(() => latestDecision(page), { timeout: 10_000 })
        .toBe('Edit Player 1');
      await openTab(page, 'Seats');
      await expect(statusOf(page, 'Player 1')).toContainText('Protected');
      await expect(statusOf(page, 'Player 2')).not.toContainText('Protected');
      await expect(statusOf(page, 'Player 3')).not.toContainText('Protected');

      // Confirmed, Undo takes back Player 1's edit.
      await openTab(page, 'Controls');
      await row(page, 'Undo last decision').click();
      await ask.getByRole('button', { name: 'Undo', exact: true }).click();
      await expect(ask).toBeHidden();
      await openTab(page, 'Seats');
      await expect(statusOf(page, 'Player 1')).not.toContainText('Protected');
      await openTab(page, 'Controls');

      // Advance phase and Announce winners open their dialogs.
      for (const name of ['Advance phase', 'Announce winners']) {
        await row(page, name).click();
        const dialog = page.getByRole('dialog', { name });
        await expect(
          dialog.getByRole('button', { name, exact: true }),
        ).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
      }
    });

    test('in play Timers step by 15 seconds and never below the minimum', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      const sent = await withTimers(page);
      await openFixture(page, 'discussion');
      await openTab(page, 'Controls');
      await expect(row(page, 'Timers')).toBeEnabled();
      await row(page, 'Timers').click();
      const dialog = page.getByRole('dialog', { name: 'Timers' });
      const timer = (name: string) =>
        dialog.getByRole('group', { name, exact: true });
      const value = (name: string) => timer(name).locator('output');
      await expect(value('Discussion')).toHaveText('2:00');
      await timer('Discussion')
        .getByRole('button', { name: 'More time for Discussion' })
        .click();
      await expect(value('Discussion')).toHaveText('2:15');
      for (let i = 0; i < 3; i++)
        await timer('Discussion')
          .getByRole('button', { name: 'Less time for Discussion' })
          .click();
      await expect(value('Discussion')).toHaveText('1:30');
      // 0:15 steps down to the 5-second minimum and no further.
      const less = timer('Voting').getByRole('button', {
        name: 'Less time for Voting',
      });
      await less.click();
      await expect(value('Voting')).toHaveText('0:05');
      await expect(less).toBeDisabled();
      for (const button of await dialog.locator('.timer-step').all()) {
        const box = (await button.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
      }

      await dialog.getByRole('button', { name: 'Save timers' }).click();
      await expect
        .poll(() => sent.find((c) => c.action === 'configure'))
        .toMatchObject({
          discussion: 90,
          voting: 5,
          discovery: 180,
          nightChoice: 60,
        });
      await expect(dialog).toBeHidden();
      await expectNoSidewaysScroll(page);
    });
  });

test('a real table keeps a timer saved in the lobby', async ({ page }) => {
  test.setTimeout(90_000);
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  await createLobby(page, 'Timer Storyteller');
  await page.goto('/table');
  await openTab(page, 'Controls');
  await expect(row(page, 'Timers')).toBeEnabled();
  await row(page, 'Timers').click();
  const dialog = page.getByRole('dialog', { name: 'Timers' });
  await dialog
    .getByRole('button', { name: 'More time for Discussion' })
    .click();
  await dialog.getByRole('button', { name: 'Save timers' }).click();
  await expect(dialog).toBeHidden();
  // The saved length comes back from the server without a reload.
  await row(page, 'Timers').click();
  await expect(
    dialog.getByRole('group', { name: 'Discussion' }).locator('output'),
  ).toHaveText('2:15');
});
