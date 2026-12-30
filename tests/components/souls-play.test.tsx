import '../../app/styles/rite/painted.css';
import '../../app/styles/souls.css';
import { useState } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { SoulsPlayer } from '@/components/puzzles/souls-player';
import type { SoulsBoard } from '@/lib/puzzles/boards/boards';
import {
  moveSouls,
  startSouls,
  type SoulsPlay,
} from '@/lib/puzzles/souls/play';

const { cue } = vi.hoisted(() => ({ cue: vi.fn() }));
vi.mock('@/components/puzzles/board-audio', () => ({ playCue: cue }));

const board: SoulsBoard = {
  game: 'souls',
  version: 1,
  mask: ['######', '######', '######'],
  pairs: [
    { mark: 'moon', soul: '0:0', grave: '5:0' },
    { mark: 'star', soul: '0:2', grave: '5:2' },
  ],
};
function Game({
  start = startSouls(board),
  entry = false,
}: {
  start?: SoulsPlay;
  entry?: boolean;
}) {
  const [state, set] = useState(start);
  return (
    <SoulsPlayer
      board={board}
      state={state}
      disabled={false}
      entry={entry}
      send={(step) => set((before) => moveSouls(board, before, step)!)}
    />
  );
}

const cell = (x: number, y: number) =>
  page.getByRole('button', {
    name: new RegExp('column ' + (x + 1) + ', row ' + (y + 1)),
  });
const calls = (name: string) =>
  cue.mock.calls.filter(([key]) => key === name).length;
afterEach(() => {
  cue.mockClear();
  localStorage.setItem('fearville-motion', 'off');
});

test('reverse burst includes the grave and travels from the soul when parked', async () => {
  localStorage.removeItem('fearville-motion');
  await render(<Game entry />);
  expect(calls('souls-switch')).toBe(1);
  const shade = document.querySelector('[data-effect="souls-switch"]')!;
  expect(shade.getAnimations()[0].effect!.getComputedTiming().endTime).toBe(
    710,
  );
  await userEvent.dragAndDrop(cell(5, 0), cell(0, 0));
  await expect.element(page.getByText('1 / 2 souls guided')).toBeVisible();
  expect(calls('souls-step')).toBe(5);
  expect(calls('souls-link')).toBe(1);
  expect(calls('souls-grave')).toBe(1);
  expect(document.querySelector('animateMotion')?.getAttribute('path')).toMatch(
    /^M50,50 .*550,50$/,
  );
  await userEvent.dragAndDrop(cell(0, 2), cell(5, 2));
  await expect.element(page.getByText('2 / 2 souls guided')).toBeVisible();
  expect(calls('souls-step')).toBe(10);
  expect(calls('souls-win')).toBe(1);
  const finale = document.querySelector('[data-effect="souls-win"]')!;
  expect(finale.getAnimations()[0].effect!.getComputedTiming().endTime).toBe(
    2000,
  );
  expect(document.querySelectorAll('.souls-diamond path')).toHaveLength(6);
  expect(document.querySelectorAll('[data-mark] radialGradient')).toHaveLength(
    8,
  );
});

