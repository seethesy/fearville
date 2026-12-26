// The Storyteller places the role set on seats by hand in the Setup tab's
// Seats step: tap a role in To place and then a player, drag it there, or do
// the same from the keyboard. A role moved onto a player who has one swaps
// the two at once, and a role goes back to the tray by a tap or a drag.
// Nothing places roles at random. The tray counts what is left and goes away
// once it is empty; the seat order changes here as on the Lobby tab and
// nobody is removed here. The step's mark clears once every role and curse is
// placed. Phone (390×844) and
// desktop width.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  PHONE,
  chooseFromDropdown,
  expectNoSidewaysScroll,
  openSetupStep,
  openSizedFixture,
  placeRoleSet,
  skipTutorials,
} from './support';

const WIDE = { width: 1440, height: 900 };
const seatsStep = (page: Page) =>
  page.getByRole('region', { name: 'Seats step' });
const toPlace = (page: Page) =>
  seatsStep(page).getByRole('region', { name: 'To place' });
const seatOrder = (page: Page) =>
  seatsStep(page).getByRole('list', { name: 'Seat order' });
const row = (page: Page, name: string) =>
  seatOrder(page)
    .getByRole('listitem')
    .filter({
      has: page.locator('.player-row-name', {
        hasText: new RegExp(`^${name}$`),
      }),
    });
/** A role or curse chip by its name, wherever it is in `scope`. */
const chip = (scope: Locator, name: string) =>
  scope.getByRole('button', { name: new RegExp(`^${name}, `) });
/**
 * Drag a chip onto a seat. The source and the seat are scrolled into the
 * middle of a phone's screen first, clear of the tab bar.
 */
async function drag(source: Locator, seat: Locator) {
  await source.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await source.dragTo(seat);
}
const seatsMark = (page: Page) =>
  page
    .getByRole('navigation', { name: 'Setup steps' })
    .getByRole('button', { name: /^Seats,/ });

for (const [label, size] of [
  ['phone', PHONE],
  ['desktop', WIDE],
] as const)
  test(`${label}: roles go on seats by tap, drag and keyboard, a taken seat swaps, and the mark clears once all is placed`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await skipTutorials(page);
    await page.setViewportSize(size);
    // A 9-seat Standard lobby. "Fear and fire": nine roles and the
    // Fractured curse.
    await openSizedFixture(page, 'lobby', { seats: 9, script: 'horrors' });
    await openSetupStep(page, 'Roles');
    await chooseFromDropdown(page, 'Preset', 'Fear and fire');
    await openSetupStep(page, 'Seats');

    // Nothing offers to place roles at random.
    await expect(page.getByText(/Shuffle onto seats/)).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: /Shuffle onto|Randomly assign/ }),
    ).toHaveCount(0);

    // To place: how many are left and a chip per role and curse.
    const left = (n: number) =>
      expect(toPlace(page).getByRole('heading')).toHaveText(`To place ${n}`);
    await left(10);
    await expect(toPlace(page).getByRole('button')).toHaveCount(10);
    await expect(seatsMark(page)).toHaveAccessibleName(
      'Seats, something left to do',
    );

    // Tap, then tap: the Doctor on Player 1.
    await chip(toPlace(page), 'Doctor').click();
    await expect(chip(toPlace(page), 'Doctor')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await row(page, 'Player 1')
      .getByRole('button', { name: 'Place Doctor on Player 1' })
      .click();
    await expect(
      row(page, 'Player 1').getByRole('button', {
        name: 'Doctor, on Player 1',
      }),
    ).toBeVisible();
    await left(9);
    await expectNoSidewaysScroll(page);

    // Drag: the Monster onto Player 2.
    await drag(chip(toPlace(page), 'Monster'), row(page, 'Player 2'));
    await expect(
      row(page, 'Player 2').getByRole('button', {
        name: 'Monster, on Player 2',
      }),
    ).toBeVisible();

    // Keyboard: Enter holds the Judge, Escape lets go, Enter on a seat's
    // Place button puts it there and focus follows the chip to its seat.
    const judge = chip(toPlace(page), 'Judge');
    await judge.focus();
    await page.keyboard.press('Enter');
    await expect(judge).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(judge).toHaveAttribute('aria-pressed', 'false');
    await expect(judge).toBeFocused();
    await page.keyboard.press('Enter');
    await row(page, 'Player 3')
      .getByRole('button', { name: 'Place Judge on Player 3' })
      .focus();
    await page.keyboard.press('Enter');
    const placed = row(page, 'Player 3').getByRole('button', {
      name: 'Judge, on Player 3',
    });
    await expect(placed).toBeVisible();
    await expect(placed).toBeFocused();

    // A role dropped on a taken seat swaps: both seats change at once.
    await drag(
      row(page, 'Player 1').getByRole('button', {
        name: 'Doctor, on Player 1',
      }),
      row(page, 'Player 2'),
    );
    await expect(
      row(page, 'Player 1').getByRole('button', {
        name: 'Monster, on Player 1',
      }),
    ).toBeVisible();
    await expect(
      row(page, 'Player 2').getByRole('button', {
        name: 'Doctor, on Player 2',
      }),
    ).toBeVisible();
    // The same by tapping: the Monster back onto Player 2's Doctor.
    await row(page, 'Player 1')
      .getByRole('button', { name: 'Monster, on Player 1' })
      .click();
    await row(page, 'Player 2')
      .getByRole('button', { name: 'Place Monster on Player 2' })
      .click();
    await expect(
      row(page, 'Player 2').getByRole('button', {
        name: 'Monster, on Player 2',
      }),
    ).toBeVisible();
    await expect(
      row(page, 'Player 1').getByRole('button', {
        name: 'Doctor, on Player 1',
      }),
    ).toBeVisible();

    // Back to the tray: by a tap on the Judge and the tray, then by a drag.
    await placed.click();
    await toPlace(page)
      .getByRole('button', { name: 'Take Judge off Player 3' })
      .click();
    await expect(judge).toHaveAccessibleName('Judge, not placed');
    await expect(row(page, 'Player 3')).toContainText('No role');
    await left(8);
    await drag(chip(row(page, 'Player 1'), 'Doctor'), toPlace(page));
    await expect(chip(toPlace(page), 'Doctor')).toHaveAccessibleName(
      'Doctor, not placed',
    );
    await left(9);

    // The seat order changes here as on the Lobby tab; nobody is removed.
    await expect(
      seatsStep(page).getByRole('button', { name: /^Remove / }),
    ).toHaveCount(0);
    const handle = seatsStep(page).getByRole('button', {
      name: 'Move Player 2, seat 2',
      exact: true,
    });
    await handle.focus();
    await page.keyboard.press('ArrowUp');
    await expect(
      seatOrder(page).locator('.player-row-name').first(),
    ).toHaveText('Player 2');
    // The role stays with its player.
    await expect(
      row(page, 'Player 2').getByRole('button', {
        name: 'Monster, on Player 2',
      }),
    ).toBeVisible();

    // Every role, then the curse on a Villager: the mark clears.
    await placeRoleSet(page);
    await expect(toPlace(page)).toHaveCount(0);
    await expect(seatsMark(page)).toHaveAccessibleName('Seats, done');
    await expectNoSidewaysScroll(page);
  });
