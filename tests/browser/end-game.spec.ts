// The end of the game with the Night Rite off, at phone and desktop
// width. `ended-no-rite`: good won and the Guardian (a Traveler) also won;
// `voting-no-rite`: Day 1 voting with half the table still to vote.
import { expect, test, type Page } from '@playwright/test';
import {
  askForFeedback,
  DESKTOP,
  boxOf,
  closeNightPopups,
  expectAccessible,
  expectFocusTrapped,
  expectNoSidewaysScroll,
  expectTapHeight,
  onPhone,
  openFixture,
  openSeat,
  openSizedFixture,
  PHONE,
  saveSeat,
  skipTutorials,
  viewAs,
  openTab,
} from './support';

const VERDICT = 'Good Wins';
// Session Recap keeps one sentence, never "also win wins".
const WINNER = /^Good wins and the Traveler Player \d+ \(Guardian\) also wins$/;

/** The ending: the Storyteller's in the Game tab, a player's a page. */
const endingOf = (page: Page) => page.locator('.ending-page');
const tileOf = (page: Page, name: string) =>
  endingOf(page).getByRole('button', { name: new RegExp(`^${name}(,| |$)`) });
const winnersOf = (page: Page) =>
  endingOf(page).getByRole('region', { name: 'Winners' }).getByRole('listitem');

/** Every avatar, hats and hoods included, lies inside its card. */
function clippedAvatars(page: Page) {
  return page.locator('.mvp-candidate').evaluateAll((cards) =>
    cards.flatMap((card) => {
      const box = card.getBoundingClientRect();
      return [...card.querySelectorAll('.portrait-stage, .portrait-stage img')]
        .map((art) => art.getBoundingClientRect())
        .filter(
          (r) =>
            r.top < box.top ||
            r.left < box.left ||
            r.right > box.right ||
            r.bottom > box.bottom,
        )
        .map(() => card.textContent ?? '');
    }),
  );
}

/** Session Recap lists the finished game with its winner. */
async function expectRecap(page: Page) {
  await openTab(page, 'Session Recap');
  const recap = page.getByRole('tabpanel', { name: 'Session Recap' });
  await recap.getByText('Session 1', { exact: true }).click();
  await expect(recap.getByRole('heading', { level: 3 })).toHaveText(WINNER);
}

