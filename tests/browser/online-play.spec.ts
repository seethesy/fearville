// Online Play in a browser, the Storyteller on a PC and a guest on a phone:
// the Village Square in the lobby (text both ways, a report dialog that
// Cancel leaves empty, the Storyteller's announcement and controls), and a
// Discovery house (a private conversation the Storyteller cannot read, and
// the Storyteller closing the house and then taking the table to in person),
// then the same Square for a Storyteller on a phone. The Storyteller is the
// staging demo account, because fixture tables are Sandbox tables and have no
// Online Play.
import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type Page,
} from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  createLobby,
  expectNoSidewaysScroll,
  joinAsGuest,
  openTab,
  skipTutorials,
} from './support';
import type { GameView } from '../../lib/game/view.ts';
import { dealRoles, startPicks } from '../start-picks.ts';

/** Each write comes from its own address, so no limit is waited out. */
const address = () => ({
  'cf-connecting-ip': `online-spec-${Math.random().toString(36).slice(2)}`,
});

/** One command as the seat a browser context is signed in as. */
async function act(
  request: APIRequestContext,
  command: Record<string, unknown>,
): Promise<GameView> {
  const now = (await (await request.get('/api/game')).json()) as GameView;
  const response = await request.post('/api/game', {
    data: { ...command, version: now.version },
    headers: address(),
  });
  expect(response.ok(), await response.text()).toBe(true);
  return ((await response.json()) as { game: GameView }).game;
}

const square = (page: Page) =>
  page.getByRole('region', { name: 'Village Square' });
const squareLog = (page: Page) =>
  page.getByRole('log', { name: 'Village Square messages' });

/** Write in the conversation the pane shows and send it with Enter. */
async function say(page: Page, label: string, text: string) {
  const box = square(page).getByRole('textbox', { name: label });
  await box.fill(text);
  await box.press('Enter');
  await expect(box).toHaveValue('');
}

/** An Online Play lobby with its Storyteller on a PC and one guest on a phone. */
async function onlineLobby(page: Page, browser: Browser, guestName: string) {
  await skipTutorials(page);
  await page.setViewportSize(DESKTOP);
  const code = await createLobby(page, 'Online Storyteller', { online: true });
  await page.goto('/table');
  const context = await browser.newContext({ viewport: PHONE });
  const guest = await context.newPage();
  await skipTutorials(guest);
  await joinAsGuest(guest, code, guestName);
  return { code, guest, context };
}

test('in an Online Play lobby the table talks in the Village Square, a report can be cancelled, and the Storyteller announces', async ({
  page,
  browser,
}) => {
  const { guest, context } = await onlineLobby(page, browser, 'Square Guest');
  try {
    // The Storyteller's Messages tab leads with the Village Square.
    await openTab(page, 'Messages');
    await expect(
      square(page).getByRole('heading', { name: 'Village Square' }),
    ).toBeVisible();
    await expect(
      square(page).getByText('Everyone at the table reads this.'),
    ).toBeVisible();
    await say(page, 'Message the Village Square', 'Welcome to the table');
    await expect(squareLog(page)).toContainText('Welcome to the table');

    // The guest reads what was said before they looked, and answers.
    await openTab(guest, 'Messages');
    await expect(squareLog(guest)).toContainText('Welcome to the table');
    await say(guest, 'Message the Village Square', 'Glad to be here');
    await expect(squareLog(guest)).toContainText('Glad to be here');
    // The Storyteller hears it live, under the guest's name.
    await expect(squareLog(page)).toContainText('Glad to be here');
    await expect(squareLog(page)).toContainText('Square Guest');
    await expectNoSidewaysScroll(guest);

    // A message that is not the reader's own offers Report. The dialog
    // shows the one message; Cancel sends nothing and marks nothing.
    await expect(
      squareLog(guest).getByRole('button', { name: /^Report this message/ }),
    ).toHaveCount(1);
    await squareLog(guest)
      .getByRole('button', { name: /^Report this message/ })
      .click();
    const report = guest.getByRole('alertdialog', {
      name: 'Report this message',
    });
    await expect(report).toContainText('Welcome to the table');
    await expect(
      report.getByRole('button', { name: 'Send report' }),
    ).toBeDisabled();
    await report.getByRole('button', { name: 'Cancel' }).click();
    await expect(report).toBeHidden();
    await expect(squareLog(guest).getByText('Reported')).toHaveCount(0);

    // The Storyteller's controls. An announcement reaches the guest inside
    // the conversation they read, marked as an announcement.
    const controls = square(page).getByRole('region', {
      name: 'Storyteller controls',
    });
    await controls
      .getByRole('button', { name: 'Announce to the table' })
      .click();
    const announce = page.getByRole('dialog', {
      name: 'Announce to the table',
    });
    await announce
      .getByRole('textbox', { name: 'Announcement' })
      .fill('We start in five minutes');
    await announce.getByRole('button', { name: 'Send announcement' }).click();
    await expect(announce).toBeHidden();
    await expect(controls).toContainText(
      'Announcement sent to the whole table.',
    );
    const announced = squareLog(guest)
      .getByRole('article')
      .filter({ hasText: 'We start in five minutes' });
    await expect(announced).toContainText('Storyteller announcement');

    // A chat restriction needs a game in play: in the lobby the list says
    // why its buttons are off.
    await controls.getByRole('button', { name: 'Players’ chat' }).click();
    const chat = page.getByRole('dialog', { name: 'Players’ chat' });
    await expect(
      chat.getByRole('button', { name: 'Restrict Square Guest’s chat' }),
    ).toBeDisabled();
    await expect(chat).toContainText(
      'Chat can be restricted once the game has started.',
    );
    await chat.getByRole('button', { name: 'Done' }).click();
    await expect(chat).toBeHidden();
    await expectNoSidewaysScroll(page);
  } finally {
    await context.close();
  }
});

