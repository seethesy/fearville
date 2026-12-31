import '../../app/styles/players.css';
import '../../app/styles/setup.css';
import { expect, inject, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { LobbySeatGrid } from '@/app/table/page/lobby-seat-grid';
import { StorytellerSeats } from '@/app/table/page/play-seats';
import { SeatSheet } from '@/app/table/page/seat-sheet';
import { seatControl } from '@/app/table/page/seat-form';
import type { GameView } from '@/lib/game/view';

const tables = () => inject('tables').celestials.curseWarnings;
const socket = { connected: true } as never;
const KNOWS =
  'Warning: They will see at once that nothing happened, so they will know they are Drunk.';
const HOLE =
  'Warning: The Black Hole already makes Villagers Sinful. One more leaves Good with little to trust.';

/** The Seats step of the lobby. */
const seats = (game: GameView) => (
  <LobbySeatGrid
    game={game}
    refresh={vi.fn() as never}
    assignSeatRole={vi.fn() as never}
    actionPending={(() => false) as never}
    socket={socket}
    roleError=""
    foot={null}
  />
);
/** The row of the player in this seat. */
const row = (seat: number) =>
  page.elementLocator(
    [...document.querySelectorAll('.player-row')][seat - 1] as HTMLElement,
  );

test('the lobby warns on the seat, in words and with an icon', async () => {
  await page.viewport(320, 700);
  const { lobby } = tables();
  const { rerender } = await render(seats(lobby));
  await expect.element(row(1).getByRole('status')).toHaveTextContent(KNOWS);
  expect(row(1).element().querySelector('.curse-warning svg')).not.toBeNull();
  // Priest and Sinful is no pair to warn about, and the line takes no room.
  await expect.element(row(2).getByRole('status')).toHaveTextContent(/^$/);
  const [first, second, third] = document.querySelectorAll('.player-row');
  const height = (el: Element) => el.getBoundingClientRect().height;
  expect(height(second)).toBeLessThan(height(first));
  expect(height(third)).toBeLessThan(65);
  for (const el of document.querySelectorAll('.player-row'))
    expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);

  // A Black Hole comes into the game, and leaves it again.
  const [any] = lobby.curseWarnings!;
  const warnings = lobby.curseWarnings!;
  const seat2 = row(2).getByRole('status').element();
  await rerender(
    seats({
      ...lobby,
      curseWarnings: [
        { curse: 'sinful', text: HOLE.replace('Warning: ', '') },
        ...warnings,
      ],
    }),
  );
  await expect.element(row(2).getByRole('status')).toHaveTextContent(HOLE);
  // The same element spoke, so a screen reader hears it.
  expect(row(2).getByRole('status').element()).toBe(seat2);
  expect(any.curse).not.toBe('sinful');
  await rerender(seats(lobby));
  await expect.element(row(2).getByRole('status')).toHaveTextContent(/^$/);
});

test('the seat sheet warns before the change is saved', async () => {
  await page.viewport(390, 844);
  const { night } = tables();
  await render(
    <SeatSheet
      game={night}
      selected={seatControl(night, night.players[0].id)!}
      setSelected={vi.fn() as never}
      submit={vi.fn() as never}
      controlPending={(() => 'idle') as never}
      socket={socket}
      setChatPlayer={vi.fn() as never}
      setActiveTab={vi.fn() as never}
    />,
  );
  await expect
    .element(page.getByRole('status').filter({ hasText: 'Warning' }))
    .toHaveTextContent(KNOWS);
  const line = document.querySelector('[role="dialog"] .curse-warning')!;
  expect(line).toHaveTextContent(KNOWS);
  await page.getByRole('button', { name: /^Curse/ }).click();
  await page.getByRole('radio', { name: /^Vengeful/ }).click();
  await expect.element(page.elementLocator(line)).toHaveTextContent(/^$/);
});

test('the Seats tab keeps the warning on the player’s row', async () => {
  await page.viewport(320, 844);
  const { night } = tables();
  await render(
    <StorytellerSeats
      game={night}
      open={vi.fn() as never}
      actionPending={(() => false) as never}
      socket={socket}
      compact
      setChatPlayer={vi.fn() as never}
      setActiveTab={vi.fn() as never}
    />,
  );
  await expect
    .element(page.getByRole('button', { name: /P1[^]*Warning: They will see/ }))
    .toBeVisible();
  // This table has a Black Hole, so its Sinful player has one too.
  expect(document.querySelectorAll('.curse-warning')).toHaveLength(2);
  const list = document.querySelector('.seat-list')!;
  expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
});