for (const [width, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(`at ${width} width`, () => {
    test.use({ viewport });

    test(`the Storyteller’s ending names the winners, takes three MVP votes and asks for feedback; Return to lobby brings everyone back${onPhone(width === 'phone')}`, async ({
      page,
    }) => {
      await askForFeedback(page);
      await skipTutorials(page);
      await openFixture(page, 'ended-no-rite');

      const ending = endingOf(page);
      await expect(
        ending.getByRole('heading', { level: 1, name: VERDICT }),
      ).toBeVisible();
      // The winning Traveler stands among the winners with a mark.
      await expect(winnersOf(page)).toHaveCount(9);
      await expect(winnersOf(page).last()).toContainText('Guardian');
      await expect(winnersOf(page).last()).toContainText('Traveler');
      if (width === 'phone') await expectAccessible(page, 'game end');

      // Three votes, each under a lantern, and any of them can be taken back.
      await expect(ending).toContainText('3 votes left');
      for (const n of [2, 5, 10]) await tileOf(page, `Player ${n}`).click();
      await expect(ending).toContainText('0 votes left');
      await expect(ending.locator('.mvp-crown img')).toHaveCount(3);
      await tileOf(page, 'Player 6').click();
      await expect(ending.getByRole('alert')).toContainText(
        'Take one back first: Player 2, Player 5 or Player 10.',
      );
      await tileOf(page, 'Player 5').click();
      await expect(ending).toContainText('1 vote left');
      await tileOf(page, 'Player 6').click();
      await expect(tileOf(page, 'Player 6')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(ending).not.toContainText(/final/i);
      await expect(
        ending.getByRole('complementary', {
          name: 'How was running the game?',
        }),
      ).toBeVisible();
      await expect(ending.locator('.star-row')).toHaveCount(0);

      // The table's other pages stay a tap away.
      await openTab(page, 'Seats');
      await expect(ending).toHaveCount(0);
      await openTab(page, 'Game');

      await ending.getByRole('button', { name: 'Return to lobby' }).click();
      await expect(ending).toHaveCount(0);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Lobby' }),
      ).toBeAttached();
      await expectRecap(page);

      // A player is back in the lobby too, after their own ending.
      await viewAs(page, 'Player 3');
      await expect(
        ending.getByRole('heading', { level: 1, name: VERDICT }),
      ).toBeVisible();
      if (width === 'phone') await expectAccessible(page, 'player ending');
      await expect(ending.getByText('You won', { exact: true })).toBeVisible();
      await expect(winnersOf(page)).toHaveCount(9);
      await expect(
        ending.getByRole('complementary', { name: 'Rate this script' }),
      ).toBeVisible();
      await ending.getByRole('button', { name: 'Return to lobby' }).click();
      await expect(ending).toHaveCount(0);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Lobby' }),
      ).toBeVisible();
      await expectRecap(page);
    });

    test('the Storyteller announces the winners, then corrects the side and a Traveler, and every page follows', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      // `voting-no-rite`: Player 9 is the Guardian, a Traveler.
      await openFixture(page, 'voting-no-rite');
      await openTab(page, 'Controls');
      await page
        .getByRole('button', { name: 'Announce winners', exact: true })
        .click();
      const sheet = page.getByRole('dialog', { name: 'Who won?' });
      const side = (name: string) =>
        sheet
          .getByRole('group', { name: 'The side that won' })
          .getByRole('button', { name: new RegExp(`^${name}`) });
      const traveler = sheet
        .getByRole('group', { name: 'Travelers who win' })
        .getByRole('button', { name: /^Player 9/ });
      const listed = sheet
        .getByRole('region', { name: 'Winners' })
        .getByRole('listitem');
      // No side is filled in, and nothing can be sent without one.
      await expect(side('Good')).toHaveAttribute('aria-pressed', 'false');
      await expect(side('Evil')).toHaveAttribute('aria-pressed', 'false');
      await expect(
        sheet.getByRole('button', { name: 'Choose who won' }),
      ).toBeDisabled();
      await side('Good').click();
      const before = await listed.count();
      const counted = (await traveler.getAttribute('aria-pressed')) === 'true';
      await traveler.click();
      await expect(listed).toHaveCount(before + (counted ? -1 : 1));
      if (counted) await traveler.click();
      await expect(listed.last()).toContainText('Traveler');
      if (width === 'phone') await expectAccessible(page, 'announce winners');
      await expectNoSidewaysScroll(page);
      await sheet.getByRole('button', { name: 'Good wins' }).click();
      await expect(sheet).toBeHidden();

      // The Game tab now holds the ending, and the bar is still there.
      const ending = endingOf(page);
      await expect(
        ending.getByRole('heading', { level: 1, name: VERDICT }),
      ).toBeVisible();
      await expect(winnersOf(page).last()).toContainText('Player 9');
      await tileOf(page, 'Player 2').click();
      await expect(ending).toContainText('2 votes left');

      await ending.getByRole('button', { name: 'Correct the winner' }).click();
      const correct = page.getByRole('dialog', { name: 'Correct the winner' });
      await expect(
        correct.getByRole('button', { name: 'Good wins', exact: true }),
      ).toBeDisabled();
      await correct
        .getByRole('group', { name: 'The side that won' })
        .getByRole('button', { name: /^Evil/ })
        .click();
      await correct
        .getByRole('group', { name: 'Travelers who win' })
        .getByRole('button', { name: /^Player 9/ })
        .click();
      await correct.getByRole('button', { name: 'Evil wins' }).click();
      await expect(correct).toBeHidden();
      await expect(
        ending.getByRole('heading', { level: 1, name: 'Evil Wins' }),
      ).toBeVisible();
      await expect(page.locator('.scene').first()).toHaveAttribute(
        'data-place',
        'evil',
      );
      await expect(winnersOf(page)).toHaveCount(3);
      // The vote given before stays.
      await expect(ending).toContainText('2 votes left');

      await viewAs(page, 'Player 9');
      await expect(
        ending.getByRole('heading', { level: 1, name: 'Evil Wins' }),
      ).toBeVisible();
      await expect(ending.getByText('You lost', { exact: true })).toBeVisible();
      await expect(winnersOf(page)).toHaveCount(3);
    });

    test('executing the Jester ends the game for everyone, with the Jester as the only winner', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      // `day-review`: the votes chose Player 2.
      await openFixture(page, 'day-review');
      const sheet = await openSeat(page, 'Player 2');
      await sheet.getByRole('button', { name: /^Role: / }).click();
      await page.getByRole('radio', { name: 'Jester', exact: true }).click();
      await saveSeat(page, sheet, true);

      // The Storyteller alone reads what the execution would do.
      const note = 'The game ends at once, and the Jester is the only winner.';
      await viewAs(page, 'Player 3');
      await expect(page.locator('main')).not.toContainText(/jester/i);
      await viewAs(page, 'Storyteller');
      await openTab(page, 'Game');
      await expect(page.getByText(note)).toBeVisible();
      await page.getByRole('button', { name: 'Execute Player 2' }).click();

      const ending = endingOf(page);
      for (const [who, result] of [
        ['Player 2', 'You won'],
        ['Player 3', 'You lost'],
      ]) {
        await viewAs(page, who);
        await expect(
          ending.getByRole('heading', { level: 1, name: 'Jester Wins' }),
        ).toBeVisible();
        await expect(ending.getByText(result, { exact: true })).toBeVisible();
        await expect(
          ending
            .getByRole('region', { name: 'The only winner' })
            .getByRole('listitem'),
        ).toHaveCount(1);
        await expect(page.locator('.scene').first()).toHaveAttribute(
          'data-place',
          'jester',
        );
        await expectNoSidewaysScroll(page);
        await ending
          .getByRole('button', { name: 'Close and see the recap' })
          .click();
      }
    });

    test('a player votes, moves and takes back their MVP vote, closes the ending onto the recap and opens it again', async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'ended-no-rite');
      await endingOf(page)
        .getByRole('button', { name: 'Return to lobby' })
        .click();
      await viewAs(page, 'Player 3');
      const ending = page.locator('.ending-page');
      const vote = (name: string) =>
        ending.getByRole('button', { name: new RegExp(`^${name} `) });
      // Their own tile is not there, and nothing calls a vote final.
      await expect(vote('Player 4')).toBeVisible();
      await expect(vote('Player 3')).toHaveCount(0);
      await expect(ending).not.toContainText(/final/i);
      await vote('Player 4').click();
      await vote('Player 5').click();
      await expect(vote('Player 5')).toHaveAttribute('aria-pressed', 'true');
      await expect(vote('Player 4')).toHaveAttribute('aria-pressed', 'false');

      await ending
        .getByRole('button', { name: 'Close and see the recap' })
        .click();
      const recap = page.getByRole('tabpanel', { name: 'Session Recap' });
      await recap.getByText('Session 1', { exact: true }).click();
      await recap
        .getByRole('button', { name: 'Open the ending and MVP vote' })
        .click();
      await expect(vote('Player 5')).toHaveAttribute('aria-pressed', 'true');
      await vote('Player 5').click();
      await expect(vote('Player 5')).toHaveAttribute('aria-pressed', 'false');
    });

    test('at 20 seats the Storyteller reaches every MVP tile with the ways on in view, above the bar', async ({
      page,
    }) => {
      await skipTutorials(page);
      await openSizedFixture(page, 'ended-no-rite', { seats: 20 });
      const ending = endingOf(page);
      const tiles = ending
        .getByRole('group', { name: 'Choose your MVPs' })
        .getByRole('button');
      await expect(tiles).toHaveCount(20);
      // Four tiles to a row; the role stands on each beside its color.
      const tops = await tiles.evaluateAll((all) =>
        all.slice(0, 5).map((tile) => tile.getBoundingClientRect().top),
      );
      expect(new Set(tops.slice(0, 4)).size).toBe(1);
      expect(tops[4]).toBeGreaterThan(tops[0]);
      await expect(tiles.locator('.role-icon')).toHaveCount(20);
      expect(await clippedAvatars(page)).toEqual([]);

      const bar =
        width === 'phone'
          ? (await boxOf(page.locator('.shell-nav'))).y
          : page.viewportSize()!.height;
      for (const tile of [tiles.first(), tiles.last()]) {
        await expectTapHeight(tile);
        await tile.click();
        await expect(tile).toHaveAttribute('aria-pressed', 'true');
        for (const name of ['Return home', 'Return to lobby']) {
          const way = ending.getByRole('button', { name });
          await expect(way).toBeInViewport({ ratio: 1 });
          const box = await boxOf(way);
          expect(box.y + box.height).toBeLessThanOrEqual(bar);
        }
      }
      await expectNoSidewaysScroll(page);
    });

    test('keyboard focus stays inside the winners’ sheet and a player’s sheet', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'voting-no-rite');
      const sheet = await openSeat(page, 'Player 12');
      await expectFocusTrapped(sheet, 45);
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();

      await openTab(page, 'Controls');
      const announce = page.getByRole('button', {
        name: 'Announce winners',
        exact: true,
      });
      await announce.click();
      const winners = page.getByRole('dialog', { name: 'Who won?' });
      await expectFocusTrapped(winners, 20);
      await page.keyboard.press('Escape');
      await expect(winners).toBeHidden();
      await expect(announce).toBeFocused();
    });
  });

