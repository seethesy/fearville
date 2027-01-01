// Page and panel headers are the title only, at phone and desktop width: no
// eyebrow line above a heading, no subtitle under the page title and no
// tagline in a header or footer. Each page has one `h1`.
import { expect, test, type Page } from '@playwright/test';
import {
  closeNightPopups,
  openFixture,
  skipTutorials,
  viewAs,
} from './support';
import { ownRateLimit, playButton } from './puzzles';

const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

type Titles = {
  /** Elements whose class names an eyebrow. */
  eyebrows: number;
  h1: string[];
  /** Upper-case lines sitting directly above a heading. */
  kickers: string[];
  /** Paragraphs in the page title's row. */
  subtitles: string[];
  /** Text in a page header or footer that is not a link, button or heading. */
  taglines: string[];
};

async function readTitles(page: Page): Promise<Titles> {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        box.width > 0 &&
        box.height > 0 &&
        style.visibility !== 'hidden' &&
        style.display !== 'none'
      );
    };
    const text = (el: Element) => (el.textContent ?? '').trim();
    const headings = [...document.querySelectorAll('h1, h2, h3')].filter(
      visible,
    );
    const kickers = headings.flatMap((heading) => {
      const before = heading.previousElementSibling;
      if (!before || before.tagName !== 'P' || !visible(before)) return [];
      const line = text(before);
      const upper =
        getComputedStyle(before).textTransform === 'uppercase' ||
        (/[A-Z]/.test(line) && line === line.toUpperCase());
      return upper ? [line] : [];
    });
    const h1 = [...document.querySelectorAll('h1')].filter(visible);
    const subtitles = h1.flatMap((title) =>
      [
        ...(title.closest('.hub-title, .phase-banner')?.querySelectorAll('p') ??
          []),
      ]
        .filter(visible)
        .map(text),
    );
    const taglines = [
      ...document.querySelectorAll('body header, body footer'),
    ].flatMap((bar) =>
      [...bar.querySelectorAll('p, span')]
        .filter(
          (el) =>
            visible(el) &&
            !el.closest('a, button, nav, h1, h2, h3, [role="status"]') &&
            // A sentence: several words ending in a full stop.
            /\s\S+\s.*\.$/.test(text(el)),
        )
        .map(text),
    );
    return {
      eyebrows: document.querySelectorAll('[class*="eyebrow"]').length,
      h1: h1.map(text),
      kickers,
      subtitles,
      taglines,
    };
  });
}

async function expectPlainTitles(page: Page, where: string) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const titles = await readTitles(page);
  expect.soft(titles.eyebrows, `${where}: eyebrow elements`).toBe(0);
  expect.soft(titles.h1, `${where}: one h1`).toHaveLength(1);
  expect.soft(titles.kickers, `${where}: lines above a heading`).toEqual([]);
  expect.soft(titles.subtitles, `${where}: subtitle`).toEqual([]);
  expect.soft(titles.taglines, `${where}: tagline`).toEqual([]);
}

test('Hub pages and the Puzzle Room show their title alone', async ({
  page,
}) => {
  await skipTutorials(page);
  await ownRateLimit(page);
  for (const size of SIZES) {
    await page.setViewportSize(size);
    // A guest's home page.
    await page.goto('/');
    await expectPlainTitles(page, `guest home at ${size.width}`);
  }
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
  for (const size of SIZES) {
    await page.setViewportSize(size);
    for (const path of [
      '/',
      '/friends',
      '/rules',
      '/rules/advanced',
      '/account',
      '/profile',
      '/puzzles',
      '/privacy',
      '/support',
      '/no-such-page',
    ]) {
      await page.goto(path);
      await expectPlainTitles(page, `${path} at ${size.width}`);
    }
  }
  // The explanation of a missing page stays, as body text.
  await expect(
    page.getByText('This path leads nowhere in Fearville.'),
  ).toBeVisible();

  // A puzzle in play: its name is the heading and its level follows it.
  await page.goto('/puzzles');
  await playButton(page).click();
  await expect(page.locator('.escape-board')).toBeVisible();
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await expectPlainTitles(page, `puzzle in play at ${size.width}`);
  }
});

test('The table shows its titles alone in the lobby, at night and by day', async ({
  page,
}) => {
  await skipTutorials(page);
  await closeNightPopups(page);
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);

  await openFixture(page, 'lobby');
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await expectPlainTitles(page, `lobby at ${size.width}`);
    // The step instructions a Storyteller acts on are still there.
    await expect(
      page
        .getByRole('tabpanel', { name: 'Lobby' })
        .getByText(/^To change the seat order/),
    ).toBeVisible();
    await expect(page.getByRole('list', { name: 'Left to do' })).toContainText(
      '12 players without a role.',
    );
  }

  await openFixture(page, 'night-2-no-rite');
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await expectPlainTitles(page, `night at ${size.width}`);
  }

  await openFixture(page, 'discussion');
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await expectPlainTitles(page, `day at ${size.width}`);
  }
  // Seats: a table of the players, with no title of its own.
  await page.setViewportSize(SIZES[1]);
  await page.getByRole('tab', { name: 'Seats' }).click();
  await expect(
    page.getByRole('table', { name: 'Seats' }).getByRole('columnheader', {
      name: 'Life',
    }),
  ).toBeVisible();
  await expectPlainTitles(page, 'Seats');

  // A player's view by day.
  await page.getByRole('tab').first().click();
  await viewAs(page, 'Player 1');
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await expectPlainTitles(page, `player by day at ${size.width}`);
  }
});
