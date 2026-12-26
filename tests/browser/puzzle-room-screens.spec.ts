// The Puzzle Room has two screens: choosing (the game, the difficulty and
// Play) and playing (Back, the board, its tools). Back and the browser's back
// return to choosing with the game and the level kept, and a solved puzzle
// shows a Solved card with the next steps. The slider and the pictures by
// themselves are in tests/components/puzzle-room.test.tsx.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { setSwitch } from '../local-switches.ts';
import { expectNoSidewaysScroll, skipTutorials, withSwitches } from './support';
import {
  box,
  DESKTOP,
  expectPlaying,
  gamePicture,
  levelSlider,
  metric,
  openPuzzle,
  ownRateLimit,
  PHONE,
  playButton,
  PUZZLE_NAMES,
  solveSphinx,
  startGame,
  type PuzzlePattern,
} from './puzzles';

withSwitches({ 'rite.ritual': 'on' });

const PATTERNS: PuzzlePattern[] = ['board', 'grid', 'ritual', 'lab'];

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

async function expectChoosing(
  page: Page,
  pattern: PuzzlePattern,
  level: number,
) {
  await expect(
    page.getByRole('heading', { level: 1, name: 'Puzzle Room' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/puzzles$/);
  await expect(gamePicture(page, pattern)).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(levelSlider(page)).toHaveAttribute(
    'aria-valuetext',
    `${level} of 10`,
  );
}

/** Nothing from the choosing screen shows while a puzzle is played. */
async function expectNoChooser(page: Page) {
  await expect(levelSlider(page)).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Games' })).toHaveCount(0);
  await expect(playButton(page)).toHaveCount(0);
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

const LEVELS = [2, 4, 6];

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

test.describe('phone', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'reduce' });

  for (const [width, height] of [
    [390, 844],
    [320, 568],
  ])
    test(`the picture, every game, the difficulty and Play fit ${width} by ${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openChooser(page);
      await expect(page.locator('.shell-nav')).toBeVisible();
      const bar = await box(page.locator('.shell-nav'));
      const picture = page.locator('.puzzle-picture img');
      for (const pattern of PATTERNS) {
        await gamePicture(page, pattern).click();
        await expect(picture).toHaveAttribute(
          'src',
          `/puzzle-room/${pattern}.webp`,
        );
        // The picture stands above its name, whole.
        const art = await box(picture);
        expect(art.top).toBeGreaterThanOrEqual(0);
        expect(art.height).toBeGreaterThan(130);
        expect(art.bottom).toBeLessThanOrEqual(
          (await box(page.getByRole('heading', { level: 2 }))).top,
        );
      }
      for (const part of [
        ...PATTERNS.map((pattern) => gamePicture(page, pattern)),
        page.locator('.level-slider-touch'),
        playButton(page),
      ]) {
        const area = await box(part);
        expect(area.top).toBeGreaterThanOrEqual(0);
        expect(area.bottom).toBeLessThanOrEqual(bar.top + 1);
        expect(area.left).toBeGreaterThanOrEqual(0);
        expect(area.right).toBeLessThanOrEqual(width);
      }
      expect(await page.evaluate(() => scrollY)).toBe(0);
      await expectNoSidewaysScroll(page);
    });

  test('the pictures of the first screen come to at most 150 KB', async ({
    page,
  }) => {
    const sizes = new Map<string, number>();
    page.on('response', async (response) => {
      const { pathname } = new URL(response.url());
      if (pathname.startsWith('/puzzle-room/'))
        sizes.set(pathname, (await response.body()).length);
    });
    // The heaviest picture is the one kept from the last visit.
    await page.addInitScript(() =>
      localStorage.setItem('fearville-puzzles-game-v1', 'grid'),
    );
    await openChooser(page);
    await expect(gamePicture(page, 'grid')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect
      .poll(() => [...sizes.keys()].sort())
      .toEqual([
        '/puzzle-room/board-small.webp',
        '/puzzle-room/grid-small.webp',
        '/puzzle-room/grid.webp',
        '/puzzle-room/jack-o-lantern.webp',
        '/puzzle-room/lab-small.webp',
        '/puzzle-room/ritual-small.webp',
      ]);
    const total = [...sizes.values()].reduce((sum, size) => sum + size, 0);
    expect(total).toBeLessThanOrEqual(150_000);
  });

  test('Play opens the chosen game at the slider’s level', async ({ page }) => {
    await openChooser(page);
    await levelSlider(page).focus();
    for (let presses = 0; presses < 3; presses++)
      await page.keyboard.press('ArrowRight');
    await startGame(page, 'lab');
    await expect(page).toHaveURL(/pattern=lab&level=4&seed=/);
    await expect(page.locator('.puzzle-level')).toHaveText('Level 4');
    await expect(page.locator('.lab-shelves')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: PUZZLE_NAMES.lab }),
    ).toBeFocused();
    await expectNoChooser(page);
  });

  test('a link to a level the game lacks says so and offers the Puzzle Room, where it stays locked', async ({
    page,
  }) => {
    await skipTutorials(page);
    await ownRateLimit(page);
    await page.goto('/puzzles?pattern=grid&level=8&seed=browser-1');
    await expect(page.locator('.puzzle-unopened')).toContainText(
      'has no level 8 yet',
    );
    await expect(page.locator('.puzzle-board')).toHaveCount(0);
    await page.getByRole('button', { name: 'Go to the Puzzle Room' }).click();
    await expectChoosing(page, 'grid', 8);
    await expect(
      page.getByRole('button', { name: 'Levels 1 to 6 for now' }),
    ).toBeDisabled();
    await expect(playButton(page)).toHaveCount(0);
  });

  // Links and the browser's memory from before there were ten levels.
  for (const [name, level] of [
    ['easy', 2],
    ['standard', 4],
    ['hard', 6],
  ] as const)
    test(`a link that names its difficulty ${name} opens level ${level}`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await ownRateLimit(page);
      await page.goto(
        `/puzzles?pattern=board&difficulty=${name}&seed=browser-1`,
      );
      await expectPlaying(page, 'board');
      await expect(page.locator('.puzzle-level')).toHaveText(`Level ${level}`);
      await back(page).click();
      await expectChoosing(page, 'board', level);
    });

  for (const pattern of PATTERNS)
    test(`${pattern}: Back, the whole board and the tools fit the first screen`, async ({
      page,
    }) => {
      await openPuzzle(page, pattern);
      // The playing screen has its own top row and no bottom bar.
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
    test(`grid level ${level}: the street fits, and Back, Check solution and the tools stay while any clue is read`, async ({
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
    test(`ritual level ${level}: the omens, a grimoire page and the whole altar each fit above the tools`, async ({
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

  test('Back and the browser back return to choosing with the game and the level kept', async ({
    page,
  }) => {
    await openChooser(page);
    await levelSlider(page).fill('6');
    await startGame(page, 'lab');
    await back(page).click();
    await expectChoosing(page, 'lab', 6);
    await expect(gamePicture(page, 'lab')).toBeFocused();

    await startGame(page, 'ritual');
    await page.goBack();
    await expectChoosing(page, 'ritual', 6);
    // Forward opens the same puzzle again.
    await page.goForward();
    await expectPlaying(page, 'ritual');
    await expect(page.locator('.puzzle-level')).toHaveText('Level 6');

    // The last game and level are still chosen on the next visit.
    await page.goto('/puzzles');
    await expectChoosing(page, 'ritual', 6);
  });

  test('a puzzle URL opened directly goes back to choosing without leaving the site', async ({
    page,
  }) => {
    await skipTutorials(page);
    await openPuzzle(page, 'lab', 'browser-1', 4);
    // A reload keeps the same puzzle on the playing screen.
    const url = page.url();
    await page.reload();
    await expectPlaying(page, 'lab');
    expect(page.url()).toBe(url);
    await back(page).click();
    await expectChoosing(page, 'lab', 4);
  });

  test('a solved puzzle shows the Solved card and its buttons work', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await skipTutorials(page);
    await openPuzzle(page, 'grid');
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
    expect(copied).toMatch(
      /\/puzzles\?pattern=grid&level=2&seed=browser-1&revision=\d+$/,
    );

    // Next puzzle: another of the same kind and level, from the start.
    await solved.getByRole('button', { name: 'Next puzzle' }).click();
    await expect(page).not.toHaveURL(/seed=browser-1/);
    await expectPlaying(page, 'grid');
    await expect(metric(page, 'Changes')).toHaveText('0');
    await expect(solved).toHaveCount(0);

    // The solve is kept on this device.
    const kept = await page.evaluate(() =>
      localStorage.getItem('fearville-puzzles-progress-v1'),
    );
    const solve = [expect.stringMatching(/^grid:2:\d+:browser-1$/)];
    expect(JSON.parse(kept!)).toEqual({ solved: solve, unassisted: solve });
  });

  test('Play again and Choose another puzzle on the Solved card', async ({
    page,
  }) => {
    await skipTutorials(page);
    await openPuzzle(page, 'grid');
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
    await expectChoosing(page, 'grid', 2);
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
    // The picture on the left, everything to choose beside it.
    const picture = await box(page.locator('.puzzle-picture'));
    expect(picture.height).toBeGreaterThan(400);
    for (const part of [
      ...PATTERNS.map((pattern) => gamePicture(page, pattern)),
      levelSlider(page),
      playButton(page),
    ]) {
      const area = await box(part);
      expect(area.left).toBeGreaterThan(picture.right);
      expect(area.bottom).toBeLessThanOrEqual(DESKTOP.height);
    }
    await levelSlider(page).fill('4');
    await startGame(page, 'board');
    await expectNoChooser(page);
    // The sidebar stays; Back carries its label.
    await expect(page.locator('.shell-nav')).toBeVisible();
    await expect(back(page)).toContainText('Puzzle Room');
    await expect(page.locator('.puzzle-level')).toHaveText('Level 4');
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
    await expectChoosing(page, 'board', 4);
    await startGame(page, 'grid');
    await back(page).click();
    await expectChoosing(page, 'grid', 4);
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

test.describe('a game switched off', () => {
  test.use({ viewport: PHONE, reducedMotion: 'reduce' });

  test.beforeAll(async () => {
    await setSwitch(test.info().project.use.baseURL!, 'rite.ritual', 'off');
  });
  test.afterAll(async () => {
    await setSwitch(test.info().project.use.baseURL!, 'rite.ritual', 'on');
  });

  test('has no picture, and a link to it says it is unavailable and offers the Puzzle Room', async ({
    page,
  }) => {
    await skipTutorials(page);
    await ownRateLimit(page);
    await page.goto('/puzzles?pattern=ritual&level=2&seed=browser-1');
    await expect(page.locator('.puzzle-unopened')).toContainText(
      'This puzzle is not available right now.',
    );
    await page.getByRole('button', { name: 'Go to the Puzzle Room' }).click();
    await expect(playButton(page)).toBeEnabled();
    await expect(gamePicture(page, 'ritual')).toHaveCount(0);
    await expect(gamePicture(page, 'board')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