test('keyboard and taps park, resume and correct a route with no idle sounds', async () => {
  await render(<Game />);
  await cell(0, 0).click();
  await cell(1, 0).click();
  await cell(5, 2).click();
  await cell(4, 2).click();
  (cell(1, 0).element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
  await cell(1, 1).click();
  await cell(1, 2).click();
  await cell(0, 2).click();
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent('Incorrect path');
  expect(calls('souls-gap')).toBe(1);
  await cell(1, 1).click();
  expect(calls('souls-back')).toBe(1);
  expect(document.querySelector('animateMotion')).toBeNull();
});

test('a burst retraces four squares and leaves the other draft intact', async () => {
  await render(<Game />);
  await userEvent.dragAndDrop(cell(0, 2), cell(2, 2));
  await userEvent.dragAndDrop(cell(0, 0), cell(4, 0));
  await userEvent.dragAndDrop(cell(4, 0), cell(0, 0));
  expect(calls('souls-back')).toBe(4);
  expect(calls('souls-step')).toBe(6);
  await page.getByRole('button', { name: 'Cancel draft' }).click();
  await expect
    .element(page.getByRole('button', { name: /star path, column 3/ }))
    .toBeVisible();
});

test('a burst of touch samples stops on the first wrong end despite jitter or cancellation', async () => {
  const start = moveSouls(board, startSouls(board), 's0/5:0')!;
  const accepted = moveSouls(board, start, 'd0/4:0')!;
  await render(<Game start={accepted} />);
  const first = cell(4, 0).element();
  const frame = first.parentElement!;
  frame.setPointerCapture = () => {};
  function at(type: string, x: number, y: number) {
    const rect = cell(x, y).element().getBoundingClientRect();
    return new PointerEvent(type, {
      bubbles: true,
      isPrimary: true,
      pointerType: 'touch',
      pointerId: 8,
      clientX: rect.x + rect.width / 2,
      clientY: rect.y + rect.height / 2,
    });
  }
  first.dispatchEvent(at('pointerdown', 4, 0));
  const move = at('pointermove', 0, 2);
  move.getCoalescedEvents = () => [
    at('pointermove', 4, 1),
    at('pointermove', 0, 1),
  ];
  frame.dispatchEvent(move);
  frame.dispatchEvent(at('pointermove', 0, 1));
  frame.dispatchEvent(at('pointermove', 0, 2));
  frame.dispatchEvent(at('pointercancel', 0, 2));
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent('Incorrect path');
  expect(calls('souls-gap')).toBe(1);
  expect(calls('souls-step')).toBe(5);
  await cell(0, 2).click();
  expect(calls('souls-gap')).toBe(2);
});

test('a completed pair on reload is quiet and loses its pulse under reduced motion', async () => {
  localStorage.removeItem('fearville-motion');
  const start = [
    's0/0:0',
    'd0/1:0',
    'd0/2:0',
    'd0/3:0',
    'd0/4:0',
    'd0/5:0',
  ].reduce((state, step) => moveSouls(board, state, step)!, startSouls(board));
  const { unmount } = await render(<Game start={start} />);
  expect(document.querySelector('animateMotion')).not.toBeNull();
  document.documentElement.classList.add('reduce-motion');
  try {
    await expect.poll(() => document.querySelector('animateMotion')).toBeNull();
    expect(cue).not.toHaveBeenCalled();
    await unmount();
  } finally {
    document.documentElement.classList.remove('reduce-motion');
  }
});

test('quick Undo retracts one square, echoes stay quiet and reset stops the pulse', async () => {
  localStorage.removeItem('fearville-motion');
  const path = ['s0/0:0', 'd0/1:0', 'd0/2:0', 'd0/3:0', 'd0/4:0'].reduce(
    (state, step) => moveSouls(board, state, step)!,
    startSouls(board),
  );
  const accepted = moveSouls(board, path, 'd0/5:0')!;
  const screen = (state: SoulsPlay, reset = 0) => (
    <SoulsPlayer
      board={board}
      state={state}
      send={() => {}}
      disabled={false}
      reset={reset}
    />
  );
  const { rerender } = await render(screen(accepted));
  await rerender(screen(path));
  expect(calls('souls-back')).toBe(1);
  expect(document.querySelector('animateMotion')).toBeNull();
  await rerender(screen(structuredClone(path)));
  expect(cue).toHaveBeenCalledTimes(1);
  await rerender(screen(accepted));
  expect(calls('souls-link')).toBe(1);
  expect(document.querySelector('animateMotion')).not.toBeNull();
  await rerender(screen(startSouls(board), 1));
  expect(calls('souls-reset')).toBe(1);
  expect(document.querySelector('animateMotion')).toBeNull();
});
