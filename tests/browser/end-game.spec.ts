// FEAR-76: the end of the game with the Night Rite off, at phone and desktop
// width. `ended-no-rite`: good won and the Guardian (a Traveler) also won;
// `voting-no-rite`: Day 1 voting with half the table still to vote.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  expectFocusTrapped,
  openFixture,
  PHONE,
  skipTutorials,
  viewAs,
} from './support';

// FEAR-17: one sentence, never "also win wins".
const WINNER = /^Good wins and the Traveler Player \d+ \(Guardian\) also wins$/;

/** The game-end popup, named by its winner sentence. */
const gameEnd = (page: Page) => page.getByRole('dialog', { name: /wins$/ });

/** Session Recap lists the finished game with its winner. */
async function expectRecap(page: Page) {
  await page.getByRole('tab', { name: 'Session Recap' }).click();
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

    test('the game-end popup names the winner, takes MVP votes and asks for feedback; Return to lobby brings everyone back', async ({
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
      await expect(popup.getByRole('heading', { level: 2 })).toHaveText(WINNER);
      // MVP voting: the Storyteller has three votes.
      await expect(popup).toContainText('3 of 3 votes remaining.');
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
        page.getByRole('heading', { level: 1, name: 'Gather your town.' }),
      ).toBeVisible();
      await expectRecap(page);

      // A player is back in the lobby too, after their own popup.
      await viewAs(page, 'Player 3');
      await expect(popup.getByRole('heading', { level: 2 })).toHaveText(WINNER);
      await expect(popup).toContainText('1 of 1 votes remaining.');
      await expect(
        popup.getByRole('button', { name: /^Player 3 · you / }),
      ).toBeDisabled();
      await expect(
        popup.getByRole('complementary', { name: 'Rate this script' }),
      ).toBeVisible();
      await popup.getByRole('button', { name: 'Return to lobby' }).click();
      await expect(popup).toBeHidden();
      await expect(
        page.getByRole('heading', { level: 1, name: 'Gather your town.' }),
      ).toBeVisible();
      await expectRecap(page);
    });

    test('keyboard focus stays inside the game-end popup and the vote dialog', async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'ended-no-rite');
      await expectFocusTrapped(gameEnd(page), 45);

      // Player 12 has not voted yet (the fixture's first five voters have).
      await openFixture(page, 'voting-no-rite');
      await viewAs(page, 'Player 12');
      await page.getByRole('button', { name: 'Cast your vote' }).click();
      const vote = page.getByRole('dialog', { name: 'Cast your vote' });
      await expectFocusTrapped(vote, 45);
      await page.keyboard.press('Escape');
      await expect(vote).toBeHidden();
    });
  });
