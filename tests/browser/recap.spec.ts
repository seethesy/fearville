// A finished game asks its Storyteller for feedback on running it
// (InlineFeedback), and never to rate themselves.
import { expect, test } from '@playwright/test';
import { openFixture } from './support';

test('the Storyteller’s ending asks how running the game was, not for a rating', async ({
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

  const ending = page.locator('.ending-page');
  await expect(
    ending.getByRole('complementary', { name: 'How was running the game?' }),
  ).toBeVisible();
  await expect(
    ending.getByText(/rate your storyteller|your rating/i),
  ).toHaveCount(0);
  await expect(ending.locator('.star-row')).toHaveCount(0);
});
