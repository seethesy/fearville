import { expect, test, type Page } from '@playwright/test';
import { openPuzzle, PHONE, solvePuzzle } from './puzzles';
import { skipTutorials } from './support';

type Shared = { title: string; text: string; url: string };
type SheetPage = { sheet: string; shared: Shared[] };

/** Give the page a share sheet that ends as `sheet` says, or take it away. */
async function setSheet(page: Page, sheet: string | null) {
  await page.addInitScript((end) => {
    const state = window as unknown as SheetPage;
    state.sheet = end ?? '';
    state.shared = [];
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value:
        end === null
          ? undefined
          : async (content: Shared) => {
              state.shared.push(content);
              if (state.sheet) throw new DOMException('No sheet', state.sheet);
            },
    });
  }, sheet);
}
const shared = (page: Page) =>
  page.evaluate(() => (window as unknown as SheetPage).shared);
const popup = (page: Page) =>
  page.getByRole('dialog', { name: 'Share puzzle' });

test.describe('sharing a puzzle', () => {
  test.use({ viewport: PHONE, reducedMotion: 'reduce' });
  test.beforeEach(({ page }) => skipTutorials(page));

  test('the share sheet opens once, and closing it leaves the card as it was', async ({
    page,
  }) => {
    await setSheet(page, 'AbortError');
    await openPuzzle(page, 'board');
    await solvePuzzle(page, 'board');
    const solved = page.getByRole('region', { name: 'Solved' });
    const total = await solved.locator('.score-total').innerText();
    const card = await solved.innerText();
    const button = solved.getByRole('button', { name: 'Share' });
    await button.click();
    await expect.poll(() => shared(page)).toHaveLength(1);
    const [{ text, url }] = await shared(page);
    expect(text).toMatch(
      /^I solved Escape Fearville Level 2 in \d+:\d\d for [\d,]+ points\. Can you beat it\?$/,
    );
    expect(total).toContain(/for ([\d,]+) points/.exec(text)![1]);
    // The board's own address: the game, the level and the board, no more.
    const link = new URL(url);
    expect(link.pathname).toBe('/puzzles');
    expect([...link.searchParams.keys()]).toEqual([
      'pattern',
      'level',
      'seed',
      'revision',
    ]);
    await expect(popup(page)).toHaveCount(0);
    expect(await solved.innerText()).toBe(card);
    await expect(button).toBeFocused();
  });

  test('a sheet that does not open gives way to the popup', async ({
    page,
  }) => {
    await setSheet(page, 'NotAllowedError');
    await openPuzzle(page, 'board');
    await solvePuzzle(page, 'board');
    await page.getByRole('button', { name: 'Share' }).click();
    await expect(popup(page)).toBeVisible();
    expect(await shared(page)).toHaveLength(1);
  });

  test('without a sheet the popup copies, texts and mails the link by keyboard', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await setSheet(page, null);
    await openPuzzle(page, 'board');
    await solvePuzzle(page, 'board');
    const button = page.getByRole('button', { name: 'Share' });
    await button.focus();
    await page.keyboard.press('Enter');
    const copy = popup(page).getByRole('button', { name: 'Copy link' });
    await expect(copy).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(
      popup(page).getByRole('button', { name: 'Link copied' }),
    ).toBeVisible();
    await expect(popup(page).locator('output')).toHaveText('Link copied');
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(new URL(link).searchParams.get('seed')).toBe('browser-1');

    const body = async (name: string) =>
      new URL(
        (await popup(page).getByRole('link', { name }).getAttribute('href'))!,
      );
    const text = await body('Text message');
    expect(text.protocol).toBe('sms:');
    const mail = await body('Email');
    expect(mail.protocol).toBe('mailto:');
    for (const { searchParams } of [text, mail])
      expect(searchParams.get('body')).toMatch(
        /^I solved Escape Fearville Level 2 in .+ Can you beat it\?\nhttp/,
      );
    expect(text.searchParams.get('body')).toContain(link);
    expect(mail.searchParams.get('subject')).toBe('Escape Fearville, Level 2');

    // Tab stays inside, Escape closes, and Share has the focus again.
    for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
    expect(
      await popup(page).evaluate((el) => el.contains(document.activeElement)),
    ).toBe(true);
    await page.keyboard.press('Escape');
    await expect(popup(page)).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test('the shared link opens the same board for someone else', async ({
    page,
    browser,
  }) => {
    await page.setViewportSize({ width: 1280, height: 820 });
    await setSheet(page, '');
    await openPuzzle(page, 'board');
    const board = page.locator('.escape-board');
    const blocks = () =>
      board
        .locator('[data-glide]')
        .evaluateAll((all) => all.map((el) => el.getAttribute('aria-label')));
    const mine = await blocks();
    // A puzzle still in play is offered to try, with nothing about its time.
    await page.getByRole('button', { name: 'Share' }).click();
    await expect.poll(() => shared(page)).toHaveLength(1);
    const [{ text, url }] = await shared(page);
    expect(text).toBe('Try this Escape Fearville puzzle, Level 2.');

    const other = await browser.newContext();
    const friend = await other.newPage();
    await skipTutorials(friend);
    await friend.goto(url);
    await expect(friend.locator('.escape-board')).toBeVisible();
    expect(
      await friend
        .locator('.escape-board [data-glide]')
        .evaluateAll((all) => all.map((el) => el.getAttribute('aria-label'))),
    ).toEqual(mine);
    await other.close();
  });
});
