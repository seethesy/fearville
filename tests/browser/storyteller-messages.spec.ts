// The Storyteller's Messages tab opens on a list of conversations: each
// with its player, the last message's first line and an unread count,
// unread first. A phone shows the list or one thread with Back (returning
// to the same place in the list); a PC shows both side by side. A message
// arriving moves its conversation up without a reload; opening it marks it
// read, and tells the player so. A player's side is messages.spec.ts.
// Phone (390×844) and desktop (1440×900).
import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
  type WebSocketRoute,
} from '@playwright/test';
import {
  PHONE,
  closeNightPopups,
  expectNoSidewaysScroll,
  openFixture,
  openTab,
  skipTutorials,
  viewAs,
} from './support';

const WIDE = { width: 1440, height: 900 };

const list = (page: Page) =>
  page.getByRole('navigation', { name: 'Conversations' });
const rows = (page: Page) => list(page).locator('.letter');
const rowOf = (page: Page, name: string) =>
  rows(page).filter({ has: page.getByText(name, { exact: true }) });
const thread = (page: Page, name: string) =>
  page
    .getByRole('tabpanel', { name: 'Messages' })
    .getByRole('region', { name, exact: true });
const tabBadge = (page: Page) =>
  page.locator('.shell-nav .shell-item .message-badge');

/**
 * A second page of the same Sandbox table, viewing as a player, sends the
 * Storyteller a message.
 */
async function playerSends(
  browser: Browser,
  host: Page,
  name: string,
  text: string,
) {
  const page = await host.context().newPage();
  await page.setViewportSize(WIDE);
  await skipTutorials(page);
  await closeNightPopups(page);
  await page.goto('/table');
  await viewAs(page, name);
  await openTab(page, 'Messages');
  const box = page.getByRole('textbox', { name: 'Message Storyteller' });
  await box.fill(text);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(box).toHaveValue('');
  await page.close();
}

/**
 * Pass the page's socket through, refusing its chat messages while
 * `refuse.on` is set, as the server refuses a message it cannot send.
 */
