// One legal move in a Night Rite puzzle changes the board.
import { expect, test, type Locator } from '@playwright/test';
import { closeNightPopups, openFixture, skipTutorials } from './support';

type Piece = {
  label: string;
  kind: string;
  horiz: boolean;
  x: number;
  y: number;
  len: number;
};

// Pieces are labelled "<kind>, <horizontal|vertical>, column <n>, row <n>"
// (components/rite/night-rite/escape.tsx); length comes from the piece size.
async function readBoard(rite: Locator): Promise<Piece[]> {
  const pieces = rite.getByRole('button', {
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

// The first one-cell slide into an empty in-bounds cell (lib/rite/board.ts
// `slide`). The red carriage is left alone so the move never solves the board.
function legalMove(board: Piece[]) {
  const taken = new Set<string>();
  for (const p of board)
    for (let i = 0; i < p.len; i++)
      taken.add(p.horiz ? `${p.x + i},${p.y}` : `${p.x},${p.y + i}`);
  for (const p of board) {
    if (p.kind === 'Red carriage') continue;
    const steps = p.horiz
      ? ([
          [-1, 0, '←', p.x - 1, p.y],
          [1, 0, '→', p.x + p.len, p.y],
        ] as const)
      : ([
          [0, -1, '↑', p.x, p.y - 1],
          [0, 1, '↓', p.x, p.y + p.len],
        ] as const);
    for (const [dx, dy, arrow, cx, cy] of steps)
      if (cx >= 0 && cx < 6 && cy >= 0 && cy < 6 && !taken.has(`${cx},${cy}`))
        return {
          piece: p,
          arrow,
          after: `${p.kind}, ${p.horiz ? 'horizontal' : 'vertical'}, column ${p.x + dx + 1}, row ${p.y + dy + 1}`,
        };
  }
  return null;
}

test('a legal Escape Fearville slide changes the board', async ({ page }) => {
  await skipTutorials(page);
  await closeNightPopups(page);
  // Night 2 with only Escape Fearville vigils; the Sandbox Storyteller can
  // act as any seat through the point of view switcher.
  await openFixture(page, 'rite-board');
  // The point of view is a bubble picker (one radio per seat).
  const pov = page.getByRole('radiogroup', { name: 'Point of view' });
  const identity = page.locator('header.table-header .table-identity');
  const rite = page.getByRole('region', { name: 'Night Rite' });
  const pass = rite.getByRole('button', { name: 'Pass' });

  // Find a seat whose turn it is (turn order is hidden and shuffled).
  await expect(pov).toBeVisible();
  await expect(pov.getByRole('radio')).not.toHaveCount(0);
  const seats = (
    await pov
      .getByRole('radio')
      .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))
  ).filter((name): name is string => !!name && name !== 'Storyteller');
  let active = '';
  for (const seat of seats) {
    await pov.getByRole('radio', { name: seat, exact: true }).click();
    await expect(identity).toHaveText(seat);
    // The vigil's puzzle opens on its own screen from the night screen.
    await page.getByRole('button', { name: 'Open puzzle' }).click();
    await expect(
      pass.or(rite.getByText('Waiting for your turn')).first(),
    ).toBeVisible();
    if (await pass.isVisible()) {
      active = seat;
      break;
    }
  }
  expect(active, 'no seat has the current Escape Fearville turn').not.toBe('');

  const board = await readBoard(rite);
  expect(board.length).toBeGreaterThan(1);
  const move = legalMove(board);
  expect(move, 'no legal one-cell slide on this board').not.toBeNull();
  const { piece, arrow, after } = move!;

  await rite.getByRole('button', { name: piece.label, exact: true }).click();
  await rite
    .getByRole('button', { name: `Move selected piece ${arrow}` })
    .click();

  // The moved piece is now one cell along, and its old position is empty.
  await expect(
    rite.getByRole('button', { name: after, exact: true }),
  ).toBeVisible();
  await expect(
    rite.getByRole('button', { name: piece.label, exact: true }),
  ).toHaveCount(0);
  // One slide per turn: the turn passes on.
  await expect(pass).toBeHidden();
});
