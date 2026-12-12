// FEAR-74: a guest (no account) joins an ordinary lobby with its code and a
// name, claims a seat, changes seat and leaves it, at phone and desktop
// width. A guest's Settings dialog shows only the settings that work on this
// device (FEAR-30). The Storyteller is the staging demo account, because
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

test('a guest joins with a code and name, claims a seat, changes seat and leaves it', async ({
  page,
  browser,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(DESKTOP);
  const code = await createLobby(page, 'Lobby Storyteller');
  await page.goto('/table');
  await expect(
    page.getByRole('heading', { name: 'Gather your town.' }),
  ).toBeVisible();

  const second = await browser.newContext({ viewport: PHONE });
  try {
    const guest = await second.newPage();
    await skipTutorials(guest);
    await joinAsGuest(guest, code, 'Lobby Guest');
    // The Storyteller sees the guest arrive.
    await expect(page.getByText('Lobby Guest').first()).toBeVisible();

    // Phone: every open seat has a Claim button at least 44 px tall.
    await expect(
      guest.getByText('Choose an open seat to join the circle.'),
    ).toBeVisible();
    for (const seat of [1, 2, 3, 4, 5]) {
      await expect(claim(guest, seat)).toBeEnabled();
      await expectTapHeight(claim(guest, seat));
    }
    await expectNoSidewaysScroll(guest);

    await claim(guest, 2).click();
    await expect(
      guest.getByText('Your seat is saved. Leave it to choose another.'),
    ).toBeVisible();
    await expect(guest.getByText('Lobby Guest · you')).toBeVisible();
    await expect(claim(guest, 2)).toHaveCount(0);
    // While seated, the other seats can't be claimed.
    await expect(claim(guest, 4)).toBeDisabled();

    // Change seat: leave seat 2, then claim seat 4.
    await guest.getByRole('button', { name: 'Leave Seat' }).click();
    await expect(claim(guest, 2)).toBeEnabled();
    await claim(guest, 4).click();
    await expect(guest.getByText('Lobby Guest · you')).toBeVisible();
    await expect(claim(guest, 4)).toHaveCount(0);
    await expect(claim(guest, 2)).toBeDisabled();

    // Desktop: the same seat chart, and the guest leaves the seat.
    await guest.setViewportSize(DESKTOP);
    await expectTapHeight(claim(guest, 1));
    await expectNoSidewaysScroll(guest);
    await guest.getByRole('button', { name: 'Leave Seat' }).click();
    await expect(
      guest.getByText('Choose an open seat to join the circle.'),
    ).toBeVisible();
    await expect(guest.getByText('Lobby Guest · you')).toHaveCount(0);
    await expect(guest.getByRole('button', { name: 'Leave Seat' })).toHaveCount(
      0,
    );
    for (const seat of [1, 2, 3, 4, 5])
      await expect(claim(guest, seat)).toBeEnabled();
    // The Storyteller's lobby lists the guest as still choosing a seat.
    await expect(
      page.getByText(/Choosing a seat:.*Lobby Guest/).first(),
    ).toBeVisible();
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
