// FEAR-51: Escape Fearville pieces follow the pointer while dragging, stop at
// blockers, snap on release, and the selected piece shows direction arrows.
import { expect, test, type Page } from '@playwright/test';
import { box, DESKTOP, metric, openPuzzle, PHONE } from './puzzles';

type Piece = {
  label: string;
  id: string;
  key: boolean;
  horiz: boolean;
  x: number;
  y: number;
  len: number;
};

const LABEL = /^(.*), (\S+), (horizontal|vertical), column (\d), row (\d)$/;

async function readBoard(page: Page): Promise<Piece[]> {
  const pieces = page.locator('.escape-board .escape-piece');
  const out: Piece[] = [];
  for (const piece of await pieces.all()) {
    const label = (await piece.getAttribute('aria-label')) ?? '';
    const m = LABEL.exec(label);
    if (!m) continue;
    const horiz = m[3] === 'horizontal';
    const ratio = await piece.evaluate((el) => {
      const s = (el as HTMLElement).style;
      return parseFloat(s.width) / parseFloat(s.height);
    });
    out.push({
      label,
      id: m[2],
      key: m[1] === 'Red carriage',
      horiz,
      x: Number(m[4]) - 1,
      y: Number(m[5]) - 1,
      len: Math.round(horiz ? ratio : 1 / ratio),
    });
  }
  return out;
}

/** Cells each piece can slide towards higher columns/rows before a blocker. */
function forwardRoom(board: Piece[], p: Piece) {
  const taken = new Set<string>();
  for (const q of board)
    if (q.id !== p.id)
      for (let i = 0; i < q.len; i++)
        taken.add(q.horiz ? `${q.x + i},${q.y}` : `${q.x},${q.y + i}`);
  let room = 0;
  for (let c = (p.horiz ? p.x : p.y) + p.len; c < 6; c++) {
    if (taken.has(p.horiz ? `${c},${p.y}` : `${p.x},${c}`)) break;
    room++;
  }
  return room;
}

/** A non-carriage piece that can slide forward, so a move never solves. */
async function movablePiece(page: Page) {
  const board = await readBoard(page);
  const piece = board.find((p) => !p.key && forwardRoom(board, p) > 0);
  expect(piece, 'a piece with room to slide forward').toBeTruthy();
  return { piece: piece!, room: forwardRoom(board, piece!) };
}

const pieceById = (page: Page, id: string) =>
  page.locator(`.escape-board .escape-piece[aria-label*=", ${id}, "]`);

/** Pointer driver: real touch through CDP on phones, the mouse on desktop. */
async function pointer(page: Page, touch: boolean) {
  const cdp = touch ? await page.context().newCDPSession(page) : null;
  return {
    async down(x: number, y: number) {
      if (cdp)
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x, y }],
        });
      else {
        await page.mouse.move(x, y);
        await page.mouse.down();
      }
    },
    async move(x: number, y: number) {
      if (cdp)
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x, y }],
        });
      else await page.mouse.move(x, y, { steps: 4 });
    },
    async up() {
      if (cdp)
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          touchPoints: [],
        });
      else await page.mouse.up();
    },
  };
}

