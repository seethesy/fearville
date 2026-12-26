// The Puzzle Room at phone and desktop width. Each test starts one
// of the four puzzles from its card, checks the board is in view, makes one
// legal move and checks the board changed. At 390 px the board and its tools
// fit without sideways scrolling; the Sphinx street scrolls inside its own
// region and shows its east edge cue instead.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  expectNoSidewaysScroll,
  expectWithinWidth,
} from './support';
import {
  escapeBlock,
  freeEscapeBlock,
  ownRateLimit,
  readEscape,
  swipeEscape,
} from './puzzles';

type Puzzle = {
  name: string;
  /** The metric that counts moves: "Moves" or "Changes". */
  count: string;
  /** The first part of the board, which must be on screen once it starts. */
  board: (play: Locator) => Locator;
  /** Make one legal move and check the board changed. */
  move: (play: Locator) => Promise<void>;
};

// Start a puzzle from its card on the Puzzle Room's choosing screen
// (`/puzzles`). Standalone puzzles need no account. Returns the current
// puzzle region.
async function startPuzzle(page: Page, name: string) {
  await ownRateLimit(page);
  await page.goto('/puzzles');
  await tapCard(page, name);
  return page.getByRole('region', { name: 'Current puzzle' });
}

async function tapCard(page: Page, name: string) {
  await page.getByRole('button', { name: new RegExp('^' + name) }).click();
}

// The playing screen opens at the top with focus on the puzzle's heading,
// so its board starts on screen.
async function expectBoardInView(page: Page, play: Locator, puzzle: Puzzle) {
  const heading = page.getByRole('heading', { level: 1, name: puzzle.name });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await expect(puzzle.board(play)).toBeInViewport();
}

// The "Moves" or "Changes" count in the puzzle's metrics.
const metric = (play: Locator, name: string) =>
  play
    .locator('dt', { hasText: new RegExp(`^${name}$`) })
    .locator('xpath=following-sibling::dd');

// Vials are labelled "Vial <n>: <colour> <substance>, …" from bottom to top,
// or "Vial <n>: empty" (components/rite/art/surfaces.tsx).
async function readVials(play: Locator) {
  const vials = play
    .getByRole('region', { name: 'Laboratory shelves' })
    .getByRole('button', { name: /^Vial \d+/ });
  const out: { label: string; layers: string[] }[] = [];
  for (const vial of await vials.all()) {
    const label = (await vial.getAttribute('aria-label')) ?? '';
    const contents = label.slice(label.indexOf(': ') + 2);
    out.push({
      label,
      layers:
        contents === 'empty'
          ? []
          : contents.split(', ').map((layer) => layer.split(' ')[0]),
    });
  }
  return out;
}

// A legal pour (lib/rite/lab.ts `pour`): into an empty vial, or onto the same
// top colour with room left (four units per vial).
function labMove(vials: { label: string; layers: string[] }[]) {
  for (const from of vials) {
    if (!from.layers.length) continue;
    for (const to of vials)
      if (
        to !== from &&
        to.layers.length < 4 &&
        (!to.layers.length || to.layers.at(-1) === from.layers.at(-1))
      )
        return { from, to };
  }
  return null;
}

