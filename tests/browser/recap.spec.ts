// A finished game asks its Storyteller for feedback on running it
// (InlineFeedback), and never to rate themselves.
import { expect, test } from '@playwright/test';
import { askForFeedback, openFixture } from './support';

test('the Storyteller’s ending asks how running the game was, not for a rating', async ({
  page,
}) => {
  await askForFeedback(page);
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
