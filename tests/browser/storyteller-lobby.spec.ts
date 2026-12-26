// The Storyteller's Lobby tab: the players round the fire, the four setup
// lanterns and the start, and the Players card with everyone in seat order. The Storyteller moves a player by
// tapping a seat number and then another seat, by dragging it, or with the
// arrow keys, and the others shift; every phone follows without a reload. A
// player who leaves their seat waits under "No seat yet": the Seats line of
// what is left to do names them and Start the first night stays disabled
// until they sit or are removed. A tap on a player at the fire opens their
// sheet with Move and Remove. Removing a player is on the Lobby tab only. The banner's seated count opens the same list
// read-only, with Manage players. No win hint shows before the start, and the
// Sandbox's dummy seats stay secondary. Phone (390×844) and desktop width.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  createLobby,
  emptySeat,
  expectAccessible,
  expectNoSidewaysScroll,
  expectTapHeight,
  joinAsGuest,
  noSeatYet,
  openSizedFixture,
  openTab,
  ownSeat,
  skipTutorials,
  viewAs,
} from './support';

const players = (page: Page) =>
  page.getByRole('region', { name: 'Players', exact: true });
const seatOrder = (page: Page) =>
  players(page).getByRole('list', { name: 'Seat order' });
const waiting = (page: Page) =>
  players(page).getByRole('region', { name: 'No seat yet' });
const handle = (page: Page, name: string, seat: number) =>
  players(page).getByRole('button', {
    name: `Move ${name}, seat ${seat}`,
    exact: true,
  });
const start = (page: Page) =>
  page.getByRole('button', { name: 'Start the first night', exact: true });
const ring = (page: Page) =>
  page.getByRole('list', { name: 'Seats round the fire' });
/** The line that names whoever has no seat. */
const seatedRow = (page: Page) =>
  page
    .getByRole('list', { name: 'Left to do' })
    .getByRole('listitem')
    .filter({ hasText: 'no seat yet' });
/** The seated count on the Lobby tab, inside the ring. */
const count = (page: Page) =>
  page.getByRole('region', { name: 'The table' }).locator('.lobby-say');
/** The seated count over the other tabs. */
const chip = (page: Page) =>
  page.locator('.phase-banner').getByRole('button', { name: /seated$/ });

/** The seated players' names, top to bottom. */
async function expectOrder(page: Page, names: string[]) {
  await expect(seatOrder(page).locator('.player-row-name')).toHaveText(names);
}

