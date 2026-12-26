// Escape Fearville in the Puzzle Room: a block follows the finger along its
// own line, stops at what blocks it and settles on the nearest space, the
// arrow keys do the same without a pointer, and boards of 5, 6 and 7 squares
// a side fit a phone (components/rite/escape-board.tsx).
import { expect, test, type Page } from '@playwright/test';
import { slide, solveBoard } from '../../lib/rite/board.ts';
import type { StandalonePuzzle } from '../../lib/rite/puzzle.ts';
import type { Block, BoardSize } from '../../lib/rite/types.ts';
import {
  blockedEscapeBlock,
  box,
  DESKTOP,
  escapeBlock,
  escapeKey,
  escapeRoom,
  freeEscapeBlock,
  metric,
  openPuzzle,
  PHONE,
  pointer,
  readEscape,
  swipeEscape,
} from './puzzles';
import { expectNoSidewaysScroll } from './support';

const SMALL_PHONE = { width: 320, height: 568 };

/** Blocks as `<column><row><length><h|v>`, the red carriage first. */
const BOARDS: Record<BoardSize, string> = {
  5: '022h 232h 412v 203h 132v 212v 312v 242h',
  6: '022h 202v 303h 413v 043h 353h 512v',
  7: '032h 412h 422v 523v 242v 602v 112h 302h 313v 142v 453h 342h 222v 012v',
};
const board = (size: BoardSize): Block[] =>
  BOARDS[size].split(' ').map((code, i) => ({
    id: i ? `b${i - 1}` : 'key',
    kind: i ? (code[2] === '2' ? 'wood' : 'tree') : 'carriage',
    x: Number(code[0]),
    y: Number(code[1]),
    len: Number(code[2]) as Block['len'],
    horiz: code[3] === 'h',
    key: !i || undefined,
  }));

/** Open the Puzzle Room on a fixed board of the given size. */
async function openBoard(page: Page, size: BoardSize) {
  const blocks = board(size);
  const par = solveBoard(blocks, 200000, Infinity, size)!.length;
  const puzzle: StandalonePuzzle = {
    pattern: 'board',
    level: 2,
    difficulty: 'easy',
    seed: 'browser-1',
    revision: 1,
    board: { size, blocks, par },
  };
  await page.route('**/api/puzzles', (route) =>
    route.fulfill({ json: { puzzle } }),
  );
  await openPuzzle(page, 'board');
  const shown = await readEscape(page);
  expect(shown.size).toBe(size);
  return { par, ...shown };
}

const placeOf = async (page: Page, id: string) =>
  (await escapeBlock(page, id).getAttribute('data-glide-at')) ?? '';

