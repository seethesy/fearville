// The record of AI games narrowed, searched and sorted, and kept in the
// address.
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { Line } from '@/lib/ai-games/library';
import {
  button,
  figuresOf,
  fits,
  heading,
  line,
  open,
  queueNow,
  rowOf,
  segment,
  server,
  standIn,
} from './ai-console';

standIn();

const matched = () => document.querySelector('.ai-matched output')?.textContent;
const choose = (label: string, option: string) =>
  userEvent.selectOptions(
    page.getByRole('combobox', { name: label, exact: true }),
    option,
  );
const names = () =>
  [...document.querySelectorAll('.statistics-table tbody th')].map(
    (e) => e.textContent,
  );
const address = () => window.location.search;
/** Gives the record these lines for its roles. */
const roles = (list: Line[]) => {
  server.more = (at) =>
    at === '' && {
      figures: { ...figuresOf(server.games), roles: list },
      games: server.games,
      more: false,
      live: [],
      queue: queueNow(),
      versions: server.versions,
    };
};

test('the filters narrow the page, stay in the address, and open the same page again', async () => {
  server.games = [
    ...Array.from({ length: 12 }, (_, i) =>
      rowOf(100 - i, { bots: 2, winner: i % 2 ? 'evil' : 'good' }),
    ),
    ...Array.from({ length: 30 }, (_, i) => rowOf(50 - i)),
  ];
  server.versions = [
    { bots: 2, games: 12 },
    { bots: 1, games: 30 },
  ];
  const screen = await open();
  // It opens on the newest bots, and has nothing to clear.
  await expect.poll(matched).toBe('12 games match');
  await expect
    .element(page.getByLabelText('Bots', { exact: true }))
    .toHaveValue('2');
  await expect.element(button('View game 50')).not.toBeInTheDocument();
  await expect.element(button('Clear filters')).not.toBeInTheDocument();
  fits();

  await choose('Bots', 'All versions');
  await expect.poll(matched).toBe('42 games match');
  await expect
    .element(page.getByText(/versions of the bots are averaged together/))
    .toBeVisible();
  await choose('Winner', 'Evil');
  await choose('Bots', 'Version 2');
  await expect.poll(matched).toBe('6 games match');
  expect(address()).toBe('?tab=ai&winner=evil&bots=2');

  await segment('By', 'Skill').click();
  await button('Wins').click();
  await page.getByLabelText('Search').fill('exp');
  expect(address()).toBe(
    '?tab=ai&winner=evil&bots=2&by=skills&sort=-wins&find=exp',
  );
  await screen.unmount();
  const again = await open();
  await expect.poll(matched).toBe('6 games match');
  await expect.element(page.getByLabelText('Winner')).toHaveValue('evil');
  await expect.element(page.getByLabelText('Search')).toHaveValue('exp');
  await expect
    .element(page.getByRole('columnheader', { name: 'Wins' }))
    .toHaveAttribute('aria-sort', 'descending');
  expect(names()).toEqual(['Expert']);

  await button('Clear filters').click();
  await expect.poll(matched).toBe('12 games match');
  await expect.element(page.getByLabelText('Search')).toHaveValue('');
  // How the table is laid out is no filter.
  expect(address()).toBe('?tab=ai&by=skills&sort=-wins');
  await again.unmount();

  // Nothing in it that the page does not know makes a difference.
  window.history.replaceState(
    null,
    '',
    '?tab=ai&winner=nobody&bots=x&players=99&by=colour&sort=luck&fewest=-4&from=now',
  );
  await open();
  await expect.poll(matched).toBe('12 games match');
  await expect.element(button('Clear filters')).not.toBeInTheDocument();
});

test('a filter that leaves no game says so and can be cleared, and a role says what it leaves', async () => {
  server.games = [rowOf(12)];
  await open();
  await choose('Role in play', 'Detective');
  await expect
    .element(page.getByText('A role leaves the games where somebody had it.'))
    .toBeVisible();
  await choose('Archetype', 'Leader');
  await expect
    .element(page.getByText(/where at least one player had it/))
    .toBeVisible();
  await choose('Players', '9');
  await expect
    .element(page.getByText('No game matches these filters.'))
    .toBeVisible();
  await expect.element(heading('Win rates')).not.toBeInTheDocument();
  await button('Clear filters').first().click();
  await expect.element(heading('Win rates')).toBeVisible();
  expect(address()).toBe('?tab=ai');
});

test('dates are whole days here, both ends counted', async () => {
  server.games = [rowOf(12)];
  await open();
  await page.getByLabelText('Finished from').fill('2026-12-28');
  await page.getByLabelText('Finished until').fill('2026-12-28');
  const query = new URLSearchParams(address());
  expect(Number(query.get('from'))).toBe(new Date(2026, 11, 28).getTime());
  expect(Number(query.get('until'))).toBe(new Date(2026, 11, 29).getTime());
  await expect
    .element(page.getByLabelText('Finished until'))
    .toHaveValue('2026-12-28');
  await page.getByLabelText('Finished from').fill('');
  expect(new URLSearchParams(address()).has('from')).toBe(false);
});

test('each column sorts both ways from the keyboard, and rows with no value stay last', async () => {
  server.games = [rowOf(12)];
  roles([
    line('doctor', 40, 10),
    { ...line('monster', 5, 4), suspense: null },
    { ...line('jester', 30, 6), suspense: 7 },
    { ...line('mayor', 20, 10), suspense: 9 },
  ]);
  await open();
  await expect.element(heading('Win rates')).toBeVisible();
  const own = names();
  const press = async (name: string) => {
    (button(name).element() as HTMLElement).focus();
    await userEvent.keyboard('{Enter}');
  };
  await press('Suspense');
  expect(names()).toEqual(['Mayor', 'Jester', 'Doctor', 'Monster']);
  await press('Suspense');
  expect(names()).toEqual(['Doctor', 'Jester', 'Mayor', 'Monster']);
  await press('Wins');
  expect(names()).toEqual(['Monster', 'Mayor', 'Doctor', 'Jester']);
  await press('Role');
  expect(names()).toEqual(['Doctor', 'Jester', 'Mayor', 'Monster']);
  await press('Role');
  expect(names()).toEqual(['Monster', 'Mayor', 'Jester', 'Doctor']);
  expect(own.toSorted()).toEqual(names().toSorted());

  await page.getByRole('textbox', { name: 'Fewest games' }).fill('30');
  expect(names()).toEqual(['Jester', 'Doctor']);
  await page.getByLabelText('Search').fill('may');
  await expect.element(page.getByText('No row matches.')).toBeVisible();
  await button('Show all rows').click();
  expect(names()).toHaveLength(4);
  fits();
});
