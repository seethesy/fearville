// AC1: a finished game shows the game-end popup with the Storyteller rating
// (RecapRating) and the after-game feedback prompt (InlineFeedback).
import { expect, test } from '@playwright/test';
import { openFixture } from './support';

test('game-end popup shows the Storyteller rating and the feedback prompt', async ({
  page,
}) => {
  // Feedback prompts go to a random sample (PROMPT_RULES in
  // lib/feedback/client.ts, at least 1 in 3). Keep Math.random below every
  // sample rate so this fresh browser is always asked.
  await page.addInitScript(() => {
    const random = Math.random;
    Math.random = () => random() * 0.25;
  });
  // The `recap` fixture: a finished game returned to the lobby.
  await openFixture(page, 'recap');

  const popup = page.getByRole('dialog', { name: /wins$/ });
  await expect(popup).toBeVisible();
  // Storyteller rating block: the Storyteller's own explanation, or the
  // sign-in invitation for a browser without an account.
  await expect(
    popup.getByText(/^(rate your storyteller|your rating)$/i),
  ).toBeVisible();
  // After-game feedback prompt: an InlineFeedback card titled by its form.
  await expect(
    popup.getByRole('complementary', {
      name: /how was running the game|rate this script|how was the game/i,
    }),
  ).toBeVisible();
});