async function refuseChats(page: Page) {
  const refuse = { on: false };
  await page.routeWebSocket(/\/api\/table\/socket/, (ws: WebSocketRoute) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      const frame = JSON.parse(String(message)) as {
        type?: string;
        id?: string;
        command?: { action?: string };
      };
      if (
        refuse.on &&
        frame.type === 'action' &&
        frame.command?.action === 'chat'
      )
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
  return refuse;
}

test.describe('phone', () => {
  test.use({ viewport: PHONE });

  test('the list, one thread with Back, and a new message moving up', async ({
    page,
    browser,
  }) => {
    await skipTutorials(page);
    await closeNightPopups(page);
    const refuse = await refuseChats(page);
    await openFixture(page, 'discussion');
    await openTab(page, 'Messages');

    // The tab opens on the list: every conversation, no thread.
    await expect(list(page)).toBeVisible();
    await expect(rows(page)).toHaveCount(13);
    await expect(page.getByRole('textbox', { name: /^Message / })).toHaveCount(
      0,
    );
    // With the list at the top of the screen, six rows fit above the bar.
    await list(page).evaluate((el) => el.scrollIntoView({ block: 'start' }));
    const bar = (await page.locator('.shell-nav').boundingBox())!;
    let fit = 0;
    for (const row of await rows(page).all()) {
      const box = (await row.boundingBox())!;
      if (box.y >= 0 && box.y + box.height <= bar.y) fit++;
    }
    expect(fit).toBeGreaterThanOrEqual(6);
    for (const row of (await rows(page).all()).slice(0, 6)) {
      await expect(row.locator('.letter-words strong')).not.toBeEmpty();
      await expect(row.locator('.letter-last > span')).not.toBeEmpty();
    }

    // A message arrives: its conversation moves to the top with its count.
    await playerSends(browser, page, 'Player 5', 'Is my ability ready?');
    await expect(rows(page).first()).toContainText('Player 5');
    await expect(rows(page).first()).toContainText('Is my ability ready?');
    await expect(
      rows(page).first().getByLabel('1 unread', { exact: true }),
    ).toBeVisible();
    await expect(tabBadge(page).first()).toHaveText('1');

    // Open it from part way down the page: only that thread shows.
    await page.evaluate(() => window.scrollTo(0, 400));
    const scrolled = await page.evaluate(() => window.scrollY);
    await rowOf(page, 'Player 5').click();
    await expect(list(page)).toHaveCount(0);
    await expect(thread(page, 'Player 5')).toBeVisible();
    await expect(
      thread(page, 'Player 5').getByText('Is my ability ready?'),
    ).toBeVisible();
    await expect(
      page.getByRole('textbox', { name: 'Message Player 5' }),
    ).toBeVisible();
    // Opening it marked it read.
    await expect(tabBadge(page)).toHaveCount(0);

    // Sending works from the thread.
    const box = page.getByRole('textbox', { name: 'Message Player 5' });
    await box.fill('Yes, it is.');
    await thread(page, 'Player 5')
      .getByRole('button', { name: 'Send', exact: true })
      .click();
    await expect(box).toHaveValue('');
    await expect(
      thread(page, 'Player 5').getByText('Yes, it is.'),
    ).toBeVisible();
    // A refused message shows its error and keeps the draft to send again.
    refuse.on = true;
    await box.fill('Wait for me.');
    await thread(page, 'Player 5')
      .getByRole('button', { name: 'Send', exact: true })
      .click();
    await expect(thread(page, 'Player 5').getByRole('alert')).toHaveText(
      'Message was not sent. Try again.',
    );
    await expect(box).toHaveValue('Wait for me.');
    refuse.on = false;
    await thread(page, 'Player 5')
      .getByRole('button', { name: 'Send', exact: true })
      .click();
    await expect(box).toHaveValue('');
    await expect(thread(page, 'Player 5').getByRole('alert')).toHaveCount(0);
    await expect(
      thread(page, 'Player 5').getByText('Wait for me.'),
    ).toBeVisible();

    // Back returns to the list where it was left.
    await page.getByRole('button', { name: 'Back to messages' }).click();
    await expect(list(page)).toBeVisible();
    await expect(thread(page, 'Player 5')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrolled);
    await expect(rowOf(page, 'Player 5').locator('.message-badge')).toHaveCount(
      0,
    );
    await expect(rowOf(page, 'Player 5')).toContainText('You: Wait for me.');
    await expectNoSidewaysScroll(page);

    // One message to two players lands in both conversations; a refused one
    // keeps the players and the text.
    await page.getByRole('button', { name: 'Message several players' }).click();
    const several = page.getByRole('dialog', {
      name: 'Message several players',
    });
    for (const name of ['Player 2', 'Player 6'])
      await several
        .getByRole('button', { name: new RegExp(`^${name}`) })
        .click();
    const both = several.getByRole('textbox', {
      name: 'Message the chosen players',
    });
    await both.fill('You two may talk now.');
    refuse.on = true;
    await several.getByRole('button', { name: 'Send to 2 players' }).click();
    await expect(several.getByRole('alert')).toHaveText(
      'Message was not sent. Try again.',
    );
    await expect(both).toHaveValue('You two may talk now.');
    refuse.on = false;
    await several.getByRole('button', { name: 'Try again' }).click();
    await expect(several).toHaveCount(0);
    for (const name of ['Player 2', 'Player 6'])
      await expect(rowOf(page, name)).toContainText(
        'You: You two may talk now.',
      );
  });
});

test.describe('desktop', () => {
  test.use({ viewport: WIDE });

  test('the list and one thread side by side; another row swaps the thread', async ({
    page,
    browser,
  }) => {
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'discussion');
    await openTab(page, 'Messages');

    await expect(list(page)).toBeVisible();
    await expect(rows(page)).toHaveCount(13);
    // The top conversation is open beside the list.
    const first = (
      (await rows(page)
        .first()
        .locator('.letter-words strong')
        .textContent()) ?? ''
    ).trim();
    await expect(rows(page).first()).toHaveAttribute('aria-current', 'true');
    await expect(thread(page, first)).toBeVisible();
    const listBox = (await list(page).boundingBox())!;
    const threadBox = (await thread(page, first).boundingBox())!;
    expect(threadBox.x).toBeGreaterThan(listBox.x + listBox.width - 1);
    expect(threadBox.y).toBeLessThan(listBox.y + listBox.height);
    // The page opens at its top, and the field to write in is on the screen.
    await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
    await expect(
      thread(page, first).getByRole('textbox', { name: /^Message/ }),
    ).toBeInViewport({ ratio: 1 });

    // Another row swaps the thread; the list stays.
    await rowOf(page, 'Player 3').click();
    await expect(thread(page, 'Player 3')).toBeVisible();
    await expect(thread(page, first)).toHaveCount(0);
    await expect(rowOf(page, 'Player 3')).toHaveAttribute(
      'aria-current',
      'true',
    );
    await expect(list(page)).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Back to messages' }),
    ).toHaveCount(0);

    // A message from another player moves that conversation up, with its
    // count, while Player 3's thread stays open.
    await playerSends(browser, page, 'Player 7', 'Who did my vote copy?');
    await expect(rows(page).first()).toContainText('Player 7');
    await expect(
      rows(page).first().getByLabel('1 unread', { exact: true }),
    ).toBeVisible();
    await expect(thread(page, 'Player 3')).toBeVisible();
    await expect(tabBadge(page).first()).toHaveText('1');
    await rowOf(page, 'Player 7').click();
    await expect(
      thread(page, 'Player 7').getByText('Who did my vote copy?'),
    ).toBeVisible();
    await expect(tabBadge(page)).toHaveCount(0);
    await expect(rowOf(page, 'Player 7').locator('.message-badge')).toHaveCount(
      0,
    );

    // Sending works from the thread, and the list shows it.
    const box = page.getByRole('textbox', { name: 'Message Player 7' });
    await box.fill('It copied Player 2.');
    await box.press('Enter');
    await expect(box).toHaveValue('');
    await expect(
      thread(page, 'Player 7').getByText('It copied Player 2.'),
    ).toBeVisible();
    await expect(rowOf(page, 'Player 7')).toContainText(
      'You: It copied Player 2.',
    );
    await expectNoSidewaysScroll(page);
  });

  test('each side sees when the other has read their last message', async ({
    page,
  }) => {
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'discussion');
    await openTab(page, 'Messages');
    await rowOf(page, 'Player 3').click();
    const teller = thread(page, 'Player 3');
    const row = (side: Locator, text: string) =>
      side.locator('.note-row').filter({ hasText: text });
    const mark = (side: Locator, text: string) =>
      row(side, text).getByText('Read', { exact: true });
    const box = page.getByRole('textbox', { name: 'Message Player 3' });
    // Nothing is sent until the page's connection is open.
    const send = (side: Locator) =>
      side.getByRole('button', { name: 'Send', exact: true });
    await box.fill('Are you ready?');
    await expect(send(teller)).toBeEnabled();
    await box.press('Enter');
    await expect(row(teller, 'Are you ready?')).toBeVisible();
    await expect(mark(teller, 'Are you ready?')).toHaveCount(0);

    // The player's page opens on the conversation, and answers.
    const other = await page.context().newPage();
    await other.setViewportSize(WIDE);
    await skipTutorials(other);
    await closeNightPopups(other);
    await other.goto('/table');
    await viewAs(other, 'Player 3');
    await openTab(other, 'Messages');
    const player = thread(other, 'Storyteller');
    await expect(row(player, 'Are you ready?')).toBeVisible();
    await expect(mark(teller, 'Are you ready?')).toBeVisible();
    const answer = other.getByRole('textbox', { name: 'Message Storyteller' });
    await answer.fill('Almost.');
    await expect(send(player)).toBeEnabled();
    await answer.press('Enter');
    await expect(mark(player, 'Almost.')).toBeVisible();

    // It is the table's to keep, so it is there after a reload.
    await other.reload();
    await viewAs(other, 'Player 3');
    await openTab(other, 'Messages');
    await expect(mark(player, 'Almost.')).toBeVisible();
  });
});