/** The whole ring of seats shows on a page scrolled to the top. */
async function expectRingInView(page: Page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  const { width, height } = page.viewportSize()!;
  const bar = (await page.locator('.shell-nav').boundingBox())!;
  const fold = width <= 800 ? bar.y : height;
  for (const seat of await ring(page).getByRole('button').all()) {
    const box = (await seat.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(fold);
  }
}

test('phone: the Storyteller reorders seats by tap and keyboard, an unseated player blocks the start, and Remove and dummy seats live on the Lobby tab @webkit', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  await openSizedFixture(page, 'lobby', { seats: 6, script: 'horrors' });
  const names = [1, 2, 3, 4, 5, 6].map((n) => `Player ${n}`);
  await expectOrder(page, names);
  await expect(players(page).locator('.players-count')).toHaveText('6 seated');
  await expect(count(page)).toHaveText('6 seated');

  // Everyone round the fire shows without scrolling.
  await expect(ring(page).getByRole('button')).toHaveCount(6);
  await expectRingInView(page);
  await expectNoSidewaysScroll(page);
  await expectTapHeight(handle(page, 'Player 1', 1));
  await expectAccessible(page, 'lobby storyteller');

  // No win hint before the start, though no Horror is placed.
  await expect(page.getByText('No living Horror')).toHaveCount(0);
  await expect(page.locator('[role="tabpanel"] p.error')).toHaveCount(0);

  // Tap a seat number, then another seat: the others shift up.
  const first = handle(page, 'Player 1', 1);
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(players(page)).toContainText('Choose a seat for Player 1');
  await players(page)
    .getByRole('button', { name: 'Move Player 1 to seat 3', exact: true })
    .click();
  await expectOrder(page, [
    'Player 2',
    'Player 3',
    'Player 1',
    'Player 4',
    'Player 5',
    'Player 6',
  ]);
  await expect(handle(page, 'Player 2', 1)).toBeVisible();
  // Tapping another seat number after the first moves there too.
  await handle(page, 'Player 6', 6).click();
  await handle(page, 'Player 2', 1).click();
  await expectOrder(page, [
    'Player 6',
    'Player 2',
    'Player 3',
    'Player 1',
    'Player 4',
    'Player 5',
  ]);

  // Arrow keys move the focused player one seat; focus stays with them. A
  // move waits for its ack before the next, so a key pressed earlier is lost.
  await expect(handle(page, 'Player 1', 4)).not.toHaveAttribute(
    'aria-disabled',
  );
  await handle(page, 'Player 1', 4).focus();
  await page.keyboard.press('ArrowUp');
  await expect(handle(page, 'Player 1', 3)).toBeFocused();
  await expect(handle(page, 'Player 1', 3)).not.toHaveAttribute(
    'aria-disabled',
  );
  await expectOrder(page, [
    'Player 6',
    'Player 2',
    'Player 1',
    'Player 3',
    'Player 4',
    'Player 5',
  ]);
  await page.keyboard.press('ArrowDown');
  await expect(handle(page, 'Player 1', 4)).toBeFocused();
  await expect(handle(page, 'Player 1', 4)).not.toHaveAttribute(
    'aria-disabled',
  );
  await page.keyboard.press('ArrowDown');
  await expect(handle(page, 'Player 1', 5)).toBeFocused();
  await expectOrder(page, [
    'Player 6',
    'Player 2',
    'Player 3',
    'Player 4',
    'Player 1',
    'Player 5',
  ]);

  // At the fire: a tap opens the player, Move and another seat move them.
  await ring(page).getByRole('button', { name: 'Seat 2, Player 2' }).click();
  await page
    .getByRole('dialog', { name: 'Player 2' })
    .getByRole('button', { name: 'Move', exact: true })
    .click();
  await ring(page)
    .getByRole('button', { name: 'Move Player 2 to seat 3' })
    .click();
  await expect(
    ring(page).getByRole('button', { name: 'Seat 3, Player 2' }),
  ).toBeVisible();
  await expect(handle(page, 'Player 2', 3)).toBeVisible();
  await handle(page, 'Player 2', 3).focus();
  await page.keyboard.press('ArrowUp');
  await expect(handle(page, 'Player 2', 2)).toBeFocused();

  // The moved seats reach the players: Player 6 now sits first.
  await viewAs(page, 'Player 6');
  await expect(ownSeat(page, 1)).toBeVisible();

  // A player who leaves their seat waits under "No seat yet" and blocks
  // the start; the Seats line names them.
  await page.getByRole('button', { name: 'Leave seat', exact: true }).click();
  await expect(noSeatYet(page)).toBeVisible();
  await viewAs(page, 'Storyteller');
  await expect(waiting(page)).toContainText('Player 6');
  await expect(count(page)).toHaveText('5 of 6 seated');
  await expect(start(page)).toBeDisabled();
  await expect(start(page)).toHaveAccessibleDescription(/^Roles Choose /);
  await expect(seatedRow(page)).toContainText(
    'Player 6 has no seat yet. Everyone needs a seat before roles are dealt.',
  );
  // They sit again in the last seat and the row goes.
  await waiting(page)
    .getByRole('button', { name: 'Seat Player 6 in the last seat' })
    .click();
  await expect(waiting(page)).toHaveCount(0);
  await expect(handle(page, 'Player 6', 6)).toBeVisible();
  await expect(seatedRow(page)).toHaveCount(0);

  // Another leaves; removing them clears the row too. Remove confirms.
  await viewAs(page, 'Player 5');
  await page.getByRole('button', { name: 'Leave seat', exact: true }).click();
  await expect(noSeatYet(page)).toBeVisible();
  await viewAs(page, 'Storyteller');
  await expect(seatedRow(page)).toContainText(/Player 5 has no seat/);
  await waiting(page)
    .getByRole('button', { name: 'Remove Player 5', exact: true })
    .click();
  const confirm = page.getByRole('alertdialog', { name: 'Remove Player 5?' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Confirm' }).click();
  await expect(confirm).toBeHidden();
  await expect(waiting(page)).toHaveCount(0);
  await expect(
    players(page).locator('.player-row-name', { hasText: 'Player 5' }),
  ).toHaveCount(0);
  await expect(count(page)).toHaveText('5 seated');
  await expect(seatedRow(page)).toHaveCount(0);

  // Sandbox dummy seats: Add dummy player is a secondary action.
  const add = players(page).getByRole('button', {
    name: 'Add dummy player',
    exact: true,
  });
  await expect(add).toHaveClass(/\bsecondary\b/);
  await add.click();
  const dialog = page.getByRole('dialog', { name: 'Add dummy player' });
  await dialog.getByRole('textbox').fill('Late Dummy');
  await dialog
    .getByRole('button', { name: 'Add dummy player', exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(handle(page, 'Late Dummy', 6)).toBeVisible();
  await expect(count(page)).toHaveText('6 seated');

  // The seated count opens the list read-only; Manage players goes to the
  // Lobby tab. Setup offers no Remove.
  await openTab(page, 'Setup');
  await expect(
    page.getByRole('button', { name: /^Remove (Player|Late)/ }),
  ).toHaveCount(0);
  await chip(page).click();
  const list = page.getByRole('dialog', { name: 'Players' });
  await expect(list).toBeVisible();
  await expect(list).toContainText('6 seated');
  await expect(list.locator('.player-row-name')).toHaveText([
    'Player 2',
    'Player 3',
    'Player 4',
    'Player 1',
    'Player 6',
    'Late Dummy',
  ]);
  await expect(
    list.getByRole('button', { name: /^(Remove|Move)/ }),
  ).toHaveCount(0);
  await list.getByRole('button', { name: 'Manage players' }).click();
  await expect(list).toBeHidden();
  await expect(players(page)).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Lobby' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('desktop: the Storyteller drags a player to another seat', async ({
  page,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(DESKTOP);
  await openSizedFixture(page, 'lobby', { seats: 6, script: 'horrors' });
  await expectOrder(
    page,
    [1, 2, 3, 4, 5, 6].map((n) => `Player ${n}`),
  );
  await expectRingInView(page);
  await expectNoSidewaysScroll(page);

  await handle(page, 'Player 5', 5).dragTo(
    seatOrder(page).getByRole('listitem').filter({ hasText: 'Player 2' }),
  );
  await expectOrder(page, [
    'Player 1',
    'Player 5',
    'Player 2',
    'Player 3',
    'Player 4',
    'Player 6',
  ]);
  await expect(page.getByText('No living Horror')).toHaveCount(0);
});

test('a live lobby: phones follow the Storyteller’s seat order without a reload, and a player who leaves their seat blocks the start', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await skipTutorials(page);
  await page.setViewportSize(DESKTOP);
  const code = await createLobby(page, 'Order Storyteller');
  await page.goto('/table');
  await expect(page.getByRole('heading', { name: 'Lobby' })).toBeVisible();
  await expect(players(page)).toContainText('No one has joined yet.');

  const phones = await Promise.all(
    [0, 1].map(() => browser.newContext({ viewport: PHONE })),
  );
  try {
    const [ann, ben] = await Promise.all(phones.map((c) => c.newPage()));
    for (const [guest, name, seat] of [
      [ann, 'Ann Order', 1],
      [ben, 'Ben Order', 2],
    ] as const) {
      await skipTutorials(guest);
      await joinAsGuest(guest, code, name);
      await emptySeat(guest, seat).click();
      await expect(ownSeat(guest, seat)).toBeVisible();
    }
    await expectOrder(page, ['Ann Order', 'Ben Order']);
    // Survives only if the phone never reloads.
    await ann.evaluate(() => {
      (window as unknown as { marker: string }).marker = 'same page';
    });

    // The Storyteller moves Ben to seat 1; Ann's phone follows.
    await handle(page, 'Ben Order', 2).click();
    await players(page)
      .getByRole('button', { name: 'Move Ben Order to seat 1', exact: true })
      .click();
    await expectOrder(page, ['Ben Order', 'Ann Order']);
    await expect(ownSeat(ann, 2)).toBeVisible();
    await expect(ownSeat(ben, 1)).toBeVisible();
    expect(
      await ann.evaluate(
        () => (window as unknown as { marker?: string }).marker,
      ),
    ).toBe('same page');

    // Ann leaves her seat on her phone; the Storyteller sees her waiting and
    // the Seats line names her.
    await ann.getByRole('button', { name: 'Leave seat', exact: true }).click();
    await expect(waiting(page)).toContainText('Ann Order');
    await expect(count(page)).toHaveText('1 of 2 seated');
    await expect(start(page)).toBeDisabled();
    await expect(seatedRow(page)).toContainText(/Ann Order has no seat yet\./);
    // She takes a seat again from her phone and the row goes.
    await emptySeat(ann, 3).click();
    await expect(waiting(page)).toHaveCount(0);
    await expect(seatedRow(page)).toHaveCount(0);

    // Removing a live player confirms first, as it always has.
    await players(page)
      .getByRole('button', { name: 'Remove Ann Order', exact: true })
      .click();
    const confirm = page.getByRole('alertdialog', {
      name: 'Remove Ann Order?',
    });
    await expect(confirm).toContainText('Access to this seat will end.');
    await confirm.getByRole('button', { name: 'Confirm' }).click();
    await expect(confirm).toBeHidden();
    await expectOrder(page, ['Ben Order']);
    await expect(count(page)).toHaveText('1 seated');
  } finally {
    await Promise.all(phones.map((c) => c.close()));
  }
});
