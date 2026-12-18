// A player's vote on phones and desktop. The vote dialog opens on
// Abstain, the vote button stays beside the player's vote status
//, and a dead player's counted yes spends their dead vote.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  SMALL_PHONE,
  boxOf,
  closeNightPopups,
  expectNoSidewaysScroll,
  expectWithinWidth,
  openFixture,
  skipTutorials,
  viewAs,
  openTab,
} from './support';

/** The vote button sits beside the status line, inside the same callout. */
async function expectVoteButtonBesideStatus(page: Page, status: string) {
  const line = page.getByText(status, { exact: true });
  const callout = page.locator('.ballot-status').filter({ has: line });
  const button = callout.getByRole('button', {
    name: /^(Cast your vote|Change your vote)$/,
  });
  await expectWithinWidth(button);
  // Measure again until the layout settles: role tips and the Night Rite
  // panel above can still be rendering and move the callout.
  await expect(async () => {
    const box = await boxOf(callout);
    const text = await boxOf(line);
    const control = await boxOf(button);
    for (const inner of [text, control]) {
      expect(inner.x).toBeGreaterThanOrEqual(box.x - 1);
      expect(inner.x + inner.width).toBeLessThanOrEqual(box.x + box.width + 1);
      expect(inner.y).toBeGreaterThanOrEqual(box.y - 1);
      expect(inner.y + inner.height).toBeLessThanOrEqual(
        box.y + box.height + 1,
      );
    }
    // Beside the status on a wide screen, or directly under it on a phone,
    // and never pushed below the live vote list.
    const nextTo =
      control.y < text.y + text.height && text.y < control.y + control.height;
    const below = control.y >= text.y + text.height - 1;
    expect(nextTo || below, 'vote button is beside or under its status').toBe(
      true,
    );
    expect(control.y - (text.y + text.height)).toBeLessThanOrEqual(24);
    const list = await boxOf(page.getByRole('region', { name: 'Live votes' }));
    expect(control.y + control.height).toBeLessThanOrEqual(list.y);
  }).toPass({ timeout: 10_000 });
}

/** Open the vote dialog from the status callout and send one choice. */
async function vote(page: Page, choice: 'Yes' | 'No', opensOn: string) {
  await page
    .getByRole('button', { name: /^(Cast your vote|Change your vote)$/ })
    .click();
  const dialog = page.getByRole('dialog', {
    name: /^(Cast your vote|Change your vote)$/,
  });
  const choices = dialog.getByRole('group', { name: 'Vote' });
  await expect(choices).toBeVisible();
  await expectWithinWidth(choices);
  for (const name of ['Yes', 'No', 'Abstain'])
    await expect(
      choices.getByRole('button', { name, exact: true }),
    ).toHaveAttribute('aria-pressed', String(name === opensOn));
  await choices.getByRole('button', { name: choice, exact: true }).click();
  await expect(
    choices.getByRole('button', { name: choice, exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await dialog
    .getByRole('button', { name: /^(Cast your vote|Change your vote)$/ })
    .click();
  await expect(dialog).toBeHidden();
}

for (const [label, viewport] of [
  ['phone', PHONE],
  ['small phone', SMALL_PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('a player votes yes, then changes to no, beside their vote status', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      // Half the table has voted; Player 7 has not.
      await openFixture(page, 'voting');
      await viewAs(page, 'Player 7');
      await expect(
        page.getByRole('heading', { name: 'Player 2 is nominated' }),
      ).toBeVisible();
      await expectVoteButtonBesideStatus(
        page,
        'Your vote has not been submitted.',
      );

      // The dialog opens on Abstain, not on a recorded choice.
      await vote(page, 'Yes', 'Abstain');
      await expect(page.getByText('Your vote: YES')).toBeVisible();
      await expectVoteButtonBesideStatus(page, 'Your vote: YES');
      const row = page
        .getByRole('region', { name: 'Live votes' })
        .locator('.membership-row')
        .filter({ hasText: /^Player 7/ });
      await expect(row.getByRole('strong')).toHaveText('Yes');

      // Changing the vote opens on the recorded Yes.
      await vote(page, 'No', 'Yes');
      await expect(page.getByText('Your vote: NO')).toBeVisible();
      await expectVoteButtonBesideStatus(page, 'Your vote: NO');
      await expect(row.getByRole('strong')).toHaveText('No');
      await expectNoSidewaysScroll(page);
    });
  });

test.describe('phone', () => {
  test.use({ viewport: PHONE });

  test('a dead player’s counted yes spends their dead vote', async ({
    page,
  }) => {
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'voting');

    // The Storyteller marks Player 7 dead; their dead vote is still there.
    await page.getByRole('tab', { name: 'Seats' }).click();
    const seat = page
      .getByRole('tabpanel', { name: 'Seats' })
      .locator('.seat-item')
      .filter({ has: page.getByText('Player 7', { exact: true }) });
    // A phone row opens to show its actions.
    await seat.locator('.seat-item-head').click();
    await seat
      .getByRole('button', { name: 'Edit seat 7 · Player 7', exact: true })
      .click();
    const edit = page.getByRole('dialog', { name: 'Edit seat 7 · Player 7' });
    const alive = edit.getByRole('checkbox', { name: 'Alive', exact: true });
    await expect(alive).toBeChecked();
    await alive.click();
    await expect(alive).not.toBeChecked();
    await expect(
      edit.getByRole('checkbox', { name: 'Dead vote available' }),
    ).toBeChecked();
    await edit
      .getByRole('button', { name: 'Edit seat 7 · Player 7', exact: true })
      .click();
    await expect(edit).toBeHidden();
    await expect(seat.locator('.life-state')).toHaveText('Dead');
    await expect(seat.getByText('Dead vote available')).toBeVisible();

    // Dead, Player 7 still votes, and votes yes.
    await viewAs(page, 'Player 7');
    await openTab(page, 'Game');
    await expect(
      page.getByText('Your vote has not been submitted.'),
    ).toBeVisible();
    await vote(page, 'Yes', 'Abstain');
    await expect(page.getByText('Your vote: YES')).toBeVisible();

    // The Storyteller closes the vote: the yes counts and spends the token.
    await viewAs(page, 'Storyteller');
    await page.getByRole('button', { name: 'Advance phase' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Nominations',
    );
    await expect(page.locator('.phase-banner')).toContainText('Day 1');
    // Five living yes votes in the fixture, plus Player 7's.
    await expect(page.locator('.ballots')).toContainText(/Player 2\s*6\s*yes/);
    await page.getByRole('tab', { name: 'Seats' }).click();
    await expect(seat.getByText('Dead vote spent')).toBeVisible();
  });
});
