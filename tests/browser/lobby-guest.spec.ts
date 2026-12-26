// A guest (no account) joins an ordinary lobby with its code and a name,
// claims a seat, moves to another with one tap and leaves it, at phone and
// desktop width. A guest's Settings dialog shows only the settings that work
// on this device. The Storyteller is the staging demo account, because
// fixture tables are Sandbox tables and refuse live players.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  createLobby,
  emptySeat,
  expectNoSidewaysScroll,
  expectTapHeight,
  expectWithinWidth,
  joinAsGuest,
  noSeatYet,
  ownSeat,
  skipTutorials,
} from './support';

const leaveSeat = (page: Page) =>
  page.getByRole('button', { name: 'Leave seat', exact: true });

test('a guest joins with a code and name, claims a seat, changes seat and leaves it @webkit', async ({
  page,
  browser,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(DESKTOP);
  const code = await createLobby(page, 'Lobby Storyteller');
  await page.goto('/table');
  await expect(page.getByRole('heading', { name: 'Lobby' })).toBeVisible();

  const second = await browser.newContext({ viewport: PHONE });
  try {
    const guest = await second.newPage();
    await skipTutorials(guest);
    await joinAsGuest(guest, code, 'Lobby Guest');
    // The Storyteller sees the guest arrive.
    await expect(page.getByText('Lobby Guest').first()).toBeVisible();

    // Phone: the guest has no seat yet, is listed as waiting, and every
    // stump is a target at least 44 px tall.
    await expect(noSeatYet(guest)).toBeVisible();
    await expect(
      guest.getByText(
        'Lobby Storyteller deals the roles once everyone has a seat.',
      ),
    ).toBeVisible();
    const waiting = guest.getByRole('list', { name: 'No seat yet' });
    await expect(waiting).toHaveText('You');
    await expect(leaveSeat(guest)).toHaveCount(0);
    for (const seat of [1, 2, 3, 4, 5])
      await expectTapHeight(emptySeat(guest, seat));
    await expectNoSidewaysScroll(guest);

    await emptySeat(guest, 2).click();
    await expect(ownSeat(guest, 2)).toBeVisible();
    await expect(
      guest.getByText('Waiting for Lobby Storyteller to deal the roles.'),
    ).toBeVisible();
    await expect(waiting).toHaveCount(0);
    await expect(emptySeat(guest, 2)).toHaveCount(0);

    // Change seat: one tap on an empty stump moves there.
    await expect(guest.getByText('Tap an empty seat to move')).toBeVisible();
    await emptySeat(guest, 4).click();
    await expect(ownSeat(guest, 4)).toBeVisible();
    await expect(emptySeat(guest, 2)).toBeVisible();

    // Desktop: the same ring, and the guest leaves the seat.
    await guest.setViewportSize(DESKTOP);
    await expectTapHeight(emptySeat(guest, 1));
    await expectNoSidewaysScroll(guest);
    await leaveSeat(guest).click();
    await expect(noSeatYet(guest)).toBeVisible();
    await expect(leaveSeat(guest)).toHaveCount(0);
    for (const seat of [1, 2, 3, 4, 5])
      await expect(emptySeat(guest, seat)).toBeVisible();
    // The Storyteller's lobby lists the guest under "No seat yet".
    await expect(
      page
        .getByRole('region', { name: 'Players', exact: true })
        .getByRole('region', { name: 'No seat yet' }),
    ).toContainText('Lobby Guest');
  } finally {
    await second.close();
  }
});

test('two guests after one stump: one sits there, the other is told', async ({
  page,
  browser,
}) => {
  await skipTutorials(page);
  const code = await createLobby(page, 'Race Storyteller');
  const [first, second] = await Promise.all(
    [0, 1].map(() => browser.newContext({ viewport: PHONE })),
  );
  try {
    const quick = await first.newPage();
    const late = await second.newPage();
    // The late guest's tap is on its way while the quick one sits down.
    let arrive = () => {};
    const taken = new Promise<void>((resolve) => (arrive = resolve));
    await late.routeWebSocket(/\/api\/table\/socket/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((message) => {
        if (String(message).includes('claimSeat'))
          void taken.then(() => server.send(message));
        else server.send(message);
      });
      server.onMessage((message) => ws.send(message));
    });
    for (const [guest, name] of [
      [quick, 'Quick Guest'],
      [late, 'Late Guest'],
    ] as const) {
      await skipTutorials(guest);
      await joinAsGuest(guest, code, name);
      await expect(noSeatYet(guest)).toBeVisible();
    }
    await emptySeat(late, 3).click();
    await emptySeat(quick, 3).click();
    await expect(ownSeat(quick, 3)).toBeVisible();
    arrive();
    await expect(
      late.locator('.lobby-status').getByRole('alert'),
    ).toContainText('Choose another');
    await expect(
      late.getByRole('button', { name: 'Seat 3, Quick Guest' }),
    ).toBeVisible();
    await expect(noSeatYet(late)).toBeVisible();
  } finally {
    await first.close();
    await second.close();
  }
});

test('guests see only device settings in the Settings dialog', async ({
  page,
  browser,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(DESKTOP);
  const code = await createLobby(page, 'Settings Storyteller');
  await page.goto('/table');
  // A signed-in Storyteller also sees the account's privacy settings.
  await page
    .locator('header.table-header')
    .getByRole('button', { name: 'Settings' })
    .click();
  const own = page.getByRole('dialog', { name: 'Settings' });
  await expect(
    own.getByRole('heading', { name: 'Privacy', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(own).toBeHidden();

  const second = await browser.newContext({ viewport: PHONE });
  try {
    const guest = await second.newPage();
    await skipTutorials(guest);
    await joinAsGuest(guest, code, 'Settings Guest');
    for (const viewport of [PHONE, DESKTOP]) {
      await guest.setViewportSize(viewport);
      await guest
        .locator('header.table-header')
        .getByRole('button', { name: 'Settings' })
        .click();
      const dialog = guest.getByRole('dialog', { name: 'Settings' });
      await expect(dialog).toBeVisible();
      await expectWithinWidth(dialog);
      // Device settings.
      for (const name of ['Sound', 'Display'])
        await expect(
          dialog.getByRole('heading', { name, exact: true }),
        ).toBeVisible();
      await expect(
        dialog.getByRole('slider', { name: 'Music volume' }),
      ).toBeVisible();
      await expect(
        dialog.getByRole('slider', { name: 'Sound effects volume' }),
      ).toBeVisible();
      for (const name of [
        'Mute when the app is in the background',
        'Reduce motion',
        'Larger text',
        'Keep screen awake during games',
        'Show role tips',
      ])
        await expect(dialog.getByRole('checkbox', { name })).toBeVisible();
      await expect(
        dialog.getByText(/^Sign in to keep these settings on your account/),
      ).toBeVisible();
      // No account settings.
      await expect(
        dialog.getByRole('heading', { name: 'Privacy' }),
      ).toHaveCount(0);
      for (const name of [
        'Show online status to friends',
        'Receive friend requests',
        'Receive game invitations',
      ])
        await expect(dialog.getByRole('checkbox', { name })).toHaveCount(0);
      for (const label of ['Record visibility', 'Game history visibility'])
        await expect(dialog.getByLabel(label)).toHaveCount(0);
      await guest.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
    }
  } finally {
    await second.close();
  }
});
