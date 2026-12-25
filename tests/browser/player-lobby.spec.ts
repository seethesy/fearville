// A seated player's lobby while they wait for the deal: the seating circle
// first with their own seat lit, their seat card naming the Storyteller, then
// Leave seat, Invite a friend and Browse this script's roles, and everyone at
// the table. Phone (390×844) and desktop width, through the Sandbox point of
// view switcher.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  expectAccessible,
  expectNoSidewaysScroll,
  expectTapHeight,
  onPhone,
  openFixture,
  openSizedFixture,
  skipTutorials,
  viewAs,
} from './support';

const circle = (page: Page) =>
  page.getByRole('region', { name: 'The table', exact: true });
const seatCard = (page: Page) =>
  page.getByRole('region', { name: /^(Seat \d+ · you|Choose a seat)$/ });
const roster = (page: Page) =>
  page.getByRole('region', { name: 'At the table', exact: true });
const action = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const ACTIONS = ['Leave seat', 'Invite a friend', 'Browse this script’s roles'];

/**
 * Where the lobby's parts stand, in px from the top of the page scrolled to
 * the top, as a real table shows them: without the Sandbox's point of view
 * toolbar. `fold` is the bottom of what shows without scrolling: the top of
 * the phone's floating bar, or the bottom of the window.
 */
async function layout(page: Page) {
  return page.evaluate((actions) => {
    window.scrollTo(0, 0);
    const toolbar = document.querySelector<HTMLElement>('.sandbox-toolbar');
    toolbar?.style.setProperty('display', 'none');
    const box = (el: Element | null | undefined) => {
      const r = el!.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    };
    const buttons = [...document.querySelectorAll('.lobby-actions button')];
    const bar = document.querySelector('.shell-nav')!;
    const floating = getComputedStyle(bar).position === 'fixed';
    const result = {
      circle: box(document.querySelector('.lobby-table')),
      card: box(document.querySelector('.lobby-you')),
      line: box(document.querySelector('.lobby-you p')),
      roster: box(document.querySelector('.lobby-roster')),
      actions: actions.map((name) =>
        box(buttons.find((b) => b.textContent?.trim() === name)),
      ),
      rite: document.querySelector('.night-rite')
        ? box(document.querySelector('.night-rite'))
        : null,
      fold: floating ? bar.getBoundingClientRect().top : window.innerHeight,
      screen: window.innerHeight,
    };
    toolbar?.style.removeProperty('display');
    return result;
  }, ACTIONS);
}

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test(`the circle, the seat card and the Storyteller line come first, then the actions and everyone at the table${onPhone(label === 'phone')}`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'lobby');
      await viewAs(page, 'Player 3');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lobby');

      // The player's own seat is lit; the table is full, so no seat is open.
      await expect(circle(page)).toBeVisible();
      const own = circle(page).locator('.lobby-spot.is-me');
      await expect(own).toHaveCount(1);
      await expect(own).toHaveText('Seat 3: Player 3 (you)');
      await expect(circle(page).getByRole('button')).toHaveCount(0);
      await expect(circle(page)).toContainText('Tap an empty seat to move');

      await expect(
        seatCard(page).getByRole('heading', { name: 'Seat 3 · you' }),
      ).toBeVisible();
      await expect(seatCard(page).locator('p')).toHaveText(
        /^Waiting for .+ to deal the roles\.$/,
      );

      // Every seated player, in seat order.
      await expect(roster(page)).toContainText('12 of 12 seated');
      const people = roster(page).getByRole('listitem');
      await expect(people).toHaveCount(12);
      await expect(people.nth(2)).toContainText('Player 3');
      await expect(people.nth(2)).toContainText('Seat 3');

      for (const name of ACTIONS) await expectTapHeight(action(page, name));
      await expectNoSidewaysScroll(page);
      if (label === 'phone') await expectAccessible(page, 'lobby player');

      const at = await layout(page);
      // AC: the circle, the seat card and the line naming the Storyteller
      // show without scrolling; the actions within one screen of scrolling.
      for (const part of [at.circle, at.card, at.line])
        expect(part.bottom).toBeLessThanOrEqual(at.fold);
      for (const button of at.actions)
        expect(button.bottom).toBeLessThanOrEqual(at.fold + at.screen);
      // The Night Rite vigil follows the lobby.
      if (at.rite) expect(at.rite.top).toBeGreaterThan(at.roster.bottom);
      if (label === 'desktop')
        // The circle stands left of the seat card.
        expect(at.circle.right).toBeLessThanOrEqual(at.card.left);
      else expect(at.circle.bottom).toBeLessThanOrEqual(at.card.top);

      // Invite a friend opens the code and, signed in, the friends list.
      const invite = action(page, 'Invite a friend');
      await expect(invite).toHaveAttribute('aria-expanded', 'false');
      await invite.click();
      await expect(invite).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByText(/^Friends join with the code/)).toBeVisible();
      await invite.click();
      await expect(page.getByText(/^Friends join with the code/)).toBeHidden();

      // Cosmetic and Session Recap stay a tap away.
      const tabs = page.getByRole('tablist', { name: 'Game navigation' });
      await expect(tabs.getByRole('tab', { name: 'Cosmetic' })).toBeVisible();
      await expect(tabs.getByRole('tab', { name: /Recap/ })).toBeVisible();

      // Browse this script's roles opens the Rules tab.
      await action(page, 'Browse this script’s roles').click();
      await expect(tabs.getByRole('tab', { name: 'Rules' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(
        page.getByRole('heading', { name: 'Rules & roles' }),
      ).toBeVisible();
    });
  });

test.describe('phone', () => {
  test.use({ viewport: PHONE });

  test('at twenty seats every open seat is a 44 px target clear of its neighbours, and a player leaves a seat and claims it again', async ({
    page,
  }) => {
    await skipTutorials(page);
    await openSizedFixture(page, 'lobby', { seats: 20, script: 'horrorsPlus' });
    await viewAs(page, 'Player 3');
    await expect(roster(page)).toContainText('20 of 20 seated');

    await action(page, 'Leave seat').click();
    await expect(
      seatCard(page).getByRole('heading', { name: 'Choose a seat' }),
    ).toBeVisible();
    await expect(action(page, 'Leave seat')).toHaveCount(0);
    await expect(roster(page)).toContainText('19 of 20 seated');
    const claim = page.getByRole('button', {
      name: 'Claim seat 3',
      exact: true,
    });
    await expectTapHeight(claim);

    // No two seats of the ring overlap.
    const spots = await circle(page)
      .locator('.lobby-spot')
      .evaluateAll((all) =>
        all.map((el) => {
          const r = el.getBoundingClientRect();
          return {
            x: r.left + r.width / 2,
            y: r.top + r.height / 2,
            size: r.width,
          };
        }),
      );
    expect(spots).toHaveLength(20);
    expect(Math.min(...spots.map((s) => s.size))).toBeGreaterThanOrEqual(44);
    for (const [i, a] of spots.entries()) {
      const b = spots[(i + 1) % spots.length];
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.size);
    }

    await claim.click();
    await expect(
      seatCard(page).getByRole('heading', { name: 'Seat 3 · you' }),
    ).toBeVisible();
    await expect(roster(page)).toContainText('20 of 20 seated');
  });
});
