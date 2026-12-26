// A player's day screen on phones and desktop: the stage with the phase's
// own action on the first screen, revealing their
// character, role tips inline under it, the timer warning, the table title
// with no stray "0" beside it and the sandbox toolbar.
import { expect, test, type Locator, type Page } from '@playwright/test';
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
  withTimer,
} from './support';
import { ownRateLimit } from './puzzles';

/** A live table has no Sandbox toolbar above the banner: hide it. */
async function hideSandboxToolbar(page: Page) {
  await page.addStyleTag({
    content: '.sandbox-toolbar { display: none !important; }',
  });
}

/**
 * The element is on the first screen: inside the viewport at the top of the
 * page and, on a phone, above the tab bar.
 */
async function expectOnFirstScreen(page: Page, locator: Locator) {
  await page.evaluate(() => window.scrollTo(0, 0));
  const { width, height } = page.viewportSize()!;
  let bottom = height;
  if (width <= 800) bottom = (await boxOf(page.locator('.shell-nav'))).y;
  await expect(async () => {
    const box = await boxOf(locator);
    expect(box.y, 'starts on screen').toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, 'ends above the fold').toBeLessThanOrEqual(
      bottom,
    );
  }).toPass({ timeout: 10_000 });
}

// Each day phase before the vote: its title and what the player does there.
const DAY_PHASES = [
  ['nomination', 'Nominations', 'Choose a player'],
  ['defense', /^Player \d+$/, null],
] as const;

