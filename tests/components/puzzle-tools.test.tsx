// Undo and Reset under a puzzle: their shape, the question before a reset and
// where the focus goes; and what only a screen reader is told of a reset, a
// pour and a blocked slide.
import '../../app/styles/puzzles.css';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  HowToPlayButton,
  HowToPlayText,
} from '@/components/puzzles/how-to-play';
import { PuzzlePlayer } from '@/components/puzzles/player';
import { STORY_SEEN_KEY } from '@/components/rite/case/story';
import type { AttemptLine, LineView } from '@/lib/puzzles/line';
import type { OpenPuzzle } from '@/lib/puzzles/run';
import type { Block, Vial } from '@/lib/rite/types';

const block = (id: string, x: number, y: number, horiz: boolean): Block => ({
  id,
  kind: id === 'key' ? 'carriage' : 'wood',
  x,
  y,
  len: 2,
  horiz,
  key: id === 'key' || undefined,
});
/** One upright block stands in the carriage's way, with room below it. */
const BOARD: OpenPuzzle = {
  board: { blocks: [block('key', 0, 2, true), block('b0', 4, 1, false)] },
};
const shelves = (...boards: string[]): Vial[] =>
  boards.map((liquids, i) => ({
    id: `v${i}`,
    shape: 0,
    layers: Array.from(liquids, Number),
  }));
const LAB: OpenPuzzle = { lab: { vials: shelves('011', '1', '000', '') } };
const CASE: OpenPuzzle = { grid: { clues: [] } };

/** An attempt's line that only stops and starts the clock. */
function openLine() {
  let view: LineView = {
    active: 5000,
    at: Date.now(),
    running: true,
    waiting: false,
    offline: false,
    solved: false,
    conceded: false,
  };
  const watching = new Set<() => void>();
  const run = (running: boolean) => {
    view = { ...view, running, at: Date.now() };
    for (const changed of watching) changed();
  };
  return {
    amendable: false,
    view: () => view,
    watch: (changed: () => void) => {
      watching.add(changed);
      return () => watching.delete(changed);
    },
    push: () => {},
    amend: () => {},
    note: () => {},
    pause: () => run(false),
    resume: () => run(true),
  } as unknown as AttemptLine;
}

const button = (name: string) =>
  page.getByRole('button', { name, exact: true });
const piece = page.getByRole('button', { name: /^wood, b0/ });
const question = page.getByRole('alertdialog', { name: 'Reset this puzzle?' });
const moved = () => expect.element(piece).toHaveAccessibleName(/row 3$/);
const dealt = () => expect.element(piece).toHaveAccessibleName(/row 2$/);
const box = (name: string) => button(name).element().getBoundingClientRect();

/** Everything the page's live regions say, from now on. */
let heard: string[] = [];
let ears: MutationObserver;
beforeEach(() => {
  heard = [];
  ears = new MutationObserver((changes) => {
    for (const { target, addedNodes, type } of changes) {
      const element = target instanceof Element ? target : target.parentElement;
      if (!element?.closest('output, [aria-live="polite"], [role="alert"]'))
        continue;
      if (type === 'characterData') heard.push(target.textContent ?? '');
      else
        for (const node of addedNodes)
          if (node.textContent) heard.push(node.textContent);
    }
  });
  ears.observe(document.body, {
    childList: true,
    characterData: true,
    subtree: true,
  });
});
afterEach(async () => {
  ears.disconnect();
  await page.viewport(390, 844);
});

/** An Escape puzzle with one move made. */
async function play(line?: AttemptLine) {
  await render(
    <PuzzlePlayer
      pattern="board"
      puzzle={BOARD}
      line={line}
      paused={() => <h1>Paused</h1>}
    />,
  );
  (piece.element() as HTMLElement).focus();
  await userEvent.keyboard('{ArrowDown}');
  await moved();
}

for (const width of [375, 390, 1280])
  test(`at ${width}px Undo and Reset are squares of one size, Undo first`, async () => {
    await page.viewport(width, 844);
    await render(
      <div className="puzzle-play">
        <PuzzlePlayer pattern="board" puzzle={BOARD} />
      </div>,
    );
    const [undo, reset] = [box('Undo'), box('Reset')];
    expect(undo.width).toBeGreaterThanOrEqual(44);
    expect(undo.width).toBe(undo.height);
    expect([reset.width, reset.height]).toEqual([undo.width, undo.height]);
    expect(undo.top).toBe(reset.top);
    expect(undo.right).toBeLessThan(reset.left);
    if (width > 800) return;
    const row = document
      .querySelector('.puzzle-tools')!
      .getBoundingClientRect();
    expect(undo.left - row.left).toBeLessThan(5);
    expect(row.right - reset.right).toBeLessThan(5);
  });

test('Undo and Reset are off until there is something to take back', async () => {
  await render(<PuzzlePlayer pattern="board" puzzle={BOARD} />);
  for (const name of ['Undo', 'Reset'])
    await expect.element(button(name)).toHaveAttribute('aria-disabled', 'true');
  (button('Reset').element() as HTMLElement).click();
  await expect.element(question).not.toBeInTheDocument();
  (piece.element() as HTMLElement).focus();
  await userEvent.keyboard('{ArrowDown}');
  await moved();
  for (const name of ['Undo', 'Reset'])
    await expect.element(button(name)).not.toHaveAttribute('aria-disabled');
  // Undone, the puzzle stands as it was dealt: nothing to reset either.
  await button('Undo').click();
  await dealt();
  for (const name of ['Undo', 'Reset'])
    await expect.element(button(name)).toHaveAttribute('aria-disabled', 'true');
});

