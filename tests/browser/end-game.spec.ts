// The end of the game with the Night Rite off, at phone and desktop
// width. `ended-no-rite`: good won and the Guardian (a Traveler) also won;
// `voting-no-rite`: Day 1 voting with half the table still to vote.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  DESKTOP,
  expectAccessible,
  expectFocusTrapped,
  expectNoSidewaysScroll,
  expectTapHeight,
  onPhone,
  openFixture,
  openSizedFixture,
  PHONE,
  seatRow,
  skipTutorials,
  viewAs,
  openTab,
} from './support';

// The popup's short verdict, with the Traveler result on its own line.
const VERDICT = 'Good Wins';
const TRAVELER = /^The Traveler Player \d+ \(Guardian\) also wins\.$/;
// Session Recap keeps one sentence, never "also win wins".
const WINNER = /^Good wins and the Traveler Player \d+ \(Guardian\) also wins$/;

/** The game-end popup, named by its verdict. */
const gameEnd = (page: Page) => page.getByRole('dialog', { name: / Wins$/ });

/** Text in the verdict, the MVP prompt and the MVP cards below 4.5:1. */
function lowContrast(popup: Locator) {
  return popup.evaluate((root) => {
    // rgb() holds 0-255 channels; color(srgb …), from color-mix(), holds 0-1.
    const parse = (value: string) => {
      const n = value.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0];
      const scale = value.startsWith('color(') ? 255 : 1;
      return { rgb: n.slice(0, 3).map((v) => v * scale), a: n[3] ?? 1 };
    };
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const backdrop = (el: Element) => {
      for (let node: Element | null = el; node; node = node.parentElement) {
        const colour = parse(getComputedStyle(node).backgroundColor);
        if (colour.a >= 0.99) return colour.rgb;
      }
      return [0, 0, 0];
    };
    const low: string[] = [];
    const scopes = root.querySelectorAll(
      '.game-end-verdict, .mvp-prompt, .mvp-list',
    );
    for (const scope of scopes) {
      const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const el = node.parentElement;
        if (!node.textContent?.trim() || !el || el.closest('.sr-only'))
          continue;
        const [light, dark] = [
          luminance(parse(getComputedStyle(el).color).rgb),
          luminance(backdrop(el)),
        ].sort((a, b) => b - a);
        const ratio = (light + 0.05) / (dark + 0.05);
        if (ratio < 4.5) low.push(`${ratio.toFixed(2)} ${node.textContent}`);
      }
    }
    return low;
  });
}

