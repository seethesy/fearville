// A player's Messages tab: their conversations as letters, the Storyteller
// first and spoken as the Storyteller, then the table's announcements, then
// the Medium's channel for the two players in it. Reading a letter clears its
// count and the bar's; a typed message survives leaving the page and a failed
// send; the writing field, the send button and the newest message stay in
// view above a phone's keyboard. Fixture tables only.
import { expect, test, type Page } from '@playwright/test';
import {
  PHONE,
  boxOf,
  closeNightPopups,
  expectAccessible,
  expectNoSidewaysScroll,
  openFixture,
  openTab,
  skipTutorials,
  viewAs,
} from './support';

const letters = (page: Page) =>
  page.getByRole('navigation', { name: 'Conversations' });
const letter = (page: Page, name: string | RegExp) =>
  letters(page).getByRole('button', { name });
const thread = (page: Page, name: string) =>
  page.getByRole('region', { name, exact: true });
const field = (page: Page) =>
  page.getByRole('textbox', { name: 'Message Storyteller' });
const barCount = (page: Page) =>
  page.locator('.shell-nav .shell-item .message-badge');

/** The Storyteller of a Sandbox table writes, to a seat's name or everyone. */
async function hostWrites(page: Page, to: string, text: string) {
  const game = (await (await page.request.get('/api/game')).json()) as {
    version: number;
    players: { id: string; name: string }[];
  };
  const response = await page.request.post('/api/game', {
    data: {
      action: 'chat',
      to: game.players.find((p) => p.name === to)?.id ?? to,
      text,
      messageId: crypto.randomUUID(),
      version: game.version,
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
}

test.beforeEach(async ({ page }) => {
  await skipTutorials(page);
  await closeNightPopups(page);
});

test.describe('phone', () => {
  test.use({ viewport: PHONE });

  test('letters, their counts, and one conversation with its field above the bar', async ({
    page,
  }) => {
    await openFixture(page, 'discussion');
    await hostWrites(page, 'all', 'Keep your card to yourself.');
    await hostWrites(page, 'Player 3', 'Your answer was false.\nSecond line');
    await viewAs(page, 'Player 3');
    await openTab(page, 'Messages');

    // The Storyteller's letter leads, then the announcements; nothing else.
    const all = letters(page).getByRole('button');
    await expect(all).toHaveCount(2);
    await expect(all.nth(0)).toContainText(/storyteller/i);
    await expect(all.nth(0)).toContainText('Your answer was false.');
    await expect(all.nth(0)).not.toContainText('Second line');
    await expect(all.nth(0).locator('time')).not.toBeEmpty();
    await expect(
      all.nth(0).locator('.storyteller-picture img'),
    ).not.toHaveCount(0);
    await expect(all.nth(1)).toContainText('Announcements');
    await expect(all.nth(1).getByLabel('1 unread')).toBeVisible();
    const before = Number(await barCount(page).textContent());
    await expectAccessible(page, 'messages');

    // Reading clears the letter's count and its share of the bar's.
    await all.nth(1).click();
    const announcements = thread(page, 'Announcements');
    await expect(
      announcements.getByText('Keep your card to yourself.'),
    ).toBeVisible();
    await expect(
      announcements.getByText('Only the Storyteller writes here.'),
    ).toBeVisible();
    await expect(page.getByRole('textbox')).toHaveCount(0);
    await expect(barCount(page)).toHaveText(String(before - 1));
    await page.getByRole('button', { name: 'Back to messages' }).click();
    await expect(letter(page, /Announcements/)).toBeFocused();
    await expect(
      letter(page, /Announcements/).locator('.message-badge'),
    ).toHaveCount(0);

    // The Storyteller's conversation: the newest message in view and the
    // field above the bar.
    await all.nth(0).click();
    await expect(barCount(page)).toHaveCount(0);
    await expect(
      thread(page, 'Storyteller').getByRole('article').last(),
    ).toBeInViewport({ ratio: 1 });
    const bar = await boxOf(page.locator('.shell-nav'));
    const box = await boxOf(page.locator('.composer'));
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y);

    // A typed message is still there after another page.
    await field(page).fill('Which answer?');
    await openTab(page, 'Notes');
    await openTab(page, 'Messages');
    await expect(field(page)).toHaveValue('Which answer?');

    // Near the limit the field says so.
    await expect(page.locator('output')).toHaveCount(0);
    await field(page).fill('x'.repeat(3700));
    await expect(page.getByText('3,700 of 4,000 characters')).toBeVisible();
    await field(page).fill('Which answer?');
    await field(page).press('Enter');
    await expect(field(page)).toHaveValue('');
    await expect(
      thread(page, 'Storyteller').getByRole('article').last(),
    ).toContainText('Which answer?');
    await expectNoSidewaysScroll(page);
  });

  test('a message that fails stays in the field and can be tried again', async ({
    page,
  }) => {
    let refuse = false;
    await page.routeWebSocket(/\/api\/table\/socket/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((message) => {
        const frame = JSON.parse(String(message)) as {
          id?: string;
          command?: { action?: string };
        };
        if (refuse && frame.command?.action === 'chat')
          ws.send(
            JSON.stringify({
              type: 'ack',
              id: frame.id,
              ok: false,
              status: 400,
              error: 'Message was not sent. Try again.',
            }),
          );
        else server.send(message);
      });
      server.onMessage((message) => ws.send(message));
    });
    await openFixture(page, 'discussion');
    await viewAs(page, 'Player 3');
    await openTab(page, 'Messages');
    await letters(page).getByRole('button').first().click();
    refuse = true;
    await field(page).fill('Are you there?');
    await field(page).press('Enter');
    await expect(thread(page, 'Storyteller').getByRole('alert')).toHaveText(
      'Message was not sent. Try again.',
    );
    await expect(field(page)).toHaveValue('Are you there?');
    refuse = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(field(page)).toHaveValue('');
    await expect(thread(page, 'Storyteller').getByRole('alert')).toHaveCount(0);
  });

  test('the Medium’s channel is a letter for its two players only', async ({
    page,
  }) => {
    await openFixture(page, 'night-2-no-rite');
    const game = (await (await page.request.get('/api/game')).json()) as {
      players: { id: string; name: string }[];
    };
    // No fixture holds an open channel: one is laid over two players' views.
    const [medium, chosen, other] = game.players;
    await page.route('**/api/game?*', async (route) => {
      const response = await route.fetch();
      const view = (await response.json()) as Record<string, unknown>;
      const me = view.me;
      if (me === medium.id || me === chosen.id)
        view.channel = {
          id: 'c1',
          with: me === medium.id ? chosen.name : medium.name,
        };
      await route.fulfill({ response, json: view });
    });
    await page.routeWebSocket(/\/api\/table\/socket/, () => {});
    await page.goto('/table');
    for (const [seat, count] of [
      [medium, 3],
      [other, 2],
    ] as const) {
      await viewAs(page, seat.name);
      await openTab(page, 'Messages');
      await expect(letters(page).getByRole('button')).toHaveCount(count);
    }
    await expect(page.getByText(/channel/i)).toHaveCount(0);
  });
});

test.describe('a phone’s keyboard', () => {
  test.use({ viewport: { width: 320, height: 600 }, hasTouch: true });

  test('field, send button and newest message are visible above it', async ({
    page,
  }) => {
    await openFixture(page, 'discussion');
    await viewAs(page, 'Player 3');
    await openTab(page, 'Messages');
    await letters(page).getByRole('button').first().click();
    await field(page).fill('Hello there');
    await field(page).press('Enter');
    await expect(field(page)).toHaveValue('');
    await field(page).click();
    // The keyboard covers the page: only the visual viewport gets smaller.
    await page.evaluate(() => {
      const view = window.visualViewport!;
      Object.defineProperty(view, 'height', { get: () => 320 });
      view.dispatchEvent(new Event('resize'));
    });
    await expect(page.locator('html')).toHaveAttribute('data-writing', '');
    for (const part of [
      field(page),
      page.getByRole('button', { name: 'Send', exact: true }),
      thread(page, 'Storyteller').getByRole('article').last(),
    ])
      await expect
        .poll(async () => {
          const box = await boxOf(part);
          return box.y >= 0 && box.y + box.height <= 320;
        })
        .toBe(true);
    await expectNoSidewaysScroll(page);
  });
});

test('a computer shows the letters and the conversation side by side', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFixture(page, 'discussion');
  await viewAs(page, 'Player 3');
  await openTab(page, 'Messages');
  const list = await boxOf(letters(page));
  const open = await boxOf(thread(page, 'Storyteller'));
  expect(open.x).toBeGreaterThan(list.x + list.width);
  await letter(page, /Announcements/).click();
  await expect(thread(page, 'Announcements')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Back to messages' }),
  ).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});
