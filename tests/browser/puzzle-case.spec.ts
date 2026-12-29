// Crack the Case is solved by dragging alone, by taps alone and by keys
// alone, with the street, both rows, part of the notes and two clues on one
// phone screen. The notes and the crossed-out clues come back with the puzzle.
import { expect, test, type Page } from '@playwright/test';
import {
  box,
  boxInView,
  caseAnswer,
  caseClues,
  casePiece,
  caseSlot,
  DESKTOP,
  openPuzzle,
  ownRateLimit,
  resetPuzzle,
  PHONE,
  pointer,
  solveCase,
} from './puzzles';
import { expectNoSidewaysScroll, passTime, controlTime } from './support';

const SEED = 'browser-1';
const check = (page: Page) =>
  page.getByRole('button', { name: /^Check solution/ });
const solved = (page: Page) => page.getByRole('region', { name: 'Solved' });

/** The sounds the page asks for, whether or not they are heard. */
async function listen(page: Page) {
  const heard: string[] = [];
  await page.exposeFunction('noteSound', (event: string) => heard.push(event));
  await page.addInitScript(() =>
    window.addEventListener('fearville:sound', (event) =>
      (window as unknown as { noteSound: (event: string) => void }).noteSound(
        (event as CustomEvent<{ event: string }>).detail.event,
      ),
    ),
  );
  return heard;
}

for (const [name, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(name, () => {
    const touch = name === 'phone';
    test.use({ viewport, hasTouch: touch, reducedMotion: 'reduce' });

    // Cases of three, four and five places.
    for (const level of [1, 3, 6]) {
      test(`level ${level} is solved by dragging alone`, async ({ page }) => {
        const pieces = await caseAnswer(page, SEED, level);
        await openPuzzle(page, 'grid', SEED, level);
        await expect(check(page)).toBeDisabled();
        const finger = await pointer(page, touch);
        for (const piece of pieces) {
          const from = await box(casePiece(page, piece.name));
          const to = await box(page.locator(`[data-place="${piece.place}"]`));
          await finger.down(
            (from.left + from.right) / 2,
            (from.top + from.bottom) / 2,
          );
          // A drop on the place's name is a drop on the place.
          await finger.move((to.left + to.right) / 2, to.top + 60);
          await expect(page.locator('[data-over]')).toHaveCount(1);
          await finger.move((to.left + to.right) / 2, to.top + 40);
          await finger.up();
          await expect(caseSlot(page, piece, piece.name)).toBeVisible();
          await expect(casePiece(page, piece.name)).toHaveCount(0);
        }
        expect(await page.evaluate(() => scrollY)).toBe(0);
        await check(page).click();
        await expect(solved(page)).toContainText(/1 check in \d+:\d\d\./);
        // It names the killer and the place.
        await expect(solved(page)).toContainText(
          /The \w+ was the killer, (at|in) the \w+\./,
        );
      });

      test(`level ${level} is solved by taps alone`, async ({ page }) => {
        await openPuzzle(page, 'grid', SEED, level);
        await solveCase(page, SEED, level);
        await expect(solved(page)).toBeVisible();
      });
    }

    test('the board fits the screen, with every target at least 44px', async ({
      page,
    }) => {
      await openPuzzle(page, 'grid', SEED, 6);
      for (const width of touch ? [390, 320] : [768, 1440]) {
        await page.setViewportSize({ ...viewport, width });
        for (const el of await page.locator('.case-slot, .case-piece').all()) {
          const area = await box(el);
          expect(area.width).toBeGreaterThanOrEqual(44);
          expect(area.height).toBeGreaterThanOrEqual(44);
        }
        await expectNoSidewaysScroll(page);
      }
    });
  });

test.describe('one phone screen', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'reduce' });

  for (const level of [1, 3, 6])
    test(`level ${level}: the street, both rows, some notes, two clues and the button`, async ({
      page,
    }) => {
      await openPuzzle(page, 'grid', SEED, level);
      const street = await box(page.locator('.case-street'));
      const rows = page.locator('.case-row');
      const notes = await box(page.locator('.case-sheet'));
      const panel = await box(page.locator('.case-clues'));
      const foot = await box(check(page));
      expect(street.top).toBeGreaterThan(0);
      expect((await box(rows.nth(0))).top).toBeGreaterThanOrEqual(
        street.bottom - 1,
      );
      expect((await box(rows.nth(1))).bottom).toBeLessThanOrEqual(notes.top);
      // A row of squares shows above the clues.
      expect(panel.top - notes.top).toBeGreaterThan(90);
      const second = await box(caseClues(page).nth(1));
      expect(second.top).toBeLessThan(panel.bottom - 20);
      expect(panel.bottom).toBeLessThanOrEqual(foot.top);
      expect(foot.bottom).toBeLessThanOrEqual(PHONE.height);
    });
});

