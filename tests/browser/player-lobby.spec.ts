// A player's lobby while they wait for the deal: everyone in a ring round the
// fire with their own seat lit, how many are seated and who deals, then
// Invite, Leave seat, the Storyteller and the script's roles. Their own seat
// opens a sheet, another player's names them. At 320 by 600 and on a
// computer, through the Sandbox point of view switcher.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  boxOf,
  emptySeat,
  expectAccessible,
  expectNoOverlap,
  expectNoSidewaysScroll,
  expectTapHeight,
  noSeatYet,
  onPhone,
  openFixture,
  openSizedFixture,
  ownSeat,
  skipTutorials,
  viewAs,
  type Box,
} from './support';

const NARROW = { width: 320, height: 600 };
const ring = (page: Page) =>
  page.getByRole('region', { name: 'The table', exact: true });
const seats = (page: Page) => ring(page).getByRole('button');
const count = (page: Page) =>
  page.getByRole('button', { name: /of \d+ seated/ });
const action = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const roles = (page: Page) =>
  page.getByRole('button', { name: /^Browse this script’s roles/ });

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test(`the ring comes first, then who is here and what the player can do${onPhone(label === 'phone')}`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'lobby');
      await viewAs(page, 'Player 3');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lobby');

      // Every seat is read with its number and who is in it.
      await expect(seats(page)).toHaveCount(12);
      await expect(ownSeat(page, 3)).toHaveCount(1);
      await expect(ownSeat(page)).toHaveCount(1);
      await expect(
        ring(page).getByRole('button', { name: 'Seat 4, Player 4' }),
      ).toBeVisible();
      await expect(count(page)).toHaveText('12 of 12 seated');
      await expect(
        page.getByText(/^Waiting for .+ to deal the roles\.$/),
      ).toBeVisible();
      // The table is full, so there is no seat to move to.
      await expect(page.getByText('Tap an empty seat to move')).toHaveCount(0);
      // The Storyteller, under the ring.
      const storyteller = await boxOf(page.locator('.storyteller-face'));
      expect(storyteller.y).toBeGreaterThan(
        (await boxOf(page.locator('.seat-ring'))).y,
      );

      for (const button of [
        action(page, 'Leave seat'),
        action(page, 'Invite'),
        roles(page),
      ])
        await expectTapHeight(button);
      await expectNoSidewaysScroll(page);
      if (label === 'phone') await expectAccessible(page, 'lobby player');

      // Another player's seat names them.
      await ring(page)
        .getByRole('button', { name: 'Seat 4, Player 4' })
        .click();
      await expect(
        page.getByText('Seat 4: Player 4', { exact: true }),
      ).toBeVisible();

      // Everyone, in seat order.
      await count(page).click();
      const people = page
        .getByRole('dialog', { name: 'At the table' })
        .getByRole('listitem');
      await expect(people).toHaveCount(12);
      await expect(people.nth(2)).toContainText('Player 3 (you)');
      await expect(people.nth(2)).toContainText('Seat 3');
      await page.keyboard.press('Escape');
      await expect(count(page)).toBeFocused();

      // Invite opens the code, and focus comes back to it.
      await action(page, 'Invite').click();
      const invite = page.getByRole('dialog', { name: 'Invite' });
      await expect(
        invite.getByRole('button', { name: /^Copy table code/ }),
      ).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(action(page, 'Invite')).toBeFocused();

      // The player's own seat: their look, or stand up.
      await ownSeat(page, 3).click();
      const own = page.getByRole('dialog', { name: 'Seat 3' });
      await expect(own.getByText('Player 3')).toBeVisible();
      await expect(
        own.getByRole('button', { name: 'Leave seat' }),
      ).toBeVisible();
      await own.getByRole('button', { name: 'Change name or picture' }).click();
      const tabs = page.getByRole('tablist', { name: 'Game navigation' });
      await expect(tabs.getByRole('tab', { name: 'Cosmetic' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(
        page.getByRole('textbox', { name: 'Your name' }),
      ).toBeVisible();

      // The script's roles, and the lobby's other pages a tap away.
      await expect(tabs.getByRole('tab', { name: /Recap/ })).toBeVisible();
      await tabs.getByRole('tab', { name: 'Lobby' }).click();
      await roles(page).click();
      await expect(tabs.getByRole('tab', { name: 'Rules' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });
  });

test.describe('on a narrow phone', () => {
  test.use({ viewport: NARROW });

  for (const size of [8, 12, 20])
    test(`${size} seats fit the width and never overlap, and a player stands up, sits and moves with the keyboard`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await openSizedFixture(page, 'lobby', {
        seats: size,
        script: 'horrorsPlus',
      });
      await viewAs(page, 'Player 3');
      await expect(count(page)).toHaveText(`${size} of ${size} seated`);
      const boxes: [string, Box][] = [];
      for (const seat of await seats(page).all()) {
        const box = await boxOf(seat);
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(NARROW.width);
        boxes.push([`seat ${boxes.length + 1}`, box]);
      }
      expect(boxes).toHaveLength(size);
      expectNoOverlap(boxes);
      await expectNoSidewaysScroll(page);

      // Stand up: told to pick a seat, and listed as waiting.
      await ownSeat(page, 3).focus();
      await page.keyboard.press('Enter');
      await page
        .getByRole('dialog', { name: 'Seat 3' })
        .getByRole('button', { name: 'Leave seat' })
        .press('Enter');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(noSeatYet(page)).toBeVisible();
      await expect(count(page)).toHaveText(`${size - 1} of ${size} seated`);
      await expect(page.getByRole('list', { name: 'No seat yet' })).toHaveText(
        'You',
      );
      await expect(action(page, 'Leave seat')).toHaveCount(0);

      // Sit down again; focus stays on the seat.
      await emptySeat(page, 3).press('Enter');
      await expect(ownSeat(page, 3)).toBeFocused();
      await expect(count(page)).toHaveText(`${size} of ${size} seated`);
    });
});
