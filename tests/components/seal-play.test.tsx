import '../../app/styles/rite/painted.css';
import { useState } from 'react';
import { expect, test, vi, afterEach } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { SealPlayer, SealRules } from '@/components/puzzles/seal-player';
import { playCue } from '@/components/puzzles/board-audio';
import { moveSeal, startSeal } from '@/lib/puzzles/seal/play';
import type { SealBoard } from '@/lib/puzzles/boards/boards';
import '@/app/styles/seal.css';

vi.mock('@/components/puzzles/board-audio', () => ({ playCue: vi.fn() }));

const field: SealBoard = {
  game: 'seal',
  version: 1,
  mask: ['#####', '#.###', '#####'],
  size: 7,
};

function Game({ board = field }: { board?: SealBoard }) {
  const [state, setState] = useState(() => startSeal(board));
  return (
    <SealPlayer
      board={board}
      state={state}
      disabled={false}
      send={(step) => setState((last) => moveSeal(board, last, step) ?? last)}
    />
  );
}

const stone = (cell: string) =>
  document.querySelector<HTMLButtonElement>('[data-cell="' + cell + '"]')!;
const control = (name: string) =>
  page.getByRole('button', { name, exact: true });
const heard = () => vi.mocked(playCue).mock.calls.map((args) => args[0]);

afterEach(() => {
  vi.clearAllMocks();
  localStorage.setItem('fearville-motion', 'off');
});

test('a fast touch branches across owned stones, stops at a hole and rolls back cancellation', async () => {
  await render(<Game />);
  const grid = document.querySelector<HTMLElement>('.seal-grid')!;
  grid.setPointerCapture = () => {};
  const drag = (cells: string[], cancel = false) => {
    const press = (cell: string, type: string) => {
      const { left, top, width, height } = stone(cell).getBoundingClientRect();
      stone(cell).dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerId: 3,
          pointerType: 'touch',
          clientX: left + width / 2,
          clientY: top + height / 2,
        }),
      );
    };
    press(cells[0], 'pointerdown');
    for (const cell of cells.slice(1)) press(cell, 'pointermove');
    press(cells.at(-1)!, cancel ? 'pointercancel' : 'pointerup');
  };
  drag(['0:0']);
  await expect.element(stone('0:0')).toHaveAttribute('data-status', 'Draft');
  drag(['0:1']);
  await expect.element(stone('0:1')).toHaveAttribute('data-status', 'Draft');
  drag(['0:0', '3:0', '2:0', '2:1']);
  await expect.element(stone('2:1')).toHaveAttribute('aria-pressed', 'true');
  expect(stone('0:1')).toHaveAttribute('aria-pressed', 'false');
  expect(heard().filter((cue) => cue === 'seal-step')).toHaveLength(4);
  expect(heard()).not.toContain('seal-back');
  drag(['0:1', '3:1']);
  await expect.element(stone('0:1')).toHaveAttribute('aria-pressed', 'true');
  expect(stone('3:1')).toHaveAttribute('data-status', 'Free');
  expect(heard()).toContain('seal-gap');
  drag(['0:2', '2:2'], true);
  await expect.element(stone('0:2')).toHaveAttribute('data-status', 'Free');
  await control('Erase draft').click();
  await expect.element(stone('0:1')).toHaveAttribute('data-status', 'Free');
  expect(stone('2:1')).toHaveAttribute('data-status', 'Draft');
  expect(heard().at(-1)).toBe('seal-cancel');
});

test('mouse and keyboard form a bank shape, lift it and leave reusable copies', async () => {
  const board: SealBoard = {
    ...field,
    mask: ['#####'],
    size: undefined,
    shapes: { from: 'bank', list: [['##'], ['###']] },
  };
  await render(<Game board={board} />);
  await userEvent.click(stone('0:0'));
  await control('Extend').click();
  stone('1:0').focus();
  await userEvent.keyboard('{Enter}');
  await control('Form ward').click();
  await expect.element(page.getByText('Barrier · 40%')).toBeVisible();
  await control('Lift ward').click();
  await expect.element(page.getByText('Barrier · 0%')).toBeVisible();
  expect(heard()).toEqual([
    'seal-stone',
    'seal-step',
    'seal-link',
    'seal-lift',
  ]);
  expect(document.querySelectorAll('.seal-tray .lucide-repeat')).toHaveLength(
    2,
  );
  expect(
    document.querySelector('.seal-grid')!.getAnimations({ subtree: true }),
  ).toHaveLength(0);
});

