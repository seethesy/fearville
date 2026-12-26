// The accessibility tree of six key screens at phone size, compared with the
// committed text snapshots beside this file: a heading that changes level, a
// dialog or list that loses its role or a control that is renamed fails with
// a diff. Something added to a screen passes. Fixture tables only.
// docs/testing.md says how to update a snapshot.
import { expect, test, type Page } from '@playwright/test';
import {
  askForFeedback,
  PHONE,
  closeNightPopups,
  nightTaskPlayer,
  openFixture,
  openSetupStep,
  openTab,
  skipTutorials,
  viewAs,
} from './support';

test.use({ viewport: PHONE });

const main = (page: Page) => page.getByRole('main');

test.beforeEach(async ({ page }) => {
  await skipTutorials(page);
  await closeNightPopups(page);
});

test('the lobby and the Storyteller’s setup keep their structure', async ({
  page,
}) => {
  await openFixture(page, 'lobby');
  await openSetupStep(page, 'Roles');
  await expect(main(page)).toMatchAriaSnapshot({ name: 'setup.aria.yml' });

  await openTab(page, 'Lobby');
  await viewAs(page, 'Player 3');
  // The vigil and its puzzle are drawn at random.
  await page.addStyleTag({
    content: '[aria-label="Night Rite"] { display: none !important; }',
  });
  await expect(main(page)).toMatchAriaSnapshot({ name: 'lobby.aria.yml' });
});

test('a night choice and the notes keep their structure', async ({ page }) => {
  await openFixture(page, 'night-2-no-rite');
  await viewAs(page, await nightTaskPlayer(page, 'Monster'));
  await expect(main(page)).toMatchAriaSnapshot({
    name: 'night-choice.aria.yml',
  });
  await openTab(page, 'Notes');
  await expect(main(page)).toMatchAriaSnapshot({ name: 'notes.aria.yml' });
});

test('a day vote keeps its structure', async ({ page }) => {
  await openFixture(page, 'voting-no-rite');
  await viewAs(page, 'Player 7');
  await expect(main(page)).toMatchAriaSnapshot({ name: 'day-vote.aria.yml' });
});

test('the game end keeps its structure', async ({ page }) => {
  await askForFeedback(page);
  await openFixture(page, 'ended-no-rite');
  await expect(page.locator('.ending-page')).toMatchAriaSnapshot({
    name: 'game-end.aria.yml',
  });
});