const PUZZLES: Puzzle[] = [
  {
    name: 'Escape Fearville',
    count: 'Moves',
    board: (play) =>
      play
        .getByRole('button', { name: /, (horizontal|vertical), column \d/ })
        .first(),
    move: async (play) => {
      const board = await readEscape(play);
      const { block, step, to } = freeEscapeBlock(board);
      await swipeEscape(play.page(), board, block, step, {
        touch: false,
        scope: play,
      });
      await expect(escapeBlock(play, block.id)).toHaveAttribute(
        'data-glide-at',
        `${to.x},${to.y}`,
      );
      await expect(metric(play, 'Moves')).toHaveText('1');
    },
  },
  {
    name: 'Alchemist’s Laboratory',
    count: 'Moves',
    board: (play) =>
      play.getByRole('region', { name: 'Laboratory shelves' }).first(),
    move: async (play) => {
      const vials = await readVials(play);
      expect(vials.length).toBeGreaterThan(1);
      const move = labMove(vials);
      expect(move, 'no legal pour on these shelves').not.toBeNull();
      const { from, to } = move!;
      await play.getByRole('button', { name: from.label, exact: true }).click();
      await expect(play.getByRole('status')).toContainText('selected');
      await play.getByRole('button', { name: to.label, exact: true }).click();
      // Both vials now hold something different.
      await expect(
        play.getByRole('button', { name: from.label, exact: true }),
      ).toHaveCount(0);
      await expect(
        play.getByRole('button', { name: to.label, exact: true }),
      ).toHaveCount(0);
      await expect(metric(play, 'Moves')).toHaveText('1');
    },
  },
  {
    name: 'The Sphinx’s Riddles',
    count: 'Changes',
    board: (play) =>
      play.getByRole('region', { name: 'Street, scroll from west to east' }),
    move: async (play) => {
      // Place a character at the first place on the street (pick
      // a token, then the place).
      await play
        .getByRole('group', { name: 'Characters' })
        .getByRole('button')
        .first()
        .click();
      await play
        .getByRole('button', { name: /^Put .+ at the / })
        .first()
        .click();
      await expect(metric(play, 'Changes')).toHaveText('1');
      await expect(metric(play, 'Placed')).toHaveText('1 / 10');
    },
  },
  {
    name: 'Ritual of Divination',
    count: 'Changes',
    board: (play) => play.getByRole('region', { name: 'Omens' }),
    move: async (play) => {
      // Change the first altar control that has a setting to choose: a
      // button or offering bubble that is not already the current
      // setting. On a phone the altar is behind its section tab.
      const sections = play.getByRole('group', { name: 'Ritual sections' });
      const altarTab = sections.getByRole('button', { name: 'Your altar' });
      if (await altarTab.isVisible()) await altarTab.click();
      const altar = play
        .getByRole('region', { name: 'Your altar', exact: true })
        .locator('.altar-control');
      const buttons = altar.getByRole('button').or(altar.getByRole('radio'));
      let target: Locator | null = null;
      for (const button of await buttons.all()) {
        const name = (await button.textContent()) ?? '';
        if (/Perform the ritual/.test(name)) continue;
        if ((await button.getAttribute('aria-pressed')) === 'true') continue;
        if ((await button.getAttribute('aria-checked')) === 'true') continue;
        target = button;
        break;
      }
      expect(target, 'no altar control to change').not.toBeNull();
      const before = await target!.evaluate((el) => el.outerHTML);
      await target!.click();
      await expect
        .poll(() => target!.evaluate((el) => el.outerHTML))
        .not.toBe(before);
      await expect(metric(play, 'Changes')).toHaveText('1');
      // Back to the omens, which the layout checks below look at.
      const omensTab = sections.getByRole('button', { name: 'Omens' });
      if (await omensTab.isVisible()) await omensTab.click();
    },
  },
];

for (const puzzle of PUZZLES)
  test(`Puzzle Room: ${puzzle.name} starts in view and takes a move at phone and desktop width`, async ({
    page,
  }) => {
    // Phone: start the puzzle, make one move, and check nothing but the
    // Sphinx street needs sideways scrolling.
    await page.setViewportSize(PHONE);
    const play = await startPuzzle(page, puzzle.name);
    // The first start's scroll into view has its own test below.
    await expect(puzzle.board(play)).toBeVisible();
    await puzzle.move(play);

    await expectNoSidewaysScroll(page);
    await expectWithinWidth(
      page.getByRole('heading', { level: 1, name: puzzle.name }),
    );
    for (const tool of ['Undo', 'Reset', 'Hint'])
      await expectWithinWidth(
        play.getByRole('button', { name: tool, exact: true }),
      );
    if (puzzle.name === 'The Sphinx’s Riddles') {
      // The street is wider than the phone and scrolls in its own region,
      // with the east edge cue showing there is more.
      const street = puzzle.board(play);
      await expectWithinWidth(street);
      expect(
        await street.evaluate((el) => el.scrollWidth > el.clientWidth),
      ).toBe(true);
      const cue = play.locator(
        '.street-scroll[data-more-east] .street-cue-east',
      );
      await expect(cue).toHaveCSS('opacity', '1');
      await expectWithinWidth(cue);
    } else await expectWithinWidth(puzzle.board(play));

    // Desktop: back to choosing, and the same card starts a new puzzle of
    // that kind in view.
    await page.setViewportSize(DESKTOP);
    await page.getByRole('button', { name: 'Back to Puzzle Room' }).click();
    await tapCard(page, puzzle.name);
    await expect(metric(play, puzzle.count)).toHaveText('0');
    await expectBoardInView(page, play, puzzle);
    await expectNoSidewaysScroll(page);
    await expectWithinWidth(puzzle.board(play));
  });

// Each puzzle started on a phone opens with its heading focused and its
// board in view.
test('Puzzle Room: each puzzle started on a phone comes into view', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  for (const puzzle of PUZZLES) {
    const play = await startPuzzle(page, puzzle.name);
    await expectBoardInView(page, play, puzzle);
  }
});