test('only active rules, glyphs and carving examples appear on a phone', async () => {
  const board: SealBoard = {
    ...field,
    sigils: ['moon', 'star', 'eye', 'sun', 'leaf'].map((sigil, i) => ({
      sigil,
      cells: [`${i}:0`],
    })),
    numbers: [{ cell: '0:0', size: 7 }],
    outlines: [{ cell: '0:1', shape: ['####', '###.'] }],
  };
  await render(
    <>
      <Game board={board} />
      <SealRules board={board} />
    </>,
  );
  expect(document.body.textContent).toContain('Carved outlines');
  expect(document.body.textContent).not.toContain('Shape bank');
  expect(document.body.textContent).not.toContain('Echo wards');
  const marks = document.querySelectorAll('.seal-grid .seal-sigil');
  expect(
    new Set([...marks].map((mark) => getComputedStyle(mark).color)).size,
  ).toBe(5);
  expect(
    document.querySelector('.seal-case')!.getBoundingClientRect().right,
  ).toBeLessThanOrEqual(innerWidth);
});

test('entry, reset, finale and undo use the actual transition once', async () => {
  localStorage.removeItem('fearville-motion');
  const board: SealBoard = { ...field, mask: ['##'], size: 2 };
  const initial = startSeal(board);
  const draft = moveSeal(board, initial, 'w0:0')!;
  const full = moveSeal(board, draft, 'w0:0>1:0')!;
  const view = (state = initial, reset = 0) => (
    <SealPlayer
      board={board}
      state={state}
      reset={reset}
      entry
      disabled={state === full}
      send={vi.fn()}
    />
  );
  const screen = await render(view());
  const time = (selector: string) =>
    Math.max(
      ...document
        .querySelector(selector)!
        .getAnimations({ subtree: true })
        .map((a) => a.effect!.getComputedTiming().endTime as number),
    );
  expect(time('.seal-grid')).toBeCloseTo(710);
  await screen.rerender(view(draft));
  await screen.rerender(view(initial));
  expect(heard().at(-1)).toBe('seal-back');
  expect(document.querySelectorAll('[data-effect="seal-back"]')).toHaveLength(
    1,
  );
  await screen.rerender(view(draft));
  await screen.rerender(view(initial, 1));
  expect(time('[data-effect="seal-reset"]')).toBe(525);
  await screen.rerender(view(full, 1));
  await screen.rerender(view(full, 1));
  expect(time('[data-effect="seal-win"]')).toBe(2000);
  expect(heard().filter((c) => c === 'seal-win')).toHaveLength(1);
});

test('a mouse click leaves Extend and starts a separate draft next to the first', async () => {
  await render(<Game />);
  await userEvent.click(stone('0:0'));
  await control('Extend').click();
  await userEvent.click(stone('1:0'));
  expect(stone('0:0')).toHaveAttribute('aria-pressed', 'false');
  expect(stone('1:0')).toHaveAttribute('aria-pressed', 'true');
  await userEvent.dragAndDrop(stone('1:0'), stone('4:0'), { steps: 2 });
  expect(stone('4:0')).toHaveAttribute('aria-pressed', 'true');
  await control('Erase draft').click();
  expect(stone('0:0')).toHaveAttribute('data-status', 'Draft');
  expect(stone('1:0')).toHaveAttribute('data-status', 'Free');
  expect(stone('4:0')).toHaveAttribute('data-status', 'Free');
});

test('wards keep the engraved marks and their legend colors through formation and lift', async () => {
  const board: SealBoard = {
    game: 'seal',
    version: 1,
    mask: ['####'],
    sigils: [
      { sigil: 'moon', cells: ['0:0', '2:0'] },
      { sigil: 'star', cells: ['1:0', '3:0'] },
    ],
  };
  await render(<Game board={board} />);
  const symbols = () =>
    [...document.querySelectorAll('.seal-grid .seal-sigil')].map(
      (el) => getComputedStyle(el).color,
    );
  const legend = [...document.querySelectorAll('.seal-legend .seal-sigil')].map(
    (el) => getComputedStyle(el).color,
  );
  expect(symbols()).toEqual([...legend, ...legend]);
  expect(document.querySelectorAll('.ward-jewel')).toHaveLength(2);
  expect(
    document.querySelectorAll('.seal-grid .seal-sigil circle'),
  ).toHaveLength(4);
  await userEvent.dragAndDrop(stone('0:0'), stone('1:0'));
  await expect.element(page.getByText('Barrier · 50%')).toBeVisible();
  expect(symbols()).toEqual([...legend, ...legend]);
  expect(
    document.querySelector('.ward-charge')?.getAttribute('stroke-dasharray'),
  ).toBe('0.5 2');
  expect(
    stone('0:0').querySelector('.seal-zone path')?.getAttribute('d'),
  ).not.toContain('M96');
  await control('Lift ward').click();
  expect(symbols()).toEqual([...legend, ...legend]);
  expect(
    document.querySelector('.ward-charge')?.getAttribute('stroke-dasharray'),
  ).toBe('0 2');
  expect(document.querySelector('.stone-effects canvas')).toBeNull();
});
