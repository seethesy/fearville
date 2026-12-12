// FEAR-77: the Puzzle Room at phone and desktop width. Each test starts one
// of the four puzzles, checks the board comes into view (FEAR-32), makes one
// legal move and checks the board changed. At 390 px the board and its tools
// fit without sideways scrolling; the Sphinx street scrolls inside its own
// region and shows its east edge cue instead (FEAR-22).
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  expectNoSidewaysScroll,
  expectWithinWidth,
} from './support';
import { ownRateLimit } from './puzzles';

type Puzzle = {
  name: string;
  /** The metric that counts moves: "Moves" or "Changes". */
  count: string;
  /** The first part of the board, which must be on screen once it starts. */
  board: (play: Locator) => Locator;
  /** Make one legal move and check the board changed. */
  move: (play: Locator) => Promise<void>;
};

// Start a puzzle from the Puzzle Room's setup form (`/puzzles`). Standalone
// puzzles need no account. Returns the current puzzle region.
async function startPuzzle(page: Page, name: string) {
  await ownRateLimit(page);
  await page.goto('/puzzles');
  await page
    .getByRole('group', { name: 'Choose your puzzle' })
    .getByRole('radio', { name: new RegExp('^' + name) })
    .check();
  await page.getByRole('button', { name: 'Start puzzle' }).click();
  return page.getByRole('region', { name: 'Current puzzle' });
}

// FEAR-32: the new puzzle's heading scrolls to the top and takes focus, so
// its board starts on screen.
async function expectBoardInView(play: Locator, puzzle: Puzzle) {
  const heading = play.getByRole('heading', { level: 2, name: puzzle.name });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await expect(puzzle.board(play)).toBeInViewport();
}

// The "Moves" or "Changes" count in the puzzle's metrics.
const metric = (play: Locator, name: string) =>
  play
    .locator('dt', { hasText: new RegExp(`^${name}$`) })
    .locator('xpath=following-sibling::dd');

type Piece = {
  label: string;
  kind: string;
  horiz: boolean;
  x: number;
  y: number;
  len: number;
};

// Escape pieces are labelled "<kind>, <id>, <horizontal|vertical>, column
// <n>, row <n>" (components/puzzles/controls.tsx); length comes from the
// piece's width and height on the square 6×6 board.
async function readEscape(play: Locator): Promise<Piece[]> {
  const pieces = play.getByRole('button', {
    name: /, (horizontal|vertical), column \d, row \d$/,
  });
  const out: Piece[] = [];
  for (const piece of await pieces.all()) {
    const label = (await piece.getAttribute('aria-label')) ?? '';
    const m = /^(.*), (horizontal|vertical), column (\d), row (\d)$/.exec(
      label,
    );
    if (!m) continue;
    const horiz = m[2] === 'horizontal';
    const size = await piece.evaluate((el) => {
      const s = (el as HTMLElement).style;
      return parseFloat(s.width) / parseFloat(s.height);
    });
    out.push({
      label,
      kind: m[1],
      horiz,
      x: Number(m[3]) - 1,
      y: Number(m[4]) - 1,
      len: Math.round(horiz ? size : 1 / size),
    });
  }
  return out;
}

// The first one-cell slide into an empty cell (lib/rite/board.ts `slide`).
// The red carriage stays put so the move never solves the board.
function escapeMove(board: Piece[]) {
  const taken = new Set<string>();
  for (const p of board)
    for (let i = 0; i < p.len; i++)
      taken.add(p.horiz ? `${p.x + i},${p.y}` : `${p.x},${p.y + i}`);
  for (const p of board) {
    if (p.kind.startsWith('Red carriage')) continue;
    const steps = p.horiz
      ? ([
          [-1, 0, 'left', p.x - 1, p.y],
          [1, 0, 'right', p.x + p.len, p.y],
        ] as const)
      : ([
          [0, -1, 'up', p.x, p.y - 1],
          [0, 1, 'down', p.x, p.y + p.len],
        ] as const);
    for (const [dx, dy, direction, cx, cy] of steps)
      if (cx >= 0 && cx < 6 && cy >= 0 && cy < 6 && !taken.has(`${cx},${cy}`))
        return {
          piece: p,
          direction,
          after: `${p.kind}, ${p.horiz ? 'horizontal' : 'vertical'}, column ${p.x + dx + 1}, row ${p.y + dy + 1}`,
        };
  }
  return null;
}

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
      expect(board.length).toBeGreaterThan(1);
      const move = escapeMove(board);
      expect(move, 'no legal one-cell slide on this board').not.toBeNull();
      const { piece, direction, after } = move!;
      await play
        .getByRole('button', { name: piece.label, exact: true })
        .click();
      // FEAR-51: arrows on the board, named after the selected piece's kind.
      await play
        .getByRole('button', {
          name: `Move ${piece.label.split(',')[0]} ${direction}`,
        })
        .click();
      await expect(
        play.getByRole('button', { name: after, exact: true }),
      ).toBeVisible();
      await expect(
        play.getByRole('button', { name: piece.label, exact: true }),
      ).toHaveCount(0);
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
      // Place a character at the first place on the street (FEAR-52: pick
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
      // button or offering bubble (FEAR-68) that is not already the current
      // setting. On a phone the altar is behind its section tab (FEAR-53).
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
      play.getByRole('heading', { level: 2, name: puzzle.name }),
    );
    for (const tool of ['Undo', 'Reset puzzle', 'Reveal a hint'])
      await expectWithinWidth(play.getByRole('button', { name: tool }));
    if (puzzle.name === 'The Sphinx’s Riddles') {
      // The street is wider than the phone and scrolls in its own region,
      // with the east edge cue showing there is more (FEAR-22).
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

    // Desktop: a new puzzle of the same kind starts in view (FEAR-32).
    await page.setViewportSize(DESKTOP);
    await page.getByRole('button', { name: 'New puzzle' }).click();
    await expect(metric(play, puzzle.count)).toHaveText('0');
    await expectBoardInView(play, puzzle);
    await expectNoSidewaysScroll(page);
    await expectWithinWidth(puzzle.board(play));
  });

// FEAR-32 on the first start: the arcade reveals the puzzle only after its
// section has rendered (FEAR-50), so the first puzzle started on a phone
// comes into view too, not just "New puzzle".
test('Puzzle Room: the first puzzle started on a phone comes into view', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  for (const puzzle of PUZZLES) {
    const play = await startPuzzle(page, puzzle.name);
    await expectBoardInView(play, puzzle);
  }
});