for (const [way, close] of [
  ['Cancel', () => button('Cancel').click()],
  ['Escape', () => userEvent.keyboard('{Escape}')],
  [
    'a tap beside the question',
    () =>
      userEvent.click(document.querySelector('.popup-veil')!, {
        position: { x: 10, y: 10 },
      }),
  ],
] as const)
  test(`${way} leaves the board as it was and returns to Reset`, async () => {
    await play();
    await button('Reset').click();
    await expect
      .element(question)
      .toHaveTextContent('It goes back to the start.');
    await close();
    await expect.element(question).not.toBeInTheDocument();
    await moved();
    await expect.element(button('Reset')).toHaveFocus();
  });

test('a confirmed reset returns the board, says so only to a screen reader and returns to Reset', async () => {
  await play();
  await button('Reset').click();
  await question.getByRole('button', { name: 'Reset' }).click();
  await expect.element(question).not.toBeInTheDocument();
  await dealt();
  await expect.element(button('Reset')).toHaveFocus();
  const told = page.getByText('Puzzle reset.');
  await expect.element(told).toBeInTheDocument();
  expect(told.element().closest('.sr-only')).not.toBeNull();
  expect(heard.filter((text) => text === 'Puzzle reset.')).toHaveLength(1);
});

test('the clock runs on behind the question, and a pause closes it for good', async () => {
  const line = openLine();
  await play(line);
  await button('Reset').click();
  await expect.element(question).toBeVisible();
  expect(line.view().running).toBe(true);
  const clock = document.querySelector('.puzzle-clock .figure')!;
  const shown = clock.textContent;
  await expect.poll(() => clock.textContent, { timeout: 3000 }).not.toBe(shown);

  line.pause();
  await expect.element(page.getByText('Paused')).toBeVisible();
  await expect.element(question).not.toBeInTheDocument();
  line.resume();
  await moved();
  await expect.element(question).not.toBeInTheDocument();
});

const vial = (n: number) =>
  page.getByRole('button', { name: new RegExp(`^Vial ${n}\\b`) });
const heardOf = (words: string) => heard.filter((text) => text.includes(words));

test('a blocked slide is heard once each time, also twice in a row, and moves nothing', async () => {
  await render(<PuzzlePlayer pattern="board" puzzle={BOARD} />);
  const frame = () =>
    document.querySelector('.escape-frame')!.getBoundingClientRect().toJSON();
  const still = frame();
  const carriage = page.getByRole('button', { name: /^Red carriage/ });
  (carriage.element() as HTMLElement).focus();
  for (const times of [1, 2]) {
    await userEvent.keyboard('{ArrowLeft}');
    await expect
      .poll(() => heardOf('That slide is blocked.'))
      .toHaveLength(times);
    expect(frame()).toEqual(still);
  }
  const told = page.getByText('That slide is blocked.');
  expect(told.element().closest('.sr-only')).not.toBeNull();
  await expect.element(page.getByText('0', { exact: true })).toBeVisible();
});

test('a pour is heard once each time, the same one again too, and moves nothing', async () => {
  await render(<PuzzlePlayer pattern="lab" puzzle={LAB} />);
  const board = () =>
    document.querySelector('.lab-shelves')!.getBoundingClientRect().toJSON();
  const still = board();
  const said = 'Poured vial 1 into vial 2.';
  await vial(1).click();
  await vial(2).click();
  await expect.poll(() => heardOf('Poured')).toEqual([said]);
  expect(board()).toEqual(still);
  const told = page.getByText(said);
  expect(told.element().closest('.sr-only')).not.toBeNull();
  await button('Undo').click();
  await expect.element(vial(2)).toHaveAccessibleName(/1 unit of red/);
  await vial(1).click();
  await vial(2).click();
  await expect.poll(() => heardOf('Poured')).toEqual([said, said]);
});

test('the rules say what stays out of the Leaderboard, where a puzzle has a score', async () => {
  const screen = await render(<HowToPlayText pattern="board" />);
  const line = page.getByText(
    'Campaign levels and replays stay out of the Leaderboard.',
  );
  await expect.element(line).toBeInTheDocument();
  await screen.rerender(<HowToPlayText pattern="ritual" />);
  await expect.element(line).not.toBeInTheDocument();
  await screen.rerender(<HowToPlayButton pattern="lab" />);
  (button('How to play').element() as HTMLElement).click();
  await expect
    .element(page.getByRole('dialog').getByText(/stay out of the Leaderboard/))
    .toBeVisible();
});

test('a laboratory puts its vials back', async () => {
  await render(<PuzzlePlayer pattern="lab" puzzle={LAB} />);
  await expect.element(button('Reset')).toHaveAttribute('aria-disabled');
  await vial(1).click();
  await vial(2).click();
  await expect.element(vial(2)).toHaveAccessibleName(/3 units of red/);
  await button('Reset').click();
  await question.getByRole('button', { name: 'Reset' }).click();
  await expect.element(vial(2)).toHaveAccessibleName(/1 unit of red/);
});

test('a case has no Undo, and its Reset stands right of Check solution', async () => {
  localStorage.setItem(STORY_SEEN_KEY, 'seen');
  await render(<PuzzlePlayer pattern="grid" puzzle={CASE} />);
  await expect.element(button('Undo')).not.toBeInTheDocument();
  await expect.element(button('Reset')).toHaveAttribute('aria-disabled');
  const reset = box('Reset');
  expect(reset.width).toBe(reset.height);
  expect(reset.left).toBeGreaterThan(box('Check solution').right);
});