test.describe('at 320 by 600 with 20 players', () => {
  test.use({ viewport: { width: 320, height: 600 } });

  test('a player reaches every MVP tile, three to a row, with both return buttons on screen', async ({
    page,
  }) => {
    await skipTutorials(page);
    await openSizedFixture(page, 'ended-no-rite', { seats: 20 });
    await endingOf(page)
      .getByRole('button', { name: 'Return to lobby' })
      .click();
    await viewAs(page, 'Player 3');
    const ending = page.locator('.ending-page');
    const tiles = ending
      .getByRole('group', { name: 'Choose your MVP' })
      .getByRole('button');
    await expect(tiles).toHaveCount(19);
    const tops = await tiles.evaluateAll((all) =>
      all.slice(0, 4).map((tile) => tile.getBoundingClientRect().top),
    );
    expect(new Set(tops.slice(0, 3)).size).toBe(1);
    expect(tops[3]).toBeGreaterThan(tops[0]);
    for (const tile of [tiles.first(), tiles.last()]) {
      await expectTapHeight(tile);
      await tile.click();
      await expect(tile).toHaveAttribute('aria-pressed', 'true');
      for (const name of ['Leave lobby', 'Return to lobby'])
        await expect(ending.getByRole('button', { name })).toBeInViewport({
          ratio: 1,
        });
    }
    await expect(tiles.first()).toHaveAttribute('aria-pressed', 'false');
    await expectNoSidewaysScroll(page);
  });
});
