// A seated guest is told that the Storyteller closed the
// lobby, rather than that their seat expired, without reloading the page.
// The notice fits a phone (390×844) and a desktop screen.
import { expect, test } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  createLobby,
  expectNoSidewaysScroll,
  expectWithinWidth,
  joinAsGuest,
  skipTutorials,
} from './support';

test('a seated player sees the notice when the Storyteller closes the lobby', async ({
  page,
  browser,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(DESKTOP);
  const code = await createLobby(page, 'Closing Storyteller');
  await page.goto('/table');

  const second = await browser.newContext({ viewport: PHONE });
  try {
    const guest = await second.newPage();
    await skipTutorials(guest);
    await joinAsGuest(guest, code, 'Seated Guest');
    await guest
      .getByRole('button', { name: 'Claim seat 1', exact: true })
      .click();
    await expect(
      guest.getByRole('heading', { name: 'Seat 1 · you' }),
    ).toBeVisible();
    // Survives only if the guest's page is never reloaded.
    await guest.evaluate(() => {
      (window as unknown as { lobbyMarker: string }).lobbyMarker = 'same page';
    });

    // The Storyteller closes the lobby for everyone.
    await page
      .getByRole('button', { name: 'Close lobby for everyone' })
      .click();
    const confirm = page.getByRole('alertdialog', {
      name: 'Close this lobby for everyone?',
    });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: 'Close lobby' }).click();
    await page.waitForURL((url) => url.pathname === '/');

    // Phone: the guest's table turns into the closed-lobby notice.
    const heading = guest.getByRole('heading', {
      name: 'The Storyteller closed this lobby',
    });
    await expect(heading).toBeVisible({ timeout: 30_000 });
    await expect(
      guest.getByRole('alert').filter({ hasText: 'no longer open' }),
    ).toHaveText(
      'This lobby is no longer open. Join another game with its code.',
    );
    const join = guest.getByRole('link', { name: 'Join another game →' });
    await expect(join).toBeVisible();
    // A guest is never pointed at account features.
    await expect(
      guest.getByRole('link', { name: 'Open your saved lobbies →' }),
    ).toHaveCount(0);
    await expect(guest.getByText('Return to your seat')).toHaveCount(0);
    expect(
      await guest.evaluate(
        () => (window as unknown as { lobbyMarker?: string }).lobbyMarker,
      ),
    ).toBe('same page');
    await expectWithinWidth(heading);
    await expectNoSidewaysScroll(guest);

    // Desktop: the same notice.
    await guest.setViewportSize(DESKTOP);
    await expect(heading).toBeVisible();
    await expectWithinWidth(heading);
    await expectNoSidewaysScroll(guest);

    // The link leads back to the join form.
    await join.click();
    await guest.waitForURL((url) => url.pathname === '/');
  } finally {
    await second.close();
  }
});
