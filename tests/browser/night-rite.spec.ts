// One legal move in a Night Rite puzzle changes the board, and the vigil
// boards keep the Puzzle Room's phone layout: the Sphinx's Street and Clues
// tabs and the Ritual's altar thumbnails.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  boxOf,
  closeNightPopups,
  expectAccessible,
  openFixture,
  PHONE,
  skipTutorials,
  viewAs,
} from './support';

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

test('a legal Escape Fearville slide changes the board @webkit', async ({
  page,
}) => {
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

/** Every seat of the open fixture, as the point of view switcher names it. */
async function seatNames(page: Page) {
  const pov = page.getByRole('radiogroup', { name: 'Point of view' });
  await expect(pov.getByRole('radio')).not.toHaveCount(0);
  return (
    await pov
      .getByRole('radio')
      .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))
  ).filter((name): name is string => !!name && name !== 'Storyteller');
}

async function openVigil(page: Page, fixture: string) {
  await skipTutorials(page);
  await closeNightPopups(page);
  await openFixture(page, fixture);
  return seatNames(page);
}

test.describe('vigil boards on a phone', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'reduce' });

  test('the Sphinx has Street and Clues tabs, and only evil seats hold forged clues @webkit', async ({
    page,
  }) => {
    const seats = await openVigil(page, 'rite-grid');
    const rite = page.getByRole('region', { name: 'Night Rite' });
    const forged: string[] = [];
    const plain: string[] = [];
    for (const seat of seats) {
      await viewAs(page, seat);
      await page.getByRole('button', { name: 'Open puzzle' }).click();
      const tabs = rite.getByRole('group', { name: 'Sphinx sections' });
      const submit = rite.getByRole('button', { name: 'Submit for tonight' });
      await expect(tabs).toBeVisible();
      await expect(
        rite.getByRole('region', { name: /^Street and token trays/ }),
      ).toBeVisible();
      await expect(
        rite.getByRole('region', { name: 'Clues', exact: true }),
      ).toBeHidden();
      await expect(submit).toBeVisible();
      await tabs.getByRole('button', { name: 'Clues' }).click();
      const clues = rite.getByRole('region', { name: 'Clues', exact: true });
      await expect(clues).toBeVisible();
      await expect(
        rite.getByRole('region', { name: /^Street and token trays/ }),
      ).toBeHidden();
      // Submit for tonight follows either tab.
      expect((await boxOf(submit)).y).toBeGreaterThan((await boxOf(clues)).y);
      const extra = clues.getByRole('heading', {
        name: 'Extra clues · Evil only',
      });
      ((await extra.count()) ? forged : plain).push(seat);
      if (forged.length && plain.length) break;
    }
    // Forged clues reach evil seats only, so some seats show them and some
    // do not (lib/rite/view.ts; tests/rite.test.ts checks who).
    expect(forged.length, 'a seat with forged clues').toBeGreaterThan(0);
    expect(plain.length, 'a seat without forged clues').toBeGreaterThan(0);
  });

  test('each Ritual altar control shows its painting as a thumbnail beside its picker', async ({
    page,
  }) => {
    const seats = await openVigil(page, 'rite-ritual');
    await viewAs(page, seats[0]);
    await page.getByRole('button', { name: 'Open puzzle' }).click();
    const rite = page.getByRole('region', { name: 'Night Rite' });
    const controls = rite.locator('.altar-scene .altar-control');
    await expect(controls).toHaveCount(3);
    await expectAccessible(page, 'night rite');
    for (const control of await controls.all()) {
      const art = await boxOf(control.locator('.rite-altar-art'));
      expect(art.width).toBeLessThanOrEqual(72);
      const pick = await boxOf(
        control
          .locator(
            '.rite-control-buttons, .rite-offering-slots, .rite-art-control > span',
          )
          .first(),
      );
      expect(pick.x).toBeGreaterThanOrEqual(art.x + art.width);
    }
  });
});

test.describe('vigil boards on a wide screen', () => {
  test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });

  test('the Sphinx shows its clues under the street with no tabs', async ({
    page,
  }) => {
    const seats = await openVigil(page, 'rite-grid');
    await viewAs(page, seats[0]);
    await page.getByRole('button', { name: 'Open puzzle' }).click();
    const rite = page.getByRole('region', { name: 'Night Rite' });
    await expect(
      rite.getByRole('group', { name: 'Sphinx sections' }),
    ).toBeHidden();
    const street = await boxOf(
      rite.getByRole('region', { name: /^Street and token trays/ }),
    );
    const clues = await boxOf(
      rite.getByRole('region', { name: 'Clues', exact: true }),
    );
    expect(clues.y).toBeGreaterThan(street.y + street.height);
  });
});