for (const [name, viewport, touch] of [
  ['phone', PHONE, true],
  ['desktop', DESKTOP, false],
] as const)
  test.describe(name, () => {
    test.use({ viewport, hasTouch: touch, reducedMotion: 'reduce' });

    test('a swiped block follows the pointer, stops at what blocks it and settles as one move', async ({
      page,
    }) => {
      const now = await openBoard(page, 6);
      const block = now.blocks.find((b) => !b.key && escapeRoom(now, b).max);
      expect(block, 'a block with room ahead').toBeTruthy();
      const { max } = escapeRoom(now, block!);
      const { horiz, id } = block!;
      const el = escapeBlock(page, id);
      const cell = (await box(page.locator('.escape-board'))).width / 6;
      const start = await box(el);
      const cx = start.left + start.width / 2,
        cy = start.top + start.height / 2;
      const along = (d: number): [number, number] =>
        horiz ? [cx + d, cy] : [cx, cy + d];
      const shift = async () => {
        const at = await box(el);
        return horiz ? at.left - start.left : at.top - start.top;
      };
      const drive = await pointer(page, touch);

      await drive.down(cx, cy);
      await drive.move(...along(cell * 0.3));
      await expect.poll(shift).toBeGreaterThan(cell * 0.2);
      await drive.move(...along(cell * 7));
      await expect.poll(shift).toBeGreaterThan(max * cell - 2);
      expect(await shift()).toBeLessThanOrEqual(max * cell + 1);
      await drive.move(...along(cell * 0.6));
      await drive.up();
      await expect(metric(page, 'Moves')).toHaveText('1');
      const at = horiz ? [block!.x + 1, block!.y] : [block!.x, block!.y + 1];
      expect(await placeOf(page, id)).toBe(at.join());

      // A swipe that ends where it began is no move.
      const [ax, ay] = along(cell);
      await drive.down(ax, ay);
      await drive.move(...along(cell * 0.5));
      await drive.move(ax, ay);
      await drive.up();
      expect(await placeOf(page, id)).toBe(at.join());
      await expect(metric(page, 'Moves')).toHaveText('1');
    });

    test('a short swipe moves a space when it is quick, and none when it is slow', async ({
      page,
    }) => {
      const now = await openBoard(page, 6);
      const { block, step, to } = freeEscapeBlock(now);
      const el = await box(escapeBlock(page, block.id));
      const cell = (await box(page.locator('.escape-board'))).width / 6;
      const cx = el.left + el.width / 2,
        cy = el.top + el.height / 2;
      const by = step * cell * 0.35;
      const end: [number, number] = block.horiz ? [cx + by, cy] : [cx, cy + by];
      const drive = await pointer(page, touch);
      await drive.down(cx, cy);
      await drive.move(...end);
      // Real time: the browser stamps each event itself.
      await new Promise((resolve) => setTimeout(resolve, 400));
      await drive.up();
      expect(await placeOf(page, block.id)).toBe(`${block.x},${block.y}`);
      await expect(metric(page, 'Moves')).toHaveText('0');
      await drive.down(cx, cy);
      await drive.move(...end);
      await drive.up();
      await expect(metric(page, 'Moves')).toHaveText('1');
      expect(await placeOf(page, block.id)).toBe(`${to.x},${to.y}`);
    });

    test('a swipe with no room that way is refused and counts nothing', async ({
      page,
    }) => {
      const now = await openBoard(page, 6);
      const { block, step } = blockedEscapeBlock(now);
      await swipeEscape(page, now, block, step, { touch });
      await expect(page.locator('[data-refused-by]')).toHaveCount(1);
      await expect(page.locator('.puzzle-feedback')).toContainText(
        'That slide is blocked',
      );
      expect(await placeOf(page, block.id)).toBe(`${block.x},${block.y}`);
      await expect(metric(page, 'Moves')).toHaveText('0');
      await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
    });

    test('arrow presses in a row on one block count as one move', async ({
      page,
    }) => {
      const now = await openBoard(page, 6);
      const block = now.blocks.find((b) => {
        const { min, max } = escapeRoom(now, b);
        return !b.key && max - min > 1 && (max > 1 || min < -1);
      })!;
      expect(block, 'a block with two spaces to go').toBeTruthy();
      const { max } = escapeRoom(now, block);
      const way = max > 1 ? 1 : -1;
      const el = escapeBlock(page, block.id);
      const there = escapeKey(block, way),
        back = escapeKey(block, -way);
      await el.focus();
      await page.keyboard.press(there);
      await page.keyboard.press(there);
      await expect(metric(page, 'Moves')).toHaveText('1');
      const at = block.horiz
        ? { x: block.x + 2 * way, y: block.y }
        : { x: block.x, y: block.y + 2 * way };
      // The focus stays, and the new place is in the label and spoken.
      const place = `column ${at.x + 1}, row ${at.y + 1}`;
      await expect(el).toBeFocused();
      await expect(el).toHaveAccessibleName(
        `${block.kind}, ${block.id}, ${block.horiz ? 'horizontal' : 'vertical'}, ${place}`,
      );
      await expect(
        page.locator('.escape-puzzle [aria-live="polite"]'),
      ).toHaveText(`${block.kind}, ${block.id}: ${place}.`);
      // One Undo takes the whole run back.
      await page.getByRole('button', { name: 'Undo' }).click();
      expect(await placeOf(page, block.id)).toBe(`${block.x},${block.y}`);
      // There and back is no move, and an arrow across the line does nothing.
      await page.getByRole('button', { name: 'Reset' }).click();
      await el.focus();
      await page.keyboard.press(there);
      await page.keyboard.press(block.horiz ? 'ArrowDown' : 'ArrowRight');
      await expect(metric(page, 'Moves')).toHaveText('1');
      await page.keyboard.press(back);
      await expect(metric(page, 'Moves')).toHaveText('0');
      await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
    });
  });