for (const [label, viewport] of [
  ['phone', PHONE],
  ['small phone', SMALL_PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('a player reveals and hides their character', async ({ page }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'discovery');
      await viewAs(page, 'Player 3');
      await expect(
        page.getByRole('heading', { level: 1, name: 'Discovery' }),
      ).toBeVisible();

      // The character stays hidden until the player asks for it.
      const reveal = page.getByRole('button', { name: 'Reveal my character' });
      const team = page.getByText(/^\w+ team$/);
      await expect(reveal).toBeVisible();
      await expect(reveal).toHaveAttribute('aria-expanded', 'false');
      await expect(team).toHaveCount(0);

      // It opens as a card over the page, face up with motion off.
      await reveal.click();
      const card = page.getByRole('dialog', { name: 'Your character' });
      const hide = card.getByRole('button', { name: 'Hide character' });
      await expect(hide).toBeVisible();
      await expect(hide).toBeFocused();
      await expect(team).toBeVisible();
      await expectWithinWidth(team);
      await expectNoSidewaysScroll(page);

      await hide.click();
      await expect(card).toHaveCount(0);
      await expect(reveal).toBeFocused();
      await expect(team).toHaveCount(0);
    });
  });

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('the stage, its title and the phase’s own action are on the first screen', async ({
      page,
    }) => {
      await ownRateLimit(page);
      await skipTutorials(page);
      await closeNightPopups(page);
      for (const [fixture, title, action] of DAY_PHASES) {
        await openFixture(page, fixture);
        await viewAs(page, 'Player 3');
        await hideSandboxToolbar(page);
        const heading = page.getByRole('heading', { level: 1 });
        await expect(heading).toHaveText(title);
        await expectOnFirstScreen(page, heading);
        if (action)
          await expectOnFirstScreen(
            page,
            page.getByRole('button', { name: action, exact: true }),
          );
        else {
          await expectOnFirstScreen(page, page.locator('.day-stage'));
          await expectOnFirstScreen(
            page,
            page.getByRole('heading', { name: 'The defense' }),
          );
        }
        // The phase comes first; the Night Rite follows or stands beside it.
        const rite = page.getByRole('region', { name: 'Night Rite' });
        if (viewport === PHONE && (await rite.count()))
          expect((await boxOf(rite)).y).toBeGreaterThan(
            (await boxOf(page.locator('.day-main'))).y,
          );
        await expectNoSidewaysScroll(page);
      }
      // The way to write to the Storyteller stands beside it.
      await page
        .getByRole('button', { name: 'Message Storyteller', exact: true })
        .click();
      await expect(page.getByRole('tab', { name: 'Messages' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });

    test('the clock warns under 20 seconds at the top of the page', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await withTimer(page, () => ({ deadline: 15, remaining: 15 }));
      await openFixture(page, 'discussion');
      await viewAs(page, 'Player 3');
      await hideSandboxToolbar(page);
      const clock = page.getByRole('timer');
      await expect(clock).toHaveAttribute('data-urgent');
      await expect(clock).toHaveText(/^0:1\d$/);
      await expectOnFirstScreen(page, clock);
      // Stop rewriting views before the page closes.
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    });
  });

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    // Sandbox tables run no timers, so `game.remaining` is 0: nothing may
    // stand in the clock's place beside the title.
    test('the day header shows no stray "0"', async ({ page }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'nomination');
      const title = page.getByRole('heading', { level: 1 });
      await expect(title).toHaveText('Nominations');
      // The banner holds the clock only while a timer runs; nothing stands
      // in its place.
      const banner = page.locator('.phase-banner');
      await expect(page.getByRole('timer')).toHaveCount(0);
      expect(await banner.innerText()).not.toMatch(/(^|\s)0(\s|$)/);
      await viewAs(page, 'Player 3');
      await expect(title).toHaveText('Nominations');
      await expect(page.getByRole('timer')).toHaveCount(0);
      expect(await banner.innerText()).not.toMatch(/(^|\s)0(\s|$)/);
    });

    test('the sandbox toolbar shows the point of view and no connection timings', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'discovery');
      const toolbar = page.getByRole('region', {
        name: 'Sandbox point of view',
      });
      await expect(toolbar.getByText('Storyteller view')).toBeVisible();
      await expect(
        toolbar.getByText('Sandbox · timers disabled'),
      ).toBeVisible();
      await expect(
        toolbar
          .getByRole('combobox', { name: 'Point of view' })
          .or(toolbar.getByRole('radiogroup', { name: 'Point of view' })),
      ).toBeVisible();
      await expect(toolbar).not.toContainText(
        /Live socket|HTTP fallback|RTT|Push since send/,
      );
    });

    // The tips button switches the saved tips setting, the one Settings
    // shows as "Show role tips". The sandbox Storyteller is signed in, so
    // this is the account preference.
    test('one button shows and hides role tips and Settings follows it', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'discovery');
      await viewAs(page, 'Player 3');
      // The tips sit on the character card, not in a panel of their own.
      const small = page.getByRole('button', { name: 'Reveal my character' });
      const character = page.getByRole('dialog', { name: 'Your character' });
      await small.click();
      const panel = character.getByRole('region', { name: 'Role tips' });
      const show = panel.getByRole('button', { name: 'Show tips' });
      const hide = panel.getByRole('button', { name: 'Hide tips' });
      const list = panel.getByRole('list');
      await expect(show.or(hide)).toBeVisible();
      await expect(panel).not.toHaveClass(/\bpanel\b/);
      await expect(panel.getByRole('checkbox')).toHaveCount(0);
      await expect(panel.getByRole('button')).toHaveCount(1);
      if (await show.isVisible()) await show.click();

      await expect(hide).toHaveAttribute('aria-expanded', 'true');
      await expect(list).toBeVisible();
      await expectWithinWidth(hide);
      await hide.click();
      await expect(show).toHaveAttribute('aria-expanded', 'false');
      await expect(show).toBeEnabled();
      await expect(list).toBeHidden();
      // Off, only the button stays: no empty card.
      const off = await boxOf(panel);
      const button = await boxOf(show);
      expect(off.y + off.height - (button.y + button.height)).toBeLessThan(4);

      await page.keyboard.press('Escape');
      await expect(character).toBeHidden();
      const settings = page.getByRole('dialog', { name: 'Settings' });
      const setting = settings.getByRole('checkbox', {
        name: 'Show role tips',
      });
      await page
        .locator('header.table-header')
        .getByRole('button', { name: 'Settings' })
        .click();
      await expect(setting).not.toBeChecked();
      await setting.check();
      await expect(setting).toBeChecked();
      await page.keyboard.press('Escape');
      await expect(settings).toBeHidden();
      await small.click();
      await expect(hide).toBeVisible();
      await expect(list).toBeVisible();
      await expectNoSidewaysScroll(page);
    });
  });
