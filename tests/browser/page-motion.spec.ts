// Page changes: switching destinations fades the new page in while the bar
// or sidebar stays still; a deeper page slides in and Back slides the
// shallower one in from the other side; each takes at most 0.3s, a tap during
// it reaches the new page, focus moves into the new page, and under Reduce
// motion pages change at once.
import { expect, test, type Page } from '@playwright/test';
import {
  closeNightPopups,
  DESKTOP,
  openFixture,
  openTab,
  PHONE,
  skipTutorials,
  viewAs,
} from './support';
import { ownRateLimit, PUZZLE_NAMES } from './puzzles';

type Motion = { kind: string; where: string; duration: number };

/**
 * Turn animations on (the suite starts with them off), skip the first-open
 * animation, and record every page change: the mark, the element it is on
 * and the animation's length in seconds.
 */
async function recordMotion(page: Page) {
  await page.addInitScript(() => {
    localStorage.removeItem('fearville-motion');
    sessionStorage.setItem('fearville-opened', '1');
    const w = window as unknown as { motions: Motion[] };
    w.motions = [];
    new MutationObserver((changes) => {
      for (const change of changes) {
        const el = change.target as HTMLElement;
        const kind =
          change.attributeName === 'data-page-enter'
            ? el.getAttribute('data-page-enter')
            : el.getAttribute('data-page-motion');
        if (!kind) continue;
        const target =
          change.attributeName === 'data-page-enter'
            ? document.getElementById('main-content')
            : el;
        w.motions.push({
          kind,
          where:
            change.attributeName === 'data-page-enter'
              ? 'document'
              : el.getAttribute('role') === 'tabpanel'
                ? 'tabpanel'
                : el.className || el.tagName,
          duration: target
            ? parseFloat(getComputedStyle(target).animationDuration)
            : 0,
        });
      }
    }).observe(document, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-page-motion', 'data-page-enter'],
    });
  });
}

const motions = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { motions: Motion[] }).motions ?? [],
  );
const clearMotions = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { motions: Motion[] }).motions = [];
  });
const navBox = (page: Page) =>
  page.locator('.shell-nav').evaluate((el) => {
    const box = el.getBoundingClientRect();
    return [box.x, box.y, box.width, box.height].map(Math.round);
  });

for (const [size, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const) {
  test.describe(size, () => {
    test.use({ viewport });

    test('hub destinations fade in under a still bar, with focus on the heading', async ({
      page,
    }) => {
      await recordMotion(page);
      await page.goto('/rules');
      const before = await navBox(page);
      await page
        .locator('.shell-nav')
        .getByRole('link', { name: 'Puzzles' })
        .click();
      await expect(page).toHaveURL(/\/puzzles$/);
      const heading = page.getByRole('heading', {
        level: 1,
        name: 'Puzzle Room',
      });
      await expect(heading).toBeFocused();
      // The link marks the new document before its first paint, and the
      // page fades in once it shows.
      const seen = await motions(page);
      expect(seen[0]).toMatchObject({ kind: 'fade', where: 'document' });
      const main = seen.find((m) => m.where.includes('shell-main'));
      expect(main?.kind).toBe('fade');
      expect(main!.duration).toBeGreaterThan(0);
      expect(main!.duration).toBeLessThanOrEqual(0.3);
      expect(await navBox(page)).toEqual(before);
    });

    test('table tabs fade in and take focus; the bar stays still', async ({
      page,
    }) => {
      await recordMotion(page);
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'discussion');
      // A tab's first-visit tutorial takes focus and hands it back to the
      // tab: visit both tabs once first.
      await openTab(page, 'Seats');
      await openTab(page, 'Game');
      const before = await navBox(page);
      await clearMotions(page);
      await openTab(page, 'Seats');
      const panel = page.getByRole('tabpanel', { name: 'Seats' });
      await expect(panel).toBeFocused();
      const seen = await motions(page);
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({ kind: 'fade', where: 'tabpanel' });
      expect(seen[0].duration).toBeLessThanOrEqual(0.3);
      expect(await navBox(page)).toEqual(before);
      // The mark comes off once the fade has played.
      await expect(panel).not.toHaveAttribute('data-page-motion');
    });

    test('a puzzle slides in from its card and Back slides the choosing screen in; a tap mid-slide lands', async ({
      page,
    }) => {
      await recordMotion(page);
      await skipTutorials(page);
      await ownRateLimit(page);
      await page.goto('/puzzles');
      await clearMotions(page);
      await page
        .getByRole('button', { name: new RegExp('^' + PUZZLE_NAMES.board) })
        .click();
      const back = page.getByRole('button', { name: 'Back to Puzzle Room' });
      // Back is pressed while the puzzle is still sliding in.
      await back.click({ timeout: 10_000 });
      await expect(
        page.getByRole('heading', { level: 1, name: 'Puzzle Room' }),
      ).toBeVisible();
      const seen = await motions(page);
      expect(seen.map((m) => m.kind)).toEqual(['slide-in', 'slide-back']);
      for (const m of seen) {
        expect(m.where).toContain('shell-main');
        expect(m.duration).toBeLessThanOrEqual(0.3);
      }
      // A sliding page never scrolls the window sideways.
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    });
  });
}

test.describe('phone conversations', () => {
  test.use({ viewport: PHONE });

  test('a conversation slides in from the list and Back returns to its row', async ({
    page,
  }) => {
    await recordMotion(page);
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'discussion');
    await openTab(page, 'Messages');
    const list = page.getByRole('navigation', { name: 'Conversations' });
    const row = list.locator('.thread-row').nth(1);
    const name = (await row.locator('.thread-name strong').textContent())!;
    await clearMotions(page);
    await row.click();
    await expect(
      page.locator('.thread-pane').getByRole('heading', { name }),
    ).toBeFocused();
    // Back during the slide still lands.
    await page.getByRole('button', { name: 'Back to messages' }).click();
    await expect(
      list.locator('.thread-row').filter({ hasText: name }),
    ).toBeFocused();
    const seen = await motions(page);
    expect(seen.map((m) => m.kind)).toEqual(['slide-in', 'slide-back']);
  });
});

test.describe('phone vigil', () => {
  test.use({ viewport: PHONE });

  test('the vigil’s puzzle slides in from its card and Back returns to Open puzzle', async ({
    page,
  }) => {
    await recordMotion(page);
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'rite-board');
    await viewAs(page, 'Player 1');
    const vigil = page.getByRole('region', { name: 'Escape Fearville' });
    const open = vigil.getByRole('button', { name: 'Open puzzle' });
    await clearMotions(page);
    await open.click();
    await expect(
      page.getByRole('region', { name: 'Night Rite' }),
    ).toBeVisible();
    await expect(page.locator('.vigil-screen :focus')).toHaveCount(1);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(open).toBeFocused();
    const seen = await motions(page);
    expect(seen.map((m) => m.kind)).toEqual(['slide-in', 'slide-back']);
    for (const m of seen) expect(m.duration).toBeLessThanOrEqual(0.3);
  });
});

test.describe('Reduce motion', () => {
  test.use({ viewport: PHONE });

  test('pages change at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await recordMotion(page);
    await skipTutorials(page);
    await closeNightPopups(page);
    await page.goto('/rules');
    await page
      .locator('.shell-nav')
      .getByRole('link', { name: 'Puzzles' })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Puzzle Room' }),
    ).toBeVisible();
    await openFixture(page, 'discussion');
    await openTab(page, 'Seats');
    await expect(page.getByRole('tabpanel', { name: 'Seats' })).toBeVisible();
    expect(await motions(page)).toEqual([]);
  });
});
