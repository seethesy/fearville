import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { EscapeFrame } from '@/components/rite/art/surfaces';
import {
  EscapeEnding,
  type EndingPhase,
} from '@/components/rite/escape-ending';

/** An Escape board in one phase of its ending. */
const board = (phase: EndingPhase, clear: boolean) => (
  <EscapeFrame>
    <div className="escape-board">
      <button type="button" className="escape-piece" data-key>
        Red carriage
      </button>
      <button type="button" className="escape-piece">
        wood
      </button>
    </div>
    <EscapeEnding phase={phase} clear={clear} />
  </EscapeFrame>
);
const carriage = page.getByRole('button', { name: 'Red carriage' });
const wood = page.getByRole('button', { name: 'wood' });
const all = (selector: string) => document.querySelectorAll(selector).length;

test('a member whose own board is older than the solve sees the light and the ripples, and no piece moves', async () => {
  const screen = await render(board('playing', false));
  expect(all('.escape-ending-ripple')).toBeGreaterThan(0);
  expect(all('.escape-ending-carriage, .escape-ending-dust')).toBe(0);
  for (const piece of [carriage, wood]) {
    await expect.element(piece).toBeVisible();
    await expect.element(piece).toHaveStyle({ opacity: '1' });
    expect(piece.element().getAnimations()).toHaveLength(0);
  }

  await screen.rerender(board('lit', false));
  expect(all('.escape-ending')).toBe(0);
  await expect.element(carriage).toBeVisible();
  await expect.element(wood).toHaveStyle({ opacity: '1' });
});

test('on a board that shows the way clear the carriage leaves and stays gone until the board is played again', async () => {
  const screen = await render(board('landing', true));
  await expect.element(carriage).toBeVisible();
  await screen.rerender(board('playing', true));
  expect(all('.escape-ending-carriage')).toBe(1);
  expect(
    getComputedStyle(document.querySelector('[data-key]')!).visibility,
  ).toBe('hidden');
  // Left part way through, as when the player goes Back.
  await screen.rerender(board('idle', true));
  expect(all('.escape-ending, .escape-light')).toBe(0);
  await expect.element(carriage).toBeVisible();
});

test('the frame’s light goes out once the result is there, and a board that opens on its result has none', async () => {
  const screen = await render(board('playing', true));
  expect(all('.escape-light canvas')).toBe(3);
  await screen.rerender(board('over', true));
  expect(all('.escape-ending')).toBe(0);
  await expect.poll(() => all('.escape-light, canvas')).toBe(0);
  await expect.element(wood).toHaveStyle({ opacity: '0.6' });
  await screen.unmount();

  await render(board('over', true));
  expect(all('.escape-light, canvas')).toBe(0);
  // The Storyteller's board has no result over it.
  await render(board('lit', true));
  expect(all('.escape-light canvas')).toBe(3);
});