test.describe('with a keyboard alone', () => {
  test.use({ viewport: DESKTOP, reducedMotion: 'reduce' });

  test('Tab reaches the blocks, the arrows clear the way, and the carriage leaves without counting', async ({
    page,
  }) => {
    const { par, ...now } = await openBoard(page, 5);
    // The blocks are the board's only buttons.
    await expect(page.locator('.escape-puzzle button')).toHaveCount(
      now.blocks.length,
    );
    const order = now.blocks.map((b) => b.id);
    const focused = () =>
      page.evaluate(
        () => (document.activeElement as HTMLElement).dataset.glide ?? '',
      );
    for (let i = 0; i < 60 && (await focused()) !== order[0]; i++)
      await page.keyboard.press('Tab');
    let blocks: Block[] = now.blocks;
    for (const step of solveBoard(blocks, 200000, Infinity, 5)!) {
      const from = order.indexOf(await focused()),
        to = order.indexOf(step.block);
      for (let i = 0; i < Math.abs(to - from); i++)
        await page.keyboard.press(to > from ? 'Tab' : 'Shift+Tab');
      expect(await focused()).toBe(step.block);
      const block = blocks.find((b) => b.id === step.block)!;
      const delta = block.horiz ? step.x - block.x : step.y - block.y;
      for (let i = 0; i < Math.abs(delta); i++)
        await page.keyboard.press(escapeKey(block, delta));
      blocks = slide(blocks, step, 5)!;
    }
    const solved = page.getByRole('region', { name: 'Solved' });
    await expect(solved).toContainText(`${par} moves, the best possible`);
    await expect(metric(page, 'Moves')).toHaveText(String(par));
    await expect(escapeBlock(page, 'key')).toBeHidden();
    await expect(
      page.locator('.escape-piece:not([data-key]):enabled'),
    ).toHaveCount(0);
  });
});

for (const [name, viewport] of [
  ['390px', PHONE],
  ['320px', SMALL_PHONE],
] as const)
  test.describe(`on a phone of ${name}`, () => {
    test.use({ viewport, hasTouch: true, reducedMotion: 'reduce' });

    for (const size of [5, 6, 7] as const)
      test(`a ${size} by ${size} board fits, and its blocks are wide enough to swipe`, async ({
        page,
      }) => {
        const now = await openBoard(page, size);
        await expectNoSidewaysScroll(page);
        const frame = await box(page.locator('.escape-frame'));
        expect(frame.left).toBeGreaterThanOrEqual(0);
        expect(frame.right).toBeLessThanOrEqual(viewport.width);
        const least = viewport === SMALL_PHONE && size === 7 ? 40 : 44;
        for (const { id } of now.blocks) {
          const { width, height } = await box(escapeBlock(page, id));
          // Layout works in 64ths of a pixel.
          expect(Math.min(width, height)).toBeGreaterThanOrEqual(least - 0.05);
        }
        // The far edge is in reach at every size.
        const { block, room } = freeEscapeBlock(now);
        await swipeEscape(page, now, block, room * 2);
        await expect(metric(page, 'Moves')).toHaveText('1');
        const at = block.horiz
          ? `${block.x + room},${block.y}`
          : `${block.x},${block.y + room}`;
        expect(await placeOf(page, block.id)).toBe(at);
      });

    test('a swipe on the board leaves the page still, and one beside it scrolls', async ({
      page,
    }) => {
      const now = await openBoard(page, 6);
      await page.addStyleTag({ content: 'body { min-height: 2000px }' });
      const drive = await pointer(page, true);
      const swipeUp = async (x: number, y: number) => {
        await drive.down(x, y);
        for (const by of [20, 60, 120]) await drive.move(x, y - by);
        await drive.up();
      };
      const scrolled = () => page.evaluate(() => scrollY);
      const area = await box(page.locator('.escape-board'));
      const cell = area.width / now.size;
      const taken = (x: number, y: number) =>
        now.blocks.some((b) =>
          b.horiz
            ? b.y === y && x >= b.x && x < b.x + b.len
            : b.x === x && y >= b.y && y < b.y + b.len,
        );
      // On an upright block, and on a free square between the blocks.
      const upright = now.blocks.find((b) => !b.horiz)!;
      const on = await box(escapeBlock(page, upright.id));
      await swipeUp((on.left + on.right) / 2, (on.top + on.bottom) / 2);
      const free = Array.from({ length: 36 }, (_, i) => [
        i % 6,
        Math.floor(i / 6),
      ]).find(([x, y]) => !taken(x, y))!;
      await swipeUp(
        area.left + (free[0] + 0.5) * cell,
        area.top + (free[1] + 0.5) * cell,
      );
      expect(await scrolled()).toBe(0);
      const beside = await box(page.locator('.puzzle-metrics'));
      await swipeUp(viewport.width / 2, (beside.top + beside.bottom) / 2);
      await expect.poll(scrolled).toBeGreaterThan(0);
    });
  });
