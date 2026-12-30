// Games at Fast: what the setup and the page of the set say of them.
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import type { Result } from '@/lib/ai-games/record';
import { FAST } from '@/lib/ai-games/settings';
import {
  button,
  fits,
  heading,
  open,
  posted,
  segment,
  server,
  standIn,
} from './ai-console';

standIn();
const result = (id: number, over: Partial<Result> = {}): Result => ({
  id,
  state: 'won',
  winner: 'good',
  day: 3,
  reason: 'the Horror is dead',
  ...over,
});
const status = (text: string | RegExp) =>
  page.getByRole('status').filter({ hasText: text });

test('the setup says about how long the games take, and that Fast cannot be followed', async () => {
  await open();
  await button('New AI game').click();
  await expect
    .element(status(/^10 games: about .+, an estimate\.$/))
    .toBeVisible();
  const before = status(/an estimate/).element().textContent;
  await segment('Speed', 'Fast').click();
  await expect
    .element(status(/^10 games: about 4 minutes, an estimate\. Nobody can/))
    .toBeVisible();
  expect(status(/an estimate/).element().textContent).not.toBe(before);
  fits();
});

test('a set at Fast shows its place and what came of it, and slows down with the next game', async () => {
  Object.assign(server, { shown: 10, speed: FAST });
  await open();
  await button(/^Running/).click();
  await expect.element(heading('Results so far')).toBeVisible();
  await expect
    .element(page.getByText(/^Game 1 of 2 is playing\. .+ log opens/))
    .toBeVisible();
  // Nothing of the game itself.
  await expect.element(heading('Players')).not.toBeInTheDocument();
  await expect.element(heading('Night 1')).not.toBeInTheDocument();
  await segment('Speed', '4x').click();
  await expect
    .element(
      status(
        /^This game goes on at Fast, and the next one starts at 4x\. About \d+ minutes left, an estimate\.$/,
      ),
    )
    .toBeVisible();
  await expect.element(page.getByRole('radio', { name: '4x' })).toBeChecked();
  expect(posted()).toEqual([
    expect.objectContaining({ action: 'speed', speed: 4 }),
  ]);
  await segment('Speed', 'Fast').click();
  await expect.element(status(/^About .+ left, an estimate/)).toBeVisible();

  await button('Pause').click();
  await expect
    .element(page.getByText(/^Game 1 of 2 is paused\./))
    .toBeVisible();
  await button('Resume').click();

  // The results come by themselves. The last game stays at Fast.
  Object.assign(server, {
    place: 2,
    results: [
      result(146, {
        state: 'stuck',
        winner: null,
        reason: 'nobody could move',
      }),
      result(145, { winner: 'jester', reason: 'the Jester was voted out' }),
      result(144),
    ],
  });
  await expect
    .element(
      page.getByText(
        '3 games played. Good won 1, Evil won 0, the Jester won 1, 1 without a winner.',
      ),
    )
    .toBeVisible();
  expect(page.getByRole('group', { name: 'Speed' }).elements()).toHaveLength(0);
  fits();
  await button(/^Good Game 144 Day 3: The Horror is dead\.$/).click();
  await expect.element(heading('Game 144')).toBeVisible();
});