test('during Discovery a player talks in their own house, the Storyteller reads none of it and closes the house', async ({
  page,
  browser,
}) => {
  const { code, guest, context } = await onlineLobby(
    page,
    browser,
    'House Guest',
  );
  const others = [];
  try {
    // Five seats: the guest on the phone and four who only take a seat.
    await act(guest.request, { action: 'claimSeat', seat: 1 });
    for (const seat of [2, 3, 4, 5]) {
      const other = await browser.newContext();
      others.push(other);
      const joined = await other.request.post('/api/session', {
        data: { action: 'join', name: `Seat ${seat}`, code },
        headers: address(),
      });
      expect(joined.ok(), await joined.text()).toBe(true);
      await act(other.request, { action: 'claimSeat', seat });
    }
    // The Storyteller deals, starts the game and brings the first dawn.
    let state = (await (
      await page.request.get('/api/game')
    ).json()) as GameView;
    const storyteller = async (command: Record<string, unknown>) => {
      state = await act(page.request, command);
      return state;
    };
    await dealRoles(state, storyteller);
    // The shortest night choice timer, so the first night is soon over.
    await storyteller({
      action: 'configure',
      nightChoice: 5,
      discovery: 180,
      discussion: 120,
      nomination: 60,
      defense: 60,
      voting: 60,
    });
    await storyteller({ action: 'start', ...startPicks(state) });
    expect(state.phase).toBe('night');
    await expect
      .poll(
        async () => {
          const now = (await (
            await page.request.get('/api/game')
          ).json()) as GameView;
          const dawn = await page.request.post('/api/game', {
            data: { action: 'dawn', override: true, version: now.version },
            headers: address(),
          });
          return dawn.ok() ? 'dawn' : await dawn.text();
        },
        { timeout: 15_000, intervals: [1_000] },
      )
      .toBe('dawn');
    state = (await (await page.request.get('/api/game')).json()) as GameView;
    expect(state.phase).toBe('discovery');

    // The guest opens their house: it is listed for the whole table, and
    // the conversation under it is the house's own.
    await guest.reload();
    await openTab(guest, 'Messages');
    await expect(
      square(guest).getByRole('heading', { name: 'Houses' }),
    ).toBeVisible();
    await square(guest).getByRole('button', { name: 'Enter my house' }).click();
    await expect(
      square(guest).getByRole('textbox', { name: 'Message your house' }),
    ).toBeVisible();
    await expect(
      square(guest).getByText(
        'Only the people in this house right now read this.',
      ),
    ).toBeVisible();
    await say(guest, 'Message your house', 'A private word in my house');
    await expect(
      guest.getByRole('log', { name: 'Messages in your house' }),
    ).toContainText('A private word in my house');
    await expectNoSidewaysScroll(guest);

    // The Storyteller sees the house and who is in it, and none of its text.
    await page.reload();
    await openTab(page, 'Messages');
    await expect(square(page)).toContainText('House Guest’s house');
    await expect(page.getByText('A private word in my house')).toHaveCount(0);

    // Closing the house sends the guest back to the Square, tells them
    // why, and leaves nothing of what was said there on their screen.
    await square(page)
      .getByRole('button', { name: 'Close House Guest’s house' })
      .click();
    const closing = page.getByRole('alertdialog');
    await expect(closing).toContainText('House Guest');
    await closing.getByRole('button', { name: 'Close house' }).click();
    await expect(closing).toBeHidden();
    await expect(square(guest)).toContainText(
      'The Storyteller closed your house.',
    );
    await expect(
      square(guest).getByRole('textbox', {
        name: 'Message the Village Square',
      }),
    ).toBeVisible();
    await expect(guest.getByText('A private word in my house')).toHaveCount(0);
    await expect(square(page)).not.toContainText('House Guest’s house');

    // From Controls the Storyteller takes the table to in person while the
    // guest is in a house again: the house and the Square are gone from the
    // guest's page, the day goes on, and the Storyteller can turn back.
    await square(guest).getByRole('button', { name: 'Enter my house' }).click();
    await expect(
      square(guest).getByRole('textbox', { name: 'Message your house' }),
    ).toBeVisible();
    await openTab(page, 'Controls');
    const where = page.getByRole('group', { name: 'Where you play' });
    await where.getByRole('button', { name: 'In person' }).click();
    await expect(square(guest)).toHaveCount(0);
    await expect(
      guest.getByText('This table is in person. Talk face to face.'),
    ).toBeVisible();
    const inPerson = (await (
      await page.request.get('/api/game')
    ).json()) as GameView;
    expect([inPerson.phase, inPerson.deadline]).toEqual([
      state.phase,
      state.deadline,
    ]);
    await where.getByRole('button', { name: 'Online' }).click();
    await expect(
      square(guest).getByRole('textbox', {
        name: 'Message the Village Square',
      }),
    ).toBeVisible();
    await expect(square(page)).toHaveCount(0);
  } finally {
    await context.close();
    for (const other of others) await other.close();
  }
});

test('a table made as an Online Play table opens with its Village Square on a phone', async ({
  page,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  await createLobby(page, 'Phone Storyteller', { online: true });
  await page.goto('/table');
  await expect(page.getByRole('heading', { name: 'Lobby' })).toBeVisible();

  await openTab(page, 'Messages');
  await expect(
    square(page).getByRole('heading', { name: 'Village Square' }),
  ).toBeVisible();
  await expect(
    square(page).getByRole('textbox', { name: 'Message the Village Square' }),
  ).toBeVisible();
});
