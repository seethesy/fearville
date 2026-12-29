// A player's pages beside the game: Rules opened from their own card, their
// picture changed in the middle of a game, the games finished at the table,
// leaving, and a page left open while the phase changes under it.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  closeNightPopups,
  expectAccessible,
  expectNoSidewaysScroll,
  onPhone,
  openFixture,
  openTab,
  skipTutorials,
  viewAs,
} from './support';

const title = (page: Page) => page.getByRole('heading', { level: 1 });

/** Asks the table for something as its Storyteller. */
async function asStoryteller(page: Page, data: Record<string, unknown>) {
  const { version } = (await (await page.request.get('/api/game')).json()) as {
    version: number;
  };
  const answer = await page.request.post('/api/game', {
    data: { ...data, version },
  });
  expect(answer.ok(), await answer.text()).toBe(true);
}

for (const [width, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(`at ${width} width`, () => {
    test.use({ viewport });

    test.beforeEach(async ({ page }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
    });

    test(`Rules opened from the card shows the player’s own role, and the way back leads to the page before${onPhone(width === 'phone')}`, async ({
      page,
    }) => {
      await openFixture(page, 'discussion');
      await viewAs(page, 'Player 3');
      await openTab(page, 'Notes');
      await page.getByRole('button', { name: 'Reveal my character' }).click();
      const card = page.getByRole('dialog', { name: 'Your character' });
      const role = await card.getByRole('heading', { level: 2 }).textContent();
      await card.getByRole('button', { name: 'Rules', exact: true }).click();
      await expect(card).toBeHidden();
      const entry = page.getByRole('dialog', { name: role! });
      await expect(entry).toContainText(/ · (Good|Evil|Neutral)/);
      // Nothing about the role in the address.
      expect(new URL(page.url()).hash).toBe('');
      await page.keyboard.press('Escape');
      await expect(entry).toBeHidden();
      await expect(title(page)).toHaveText('Rules');
      if (width === 'phone') await expectAccessible(page, 'table rules');
      await page.getByRole('button', { name: 'Back to Notes' }).click();
      await expect(title(page)).toHaveText('Notes');

      // Opened from the navigation it goes back to the game, on no entry.
      await openTab(page, 'Rules');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.getByRole('button', { name: /back to the game$/ }).click();
      await expect(title(page)).toHaveText('Discussion');
    });

    test('a picture changed during a game shows on the seat for everyone without a reload', async ({
      page,
    }) => {
      await openFixture(page, 'discussion');
      const other = await page.context().newPage();
      await skipTutorials(other);
      await closeNightPopups(other);
      await other.goto('/table');
      await viewAs(other, 'Player 5');
      const seat = other
        .getByRole('button', { name: /^Seat 3, / })
        .locator('img.avatar-art');
      const before = await seat.getAttribute('src');

      await viewAs(page, 'Player 3');
      await openTab(page, 'Cosmetic');
      const look = page.getByRole('region', { name: 'Your appearance' });
      const save = look.getByRole('button', { name: 'Save appearance' });
      await expect(save).toHaveCount(0);
      const pick = look
        .getByRole('group', { name: 'Portrait' })
        .locator('button[aria-pressed="false"]:enabled')
        .first();
      const chosen = await pick.locator('img').getAttribute('src');
      expect(chosen).not.toBe(before);
      await pick.click();
      // The large picture shows the choice at once.
      await expect(look.locator('.avatar-preview img')).toHaveAttribute(
        'src',
        chosen!,
      );
      const scene = look.getByRole('button', { name: 'Background 4 of 10' });
      await scene.click();
      await expect(scene).toHaveAttribute('aria-pressed', 'true');
      await expect(save).toBeInViewport({ ratio: 1 });
      if (width === 'phone') await expectAccessible(page, 'appearance');
      await expectNoSidewaysScroll(page);
      await save.click();
      await expect(save).toHaveCount(0);
      await expect(seat).toHaveAttribute('src', chosen!);
      await expect(
        other
          .getByRole('button', { name: /^Seat 3, / })
          .locator('.avatar-jewel'),
      ).toHaveAttribute('style', /backdrops\/lake-/);
      await other.close();
    });

    test('the recap lists each finished game over its players, and a player opens their story', async ({
      page,
    }) => {
      await openFixture(page, 'recap');
      await page.getByRole('button', { name: 'Return to lobby' }).click();
      await viewAs(page, 'Player 3');
      await page
        .getByRole('button', { name: 'Close and see the recap' })
        .click();
      const recap = page.getByRole('tabpanel', { name: 'Session Recap' });
      const game = recap.locator('summary');
      await expect(game).toContainText('Good won');
      await expect(game).toContainText(/Session 1.*You were/);
      await game.click();
      const players = recap
        .getByRole('list', { name: 'Players in seat order' })
        .getByRole('button');
      await expect(players).toHaveCount(12);
      if (width === 'phone') await expectAccessible(page, 'session recap');
      await players.nth(1).click();
      const story = page.getByRole('dialog', { name: 'Player 2' });
      await expect(story.getByRole('tab')).toHaveText([
        'History',
        'Notes',
        'Messages',
      ]);
      await expect(story.getByText('Loading session details…')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(story).toBeHidden();
      await expectNoSidewaysScroll(page);
    });

    test('Settings offer leaving in the lobby, with its question, and say why not during a game', async ({
      page,
    }) => {
      const settings = page.getByRole('dialog', { name: 'Settings' });
      const open = () =>
        page.getByRole('button', { name: 'Settings', exact: true }).click();
      await openFixture(page, 'discussion');
      await viewAs(page, 'Player 3');
      await open();
      for (const name of [
        'Reduce motion',
        'Larger text',
        'Show role tips',
        'Vibration',
      ])
        await expect(
          settings.getByRole('checkbox', { name, exact: true }),
        ).toBeVisible();
      await expect(settings).toContainText(
        'You can’t leave in the middle of a game.',
      );
      await expect(
        settings.getByRole('button', { name: 'Leave lobby' }),
      ).toHaveCount(0);

      await openFixture(page, 'lobby');
      await viewAs(page, 'Player 3');
      await open();
      await settings.getByRole('button', { name: 'Leave lobby' }).click();
      const question = page.getByRole('alertdialog', {
        name: 'Leave this lobby?',
      });
      await expect(question).toBeVisible();
      await question.getByRole('button', { name: 'Cancel' }).click();
      await expect(question).toBeHidden();
      await expect(settings).toBeVisible();
    });

    test('a page left open while the phase changes keeps its place, and its strip changes to the new scene', async ({
      page,
    }) => {
      await openFixture(page, 'discussion');
      await viewAs(page, 'Player 3');
      await openTab(page, 'Notes');
      const scene = page.locator('.scene');
      await expect(scene).toHaveAttribute('data-strip', 'true');
      const before = await scene.getAttribute('data-place');
      const row = page.locator('.notes-player-row').nth(8);
      await row.click();
      await row.scrollIntoViewIfNeeded();
      const at = await page.evaluate(() => window.scrollY);
      expect(at).toBeGreaterThan(0);
      await asStoryteller(page, {
        action: 'overridePhase',
        phase: 'nomination',
        reason: 'The town is ready',
      });
      await expect(scene).not.toHaveAttribute('data-place', before!);
      await expect(scene).toHaveAttribute('data-strip', 'true');
      await expect(title(page)).toHaveText('Notes');
      await expect(row).toHaveAttribute('aria-expanded', 'true');
      expect(await page.evaluate(() => window.scrollY)).toBe(at);
      await expect(
        page.getByRole('button', { name: 'Reveal my character' }),
      ).toBeVisible();
    });
  });
