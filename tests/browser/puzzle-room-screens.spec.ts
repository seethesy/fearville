// The Puzzle Room has two screens: choosing (difficulty and one card per
// puzzle) and playing (Back, the board, its tools). A card opens its puzzle in
// one tap, Back and the browser's back return to choosing with the difficulty
// kept, and a solved puzzle shows a Solved card with the next steps.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { skipTutorials } from './support';
import {
  box,
  DESKTOP,
  expectPlaying,
  metric,
  openPuzzle,
  ownRateLimit,
  PHONE,
  PUZZLE_NAMES,
  startFromCard,
  type PuzzlePattern,
} from './puzzles';

const PATTERNS: PuzzlePattern[] = ['board', 'grid', 'ritual', 'lab'];

const difficulty = (page: Page) =>
  page.getByRole('radiogroup', { name: 'Difficulty' });
const card = (page: Page, pattern: PuzzlePattern) =>
  page.getByRole('button', { name: new RegExp('^' + PUZZLE_NAMES[pattern]) });
const back = (page: Page) =>
  page.getByRole('button', { name: 'Back to Puzzle Room' });

async function openChooser(page: Page) {
  await skipTutorials(page);
  await ownRateLimit(page);
  await page.goto('/puzzles');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Puzzle Room' }),
  ).toBeVisible();
}

async function expectChoosing(page: Page, level: string) {
  await expect(
    page.getByRole('heading', { level: 1, name: 'Puzzle Room' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/puzzles$/);
  await expect(
    difficulty(page).getByRole('radio', { checked: true }),
  ).toContainText(level);
}

/** Nothing from the choosing screen shows while a puzzle is played. */
async function expectNoChooser(page: Page) {
  await expect(difficulty(page)).toHaveCount(0);
  for (const pattern of PATTERNS)
    await expect(card(page, pattern)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /replay seed/ })).toHaveCount(
    0,
  );
}

/**
 * The part of each board that must be on the first screen: the whole play
 * surface. The Sphinx opens on its tokens, Street and Clues tabs, the street
 * and Check solution; the Ritual on its section tabs, altar strip and omens.
 */
function boardParts(page: Page, pattern: PuzzlePattern): Locator[] {
  if (pattern === 'board') return [page.locator('.escape-frame')];
  if (pattern === 'lab') return [page.locator('.lab-shelves')];
  if (pattern === 'grid')
    return [
      page.getByRole('group', { name: 'Characters' }),
      page.getByRole('group', { name: 'Activities' }),
      page.getByRole('group', { name: 'Sphinx sections' }),
      page.getByRole('region', { name: 'Street, scroll from west to east' }),
      page.getByRole('button', { name: 'Check solution' }),
    ];
  return [
    page.locator('.puzzle-ritual-bar'),
    page.getByRole('region', { name: 'Omens', exact: true }),
  ];
}

const LEVELS = ['easy', 'standard', 'hard'] as const;

/** The element lies wholly between two heights of the viewport. */
async function expectBetween(
  part: Locator,
  top: number,
  bottom: number,
  what: string,
) {
  const area = await box(part);
  expect(area.top, `${what} top`).toBeGreaterThanOrEqual(top - 1);
  expect(area.bottom, `${what} bottom`).toBeLessThanOrEqual(bottom + 1);
  expect(area.right, `${what} right`).toBeLessThanOrEqual(PHONE.width);
}

