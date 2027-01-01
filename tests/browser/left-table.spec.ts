// A table that everyone has left is closed by the hourly cleanup. An old seat
// and an old invite link say why, with the way home, on a phone.
import { expect, test } from '@playwright/test';
import { LEFT_IDLE } from '../../lib/game/table-object/presence.ts';
import { d1, runCleanup } from '../local-d1.ts';
import {
  PHONE,
  createLobby,
  emptySeat,
  expectNoSidewaysScroll,
  expectWithinWidth,
  joinAsGuest,
  ownSeat,
  skipTutorials,
} from './support';

test('an old seat and an old link say that everyone had left, and lead home', async ({
  page,
  browser,
}) => {
  await skipTutorials(page);
  const code = await createLobby(page, 'Leaving Storyteller');
  const exists = () =>
    d1(`SELECT code FROM sessions WHERE code='${code}'`)[0].results.length > 0;

  const phone = await browser.newContext({ viewport: PHONE });
  try {
    const guest = await phone.newPage();
    await skipTutorials(guest);
    await joinAsGuest(guest, code, 'Seated Guest');
    await emptySeat(guest, 1).click();
    await expect(ownSeat(guest, 1)).toBeVisible();

    // An open page keeps the table, whatever the time.
    await runCleanup(4 * LEFT_IDLE);
    expect(exists()).toBe(true);
    await expect(ownSeat(guest, 1)).toBeVisible();

    // The last page goes, and its half hour passes.
    await guest.goto('about:blank');
    await expect
      .poll(async () => {
        await runCleanup(LEFT_IDLE + 60_000);
        return exists();
      })
      .toBe(false);

    await guest.goto('/table');
    const heading = guest.getByRole('heading', {
      name: 'This table was closed',
    });
    await expect(heading).toBeVisible();
    await expect(
      guest.getByRole('alert').filter({ hasText: 'Everyone had left' }),
    ).toHaveText(
      'Everyone had left it, so it was closed. Open another table or join one with its code.',
    );
    await expectWithinWidth(heading);
    await expectNoSidewaysScroll(guest);
    await guest.getByRole('link', { name: 'Back to Play →' }).click();
    await guest.waitForURL((url) => url.pathname === '/');
    // Home has no way back into it.
    await expect(guest.getByRole('button', { name: 'Rejoin' })).toHaveCount(0);

    await guest.goto(`/?join=${code}`);
    await expect(
      guest.getByText('This table was closed because everyone had left.'),
    ).toBeVisible();
    await expectNoSidewaysScroll(guest);
  } finally {
    await phone.close();
  }
});