/** Every avatar, hats and hoods included, lies inside its card. */
function clippedAvatars(popup: Locator) {
  return popup.locator('.mvp-candidate').evaluateAll((cards) =>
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

    test(`the game-end popup names the winner, takes MVP votes and asks for feedback; Return to lobby brings everyone back${onPhone(width === 'phone')}`, async ({
      page,
    }) => {
      // Feedback prompts go to a random sample (lib/feedback/client.ts).
      // Keep Math.random below every sample rate so this browser is asked.
      await page.addInitScript(() => {
        const random = Math.random;
        Math.random = () => random() * 0.25;
      });
      await skipTutorials(page);
      await openFixture(page, 'ended-no-rite');

      const popup = gameEnd(page);
      await expect(popup.getByRole('heading', { level: 2 })).toHaveText(
        VERDICT,
      );
      await expect(popup.getByText(TRAVELER)).toBeVisible();
      // MVP voting: the Storyteller has three votes.
      await expect(popup).toContainText('3 of 3 votes remaining.');
      if (width === 'phone') await expectAccessible(page, 'game end');
      const mvp = popup.getByRole('button', { name: /^Player 2 / });
      await mvp.click();
      await expect(mvp).toHaveAttribute('aria-pressed', 'true');
      await expect(popup).toContainText('2 of 3 votes remaining.');
      await expect(
        popup.getByRole('complementary', { name: 'How was running the game?' }),
      ).toBeVisible();

      await popup.getByRole('button', { name: 'Return to lobby' }).click();
      await expect(popup).toBeHidden();
      await expect(
        page.getByRole('heading', { level: 1, name: 'Lobby' }),
      ).toBeVisible();
      await expectRecap(page);

      // A player is back in the lobby too, after their own ending.
      await viewAs(page, 'Player 3');
      const ending = page.locator('.ending-page');
      await expect(
        ending.getByRole('heading', { level: 1, name: VERDICT }),
      ).toBeVisible();
      await expect(popup).toHaveCount(0);
      if (width === 'phone') await expectAccessible(page, 'player ending');
      await expect(ending.getByText('You won', { exact: true })).toBeVisible();
      // The winning Traveler stands among the winners with a mark.
      const winners = ending.getByRole('region', { name: 'Winners' });
      await expect(
        winners.getByRole('listitem').filter({ hasText: 'Guardian' }),
      ).toContainText('Traveler');
      await expect(winners.getByRole('listitem')).toHaveCount(9);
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

    test('a player votes, moves and takes back their MVP vote, closes the ending onto the recap and opens it again', async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'ended-no-rite');
      await gameEnd(page)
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

    test('at 20 seats the Storyteller’s verdict, the votes left and the Return buttons stay in view while the MVP cards scroll, with whole avatars and readable text', async ({
      page,
    }) => {
      await skipTutorials(page);
      await openSizedFixture(page, 'ended-no-rite', { seats: 20 });
      const popup = gameEnd(page);
      const cards = popup.getByRole('button', { name: /^Player \d+/ });
      await expect(cards).toHaveCount(20);

      for (const fixed of [
        popup.getByRole('heading', { level: 2, name: VERDICT }),
        // Twenty seats deal two Travelers, so the line may be plural.
        popup.getByText(/^The Travelers? .+ also wins?\.$/),
        popup.getByText('3 of 3 votes remaining.'),
        popup.getByRole('button', { name: 'Return home' }),
        popup.getByRole('button', { name: 'Return to lobby' }),
      ])
        await expect(fixed).toBeInViewport({ ratio: 1 });
      await expectNoSidewaysScroll(page);

      // Four cards to a row; the team is a word as well as a colour.
      const tops = await cards.evaluateAll((all) =>
        all.slice(0, 5).map((card) => card.getBoundingClientRect().top),
      );
      expect(new Set(tops.slice(0, 4)).size).toBe(1);
      expect(tops[4]).toBeGreaterThan(tops[0]);
      await expect(
        popup.locator('.mvp-team', { hasText: 'Good' }),
      ).not.toHaveCount(0);
      await expect(
        popup.locator('.mvp-team', { hasText: 'Evil' }),
      ).not.toHaveCount(0);
      await expect(
        popup.locator('.mvp-team', { hasText: 'Traveler' }),
      ).not.toHaveCount(0);

      expect(await clippedAvatars(popup)).toEqual([]);
      expect(await lowContrast(popup)).toEqual([]);

      // The last card scrolls into view inside the popup, takes a vote and
      // leaves the buttons where they were.
      const last = cards.last();
      await expectTapHeight(last);
      await last.click();
      await expect(last).toHaveAttribute('aria-pressed', 'true');
      await expect(popup.getByText('2 of 3 votes remaining.')).toBeInViewport({
        ratio: 1,
      });
      await expect(
        popup.getByRole('button', { name: 'Return to lobby' }),
      ).toBeInViewport({ ratio: 1 });
      expect(await clippedAvatars(popup)).toEqual([]);
    });

    test('keyboard focus stays inside the game-end popup and a table action dialog', async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'ended-no-rite');
      await expectFocusTrapped(gameEnd(page), 45);

      // The Storyteller edits a seat while the vote runs.
      await openFixture(page, 'voting-no-rite');
      const row = await seatRow(page, 'Player 12');
      const name = 'Edit seat 12 · Player 12';
      await row.getByRole('button', { name, exact: true }).click();
      const edit = page.getByRole('dialog', { name });
      await expectFocusTrapped(edit, 45);
      await page.keyboard.press('Escape');
      await expect(edit).toBeHidden();
    });
  });

test.describe('at 320 by 600 with 20 players', () => {
  test.use({ viewport: { width: 320, height: 600 } });

  test('a player reaches every MVP tile, three to a row, with both return buttons on screen', async ({
    page,
  }) => {
    await skipTutorials(page);
    await openSizedFixture(page, 'ended-no-rite', { seats: 20 });
    await gameEnd(page)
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