test.describe('keys', () => {
  test.use({ viewport: DESKTOP, reducedMotion: 'reduce' });

  test('a case is solved with the keyboard alone', async ({ page }) => {
    const pieces = await caseAnswer(page, SEED, 1);
    await openPuzzle(page, 'grid', SEED, 1);
    for (const piece of pieces) {
      await casePiece(page, piece.name).press('Enter');
      await caseSlot(page, piece, 'empty').press('Enter');
    }
    await check(page).press('Enter');
    await expect(solved(page)).toBeVisible();
  });
});

test.describe('checks and notes', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'reduce' });

  test('a wrong check says so once, and never which piece is wrong', async ({
    page,
  }) => {
    const heard = await listen(page);
    const pieces = await caseAnswer(page, SEED, 1);
    // The suspects one place on from where they were.
    const wrong = pieces.map((piece, i) =>
      piece.kind === 'suspect'
        ? {
            ...piece,
            place: pieces.filter(({ kind }) => kind === 'suspect')[(i + 1) % 3]
              .place,
          }
        : piece,
    );
    await openPuzzle(page, 'grid', SEED, 1);
    await solveCase(page, SEED, 1, wrong);
    await expect(
      page.getByText('Someone’s alibi doesn’t hold up.'),
    ).toBeVisible();
    await expect(check(page)).toContainText('1 used');
    await expect(page.locator('.case-slot[data-full]')).toHaveCount(6);
    await expect
      .poll(() => heard.filter((event) => event === 'case.wrong'))
      .toHaveLength(1);
    expect(heard).not.toContain('puzzle.failed');
    // Reset empties the street, all but the killing.
    await resetPuzzle(page);
    await expect(page.locator('.case-slot[data-full]')).toHaveCount(1);
  });

  test('marks and crossed-out clues come back with the puzzle, and Reset keeps them', async ({
    page,
  }) => {
    await openPuzzle(page, 'grid', SEED, 1);
    const square = page.locator('.case-square:not([data-shows])').first();
    const name = (await square.getAttribute('aria-label'))!;
    const marked = (as: string) =>
      page.getByRole('button', {
        name: name.replace('empty', as),
        exact: true,
      });
    await square.click();
    await expect(marked('ruled out')).toBeVisible();
    const first = await caseClues(page).first().innerText();
    const count = await caseClues(page).count();
    await caseClues(page).first().click();
    await expect(page.getByText(`${count - 1} left`)).toBeVisible();
    // Marks alone are nothing to reset: a piece on the street is.
    await expect(
      page.getByRole('button', { name: 'Reset', exact: true }),
    ).toBeDisabled();
    // The mark above rules out a suspect: place an activity.
    const piece = (await caseAnswer(page, SEED, 1)).at(-1)!;
    await casePiece(page, piece.name).click();
    await caseSlot(page, piece, 'empty').click();
    await resetPuzzle(page);
    await expect(caseSlot(page, piece, 'empty')).toBeVisible();
    await expect(marked('ruled out')).toBeVisible();
    // Leaving sends what is still to be sent.
    await page.getByRole('button', { name: 'Back to Puzzle Room' }).click();
    await page.getByRole('button', { name: /^Continue/ }).click();
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect(marked('ruled out')).toBeVisible();
    await expect(caseClues(page).last()).toContainText(first);
    await expect(caseClues(page).last()).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});

test.describe('the story', () => {
  test.use({
    viewport: PHONE,
    hasTouch: true,
    storageState: { cookies: [], origins: [] },
    reducedMotion: 'reduce',
  });

  test('opens the first case on a device, before the clock runs, and stays in How to play', async ({
    page,
  }) => {
    await controlTime(page);
    await ownRateLimit(page);
    await page.goto(`/puzzles?pattern=grid&level=1&seed=${SEED}&edition=2`);
    const story = page.locator('.case-story');
    await expect(story).toContainText('you’re the new town detective');
    await expect(page.locator('.case-street')).toHaveCount(0);
    await passTime(page, 5_000);
    await story.click();
    await expect(page.locator('.case-street')).toBeVisible();
    await expect(story).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Pause/ })).toContainText(
      /Pause 0:0[01]/,
    );
    // The next case opens on its board.
    await page.goto(`/puzzles?pattern=grid&level=1&seed=other&edition=2`);
    await expect(page.locator('.case-street')).toBeVisible();
    await page.getByRole('button', { name: 'How to play' }).click();
    await expect(page.getByRole('dialog')).toContainText(
      'you’re the new town detective',
    );
  });
});

test('a replay link from before the killing opens its case of five by five', async ({
  page,
}) => {
  await ownRateLimit(page);
  await page.goto(`/puzzles?pattern=grid&difficulty=easy&seed=${SEED}`);
  await expect(page.locator('.case-place[data-place]')).toHaveCount(5);
  await expect(page.locator('.case-piece')).toHaveCount(10);
  await expect(page.locator('[data-scene]')).toHaveCount(0);
  await boxInView(check(page));
});