for (const [name, viewport, touch] of [
  ['phone', PHONE, true],
  ['desktop', DESKTOP, false],
] as const)
  test.describe(name, () => {
    test.use({ viewport, hasTouch: touch, reducedMotion: 'reduce' });

    test('a dragged piece follows the pointer, stops at blockers and snaps', async ({
      page,
    }) => {
      await openPuzzle(page, 'board');
      const { piece, room } = await movablePiece(page);
      const el = pieceById(page, piece.id);
      const cell = (await box(page.locator('.escape-board'))).width / 6;
      const start = await box(el);
      const cx = start.left + start.width / 2;
      const cy = start.top + start.height / 2;
      const along = (d: number) => (piece.horiz ? [cx + d, cy] : [cx, cy + d]);
      const shift = async () => {
        const now = await box(el);
        return piece.horiz ? now.left - start.left : now.top - start.top;
      };
      const drive = await pointer(page, touch);
      const scrollBefore = await page.evaluate(() => scrollY);

      // AC1: it moves with the pointer before release...
      await drive.down(cx, cy);
      await drive.move(...(along(cell * 0.3) as [number, number]));
      await expect.poll(shift).toBeGreaterThan(cell * 0.2);
      // ...and stops at the blocker or the edge instead of passing through.
      await drive.move(...(along(cell * 7) as [number, number]));
      await expect.poll(shift).toBeLessThanOrEqual(room * cell + 1);
      expect(await shift()).toBeGreaterThan(room * cell - 2);
      // AC2: released mid-cell it snaps to the nearest reachable cell.
      await drive.move(...(along(cell * 0.6) as [number, number]));
      await drive.up();
      await expect(metric(page, 'Moves')).toHaveText('1');
      const after = (await readBoard(page)).find((p) => p.id === piece.id)!;
      expect(piece.horiz ? after.x : after.y).toBe(
        (piece.horiz ? piece.x : piece.y) + 1,
      );
      // AC5: the drag never scrolled the page.
      expect(await page.evaluate(() => scrollY)).toBe(scrollBefore);

      // A drag that ends where it began is no move.
      const again = await box(el);
      const ax = again.left + again.width / 2;
      const ay = again.top + again.height / 2;
      await drive.down(ax, ay);
      await drive.move(
        piece.horiz ? ax + cell * 0.3 : ax,
        piece.horiz ? ay : ay + cell * 0.3,
      );
      await drive.move(ax, ay);
      await drive.up();
      await expect(metric(page, 'Moves')).toHaveText('1');
    });

    test('arrows move the selected piece and the dropdown is gone', async ({
      page,
    }) => {
      await openPuzzle(page, 'board');
      await expect(
        page.locator('.puzzle-player').getByRole('combobox'),
      ).toHaveCount(0);
      await expect(page.getByText('Slide distance')).toHaveCount(0);
      const { piece, room } = await movablePiece(page);
      const el = pieceById(page, piece.id);
      await el.click();
      await expect(el).toHaveAttribute('aria-pressed', 'true');
      const forward = piece.horiz ? 'right' : 'down';
      const back = piece.horiz ? 'left' : 'up';
      const kind = piece.label.split(',')[0];
      const arrow = page.getByRole('button', {
        name: `Move ${kind} ${forward}`,
      });
      // AC3: the arrow sits on the board, beside the piece.
      const board = await box(page.locator('.escape-board'));
      const arrowBox = await box(arrow);
      expect(arrowBox.top).toBeGreaterThanOrEqual(board.top - 1);
      expect(arrowBox.bottom).toBeLessThanOrEqual(board.bottom + 1);
      expect(arrowBox.width).toBeGreaterThanOrEqual(32);
      await arrow.click();
      await expect(metric(page, 'Moves')).toHaveText('1');
      const moved = (await readBoard(page)).find((p) => p.id === piece.id)!;
      expect(piece.horiz ? moved.x : moved.y).toBe(
        (piece.horiz ? piece.x : piece.y) + 1,
      );
      // Taps on the same piece add up to one slide; back to the start is none.
      await page.getByRole('button', { name: `Move ${kind} ${back}` }).click();
      await expect(metric(page, 'Moves')).toHaveText('0');
      await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
      // Keyboard: tap the arrow until the piece reaches its blocker; focus
      // then returns to the piece instead of falling to the page.
      for (let i = 0; i < room; i++) {
        await arrow.focus();
        await page.keyboard.press('Enter');
      }
      await expect(arrow).toHaveCount(0);
      await expect(el).toBeFocused();
      await expect(metric(page, 'Moves')).toHaveText('1');
    });

    test('arrow keys on a focused piece still move it', async ({ page }) => {
      await openPuzzle(page, 'board');
      const { piece } = await movablePiece(page);
      const el = pieceById(page, piece.id);
      await el.focus();
      await page.keyboard.press(piece.horiz ? 'ArrowRight' : 'ArrowDown');
      await expect(metric(page, 'Moves')).toHaveText('1');
      const moved = (await readBoard(page)).find((p) => p.id === piece.id)!;
      expect(piece.horiz ? moved.x : moved.y).toBe(
        (piece.horiz ? piece.x : piece.y) + 1,
      );
      await page.getByRole('button', { name: 'Undo' }).click();
      const undone = (await readBoard(page)).find((p) => p.id === piece.id)!;
      expect(undone.label).toBe(piece.label);
    });
  });
