// Ticking games of the record, and what is done to all of them at once.
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import {
  button,
  heading,
  open,
  posted,
  rowOf,
  server,
  standIn,
} from './ai-console';

standIn();

const OTHER = '00000000-0000-4000-8000-000000000002';
/** 240 games, of which Good won 230. */
const many = () => {
  server.games = Array.from({ length: 240 }, (_, i) =>
    rowOf(240 - i, i % 24 === 5 ? { winner: 'evil' } : {}),
  );
};
const selected = () => document.querySelector('.ai-picked output')!.textContent;
const tick = (id: number) =>
  page.getByRole('checkbox', { name: `Select game ${id}`, exact: true });

test('every game that matches is deleted, also those that were never loaded, and no other', async () => {
  many();
  await open();
  await userEvent.selectOptions(
    page.getByRole('combobox', { name: 'Winner' }),
    'Good',
  );
  await expect.element(page.getByText('230 games match')).toBeVisible();
  await button('Select all that match').click();
  await expect.poll(selected).toBe('230 games selected');
  await expect.element(tick(240)).toBeChecked();
  // One of them is let go, and taken back.
  await tick(240).click();
  await expect.poll(selected).toBe('229 games selected');
  await tick(240).click();
  // A game that finishes now is not one of them.
  server.games.unshift(rowOf(241));
  await button('Delete').click();
  const dialog = page.getByRole('dialog', { name: 'Delete 230 games?' });
  await expect.element(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Delete 230 games' }).click();
  await expect.poll(selected).toBe('230 games deleted.');
  expect(server.games).toHaveLength(11);
  expect(server.games.filter((g) => g.winner === 'good')).toEqual([rowOf(241)]);
  // Three steps, all of one change.
  const steps = posted() as { job: string; games: number[]; filters: string }[];
  expect(steps).toHaveLength(3);
  expect(new Set(steps.map((s) => s.job)).size).toBe(1);
  expect(steps[0]).toMatchObject({
    action: 'delete',
    filters: 'winner=good&bots=1',
  });
  expect(steps[2].games).toHaveLength(230);
  // The page is counted again, and the focus is not lost.
  await expect.element(page.getByText('1 game matches')).toBeVisible();
});

test('a delete that is cut off says how far it came and goes on from there', async () => {
  many();
  server.cuts = [false, true];
  await open();
  await button('Select all that match').click();
  await expect.poll(selected).toBe('240 games selected');
  await button('Delete').click();
  await button('Delete 240 games').click();
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent('It was cut off.');
  await expect
    .element(page.getByText('100 of 240 games deleted'))
    .toBeVisible();
  await button('Continue').click();
  await expect.poll(selected).toBe('240 games deleted.');
  expect(server.games).toHaveLength(0);
  expect(new Set(posted().map((b) => b!.job)).size).toBe(1);
});

test('the keyboard ticks, clears, and picks the whole set of a game', async () => {
  server.games = [
    ...[9, 8, 7].map((id) => rowOf(id, { of: 3, run: OTHER })),
    ...[6, 5].map((id) => rowOf(id, { of: 1 })),
  ];
  await open();
  await expect.element(heading('Games')).toBeVisible();
  const press = async (el: { element: () => Element }, key: string) => {
    (el.element() as HTMLElement).focus();
    await userEvent.keyboard(key);
  };
  await press(tick(6), ' ');
  await expect.poll(selected).toBe('1 game selected');
  // It is all there is to its set.
  expect(button('Select its whole set').query()).toBeNull();
  await press(button('Clear selection'), '{Enter}');
  await expect.poll(selected).toBe('');
  await press(tick(8), ' ');
  await press(button('Select its whole set'), '{Enter}');
  await expect.poll(selected).toBe('3 games selected');
  await expect.element(page.getByText('3 games match')).toBeVisible();
  expect(window.location.search).toContain(`set=${OTHER}`);
  // Another filter leaves other games, so nothing is selected of them.
  await userEvent.selectOptions(
    page.getByRole('combobox', { name: 'Winner' }),
    'Good',
  );
  await expect.poll(selected).toBe('');
  // Cancel deletes nothing.
  await press(button('Select all that match'), '{Enter}');
  await expect.poll(selected).toBe('3 games selected');
  await press(button('Delete'), '{Enter}');
  await userEvent.keyboard('{Escape}');
  await expect.poll(selected).toBe('3 games selected');
  expect(posted()).toEqual([]);
});