/** Practice puzzles carry their solution for local checks. */
async function solveSphinx(page: Page, seed: string) {
  const response = await page.request.post('/api/puzzles', {
    data: { pattern: 'grid', difficulty: 'easy', seed },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const { puzzle } = (await response.json()) as {
    puzzle: {
      grid: {
        solution: { character: number; location: number; activity: number }[];
      };
    };
  };
  const characters = [
    'Watchman',
    'Doctor',
    'Librarian',
    'Detective',
    'Mortician',
  ];
  const places = ['Library', 'Garden', 'House', 'Market', 'Graveyard'];
  const activities = ['Reading', 'Eating', 'Biking', 'Shopping', 'Sleeping'];
  for (const row of puzzle.grid.solution)
    for (const [names, value] of [
      [characters, row.character],
      [activities, row.activity],
    ] as const) {
      await page
        .getByRole('group', { name: /^(Characters|Activities)$/ })
        .getByRole('button', { name: new RegExp(`^${names[value]}(,|$)`) })
        .click();
      await page
        .getByRole('button', {
          name: `Put ${names[value]} at the ${places[row.location]}`,
        })
        .click();
    }
  await page.getByRole('button', { name: 'Check solution' }).click();
}

test.describe('phone', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'reduce' });

  test('the choosing screen shows the difficulty and all four cards without scrolling', async ({
    page,
  }) => {
    await openChooser(page);
    const bar = await box(page.locator('.shell-nav'));
    await expect(page.locator('.shell-nav')).toBeVisible();
    for (const part of [
      difficulty(page),
      ...PATTERNS.map((pattern) => card(page, pattern)),
    ]) {
      const area = await box(part);
      expect(area.top).toBeGreaterThanOrEqual(0);
      expect(area.bottom).toBeLessThanOrEqual(bar.top);
      expect(area.right).toBeLessThanOrEqual(PHONE.width);
    }
    expect(await page.evaluate(() => scrollY)).toBe(0);
    // Each card names its puzzle and what this device has solved at the
    // chosen level.
    await expect(card(page, 'board')).toContainText('None solved on Easy');
  });

  test('one tap on a card opens the puzzle at the chosen difficulty', async ({
    page,
  }) => {
    await openChooser(page);
    await difficulty(page)
      .getByRole('radio', { name: /Standard/ })
      .click();
    await expect(card(page, 'lab')).toContainText('None solved on Standard');
    await startFromCard(page, 'lab');
    await expect(page).toHaveURL(/pattern=lab&difficulty=standard&seed=/);
    await expect(page.locator('.puzzle-level')).toHaveText('Standard');
    await expect(page.locator('.lab-shelves')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: PUZZLE_NAMES.lab }),
    ).toBeFocused();
    await expectNoChooser(page);
  });

  for (const pattern of PATTERNS)
    test(`${pattern}: Back, the whole board and the tools fit the first screen`, async ({
      page,
    }) => {
      await openPuzzle(page, pattern);
      // The playing screen has its own top row and no floating bar.
      await expect(page.locator('.shell-nav')).toBeHidden();
      await expect(page.locator('.shell-side')).toBeHidden();
      await expectNoChooser(page);
      expect(await page.evaluate(() => scrollY)).toBe(0);
      const tools = await box(page.locator('.puzzle-tools'));
      expect(tools.bottom).toBeLessThanOrEqual(PHONE.height);
      for (const name of ['Undo', 'Reset', 'Hint']) {
        const tool = await box(page.getByRole('button', { name, exact: true }));
        expect(tool.top, name).toBeGreaterThanOrEqual(0);
        expect(tool.bottom, name).toBeLessThanOrEqual(PHONE.height);
        expect(tool.height, name).toBeGreaterThanOrEqual(44);
      }
      const top = await box(back(page));
      expect(top.top).toBeGreaterThanOrEqual(0);
      expect(top.width).toBeGreaterThanOrEqual(44);
      for (const part of boardParts(page, pattern)) {
        const area = await box(part);
        expect(area.top, `${pattern} board top`).toBeGreaterThan(top.bottom);
        expect(area.bottom, `${pattern} board bottom`).toBeLessThanOrEqual(
          tools.top,
        );
        expect(area.right).toBeLessThanOrEqual(PHONE.width);
      }
    });

  for (const level of LEVELS)
    test(`grid ${level}: the street fits, and Back, Check solution and the tools stay while any clue is read`, async ({
      page,
    }) => {
      await openPuzzle(page, 'grid', 'browser-1', level);
      expect(await page.evaluate(() => scrollY)).toBe(0);
      const tools = await box(page.locator('.puzzle-tools'));
      const top = await box(back(page));
      for (const part of boardParts(page, 'grid'))
        await expectBetween(part, top.bottom, tools.top, 'grid');
      // The clues are one tap away, under the tokens.
      const tabs = page.getByRole('group', { name: 'Sphinx sections' });
      await tabs.getByRole('button', { name: 'Clues' }).click();
      await expect(tabs.getByRole('button', { name: 'Clues' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      const clues = page.getByRole('region', { name: 'Clues', exact: true });
      await expect(clues).toBeVisible();
      await expect(
        page.getByRole('region', { name: 'Street, scroll from west to east' }),
      ).toBeHidden();
      const check = page.getByRole('button', { name: 'Check solution' });
      for (const clue of await clues.locator('.puzzle-clue').all()) {
        await clue.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        const backBox = await box(back(page));
        const checkBox = await box(check);
        const toolsBox = await box(page.locator('.puzzle-tools'));
        expect(backBox.top).toBeGreaterThanOrEqual(0);
        expect(toolsBox.bottom).toBeLessThanOrEqual(PHONE.height);
        expect(checkBox.bottom).toBeLessThanOrEqual(toolsBox.top);
        // The clue itself shows between the top row and Check solution.
        const clueBox = await box(clue);
        expect(clueBox.top).toBeGreaterThanOrEqual(backBox.bottom - 1);
        expect(clueBox.bottom).toBeLessThanOrEqual(checkBox.top + 1);
      }
      // Back to the street in one tap.
      await tabs.getByRole('button', { name: 'Street' }).click();
      await expect(
        page.getByRole('region', { name: 'Street, scroll from west to east' }),
      ).toBeVisible();
    });

  for (const level of LEVELS)
    test(`ritual ${level}: the omens, a grimoire page and the whole altar each fit above the tools`, async ({
      page,
    }) => {
      await openPuzzle(page, 'ritual', 'browser-1', level);
      const sections = page.getByRole('group', { name: 'Ritual sections' });
      for (const [tab, name] of [
        ['Omens', 'Omens'],
        ['Grimoire', 'Grimoire'],
        ['Your altar', 'Your altar'],
      ]) {
        await sections.getByRole('button', { name: tab }).click();
        expect(await page.evaluate(() => scrollY), tab).toBe(0);
        const bar = await box(page.locator('.puzzle-ritual-bar'));
        const tools = await box(page.locator('.puzzle-tools'));
        expect(bar.top).toBeGreaterThan((await box(back(page))).bottom);
        await expectBetween(
          page.getByRole('region', { name, exact: true }),
          bar.bottom,
          tools.top,
          name,
        );
      }
      // Each altar control's painting is a thumbnail beside its picker.
      const controls = page.locator('.puzzle-altar .altar-control');
      await expect(controls).toHaveCount(3);
      for (const control of await controls.all()) {
        const art = await box(control.locator('.rite-altar-art'));
        expect(art.width).toBeLessThanOrEqual(72);
        expect(art.height).toBeLessThanOrEqual(72);
        const pick = await box(
          control
            .locator(
              '.rite-control-buttons, .rite-offering-slots, .rite-art-control > span',
            )
            .first(),
        );
        expect(pick.left).toBeGreaterThanOrEqual(art.right);
        expect(pick.top).toBeLessThan(art.bottom);
      }
      await expect(
        page.getByRole('button', { name: 'Perform the ritual' }),
      ).toBeInViewport();
    });

  test('How to play opens the rules in a dialog', async ({ page }) => {
    await openPuzzle(page, 'board');
    await expect(page.locator('.puzzle-how')).toBeHidden();
    await page.getByRole('button', { name: 'How to play' }).click();
    const rules = page.getByRole('dialog', { name: 'How to play' });
    await expect(rules).toContainText('Clear a path for the red carriage');
    await page.keyboard.press('Escape');
    await expect(rules).toBeHidden();
    await expect(
      page.getByRole('button', { name: 'How to play' }),
    ).toBeFocused();
  });

  test('Back and the browser back return to choosing with the difficulty kept', async ({
    page,
  }) => {
    await openChooser(page);
    await difficulty(page).getByRole('radio', { name: /Hard/ }).click();
    await startFromCard(page, 'board');
    await back(page).click();
    await expectChoosing(page, 'Hard');
    await expect(card(page, 'board')).toBeFocused();

    await startFromCard(page, 'ritual');
    await page.goBack();
    await expectChoosing(page, 'Hard');
    // Forward opens the same puzzle again.
    await page.goForward();
    await expectPlaying(page, 'ritual');
    await expect(page.locator('.puzzle-level')).toHaveText('Hard');

    // The last difficulty is still chosen on the next visit.
    await page.goto('/puzzles');
    await expectChoosing(page, 'Hard');
  });

  test('a puzzle URL opened directly goes back to choosing without leaving the site', async ({
    page,
  }) => {
    await skipTutorials(page);
    await openPuzzle(page, 'lab', 'browser-1', 'standard');
    // A reload keeps the same puzzle on the playing screen.
    const url = page.url();
    await page.reload();
    await expectPlaying(page, 'lab');
    expect(page.url()).toBe(url);
    await back(page).click();
    await expectChoosing(page, 'Standard');
  });

  test('Open a replay seed plays that seed from the card tapped', async ({
    page,
  }) => {
    await openChooser(page);
    const toggle = page.getByRole('button', { name: 'Open a replay seed' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    const seed = page.getByRole('textbox', { name: 'Replay seed' });
    await expect(seed).toBeFocused();
    await seed.fill('browser-1');
    await startFromCard(page, 'grid');
    await expect(page).toHaveURL(/pattern=grid&difficulty=easy&seed=browser-1/);
  });

  test('a solved puzzle shows the Solved card and its buttons work', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openChooser(page);
    await page.getByRole('button', { name: 'Open a replay seed' }).click();
    await page.getByRole('textbox', { name: 'Replay seed' }).fill('browser-1');
    await startFromCard(page, 'grid');
    await solveSphinx(page, 'browser-1');

    const solved = page.getByRole('region', { name: 'Solved' });
    await expect(solved).toBeVisible();
    await expect(solved.getByRole('heading', { name: 'Solved' })).toBeFocused();
    await expect(solved).toContainText('1 check, no hints.');
    await expect(solved).toContainText('Saved on this device.');
    await expect(page.locator('.puzzle-tools')).toHaveCount(0);
    const area = await box(solved);
    expect(area.top).toBeGreaterThanOrEqual(0);
    expect(area.bottom).toBeLessThanOrEqual(PHONE.height + 1);

    await solved.getByRole('button', { name: 'Copy replay link' }).click();
    await expect(solved).toContainText('Replay link copied.');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe(page.url());
    expect(new URL(copied).searchParams.get('seed')).toBe('browser-1');

    // Next puzzle: another of the same kind and level, from the start.
    await solved.getByRole('button', { name: 'Next puzzle' }).click();
    await expect(page).not.toHaveURL(/seed=browser-1/);
    await expectPlaying(page, 'grid');
    await expect(metric(page, 'Changes')).toHaveText('0');
    await expect(solved).toHaveCount(0);

    // The solve counts on the card, and the Solved card leads back to it.
    await page.goBack();
    await expectChoosing(page, 'Easy');
    await expect(card(page, 'grid')).toContainText('1 solved on Easy');
    await expect(
      page.getByText('1 puzzle solved, 1 without hints.'),
    ).toBeVisible();
  });

  test('Play again and Choose another puzzle on the Solved card', async ({
    page,
  }) => {
    await openChooser(page);
    await page.getByRole('button', { name: 'Open a replay seed' }).click();
    await page.getByRole('textbox', { name: 'Replay seed' }).fill('browser-1');
    await startFromCard(page, 'grid');
    await solveSphinx(page, 'browser-1');

    // Play again restores the same puzzle from the start, tools and all.
    const solved = page.getByRole('region', { name: 'Solved' });
    await solved.getByRole('button', { name: 'Play again' }).click();
    await expect(solved).toHaveCount(0);
    await expect(page).toHaveURL(/seed=browser-1/);
    await expect(metric(page, 'Changes')).toHaveText('0');
    await expect(
      page.getByRole('button', { name: 'Reset', exact: true }),
    ).toBeVisible();

    await solveSphinx(page, 'browser-1');
    await page.getByRole('button', { name: 'Choose another puzzle' }).click();
    await expectChoosing(page, 'Easy');
  });
});

test.describe('desktop', () => {
  test.use({ viewport: DESKTOP, reducedMotion: 'reduce' });

  test('choosing, then playing beside the sidebar, then back', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openChooser(page);
    // The four cards in one row, all on the first screen.
    const first = await box(card(page, 'board'));
    for (const pattern of PATTERNS) {
      const area = await box(card(page, pattern));
      expect(area.top).toBe(first.top);
      expect(area.bottom).toBeLessThanOrEqual(DESKTOP.height);
    }
    await difficulty(page)
      .getByRole('radio', { name: /Standard/ })
      .click();
    await startFromCard(page, 'board');
    await expectNoChooser(page);
    // The sidebar stays; Back carries its label.
    await expect(page.locator('.shell-nav')).toBeVisible();
    await expect(back(page)).toContainText('Puzzle Room');
    await expect(page.locator('.puzzle-level')).toHaveText('Standard');
    // The board on the left; metrics, How to play and the tools beside it.
    const board = await box(page.locator('.escape-frame'));
    const rules = page.getByRole('region', { name: 'How to play' });
    await expect(rules).toContainText('Clear a path for the red carriage');
    await expect(
      page.getByRole('button', { name: 'How to play' }),
    ).toBeHidden();
    for (const part of [
      page.locator('.puzzle-metrics'),
      rules,
      page.getByRole('button', { name: 'Hint', exact: true }),
    ]) {
      const area = await box(part);
      expect(area.left).toBeGreaterThan(board.right);
      expect(area.top).toBeLessThan(board.bottom);
    }
    expect(board.bottom).toBeLessThanOrEqual(DESKTOP.height);
    // Copy replay link sits in the top row.
    await page.getByRole('button', { name: 'Copy replay link' }).click();
    await expect(page.getByText('Replay link copied.')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      page.url(),
    );

    await page.goBack();
    await expectChoosing(page, 'Standard');
    await startFromCard(page, 'grid');
    await back(page).click();
    await expectChoosing(page, 'Standard');
  });

  test('the Solved card replaces the tools and Next puzzle starts another', async ({
    page,
  }) => {
    await openPuzzle(page, 'grid');
    await solveSphinx(page, 'browser-1');
    const solved = page.getByRole('region', { name: 'Solved' });
    await expect(solved).toBeVisible();
    await expect(solved).toBeInViewport();
    await expect(page.locator('.puzzle-tools')).toHaveCount(0);
    // One Copy replay link: the card's.
    await expect(
      page.getByRole('button', { name: 'Copy replay link' }),
    ).toHaveCount(1);
    await solved.getByRole('button', { name: 'Next puzzle' }).click();
    await expect(page).not.toHaveURL(/seed=browser-1/);
    await expectPlaying(page, 'grid');
    await expect(metric(page, 'Checks')).toHaveText('0');
  });
});
