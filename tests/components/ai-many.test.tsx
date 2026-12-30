// Ticking games of the record, and what is done to all of them at once.
import { beforeEach, expect, test } from 'vitest';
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

/** Downloads are asked for, and not taken. */
const asked: string[] = [];
beforeEach(() => {
  asked.length = 0;
  const hold = (e: MouseEvent) => {
    const link = (e.target as Element).closest('a[download]');
    if (!link) return;
    e.preventDefault();
    asked.push(link.getAttribute('href')!);
  };
  document.addEventListener('click', hold);
  return () => document.removeEventListener('click', hold);
});
const link = () => page.getByRole('link', { name: 'Download', exact: true });
const logless = () => server.games.filter((g) => g.log_gone).map((g) => g.id);

test('after a download the logs of exactly those games can be removed, and nothing goes by itself', async () => {
  server.games = [
    rowOf(9),
    rowOf(8, { formula: null }),
    ...[7, 6, 5].map((id) => rowOf(id)),
    rowOf(4, { log_gone: 1 }),
  ];
  await open();
  await button('Download all').click();
  await expect
    .element(
      page.getByText('Without a log, but with their numbers in the tables: 4.'),
    )
    .toBeVisible();
  // Nothing is offered before the file is asked for.
  expect(button('Remove these logs from the site').query()).toBeNull();
  await link().click();
  expect(asked).toEqual(['/api/admin/ai-games/download?bots=1&by=900']);
  await expect.element(button('Remove these logs from the site')).toBeVisible();
  // A game that finishes now is in no file.
  server.games.unshift(rowOf(10));
  await button('Remove these logs from the site').click();
  const dialog = page.getByRole('dialog', {
    name: 'Remove 4 logs from the site?',
  });
  await expect.element(dialog).toBeVisible();
  await expect
    .element(
      dialog.getByText(
        '1 game keeps its log, because the parts of the enjoyment score are not saved yet.',
      ),
    )
    .toBeVisible();
  await expect.element(dialog.getByText('1 game has no log.')).toBeVisible();
  await button('Cancel').click();
  // To download is not to remove, and neither is to be asked and say no.
  expect(posted()).toEqual([]);

  server.games.shift();
  await button('Download all').click();
  await link().click();
  server.games.unshift(rowOf(10));
  await button('Remove these logs from the site').click();
  await button('Remove logs').click();
  await expect.poll(selected).toBe('4 logs removed.');
  expect(posted()).toMatchObject([
    { action: 'logs', games: [9, 7, 6, 5], filters: 'bots=1' },
  ]);
  // The games are all there, and the list says which have no log.
  await expect.element(page.getByText('7 games match')).toBeVisible();
  await expect
    .poll(() =>
      [...document.querySelectorAll('.ai-list > li')].map((li) =>
        li.textContent.includes('no log'),
      ),
    )
    .toEqual([false, true, false, true, true, true, true]);
});

test('logs go from a selection too, and the page of such a game still tells its result, players and parts', async () => {
  server.games = [rowOf(9), rowOf(8), rowOf(7, { log_gone: 1 })];
  await open();
  await tick(7).click();
  // It has none to remove.
  expect(button('Remove logs').query()).toBeNull();
  await tick(8).click();
  await button('Remove logs').click();
  await button('Remove logs').last().click();
  await expect.poll(selected).toBe('1 log removed.');
  expect(logless()).toEqual([8, 7]);
  // What opened the dialog is gone, so the page's title has the focus.
  await expect.poll(() => document.activeElement?.textContent).toBe('AI games');

  await button('View game 8').click();
  await expect
    .element(
      page.getByText(
        /^Won on day 3: the Horror is dead\. Its log was removed by Ada on .*2026.*\.$/,
      ),
    )
    .toBeVisible();
  expect(document.querySelectorAll('.ai-seats li')).toHaveLength(5);
  expect(document.querySelectorAll('.statistics-table')).toHaveLength(2);
  await button('Download').click();
  await expect
    .element(page.getByText('It has no log. Its numbers are in the tables.'))
    .toBeVisible();
  await link().click();
  expect(asked).toEqual(['/api/admin/ai-games/download?game=8']);
  expect(button('Remove this log from the site').query()).toBeNull();
});
