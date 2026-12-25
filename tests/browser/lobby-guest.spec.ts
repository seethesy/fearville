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
  expectNoSidewaysScroll,
  expectTapHeight,
  expectWithinWidth,
  joinAsGuest,
  skipTutorials,
} from './support';

const claim = (page: Page, seat: number) =>
  page.getByRole('button', { name: `Claim seat ${seat}`, exact: true });
const move = (page: Page, seat: number) =>
  page.getByRole('button', { name: `Move to seat ${seat}`, exact: true });
const rosterEntry = (page: Page, name: string) =>
  page
    .getByRole('region', { name: 'At the table' })
    .getByRole('listitem')
    .filter({ hasText: name });
const yourSeat = (page: Page) =>
  page.getByRole('region', { name: /^(Seat \d+ · you|Choose a seat)$/ });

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

    // Phone: the guest has no seat yet, and every open seat is a Claim
    // button at least 44 px tall.
    await expect(
      yourSeat(guest).getByRole('heading', { name: 'Choose a seat' }),
    ).toBeVisible();
    await expect(yourSeat(guest)).toContainText(
      'Lobby Storyteller deals the roles once everyone has a seat.',
    );
    await expect(guest.getByRole('button', { name: 'Leave seat' })).toHaveCount(
      0,
    );
    for (const seat of [1, 2, 3, 4, 5]) {
      await expect(claim(guest, seat)).toBeEnabled();
      await expectTapHeight(claim(guest, seat));
    }
    await expectNoSidewaysScroll(guest);

    await claim(guest, 2).click();
    await expect(
      yourSeat(guest).getByRole('heading', { name: 'Seat 2 · you' }),
    ).toBeVisible();
    await expect(yourSeat(guest)).toContainText(
      'Waiting for Lobby Storyteller to deal the roles.',
    );
    await expect(claim(guest, 2)).toHaveCount(0);
    await expect(move(guest, 2)).toHaveCount(0);

    // Change seat: one tap on an empty seat moves there.
    await move(guest, 4).click();
    await expect(
      yourSeat(guest).getByRole('heading', { name: 'Seat 4 · you' }),
    ).toBeVisible();
    await expect(move(guest, 4)).toHaveCount(0);
    await expect(move(guest, 2)).toBeEnabled();
    await expect(rosterEntry(guest, 'Lobby Guest')).toContainText('Seat 4');

    // Desktop: the same circle, and the guest leaves the seat.
    await guest.setViewportSize(DESKTOP);
    await expectTapHeight(move(guest, 1));
    await expectNoSidewaysScroll(guest);
    await guest.getByRole('button', { name: 'Leave seat' }).click();
    await expect(
      yourSeat(guest).getByRole('heading', { name: 'Choose a seat' }),
    ).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Leave seat' })).toHaveCount(
      0,
    );
    for (const seat of [1, 2, 3, 4, 5])
      await expect(claim(guest, seat)).toBeEnabled();
    await expect(rosterEntry(guest, 'Lobby Guest')).toContainText(
      'No seat yet',
    );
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
    own.getByRole('heading', { name: 'Privacy & social' }),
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
      await expect(
        dialog.getByRole('heading', { name: 'Sound & comfort' }),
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
      ])
        await expect(dialog.getByRole('checkbox', { name })).toBeVisible();
      await expect(
        dialog.getByRole('heading', { name: 'Role tips' }),
      ).toBeVisible();
      await expect(
        dialog.getByText(/^Sign in to keep these settings on your account/),
      ).toBeVisible();
      // No account settings.
      await expect(
        dialog.getByRole('heading', { name: 'Privacy & social' }),
      ).toHaveCount(0);
      await expect(
        dialog.getByRole('checkbox', { name: 'Show online status to friends' }),
      ).toHaveCount(0);
      for (const name of [
        'Public profile statistics',
        'Receive friend requests',
      ])
        await expect(
          dialog.getByRole('checkbox', { name: new RegExp(name) }),
        ).toHaveCount(0);
      for (const label of [
        'Record visibility',
        'Game history visibility',
        'Game invitations',
      ])
        await expect(dialog.getByLabel(label)).toHaveCount(0);
      await expect(
        dialog.getByRole('button', { name: 'Save settings' }),
      ).toHaveCount(0);
      await guest.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
    }
  } finally {
    await second.close();
  }
});
